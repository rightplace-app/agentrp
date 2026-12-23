// @vitest-environment jsdom
/** The Resource's page, through a stand-in for Core that keeps agents and teams and says when they changed. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { AgentsApp } from "../page/AgentsApp.js";
import { placed, record, type Plan, type Team } from "../page/agent.js";

afterEach(cleanup);
type Json = Record<string, any>;

function core(agents: Json[] = [], teams: Team[] = []) {
  const listeners = new Set<() => void>(), saved: Json[] = [], kept: Json = {};
  const changed = () => { for (const l of [...listeners]) l(); };
  const overview = () => ({ agents, teams: teams.map((t) => ({ id: t.id, name: t.name, leader: t.leader, members: [t.leader, ...t.plans.flatMap((p) => p.steps.flatMap((s) => s.agents.map((m) => m.agent)))].filter(Boolean), plans: t.plans.length })) });
  const verbs: Record<string, (p: Json) => unknown> = {
    overview, listProviders: () => ({ available: true, providers: [] }), listChats: () => ({ chats: [] }), listSilos: () => ({ silos: [] }),
    get: ({ agentId }) => ({ role: null, provider: null, model: null, mode: null, worktree: false, instructions: "", notes: [], skills: [], silos: [], deviceNotes: [], portrait: null, ...agents.find((a) => a.id === agentId), id: `r1/${agentId}`, resourceId: "r1", agentId }),
    addAgent: ({ name }) => { agents.push({ id: `${name.toLowerCase()}-1`, name, color: "#0d9488", role: null, provider: null }); changed(); return { id: `${name.toLowerCase()}-1` }; },
    deleteAgent: ({ agentId }) => { agents.splice(agents.findIndex((a) => a.id === agentId), 1); changed(); return { ok: true }; },
    getTeam: ({ teamId }) => teams.find((t) => t.id === teamId),
    saveTeam: ({ teamId, changes }) => { saved.push(changes); let t = teams.find((x) => x.id === teamId); if (!t) { t = { id: "t-new", name: "", leader: null, plans: [] }; teams.push(t); } Object.assign(t, changes); changed(); return { id: t.id }; },
    deleteTeam: ({ teamId }) => { teams.splice(teams.findIndex((t) => t.id === teamId), 1); changed(); return { ok: true }; },
  };
  const ctx = {
    resourceId: "r1", projectId: "p", signal: new AbortController().signal,
    methods: new Proxy({}, { get: (_, name: string) => async (p: Json) => structuredClone(verbs[name.split(".").pop()!]!(structuredClone(p))) }),
    sdk: { dataChanges: { subscribe: async (l: () => void) => { listeners.add(l); return () => listeners.delete(l); } }, viewState: { get: async (k: string) => kept[k] ?? null, set: async (k: string, v: unknown) => { kept[k] = v; } } },
  } as unknown as AppletCtx;
  return { ctx, agents, teams, saved, kept };
}
const kai = { id: "kai", name: "Kai", color: "#0d9488", role: "Builds", provider: null }, noor = { id: "noor", name: "Noor", color: "#db2777", role: null, provider: null };
const team = (): Team => ({ id: "t", name: "Feature team", leader: "kai", plans: [{ id: "p1", name: "Build", when: "New work", steps: [{ name: "", agents: [{ agent: "kai", part: "Do it" }], readings: 0 }, { name: "Check", agents: [], readings: 0 }], runs: [{ id: "x", at: 1, for: "PDF", steps: [{ leader: "useful", good: true }, { leader: "late", good: false }] }] }] });
const list = () => within(screen.getByRole("navigation", { name: "Agents and teams" }));

it("starts empty, makes an agent and a team, and takes one away", async () => {
  const c = core();
  render(<AgentsApp ctx={c.ctx} />);
  fireEvent.click((await screen.findAllByRole("button", { name: "New agent" })).pop()!);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kai" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  await waitFor(() => expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Kai"));
  fireEvent.click(list().getByRole("button", { name: "New team" }));
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Name"), { target: { value: "Docs" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  await waitFor(() => expect((screen.getByLabelText("Team name") as HTMLInputElement).value).toBe("Docs"));
  expect(c.kept.picked).toEqual({ kind: "team", id: "t-new" });
  await act(async () => { fireEvent.click(list().getByRole("button", { name: "Kai" })); });
  expect(await screen.findByLabelText("Role")).toBeTruthy();
});

it("a team: agents are put into steps, and a plan shows how it went", async () => {
  const c = core([kai, noor], [team()]);
  c.kept.picked = { kind: "team", id: "t" };
  render(<AgentsApp ctx={c.ctx} />);
  const second = await screen.findByRole("group", { name: "Step 2" });
  expect(screen.getByText("0 of the last 1 went well")).toBeTruthy();
  expect(screen.getByText(/Step 1: useful; you: good · Check: late; you: not good/)).toBeTruthy();
  const data = { setData: () => {} };
  const pool = document.querySelector('.comp-team-page__pool [data-rp-id="noor"]')!;
  fireEvent.dragStart(pool, { dataTransfer: data });
  fireEvent.dragOver(second, { dataTransfer: data });
  await act(async () => { fireEvent.drop(second, { dataTransfer: data }); });
  expect(c.saved.at(-1)!.plans[0].steps.map((s: Json) => s.agents.map((m: Json) => m.agent))).toEqual([["kai"], ["noor"]]);
  // From step 1 to step 2, with its part.
  fireEvent.dragStart(document.querySelector('.comp-team-page__member[data-rp-id="kai"]')!, { dataTransfer: data });
  await act(async () => { fireEvent.drop(screen.getByRole("group", { name: "Step 2" }), { dataTransfer: data }); });
  expect(c.saved.at(-1)!.plans[0].steps[1].agents).toEqual([{ agent: "noor", part: "" }, { agent: "kai", part: "Do it" }]);
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Once" })); });
  expect(c.saved.at(-1)!.plans[0].steps[1].readings).toBe(1);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "New plan" })); });
  expect(c.saved.at(-1)!.plans).toHaveLength(2);
  expect(c.saved.at(-1)!.plans[0].id).toBe("p1");
  // A plan without a name is not saved.
  const count = c.saved.length;
  fireEvent.change(screen.getByLabelText("Plan name"), { target: { value: "" } });
  await act(async () => { fireEvent.blur(screen.getByLabelText("Plan name")); });
  expect(c.saved).toHaveLength(count);
});

it("a step takes an agent once, and four at most", () => {
  const plan: Plan = { name: "x", when: "", steps: [{ name: "", agents: ["a", "b", "c", "d"].map((agent) => ({ agent, part: "" })), readings: 0 }, { name: "", agents: [{ agent: "a", part: "p" }], readings: 0 }] };
  expect(placed(plan, "e", 0)).toBe(plan);
  expect(placed(plan, "a", 1)).toBe(plan);
  expect(placed(plan, "b", 1, 0).steps.map((s) => s.agents.length)).toEqual([3, 2]);
  expect(placed(plan, "b", 0, 0)).toBe(plan);
  expect(record(plan)).toBe("Not used yet");
});
