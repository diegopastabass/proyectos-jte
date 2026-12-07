//! Receptor UDP: valida, descarta duplicados, guarda en el WAL y confirma.
//!
//! El orden es el de ARQUITECTURA.md §4. Con `ack_policy = "after_wal"`, la
//! confirmación sale solo cuando la trama ya está en disco.

use std::net::SocketAddr;
use std::sync::Arc;

use anyhow::Result;
use mt_config::model::AckPolicy;
use mt_proto::{Frame, Kind, ZEvent, ZMessage};
use serde_json::json;
use tokio::net::UdpSocket;
use tokio::sync::oneshot;

use crate::shared::{DeviceState, Metrics, Shared, is_duplicate};
use crate::store::{NewFrame, now_ms};

/// Espera entre intentos de abrir el puerto al reanudar.
const REBIND_RETRY: std::time::Duration = std::time::Duration::from_secs(2);

/// Escucha en `bind` hasta que se pide apagar. Mientras la recepción está en
/// pausa el socket queda cerrado. `ready` recibe la dirección real (útil con
/// puerto 0 en las pruebas); al reanudar se vuelve a usar la misma.
///
/// Solo falla si el puerto no se puede abrir al arrancar. Si no se puede
/// volver a abrir después de una pausa (otro proceso lo tomó), se reintenta
/// cada [`REBIND_RETRY`] hasta lograrlo, se pause de nuevo o se apague.
pub async fn run(shared: Arc<Shared>, bind: SocketAddr, ready: Option<oneshot::Sender<SocketAddr>>) -> Result<()> {
    let mut running = shared.control.receiver_running();
    let mut shutdown = shared.control.shutdown_signal();
    let mut bind = bind;
    let mut ready = ready;
    let mut buf = vec![0u8; 2048];

    loop {
        if *shutdown.borrow() {
            return Ok(());
        }
        if !*running.borrow_and_update() {
            tracing::warn!("recepción en pausa: socket UDP cerrado");
            tokio::select! {
                _ = running.wait_for(|r| *r) => {}
                _ = shutdown.changed() => return Ok(()),
            }
        }
        let socket = match UdpSocket::bind(bind).await {
            Ok(s) => s,
            // Al arrancar, el error se informa a quien inicia el servicio.
            Err(e) if ready.is_some() => return Err(e.into()),
            Err(e) => {
                Metrics::inc(&shared.metrics.bind_errors);
                tracing::error!(%bind, error = %e, "no se pudo reabrir el puerto UDP; se reintenta");
                tokio::select! {
                    _ = tokio::time::sleep(REBIND_RETRY) => {}
                    _ = running.changed() => {}
                    _ = shutdown.changed() => return Ok(()),
                }
                continue;
            }
        };
        bind = socket.local_addr()?;
        tracing::info!(%bind, "escuchando UDP");
        if let Some(tx) = ready.take() {
            let _ = tx.send(bind);
        }
        loop {
            tokio::select! {
                received = socket.recv_from(&mut buf) => match received {
                    Ok((n, peer)) => handle(&shared, &socket, &buf[..n], peer).await,
                    Err(e) => tracing::warn!(error = %e, "error de recepción UDP"),
                },
                _ = running.changed() => if !*running.borrow() { break },
                _ = shutdown.changed() => return Ok(()),
            }
        }
    }
}

