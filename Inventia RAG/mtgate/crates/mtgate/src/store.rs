//! Almacén local `mtgate.db` (SQLite en modo WAL): versiones de configuración,
//! WAL de tramas y equipos detectados.

use std::path::Path;
use std::str::FromStr;
use std::time::Duration;

use anyhow::{Context, Result, bail};
use mt_config::Config;
use sqlx::Row;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqlitePoolOptions, SqliteSynchronous};

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS config_versions (
    id         INTEGER PRIMARY KEY,
    created_at INTEGER NOT NULL,
    author     TEXT    NOT NULL,
    comment    TEXT    NOT NULL,
    toml       TEXT    NOT NULL,
    active     INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS config_versions_active ON config_versions (active) WHERE active = 1;

CREATE TABLE IF NOT EXISTS wal_frames (
    id              INTEGER PRIMARY KEY,
    received_at     INTEGER NOT NULL,
    peer            TEXT    NOT NULL,
    serial          INTEGER NOT NULL,
    frame_id        INTEGER NOT NULL,
    bytes           BLOB    NOT NULL,
    status          TEXT    NOT NULL DEFAULT 'pending',
    attempts        INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0,
    error           TEXT,
    done_at         INTEGER
);
CREATE INDEX IF NOT EXISTS wal_frames_pending ON wal_frames (status, next_attempt_at, id);
CREATE INDEX IF NOT EXISTS wal_frames_serial ON wal_frames (serial, id);

CREATE TABLE IF NOT EXISTS discovered_devices (
    serial     INTEGER PRIMARY KEY,
    first_seen INTEGER NOT NULL,
    last_seen  INTEGER NOT NULL,
    peer       TEXT    NOT NULL,
    frames     INTEGER NOT NULL,
    last_event TEXT
);
"#;

/// Estado de una trama en el WAL.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Pending,
    /// Sus filas están en PostgreSQL.
    Delivered,
    /// No genera filas (equipo no configurado, respuesta sin pedido, ...).
    Ignored,
    /// Tipo de mensaje que todavía no se sabe decodificar. Se conserva para
    /// re-decodificarlo cuando exista el decodificador.
    Unsupported,
    /// Falló demasiadas veces; espera revisión.
    Failed,
}

impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Status::Pending => "pending",
            Status::Delivered => "delivered",
            Status::Ignored => "ignored",
            Status::Unsupported => "unsupported",
            Status::Failed => "failed",
        }
    }
}

#[derive(Clone, Debug)]
pub struct NewFrame<'a> {
    pub received_at: i64,
    pub peer: String,
    pub serial: u32,
    pub frame_id: u16,
    pub bytes: &'a [u8],
}

#[derive(Clone, Debug)]
pub struct WalFrame {
    pub id: i64,
    pub received_at: i64,
    pub serial: u32,
    pub bytes: Vec<u8>,
    pub attempts: i64,
}

#[derive(Clone, Debug)]
pub struct WalEntry {
    pub id: i64,
    pub received_at: i64,
    pub peer: String,
    pub frame_id: u16,
    pub bytes: Vec<u8>,
    pub status: String,
    pub attempts: i64,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct WalCounts {
    pub pending: i64,
    pub failed: i64,
    pub unsupported: i64,
    pub total: i64,
}

#[derive(Clone, Debug)]
pub struct VersionInfo {
    pub id: i64,
    pub created_at: i64,
    pub author: String,
    pub comment: String,
    pub active: bool,
}

#[derive(Clone, Debug)]
pub struct Discovered {
    pub serial: u32,
    pub first_seen: i64,
    pub last_seen: i64,
    pub peer: String,
    pub frames: i64,
    pub last_event: Option<String>,
}

#[derive(Clone)]
pub struct Store {
    pool: SqlitePool,
}

impl Store {
    pub async fn open(dir: &Path) -> Result<Store> {
        std::fs::create_dir_all(dir).with_context(|| format!("no se pudo crear {}", dir.display()))?;
        let options = SqliteConnectOptions::from_str("sqlite://")?
            .filename(dir.join("mtgate.db"))
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal)
            // FULL: una trama confirmada al equipo sobrevive a un corte de luz.
            .synchronous(SqliteSynchronous::Full)
            .busy_timeout(Duration::from_secs(5));
        let pool = SqlitePoolOptions::new().max_connections(4).connect_with(options).await?;
        sqlx::raw_sql(SCHEMA).execute(&pool).await?;
        Ok(Store { pool })
    }

