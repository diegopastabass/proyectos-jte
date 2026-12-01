//! Configuración activa, validada y lista para usar en caliente.

use std::collections::HashMap;
use std::sync::Arc;

use mt_config::model::AckPolicy;
use mt_config::{Config, Device, DeviceTags};

pub struct DeviceRuntime {
    pub device: Device,
    pub tags: DeviceTags,
}

pub struct Runtime {
    /// Id de la versión en `mtgate.db`; 0 si no hay ninguna publicada.
    pub version: i64,
    pub config: Config,
    pub by_serial: HashMap<u32, Arc<DeviceRuntime>>,
}

impl Runtime {
    pub fn empty() -> Runtime {
        Runtime { version: 0, config: Config::from_toml("").expect("config vacía"), by_serial: HashMap::new() }
    }

    pub fn build(version: i64, config: Config) -> Result<Runtime, Vec<String>> {
        validate(&config)?;
        let by_serial = config
            .devices
            .iter()
            .filter(|d| d.enabled)
            .map(|d| {
                let tags = DeviceTags::new(d, &config.server);
                (d.serial.serial(), Arc::new(DeviceRuntime { device: d.clone(), tags }))
            })
            .collect();
        Ok(Runtime { version, config, by_serial })
    }
}

/// Errores que impiden usar una configuración. El panel los mostrará antes de
/// publicar.
pub fn validate(config: &Config) -> Result<(), Vec<String>> {
    let mut errors = Vec::new();
    if config.server.ack_policy == AckPolicy::AfterDb {
        errors.push("ack_policy = \"after_db\" todavía no está implementado".to_owned());
    }
    let mut serials = HashMap::new();
    let mut names = HashMap::new();
    for d in &config.devices {
        if let Some(other) = serials.insert(d.serial, &d.name) {
            errors.push(format!("la serie {} está en {other} y en {}", d.serial, d.name));
        }
        if names.insert(&d.name, ()).is_some() {
            errors.push(format!("el nombre {} está repetido", d.name));
        }
        for table in [d.read_table(), d.logger_table()] {
            if !is_identifier(table) {
                errors.push(format!("{}: nombre de tabla inválido \"{table}\"", d.name));
            }
        }
    }
    if errors.is_empty() { Ok(()) } else { Err(errors) }
}

/// Nombre de tabla aceptable: letras, dígitos y `_`, sin empezar por dígito.
pub fn is_identifier(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
        && name.len() <= 63
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detecta_series_repetidas_y_tablas_invalidas() {
        let config = Config::from_toml(
            r#"
            [[device]]
            name = "A"
            serial = "1.2.3.4"
            read_table = "ssr_a"
            [[device]]
            name = "B"
            serial = "67305985"
            read_table = "ssr_b; drop table x"
            "#,
        )
        .unwrap();
        let errors = validate(&config).unwrap_err();
        assert_eq!(errors.len(), 2, "{errors:?}");
    }

    #[test]
    fn identificadores() {
        assert!(is_identifier("SSR_RANGUIL") && is_identifier("_x1"));
        assert!(!is_identifier("1abc") && !is_identifier("a-b") && !is_identifier("") && !is_identifier("a\"b"));
    }
}
