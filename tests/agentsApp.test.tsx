// @vitest-environment jsdom
/** The Resource's page, through a stand-in for Core that keeps agents and teams and says when they changed. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ToastProvider } from "@rightplace/ui";
import { AgentsApp } from "../page/AgentsApp.js";
import { record, type Team } from "../page/agent.js";
import { asDeclared } from "./declared.js";

// An opened list of the real Select brings a second React into the test; what matters here is what it offers and what a choice does.
vi.mock("@rightplace/ui", async (original) => ({
  ...(await original<typeof import("@rightplace/ui")>()),
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactElement<{ "aria-label"?: string; children?: ReactNode }>[] }) => (
    <select aria-label={children[0]!.props["aria-label"]} value={value} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children[1]!.props.children}</select>),
  ...(await import("./menus.js")).menus,
  SelectItem: ({ value, children, textValue }: { value: string; children: ReactNode; textValue?: string }) => <option value={value}>{textValue ?? children}</option>,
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
  const stand: { ctx: AppletCtx; agents: Json[]; teams: Team[]; saved: Json[]; kept: Json; fail?: string } = { agents, teams, saved, kept } as never;
  stand.ctx = {
    resourceId: "r1", projectId: "p", signal: new AbortController().signal,
    methods: new Proxy({}, { get: (_, name: string) => async (p: Json) => { if (stand.fail && name.endsWith("saveTeam")) throw new Error(stand.fail); return structuredClone(verbs[name.split(".").pop()!]!(asDeclared(name, p))); } }),
    sdk: { dataChanges: { subscribe: async (l: () => void) => { listeners.add(l); return () => listeners.delete(l); } }, viewState: { get: async (k: string) => kept[k] ?? null, set: async (k: string, v: unknown) => { kept[k] = v; } } },
  } as unknown as AppletCtx;
  return stand;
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
  // With nobody leading, the page asks only that; the list can also make an agent, which then leads.
  const ask = within(await screen.findByRole("region", { name: "Who leads?" }));
  expect(ask.getAllByRole("button").map((b) => b.textContent)).toEqual(["New agent"]);
  fireEvent.click(ask.getByRole("button", { name: "New agent" }));
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Mira" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create" })); });
  expect(c.saved.at(-1)).toEqual({ leader: "mira-1" });
  await waitFor(() => expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Leader" }).selectedOptions[0]!.textContent).toBe("Mira"));
  // The leader can be taken away again, which brings the question back.
  fireEvent.change(screen.getByRole("combobox", { name: "Leader" }), { target: { value: "-" } });
  expect(await screen.findByRole("region", { name: "Who leads?" })).toBeTruthy();
});

const dialog = () => within(screen.getByRole("dialog"));
const press = (name: string) => act(async () => { fireEvent.click(dialog().getByRole("button", { name })); });
const take = async (name: string, agent: string) => { await press(name); await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: agent })); }); };
const choose = (name: string, value: string) => fireEvent.change(dialog().getByRole("combobox", { name }), { target: { value } });

it("a team shows its plans and what they did, and a plan opens to be changed", async () => {
  const c = core([kai, noor], [team()]);
  c.kept.picked = { kind: "team", id: "t" };
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  const open = await screen.findByRole("button", { name: "Build" });
  const row = open.closest("li")!;
  expect([...row.querySelectorAll(".comp-team-page__flow li")].map((li) => li.textContent)).toEqual(["KStepKai", "?CheckNobody yet"]);
  expect(within(row).getByText("0 of 1 went well")).toBeTruthy();
  const done = within(screen.getByRole("region", { name: "Done so far" }));
  fireEvent.click(done.getByRole("button", { name: /PDF/ }));
  expect(done.getByText("useful, you: good")).toBeTruthy();
  expect(done.getByText("late, you: not good")).toBeTruthy();
  expect(done.getByText("Not good")).toBeTruthy();
  fireEvent.click(open);

  // An agent is once in a step; two or more can read each other.
  const second = "Add an agent to step 2";
  await take(second, "Noor");
  await press(second);
  expect(screen.queryByRole("menuitem", { name: "Noor" })).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Kai" })); });
  choose("How the agents of step 2 work together", "1");
  fireEvent.change(dialog().getByLabelText("What Noor does in step 2"), { target: { value: "Read it" } });
  await press("More for step 2");
  await act(async () => { fireEvent.click(dialog().getByRole("menuitem", { name: "Move up" })); });
  await press("Add a step");
  // Nothing is kept until Save, and an empty step is left out.
  expect(c.saved).toHaveLength(0);
  await press("Save");
  expect(c.saved).toEqual([{ plans: [{ ...team().plans[0], steps: [{ name: "Check", agents: [{ agent: "noor", part: "Read it" }, { agent: "kai", part: "" }], readings: 1 }, { name: "", agents: [{ agent: "kai", part: "Do it" }], readings: 0 }] }] }]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("a new plan needs a name and an agent; changes are not lost by closing; a plan can be deleted", async () => {
  const c = core([kai], [team()]);
  c.kept.picked = { kind: "team", id: "t" };
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  fireEvent.click(await screen.findByRole("button", { name: "New plan" }));
  await press("Save");
  expect(dialog().getByRole("alert").textContent).toBe("Give the plan a name.");
  fireEvent.change(dialog().getByLabelText("Plan"), { target: { value: "Bug" } });
  await press("Save");
  expect(dialog().getByRole("alert").textContent).toBe("Add an agent to a step.");
  // Closing asks first.
  await press("Cancel");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Keep editing" })); });
  // The list can also make the agent, which is then in the step.
  await take("Add an agent to step 1", "New agent…");
  const making = within(screen.getByRole("dialog", { name: "New agent" }));
  fireEvent.change(making.getByLabelText("Name"), { target: { value: "Mira" } });
  await act(async () => { fireEvent.click(making.getByRole("button", { name: "Create" })); });
  expect(await dialog().findByLabelText("What Mira does in step 1")).toBeTruthy();
  await press("Save");
  expect(c.saved.at(-1)!.plans.map((p: Json) => [p.name, p.steps.length, p.steps[0].agents[0].agent])).toEqual([["Build", 2, "kai"], ["Bug", 1, "mira-1"]]);

  fireEvent.click(await screen.findByRole("button", { name: "Build" }));
  await press("Delete plan");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Delete" })); });
  expect(c.saved.at(-1)!.plans.map((p: Json) => p.name)).toEqual(["Bug"]);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Build" })).toBeNull());
});

it("a plan that cannot be saved stays open with what was typed", async () => {
  const c = core([kai], [team()]);
  c.kept.picked = { kind: "team", id: "t" };
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  fireEvent.click(await screen.findByRole("button", { name: "Build" }));
  fireEvent.change(dialog().getByLabelText("Use it for"), { target: { value: "Everything" } });
  c.fail = "The disk is full.";
  await press("Save");
  expect(dialog().getByRole("alert").textContent).toBe("The disk is full.");
  expect(dialog().getByLabelText<HTMLInputElement>("Use it for").value).toBe("Everything");
  expect(screen.getByText("New work")).toBeTruthy();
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

it("an agent and a team are deleted from their page's menu, after asking", async () => {
  const c = core([kai], [team()]);
  render(<AgentsApp ctx={c.ctx} />, { wrapper: ToastProvider });
  await screen.findByLabelText("Role");
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete agent" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Delete" })); });
  expect(c.agents).toHaveLength(0);
});

it("a plan nobody used says so", () => {
  expect(record({ name: "x", when: "", steps: [] })).toBe("Not used yet");
});
