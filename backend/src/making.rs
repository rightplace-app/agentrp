//! What an agent may do with the person's yes: make new agents, and a team of
//! them, in one go. Nothing that exists is changed or replaced. RightPlace shows
//! the person what [`check`] answers and runs [`create`] once after the yes
//! (`applet.json::methods[].approval`), so all of what will be kept is shown.
use rp_applet_guest::{caller, Ctx};
use serde_json::{json, Value};

use crate::{bad, files, name_of, one_line, person_only, shown_name, teams, R};

const MAX_AGENTS: usize = 8;
/// Shorter than what a person may write: the person reads all of it before the yes.
const MAX_INSTRUCTIONS: usize = 4000;
const MAX_PART: usize = 600;
/// RightPlace shows at most 100 lines of 300 characters.
const LINES: usize = 100;
const LINE: usize = 220;

struct New {
    name: String,
    settings: Value,
    instructions: String,
}

struct Wanted {
    agents: Vec<New>,
    /// `name`, `leader` and `plans` as `teams::save` takes them, with names in place of ids.
    team: Option<Value>,
    /// The agents that are here already: name and id.
    here: Vec<(String, String)>,
}

fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

fn limited(value: &Value, what: &str, most: usize) -> R<String> {
    match value {
        Value::Null => Ok(String::new()),
        Value::String(text) if text.chars().count() <= most => Ok(text.trim().to_owned()),
        _ => Err(bad(format!("{what} is a text of at most {most} characters"))),
    }
}

/// Reads what is wanted, and refuses what cannot be made.
fn wanted(ctx: &Ctx, params: &Value) -> R<Wanted> {
    let root = files::root(ctx)?;
    let here: Vec<(String, String)> = files::agents(ctx, &root).into_iter().map(|id| Ok((shown_name(&files::settings(ctx, &files::folder(ctx, &id)?)).as_str().unwrap_or_default().to_owned(), id))).collect::<R<_>>()?;
    let given = params["agents"].as_array().cloned().unwrap_or_default();
    if given.len() > MAX_AGENTS {
        return Err(bad(format!("at most {MAX_AGENTS} agents at once")));
    }
    let mut agents: Vec<New> = Vec::new();
    for agent in &given {
        let name = name_of(&agent["name"])?;
        if here.iter().map(|(name, _)| name).chain(agents.iter().map(|new| &new.name)).any(|other| same(other, &name)) {
            return Err(bad(format!("there is already an agent named {name}; a team can use it by its name")));
        }
        let mut settings = json!({ "name": name, "worktree": false });
        for (key, most) in [("role", 300), ("provider", 60), ("model", 120)] {
            let value = one_line(&limited(&agent[key], key, most)?);
            settings[key] = if value.is_empty() { Value::Null } else { json!(value) };
        }
        agents.push(New { name, settings, instructions: limited(&agent["instructions"], "instructions", MAX_INSTRUCTIONS)? });
    }
    let team = if params["team"].is_null() { None } else { Some(team(ctx, &root, &params["team"], &agents, &here)?) };
    if agents.is_empty() && team.is_none() {
        return Err(bad("name at least one agent, or a team"));
    }
    Ok(Wanted { agents, team, here })
}

/// The team with known fields only; everybody in it is new or here already.
fn team(ctx: &Ctx, root: &str, given: &Value, agents: &[New], here: &[(String, String)]) -> R {
    let name = name_of(&given["name"])?;
    if teams::list(ctx, root).iter().any(|other| other["name"].as_str().is_some_and(|other| same(other, &name))) {
        return Err(bad(format!("there is already a team named {name}")));
    }
    let known = |value: &Value| -> R {
        let wanted = value.as_str().unwrap_or_default().trim();
        agents.iter().map(|new| &new.name).chain(here.iter().map(|(name, _)| name)).find(|name| same(name, wanted)).map(|name| json!(name)).ok_or_else(|| bad(format!("the team names an agent that is not here: {wanted}")))
    };
    let mut plans = Vec::new();
    for plan in given["plans"].as_array().into_iter().flatten() {
        let mut steps = Vec::new();
        for step in plan["steps"].as_array().into_iter().flatten() {
            let mut members = Vec::new();
            for member in step["agents"].as_array().into_iter().flatten() {
                members.push(json!({ "agent": known(&member["agent"])?, "part": limited(&member["part"], "a part", MAX_PART)? }));
            }
            steps.push(json!({ "name": one_line(&limited(&step["name"], "a step's name", 60)?), "agents": members, "readings": step["readings"] }));
        }
        plans.push(json!({ "name": name_of(&plan["name"])?, "when": one_line(&limited(&plan["when"], "when to use it", 300)?), "steps": steps }));
    }
    let leader = if given["leader"].is_null() { Value::Null } else { known(&given["leader"])? };
    Ok(json!({ "name": name, "leader": leader, "plans": plans }))
}

/// `text` in as many lines as it takes, the first one after `head`.
fn show(lines: &mut Vec<String>, head: &str, text: &str) {
    let text: Vec<char> = one_line(text).chars().collect();
    for (at, part) in text.chunks(LINE).enumerate() {
        lines.push(format!("{}{}", if at == 0 { head } else { "… " }, part.iter().collect::<String>()));
    }
}

