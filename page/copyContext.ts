/**
 * "Copy context": hands an agent, a team, or the place where they are made to the person's own coding agent as a short rpid, read with `rprp context`.
 * Copying the same one again answers the same rpid (`reuse`), and the match is on kind, text and references: so `text`
 * holds only ids, never a name.
 */
import { useCallback } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useToast } from "@rightplace/ui";
import { messageOf } from "./agent.js";

const TTL_SECONDS = 30 * 86_400;
const run = (verb: string, args: Record<string, unknown>) => `rprp execute --id @rightplace/agent.${verb} --args '${JSON.stringify(args)}'`;

/** An agent or a team, or the Resource itself: the place where new ones are made. */
export type Row = { kind: "agent" | "team"; id: string; name: string } | { kind: "all" };

const TITLE = { agent: "Agent", team: "Team", all: "Agents: make an agent or a team" };
/** What `create` takes, by example. */
const EXAMPLE = {
  agents: [
    { name: "Kai", role: "Builds what was asked for", instructions: "Work in small steps. Say what you did not check.", provider: "claude-code" },
    { name: "Mira", role: "Plans and checks", instructions: "Look for what is missing before you agree.", provider: "claude-code" },
  ],
  team: { name: "Feature team", leader: "Mira", plans: [{ name: "Build and check", when: "New work", steps: [
    { name: "Build", agents: [{ agent: "Kai", part: "Build it" }], readings: 0 }, { name: "Check", agents: [{ agent: "Mira", part: "Find what is wrong" }], readings: 0 },
  ] }] },
};

export function contextOf({ resourceId, projectId }: Pick<AppletCtx, "resourceId" | "projectId">, row: Row) {
  const place = resourceId!, title = (row.kind !== "all" && row.name.trim()) || TITLE[row.kind];
  const beside = projectId ? [`The agents and teams that are there: ${run("list", { projectId })}`] : [];
  const called = "It is called from a chat in Agent Chat with @ and its name. Only the person changes it, on its page.";
  const text = row.kind === "agent" ? [
    "An agent the person made in RightPlace: a name, instructions, skills and notes, and the provider it works with.",
    `Read it: ${run("get", { resourceId: place, agentId: row.id })}`,
    `Inherit it in this chat (work as one instance of it, with its instructions, memory and skills): ${run("inherit", { resourceId: place, agentId: row.id })}`,
    ...beside, called,
  ] : row.kind === "team" ? [
    "A team of agents the person made in RightPlace: a leader, and plans with steps the leader picks from.",
    `Read it: ${run("getTeam", { resourceId: place, teamId: row.id })} (its agents are ids; read one with @rightplace/agent.get).`, ...beside, called,
  ] : [
    "The place in a RightPlace project where the person keeps agents, and teams of them. An agent has a name, a role, instructions and the provider it works with. A team has a leader and plans; a plan is steps in order, and the agents of a step work at the same time.",
    "Make what the person asks for. If they have not said what for, ask them first.",
    ...beside,
    ...(projectId ? [`The providers and models an agent can run on: ${run("listProviders", { projectId })}`] : []),
    `Make new agents, a team, or both, in one call: rprp execute --id @rightplace/agent.create --args @create.json with, for example, ${JSON.stringify({ resourceId: place, ...EXAMPLE })}`,
    "A team names its agents by name: new ones of the same call, or those that are there. `readings` (0 to 2) is how often the agents of a step read each other's answers.",
    "RightPlace shows the person all of it and makes it after their yes; the call answers `approval_required` until then. What is there already cannot be changed this way: the person does that on the page.",
  ];
  const itself = { type: "resource", id: place, ...(projectId ? { projectId } : {}) };
  return {
    kind: `agent.${row.kind}`, title: title.slice(0, 100), text: text.join("\n"), ttlSeconds: TTL_SECONDS, reuse: true,
    refs: row.kind === "all" ? [itself] : [{ type: `agent.${row.kind}`, id: row.id, resourceId: place, label: title }, itself],
  };
}

/** Puts the item's line on the clipboard and says so. */
export function useCopyContext(ctx: AppletCtx): (row: Row) => void {
  const showToast = useToast();
  return useCallback((row) => {
    const request = contextOf(ctx, row);
    void (async () => {
      const { contextIds, clipboard } = ctx.sdk;
      if (!clipboard) throw new Error("This RightPlace gives Applets no clipboard.");
      // Without an rpid the same facts are copied as text.
      const rpid = (await contextIds?.create(request).catch(() => null))?.rpid;
      await clipboard.write(rpid ? `“${request.title}” (${rpid}, read it with \`rprp context ${rpid}\`)` : `“${request.title}”\n${request.text}`);
      showToast({ title: rpid ? `Copied ${rpid}` : "Copied context", severity: "success" });
    })().catch((cause) => showToast({ title: `Could not copy the context: ${messageOf(cause)}`, severity: "error" }));
  }, [ctx, showToast]);
}
