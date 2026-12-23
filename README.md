# Agents (`@rightplace/agent`)

An agent is made once and called from any chat: a name, a role, instructions, skills, notes, and the provider and
model it works with. One Resource (`rightplace.agent.agent`) is one agent. Agent Chat calls it with `@name`.

Design: `../agent-chat/docs/agent-teams-design.md`, section 5.7; plan: `../agent-chat/docs/agent-teams-phase1-plan.md`.

## What is kept where

| In the Resource's folder (`rightplace/agents/<slug>`) | On this computer only (`device` database) |
| --- | --- |
| `agent.json` (role, colour, provider, model, mode, worktree), `instructions.md`, `notes.md`, `skills/<id>/SKILL.md` | The agent's own notes from chats |

The portrait is a small picture (256 pixels square) kept as a BLOB in the Resource's database `agent`, table `portrait`.

Only a person changes what is in the folder, and the portrait; the methods refuse an agent. An agent keeps notes with `remember`. No
key, token or sign-in is kept here: a provider is only named.

The data type `@rightplace/agent:agent` is an agent's address (Resource id and name), not its content. The picture on an
agent's page can be dragged onto any Applet that accepts the type; Agent Chat writes it into the message as `@Name`.

An agent is made and edited only here, as a Resource; Agent Chat has no list of agents.

Not here yet: sharing an agent with other people.

An agent's notes are not RightPlace's Memory. Notes are short and read whole each time the agent is called; Memory is a
large store, in silos, that is searched. The person picks on the agent's page which silos it may search; that choice is
this computer's (Core's view state), not in the agent's files, and Core holds the agent's chats to it. This Applet reads
only the ids and names of silos. The word "memory" is not used for an agent's notes, on the page or in the code.

## Develop on RightPlace Core Internal

```sh
RPRP="/Applications/RightPlace Core Internal.app/Contents/MacOS/rprp"
"$RPRP" app build --dir .
"$RPRP" app status --dir .
```

`backend/rightplace-crates.lock` picks the kit's crate set; without it the kit uses an older guest crate with no `caller()`.

## Tests

```sh
pnpm install && pnpm test
cd backend && cargo test
```
