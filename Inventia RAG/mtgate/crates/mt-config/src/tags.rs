//! Tags que publica MTDP para cada bloque y su valor a partir de un evento.
//!
//! Nombre crudo: `<equipo><sep><esclavo>.<prefijo><sufijo><dirección>`.
//!
//! | Bloque                        | Tags                                        |
//! |-------------------------------|---------------------------------------------|
//! | `int2`, size N                | `REG<a>` … `REG<a+N-1>`                     |
//! | `long4`/`int4`, size N        | `REGL<a>`, `REGL<a+2>`, …                   |
//! | `float4`, size N              | `REGF<a>`, `REGF<a+2>`, …                   |
//! | `bool`, size N                | `AIB<a>:0` … `AIB<a>:N-1` (N bits)          |
//!
//! `AI` reemplaza a `REG` en `analog_inputs`. El alias, si existe, reemplaza
//! la parte después del punto. Reglas comprobadas contra `mt_items.log`.

use std::collections::HashMap;

use mt_proto::{Format, Space, Value, WordOrder, ZEvent};

use crate::model::{Device, Server, SpaceName};

#[derive(Clone, Debug, PartialEq)]
pub struct Item {
    /// Nombre que se guarda en `mt_name`, con el alias aplicado.
    pub mt_name: String,
    /// Nombre sin alias (`SSR_RANGUIL--slave.REGF832`).
    pub raw_name: String,
    pub slave_id: u8,
    pub space: SpaceName,
    /// Primer registro del valor.
    pub address: u32,
    pub format: Format,
    pub signed: bool,
    pub order: WordOrder,
    /// Bit dentro del registro, para `bool`.
    pub bit: Option<u8>,
    /// Se guarda en la base (`odbc_data_log`).
    pub store: bool,
}

/// Un valor listo para insertar.
#[derive(Clone, Debug, PartialEq)]
pub struct Sample<'a> {
    pub item: &'a Item,
    pub value: Value,
    /// Texto para `mt_value`, como lo escribe MTDP.
    pub text: String,
}

/// Tags de un equipo, preparados para decodificar sus eventos.
#[derive(Clone, Debug)]
pub struct DeviceTags {
    pub items: Vec<Item>,
}

impl DeviceTags {
    pub fn new(device: &Device, server: &Server) -> DeviceTags {
        let device_order = device.dreg_order.unwrap_or(server.dreg_order);
        let mut items = Vec::new();
        for block in device.blocks.iter().filter(|b| b.enabled) {
            let format = block.format.format();
            let order = WordOrder::from(block.dreg_order.unwrap_or(device_order));
            let prefix = match block.space {
                SpaceName::Registers => "REG",
                SpaceName::AnalogInputs => "AI",
                SpaceName::BinaryInputs => "BI",
                SpaceName::BinaryOutputs => "BO",
            };
            let binary = matches!(block.space, SpaceName::BinaryInputs | SpaceName::BinaryOutputs);
            let base = u32::from(block.address);
            for i in 0..u32::from(block.size) {
                let (address, bit, tag) = if binary {
                    (base + i, None, format!("{prefix}{}", base + i))
                } else if format == Format::Bool {
                    // Más de 16 bits seguirían en el registro siguiente (inferido).
                    let (address, bit) = (base + i / 16, (i % 16) as u8);
                    (address, Some(bit), format!("{prefix}B{address}:{bit}"))
                } else {
                    let address = base + i * format.words() as u32;
                    (address, None, format!("{prefix}{}{address}", format.tag_suffix()))
                };
                let short = format!("{}.{tag}", block.slave);
                let alias = device.aliases.get(&short);
                let head = format!("{}{}{}", device.name, server.tag_separator, block.slave);
                items.push(Item {
                    mt_name: format!("{head}.{}", alias.map_or(tag.as_str(), String::as_str)),
                    raw_name: format!("{head}.{tag}"),
                    slave_id: block.slave_id,
                    space: block.space,
                    address,
                    format,
                    signed: block.signed,
                    order,
                    bit,
                    store: block.store,
                });
            }
        }
        DeviceTags { items }
    }

    /// Valores de los tags configurados que el evento trae completos.
    /// Los registros que no están en la configuración se ignoran, como en MTDP.
    pub fn decode<'a>(&'a self, event: &ZEvent) -> Vec<Sample<'a>> {
        let registers: HashMap<(Space, u32), u16> =
            event.readings().map(|r| ((r.space, r.address), r.raw)).collect();
        self.items
            .iter()
            .filter(|item| item.slave_id == event.slave)
            .filter_map(|item| {
                let space = match item.space {
                    SpaceName::Registers => Space::Registers,
                    SpaceName::AnalogInputs => Space::AnalogInputs,
                    _ => return None,
                };
                let words: Option<Vec<u16>> = (0..item.format.words() as u32)
                    .map(|i| registers.get(&(space, item.address + i)).copied())
                    .collect();
                let value = Value::decode(&words?, item.format, item.signed, item.order).ok()?;
                let text = match item.bit {
                    Some(bit) => u8::from(value.bit(bit)?).to_string(),
                    None => value.to_mtdp_string(),
                };
                Some(Sample { item, value, text })
            })
            .collect()
    }
}
