//! `@rightplace/agent` methods. One Resource is one agent. What the agent is
//! (role, instructions, skills, its own notes) is files in the Resource's
//! folder, and its portrait in the database `agent`; what it noted on this
//! computer is in a device-only database.
//! Design: ../agent-chat/docs/agent-teams-design.md, section 5.7.
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Map, Value};

mod chats;
mod files;
mod portrait;
mod silos;

type R<T = Value> = Result<T, MethodError>;

const APPLET_ID: &str = "@rightplace/agent";
const AGENT_TYPE: &str = "rightplace.agent.agent";
const DB: &str = "device";
const DEVICE_NOTES: &str = "CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  chat_id TEXT,
  chat_title TEXT,
  created_at INTEGER NOT NULL
);";
const MAX_NOTES: i64 = 200;
const MAX_NOTE_CHARS: usize = 1000;
const MAX_OWN_NOTES: usize = 200;
const MAX_INSTRUCTIONS: usize = 64 * 1024;
const COLORS: [&str; 6] = ["#7c3aed", "#0d9488", "#db2777", "#ea580c", "#2563eb", "#64748b"];

rp_applet_guest::methods! {
    health => health,
    list => list,
    get => get,
    save => save,
    setPortrait => set_portrait,
    setNotes => set_notes,
    saveSkill => save_skill,
    deleteSkill => delete_skill,
    remember => remember,
    deleteNote => delete_note,
    listProviders => list_providers,
    listChats => list_chats,
    listSilos => list_silos,
    setSilos => set_silos,
}

fn list_providers(ctx: &Ctx, params: Value) -> R {
    chats::list_providers(ctx, params)
}

fn list_chats(ctx: &Ctx, params: Value) -> R {
    chats::list_chats(ctx, params)
}

fn list_silos(ctx: &Ctx, _params: Value) -> R {
    silos::list(ctx)
}

fn set_silos(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    silos::pick(ctx, &params["silos"])
}

fn bad(message: impl Into<String>) -> MethodError {
    MethodError::coded("invalid_argument", message.into())
}

fn text<'a>(params: &'a Value, key: &str) -> R<&'a str> {
    params[key].as_str().map(str::trim).filter(|value| !value.is_empty()).ok_or_else(|| bad(format!("{key} is required")))
}

/// What an agent is changes only by a person's hand: another person's text, or
/// an agent's own, must not steer it later.
fn person_only() -> R<()> {
    match rp_applet_guest::caller() {
        Some(caller) if caller.kind == "agent" => Err(MethodError::coded("person_only", "Only a person changes an agent. An agent can keep a note with remember.")),
        _ => Ok(()),
    }
}

