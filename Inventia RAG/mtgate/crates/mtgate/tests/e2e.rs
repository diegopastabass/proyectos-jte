//! Pruebas de punta a punta: UDP real, `mtgate.db` en un directorio temporal
//! y, si `MTGATE_TEST_DATABASE_URL` está definida, un PostgreSQL de pruebas.
//!
//! ```text
//! MTGATE_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/postgres cargo test -p mtgate
//! ```

use std::net::{SocketAddr, UdpSocket};
use std::time::{Duration, Instant};

use mt_proto::{Address, Block, Frame, Header, Kind, PackedTime, Rtu, Space, ZEvent};
use mtgate::shared::Metrics;
use mtgate::store::Store;
use mtgate::{Gateway, Options};
use sqlx::{PgPool, Row};

const RANGUIL: &str = "151.22.40.66";
const DECIMAL: &str = "1.2.3.4";
const ZAGAL: &str = "151.20.43.11";

const CONFIG: &str = r#"
[server]
timestamp = "data"

[[device]]
name = "SSR_RANGUIL"
serial = "151.22.40.66"
read_table = "SSR_RANGUIL"
msg_log = "all"

[[device.block]]
space = "analog_inputs"
address = 17
size = 3
format = "bool"

[[device.block]]
space = "registers"
address = 118
size = 2

[[device.block]]
space = "registers"
address = 832
format = "float4"
dreg_order = "lo_hi"

[device.aliases]
"slave.AIB17:0" = "automatico"
"slave.AIB17:1" = "bomba"
"slave.REG118" = "estanque"
"slave.REGF832" = "caudal"

[[device]]
name = "SSR_DECIMAL"
serial = "1.2.3.4"
read_table = "ssr_decimal"
msg_log = "all"

[[device.block]]
space = "registers"
address = 832
format = "float4"
dreg_order = "lo_hi"

[[device]]
name = "PARC_57_ZAGAL"
serial = "151.20.43.11"
read_table = "PARC_57_ZAGAL"
msg_log = "all"

[[device.block]]
space = "registers"
address = 118
"#;

/// Evento `'z'` con AI17, REG118-119 y REG832-833 (2.950618 en lo_hi).
fn z_frame(serial: &str, frame_id: u16, bits: u16) -> Vec<u8> {
    let event = ZEvent {
        slave: 1,
        timestamp: PackedTime { year: 2026, month: 12, day: 1, hour: 8, minute: 30, second: 15, millis: 250 },
        blocks: vec![
            Block { space: Space::AnalogInputs, address: 17, count: 1 },
            Block { space: Space::Registers, address: 118, count: 2 },
            Block { space: Space::Registers, address: 832, count: 2 },
        ],
        values: vec![bits, 220, 12468, 0xd6ed, 0x403c],
    };
    let data = event.encode_data();
    let body = Rtu { slave: Some(1), function: b'z', data: &data }.encode();
    let header = Header {
        receiver: Address([127, 0, 0, 1]),
        sender: serial.parse().unwrap(),
        frame_id,
        mode_a: 0,
        mode_b: 0,
        len: body.len() as u16,
    };
    let mut bytes = header.encode().to_vec();
    bytes.extend(body);
    bytes
}

struct Device(UdpSocket);

impl Device {
    fn new() -> Device {
        let s = UdpSocket::bind("127.0.0.1:0").unwrap();
        s.set_read_timeout(Some(Duration::from_millis(700))).unwrap();
        Device(s)
    }

    /// Envía y devuelve `true` si llega la confirmación de ese id.
    fn send(&self, to: SocketAddr, bytes: &[u8]) -> bool {
        let id = u16::from_be_bytes([bytes[8], bytes[9]]);
        self.0.send_to(bytes, to).unwrap();
        let mut buf = [0u8; 64];
        while let Ok((n, _)) = self.0.recv_from(&mut buf) {
            let f = Frame::parse(&buf[..n]).unwrap();
            if f.kind() == Kind::Confirmation && f.header.frame_id == id {
                assert_eq!(f.header.receiver.to_string(), Address(bytes[4..8].try_into().unwrap()).to_string());
                return true;
            }
        }
        false
    }
}

async fn start(dir: &std::path::Path, database_url: Option<String>) -> Gateway {
    let store = Store::open(dir).await.unwrap();
    store.publish_config(CONFIG, "test", "prueba").await.unwrap();
    drop(store);
    Gateway::start(Options {
        data_dir: dir.to_path_buf(),
        bind: Some("127.0.0.1:0".parse().unwrap()),
        database_url,
    })
    .await
    .unwrap()
}

