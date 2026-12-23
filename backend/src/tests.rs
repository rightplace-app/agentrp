use super::*;
use rp_applet_guest::testing::{set_caller, set_op_handler};
use std::{cell::RefCell, collections::BTreeMap, rc::Rc};

type Files = Rc<RefCell<BTreeMap<String, String>>>;

fn ctx() -> Ctx {
    Ctx { applet_id: APPLET_ID.into(), resource_id: Some("a-1".into()) }
}

/// The project folder as a map of files; no device notes.
fn serve() -> Files {
    let files: Files = Rc::default();
    let disk = files.clone();
    set_caller(None);
    set_op_handler(move |name, params| {
        let path = params["path"].as_str().unwrap_or_default().to_owned();
        let mut disk = disk.borrow_mut();
        Ok(match name {
            "resource.getConfig" => json!({ "folderPath": "rightplace/agents/mira" }),
            "resources.get" => json!({ "id": "a-1", "name": "Mira" }),
            "project.exists" => json!(disk.keys().any(|file| *file == path || file.starts_with(&format!("{path}/")))),
            "project.readFile" => json!(disk[&path]),
            "project.writeFile" => { disk.insert(path, params["content"].as_str().unwrap().to_owned()); Value::Null }
            "project.resolvePath" => json!(format!("/p/{path}")),
            "project.readDir" => {
                let mut names: Vec<String> = disk.keys().filter_map(|file| file.strip_prefix(&format!("{path}/"))).filter_map(|rest| rest.split('/').next()).map(str::to_owned).collect();
                names.dedup();
                json!(names.iter().map(|name| json!({ "name": name, "type": "directory" })).collect::<Vec<_>>())
            }
            "resourceDb.query" => json!([]),
            "viewStateGet" => disk.get("view:silos").map_or(Value::Null, |text| json!(text)),
            "viewStateSet" => { disk.insert("view:silos".into(), params["valueJson"].as_str().unwrap().to_owned()); Value::Null }
            "methods.invoke" => {
                assert_eq!(params["name"], "@rightplace/memory.listVisibleSilos");
                json!([{ "id": "s-1", "name": "Work" }, { "id": "s-2", "name": "Notes", "ownerKind": "applet" }, { "id": "s-3", "name": "Locked", "protected": true }])
            }
            "resourceDb.migrate" | "resourceDb.execute" => json!(1),
            other => panic!("unexpected operation {other}"),
        })
    });
    files
}

#[test]
fn a_new_agent_reads_as_defaults_and_keeps_what_is_saved() {
    let files = serve();
    let new = get(&ctx(), json!({})).unwrap();
    assert_eq!((new["name"].as_str(), new["instructions"].as_str(), new["worktree"].as_bool()), (Some("Mira"), Some(""), Some(false)));
    assert!(COLORS.contains(&new["color"].as_str().unwrap()));
    save(&ctx(), json!({ "changes": { "role": "Plans  the\nwork", "provider": "claude-code", "instructions": "Be brief.\n" } })).unwrap();
    save(&ctx(), json!({ "changes": { "worktree": true } })).unwrap();
    let saved = get(&ctx(), json!({})).unwrap();
    assert_eq!((&saved["role"], &saved["provider"], &saved["worktree"], &saved["instructions"]), (&json!("Plans the work"), &json!("claude-code"), &json!(true), &json!("Be brief.\n")));
    assert!(files.borrow().contains_key("rightplace/agents/mira/agent.json"));
    assert!(save(&ctx(), json!({ "changes": { "apiKey": "x" } })).is_err());
    files.borrow_mut().insert("rightplace/agents/mira/agent.json".into(), "not json".into());
    assert_eq!(get(&ctx(), json!({})).unwrap()["role"], Value::Null);
}

#[test]
fn an_own_note_is_one_line() {
    let files = serve();
    set_notes(&ctx(), json!({ "entries": ["Tests run with\npnpm test", "  ", "Never edit release/"] })).unwrap();
    assert_eq!(files.borrow()["rightplace/agents/mira/notes.md"], "- Tests run with pnpm test\n- Never edit release/\n");
    assert_eq!(get(&ctx(), json!({})).unwrap()["notes"], json!(["Tests run with pnpm test", "Never edit release/"]));
}

#[test]
fn skills_stay_in_the_agents_folder() {
    serve();
    let text = "---\nname: Code review\ndescription: \"How we review\"\n---\nRead the diff.";
    assert_eq!(save_skill(&ctx(), json!({ "name": "Code review!", "text": text })).unwrap()["id"], "code-review");
    assert_eq!(save_skill(&ctx(), json!({ "name": "Code review", "text": text })).unwrap()["id"], "code-review-2");
    assert_eq!(save_skill(&ctx(), json!({ "name": "코드 리뷰", "text": text })).unwrap()["id"], "skill");
    let skill = &get(&ctx(), json!({})).unwrap()["skills"][0];
    assert_eq!((&skill["name"], &skill["description"], &skill["path"]), (&json!("Code review"), &json!("How we review"), &json!("/p/rightplace/agents/mira/skills/code-review/SKILL.md")));
    for id in ["../x", "a/b", "", "-a"] {
        assert!(save_skill(&ctx(), json!({ "id": id, "text": text })).is_err(), "{id}");
        assert!(delete_skill(&ctx(), json!({ "id": id })).is_err(), "{id}");
    }
}

