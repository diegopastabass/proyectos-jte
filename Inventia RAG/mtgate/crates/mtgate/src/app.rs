//! Arranque y apagado ordenado de todas las tareas del servicio.

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result};
use sqlx::postgres::PgPoolOptions;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::shared::{Metrics, Shared};
use crate::store::{Store, now_ms};
use crate::{receiver, sink};

/// Cada cuánto se revisa si hay una versión de configuración nueva.
const CONFIG_POLL: Duration = Duration::from_secs(5);
/// Tramas entregadas o ignoradas que se conservan en el WAL.
const WAL_RETENTION_MS: i64 = 7 * 24 * 3600 * 1000;

pub struct Options {
    pub data_dir: PathBuf,
    /// Reemplaza `server.udp_bind` de la configuración.
    pub bind: Option<SocketAddr>,
    /// URL de PostgreSQL. Sin ella el servicio recibe y guarda en el WAL, pero
    /// no escribe en la base.
    pub database_url: Option<String>,
}

pub struct Gateway {
    pub shared: Arc<Shared>,
    pub udp_addr: SocketAddr,
    tasks: Vec<JoinHandle<()>>,
}

impl Gateway {
    pub async fn start(options: Options) -> Result<Gateway> {
        let store = Store::open(&options.data_dir).await?;
        let shared = Shared::new(store);
        match shared.reload().await? {
            Some(_) => {}
            None => tracing::warn!("no hay configuración publicada: todos los equipos quedarán como detectados"),
        }
        let runtime = shared.runtime.load();
        let bind = options.bind.unwrap_or(runtime.config.server.udp_bind);
        let mut tasks = Vec::new();

        let (ready_tx, ready_rx) = oneshot::channel();
        let s = shared.clone();
        tasks.push(tokio::spawn(async move {
            if let Err(e) = receiver::run(s, bind, Some(ready_tx)).await {
                tracing::error!(error = %e, "el receptor se detuvo");
            }
        }));
        let udp_addr = ready_rx.await.with_context(|| format!("no se pudo abrir UDP en {bind}"))?;

        match options.database_url {
            Some(url) => {
                let pg = PgPoolOptions::new()
                    .max_connections(4)
                    .acquire_timeout(Duration::from_secs(10))
                    .connect_lazy(&url)
                    .context("URL de PostgreSQL inválida")?;
                let s = shared.clone();
                tasks.push(tokio::spawn(async move {
                    if let Err(e) = sink::run(s, pg).await {
                        tracing::error!(error = %e, "la escritura se detuvo");
                    }
                }));
            }
            None => tracing::warn!("sin URL de PostgreSQL: las tramas se acumulan en el WAL"),
        }

        tasks.push(tokio::spawn(watch_config(shared.clone())));
        tasks.push(tokio::spawn(housekeeping(shared.clone())));
        Ok(Gateway { shared, udp_addr, tasks })
    }

    /// Pide a todas las tareas que terminen y espera hasta 10 s.
    pub async fn stop(self) {
        self.shared.control.shutdown();
        let all = futures_join(self.tasks);
        if tokio::time::timeout(Duration::from_secs(10), all).await.is_err() {
            tracing::warn!("algunas tareas no terminaron a tiempo");
        }
    }
}

async fn futures_join(tasks: Vec<JoinHandle<()>>) {
    for t in tasks {
        let _ = t.await;
    }
}

async fn watch_config(shared: Arc<Shared>) {
    let mut shutdown = shared.control.shutdown_signal();
    loop {
        tokio::select! {
            _ = tokio::time::sleep(CONFIG_POLL) => {}
            _ = shutdown.changed() => return,
        }
        if let Err(e) = shared.reload().await {
            tracing::error!(error = %e, "no se aplicó la configuración nueva; sigue la anterior");
        }
    }
}

/// Resumen de métricas cada minuto y limpieza del WAL cada hora.
async fn housekeeping(shared: Arc<Shared>) {
    let mut shutdown = shared.control.shutdown_signal();
    let mut minute = 0u64;
    loop {
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(60)) => {}
            _ = shutdown.changed() => return,
        }
        minute += 1;
        let m = &shared.metrics;
        let wal = shared.store.wal_counts().await.unwrap_or_default();
        tracing::info!(
            recibidas = Metrics::get(&m.frames_received),
            guardadas = Metrics::get(&m.frames_stored),
            duplicadas = Metrics::get(&m.frames_duplicate),
            invalidas = Metrics::get(&m.frames_invalid),
            desconocidas = Metrics::get(&m.frames_unknown_device),
            confirmaciones = Metrics::get(&m.acks_sent),
            filas = Metrics::get(&m.rows_inserted),
            errores_insert = Metrics::get(&m.insert_errors),
            wal_pendientes = wal.pending,
            wal_fallidas = wal.failed,
            "métricas"
        );
        if minute.is_multiple_of(60) {
            match shared.store.wal_prune(now_ms() - WAL_RETENTION_MS).await {
                Ok(n) if n > 0 => tracing::info!(borradas = n, "limpieza del WAL"),
                Ok(_) => {}
                Err(e) => tracing::warn!(error = %e, "no se pudo limpiar el WAL"),
            }
        }
    }
}
