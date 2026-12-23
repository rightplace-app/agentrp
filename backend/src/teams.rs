//! Teams: a leader, and plans it picks from. A plan is steps in order; a step is
//! agents that work at the same time, each with its part. Every team is one
//! file, `teams/<id>.json`, so that a shared Resource brings its teams.
//! Design: ../agent-chat/docs/agent-teams-phase4-plan.md, section 3a.
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Value};

use crate::{bad, files, name_of, one_line, text, R};

const TEAMS: &str = "teams";
const MAX_PLANS: usize = 24;
const MAX_STEPS: usize = 8;
/// As many as work at once for one chat (Agent Chat's rule).
const MAX_AT_ONCE: usize = 4;
const MAX_PART: usize = 2000;
const MAX_READINGS: i64 = 2;
/// How many of a plan's last uses are kept for the leader's next choice.
const MAX_RUNS: usize = 20;

fn file(ctx: &Ctx, team: &str) -> R<String> {
    Ok(format!("{}/{TEAMS}/{}.json", files::root(ctx)?, files::plain_id(team)?))
}

fn read(ctx: &Ctx, team: &str) -> R {
    let gone = || MethodError::coded("not_found", "There is no such team here any more.");
    let mut stored: Value = files::read(ctx, &file(ctx, team)?).and_then(|raw| serde_json::from_str(&raw).ok()).ok_or_else(gone)?;
    stored["id"] = json!(team);
    if !stored["plans"].is_array() {
        stored["plans"] = json!([]);
    }
    Ok(stored)
}

fn write(ctx: &Ctx, team: &str, value: &Value) -> R<()> {
    let mut stored = value.clone();
    if let Some(fields) = stored.as_object_mut() {
        fields.remove("id");
    }
    let raw = serde_json::to_string_pretty(&stored).map_err(|_| bad("the team is not JSON"))?;
    files::write(ctx, &file(ctx, team)?, &format!("{raw}\n"))
}

pub fn list(ctx: &Ctx, root: &str) -> Vec<Value> {
    files::names(ctx, &format!("{root}/{TEAMS}"), "file").iter().filter_map(|name| name.strip_suffix(".json")).filter_map(|id| read(ctx, id).ok()).collect()
}

pub fn get(ctx: &Ctx, params: &Value) -> R {
    read(ctx, text(params, "teamId")?)
}

fn short(value: &Value, what: &str, most: usize) -> R<String> {
    let value = value.as_str().unwrap_or_default().trim();
    if value.chars().count() > most { Err(bad(format!("{what} is at most {most} characters"))) } else { Ok(value.to_owned()) }
}

/// A plan as it is kept: known fields only, and what it was used for before.
pub fn plan(given: &Value, kept: Option<&Value>) -> R {
    let steps = given["steps"].as_array().filter(|steps| !steps.is_empty() && steps.len() <= MAX_STEPS).ok_or_else(|| bad(format!("a plan has 1 to {MAX_STEPS} steps")))?;
    let mut clean = Vec::new();
    for step in steps {
        let mut agents: Vec<Value> = Vec::new();
        for member in step["agents"].as_array().into_iter().flatten() {
            let id = files::plain_id(member["agent"].as_str().unwrap_or_default())?;
            if agents.iter().any(|other| other["agent"] == json!(id)) {
                return Err(bad("an agent is once in a step"));
            }
            agents.push(json!({ "agent": id, "part": short(&member["part"], "a part", MAX_PART)? }));
        }
        if agents.len() > MAX_AT_ONCE {
            return Err(bad(format!("at most {MAX_AT_ONCE} agents work in one step")));
        }
        let readings = step["readings"].as_i64().unwrap_or(0);
        if !(0..=MAX_READINGS).contains(&readings) {
            return Err(bad("readings is 0, 1 or 2"));
        }
        clean.push(json!({ "name": short(&step["name"], "a step's name", 60)?, "agents": agents, "readings": readings }));
    }
    let id = match given["id"].as_str() {
        Some(id) => files::plain_id(id)?,
        None => files::new_id(given["name"].as_str().unwrap_or_default()),
    };
    let runs = kept.map_or(json!([]), |kept| kept["runs"].clone());
    Ok(json!({ "id": id, "name": name_of(&given["name"])?, "when": short(&given["when"], "when to use it", 300)?, "steps": clean, "runs": if runs.is_array() { runs } else { json!([]) } }))
}

/// Makes a team, or changes the given fields of one.
pub fn save(ctx: &Ctx, params: &Value) -> R {
    let changes = params["changes"].as_object().ok_or_else(|| bad("changes is required"))?;
    let (id, mut team) = match params["teamId"].as_str() {
        Some(id) => (id.to_owned(), read(ctx, id)?),
        None => (files::new_id(changes.get("name").and_then(Value::as_str).unwrap_or_default()), json!({ "name": "Team", "leader": null, "plans": [] })),
    };
    for (key, value) in changes {
        match key.as_str() {
            "name" => team["name"] = json!(name_of(value)?),
            "leader" => team["leader"] = if value.is_null() { Value::Null } else { json!(files::plain_id(value.as_str().unwrap_or_default())?) },
            "plans" => {
                let plans = value.as_array().filter(|plans| plans.len() <= MAX_PLANS).ok_or_else(|| bad(format!("a team has at most {MAX_PLANS} plans")))?;
                let kept = team["plans"].as_array().cloned().unwrap_or_default();
                team["plans"] = plans.iter().map(|given| plan(given, kept.iter().find(|old| old["id"].is_string() && old["id"] == given["id"]))).collect::<R<Vec<_>>>()?.into();
            }
            _ => return Err(bad(format!("{key} cannot be changed"))),
        }
    }
    write(ctx, &id, &team)?;
    Ok(json!({ "id": id }))
}

pub fn delete(ctx: &Ctx, params: &Value) -> R {
    ctx.op("project.delete", json!({ "path": file(ctx, text(params, "teamId")?)? }))?;
    Ok(json!({ "ok": true }))
}

/// What was thought of a plan's use: by the leader in words, by the person as
/// good or not, for each step. The same `run` again changes it.
pub fn judge(ctx: &Ctx, params: &Value) -> R {
    let team_id = text(params, "teamId")?;
    let (plan_id, run) = (text(params, "planId")?, text(params, "run")?);
    let steps = params["steps"].as_array().filter(|steps| steps.len() <= MAX_STEPS).ok_or_else(|| bad("steps is a list, one for each step"))?;
    let steps: Vec<Value> = steps.iter().map(|step| Ok(json!({ "leader": one_line(&short(&step["leader"], "a judgement", 300)?), "good": step["good"].as_bool() }))).collect::<R<_>>()?;
    let mut team = read(ctx, team_id)?;
    let plan = team["plans"].as_array_mut().into_iter().flatten().find(|plan| plan["id"] == plan_id).ok_or_else(|| MethodError::coded("not_found", "This plan is not kept in the team."))?;
    let mut runs: Vec<Value> = plan["runs"].as_array().cloned().unwrap_or_default();
    let entry = json!({ "id": run, "at": rp_applet_guest::now_ms() as i64, "for": one_line(&short(&params["for"], "what it was for", 200)?), "steps": steps });
    match runs.iter_mut().find(|old| old["id"] == run) {
        Some(old) => *old = entry,
        None => runs.push(entry),
    }
    let skip = runs.len().saturating_sub(MAX_RUNS);
    plan["runs"] = Value::Array(runs.split_off(skip));
    write(ctx, team_id, &team)?;
    Ok(json!({ "ok": true }))
}
