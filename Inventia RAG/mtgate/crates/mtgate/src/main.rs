//! ```text
//! mtgate run [--bind ADDR]                         levanta el servicio
//! mtgate config publish <devices.toml> [--comment TEXTO]
//! mtgate config import-mtdp <sample.xml> <mt_aliases> [--comment TEXTO]
//! mtgate config export | versions | activate <id>
//! mtgate config tables                             SQL para crear las tablas en una base de prueba
//! mtgate wal stats | requeue-failed | requeue-unsupported | recent <serie> [n]
//! mtgate discovered
//! ```
//!
//! Opciones comunes: `--data DIR` (o `MTGATE_DATA`, por defecto `./data`).
//! La URL de PostgreSQL se lee de la variable que indique `database.url_env`
//! (por defecto `MTGATE_DATABASE_URL`). Un servicio en marcha aplica en menos
//! de 5 s la versión que se publique o active.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use mt_config::Config;
use mtgate::store::{Status, Store};
use mtgate::{Gateway, Options};

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        // Colores solo en una terminal: en journalctl se verían como códigos.
        .with_ansi(std::io::IsTerminal::is_terminal(&std::io::stdout()))
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,sqlx=warn".into()),
        )
        .init();

    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let data = take_option(&mut args, "--data")
        .or_else(|| std::env::var("MTGATE_DATA").ok())
        .map_or_else(|| PathBuf::from("data"), PathBuf::from);
    let comment = take_option(&mut args, "--comment").unwrap_or_default();
    let bind = take_option(&mut args, "--bind").map(|b| b.parse()).transpose().context("--bind inválido")?;
    let args: Vec<&str> = args.iter().map(String::as_str).collect();

    match args.as_slice() {
        ["run"] => run(data, bind).await,
        ["config", "publish", file] => {
            let toml = std::fs::read_to_string(file).with_context(|| file.to_string())?;
            publish(&data, &toml, &comment).await
        }
        ["config", "import-mtdp", xml, aliases] => {
            let read = |p: &str| -> Result<String> {
                let bytes = std::fs::read(p).with_context(|| p.to_string())?;
                Ok(String::from_utf8(bytes).unwrap_or_else(|e| e.into_bytes().iter().map(|&b| b as char).collect()))
            };
            let imported = mt_config::import::from_mtdp(&read(xml)?, &read(aliases)?)?;
            for w in &imported.warnings {
                eprintln!("aviso: {w}");
            }
            let comment = if comment.is_empty() { "importado desde MTDP".to_owned() } else { comment };
            publish(&data, &imported.config.to_toml(), &comment).await
        }
        ["config", "export"] => {
            let store = Store::open(&data).await?;
            match store.active_config().await? {
                Some((_, toml)) => print!("{toml}"),
                None => bail!("no hay configuración publicada"),
            }
            Ok(())
        }
        ["config", "tables"] => {
            let store = Store::open(&data).await?;
            let Some((_, toml)) = store.active_config().await? else { bail!("no hay configuración publicada") };
            print!("{}", mtgate::sql::create_tables(&Config::from_toml(&toml)?));
            Ok(())
        }
        ["config", "versions"] => {
            let store = Store::open(&data).await?;
            for v in store.config_versions().await? {
                let when = chrono::DateTime::from_timestamp_millis(v.created_at).unwrap_or_default();
                println!(
                    "{} {:>4}  {}  {:<12} {}",
                    if v.active { "*" } else { " " },
                    v.id,
                    when.with_timezone(&chrono::Local).format("%Y-%m-%d %H:%M"),
                    v.author,
                    v.comment
                );
            }
            Ok(())
        }
        ["config", "activate", id] => {
            let store = Store::open(&data).await?;
            store.activate_version(id.parse().context("id inválido")?).await?;
            write_backup(&store, &data).await?;
            println!("versión {id} activa");
            Ok(())
        }
        ["wal", "stats"] => {
            let c = Store::open(&data).await?.wal_counts().await?;
            println!("pendientes {} | fallidas {} | no soportadas {} | total {}", c.pending, c.failed, c.unsupported, c.total);
            Ok(())
        }
        ["wal", "recent", serial] => recent(&data, serial, 20).await,
        ["wal", "recent", serial, n] => recent(&data, serial, n.parse().context("cantidad inválida")?).await,
        ["wal", "requeue-failed"] => requeue(&data, Status::Failed).await,
        ["wal", "requeue-unsupported"] => requeue(&data, Status::Unsupported).await,
        ["discovered"] => {
            for d in Store::open(&data).await?.discovered().await? {
                let last = chrono::DateTime::from_timestamp_millis(d.last_seen).unwrap_or_default();
                println!(
                    "{} (serie {})  {}  tramas {}  desde {}\n  {}",
                    mt_proto::Address::from_serial(d.serial),
                    d.serial,
                    last.with_timezone(&chrono::Local).format("%Y-%m-%d %H:%M:%S"),
                    d.frames,
                    d.peer,
                    d.last_event.unwrap_or_default()
                );
            }
            Ok(())
        }
        _ => {
            eprintln!("{}", include_str!("main.rs").lines().take(9).map(|l| l.trim_start_matches("//! ")).collect::<Vec<_>>().join("\n"));
            std::process::exit(2);
        }
    }
}

