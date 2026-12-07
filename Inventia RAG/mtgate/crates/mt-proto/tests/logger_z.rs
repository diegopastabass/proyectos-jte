//! Logger `'z'` (subfunción `00 K`) armado a mano con la disposición que
//! comparten `mt_opc.exe` (`FUN_0041ef70`) y `uMTDP` de Linux. Es sintético:
//! reemplazarlo por tramas capturadas en producción apenas existan.

use mt_proto::{Frame, Kind, Rtu, Space, ZEvent, ZLogger, ZMessage};

/// Contenido Modbus (sin CRC): 2 registros de AI17 y REG118..=119.
const DATA: [u8; 37] = [
    0x00, 0x02, // logger con 2 registros
    0x01, // 2 bloques
    0x00, 0x00, 0x11, 0x00, 0x00, // AI 17, 1 registro
    0x01, 0x00, 0x76, 0x00, 0x01, // REG 118, 2 registros
    // registro 1: 2026-11-18 14:48:50.500
    0x40, 0x00, 0x76, 0x19, 0x35, 0x51, //
    0x00, 0x02, 0x00, 0x64, 0x00, 0x65, // AI17 = 2, REG118 = 100, REG119 = 101
    // registro 2: 2026-11-18 14:49:00.000
    0x00, 0x00, 0x76, 0x20, 0x35, 0x51, //
    0x00, 0x03, 0x00, 0x66, 0x00, 0x67, // AI17 = 3, REG118 = 102, REG119 = 103
];

fn rtu(data: &[u8]) -> Rtu<'_> {
    Rtu { slave: Some(1), function: b'z', data }
}

#[test]
fn decodifica_cada_registro_con_su_hora() {
    let logger = ZLogger::parse(&rtu(&DATA)).unwrap();
    assert_eq!(logger.slave, 1);
    assert_eq!(logger.blocks.len(), 2);
    assert_eq!(logger.records.len(), 2);

    let rows: Vec<String> = logger
        .events()
        .flat_map(|e| {
            let time = e.timestamp.to_string();
            e.readings()
                .map(|r| format!("{time} {}{}={}", r.space.tag_prefix(), r.address, r.raw))
                .collect::<Vec<_>>()
        })
        .collect();
    assert_eq!(
        rows,
        [
            "2026-11-18 14:48:50.500 AI17=2",
            "2026-11-18 14:48:50.500 REG118=100",
            "2026-11-18 14:48:50.500 REG119=101",
            "2026-11-18 14:49:00.000 AI17=3",
            "2026-11-18 14:49:00.000 REG118=102",
            "2026-11-18 14:49:00.000 REG119=103",
        ]
    );
    let second = logger.events().nth(1).unwrap();
    assert_eq!(second.registers(Space::Registers, 118, 2), Some(vec![102, 103]));
}

#[test]
fn distingue_evento_de_logger() {
    assert!(matches!(ZMessage::parse(&rtu(&DATA)), Ok(ZMessage::Logger(_))));
    assert!(ZEvent::parse(&rtu(&DATA)).is_err());

    // El mismo contenido con K = 0 y un solo registro es un evento.
    let mut event = DATA[..25].to_vec();
    event[1] = 0;
    assert!(matches!(ZMessage::parse(&rtu(&event)), Ok(ZMessage::Event(_))));
    assert!(ZLogger::parse(&rtu(&event)).is_err());
}

#[test]
fn encode_reproduce_el_contenido() {
    assert_eq!(ZLogger::parse(&rtu(&DATA)).unwrap().encode_data(), DATA);
}

#[test]
fn rechaza_registros_incompletos() {
    assert!(ZLogger::parse(&rtu(&DATA[..DATA.len() - 1])).is_err());
}

#[test]
fn rechaza_primer_byte_distinto_de_cero() {
    // mt_opc y uMTDP solo atienden 'z' con el byte siguiente a la función en 0.
    let mut data = DATA.to_vec();
    data[0] = 1;
    assert!(ZMessage::parse(&rtu(&data)).is_err());
}

#[test]
fn trama_completa_se_clasifica_como_espontanea() {
    use mt_proto::{Address, Header};
    let body = rtu(&DATA).encode();
    let header = Header {
        receiver: Address([52, 207, 191, 146]),
        sender: "151.22.40.66".parse().unwrap(),
        frame_id: 7,
        mode_a: 0,
        mode_b: 0,
        len: body.len() as u16,
    };
    let mut bytes = header.encode().to_vec();
    bytes.extend(body);
    let frame = Frame::parse(&bytes).unwrap();
    assert_eq!(frame.kind(), Kind::Unsolicited(b'z'));
    assert_eq!(ZLogger::parse(&frame.rtu(true).unwrap()).unwrap().records.len(), 2);
}
