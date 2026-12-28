# Agents (`@rightplace/agent`)

One Resource (`rightplace.agent.agents`) holds agents and teams of them. An agent is made once and called from any chat: a
name, a role, instructions, skills, notes, and the provider and model it works with. A team has a leader and plans; the
leader picks the plan that fits, or writes one. Agent Chat calls both with `@name`.

Design: `../agent-chat/docs/agent-teams-design.md`, section 5.7; teams: `../agent-chat/docs/agent-teams-phase4-plan.md`,
section 3a.

## What is kept where

| In the Resource's folder (`rightplace/agents/<slug>`) | On this computer only (`device` database) |
| --- | --- |
| `agents/<id>/`: `agent.json` (name, role, colour, provider, model, mode, worktree), `instructions.md`, `notes.md`, `skills/<id>/SKILL.md` | The agents' own notes from chats, and what chats that inherited an agent put forward for it |
| `teams/<id>.json`: name, leader, plans with their steps, and how their last 20 uses were judged | |

A portrait is a small picture (256 pixels square) kept as a BLOB in the Resource's database `agent`, table `portrait`.
An agent's address is `<resourceId>/<agentId>`.

Only a person changes what is in the folder, and the portrait; the methods refuse an agent and any other Applet. The one
exception is `create`: an agent asks for new agents and a team of them, RightPlace shows the person all of it, and it is made
after their yes (`backend/src/making.rs`; `approval` in `applet.json`). What is there already is not changed by it. An agent
called from a chat keeps a note by ending its report with a
"Remember:" line; Agent Chat stores it with `remember`, which no agent can call, because a note steers the agent at every
later call. No
key, token or sign-in is kept here: a provider is only named.

The data type `@rightplace/agent:agent` is an agent's address (Resource id, its own id, and name), not its content. The picture on an
agent's page can be dragged onto any Applet that accepts the type; Agent Chat writes it into the message as `@Name`.

Agents are made and edited only here; Agent Chat has no list of agents.

"Copy context" (on the page of an agent or team, and in its menu in the sidebar) copies an rpid that the person gives to their own
coding agent; what it says holds only ids. On the empty first screen it tells the agent how to make agents and a team with `create`.

A chat started outside RightPlace, in Claude Code or Codex, takes on an agent with `inherit`: it answers the agent's role,
instructions, skills and notes as one text, and a name for this one instance, the agent's name and the chat's own title
("Kai · storage review"). The chat keeps its own model and permissions. Nothing is stored here: the instance is the connection
RightPlace keeps for that chat, and `inherit` has RightPlace show on it which agent the chat took on (`marked` in the answer; an
older RightPlace cannot). The text says how to put a note forward only when `note` would take one from that chat. Parts of the text
are those of `identityText` in Agent Chat (`page/acp/identity.ts`), so change both together. "Copy context" on an agent holds the command, and the skill `skills/inherit-an-agent.md` is for a chat that was
only told the name.
`listInstances` answers which chats took on an agent; the agent's page lists them under "In other programs".

Such a chat writes nothing into the agent. What it puts forward with `note` waits in the table `collected`, and no agent can
read it there: `get` and `inherit` leave it out. The person adds it to the agent's own notes on its page, all or one by one, or
deletes it (`listCollected`, `ingestCollected`, `deleteCollected`, for the person only).

Not here yet: sharing an agent with other people.

An agent's notes are not RightPlace's Memory. Notes are short and read whole each time the agent is called; Memory is a
large store, in silos, that is searched. Picking the silos an agent may search is left out until
a RightPlace that holds an agent to its silos is released (then revert the commit "Leave the Memory silo picker out").
The word "memory" is not used for an agent's notes, on the page or in the code.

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