async fn run(data: PathBuf, bind: Option<std::net::SocketAddr>) -> Result<()> {
    let store = Store::open(&data).await?;
    let url_env = match store.active_config().await? {
        Some((_, toml)) => Config::from_toml(&toml)?.database.url_env,
        None => "MTGATE_DATABASE_URL".to_owned(),
    };
    drop(store);
    let database_url = std::env::var(&url_env).ok();
    let gateway = Gateway::start(Options { data_dir: data, bind, database_url }).await?;
    tracing::info!(udp = %gateway.udp_addr, "mtgate en marcha");
    shutdown_signal().await;
    tracing::info!("apagando");
    gateway.stop().await;
    Ok(())
}

async fn shutdown_signal() {
    #[cfg(unix)]
    {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("SIGTERM");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {}
            _ = term.recv() => {}
        }
    }
    #[cfg(not(unix))]
    let _ = tokio::signal::ctrl_c().await;
}

async fn publish(data: &Path, toml: &str, comment: &str) -> Result<()> {
    let config = Config::from_toml(toml)?;
    if let Err(errors) = mtgate::runtime::validate(&config) {
        bail!("la configuración no es válida:\n  {}", errors.join("\n  "));
    }
    let store = Store::open(data).await?;
    let author = std::env::var("USER").unwrap_or_else(|_| "cli".into());
    let id = store.publish_config(toml, &author, comment).await?;
    write_backup(&store, data).await?;
    println!("versión {id} publicada ({} equipos)", config.devices.len());
    Ok(())
}

/// `devices.toml` junto a la base, como respaldo legible de la versión activa.
async fn write_backup(store: &Store, data: &Path) -> Result<()> {
    if let Some((id, toml)) = store.active_config().await? {
        let text = format!("# Versión {id} activa en mtgate.db. Archivo de respaldo: los cambios se publican con `mtgate config publish`.\n\n{toml}");
        std::fs::write(data.join("devices.toml"), text)?;
    }
    Ok(())
}

/// Últimas tramas de un equipo con su estado, tipo y bytes, para diagnóstico.
async fn recent(data: &Path, serial: &str, limit: i64) -> Result<()> {
    let address: mt_proto::Address = serial.parse().context("serie inválida")?;
    let store = Store::open(data).await?;
    for e in store.wal_recent(address.serial(), limit).await? {
        let when = chrono::DateTime::from_timestamp_millis(e.received_at).unwrap_or_default();
        let kind = mt_proto::Frame::parse(&e.bytes).map(|f| format!("{:?}", f.kind())).unwrap_or_else(|err| err.to_string());
        println!(
            "#{} {} desde {} id {:#06x} {} intentos {} {}{}",
            e.id,
            when.with_timezone(&chrono::Local).format("%Y-%m-%d %H:%M:%S%.3f"),
            e.peer,
            e.frame_id,
            e.status,
            e.attempts,
            kind,
            e.error.map(|err| format!(" | {err}")).unwrap_or_default()
        );
        println!("  {}", e.bytes.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" "));
    }
    Ok(())
}

async fn requeue(data: &Path, status: Status) -> Result<()> {
    let n = Store::open(data).await?.wal_requeue(status).await?;
    println!("{n} tramas devueltas a la cola");
    Ok(())
}

fn take_option(args: &mut Vec<String>, name: &str) -> Option<String> {
    let i = args.iter().position(|a| a == name)?;
    args.remove(i);
    (i < args.len()).then(|| args.remove(i))
}
