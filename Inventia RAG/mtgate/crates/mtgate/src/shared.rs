//! Estado compartido entre el receptor, la escritura y (más adelante) la API
//! del panel: configuración activa, estado por equipo, control y métricas.

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use anyhow::Result;
use arc_swap::ArcSwap;
use mt_config::Config;
use tokio::sync::{Notify, watch};

use crate::runtime::Runtime;
use crate::store::Store;

pub struct Shared {
    pub store: Store,
    pub runtime: ArcSwap<Runtime>,
    pub devices: Mutex<HashMap<u32, DeviceState>>,
    pub metrics: Metrics,
    pub control: Control,
}

impl Shared {
    pub fn new(store: Store) -> Arc<Shared> {
        Arc::new(Shared {
            store,
            runtime: ArcSwap::from_pointee(Runtime::empty()),
            devices: Mutex::new(HashMap::new()),
            metrics: Metrics::default(),
            control: Control::new(),
        })
    }

    /// Carga la versión activa de `mtgate.db` si es distinta de la que está en
    /// uso. Devuelve la versión nueva, o `None` si no cambió.
    pub async fn reload(&self) -> Result<Option<i64>> {
        let Some((version, toml)) = self.store.active_config().await? else {
            return Ok(None);
        };
        if version == self.runtime.load().version {
            return Ok(None);
        }
        let runtime = Runtime::build(version, Config::from_toml(&toml)?)
            .map_err(|errors| anyhow::anyhow!("la versión {version} no es válida: {}", errors.join("; ")))?;
        let devices = runtime.by_serial.len();
        self.runtime.store(Arc::new(runtime));
        tracing::info!(version, devices, "configuración aplicada");
        Ok(Some(version))
    }
}

/// Lo que se sabe de un equipo en tiempo de ejecución.
#[derive(Clone, Debug)]
pub struct DeviceState {
    pub peer: SocketAddr,
    pub last_seen_ms: i64,
    pub last_frame_id: Option<u16>,
    pub frames: u64,
    pub duplicates: u64,
}

/// `true` si `id` repite una trama reciente: está entre el último id recibido
/// y los 8 anteriores, con vuelta del contador (`FUN_0041c860` de MTDP, y
/// `test_repeated_id` de `mtlib.so` en el uMTDP de Linux, que tiene símbolos).
pub fn is_duplicate(last: Option<u16>, id: u16) -> bool {
    last.is_some_and(|last| last.wrapping_sub(id) <= 8)
}

/// Pausa y reanudación del plano de datos (ADMIN.md §2).
pub struct Control {
    receiver_running: watch::Sender<bool>,
    sink_paused: AtomicBool,
    pub sink_wake: Notify,
    shutdown: watch::Sender<bool>,
}

impl Control {
    fn new() -> Control {
        Control {
            receiver_running: watch::Sender::new(true),
            sink_paused: AtomicBool::new(false),
            sink_wake: Notify::new(),
            shutdown: watch::Sender::new(false),
        }
    }

    pub fn pause_receiver(&self) {
        self.receiver_running.send_replace(false);
    }

    pub fn resume_receiver(&self) {
        self.receiver_running.send_replace(true);
    }

    pub fn receiver_running(&self) -> watch::Receiver<bool> {
        self.receiver_running.subscribe()
    }

    pub fn is_receiver_running(&self) -> bool {
        *self.receiver_running.borrow()
    }

    pub fn pause_sink(&self) {
        self.sink_paused.store(true, Ordering::SeqCst);
    }

    pub fn resume_sink(&self) {
        self.sink_paused.store(false, Ordering::SeqCst);
        self.sink_wake.notify_one();
    }

    pub fn is_sink_paused(&self) -> bool {
        self.sink_paused.load(Ordering::SeqCst)
    }

    pub fn shutdown(&self) {
        self.shutdown.send_replace(true);
        self.sink_wake.notify_one();
    }

    pub fn shutdown_signal(&self) -> watch::Receiver<bool> {
        self.shutdown.subscribe()
    }
}

/// Contadores desde que arrancó el proceso.
#[derive(Default)]
pub struct Metrics {
    pub frames_received: AtomicU64,
    pub frames_invalid: AtomicU64,
    pub frames_duplicate: AtomicU64,
    pub frames_unknown_device: AtomicU64,
    pub frames_stored: AtomicU64,
    pub acks_sent: AtomicU64,
    pub rows_inserted: AtomicU64,
    pub insert_errors: AtomicU64,
    pub wal_errors: AtomicU64,
    /// Intentos fallidos de reabrir el puerto UDP al reanudar la recepción.
    pub bind_errors: AtomicU64,
}

impl Metrics {
    pub fn inc(counter: &AtomicU64) {
        counter.fetch_add(1, Ordering::Relaxed);
    }

    pub fn add(counter: &AtomicU64, n: u64) {
        counter.fetch_add(n, Ordering::Relaxed);
    }

    pub fn get(counter: &AtomicU64) -> u64 {
        counter.load(Ordering::Relaxed)
    }
}

#[cfg(test)]
mod tests {
    use super::is_duplicate;

    #[test]
    fn ventana_de_duplicados_como_mtdp() {
        assert!(!is_duplicate(None, 5));
        assert!(is_duplicate(Some(100), 100));
        assert!(is_duplicate(Some(100), 92));
        assert!(!is_duplicate(Some(100), 91), "más de 8 atrás: el equipo reinició su contador");
        assert!(!is_duplicate(Some(100), 101));
        // Vuelta del contador.
        assert!(is_duplicate(Some(3), 65531));
        assert!(!is_duplicate(Some(3), 65530));
        assert!(!is_duplicate(Some(65535), 0));
    }

    /// `test_repeated_id(unsigned short, unsigned short*)` de `mtlib.so` 0.0.7,
    /// traducida literalmente desde el pseudocódigo. `true` = repetida.
    fn inventia(id: u16, last: u16) -> bool {
        if last < 8 { id <= last || last.wrapping_sub(8) <= id } else { id <= last && id >= last - 8 }
    }

    #[test]
    fn coincide_con_test_repeated_id_de_inventia() {
        for last in [0u16, 1, 7, 8, 9, 100, 0x7FFF, 0xFFF7, 0xFFF8, 0xFFFE, 0xFFFF] {
            for id in 0..=u16::MAX {
                assert_eq!(is_duplicate(Some(last), id), inventia(id, last), "último {last}, id {id}");
            }
        }
    }
}
