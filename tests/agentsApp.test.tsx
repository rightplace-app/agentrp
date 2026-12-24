// @vitest-environment jsdom
/** The Resource's page, through a stand-in for Core that keeps agents and teams and says when they changed. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ToastProvider } from "@rightplace/ui";
import { AgentsApp } from "../page/AgentsApp.js";
import { placed, record, type Plan, type Team } from "../page/agent.js";
import { asDeclared } from "./declared.js";

// An opened list of the real Select brings a second React into the test; what matters here is what it offers and what a choice does.
vi.mock("@rightplace/ui", async (original) => ({
  ...(await original<typeof import("@rightplace/ui")>()),
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactElement<{ "aria-label"?: string; children?: ReactNode }>[] }) => (
    <select aria-label={children[0]!.props["aria-label"]} value={value} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children[1]!.props.children}</select>),
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

afterEach(cleanup);
type Json = Record<string, any>;

function core(agents: Json[] = [], teams: Team[] = []) {
  const listeners = new Set<() => void>(), saved: Json[] = [], kept: Json = {};
  const changed = () => { for (const l of [...listeners]) l(); };
  const overview = () => ({ agents, teams: teams.map((t) => ({ id: t.id, name: t.name, leader: t.leader, members: [t.leader, ...t.plans.flatMap((p) => p.steps.flatMap((s) => s.agents.map((m) => m.agent)))].filter(Boolean), plans: t.plans.length })) });
  const verbs: Record<string, (p: Json) => unknown> = {
    overview, listProviders: () => ({ available: true, providers: [] }), listChats: () => ({ chats: [] }),
    get: ({ agentId }) => ({ role: null, provider: null, model: null, mode: null, worktree: false, instructions: "", notes: [], skills: [], deviceNotes: [], portrait: null, ...agents.find((a) => a.id === agentId), id: `r1/${agentId}`, resourceId: "r1", agentId }),
    addAgent: ({ name }) => { agents.push({ id: `${name.toLowerCase()}-1`, name, color: "#0d9488", role: null, provider: null }); changed(); return { id: `${name.toLowerCase()}-1` }; },
    deleteAgent: ({ agentId }) => { agents.splice(agents.findIndex((a) => a.id === agentId), 1); changed(); return { ok: true }; },
    getTeam: ({ teamId }) => teams.find((t) => t.id === teamId),
    saveTeam: ({ teamId, changes }) => { saved.push(changes); let t = teams.find((x) => x.id === teamId); if (!t) { t = { id: "t-new", name: "", leader: null, plans: [] }; teams.push(t); } Object.assign(t, changes); changed(); return { id: t.id }; },
    deleteTeam: ({ teamId }) => { teams.splice(teams.findIndex((t) => t.id === teamId), 1); changed(); return { ok: true }; },
  };
  const ctx = {
    resourceId: "r1", projectId: "p", signal: new AbortController().signal,
    methods: new Proxy({}, { get: (_, name: string) => async (p: Json) => structuredClone(verbs[name.split(".").pop()!]!(asDeclared(name, p))) }),
    sdk: { dataChanges: { subscribe: async (l: () => void) => { listeners.add(l); return () => listeners.delete(l); } }, viewState: { get: async (k: string) => kept[k] ?? null, set: async (k: string, v: unknown) => { kept[k] = v; } } },
  } as unknown as AppletCtx;
  return { ctx, agents, teams, saved, kept };
}
const kai = { id: "kai", name: "Kai", color: "#0d9488", role: "Builds", provider: null }, noor = { id: "noor", name: "Noor", color: "#db2777", role: null, provider: null };
const team = (): Team => ({ id: "t", name: "Feature team", leader: "kai", plans: [{ id: "p1", name: "Build", when: "New work", steps: [{ name: "", agents: [{ agent: "kai", part: "Do it" }], readings: 0 }, { name: "Check", agents: [], readings: 0 }], runs: [{ id: "x", at: 1, for: "PDF", steps: [{ leader: "useful", good: true }, { leader: "late", good: false }] }] }] });
const list = () => within(screen.getByRole("navigation", { name: "Agents and teams" }));

it("starts empty, makes an agent and a team, and takes one away", async () => {
  const c = core();
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  // Nothing made yet: the list only says so, and the pane offers both.
  expect(await screen.findByRole("heading", { name: "What do you want to make?" })).toBeTruthy();
  expect(list().getByText("No agents yet")).toBeTruthy();
  expect(list().getByText("No teams yet")).toBeTruthy();
  expect(list().queryAllByRole("button")).toHaveLength(0);
  // Or the person's own agent makes them: it is told how, and that the person is asked.
  const made: Json[] = [];
  Object.assign(c.ctx.sdk, { contextIds: { create: async (input: Json) => { made.push(input); return { rpid: "rpid:m4k3n0w2" }; } }, clipboard: { write: async () => {} } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy context" })); });
  expect(made[0]).toMatchObject({ kind: "agent.all", refs: [{ type: "resource", id: "r1", projectId: "p" }] });
  const example = /for example, (\{.*\})$/m.exec(made[0]!.text)![1]!;
  asDeclared("@rightplace/agent.create", JSON.parse(example));
  fireEvent.click(screen.getByRole("button", { name: "New agent" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kai" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  await waitFor(() => expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Kai"));
  expect(screen.queryByRole("heading", { name: "What do you want to make?" })).toBeNull();
  fireEvent.click(list().getByRole("button", { name: "New team" }));
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Name"), { target: { value: "Docs" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  await waitFor(() => expect((screen.getByLabelText("Team name") as HTMLInputElement).value).toBe("Docs"));
  expect(c.kept.picked).toEqual({ kind: "team", id: "t-new" });
  await act(async () => { fireEvent.click(list().getByRole("button", { name: "Kai" })); });
  expect(await screen.findByLabelText("Role")).toBeTruthy();
});

it("a team can come first, and then asks for an agent to lead it", async () => {
  const c = core();
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  fireEvent.click(await screen.findByRole("button", { name: "New team" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Docs" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  // The leader is picked from the agents that are there; the list can also make one, which then leads.
  const leader = await screen.findByRole("combobox", { name: "Leader" });
  expect(within(leader).getAllByRole("option").map((o) => o.textContent).filter(Boolean)).toEqual(["Choose a leader", "New agent…"]);
  fireEvent.change(leader, { target: { value: "+" } });
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Mira" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  expect(c.saved.at(-1)).toEqual({ leader: "mira-1" });
  await waitFor(() => expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Leader" }).selectedOptions[0]!.textContent).toBe("Mira"));
});

it("a team: agents are put into steps, and a plan shows how it went", async () => {
  const c = core([kai, noor], [team()]);
  c.kept.picked = { kind: "team", id: "t" };
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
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

it("copies an agent and a team as an rpid whose text holds no name", async () => {
  const c = core([kai], [team()]);
  const made: Json[] = [], written: string[] = [];
  Object.assign(c.ctx.sdk, { contextIds: { create: async (input: Json) => { made.push(input); return { rpid: "rpid:k3f9x2a7" }; } }, clipboard: { write: async (text: string) => { written.push(text); } } });
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  const button = await screen.findByRole("button", { name: "Copy context" });
  await act(async () => { fireEvent.click(button); });
  expect(written).toEqual(["“Kai” (rpid:k3f9x2a7, read it with `rprp context rpid:k3f9x2a7`)"]);
  expect(await screen.findByText("Copied rpid:k3f9x2a7")).toBeTruthy();
  await act(async () => { fireEvent.click(list().getByRole("button", { name: "Feature team" })); });
  await screen.findByLabelText("Team name");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy context" })); });
  expect(made.map((m) => [m.kind, m.refs[0].id, m.reuse])).toEqual([["agent.agent", "kai", true], ["agent.team", "t", true]]);
  expect(made.some((m) => /Kai|Feature team/.test(m.text))).toBe(false);
});

it("a step takes an agent once, and four at most", () => {
  const plan: Plan = { name: "x", when: "", steps: [{ name: "", agents: ["a", "b", "c", "d"].map((agent) => ({ agent, part: "" })), readings: 0 }, { name: "", agents: [{ agent: "a", part: "p" }], readings: 0 }] };
  expect(placed(plan, "e", 0)).toBe(plan);
  expect(placed(plan, "a", 1)).toBe(plan);
  expect(placed(plan, "b", 1, 0).steps.map((s) => s.agents.length)).toEqual([3, 2]);
  expect(placed(plan, "b", 0, 0)).toBe(plan);
  expect(record(plan)).toBe("Not used yet");
});
