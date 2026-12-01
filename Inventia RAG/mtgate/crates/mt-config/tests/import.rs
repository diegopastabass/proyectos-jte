//! XML con la misma estructura que el `sample.xml` de producción (sin sus
//! credenciales), recortado a dos equipos.

use mt_config::import::from_mtdp;
use mt_config::model::{FormatName, MsgLog, SpaceName, Timestamp, WordOrderName};
use mt_config::{Config, DeviceTags};
use mt_proto::{PackedTime, Rtu, ZEvent};

const XML: &str = r#"<?xml version="1.0"?>
  <opc>
    <configure net_mode="dynamic" udp_port="7110" timestamp="data"
      odbc_log="true" odbc_source="dsn" odbc_user="usuario" odbc_password="secreto"
      aliases="true" updateable="true" debug="false"/>
    <network name="SSR_RANGUIL" ip_receiver="151.22.40.66" udp_port="7110"
      ip_header_receiver="151.22.40.66" ip_header_sender="44.223.64.208"
      module_type="mt101" add_crc="true" odbc_msg_log="true"
      odbc_logger_table="SSR_RANGUIL" odbc_read_table="SSR_RANGUIL" dreg_order="hi_lo" enable="true">
      <modbus name="slave" id="1" type="analog_inputs" address="17" size="3" format="bool" interval="0" odbc_data_log="true" enable="true"/>
      <modbus name="slave" id="1" type="registers" address="118" size="2" format="int2" interval="0" odbc_data_log="true" enable="true"/>
      <modbus name="slave" id="1" type="registers" address="832" size="1" format="float4" dreg_order="lo_hi" odbc_data_log="true" enable="true"/>
      <modbus name="slave" id="1" type="registers" address="834" size="1" format="float4" dreg_order="lo_hi" odbc_data_log="true" enable="true"/>
    </network>
    <network name="SSR_GONZALEZ" ip_header_receiver="151.23.33.21" module_type="mt101" odbc_read_table="SSR_GONZALEZ">
      <modbus name="slave" id="1" type="analog_inputs" address="94" size="1" format="int4" dreg_order="lo_hi" enable="true"/>
    </network>
  </opc>
"#;

const ALIASES: &str = "SSR_RANGUIL--slave.AIB17:0,automatico\r\n\
SSR_RANGUIL--slave.AIB17:1;bomba\r\n\
SSR_RANGUIL--slave.REGF832,caudal\r\n\
SSR_RANGUIL--slave.REG118,estanque\r\n\
\r\n\
OTRO_EQUIPO--slave.AI23,estanque_2\r\n";

#[test]
fn importa_equipos_y_bloques() {
    let imported = from_mtdp(XML, ALIASES).unwrap();
    let c = &imported.config;
    assert_eq!(c.server.timestamp, Timestamp::Data);
    assert_eq!(c.devices.len(), 2);

    let ranguil = &c.devices[0];
    assert_eq!(ranguil.serial.serial(), 1_109_923_479);
    assert_eq!((ranguil.read_table(), ranguil.logger_table()), ("SSR_RANGUIL", "SSR_RANGUIL"));
    assert_eq!(ranguil.msg_log, MsgLog::All);
    assert_eq!(ranguil.blocks[2].dreg_order, Some(WordOrderName::LoHi));
    assert!(ranguil.blocks.iter().all(|b| b.store));
    assert_eq!(ranguil.aliases["slave.AIB17:1"], "bomba");

    let gonzalez = &c.devices[1];
    assert_eq!(gonzalez.logger_table(), "mt_logger");
    assert_eq!((gonzalez.blocks[0].space, gonzalez.blocks[0].format), (SpaceName::AnalogInputs, FormatName::Int4));
    // Sin odbc_data_log, MTDP no guarda el bloque.
    assert!(!gonzalez.blocks[0].store);

    assert!(imported.warnings.iter().any(|w| w.contains("credenciales")));
    assert!(imported.warnings.iter().any(|w| w.contains("1 alias")));
}

#[test]
fn no_copia_credenciales_y_el_toml_vuelve_igual() {
    let config = from_mtdp(XML, ALIASES).unwrap().config;
    let text = config.to_toml();
    assert!(!text.contains("secreto") && !text.contains("usuario") && !text.contains("dsn"));
    assert_eq!(Config::from_toml(&text).unwrap(), config);
}

#[test]
fn expande_tags_como_mtdp() {
    let config = from_mtdp(XML, ALIASES).unwrap().config;
    let names: Vec<String> = config
        .devices
        .iter()
        .flat_map(|d| DeviceTags::new(d, &config.server).items)
        .map(|i| i.mt_name)
        .collect();
    assert_eq!(
        names,
        [
            "SSR_RANGUIL--slave.automatico",
            "SSR_RANGUIL--slave.bomba",
            "SSR_RANGUIL--slave.AIB17:2",
            "SSR_RANGUIL--slave.estanque",
            "SSR_RANGUIL--slave.REG119",
            "SSR_RANGUIL--slave.caudal",
            "SSR_RANGUIL--slave.REGF834",
            "SSR_GONZALEZ--slave.AIL94",
        ]
    );
}

#[test]
fn decodifica_un_evento_con_alias_y_formatos() {
    let config = from_mtdp(XML, ALIASES).unwrap().config;
    let tags = DeviceTags::new(&config.devices[0], &config.server);
    let timestamp = PackedTime { year: 2026, month: 11, day: 18, hour: 14, minute: 48, second: 50, millis: 500 };
    let event = ZEvent {
        slave: 1,
        timestamp,
        blocks: vec![
            mt_proto::Block { space: mt_proto::Space::AnalogInputs, address: 17, count: 1 },
            mt_proto::Block { space: mt_proto::Space::Registers, address: 118, count: 2 },
            mt_proto::Block { space: mt_proto::Space::Registers, address: 832, count: 3 },
        ],
        // AI17 = 0b110 (bomba=1, falla=1); REG118-119; REG832-833 = 2.950618 lo_hi; REG834 sin su par.
        values: vec![0b110, 220, 12468, 0xd6ed, 0x403c, 0x1234],
    };
    // Pasa por bytes para usar el mismo camino que una trama real.
    let data = event.encode_data();
    let event = ZEvent::parse(&Rtu { slave: Some(1), function: b'z', data: &data }).unwrap();

    let got: Vec<(String, String)> =
        tags.decode(&event).into_iter().map(|s| (s.item.mt_name.clone(), s.text)).collect();
    let expected = [
        ("SSR_RANGUIL--slave.automatico", "0"),
        ("SSR_RANGUIL--slave.bomba", "1"),
        ("SSR_RANGUIL--slave.AIB17:2", "1"),
        ("SSR_RANGUIL--slave.estanque", "220"),
        ("SSR_RANGUIL--slave.REG119", "12468"),
        ("SSR_RANGUIL--slave.caudal", "2.950618"),
    ];
    let expected: Vec<(String, String)> = expected.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
    // REGF834 no aparece: el evento no trae REG835.
    assert_eq!(got, expected);
}

#[test]
fn rechaza_valores_invalidos() {
    let xml = XML.replace(r#"format="float4""#, r#"format="float16""#);
    assert!(from_mtdp(&xml, "").is_err());
}
