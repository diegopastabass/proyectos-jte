//! Construcción de los INSERT hacia las tablas de los clientes.
//!
//! Se usan literales de texto, igual que MTDP, y no parámetros: un literal sin
//! tipo se convierte al tipo de cada columna, y las tablas existentes no son
//! uniformes (`mt_value` es `varchar` o `decimal`; `mt_time` es `timestamp` o
//! `date`). Los valores se escapan aquí y en ningún otro lugar.

use std::collections::BTreeMap;
use std::fmt::Write;

use crate::runtime::is_identifier;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub table: String,
    pub name: String,
    pub value: String,
    pub time: String,
}

/// Literal SQL estándar: comillas simples duplicadas. Se rechaza el carácter
/// NUL, que PostgreSQL no admite en texto.
pub fn literal(s: &str) -> Option<String> {
    if s.contains('\0') {
        return None;
    }
    Some(format!("'{}'", s.replace('\'', "''")))
}

/// Un `INSERT` por tabla, todos juntos. MTDP escribía `insert into SSR_RANGUIL`
/// sin comillas, que PostgreSQL convierte a minúsculas: aquí se pone el nombre
/// en minúsculas y entre comillas, que es lo mismo pero sin ambigüedad.
///
/// `standard_conforming_strings` se fija en la transacción para que la barra
/// invertida nunca escape nada dentro de los literales.
pub fn insert_batch(rows: &[Row]) -> Result<String, String> {
    let mut by_table: BTreeMap<&str, Vec<&Row>> = BTreeMap::new();
    for row in rows {
        if !is_identifier(&row.table) {
            return Err(format!("tabla inválida: {}", row.table));
        }
        by_table.entry(&row.table).or_default().push(row);
    }
    let mut sql = String::from("SET LOCAL standard_conforming_strings = on;\n");
    for (table, rows) in by_table {
        let _ = write!(sql, "INSERT INTO \"{}\" (mt_name, mt_value, mt_time, mt_quality) VALUES ", table.to_lowercase());
        for (i, r) in rows.iter().enumerate() {
            let lit = |s: &str| literal(s).ok_or_else(|| format!("valor con NUL en {}", r.name));
            let _ = write!(
                sql,
                "{}({}, {}, {}, '1')",
                if i == 0 { "" } else { ", " },
                lit(&r.name)?,
                lit(&r.value)?,
                lit(&r.time)?
            );
        }
        sql.push_str(";\n");
    }
    Ok(sql)
}

/// `CREATE TABLE IF NOT EXISTS` para cada tabla de la configuración, con las
/// columnas que escribe MTDP más `mt_time_2` (hora de inserción), como en RDS.
/// Es para bases de prueba: en producción las tablas ya existen y sus tipos
/// varían por cliente.
pub fn create_tables(config: &mt_config::Config) -> String {
    let tables: std::collections::BTreeSet<String> = config
        .devices
        .iter()
        .filter(|d| d.enabled)
        .flat_map(|d| [d.read_table(), d.logger_table()])
        .filter(|t| is_identifier(t))
        .map(str::to_lowercase)
        .collect();
    let mut sql = String::from("-- Generado con `mtgate config tables`. Solo para bases de prueba.\n");
    for t in tables {
        let _ = writeln!(
            sql,
            "CREATE TABLE IF NOT EXISTS \"{t}\" (mt_name varchar(255), mt_value varchar(255), mt_time timestamp, \
             mt_quality varchar(5), mt_time_2 timestamp DEFAULT now());\n\
             CREATE INDEX IF NOT EXISTS \"{t}_name_time\" ON \"{t}\" (mt_name, mt_time_2 DESC);"
        );
    }
    sql
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(table: &str, name: &str) -> Row {
        Row { table: table.into(), name: name.into(), value: "1.5".into(), time: "2026-11-18 14:48:50.500".into() }
    }

    #[test]
    fn agrupa_por_tabla_y_escapa() {
        let sql = insert_batch(&[row("SSR_RANGUIL", "a'b"), row("SSR_RANGUIL", "c"), row("mt_logger", "d")]).unwrap();
        assert_eq!(
            sql,
            "SET LOCAL standard_conforming_strings = on;\n\
             INSERT INTO \"ssr_ranguil\" (mt_name, mt_value, mt_time, mt_quality) VALUES ('a''b', '1.5', '2026-11-18 14:48:50.500', '1'), ('c', '1.5', '2026-11-18 14:48:50.500', '1');\n\
             INSERT INTO \"mt_logger\" (mt_name, mt_value, mt_time, mt_quality) VALUES ('d', '1.5', '2026-11-18 14:48:50.500', '1');\n"
        );
    }

    #[test]
    fn crea_una_tabla_por_destino() {
        let config = mt_config::Config::from_toml(
            "[[device]]\nname = \"A\"\nserial = \"1.2.3.4\"\nread_table = \"SSR_A\"\nlogger_table = \"SSR_A\"\n\
             [[device]]\nname = \"B\"\nserial = \"1.2.3.5\"",
        )
        .unwrap();
        let sql = create_tables(&config);
        for table in ["\"ssr_a\"", "\"mt_read\"", "\"mt_logger\""] {
            assert_eq!(sql.matches(&format!("CREATE TABLE IF NOT EXISTS {table}")).count(), 1, "{sql}");
        }
    }

    #[test]
    fn rechaza_tablas_y_valores_peligrosos() {
        assert!(insert_batch(&[row("x\"; DROP TABLE y; --", "a")]).is_err());
        assert!(insert_batch(&[row("ok", "a\0b")]).is_err());
        assert_eq!(literal(r"\'; DROP"), Some(r"'\''; DROP'".to_owned()));
    }
}