/// One line: a note is a line of a list.
fn one_line(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn health(_ctx: &Ctx, _params: Value) -> R {
    Ok(json!({ "ok": true, "appletId": APPLET_ID }))
}

/// The Resources of `resource_type` in a project. In a global method this is
/// also what lets it name one of them.
fn resources(ctx: &Ctx, resource_type: &str, project: &str) -> R<Vec<Value>> {
    let rows = ctx.op("resources.listByType", json!({ "resourceType": resource_type }))?;
    Ok(rows.as_array().into_iter().flatten().filter(|row| row["projectId"] == project).cloned().collect())
}

/// The agents of a project, by name. One that cannot be read is listed with what is known.
fn list(ctx: &Ctx, params: Value) -> R {
    let project = text(&params, "projectId")?;
    let portraits = params["portraits"] == true;
    let mut agents = Vec::new();
    for row in resources(ctx, AGENT_TYPE, project)? {
        let read = ctx.op("methods.invoke", json!({ "name": format!("{APPLET_ID}.get"), "params": { "resourceId": row["id"], "portrait": portraits } }));
        let mut agent = Map::new();
        agent.insert("resourceId".into(), row["id"].clone());
        agent.insert("name".into(), row["name"].clone());
        let known = read.unwrap_or(Value::Null);
        for key in ["role", "color", "provider", "model"] {
            agent.insert(key.into(), known[key].clone());
        }
        if portraits {
            agent.insert("portrait".into(), known["portrait"].clone());
        }
        agents.push(Value::Object(agent));
    }
    agents.sort_by_key(|agent| agent["name"].as_str().unwrap_or_default().to_lowercase());
    Ok(json!({ "agents": agents }))
}

fn id_of(ctx: &Ctx) -> R<&str> {
    ctx.resource_id.as_deref().filter(|id| !id.is_empty()).ok_or_else(|| bad("resourceId is required"))
}

/// Everything about one agent; its portrait only when asked for, since it is long and says nothing to a model.
fn get(ctx: &Ctx, params: Value) -> R {
    let id = id_of(ctx)?;
    let resource = ctx.op("resources.get", json!({ "id": id }))?;
    let folder = files::folder(ctx)?;
    let mut agent = files::settings(ctx, &folder);
    if agent["color"].as_str().is_none() {
        agent["color"] = json!(color_for(id));
    }
    agent["resourceId"] = json!(id);
    agent["name"] = resource["name"].clone();
    agent["instructions"] = json!(files::read(ctx, &format!("{folder}/{}", files::INSTRUCTIONS)).unwrap_or_default());
    agent["notes"] = json!(files::notes(ctx, &folder));
    agent["skills"] = Value::Array(files::skills(ctx, &folder));
    agent["silos"] = Value::Array(silos::picked(ctx));
    migrate(ctx)?;
    let notes = ctx.op("resourceDb.query", json!({ "database": DB, "sql": "SELECT id, text, chat_id, chat_title, created_at FROM notes ORDER BY created_at, id", "params": [] }))?;
    agent["deviceNotes"] = notes
        .as_array()
        .into_iter()
        .flatten()
        .map(|row| json!({ "id": row["id"], "text": row["text"], "chatId": row["chat_id"], "chatTitle": row["chat_title"], "createdAt": row["created_at"] }))
        .collect();
    if params["portrait"] == true {
        agent["portrait"] = portrait::read(ctx)?;
    }
    Ok(agent)
}

/// A colour of its own for an agent nobody gave one.
fn color_for(id: &str) -> &'static str {
    COLORS[id.bytes().fold(0usize, |sum, byte| sum.wrapping_mul(31).wrapping_add(byte.into())) % COLORS.len()]
}

/// Changes the given fields; the others stay.
fn save(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    let changes = params["changes"].as_object().ok_or_else(|| bad("changes is required"))?;
    let folder = files::folder(ctx)?;
    let mut settings = files::settings(ctx, &folder);
    let mut changed = false;
    for (key, value) in changes {
        match key.as_str() {
            "role" | "provider" | "model" | "mode" => {
                let value = match value {
                    Value::Null => Value::Null,
                    Value::String(text) if text.chars().count() <= 300 => json!(one_line(text)),
                    _ => return Err(bad(format!("{key} is a text of at most 300 characters"))),
                };
                settings[key] = value;
                changed = true;
            }
            "color" => {
                settings[key] = json!(value.as_str().filter(|color| COLORS.contains(color)).ok_or_else(|| bad("color is not one of the offered colours"))?);
                changed = true;
            }
            "worktree" => {
                settings[key] = json!(value.as_bool().ok_or_else(|| bad("worktree is true or false"))?);
                changed = true;
            }
            "instructions" => {
                let value = value.as_str().filter(|text| text.len() <= MAX_INSTRUCTIONS).ok_or_else(|| bad("instructions are at most 64 KB of text"))?;
                files::write(ctx, &format!("{folder}/{}", files::INSTRUCTIONS), value)?;
            }
            "name" => {
                let name = one_line(value.as_str().unwrap_or_default());
                if name.is_empty() || name.chars().count() > 60 {
                    return Err(bad("name is 1 to 60 characters"));
                }
                ctx.op("resources.update", json!({ "id": id_of(ctx)?, "patch": { "name": name } }))?;
            }
            _ => return Err(bad(format!("{key} cannot be changed"))),
        }
    }
    if changed {
        files::write_settings(ctx, &folder, &settings)?;
    }
    Ok(json!({ "ok": true }))
}

