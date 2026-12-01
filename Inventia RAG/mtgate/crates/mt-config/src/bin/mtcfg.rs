//! Herramienta de configuración.
//!
//! ```text
//! mtcfg import <sample.xml> <mt_aliases> [devices.toml]   genera devices.toml
//! mtcfg check  <devices.toml> <mt_items.log>              compara con los tags de MTDP
//! mtcfg items  <devices.toml> [equipo]                    lista los tags
//! ```

use std::collections::BTreeSet;
use std::fs;
use std::process::ExitCode;

use mt_config::{Config, DeviceTags, import};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let result = match args.as_slice() {
        ["import", xml, aliases] => cmd_import(xml, aliases, None),
        ["import", xml, aliases, out] => cmd_import(xml, aliases, Some(out)),
        ["check", toml, items] => cmd_check(toml, items),
        ["items", toml] => cmd_items(toml, None),
        ["items", toml, device] => cmd_items(toml, Some(device)),
        _ => {
            eprintln!("uso: mtcfg import <sample.xml> <mt_aliases> [devices.toml]");
            eprintln!("     mtcfg check  <devices.toml> <mt_items.log>");
            eprintln!("     mtcfg items  <devices.toml> [equipo]");
            return ExitCode::from(2);
        }
    };
    match result {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::FAILURE
        }
    }
}

/// MTDP escribe sus archivos en Windows-1252; los bytes no ASCII se leen como Latin-1.
fn read_text(path: &str) -> Result<String> {
    let bytes = fs::read(path).map_err(|e| format!("{path}: {e}"))?;
    Ok(match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(e) => e.into_bytes().iter().map(|&b| b as char).collect(),
    })
}

fn cmd_import(xml: &str, aliases: &str, out: Option<&str>) -> Result<bool> {
    let imported = import::from_mtdp(&read_text(xml)?, &read_text(aliases)?)?;
    for w in &imported.warnings {
        eprintln!("aviso: {w}");
    }
    let text = format!(
        "# Generado con `mtcfg import` desde la configuración de MT Data Provider.\n\n{}",
        imported.config.to_toml()
    );
    match out {
        Some(path) => {
            fs::write(path, text)?;
            eprintln!("{} equipos escritos en {path}", imported.config.devices.len());
        }
        None => print!("{text}"),
    }
    Ok(true)
}

fn load(path: &str) -> Result<Config> {
    Ok(Config::from_toml(&read_text(path)?)?)
}

fn cmd_check(toml: &str, items_log: &str) -> Result<bool> {
    let config = load(toml)?;
    let ours: BTreeSet<String> = config
        .devices
        .iter()
        .filter(|d| d.enabled)
        .flat_map(|d| DeviceTags::new(d, &config.server).items)
        .map(|i| i.mt_name)
        .collect();
    let theirs: BTreeSet<String> =
        read_text(items_log)?.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect();

    let missing: Vec<_> = theirs.difference(&ours).collect();
    let extra: Vec<_> = ours.difference(&theirs).collect();
    println!("MTDP: {} tags | mtcfg: {} tags | coinciden: {}", theirs.len(), ours.len(), theirs.intersection(&ours).count());
    for name in &missing {
        println!("  falta  {name}");
    }
    for name in &extra {
        println!("  sobra  {name}");
    }
    Ok(missing.is_empty() && extra.is_empty())
}

fn cmd_items(toml: &str, only: Option<&str>) -> Result<bool> {
    let config = load(toml)?;
    for device in config.devices.iter().filter(|d| only.is_none_or(|n| d.name == n)) {
        println!("{} ({}, serie {})", device.name, device.serial, device.serial.serial());
        for item in DeviceTags::new(device, &config.server).items {
            let bit = item.bit.map(|b| format!(" bit {b}")).unwrap_or_default();
            println!(
                "  {:<45} {:?} {} {:?}{bit}{}",
                item.mt_name,
                item.space,
                item.address,
                item.format,
                if item.store { "" } else { " (no se guarda)" }
            );
        }
    }
    Ok(true)
}