async fn eventually<F: AsyncFn() -> bool>(what: &str, f: F) {
    let deadline = Instant::now() + Duration::from_secs(15);
    while Instant::now() < deadline {
        if f().await {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("no se cumplió a tiempo: {what}");
}

#[tokio::test(flavor = "multi_thread")]
async fn recibe_confirma_y_guarda_en_wal() {
    let dir = tempfile::tempdir().unwrap();
    let gw = start(dir.path(), None).await;
    let dev = Device::new();
    let shared = gw.shared.clone();

    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 10, 0b010)), "confirmación de una trama válida");
    assert_eq!(shared.store.wal_counts().await.unwrap().pending, 1);

    // Duplicado: se confirma, pero no se guarda otra vez.
    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 10, 0b010)));
    assert_eq!(shared.store.wal_counts().await.unwrap().pending, 1);
    assert_eq!(Metrics::get(&shared.metrics.frames_duplicate), 1);

    // CRC alterado: ni confirmación ni WAL.
    let mut bad = z_frame(RANGUIL, 11, 0);
    bad[15] ^= 1;
    assert!(!dev.send(gw.udp_addr, &bad));
    assert_eq!(Metrics::get(&shared.metrics.frames_invalid), 1);

    // Equipo no configurado: se confirma y queda como detectado con sus bloques.
    assert!(dev.send(gw.udp_addr, &z_frame("151.21.17.58", 1, 0)));
    // Se registra justo después de confirmar.
    eventually("equipo detectado", async || !shared.store.discovered().await.unwrap().is_empty()).await;
    let found = shared.store.discovered().await.unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(Address::from_serial(found[0].serial).to_string(), "151.21.17.58");
    assert!(found[0].last_event.as_deref().unwrap().contains(r#""address":832"#));

    // Recepción en pausa: no hay confirmación. Al reanudar, sí.
    shared.control.pause_receiver();
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(!dev.send(gw.udp_addr, &z_frame(RANGUIL, 12, 0)));
    shared.control.resume_receiver();
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 13, 0)));

    assert_eq!(shared.store.wal_counts().await.unwrap().pending, 3);
    gw.stop().await;

    // El WAL sobrevive al reinicio del proceso.
    let store = Store::open(dir.path()).await.unwrap();
    assert_eq!(store.wal_counts().await.unwrap().pending, 3);
}

