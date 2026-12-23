import type { AppletCtx } from "@rightplace/applet-sdk/v2";

export const COLORS = ["#7c3aed", "#0d9488", "#db2777", "#ea580c", "#2563eb", "#64748b"];

export interface Skill { id: string; name: string; description: string; path: string | null; text: string }
export interface Note { id: string; text: string; chatId: string | null; chatTitle: string | null; createdAt: number }
export interface Agent {
  resourceId: string; name: string; role: string | null; color: string;
  provider: string | null; model: string | null; mode: string | null; worktree: boolean;
  instructions: string; memory: string[]; skills: Skill[]; notes: Note[];
}
export interface Choice { id: string; name: string }
export interface Provider extends Choice { icon?: string; models?: Choice[]; modes?: Choice[] }
export interface AgentChat { id: string; title: string; parentTitle: string | null; provider: string; lastUsedAt: number; resourceId: string }
export type Changes = Partial<Pick<Agent, "name" | "role" | "color" | "provider" | "model" | "mode" | "worktree" | "instructions">>;

type Methods = Record<string, (params: Record<string, unknown>) => Promise<unknown>>;

/** This Applet's methods. A global one names no Resource. */
export function api(ctx: AppletCtx) {
  const methods = ctx.methods as unknown as Methods;
  const mine = async <T,>(verb: string, params: Record<string, unknown> = {}) =>
    (await methods[`@rightplace/agent.${verb}`]({ resourceId: ctx.resourceId, ...params })) as T;
  const wide = async <T,>(verb: string, params: Record<string, unknown> = {}) =>
    (await methods[`@rightplace/agent.${verb}`]({ projectId: ctx.projectId, ...params })) as T;
  return {
    get: () => mine<Agent>("get"),
    save: (changes: Changes) => mine("save", { changes }),
    setMemory: (entries: string[]) => mine("setMemory", { entries }),
    saveSkill: (skill: { id?: string; name?: string; text: string }) => mine<{ id: string }>("saveSkill", skill),
    deleteSkill: (id: string) => mine("deleteSkill", { id }),
    deleteNote: (id: string) => mine("deleteNote", { id }),
    providers: () => wide<{ available: boolean; providers: Provider[] }>("listProviders"),
    chats: () => wide<{ chats: AgentChat[] }>("listChats", { agentId: ctx.resourceId }),
  };
}
export type Api = ReturnType<typeof api>;

/** The text a new skill starts with. */
export const newSkill = (name: string) => `---\nname: ${name}\ndescription: When to use this skill, in one line\n---\n\n`;

/** The offered choices with the stored one, which may be a model no chat has shown yet. */
export function withStored(choices: Choice[] | undefined, stored: string | null): Choice[] {
  const list = choices ?? [];
  return stored && !list.some((choice) => choice.id === stored) ? [...list, { id: stored, name: stored }] : list;
}

export function ago(at: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h`;
  return new Date(at).toLocaleDateString();
}

export const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));
