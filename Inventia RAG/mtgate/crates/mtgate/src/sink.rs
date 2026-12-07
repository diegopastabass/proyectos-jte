//! Escritura en PostgreSQL desde el WAL.
//!
//! - Toma tramas pendientes en orden, las decodifica con la configuración
//!   activa y escribe un lote por transacción.
//! - Si el lote falla por un error de datos (un trigger que rechaza, una tabla
//!   que no existe), reintenta trama por trama: una trama mala no detiene a
//!   las demás. La que falla vuelve a intentarse con espera creciente y, tras
//!   [`MAX_ATTEMPTS`], queda como `failed` en el WAL para revisarla.
//! - Si el error es de conexión, no se culpa a ninguna trama: se espera y se
//!   reintenta el mismo lote.

use std::sync::Arc;
use std::time::Duration;

use anyhow::Result;
use mt_config::model::{MsgLog, Timestamp};
use mt_proto::{Frame, Kind, ZEvent, ZMessage};
use sqlx::{AssertSqlSafe, PgPool};
use tokio::sync::watch;

use crate::runtime::{DeviceRuntime, Runtime};
use crate::shared::{Metrics, Shared};
use crate::sql::{Row, insert_batch};
use crate::store::{Status, WalFrame, now_ms};

pub const BATCH: i64 = 200;
pub const MAX_ATTEMPTS: i64 = 10;

pub async fn run(shared: Arc<Shared>, pg: PgPool) -> Result<()> {
    let mut shutdown = shared.control.shutdown_signal();
    let mut backoff = 1u64;
    loop {
        if *shutdown.borrow() {
            return Ok(());
        }
        if shared.control.is_sink_paused() {
            idle(&shared, &mut shutdown, Duration::from_secs(1)).await;
            continue;
        }
        let batch = match shared.store.wal_pending(BATCH).await {
            Ok(b) => b,
            Err(e) => {
                tracing::error!(error = %e, "no se pudo leer el WAL");
                idle(&shared, &mut shutdown, Duration::from_secs(1)).await;
                continue;
            }
        };
        if batch.is_empty() {
            idle(&shared, &mut shutdown, Duration::from_secs(2)).await;
            continue;
        }
        match process(&shared, &pg, batch).await {
            Ok(()) => backoff = 1,
            Err(e) => {
                tracing::warn!(error = %e, espera_s = backoff, "PostgreSQL no disponible; las tramas siguen en el WAL");
                idle(&shared, &mut shutdown, Duration::from_secs(backoff)).await;
                backoff = (backoff * 2).min(60);
            }
        }
    }
}

async fn idle(shared: &Shared, shutdown: &mut watch::Receiver<bool>, max: Duration) {
    tokio::select! {
        _ = shared.control.sink_wake.notified() => {}
        _ = tokio::time::sleep(max) => {}
        _ = shutdown.changed() => {}
    }
}

/// Resultado de decodificar una trama del WAL.
#[derive(Debug, PartialEq)]
pub enum Decoded {
    Rows(Vec<Row>),
    Ignored(String),
    Unsupported(String),
}

async fn process(shared: &Shared, pg: &PgPool, batch: Vec<WalFrame>) -> Result<()> {
    let runtime = shared.runtime.load();
    let mut finished: Vec<(i64, Status, Option<String>)> = Vec::new();
    let mut pending: Vec<(WalFrame, Vec<Row>)> = Vec::new();

    for frame in batch {
        match decode(&runtime, &frame) {
            Decoded::Rows(rows) if rows.is_empty() => {
                finished.push((frame.id, Status::Ignored, Some("el evento no trae tags configurados".into())))
            }
            Decoded::Rows(rows) => pending.push((frame, rows)),
            Decoded::Ignored(why) => finished.push((frame.id, Status::Ignored, Some(why))),
            Decoded::Unsupported(why) => finished.push((frame.id, Status::Unsupported, Some(why))),
        }
    }

    if !pending.is_empty() {
        let all: Vec<Row> = pending.iter().flat_map(|(_, rows)| rows.iter().cloned()).collect();
        match insert(pg, &all).await {
            Ok(()) => {
                Metrics::add(&shared.metrics.rows_inserted, all.len() as u64);
                finished.extend(pending.iter().map(|(f, _)| (f.id, Status::Delivered, None)));
            }
            Err(e) if is_connection_error(&e) => {
                shared.store.wal_finish(&finished).await?;
                return Err(e.into());
            }
            Err(e) => {
                tracing::warn!(error = %e, "el lote falló; se reintenta trama por trama");
                for (frame, rows) in &pending {
                    match insert(pg, rows).await {
                        Ok(()) => {
                            Metrics::add(&shared.metrics.rows_inserted, rows.len() as u64);
                            finished.push((frame.id, Status::Delivered, None));
                        }
                        Err(e) if is_connection_error(&e) => {
                            shared.store.wal_finish(&finished).await?;
                            return Err(e.into());
                        }
                        Err(e) => {
                            Metrics::inc(&shared.metrics.insert_errors);
                            let error = e.to_string();
                            tracing::warn!(wal_id = frame.id, serial = frame.serial, error, "no se pudo insertar la trama");
                            if frame.attempts + 1 >= MAX_ATTEMPTS {
                                finished.push((frame.id, Status::Failed, Some(error)));
                            } else {
                                let wait_ms = 1000 * 2i64.pow(frame.attempts.min(10) as u32);
                                shared.store.wal_retry(frame.id, &error, now_ms() + wait_ms.min(3_600_000)).await?;
                            }
                        }
                    }
                }
            }
        }
    }
    shared.store.wal_finish(&finished).await?;
    Ok(())
}