    // --- configuración -------------------------------------------------

    /// Versión activa: `(id, toml)`.
    pub async fn active_config(&self) -> Result<Option<(i64, String)>> {
        let row = sqlx::query("SELECT id, toml FROM config_versions WHERE active = 1")
            .fetch_optional(&self.pool)
            .await?;
        Ok(row.map(|r| (r.get(0), r.get(1))))
    }

    pub async fn active_version(&self) -> Result<Option<i64>> {
        Ok(sqlx::query_scalar("SELECT id FROM config_versions WHERE active = 1")
            .fetch_optional(&self.pool)
            .await?)
    }

    /// Guarda una versión nueva y la deja activa. `toml` debe ser válido.
    pub async fn publish_config(&self, toml: &str, author: &str, comment: &str) -> Result<i64> {
        Config::from_toml(toml)?;
        let mut tx = self.pool.begin().await?;
        sqlx::query("UPDATE config_versions SET active = 0 WHERE active = 1").execute(&mut *tx).await?;
        let id = sqlx::query(
            "INSERT INTO config_versions (created_at, author, comment, toml, active) VALUES (?, ?, ?, ?, 1)",
        )
        .bind(now_ms())
        .bind(author)
        .bind(comment)
        .bind(toml)
        .execute(&mut *tx)
        .await?
        .last_insert_rowid();
        tx.commit().await?;
        Ok(id)
    }

