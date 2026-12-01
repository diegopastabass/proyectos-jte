//! Modelo de `devices.toml`. Refleja lo que usamos de `sample.xml` (MTDP),
//! sin credenciales: la conexión a la base va por variable de entorno.

use std::collections::BTreeMap;
use std::net::SocketAddr;

use mt_proto::{Address, Format, WordOrder};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    #[serde(default)]
    pub server: Server,
    #[serde(default)]
    pub database: Database,
    #[serde(default, rename = "device")]
    pub devices: Vec<Device>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Server {
    pub udp_bind: SocketAddr,
    pub ack_policy: AckPolicy,
    pub timestamp: Timestamp,
    /// Separador entre equipo y esclavo en los nombres (`tag_separator` de MTDP).
    pub tag_separator: String,
    /// `dreg_order` global de `<configure>`.
    pub dreg_order: WordOrderName,
}

impl Default for Server {
    fn default() -> Self {
        Server {
            udp_bind: SocketAddr::from(([0, 0, 0, 0], 7110)),
            ack_policy: AckPolicy::AfterWal,
            timestamp: Timestamp::System,
            tag_separator: "--".into(),
            dreg_order: WordOrderName::HiLo,
        }
    }
}

/// Cuándo se confirma una trama al equipo. Ver ARQUITECTURA.md §4.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AckPolicy {
    /// Después de guardar la trama cruda en el WAL local.
    AfterWal,
    /// Después de escribir en PostgreSQL (`odbc_error="no_ack"` de MTDP).
    AfterDb,
    /// Apenas llega (comportamiento por defecto de MTDP; solo para pruebas).
    Immediate,
    /// Nunca: modo sombra, mientras MTDP sigue confirmando.
    Never,
}

/// De dónde sale la hora de cada valor (`timestamp` de MTDP).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Timestamp {
    System,
    Data,
    DataUtc,
    DataLocal,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Database {
    /// Variable de entorno con la URL de PostgreSQL.
    pub url_env: String,
}

impl Default for Database {
    fn default() -> Self {
        Database { url_env: "MTGATE_DATABASE_URL".into() }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Device {
    pub name: String,
    /// Número de serie del equipo, con puntos o en decimal.
    #[serde(with = "address_text")]
    pub serial: Address,
    #[serde(default = "yes", skip_serializing_if = "is_true")]
    pub enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub module_type: Option<String>,
    /// Hora propia del equipo; si falta, se usa la de `[server]`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timestamp: Option<Timestamp>,
    /// Tabla de valores actuales (`odbc_read_table`); por defecto `mt_read`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub read_table: Option<String>,
    /// Tabla del logger (`odbc_logger_table`); por defecto `mt_logger`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logger_table: Option<String>,
    /// Qué eventos se guardan (`odbc_msg_log`).
    #[serde(default, skip_serializing_if = "is_default")]
    pub msg_log: MsgLog,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dreg_order: Option<WordOrderName>,
    #[serde(default, rename = "block")]
    pub blocks: Vec<Block>,
    /// Alias por tag, con clave `<esclavo>.<tag>`: `"slave.REGF832" = "caudal"`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub aliases: BTreeMap<String, String>,
}

impl Device {
    pub fn read_table(&self) -> &str {
        self.read_table.as_deref().unwrap_or("mt_read")
    }

    pub fn logger_table(&self) -> &str {
        self.logger_table.as_deref().unwrap_or("mt_logger")
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MsgLog {
    /// Todos los eventos.
    All,
    /// Solo eventos con logger.
    Logger,
    /// Solo eventos con estado actual.
    Msg,
    #[default]
    Off,
}

/// Un `<modbus>` de MTDP: un rango de recursos de un esclavo en un formato.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Block {
    #[serde(default = "default_slave", skip_serializing_if = "is_default_slave")]
    pub slave: String,
    #[serde(default = "one", skip_serializing_if = "is_one")]
    pub slave_id: u8,
    pub space: SpaceName,
    pub address: u16,
    /// Cantidad de valores en `format` (bits, si es `bool`).
    #[serde(default = "one_u16", skip_serializing_if = "is_one_u16")]
    pub size: u16,
    #[serde(default)]
    pub format: FormatName,
    #[serde(default, skip_serializing_if = "is_false")]
    pub signed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dreg_order: Option<WordOrderName>,
    /// Guardar en la base (`odbc_data_log`).
    #[serde(default = "yes", skip_serializing_if = "is_true")]
    pub store: bool,
    #[serde(default = "yes", skip_serializing_if = "is_true")]
    pub enabled: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpaceName {
    Registers,
    AnalogInputs,
    BinaryInputs,
    BinaryOutputs,
}

/// Formato tal como se escribe en la configuración. `int4` aparece en
/// `sample.xml` aunque el manual no lo nombra; MTDP lo trata como `long4`
/// (genera tags `AIL<n>`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FormatName {
    #[default]
    Int2,
    Int4,
    Long4,
    Long8,
    Float4,
    Float8,
    Bool,
}

impl FormatName {
    pub fn format(self) -> Format {
        match self {
            FormatName::Int2 => Format::Int2,
            FormatName::Int4 | FormatName::Long4 => Format::Long4,
            FormatName::Long8 => Format::Long8,
            FormatName::Float4 => Format::Float4,
            FormatName::Float8 => Format::Float8,
            FormatName::Bool => Format::Bool,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WordOrderName {
    #[default]
    HiLo,
    LoHi,
}

impl From<WordOrderName> for WordOrder {
    fn from(w: WordOrderName) -> Self {
        match w {
            WordOrderName::HiLo => WordOrder::HiLo,
            WordOrderName::LoHi => WordOrder::LoHi,
        }
    }
}

fn yes() -> bool {
    true
}
fn one() -> u8 {
    1
}
fn one_u16() -> u16 {
    1
}
fn default_slave() -> String {
    "slave".into()
}
fn is_default_slave(s: &str) -> bool {
    s == "slave"
}
fn is_one(v: &u8) -> bool {
    *v == 1
}
fn is_one_u16(v: &u16) -> bool {
    *v == 1
}
fn is_true(b: &bool) -> bool {
    *b
}
fn is_false(b: &bool) -> bool {
    !*b
}
fn is_default<T: Default + PartialEq>(v: &T) -> bool {
    *v == T::default()
}

mod address_text {
    use mt_proto::Address;
    use serde::{Deserialize, Deserializer, Serializer, de::Error};

    pub fn serialize<S: Serializer>(a: &Address, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(a)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Address, D::Error> {
        String::deserialize(d)?.parse().map_err(D::Error::custom)
    }
}
