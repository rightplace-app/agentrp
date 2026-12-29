//! What Agent Chat knows, through its methods: providers, and this computer's chats of an agent.
use rp_applet_guest::Ctx;
use serde_json::{json, Value};

use crate::{text, R};

const AGENT_CHAT: &str = "@rightplace/agent-chat";
const CHATS_TYPE: &str = "rightplace.agent-chat.chats";

fn ask(ctx: &Ctx, verb: &str, resource: &Value) -> R {
    Ok(ctx.op("methods.invoke", json!({ "name": format!("{AGENT_CHAT}.{verb}"), "params": { "resourceId": resource["id"] } }))?)
}

/// The Agent Chats that call a project's agents: its own, then the one RightPlace keeps for all projects.
fn places(ctx: &Ctx, project: &str) -> R<Vec<Value>> {
    let rows = ctx.op("resources.listByType", json!({ "resourceType": CHATS_TYPE }))?;
    let (kept, made): (Vec<_>, Vec<_>) = rows.as_array().cloned().unwrap_or_default().into_iter().partition(|row| row["appOwned"] == true);
    Ok(made.into_iter().filter(|row| row["projectId"] == project).chain(kept).collect())
}

/// The providers turned on for chat, each with the models and modes seen in a
/// chat. `available: false` when there is no Agent Chat to ask.
pub fn list_providers(ctx: &Ctx, params: Value) -> R {
    let places = places(ctx, text(&params, "projectId")?)?;
    let Some(first) = places.first() else { return Ok(json!({ "available": false, "providers": [] })) };
    let mut providers = ask(ctx, "listAgents", first)?["agents"].as_array().cloned().unwrap_or_default();
    for place in &places {
        let seen = ask(ctx, "listOptions", place).unwrap_or(Value::Null);
        for provider in &mut providers {
            let known = seen["options"].as_array().into_iter().flatten().find(|row| row["agentId"] == provider["id"]);
            for key in ["models", "modes"] {
                if let Some(values) = known.map(|row| &row[key]).filter(|values| values.as_array().is_some_and(|list| !list.is_empty())) {
                    provider[key] = values.clone();
                }
            }
        }
    }
    Ok(json!({ "available": true, "providers": providers }))
}

/// This computer's chats of an agent, newest first, from every Agent Chat that calls it.
pub fn list_chats(ctx: &Ctx, params: Value) -> R {
    let agent = text(&params, "agentId")?;
    let mut chats = Vec::new();
    for place in places(ctx, text(&params, "projectId")?)? {
        let Ok(listed) = ask(ctx, "listChats", &place) else { continue };
        let listed = listed["chats"].as_array().cloned().unwrap_or_default();
        for chat in listed.iter().filter(|chat| chat["profile"]["id"] == agent) {
            let parent = listed.iter().find(|other| other["id"] == chat["parentChatId"]);
            chats.push(json!({
                "id": chat["id"], "title": chat["title"], "lastUsedAt": chat["lastUsedAt"], "provider": chat["agentId"],
                "parentTitle": parent.map(|parent| parent["title"].clone()), "resourceId": place["id"],
            }));
        }
    }
    chats.sort_by_key(|chat| -chat["lastUsedAt"].as_i64().unwrap_or(0));
    Ok(json!({ "chats": chats }))
}
