//! Mensajes espontáneos `'z'` (función 0x7A): bloques de registros con su
//! timestamp.
//!
//! El byte que sigue a la función tiene que ser 0. El siguiente distingue el
//! tipo, igual en `mt_opc.exe` (`FUN_00426840`) y en `uMTDP` de Linux:
//!
//! - `0`: **evento** con los valores actuales ([`ZEvent`]). Va a la tabla de
//!   lectura (`odbc_read_table`).
//! - `K > 0`: **logger** con `K` registros guardados en el equipo
//!   ([`ZLogger`]). Va a la tabla del logger (`odbc_logger_table`).
//!
//! Disposición dentro de `Rtu::data` (`FUN_00422d60` y `FUN_0041ef70` de
//! `mt_opc.exe`):
//!
//! ```text
//! 0      00
//! 1      0 = evento; K = cantidad de registros del logger
//! 2      N-1, con N la cantidad de bloques
//! 3..    N descriptores de 5 bytes:
//!          [0]   espacio: 0 = analog_inputs ("AI"), otro = registers ("REG")
//!          [1-2] dirección inicial (BE)
//!          [3-4] cantidad de registros menos uno (BE)
//! luego  1 registro (evento) o K (logger), cada uno con:
//!          +0  timestamp empaquetado (6 bytes)
//!          +6  valores, 2 bytes BE por registro, en el orden de los bloques
//! ```
//!
//! Pendiente de confirmar con tráfico real: ver §9 de `PROTOCOLO.md`.

use crate::error::{Error, Result, need};
use crate::modbus::{Rtu, function};
use crate::time::PackedTime;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Space {
    /// `analog_inputs` en la configuración; tags `AI<n>`.
    AnalogInputs,
    /// `registers` en la configuración; tags `REG<n>`.
    Registers,
}

impl Space {
    pub fn tag_prefix(self) -> &'static str {
        match self {
            Space::AnalogInputs => "AI",
            Space::Registers => "REG",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Block {
    pub space: Space,
    pub address: u16,
    /// Cantidad real de registros (el campo de la trama más uno).
    pub count: u32,
}

/// Valor crudo de un registro del evento.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reading {
    pub space: Space,
    pub address: u32,
    pub raw: u16,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ZEvent {
    pub slave: u8,
    pub timestamp: PackedTime,
    pub blocks: Vec<Block>,
    /// Valores de todos los bloques, concatenados.
    pub values: Vec<u16>,
}

impl ZEvent {
    pub fn parse(rtu: &Rtu<'_>) -> Result<ZEvent> {
        match ZMessage::parse(rtu)? {
            ZMessage::Event(event) => Ok(event),
            ZMessage::Logger(_) => Err(Error::Malformed("es un logger 'z', no un evento")),
        }
    }

    /// `Rtu::data` de este evento (inverso de [`parse`](Self::parse)).
    pub fn encode_data(&self) -> Vec<u8> {
        let mut out = encode_head(0, &self.blocks);
        encode_record(&mut out, &self.timestamp, &self.values);
        out
    }

    /// Todos los registros del evento, en orden.
    pub fn readings(&self) -> impl Iterator<Item = Reading> + '_ {
        self.blocks
            .iter()
            .flat_map(|b| (0..b.count).map(move |i| (b.space, u32::from(b.address) + i)))
            .zip(&self.values)
            .map(|((space, address), &raw)| Reading { space, address, raw })
    }

    /// `n` registros consecutivos desde `address`, si el evento los trae todos.
    /// Sirve para formatos de varios registros (`long4`, `float4`, ...).
    pub fn registers(&self, space: Space, address: u32, n: usize) -> Option<Vec<u16>> {
        let found: Vec<u16> = (0..n as u32)
            .filter_map(|i| {
                self.readings()
                    .find(|r| r.space == space && r.address == address + i)
                    .map(|r| r.raw)
            })
            .collect();
        (found.len() == n).then_some(found)
    }
}

/// Un registro de un logger `'z'`: la hora en que el equipo lo guardó y los
/// valores de todos los bloques, concatenados.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ZRecord {
    pub timestamp: PackedTime,
    pub values: Vec<u16>,
}

