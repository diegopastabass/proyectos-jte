//! Decodificación de tramas del WAL a filas, sin red ni PostgreSQL.

use mt_config::Config;
use mt_proto::{Address, Block, Header, PackedTime, Rtu, Space, ZLogger, ZRecord};
use mtgate::runtime::Runtime;
use mtgate::sink::{Decoded, decode};
use mtgate::store::WalFrame;

const CONFIG: &str = r#"
[server]
timestamp = "system"

[[device]]
name = "SSR_RANGUIL"
serial = "151.22.40.66"
read_table = "SSR_RANGUIL"
logger_table = "SSR_RANGUIL_LOG"
msg_log = "all"

[[device.block]]
space = "analog_inputs"
address = 17
size = 2
format = "bool"

[[device.block]]
space = "registers"
address = 118

[device.aliases]
"slave.REG118" = "estanque"

[[device]]
name = "SOLO_EVENTOS"
serial = "1.2.3.4"
msg_log = "msg"

[[device.block]]
space = "registers"
address = 118
"#;

fn time(minute: u8) -> PackedTime {
    PackedTime { year: 2026, month: 12, day: 1, hour: 8, minute, second: 0, millis: 0 }
}

/// Logger `'z'` con dos registros de AI17 y REG118.
fn logger_frame(serial: &str) -> WalFrame {
    let logger = ZLogger {
        slave: 1,
        blocks: vec![
            Block { space: Space::AnalogInputs, address: 17, count: 1 },
            Block { space: Space::Registers, address: 118, count: 1 },
        ],
        records: vec![
            ZRecord { timestamp: time(0), values: vec![0b01, 210] },
            ZRecord { timestamp: time(15), values: vec![0b10, 205] },
        ],
    };
    let data = logger.encode_data();
    let body = Rtu { slave: Some(1), function: b'z', data: &data }.encode();
    let sender: Address = serial.parse().unwrap();
    let header =
        Header { receiver: Address([127, 0, 0, 1]), sender, frame_id: 9, mode_a: 0, mode_b: 0, len: body.len() as u16 };
    let mut bytes = header.encode().to_vec();
    bytes.extend(body);
    WalFrame { id: 1, received_at: 0, serial: sender.serial(), bytes, attempts: 0 }
}

fn runtime() -> Runtime {
    Runtime::build(1, Config::from_toml(CONFIG).unwrap()).unwrap()
}

#[test]
fn logger_z_va_a_la_tabla_del_logger_con_la_hora_de_cada_registro() {
    let Decoded::Rows(rows) = decode(&runtime(), &logger_frame("151.22.40.66")) else {
        panic!("se esperaban filas");
    };
    let rows: Vec<String> = rows.iter().map(|r| format!("{} {} {} {}", r.table, r.time, r.name, r.value)).collect();
    // Con timestamp = "system" igual se usa la hora de cada registro.
    assert_eq!(
        rows,
        [
            "SSR_RANGUIL_LOG 2026-12-01 08:00:00.000 SSR_RANGUIL--slave.AIB17:0 1",
            "SSR_RANGUIL_LOG 2026-12-01 08:00:00.000 SSR_RANGUIL--slave.AIB17:1 0",
            "SSR_RANGUIL_LOG 2026-12-01 08:00:00.000 SSR_RANGUIL--slave.estanque 210",
            "SSR_RANGUIL_LOG 2026-12-01 08:15:00.000 SSR_RANGUIL--slave.AIB17:0 0",
            "SSR_RANGUIL_LOG 2026-12-01 08:15:00.000 SSR_RANGUIL--slave.AIB17:1 1",
            "SSR_RANGUIL_LOG 2026-12-01 08:15:00.000 SSR_RANGUIL--slave.estanque 205",
        ]
    );
}

#[test]
fn logger_z_se_ignora_si_odbc_msg_log_es_msg() {
    assert!(matches!(decode(&runtime(), &logger_frame("1.2.3.4")), Decoded::Ignored(_)));
}
