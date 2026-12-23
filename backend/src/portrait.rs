//! The agents' portraits: one small picture each, kept as BLOBs in the Resource's
//! database `agent`. It is part of what the agent is, so it is not in the
//! device-only database of the notes.
use rp_applet_guest::Ctx;
use serde_json::{json, Value};

use crate::{bad, R};

const DB: &str = "agent";
const TABLE: &str = "CREATE TABLE portrait (
  agent_id TEXT PRIMARY KEY NOT NULL,
  mime TEXT NOT NULL,
  image BLOB NOT NULL,
  updated_at INTEGER NOT NULL
);";
/// The page sends a square of 256 pixels, which is far smaller.
const MAX_BYTES: usize = 256 * 1024;

fn migrate(ctx: &Ctx) -> R<()> {
    ctx.op("resourceDb.migrate", json!({ "database": DB, "migrations": [{ "id": "001", "sql": TABLE }] }))?;
    Ok(())
}

/// The picture as a `data:` address, or null.
pub fn read(ctx: &Ctx, agent: &str) -> R {
    migrate(ctx)?;
    let rows = ctx.op("resourceDb.query", json!({ "database": DB, "sql": "SELECT mime, image FROM portrait WHERE agent_id = ?1", "params": [agent] }))?;
    // A BLOB is answered as base64.
    Ok(match (rows[0]["mime"].as_str(), rows[0]["image"].as_str()) {
        (Some(mime), Some(image)) => json!(format!("data:{mime};base64,{image}")),
        _ => Value::Null,
    })
}

/// Keeps `image` (base64 of a JPEG, PNG or WebP file), or takes the portrait away when it is null.
pub fn write(ctx: &Ctx, agent: &str, image: &Value) -> R<()> {
    if image.is_null() {
        migrate(ctx)?;
        ctx.op("resourceDb.execute", json!({ "database": DB, "sql": "DELETE FROM portrait WHERE agent_id = ?1", "params": [agent] }))?;
        return Ok(());
    }
    let bytes = image.as_str().filter(|text| text.len() <= MAX_BYTES * 4 / 3 + 4).and_then(decode).ok_or_else(|| bad("image is a picture of at most 256 KB, as base64"))?;
    let mime = kind(&bytes).ok_or_else(|| bad("A portrait is a JPEG, PNG or WebP picture."))?;
    migrate(ctx)?;
    // Parameters carry no bytes: the BLOB is written as a literal of hexadecimal digits only.
    let hex: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    ctx.op(
        "resourceDb.execute",
        json!({ "database": DB,
            "sql": format!("INSERT INTO portrait (agent_id, mime, image, updated_at) VALUES (?3, ?1, x'{hex}', ?2) ON CONFLICT (agent_id) DO UPDATE SET mime = excluded.mime, image = excluded.image, updated_at = excluded.updated_at"),
            "params": [mime, rp_applet_guest::now_ms() as i64, agent] }),
    )?;
    Ok(())
}

/// What the bytes are, by how they begin; the sender's word is not taken.
fn kind(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, ..] => Some("image/png"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        _ => None,
    }
}

fn decode(text: &str) -> Option<Vec<u8>> {
    let digits = text.trim_end_matches('=').as_bytes();
    let mut bytes = Vec::with_capacity(digits.len() * 3 / 4);
    let (mut held, mut bits) = (0u32, 0u32);
    for digit in digits {
        let value = match digit {
            b'A'..=b'Z' => digit - b'A',
            b'a'..=b'z' => digit - b'a' + 26,
            b'0'..=b'9' => digit - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        held = (held << 6 | u32::from(value)) & 0xffff;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            bytes.push((held >> bits) as u8);
        }
    }
    Some(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rp_applet_guest::testing::set_op_handler;
    use std::{cell::RefCell, rc::Rc};

    const JPEG: &str = "/9j/4AAQ";

    #[test]
    fn a_portrait_is_kept_as_a_blob_and_only_a_picture_is_taken() {
        let ran: Rc<RefCell<Vec<Value>>> = Rc::default();
        let seen = ran.clone();
        set_op_handler(move |name, params| {
            if name == "resourceDb.execute" {
                seen.borrow_mut().push(params.clone());
            }
            Ok(if name == "resourceDb.query" { json!([{ "mime": "image/jpeg", "image": JPEG }]) } else { json!(1) })
        });
        let ctx = Ctx { applet_id: crate::APPLET_ID.into(), resource_id: Some("a-1".into()) };
        write(&ctx, "kai", &json!(JPEG)).unwrap();
        assert!(ran.borrow()[0]["sql"].as_str().unwrap().contains("x'ffd8ffe00010'"));
        assert_eq!((&ran.borrow()[0]["database"], &ran.borrow()[0]["params"][0]), (&json!("agent"), &json!("image/jpeg")));
        write(&ctx, "kai", &Value::Null).unwrap();
        assert_eq!((&ran.borrow()[1]["sql"], &ran.borrow()[1]["params"]), (&json!("DELETE FROM portrait WHERE agent_id = ?1"), &json!(["kai"])));
        for refused in [json!("PHN2Zz4="), json!("not base64!"), json!(3), json!(""), json!("A".repeat(MAX_BYTES * 2))] {
            assert!(write(&ctx, "kai", &refused).is_err());
        }
        assert_eq!(ran.borrow().len(), 2);
        assert_eq!(read(&ctx, "kai").unwrap(), "data:image/jpeg;base64,/9j/4AAQ");
    }
}
