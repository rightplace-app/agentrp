//! The files of an agent, in its Resource's folder (paths relative to the project folder).
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

use crate::{bad, R};

pub const INSTRUCTIONS: &str = "instructions.md";
pub const MEMORY: &str = "memory.md";
pub const SKILLS: &str = "skills";
const SETTINGS: &str = "agent.json";
const KEYS: [&str; 6] = ["role", "color", "provider", "model", "mode", "worktree"];
pub const MAX_SKILL: usize = 256 * 1024;

pub fn folder(ctx: &Ctx) -> R<String> {
    let config = ctx.op("resource.getConfig", json!({}))?;
    let folder = config["folderPath"].as_str().map(|path| path.trim_end_matches('/')).unwrap_or_default();
    if folder.is_empty() {
        return Err(MethodError::coded("no_folder", "This agent has no folder on this computer yet."));
    }
    Ok(folder.to_owned())
}

/// A file's text; `None` when there is none.
pub fn read(ctx: &Ctx, path: &str) -> Option<String> {
    if ctx.op("project.exists", json!({ "path": path })).ok()? != json!(true) {
        return None;
    }
    ctx.op("project.readFile", json!({ "path": path })).ok()?.as_str().map(str::to_owned)
}

pub fn write(ctx: &Ctx, path: &str, content: &str) -> R<()> {
    ctx.op("project.writeFile", json!({ "path": path, "content": content }))?;
    Ok(())
}

/// The settings of `agent.json`, one entry per known key; what is missing or unreadable is null.
pub fn settings(ctx: &Ctx, folder: &str) -> Value {
    let stored: Value = read(ctx, &format!("{folder}/{SETTINGS}")).and_then(|raw| serde_json::from_str(&raw).ok()).unwrap_or(Value::Null);
    let mut settings = json!({});
    for key in KEYS {
        settings[key] = stored[key].clone();
    }
    settings["worktree"] = json!(stored["worktree"] == true);
    settings
}

pub fn write_settings(ctx: &Ctx, folder: &str, settings: &Value) -> R<()> {
    let text = serde_json::to_string_pretty(settings).map_err(|_| bad("the settings are not JSON"))?;
    write(ctx, &format!("{folder}/{SETTINGS}"), &format!("{text}\n"))
}

/// The entries of the agent's own memory: the list lines of `memory.md`.
pub fn memory(ctx: &Ctx, folder: &str) -> Vec<String> {
    let text = read(ctx, &format!("{folder}/{MEMORY}")).unwrap_or_default();
    text.lines().filter_map(|line| line.trim().strip_prefix("- ")).map(|line| line.trim().to_owned()).filter(|line| !line.is_empty()).collect()
}

/// The agent's skills: each a folder with a `SKILL.md`, with its absolute path for the agent to read.
pub fn skills(ctx: &Ctx, folder: &str) -> Vec<Value> {
    let root = format!("{folder}/{SKILLS}");
    if ctx.op("project.exists", json!({ "path": root })).ok() != Some(json!(true)) {
        return Vec::new();
    }
    let entries = ctx.op("project.readDir", json!({ "path": root })).unwrap_or(Value::Null);
    let mut ids: Vec<&str> = entries.as_array().into_iter().flatten().filter(|entry| entry["type"] == "directory").filter_map(|entry| entry["name"].as_str()).collect();
    ids.sort_unstable();
    ids.iter()
        .filter_map(|id| {
            let file = format!("{root}/{id}/SKILL.md");
            let text = read(ctx, &file)?;
            let path = ctx.op("project.resolvePath", json!({ "path": file })).ok().and_then(|path| path.as_str().map(str::to_owned));
            Some(json!({ "id": id, "name": header(&text, "name").unwrap_or_else(|| (*id).to_owned()), "description": header(&text, "description").unwrap_or_default(), "path": path, "text": text }))
        })
        .collect()
}

/// A field of the text's front matter (`---` lines), unquoted.
pub fn header(text: &str, key: &str) -> Option<String> {
    let mut lines = text.lines();
    if lines.next()?.trim() != "---" {
        return None;
    }
    lines.take_while(|line| line.trim() != "---").find_map(|line| {
        let value = line.strip_prefix(key)?.trim_start().strip_prefix(':')?.trim();
        let value = value.trim_matches(|quote| quote == '"' || quote == '\'').trim();
        (!value.is_empty()).then(|| value.to_owned())
    })
}

/// A skill's folder name: lower-case letters, digits and hyphens, so it cannot leave the folder.
pub fn skill_id(id: &str) -> R<String> {
    let ok = !id.is_empty() && id.len() <= 64 && !id.starts_with('-') && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if ok { Ok(id.to_owned()) } else { Err(bad("a skill id is lower-case letters, digits and hyphens")) }
}

pub fn new_skill_id(ctx: &Ctx, folder: &str, name: &str) -> R<String> {
    let mut base = String::new();
    for character in name.to_lowercase().chars() {
        if character.is_ascii_alphanumeric() {
            base.push(character);
        } else if !base.is_empty() && !base.ends_with('-') {
            base.push('-');
        }
    }
    let base = base.trim_matches('-').chars().take(56).collect::<String>().trim_matches('-').to_owned();
    let base = if base.is_empty() { "skill".to_owned() } else { base };
    for number in 1..100 {
        let id = if number == 1 { base.clone() } else { format!("{base}-{number}") };
        if ctx.op("project.exists", json!({ "path": format!("{folder}/{SKILLS}/{id}") }))? != json!(true) {
            return Ok(id);
        }
    }
    Err(bad("there are too many skills with this name"))
}