    /// Vuelve a activar una versión anterior.
    pub async fn activate_version(&self, id: i64) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        let exists: Option<i64> = sqlx::query_scalar("SELECT id FROM config_versions WHERE id = ?")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
        if exists.is_none() {
            bail!("no existe la versión {id}");
        }
        sqlx::query("UPDATE config_versions SET active = 0 WHERE active = 1").execute(&mut *tx).await?;
        sqlx::query("UPDATE config_versions SET active = 1 WHERE id = ?").bind(id).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }

    pub async fn config_versions(&self) -> Result<Vec<VersionInfo>> {
        let rows = sqlx::query("SELECT id, created_at, author, comment, active FROM config_versions ORDER BY id DESC")
            .fetch_all(&self.pool)
            .await?;
        Ok(rows
            .into_iter()
            .map(|r| VersionInfo {
                id: r.get(0),
                created_at: r.get(1),
                author: r.get(2),
                comment: r.get(3),
                active: r.get::<i64, _>(4) == 1,
            })
            .collect())
    }

    // --- WAL -----------------------------------------------------------

    /// Guarda una trama. Al volver, la trama ya está en disco y se puede confirmar.
    pub async fn wal_insert(&self, f: &NewFrame<'_>) -> Result<i64> {
        Ok(sqlx::query(
            "INSERT INTO wal_frames (received_at, peer, serial, frame_id, bytes) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(f.received_at)
        .bind(&f.peer)
        .bind(i64::from(f.serial))
        .bind(i64::from(f.frame_id))
        .bind(f.bytes)
        .execute(&self.pool)
        .await?
        .last_insert_rowid())
    }

    /// Tramas pendientes cuyo próximo intento ya venció, en orden de llegada.
    pub async fn wal_pending(&self, limit: i64) -> Result<Vec<WalFrame>> {
        let rows = sqlx::query(
            "SELECT id, received_at, serial, bytes, attempts FROM wal_frames \
             WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY id LIMIT ?",
        )
        .bind(now_ms())
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;
        Ok(rows
            .into_iter()
            .map(|r| WalFrame {
                id: r.get(0),
                received_at: r.get(1),
                serial: r.get::<i64, _>(2) as u32,
                bytes: r.get(3),
                attempts: r.get(4),
            })
            .collect())
    }

    /// Cierra tramas (entregadas, ignoradas, no soportadas o fallidas).
    pub async fn wal_finish(&self, done: &[(i64, Status, Option<String>)]) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        let now = now_ms();
        for (id, status, error) in done {
            sqlx::query("UPDATE wal_frames SET status = ?, error = ?, done_at = ? WHERE id = ?")
                .bind(status.as_str())
                .bind(error)
                .bind(now)
                .bind(id)
                .execute(&mut *tx)
                .await?;
        }
        tx.commit().await?;
        Ok(())
    }

    /// Registra un intento fallido y programa el siguiente.
    pub async fn wal_retry(&self, id: i64, error: &str, next_attempt_at: i64) -> Result<()> {
        sqlx::query("UPDATE wal_frames SET attempts = attempts + 1, error = ?, next_attempt_at = ? WHERE id = ?")
            .bind(error)
            .bind(next_attempt_at)
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Devuelve a la cola las tramas fallidas o no soportadas (por ejemplo,
    /// después de corregir una tabla o de agregar un decodificador).
    pub async fn wal_requeue(&self, status: Status) -> Result<u64> {
        Ok(sqlx::query(
            "UPDATE wal_frames SET status = 'pending', attempts = 0, next_attempt_at = 0, error = NULL, done_at = NULL \
             WHERE status = ?",
        )
        .bind(status.as_str())
        .execute(&self.pool)
        .await?
        .rows_affected())
    }

    /// Últimas tramas de un equipo, de la más nueva a la más antigua.
    pub async fn wal_recent(&self, serial: u32, limit: i64) -> Result<Vec<WalEntry>> {
        let rows = sqlx::query(
            "SELECT id, received_at, peer, frame_id, bytes, status, attempts, error FROM wal_frames \
             WHERE serial = ? ORDER BY id DESC LIMIT ?",
        )
        .bind(i64::from(serial))
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;
        Ok(rows
            .into_iter()
            .map(|r| WalEntry {
                id: r.get(0),
                received_at: r.get(1),
                peer: r.get(2),
                frame_id: r.get::<i64, _>(3) as u16,
                bytes: r.get(4),
                status: r.get(5),
                attempts: r.get(6),
                error: r.get(7),
            })
            .collect())
    }

    pub async fn wal_counts(&self) -> Result<WalCounts> {
        let row = sqlx::query(
            "SELECT COALESCE(SUM(status = 'pending'), 0), COALESCE(SUM(status = 'failed'), 0), \
                    COALESCE(SUM(status = 'unsupported'), 0), COUNT(*) FROM wal_frames",
        )
        .fetch_one(&self.pool)
        .await?;
        Ok(WalCounts { pending: row.get(0), failed: row.get(1), unsupported: row.get(2), total: row.get(3) })
    }

    /// Borra tramas entregadas o ignoradas más antiguas que `older_than_ms`.
    /// Las fallidas y las no soportadas se conservan siempre.
    pub async fn wal_prune(&self, older_than_ms: i64) -> Result<u64> {
        Ok(sqlx::query("DELETE FROM wal_frames WHERE status IN ('delivered', 'ignored') AND received_at < ?")
            .bind(older_than_ms)
            .execute(&self.pool)
            .await?
            .rows_affected())
    }

    // --- equipos detectados ---------------------------------------------

    pub async fn discovered_seen(&self, serial: u32, peer: &str, at: i64, last_event: Option<&str>) -> Result<()> {
        sqlx::query(
            "INSERT INTO discovered_devices (serial, first_seen, last_seen, peer, frames, last_event) \
             VALUES (?, ?, ?, ?, 1, ?) \
             ON CONFLICT (serial) DO UPDATE SET last_seen = excluded.last_seen, peer = excluded.peer, \
             frames = frames + 1, last_event = COALESCE(excluded.last_event, last_event)",
        )
        .bind(i64::from(serial))
        .bind(at)
        .bind(at)
        .bind(peer)
        .bind(last_event)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn discovered(&self) -> Result<Vec<Discovered>> {
        let rows = sqlx::query(
            "SELECT serial, first_seen, last_seen, peer, frames, last_event FROM discovered_devices ORDER BY last_seen DESC",
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(rows
            .into_iter()
            .map(|r| Discovered {
                serial: r.get::<i64, _>(0) as u32,
                first_seen: r.get(1),
                last_seen: r.get(2),
                peer: r.get(3),
                frames: r.get(4),
                last_event: r.get(5),
            })
            .collect())
    }

    pub async fn forget_discovered(&self, serial: u32) -> Result<()> {
        sqlx::query("DELETE FROM discovered_devices WHERE serial = ?")
            .bind(i64::from(serial))
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
