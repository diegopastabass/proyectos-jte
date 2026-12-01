//! Receptor de equipos MT: reemplazo de MT Data Provider.
//!
//! Flujo y decisiones en `ARQUITECTURA.md` §4; panel de administración (que se
//! montará sobre [`shared::Shared`]) en `ADMIN.md`.

pub mod app;
pub mod receiver;
pub mod runtime;
pub mod shared;
pub mod sink;
pub mod sql;
pub mod store;

pub use app::{Gateway, Options};
