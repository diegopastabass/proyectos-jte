//! Importa la configuración de MT Data Provider: el XML de inicio
//! (`sample.xml`) y el archivo de alias (`mt_aliases`).
//!
//! Las credenciales ODBC del XML se descartan a propósito.

use std::collections::BTreeMap;

use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};

use crate::Error;
use crate::model::{
    Block, Config, Device, FormatName, MsgLog, Server, SpaceName, Timestamp, WordOrderName,
};

/// Resultado de una importación: la configuración y lo que no se pudo trasladar.
#[derive(Debug)]
pub struct Imported {
    pub config: Config,
    pub warnings: Vec<String>,
}

pub fn from_mtdp(xml: &str, aliases: &str) -> Result<Imported, Error> {
    let mut config = Config {
        server: Server::default(),
        database: Default::default(),
        devices: Vec::new(),
    };
    let mut warnings = Vec::new();
    let mut use_aliases = false;
    let mut reader = Reader::from_str(xml);

    loop {
        let event = reader.read_event().map_err(|e| Error::Xml(e.to_string()))?;
        let (element, closes) = match &event {
            Event::Start(e) => (e, false),
            Event::Empty(e) => (e, true),
            Event::Eof => break,
            _ => continue,
        };
        let attrs = attributes(element)?;
        match element.local_name().as_ref() {
            "configure" => {
                use_aliases = read_configure(&attrs, &mut config.server, &mut warnings)?;
            }
            "network" => {
                config.devices.push(read_network(&attrs)?);
                if closes {
                    warnings.push(format!("<network> sin bloques: {}", config.devices.last().unwrap().name));
                }
            }
            "modbus" => {
                let device = config.devices.last_mut().ok_or(Error::Xml("<modbus> fuera de <network>".into()))?;
                device.blocks.push(read_modbus(&attrs)?);
            }
            "mt_config" => warnings.push("se omitieron secciones <mt_config> (configuración remota)".into()),
            _ => {}
        }
    }

    if use_aliases {
        apply_aliases(aliases, &config.server.tag_separator, &mut config.devices, &mut warnings);
    } else if !aliases.trim().is_empty() {
        warnings.push("aliases=\"false\" en <configure>: se ignoró el archivo de alias".into());
    }
    warnings.dedup();
    Ok(Imported { config, warnings })
}

type Attrs = BTreeMap<String, String>;

fn attributes(e: &BytesStart<'_>) -> Result<Attrs, Error> {
    e.attributes()
        .map(|a| {
            let a = a.map_err(|e| Error::Xml(e.to_string()))?;
            let key = a.key.as_ref().to_owned();
            let value = a.normalized_value(XmlVersion::Implicit1_0).map_err(|e| Error::Xml(e.to_string()))?;
            Ok((key, value.trim().to_owned()))
        })
        .collect()
}

fn read_configure(a: &Attrs, server: &mut Server, warnings: &mut Vec<String>) -> Result<bool, Error> {
    if let Some(port) = a.get("udp_port") {
        server.udp_bind.set_port(parse(port, "configure", "udp_port")?);
    }
    if let Some(t) = a.get("timestamp") {
        server.timestamp = timestamp(t, "configure")?;
    }
    if let Some(sep) = a.get("tag_separator") {
        server.tag_separator = sep.clone();
    }
    if let Some(o) = a.get("dreg_order") {
        server.dreg_order = word_order(o, "configure")?;
    }
    if a.get("net_mode").is_some_and(|m| m != "dynamic") {
        warnings.push(format!("net_mode=\"{}\": mtgate solo está probado con \"dynamic\"", a["net_mode"]));
    }
    if ["odbc_user", "odbc_password", "odbc_crypted_password"].iter().any(|k| a.contains_key(*k)) {
        warnings.push("se descartaron las credenciales ODBC; la base se configura con MTGATE_DATABASE_URL".into());
    }
    Ok(a.get("aliases").is_some_and(|v| v == "true"))
}