#[tokio::test(flavor = "multi_thread")]
async fn una_falla_del_wal_no_convierte_el_reintento_en_duplicado() {
    let dir = tempfile::tempdir().unwrap();
    let gw = start(dir.path(), None).await;
    let dev = Device::new();
    let shared = gw.shared.clone();
    let db = sqlx::SqlitePool::connect(&format!("sqlite://{}", dir.path().join("mtgate.db").display())).await.unwrap();

    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 19, 0)));

    // El WAL deja de aceptar escrituras: no se confirma.
    sqlx::raw_sql("ALTER TABLE wal_frames RENAME TO wal_frames_off").execute(&db).await.unwrap();
    assert!(!dev.send(gw.udp_addr, &z_frame(RANGUIL, 20, 0)));
    assert_eq!(Metrics::get(&shared.metrics.wal_errors), 1);

    // El equipo reintenta la misma trama cuando el WAL ya funciona: se guarda.
    sqlx::raw_sql("ALTER TABLE wal_frames_off RENAME TO wal_frames").execute(&db).await.unwrap();
    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 20, 0)));
    assert_eq!(Metrics::get(&shared.metrics.frames_duplicate), 0);
    assert_eq!(shared.store.wal_counts().await.unwrap().pending, 2);
    gw.stop().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn el_receptor_se_recupera_si_el_puerto_estaba_ocupado() {
    let dir = tempfile::tempdir().unwrap();
    let gw = start(dir.path(), None).await;
    let dev = Device::new();
    let shared = gw.shared.clone();

    shared.control.pause_receiver();
    tokio::time::sleep(Duration::from_millis(200)).await;
    // Otro proceso toma el puerto mientras la recepción está en pausa.
    let intruder = UdpSocket::bind(gw.udp_addr).unwrap();
    shared.control.resume_receiver();
    eventually("error al reabrir", async || Metrics::get(&shared.metrics.bind_errors) > 0).await;
    assert!(!dev.send(gw.udp_addr, &z_frame(RANGUIL, 30, 0)));

    // Al liberarse el puerto, el receptor vuelve solo.
    drop(intruder);
    let id = std::cell::Cell::new(31u16);
    eventually("recepción recuperada", async || {
        id.set(id.get() + 1);
        dev.send(gw.udp_addr, &z_frame(RANGUIL, id.get(), 0))
    })
    .await;
    assert!(shared.control.is_receiver_running());
    gw.stop().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn aplica_configuracion_publicada_en_caliente() {
    let dir = tempfile::tempdir().unwrap();
    let gw = start(dir.path(), None).await;
    let first = gw.shared.runtime.load().version;
    let without_zagal = CONFIG.split("[[device]]\nname = \"PARC_57_ZAGAL\"").next().unwrap();
    let id = gw.shared.store.publish_config(without_zagal, "test", "sin zagal").await.unwrap();
    assert!(id > first);
    gw.shared.reload().await.unwrap();
    let runtime = gw.shared.runtime.load();
    assert_eq!(runtime.version, id);
    assert!(!runtime.by_serial.contains_key(&ZAGAL.parse::<Address>().unwrap().serial()));
    gw.stop().await;
}

async fn reset_tables(pg: &PgPool) {
    sqlx::raw_sql(
        r#"
        DROP TABLE IF EXISTS ssr_ranguil, ssr_decimal, parc_57_zagal;
        CREATE TABLE ssr_ranguil (mt_name varchar(255), mt_value varchar(255), mt_time timestamp,
                                  mt_quality varchar(5), mt_time_2 timestamp DEFAULT now());
        -- Tipos distintos, como en algunas tablas reales: deben aceptar los mismos literales.
        CREATE TABLE ssr_decimal (mt_name varchar(255), mt_value numeric(30, 6), mt_time date, mt_quality int);
        CREATE TABLE parc_57_zagal (mt_name varchar(255), mt_value varchar(255), mt_time timestamp, mt_quality varchar(5));
        CREATE OR REPLACE FUNCTION rechazar() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN RAISE EXCEPTION 'trigger de riego roto'; END $$;
        CREATE TRIGGER roto BEFORE INSERT ON parc_57_zagal FOR EACH ROW EXECUTE FUNCTION rechazar();
        "#,
    )
    .execute(pg)
    .await
    .unwrap();
}

async fn count(pg: &PgPool, table: &'static str) -> i64 {
    let sql = match table {
        "ssr_ranguil" => "SELECT count(*) FROM ssr_ranguil",
        "ssr_decimal" => "SELECT count(*) FROM ssr_decimal",
        _ => "SELECT count(*) FROM parc_57_zagal",
    };
    sqlx::query_scalar(sql).fetch_one(pg).await.unwrap()
}

#[tokio::test(flavor = "multi_thread")]
async fn escribe_en_postgres_y_aisla_errores() {
    let Ok(url) = std::env::var("MTGATE_TEST_DATABASE_URL") else {
        eprintln!("MTGATE_TEST_DATABASE_URL no está definida: se omite la prueba con PostgreSQL");
        return;
    };
    let pg = PgPool::connect(&url).await.unwrap();
    reset_tables(&pg).await;

    let dir = tempfile::tempdir().unwrap();
    let gw = start(dir.path(), Some(url)).await;
    let dev = Device::new();
    let shared = gw.shared.clone();

    assert!(dev.send(gw.udp_addr, &z_frame(ZAGAL, 1, 0)));
    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 1, 0b010)));
    assert!(dev.send(gw.udp_addr, &z_frame(DECIMAL, 1, 0)));

    // La trama de Zagal falla, pero no bloquea a las demás.
    eventually("filas de Ranguil y decimal", async || {
        count(&pg, "ssr_ranguil").await == 6 && count(&pg, "ssr_decimal").await == 1
    })
    .await;

    let rows = sqlx::query("SELECT mt_name, mt_value, mt_time::text, mt_quality FROM ssr_ranguil ORDER BY mt_name COLLATE \"C\"")
        .fetch_all(&pg)
        .await
        .unwrap();
    let rows: Vec<(String, String, String, String)> =
        rows.iter().map(|r| (r.get(0), r.get(1), r.get(2), r.get(3))).collect();
    let time = "2026-12-01 08:30:15.25";
    let expected = [
        ("SSR_RANGUIL--slave.AIB17:2", "0"),
        ("SSR_RANGUIL--slave.REG119", "12468"),
        ("SSR_RANGUIL--slave.automatico", "0"),
        ("SSR_RANGUIL--slave.bomba", "1"),
        ("SSR_RANGUIL--slave.caudal", "2.950618"),
        ("SSR_RANGUIL--slave.estanque", "220"),
    ];
    let expected: Vec<_> =
        expected.iter().map(|(n, v)| (n.to_string(), v.to_string(), time.to_string(), "1".to_string())).collect();
    assert_eq!(rows, expected);

    let (value, date): (String, String) =
        sqlx::query_as("SELECT mt_value::text, mt_time::text FROM ssr_decimal").fetch_one(&pg).await.unwrap();
    assert_eq!((value.as_str(), date.as_str()), ("2.950618", "2026-12-01"));

    let zagal = shared.store.wal_recent(ZAGAL.parse::<Address>().unwrap().serial(), 1).await.unwrap();
    assert!(zagal[0].attempts >= 1 && zagal[0].error.as_deref().unwrap().contains("trigger de riego roto"));
    assert_eq!(count(&pg, "parc_57_zagal").await, 0);

    // Escritura en pausa: se sigue confirmando y acumulando.
    shared.control.pause_sink();
    assert!(dev.send(gw.udp_addr, &z_frame(RANGUIL, 2, 0)));
    tokio::time::sleep(Duration::from_millis(1500)).await;
    assert_eq!(count(&pg, "ssr_ranguil").await, 6);
    shared.control.resume_sink();
    eventually("filas después de reanudar", async || count(&pg, "ssr_ranguil").await == 12).await;

    // Al corregir la tabla, el reintento programado entrega la trama de Zagal.
    sqlx::raw_sql("DROP TRIGGER roto ON parc_57_zagal").execute(&pg).await.unwrap();
    eventually("reintento de Zagal", async || count(&pg, "parc_57_zagal").await == 1).await;

    assert_eq!(shared.store.wal_counts().await.unwrap().pending, 0);
    gw.stop().await;
}