fn set_portrait(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    portrait::write(ctx, &params["image"])?;
    Ok(json!({ "ok": true }))
}

fn set_notes(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    let entries = params["entries"].as_array().ok_or_else(|| bad("entries is required"))?;
    let entries: Vec<String> = entries.iter().filter_map(Value::as_str).map(one_line).filter(|entry| !entry.is_empty()).collect();
    if entries.len() > MAX_OWN_NOTES || entries.iter().any(|entry| entry.chars().count() > MAX_NOTE_CHARS) {
        return Err(bad(format!("an agent has at most {MAX_OWN_NOTES} notes of {MAX_NOTE_CHARS} characters")));
    }
    let folder = files::folder(ctx)?;
    let text: String = entries.iter().map(|entry| format!("- {entry}\n")).collect();
    files::write(ctx, &format!("{folder}/{}", files::NOTES), &text)?;
    Ok(json!({ "ok": true }))
}

fn save_skill(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    let folder = files::folder(ctx)?;
    let body = params["text"].as_str().filter(|body| body.len() <= files::MAX_SKILL).ok_or_else(|| bad("text is a skill of at most 256 KB"))?;
    let id = match params["id"].as_str() {
        Some(id) => files::skill_id(id)?,
        None => files::new_skill_id(ctx, &folder, text(&params, "name")?)?,
    };
    files::write(ctx, &format!("{folder}/{}/{id}/SKILL.md", files::SKILLS), body)?;
    Ok(json!({ "id": id }))
}

fn delete_skill(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    let id = files::skill_id(text(&params, "id")?)?;
    let folder = files::folder(ctx)?;
    ctx.op("project.delete", json!({ "path": format!("{folder}/{}/{id}", files::SKILLS) }))?;
    Ok(json!({ "ok": true }))
}

fn migrate(ctx: &Ctx) -> R<()> {
    ctx.op("resourceDb.migrate", json!({ "database": DB, "migrations": [{ "id": "001", "sql": DEVICE_NOTES }] }))?;
    Ok(())
}

/// A note of the agent on this computer. The same words are kept once; the
/// oldest note goes when there are too many.
fn remember(ctx: &Ctx, params: Value) -> R {
    let note = one_line(text(&params, "text")?);
    if note.chars().count() > MAX_NOTE_CHARS {
        return Err(bad(format!("a note is at most {MAX_NOTE_CHARS} characters")));
    }
    migrate(ctx)?;
    let id = rp_applet_guest::uuid_v4();
    ctx.op(
        "resourceDb.execute",
        json!({ "database": DB,
            "sql": "INSERT INTO notes (id, text, chat_id, chat_title, created_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM notes WHERE text = ?2)",
            "params": [id, note, params["chatId"], params["chatTitle"], rp_applet_guest::now_ms() as i64] }),
    )?;
    ctx.op(
        "resourceDb.execute",
        json!({ "database": DB, "sql": "DELETE FROM notes WHERE id NOT IN (SELECT id FROM notes ORDER BY created_at DESC, id LIMIT ?1)", "params": [MAX_NOTES] }),
    )?;
    Ok(json!({ "ok": true }))
}

fn delete_note(ctx: &Ctx, params: Value) -> R {
    person_only()?;
    let id = text(&params, "id")?;
    migrate(ctx)?;
    ctx.op("resourceDb.execute", json!({ "database": DB, "sql": "DELETE FROM notes WHERE id = ?1", "params": [id] }))?;
    Ok(json!({ "ok": true }))
}

#[cfg(test)]
mod tests;