fn read_network(a: &Attrs) -> Result<Device, Error> {
    let serial_text = a.get("ip_header_receiver").or(a.get("serial_number")).ok_or(Error::Attribute {
        element: "network",
        attribute: "ip_header_receiver",
        value: String::new(),
    })?;
    let serial = serial_text.parse().map_err(|_| Error::Attribute {
        element: "network",
        attribute: "ip_header_receiver",
        value: serial_text.clone(),
    })?;
    Ok(Device {
        name: a.get("name").cloned().unwrap_or_else(|| serial_text.clone()),
        serial,
        enabled: flag(a, "enable", true),
        module_type: a.get("module_type").cloned(),
        timestamp: a.get("timestamp").map(|t| timestamp(t, "network")).transpose()?,
        read_table: a.get("odbc_read_table").cloned(),
        logger_table: a.get("odbc_logger_table").cloned(),
        msg_log: match a.get("odbc_msg_log").map(String::as_str) {
            None | Some("false") => MsgLog::Off,
            Some("true") => MsgLog::All,
            Some("logger") => MsgLog::Logger,
            Some("msg") => MsgLog::Msg,
            Some(other) => return Err(invalid("network", "odbc_msg_log", other)),
        },
        dreg_order: a.get("dreg_order").map(|o| word_order(o, "network")).transpose()?,
        blocks: Vec::new(),
        aliases: BTreeMap::new(),
    })
}

fn read_modbus(a: &Attrs) -> Result<Block, Error> {
    let get = |k: &'static str| a.get(k).ok_or_else(|| invalid("modbus", k, ""));
    Ok(Block {
        slave: a.get("name").cloned().unwrap_or_else(|| "slave".into()),
        slave_id: a.get("id").map(|v| parse(v, "modbus", "id")).transpose()?.unwrap_or(1),
        space: match get("type")?.as_str() {
            "registers" => SpaceName::Registers,
            "analog_inputs" => SpaceName::AnalogInputs,
            "binary_inputs" => SpaceName::BinaryInputs,
            "binary_outputs" => SpaceName::BinaryOutputs,
            other => return Err(invalid("modbus", "type", other)),
        },
        address: parse(get("address")?, "modbus", "address")?,
        size: a.get("size").map(|v| parse(v, "modbus", "size")).transpose()?.unwrap_or(1),
        format: match a.get("format").map(String::as_str) {
            None | Some("int2") => FormatName::Int2,
            Some("int4") => FormatName::Int4,
            Some("long4") => FormatName::Long4,
            Some("long8") => FormatName::Long8,
            Some("float4") => FormatName::Float4,
            Some("float8") => FormatName::Float8,
            Some("bool") => FormatName::Bool,
            Some(other) => return Err(invalid("modbus", "format", other)),
        },
        signed: flag(a, "signed", false),
        dreg_order: a.get("dreg_order").map(|o| word_order(o, "modbus")).transpose()?,
        // En MTDP odbc_data_log vale "false" si no se indica.
        store: flag(a, "odbc_data_log", false),
        enabled: flag(a, "enable", true),
    })
}

/// Cada línea es `<equipo><sep><esclavo>.<tag>` seguido de `,` o `;` y el alias.
fn apply_aliases(text: &str, sep: &str, devices: &mut [Device], warnings: &mut Vec<String>) {
    let mut orphans = 0;
    for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
        let Some((full, alias)) = line.split_once([',', ';']) else {
            warnings.push(format!("línea de alias sin separador: {line}"));
            continue;
        };
        let target = full
            .trim()
            .split_once(sep)
            .and_then(|(name, rest)| devices.iter_mut().find(|d| d.name == name).map(|d| (d, rest)));
        match target {
            Some((device, rest)) => {
                device.aliases.insert(rest.to_owned(), alias.trim().to_owned());
            }
            None => orphans += 1,
        }
    }
    if orphans > 0 {
        warnings.push(format!("{orphans} alias de equipos que no están en el XML"));
    }
}

fn flag(a: &Attrs, key: &str, default: bool) -> bool {
    a.get(key).map_or(default, |v| v == "true")
}

fn parse<T: std::str::FromStr>(v: &str, element: &'static str, attribute: &'static str) -> Result<T, Error> {
    v.parse().map_err(|_| invalid(element, attribute, v))
}

fn timestamp(v: &str, element: &'static str) -> Result<Timestamp, Error> {
    Ok(match v {
        "system" => Timestamp::System,
        "data" => Timestamp::Data,
        "data_utc" => Timestamp::DataUtc,
        "data_local" => Timestamp::DataLocal,
        other => return Err(invalid(element, "timestamp", other)),
    })
}

fn word_order(v: &str, element: &'static str) -> Result<WordOrderName, Error> {
    match v {
        "hi_lo" => Ok(WordOrderName::HiLo),
        "lo_hi" => Ok(WordOrderName::LoHi),
        other => Err(invalid(element, "dreg_order", other)),
    }
}

fn invalid(element: &'static str, attribute: &'static str, value: &str) -> Error {
    Error::Attribute { element, attribute, value: value.to_owned() }
}