async fn handle(shared: &Shared, socket: &UdpSocket, datagram: &[u8], peer: SocketAddr) {
    let m = &shared.metrics;
    Metrics::inc(&m.frames_received);

    let frame = match Frame::parse(datagram) {
        Ok(f) => f,
        Err(e) => {
            Metrics::inc(&m.frames_invalid);
            tracing::debug!(%peer, error = %e, len = datagram.len(), "trama inválida");
            return;
        }
    };
    let kind = frame.kind();
    match kind {
        // No enviamos pedidos todavía: una confirmación no tiene a quién corresponder.
        Kind::Confirmation => return,
        Kind::Secure | Kind::Text | Kind::Unknown => {
            Metrics::inc(&m.frames_invalid);
            tracing::debug!(%peer, ?kind, "trama no soportada");
            return;
        }
        _ => {}
    }

    let serial = frame.header.sender.serial();
    let now = now_ms();
    let runtime = shared.runtime.load();
    let known = runtime.by_serial.contains_key(&serial);
    let policy = runtime.config.server.ack_policy;

    let duplicate = {
        let mut devices = shared.devices.lock().expect("mutex de equipos");
        let state = devices.entry(serial).or_insert(DeviceState {
            peer,
            last_seen_ms: now,
            last_frame_id: None,
            frames: 0,
            duplicates: 0,
        });
        state.peer = peer;
        state.last_seen_ms = now;
        // El id se registra recién cuando la trama está en el WAL (más abajo):
        // si se registrara antes y el WAL fallara, el reintento del equipo se
        // tomaría por duplicado y se perdería.
        let dup = is_duplicate(state.last_frame_id, frame.header.frame_id);
        if dup {
            state.duplicates += 1;
        }
        dup
    };

    if duplicate {
        Metrics::inc(&m.frames_duplicate);
        if policy != AckPolicy::Never {
            ack(shared, socket, &frame, peer).await;
        }
        return;
    }
    if policy == AckPolicy::Immediate {
        ack(shared, socket, &frame, peer).await;
    }

    let stored = shared
        .store
        .wal_insert(&NewFrame {
            received_at: now,
            peer: peer.to_string(),
            serial,
            frame_id: frame.header.frame_id,
            bytes: datagram,
        })
        .await;
    if let Err(e) = stored {
        // Sin confirmación: el equipo reintentará y no se pierde nada.
        Metrics::inc(&m.wal_errors);
        tracing::error!(error = %e, serial, "no se pudo guardar la trama en el WAL");
        return;
    }
    Metrics::inc(&m.frames_stored);
    if let Some(state) = shared.devices.lock().expect("mutex de equipos").get_mut(&serial) {
        state.last_frame_id = Some(frame.header.frame_id);
        state.frames += 1;
    }
    if policy == AckPolicy::AfterWal {
        ack(shared, socket, &frame, peer).await;
    }

    if !known {
        Metrics::inc(&m.frames_unknown_device);
        let summary = summarize(&frame, kind);
        if let Err(e) = shared.store.discovered_seen(serial, &peer.to_string(), now, summary.as_deref()).await {
            tracing::warn!(error = %e, serial, "no se pudo registrar el equipo detectado");
        }
    }
    shared.control.sink_wake.notify_one();
}

async fn ack(shared: &Shared, socket: &UdpSocket, frame: &Frame<'_>, peer: SocketAddr) {
    let Some(bytes) = frame.ack() else { return };
    match socket.send_to(&bytes, peer).await {
        Ok(_) => Metrics::inc(&shared.metrics.acks_sent),
        Err(e) => tracing::warn!(%peer, error = %e, "no se pudo enviar la confirmación"),
    }
}

/// Resumen del último evento de un equipo no configurado, para el asistente
/// de alta del panel.
fn summarize(frame: &Frame<'_>, kind: Kind) -> Option<String> {
    let value = match kind {
        Kind::Unsolicited(b'z') => match frame.rtu(true).and_then(|r| ZMessage::parse(&r)).ok()? {
            ZMessage::Event(event) => describe("z", &event, None),
            ZMessage::Logger(logger) => {
                let last = logger.events().last()?;
                describe("z-logger", &last, Some(logger.records.len()))
            }
        },
        other => json!({ "kind": format!("{other:?}") }),
    };
    Some(value.to_string())
}

/// Bloques y valores de un evento (o del último registro de un logger).
fn describe(kind: &str, event: &ZEvent, records: Option<usize>) -> serde_json::Value {
    let mut value = json!({
        "kind": kind,
        "slave": event.slave,
        "time": event.timestamp.to_string(),
        "blocks": event.blocks.iter().map(|b| json!({
            "space": b.space.tag_prefix(),
            "address": b.address,
            "count": b.count,
        })).collect::<Vec<_>>(),
        "readings": event.readings().take(256).map(|r| json!([
            format!("{}{}", r.space.tag_prefix(), r.address),
            r.raw,
        ])).collect::<Vec<_>>(),
    });
    if let Some(n) = records {
        value["records"] = json!(n);
    }
    value
}
