//! The silos of RightPlace's Memory an agent may search, picked by the person of
//! this computer. The choice stays on it, apart from the agent's files: an agent
//! that somebody else changed must not reach other silos here. Only the names
//! and ids of silos are read, never what is in them.
use rp_applet_guest::Ctx;
use serde_json::{json, Value};

use crate::{bad, one_line, R};

/// As many as Core takes for one chat (`agents.start {memorySilos}`).
const MAX_SILOS: usize = 64;

fn silo(row: &Value) -> Option<Value> {
    let id = row["id"].as_str().filter(|id| !id.is_empty() && id.len() <= 128)?;
    Some(json!({ "id": id, "name": one_line(row["name"].as_str().unwrap_or(id)) }))
}

/// The person's own silos. A protected silo, and one an Applet keeps for itself, is not offered.
pub fn list(ctx: &Ctx) -> R {
    let rows = ctx.op("methods.invoke", json!({ "name": "@rightplace/memory.listVisibleSilos", "params": {} }))?;
    let mine = rows.as_array().into_iter().flatten().filter(|row| row["ownerKind"].is_null() && row["protected"] != true);
    Ok(json!({ "silos": mine.filter_map(silo).collect::<Vec<_>>() }))
}

/// The picked silos, each with its name when it was picked. None when nothing can be read.
pub fn picked(ctx: &Ctx, agent: &str) -> Vec<Value> {
    let stored = match ctx.op("viewStateGet", json!({ "key": format!("silos:{agent}") })) {
        Ok(Value::String(text)) => serde_json::from_str(&text).unwrap_or(Value::Null),
        Ok(value) => value,
        Err(_) => Value::Null,
    };
    stored.as_array().into_iter().flatten().filter_map(silo).collect()
}

pub fn pick(ctx: &Ctx, agent: &str, silos: &Value) -> R {
    let rows = silos.as_array().filter(|rows| rows.len() <= MAX_SILOS).ok_or_else(|| bad(format!("silos is a list of at most {MAX_SILOS}")))?;
    let rows: Vec<Value> = rows.iter().map(|row| silo(row).ok_or_else(|| bad("a silo is {id, name}"))).collect::<R<_>>()?;
    ctx.op("viewStateSet", json!({ "key": format!("silos:{agent}"), "valueJson": Value::Array(rows).to_string() }))?;
    Ok(json!({ "ok": true }))
}