async fn insert(pg: &PgPool, rows: &[Row]) -> Result<(), sqlx::Error> {
    let sql = insert_batch(rows).map_err(sqlx::Error::Protocol)?;
    let mut tx = pg.begin().await?;
    // `insert_batch` valida las tablas y escapa todos los valores.
    sqlx::raw_sql(AssertSqlSafe(sql)).execute(&mut *tx).await?;
    tx.commit().await
}

fn is_connection_error(e: &sqlx::Error) -> bool {
    matches!(
        e,
        sqlx::Error::Io(_) | sqlx::Error::Tls(_) | sqlx::Error::PoolTimedOut | sqlx::Error::PoolClosed | sqlx::Error::WorkerCrashed
    )
}

/// Filas que corresponden a una trama, según la configuración activa.
pub fn decode(runtime: &Runtime, wal: &WalFrame) -> Decoded {
    let frame = match Frame::parse(&wal.bytes) {
        Ok(f) => f,
        Err(e) => return Decoded::Ignored(format!("trama inválida: {e}")),
    };
    let Some(device) = runtime.by_serial.get(&wal.serial) else {
        return Decoded::Ignored("equipo no configurado".into());
    };
    match frame.kind() {
        Kind::Unsolicited(b'z') => {
            let message = match frame.rtu(true).and_then(|r| ZMessage::parse(&r)) {
                Ok(m) => m,
                Err(e) => return Decoded::Ignored(format!("mensaje 'z' inválido: {e}")),
            };
            match message {
                ZMessage::Event(event) => {
                    if matches!(device.device.msg_log, MsgLog::Off | MsgLog::Logger) {
                        return Decoded::Ignored("odbc_msg_log no guarda eventos de este equipo".into());
                    }
                    let time = timestamp(runtime, device, &event, wal.received_at);
                    Decoded::Rows(rows(device, device.device.read_table(), &event, &time))
                }
                // Cada registro lleva la hora en que el equipo lo guardó, también
                // con `timestamp = "system"`: la hora de recepción no le
                // corresponde (en mt_opc.exe, FUN_0041ef70 siempre usa la del registro).
                ZMessage::Logger(logger) => {
                    if matches!(device.device.msg_log, MsgLog::Off | MsgLog::Msg) {
                        return Decoded::Ignored("odbc_msg_log no guarda loggers de este equipo".into());
                    }
                    let table = device.device.logger_table();
                    Decoded::Rows(
                        logger
                            .events()
                            .flat_map(|event| {
                                let time = record_time(&event, wal.received_at);
                                rows(device, table, &event, &time)
                            })
                            .collect(),
                    )
                }
            }
        }
        Kind::Unsolicited(code) => {
            Decoded::Unsupported(format!("función {code:#04x} ('{}') aún no decodificada", code as char))
        }
        other => Decoded::Ignored(format!("{other:?} sin pedido pendiente")),
    }
}

/// Filas de los tags configurados (y guardados) que trae `event`.
fn rows(device: &DeviceRuntime, table: &str, event: &ZEvent, time: &str) -> Vec<Row> {
    device
        .tags
        .decode(event)
        .into_iter()
        .filter(|s| s.item.store)
        .map(|s| Row { table: table.to_owned(), name: s.item.mt_name.clone(), value: s.text, time: time.to_owned() })
        .collect()
}

/// Hora de los valores en el formato de MTDP (`YYYY-MM-DD HH:MM:SS.mmm`).
///
/// `data`, `data_utc` y `data_local` usan la hora del equipo tal cual, que es
/// lo que hace la configuración actual (`timestamp="data"`); las conversiones
/// de zona de los otros dos modos quedan por confirmar. `system` usa la hora
/// local del servidor al recibir la trama.
fn timestamp(runtime: &Runtime, device: &DeviceRuntime, event: &ZEvent, received_at: i64) -> String {
    let mode = device.device.timestamp.unwrap_or(runtime.config.server.timestamp);
    if mode != Timestamp::System && event.timestamp.is_valid() {
        return event.timestamp.to_string();
    }
    local_time(received_at)
}

/// Hora de un registro de logger: la del equipo si es válida y, si no, la de
/// recepción.
fn record_time(event: &ZEvent, received_at: i64) -> String {
    if event.timestamp.is_valid() { event.timestamp.to_string() } else { local_time(received_at) }
}

fn local_time(received_at: i64) -> String {
    chrono::DateTime::from_timestamp_millis(received_at)
        .unwrap_or_default()
        .with_timezone(&chrono::Local)
        .format("%Y-%m-%d %H:%M:%S%.3f")
        .to_string()
}
