import type { AppletCtx, DataSourceItems, DataWants } from "@rightplace/applet-sdk/v2";

export const COLORS = ["#7c3aed", "#0d9488", "#db2777", "#ea580c", "#2563eb", "#64748b"];

export interface Skill { id: string; name: string; description: string; path: string | null; text: string }
export interface Note { id: string; text: string; chatId: string | null; chatTitle: string | null; createdAt: number }
export interface Agent {
  /** Its address in the project: `<resourceId>/<agentId>`. */
  id: string; resourceId: string; agentId: string; name: string; role: string | null; color: string;
  /** A `data:` address; null for the letter on its colour. */
  portrait: string | null;
  provider: string | null; model: string | null; mode: string | null; worktree: boolean;
  instructions: string; notes: string[]; skills: Skill[]; deviceNotes: Note[];
}
export interface Choice { id: string; name: string }
export interface Provider extends Choice { icon?: string; models?: Choice[]; modes?: Choice[] }
export interface AgentChat { id: string; title: string; parentTitle: string | null; provider: string; lastUsedAt: number; resourceId: string }
/** A line that a chat which inherited the agent put forward; it waits for the person. */
export interface Collected { id: string; text: string; chatTitle: string | null; createdAt: number }
/** A chat outside RightPlace that took on the agent with `inherit`; `lastSeenAt` is in seconds. */
export interface Instance { connectionId: string; name: string | null; product: string | null; computer: string | null; here: boolean; state: string; lastSeenAt: number | null }
export type Changes = Partial<Pick<Agent, "name" | "role" | "color" | "provider" | "model" | "mode" | "worktree" | "instructions">>;

/** An agent or team as this Resource lists it; `id` is its own id here. */
export interface AgentRow { id: string; name: string; role: string | null; color: string; provider: string | null; portrait?: string | null }
export interface TeamRow { id: string; name: string; leader: string | null; members: string[]; plans: number }
export interface Overview { agents: AgentRow[]; teams: TeamRow[] }

export interface Member { agent: string; part: string }
export interface Step { name: string; agents: Member[]; readings: number }
/** One use of a plan, and what was thought of each step: the leader in words, the person as good or not. */
export interface PlanRun { id: string; at: number; for: string; steps: { leader: string; good: boolean | null }[] }
export interface Plan { id?: string; name: string; when: string; steps: Step[]; runs?: PlanRun[] }
export interface Team { id: string; name: string; leader: string | null; plans: Plan[] }
export const MAX_AT_ONCE = 4, MAX_STEPS = 8, MAX_PLANS = 24;

/** What `applet.json::dataTypes` defines and provides: an agent's address. */
export const AGENT_TYPE = "@rightplace/agent:agent";

/** The agent as another Applet gets it: where to read it, and its name. */
export function handedAgent(agent: Pick<Agent, "resourceId" | "agentId" | "name" | "role">, wants: DataWants): DataSourceItems {
  const taken = wants.markdown || wants.types.includes(AGENT_TYPE);
  return {
    items: taken ? [{ type: AGENT_TYPE, value: { resourceId: agent.resourceId, agentId: agent.agentId, name: agent.name }, markdown: `**${agent.name}**${agent.role ? `: ${agent.role}` : ""}`, label: agent.name }] : [],
    resourceId: agent.resourceId, title: agent.name,
  };
}

type Methods = Record<string, (params: Record<string, unknown>) => Promise<unknown>>;

const prefix = "@rightplace/agent.";
const caller = (ctx: AppletCtx) => ctx.methods as unknown as Methods;

/** The methods of the Resource: which agents and teams it holds. */
export function agentsApi(ctx: AppletCtx) {
  const mine = async <T,>(verb: string, params: Record<string, unknown> = {}) => (await caller(ctx)[prefix + verb]({ resourceId: ctx.resourceId, ...params })) as T;
  return {
    overview: () => mine<Overview>("overview", { portraits: true }),
    addAgent: (name: string) => mine<{ id: string }>("addAgent", { name }),
    deleteAgent: (agentId: string) => mine("deleteAgent", { agentId }),
    getTeam: (teamId: string) => mine<Team>("getTeam", { teamId }),
    saveTeam: (teamId: string | null, changes: Partial<Pick<Team, "name" | "leader" | "plans">>) => mine<{ id: string }>("saveTeam", { ...(teamId ? { teamId } : {}), changes }),
    deleteTeam: (teamId: string) => mine("deleteTeam", { teamId }),
  };
}

/** The methods for one agent. A global one names no Resource. */
export function api(ctx: AppletCtx, agentId: string) {
  const methods = caller(ctx);
  const mine = async <T,>(verb: string, params: Record<string, unknown> = {}) => (await methods[prefix + verb]({ resourceId: ctx.resourceId, agentId, ...params })) as T;
  const wide = async <T,>(verb: string, params: Record<string, unknown> = {}) => (await methods[prefix + verb]({ projectId: ctx.projectId, ...params })) as T;
  return {
    get: () => mine<Agent>("get", { portrait: true }),
    save: (changes: Changes) => mine("save", { changes }),
    setPortrait: (image: string | null) => mine("setPortrait", { image }),
    setNotes: (entries: string[]) => mine("setNotes", { entries }),
    saveSkill: (skill: { id?: string; name?: string; text: string }) => mine<{ id: string }>("saveSkill", skill),
    deleteSkill: (id: string) => mine("deleteSkill", { id }),
    deleteNote: (id: string) => mine("deleteNote", { id }),
    collected: () => mine<{ items: Collected[] }>("listCollected"),
    /** Always with the ids that the person saw: a line that came since is not added or deleted unseen. */
    ingest: (ids: string[]) => mine<{ added: number }>("ingestCollected", { ids }),
    deleteCollected: (ids: string[]) => mine("deleteCollected", { ids }),
    instances: () => mine<{ available: boolean; instances: Instance[] }>("listInstances"),
    providers: () => wide<{ available: boolean; providers: Provider[] }>("listProviders"),
    chats: () => wide<{ chats: AgentChat[] }>("listChats", { agentId: `${ctx.resourceId}/${agentId}` }),
  };
}
export type Api = ReturnType<typeof api>;

/** How a plan went so far: a use counts as good when no step of it was called not good. */
export function record(plan: Plan): string {
  const runs = plan.runs ?? [];
  if (!runs.length) return "Not used yet";
  return `${runs.filter((run) => run.steps.every((step) => step.good !== false)).length} of ${runs.length} went well`;
}

export const emptyStep = (): Step => ({ name: "", agents: [], readings: 0 });
export const newPlan = (): Plan => ({ id: `plan-${Math.random().toString(36).slice(2, 10)}`, name: "", when: "", steps: [emptyStep()] });

/** The text a new skill starts with. */
export const newSkill = (name: string) => `---\nname: ${name}\ndescription: When to use this skill, in one line\n---\n\n`;

/** The offered choices with the stored one, which may be a model no chat has shown yet. */
export function withStored(choices: Choice[] | undefined, stored: string | null): Choice[] {
  const list = choices ?? [];
  return stored && !list.some((choice) => choice.id === stored) ? [...list, { id: stored, name: stored }] : list;
}

/** How long ago, short: "5 min", "2 h", "Yesterday", "Dec 18", and the year when it is another. */
export function ago(at: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h`;
  const then = new Date(at), today = new Date(now);
  const before = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (at >= before.getTime()) return "Yesterday";
  return then.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(then.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}

export const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));