/// Logger `'z'` (subfunción `00 K`, con `K` registros). Cada registro tiene la
/// misma lista de bloques que un evento y su propio timestamp.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ZLogger {
    pub slave: u8,
    pub blocks: Vec<Block>,
    pub records: Vec<ZRecord>,
}

impl ZLogger {
    pub fn parse(rtu: &Rtu<'_>) -> Result<ZLogger> {
        match ZMessage::parse(rtu)? {
            ZMessage::Logger(logger) => Ok(logger),
            ZMessage::Event(_) => Err(Error::Malformed("es un evento 'z', no un logger")),
        }
    }

    /// `Rtu::data` de este logger (inverso de [`parse`](Self::parse)).
    pub fn encode_data(&self) -> Vec<u8> {
        let mut out = encode_head(self.records.len() as u8, &self.blocks);
        for r in &self.records {
            encode_record(&mut out, &r.timestamp, &r.values);
        }
        out
    }

    /// Cada registro como un [`ZEvent`], para decodificarlo con las mismas
    /// reglas de tags que un evento (así lo hace `mt_opc.exe`).
    pub fn events(&self) -> impl Iterator<Item = ZEvent> + '_ {
        self.records.iter().map(|r| ZEvent {
            slave: self.slave,
            timestamp: r.timestamp,
            blocks: self.blocks.clone(),
            values: r.values.clone(),
        })
    }
}

/// Un mensaje `'z'` de cualquiera de los dos tipos.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ZMessage {
    Event(ZEvent),
    Logger(ZLogger),
}

impl ZMessage {
    pub fn parse(rtu: &Rtu<'_>) -> Result<ZMessage> {
        if rtu.function != function::MT_EVENT {
            return Err(Error::Malformed("no es un mensaje 'z'"));
        }
        let slave = rtu.slave.ok_or(Error::Malformed("mensaje 'z' sin byte de esclavo"))?;
        let data = rtu.data;
        need(data, 3)?;
        if data[0] != 0 {
            return Err(Error::Malformed("subfunción de 'z' no soportada"));
        }
        let records = usize::from(data[1]);
        let n = usize::from(data[2]) + 1;
        let mut pos = 3;
        need(data, pos + n * 5)?;
        let blocks: Vec<Block> = data[pos..pos + n * 5]
            .as_chunks::<5>()
            .0
            .iter()
            .map(|d| Block {
                space: if d[0] == 0 { Space::AnalogInputs } else { Space::Registers },
                address: u16::from_be_bytes([d[1], d[2]]),
                count: u32::from(u16::from_be_bytes([d[3], d[4]])) + 1,
            })
            .collect();
        pos += n * 5;

        let total: usize = blocks.iter().map(|b| b.count as usize).sum();
        let record_len = PackedTime::LEN + total * 2;
        // Un evento trae un solo registro; los bytes de más se ignoran.
        need(data, pos + record_len * records.max(1))?;
        let mut parsed = data[pos..]
            .chunks_exact(record_len)
            .take(records.max(1))
            .map(|chunk| {
                let (ts, values) = chunk.split_at(PackedTime::LEN);
                ZRecord {
                    timestamp: PackedTime::decode(ts.try_into().expect("6 bytes")),
                    values: values.as_chunks::<2>().0.iter().map(|&w| u16::from_be_bytes(w)).collect(),
                }
            });

        if records == 0 {
            let ZRecord { timestamp, values } = parsed.next().expect("un registro");
            Ok(ZMessage::Event(ZEvent { slave, timestamp, blocks, values }))
        } else {
            Ok(ZMessage::Logger(ZLogger { slave, blocks, records: parsed.collect() }))
        }
    }
}

/// Subfunción, bloques y descriptores (todo lo que va antes de los registros).
fn encode_head(records: u8, blocks: &[Block]) -> Vec<u8> {
    let mut out = vec![0, records, (blocks.len() - 1) as u8];
    for b in blocks {
        out.push(match b.space {
            Space::AnalogInputs => 0,
            Space::Registers => 1,
        });
        out.extend_from_slice(&b.address.to_be_bytes());
        out.extend_from_slice(&((b.count - 1) as u16).to_be_bytes());
    }
    out
}

fn encode_record(out: &mut Vec<u8>, timestamp: &PackedTime, values: &[u16]) {
    out.extend_from_slice(&timestamp.encode());
    for v in values {
        out.extend_from_slice(&v.to_be_bytes());
    }
}
