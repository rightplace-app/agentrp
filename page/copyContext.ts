/**
 * "Copy context": hands an agent or a team to the person's own coding agent as a short rpid, read with `rprp context`.
 * Copying the same one again answers the same rpid (`reuse`), and the match is on kind, text and references: so `text`
 * holds only ids, never a name.
 */
import { useCallback } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useToast } from "@rightplace/ui";
import { messageOf } from "./agent.js";

const TTL_SECONDS = 30 * 86_400;
const run = (verb: string, args: Record<string, unknown>) => `rprp execute --id @rightplace/agent.${verb} --args '${JSON.stringify(args)}'`;

export interface Row { kind: "agent" | "team"; id: string; name: string }

export function contextOf({ resourceId, projectId }: Pick<AppletCtx, "resourceId" | "projectId">, { kind, id, name }: Row) {
  const title = name.trim() || (kind === "agent" ? "Agent" : "Team"), place = resourceId!;
  const all = projectId ? [`The agents and teams beside it: ${run("list", { projectId, resourceId: place })}`] : [];
  const text = kind === "agent" ? [
    "An agent the person made in RightPlace: a name, instructions, skills and notes, and the provider it works with.",
    `Read it: ${run("get", { resourceId: place, agentId: id })}`,
    ...all, "It is called from a chat in Agent Chat with @ and its name. Only the person changes it, on its page.",
  ] : [
    "A team of agents the person made in RightPlace: a leader, and plans with steps the leader picks from.",
    `Read it: ${run("getTeam", { resourceId: place, teamId: id })} (its agents are ids; read one with @rightplace/agent.get).`,
    ...all, "It is called from a chat in Agent Chat with @ and its name. Only the person changes it, on its page.",
  ];
  return {
    kind: `agent.${kind}`, title: title.slice(0, 100), text: text.join("\n"), ttlSeconds: TTL_SECONDS, reuse: true,
    refs: [{ type: `agent.${kind}`, id, resourceId: place, label: title }, { type: "resource", id: place, ...(projectId ? { projectId } : {}) }],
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
