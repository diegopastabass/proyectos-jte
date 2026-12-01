//! Configuración de los equipos MT.
//!
//! - [`model`]: `devices.toml`, versionado en git y sin credenciales.
//! - [`import`]: genera ese modelo desde la configuración de MTDP
//!   (`sample.xml` + `mt_aliases`).
//! - [`tags`]: expande cada bloque a los tags que publica MTDP
//!   (`SSR_RANGUIL--slave.caudal`) y convierte eventos en valores.

pub mod import;
pub mod model;
pub mod tags;

use std::fmt;

pub use model::{Block, Config, Device, Server};
pub use tags::{DeviceTags, Item, Sample};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    Xml(String),
    Attribute { element: &'static str, attribute: &'static str, value: String },
    Toml(String),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Xml(e) => write!(f, "XML inválido: {e}"),
            Error::Attribute { element, attribute, value } => {
                write!(f, "valor inválido en <{element} {attribute}=\"{value}\">")
            }
            Error::Toml(e) => write!(f, "devices.toml inválido: {e}"),
        }
    }
}

impl std::error::Error for Error {}

impl Config {
    pub fn from_toml(text: &str) -> Result<Config, Error> {
        toml::from_str(text).map_err(|e| Error::Toml(e.to_string()))
    }

    pub fn to_toml(&self) -> String {
        toml::to_string_pretty(self).expect("el modelo siempre se puede serializar")
    }
}
