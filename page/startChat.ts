import type { AppletCtx } from "@rightplace/applet-sdk/v2";

const AGENT_CHAT = "@rightplace/agent-chat";
const CHATS_TYPE = "rightplace.agent-chat.chats";

/**
 * Opens a new chat with `@Name` of this agent or team in its message box: in the project's own Agent Chat, whose
 * chats work in the project's folder, else in the one RightPlace keeps, which knows the agents of every project.
 */
export async function startChat(ctx: AppletCtx, id: string): Promise<void> {
  const { resources, workspaces } = ctx.sdk;
  if (!workspaces?.openResource) throw new Error("This RightPlace cannot open a chat from here.");
  const chats = ((await resources?.listByType?.(CHATS_TYPE)) ?? []) as { id: string; projectId?: string; appOwned?: boolean }[];
  const chat = chats.find((c) => !c.appOwned && c.projectId === ctx.projectId) ?? chats.find((c) => c.appOwned);
  if (!chat) throw new Error("This project has no Agent Chat yet. Add one, then start the chat again.");
  await workspaces.openResource({ resourceId: chat.id, appletId: AGENT_CHAT, seed: { call: `${ctx.resourceId}/${id}` } });
}