fn shown(wanted: &Wanted) -> Vec<String> {
    let mut lines = Vec::new();
    for new in &wanted.agents {
        let of = |key: &str| new.settings[key].as_str().unwrap_or_default().to_owned();
        lines.push(format!("Agent {}", new.name));
        show(&mut lines, "Role: ", &of("role"));
        show(&mut lines, "Runs on: ", &[of("provider"), of("model")].join(" "));
        show(&mut lines, "Instructions: ", &new.instructions);
    }
    if let Some(team) = &wanted.team {
        lines.push(format!("Team {}", team["name"].as_str().unwrap_or_default()));
        show(&mut lines, "Led by: ", team["leader"].as_str().unwrap_or_default());
        for plan in team["plans"].as_array().into_iter().flatten() {
            lines.push(format!("Plan {}", plan["name"].as_str().unwrap_or_default()));
            show(&mut lines, "When: ", plan["when"].as_str().unwrap_or_default());
            for (at, step) in plan["steps"].as_array().into_iter().flatten().enumerate() {
                let name = step["name"].as_str().unwrap_or_default();
                lines.push(if name.is_empty() { format!("Step {}", at + 1) } else { format!("Step {}: {name}", at + 1) });
                for member in step["agents"].as_array().into_iter().flatten() {
                    let part = member["part"].as_str().unwrap_or_default();
                    show(&mut lines, "", &format!("{}{}{part}", member["agent"].as_str().unwrap_or_default(), if part.is_empty() { "" } else { ": " }));
                }
            }
        }
    }
    lines
}

/// The team with ids in place of names, checked as a team is when it is saved.
fn with_ids(team: &Value, ids: &[(String, String)]) -> R {
    let id = |name: &Value| ids.iter().find(|(known, _)| name == known.as_str()).map_or(Value::Null, |(_, id)| json!(id));
    let mut team = team.clone();
    team["leader"] = id(&team["leader"]);
    for step in team["plans"].as_array_mut().into_iter().flatten().flat_map(|plan| plan["steps"].as_array_mut().into_iter().flatten()) {
        for member in step["agents"].as_array_mut().into_iter().flatten() {
            member["agent"] = id(&member["agent"]);
        }
    }
    for plan in team["plans"].as_array().into_iter().flatten() {
        teams::plan(plan, None)?;
    }
    Ok(team)
}

/// What the person is asked before [`create`] runs for an agent. It only reads.
pub fn check(ctx: &Ctx, params: Value) -> R {
    let refuse = |reason: &str| Ok(json!({ "answer": "refuse", "reason": reason }));
    // A yes to an Applet would stay; an agent asks each time.
    if params["caller"]["kind"] != "agent" || params["method"] != "@rightplace/agent.create" {
        return refuse("Only an agent the person works with can ask for this.");
    }
    let wanted = match wanted(ctx, &params["params"]) {
        Ok(wanted) => wanted,
        Err(error) => return refuse(&error.message),
    };
    if let Some(team) = &wanted.team {
        // The ids do not matter here, only whether the plans can be kept.
        let ids: Vec<_> = wanted.here.iter().cloned().chain(wanted.agents.iter().enumerate().map(|(at, new)| (new.name.clone(), format!("new-{at}")))).collect();
        if let Err(error) = with_ids(team, &ids) {
            return refuse(&error.message);
        }
    }
    let items = shown(&wanted);
    if items.len() > LINES {
        return refuse("This is too much to show in one request. Ask for fewer agents, or shorter texts.");
    }
    let mut what = Vec::new();
    if !wanted.agents.is_empty() {
        what.push(if wanted.agents.len() == 1 { format!("the agent {}", wanted.agents[0].name) } else { format!("{} agents", wanted.agents.len()) });
    }
    if let Some(team) = &wanted.team {
        what.push(format!("the team {}", team["name"].as_str().unwrap_or_default()));
    }
    Ok(json!({
        "answer": "ask", "action": "create", "actionLabel": "Make agents and teams", "title": format!("Make {}", what.join(" and ")),
        "itemCount": items.len(), "items": items,
        "warning": "Chats that call these agents will follow the instructions above.",
        // Who is here now: a team made of others than the person saw is not made.
        "state": wanted.here.iter().map(|(name, id)| format!("{id} {name}")).collect::<Vec<_>>().join("\n"),
    }))
}

/// The person, or an agent that called the method itself: RightPlace runs that
/// only after the person's yes, and an app that cannot ask refuses the package
/// (`requiresPlatformApi.agentApprovals`). Not an agent that drives the page:
/// RightPlace asks nobody then.
fn approved() -> R<()> {
    match caller() {
        Some(caller) if caller.kind == "agent" && matches!(caller.via.as_str(), "cli" | "mcp") => Ok(()),
        _ => person_only(),
    }
}

/// Makes the agents and the team; all of it or nothing.
pub fn create(ctx: &Ctx, params: Value) -> R {
    approved()?;
    let wanted = wanted(ctx, &params)?;
    let mut made: Vec<(String, String)> = Vec::new();
    let result = (|| -> R {
        for new in &wanted.agents {
            let id = files::add_agent(ctx, &new.name)?;
            made.push((new.name.clone(), id.clone()));
            let folder = files::folder(ctx, &id)?;
            files::write_settings(ctx, &folder, &new.settings)?;
            if !new.instructions.is_empty() {
                files::write(ctx, &format!("{folder}/{}", files::INSTRUCTIONS), &format!("{}\n", new.instructions))?;
            }
        }
        let Some(team) = &wanted.team else { return Ok(Value::Null) };
        let ids: Vec<_> = wanted.here.iter().chain(&made).cloned().collect();
        Ok(teams::save(ctx, &json!({ "changes": with_ids(team, &ids)? }))?["id"].clone())
    })();
    match result {
        Ok(team) => Ok(json!({ "agents": made.iter().map(|(name, id)| json!({ "name": name, "agentId": id })).collect::<Vec<_>>(), "teamId": team })),
        Err(error) => {
            for (_, id) in &made {
                if let Ok(folder) = files::folder(ctx, id) {
                    let _ = ctx.op("project.delete", json!({ "path": folder }));
                }
            }
            Err(error)
        }
    }
}