#[test]
fn an_agent_keeps_notes_and_changes_nothing_else() {
    let files = serve();
    set_caller(Some(rp_applet_guest::Caller { kind: "agent".into(), ..Default::default() }));
    remember(&ctx(), json!({ "text": "The staging database is inv_stage." })).unwrap();
    assert!(remember(&ctx(), json!({ "text": "x".repeat(MAX_NOTE_CHARS + 1) })).is_err());
    assert!(save(&ctx(), json!({ "changes": { "role": "x" } })).is_err());
    assert!(set_notes(&ctx(), json!({ "entries": ["x"] })).is_err());
    assert!(set_portrait(&ctx(), json!({ "image": null })).is_err());
    assert!(save_skill(&ctx(), json!({ "name": "x", "text": "x" })).is_err());
    assert!(files.borrow().is_empty());
    set_caller(None);
}

#[test]
fn agents_and_chats_come_from_this_project_only() {
    set_caller(None);
    set_op_handler(|name, params| {
        Ok(match name {
            "resources.listByType" if params["resourceType"] == AGENT_TYPE => json!([
                { "id": "a-2", "name": "noor", "projectId": "p" }, { "id": "a-1", "name": "Kai", "projectId": "p" }, { "id": "a-9", "name": "Far", "projectId": "other" }
            ]),
            "resources.listByType" => json!([{ "id": "c-1", "projectId": "p" }]),
            "methods.invoke" => match params["name"].as_str().unwrap() {
                "@rightplace/agent.get" if params["params"]["resourceId"] == "a-1" => json!({ "role": "Builds", "provider": "antigravity" }),
                "@rightplace/agent.get" => return Err(("no_folder".into(), "no".into())),
                "@rightplace/agent-chat.listAgents" => json!({ "agents": [{ "id": "opencode" }] }),
                "@rightplace/agent-chat.listOptions" => json!({ "options": [{ "agentId": "opencode", "models": [{ "id": "m", "name": "M" }], "modes": [] }] }),
                "@rightplace/agent-chat.listChats" => json!({ "chats": [
                    { "id": "p1", "title": "Export", "lastUsedAt": 1 },
                    { "id": "k1", "title": "Build it", "lastUsedAt": 2, "profile": { "id": "a-1" }, "parentChatId": "p1" },
                    { "id": "n1", "title": "Other", "lastUsedAt": 3, "profile": { "id": "a-2" } }
                ] }),
                other => panic!("{other}"),
            },
            other => panic!("{other}"),
        })
    });
    let listed = list(&ctx(), json!({ "projectId": "p" })).unwrap();
    assert_eq!(listed["agents"].as_array().unwrap().iter().map(|a| a["name"].as_str().unwrap()).collect::<Vec<_>>(), ["Kai", "noor"]);
    assert_eq!(listed["agents"][0]["role"], "Builds");
    let providers = list_providers(&ctx(), json!({ "projectId": "p" })).unwrap();
    assert_eq!(providers["providers"][0]["models"][0]["id"], "m");
    let chats = list_chats(&ctx(), json!({ "projectId": "p", "agentId": "a-1" })).unwrap();
    assert_eq!((chats["chats"].as_array().unwrap().len(), &chats["chats"][0]["parentTitle"]), (1, &json!("Export")));
}

#[test]
fn the_silos_are_the_persons_choice_and_stay_on_this_computer() {
    let files = serve();
    assert_eq!(get(&ctx(), json!({})).unwrap()["silos"], json!([]), "none until picked");
    assert_eq!(list_silos(&ctx(), json!({})).unwrap(), json!({ "silos": [{ "id": "s-1", "name": "Work" }] }));
    set_silos(&ctx(), json!({ "silos": [{ "id": "s-1", "name": "Work" }] })).unwrap();
    assert_eq!(get(&ctx(), json!({})).unwrap()["silos"], json!([{ "id": "s-1", "name": "Work" }]));
    // Nothing of it is in the agent's files, which can be shared.
    assert!(files.borrow().keys().all(|path| path.starts_with("view:")));
    assert!(save(&ctx(), json!({ "changes": { "silos": ["s-2"] } })).is_err());
    assert!(set_silos(&ctx(), json!({ "silos": [{ "name": "x" }] })).is_err());
    files.borrow_mut().insert("view:silos".into(), "broken".into());
    assert_eq!(get(&ctx(), json!({})).unwrap()["silos"], json!([]));
    set_caller(Some(rp_applet_guest::Caller { kind: "agent".into(), ..Default::default() }));
    assert_eq!(set_silos(&ctx(), json!({ "silos": [] })).unwrap_err().code.as_deref(), Some("person_only"));
    set_caller(None);
}
