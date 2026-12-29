// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ToastProvider } from "@rightplace/ui";
import { AgentPage } from "../page/AgentPage.js";
import { ago, handedAgent, withStored } from "../page/agent.js";
import { asDeclared } from "./declared.js";

vi.mock("@rightplace/ui", async (original) => ({ ...(await original<typeof import("@rightplace/ui")>()), ...(await import("./menus.js")).menus }));

afterEach(cleanup);
const settle = (ms = 60) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

function open(over: Record<string, unknown> = {}, failSave = false, instances: unknown = { available: false, instances: [] }, collected: unknown[] = []) {
  const agent = { id: "r1/mira", resourceId: "r1", agentId: "mira", name: "Mira", role: "Plans", color: "#7c3aed", provider: "claude-code", model: null, mode: null, worktree: false, instructions: "Be brief.", notes: ["One", "Two"], skills: [], deviceNotes: [{ id: "n1", text: "A note", chatId: "c", chatTitle: "Export", createdAt: 1 }], ...over };
  const calls: [string, Record<string, unknown>][] = [];
  const methods = new Proxy({}, { get: (_, name: string) => async (given: Record<string, unknown>) => {
    const params = asDeclared(name, given);
    const verb = name.split(".").pop()!;
    if (verb === "get") return agent;
    if (verb === "listProviders") return { available: true, providers: [{ id: "claude-code", name: "Claude Code" }] };
    if (verb === "listChats") return { chats: [{ id: "k1", title: "Build it", parentTitle: "Export", provider: "x", lastUsedAt: 1, resourceId: "ac" }] };
    if (verb === "listInstances") return instances;
    if (verb === "listCollected") return { items: collected };
    calls.push([verb, params]);
    if (verb === "save" && failSave) throw new Error("disk full");
    return { ok: true };
  } });
  const openResource = vi.fn(async () => {});
  const ctx = { resourceId: "r1", projectId: "p", signal: new AbortController().signal, methods, sdk: { workspaces: { openResource }, resources: { listByType: async () => chatResources } } } as unknown as AppletCtx;
  render(<AgentPage ctx={ctx} agentId="mira" agents={[]} onOpenTeam={() => {}} onDelete={() => {}} teams={[{ id: "t", name: "Feature team", leader: "mira", members: ["mira"], plans: 1 }]} />, { wrapper: ToastProvider });
  return { calls, openResource };
}

const chatResources: { id: string; projectId: string; appOwned?: boolean }[] = [];
it("starts a chat that calls the agent: in the project's Agent Chat, else in RightPlace's own", async () => {
  const { openResource } = open();
  await settle();
  const start = async () => { fireEvent.click(screen.getByRole("button", { name: "Start a chat" })); await settle(); };
  await start();
  expect(screen.getByRole("alert").textContent).toBe("This project has no Agent Chat yet. Add one, then start the chat again.");
  const wanted = (resourceId: string) => ({ resourceId, appletId: "@rightplace/agent-chat", seed: { call: "r1/mira" } });
  chatResources.push({ id: "other", projectId: "q" }, { id: "own", projectId: "default", appOwned: true });
  await start();
  expect(openResource).toHaveBeenLastCalledWith(wanted("own"));
  expect(screen.queryByRole("alert")).toBeNull();
  chatResources.push({ id: "here", projectId: "p" });
  await start();
  expect(openResource).toHaveBeenLastCalledWith(wanted("here"));
  expect(openResource).toHaveBeenCalledTimes(2);
  cleanup();
  open({ provider: null });
  await settle();
  expect(screen.queryByRole("button", { name: "Start a chat" })).toBeNull();
});

it("saves a change after typing and keeps the typed text when saving fails", async () => {
  const { calls } = open({}, true);
  await settle();
  const role = screen.getByLabelText("Role") as HTMLInputElement;
  fireEvent.change(role, { target: { value: "Leads" } });
  expect(calls).toEqual([]);
  fireEvent.blur(role);
  await settle();
  expect(calls).toEqual([["save", { resourceId: "r1", agentId: "mira", changes: { role: "Leads" } }]]);
  expect(role.value).toBe("Leads");
  expect(screen.getByRole("alert").textContent).toBe("disk full");
});

it("does not save an empty name", async () => {
  const { calls } = open();
  await settle();
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: " " } });
  fireEvent.blur(screen.getByLabelText("Name"));
  await settle();
  expect(calls).toEqual([]);
});

it("moves a note into the agent's own, and opens a chat where it is", async () => {
  const { calls, openResource } = open();
  await settle();
  fireEvent.click(screen.getAllByRole("button", { name: "More for this note" }).at(-1)!);
  fireEvent.click(screen.getByRole("menuitem", { name: "Add to Mira's notes" }));
  await settle();
  expect(calls.map(([verb]) => verb)).toEqual(["setNotes", "deleteNote"]);
  expect(calls[0][1].entries).toEqual(["One", "Two", "A note"]);
  fireEvent.click(screen.getByText("Build it"));
  expect(openResource).toHaveBeenCalledWith({ resourceId: "ac", appletId: "@rightplace/agent-chat", seed: { chatId: "k1" } });
});

it("shows what other chats put forward, and adds or deletes what is shown or one line", async () => {
  const { calls } = open({}, false, undefined, [{ id: "x1", text: "Tests need Docker", chatTitle: "storage review", createdAt: 1 }, { id: "x2", text: "Port 5179 is taken", chatTitle: null, createdAt: 2 }]);
  await settle();
  const rows = [...document.querySelectorAll<HTMLElement>("[data-rp-type='agent.collected']")];
  expect(rows.map((row) => [row.dataset.rpId, ...[...row.querySelectorAll("span")].map((part) => part.textContent)])).toEqual([["x1", "Tests need Docker", "storage review"], ["x2", "Port 5179 is taken"]]);
  const choose = (n: number, item: string) => { fireEvent.click(screen.getAllByRole("button", { name: "More for this collected note" })[n]!); fireEvent.click(screen.getByRole("menuitem", { name: item })); };
  choose(1, "Add to Mira's notes");
  choose(0, "Delete");
  fireEvent.click(screen.getByRole("button", { name: "Add all to Mira's notes" }));
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Delete all" }));
  await settle();
  const here = { resourceId: "r1", agentId: "mira" }, shown = { ...here, ids: ["x1", "x2"] };
  const one = [["ingestCollected", { ...here, ids: ["x2"] }], ["deleteCollected", { ...here, ids: ["x1"] }], ["ingestCollected", shown]];
  expect(calls).toEqual(one);
  expect(screen.getByText("Delete all 2 collected notes?")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await settle();
  expect(calls).toEqual([...one, ["deleteCollected", shown]]);
  cleanup();
  open({}, false, undefined, [{ id: "x1", text: "Tests need Docker", chatTitle: null, createdAt: 1 }]);
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Delete all" }));
  await settle();
  expect(screen.getByText("Delete this collected note?")).toBeTruthy();
  cleanup();
  open();
  await settle();
  expect(screen.queryByText("Collected")).toBeNull();
});

it("lists the chats in other programs that took on the agent, and says nothing when there are none or RightPlace cannot say", async () => {
  const seen = Math.floor(Date.now() / 1000) - 300;
  const chat = { connectionId: "a", name: "storage review", product: "codex", computer: "Mac mini", here: false, state: "connected", lastSeenAt: seen };
  open({}, false, { available: true, instances: [chat, { ...chat, connectionId: "b", name: null, product: "claude-code", here: true, lastSeenAt: null }] });
  await settle();
  const rows = [...document.querySelectorAll<HTMLElement>("[data-rp-type='agent.instance']")];
  expect(rows.map((row) => [...row.children].map((part) => part.textContent))).toEqual([["storage review", "codex", "on Mac mini", "5 min"], ["Chat", "claude-code"]]);
  expect(rows.map((row) => [row.dataset.rpId, row.dataset.rpLabel, row.dataset.rpSource])).toEqual([["a", "storage review", "r1"], ["b", "Chat", "r1"]]);
  for (const none of [{ available: true, instances: [] }, { available: false, instances: [chat] }]) {
    cleanup();
    open({}, false, none);
    await settle();
    expect(screen.getByText("Build it")).toBeTruthy();
    expect(screen.queryByText("In other programs")).toBeNull();
  }
});

it("keeps a stored choice nobody offers, and says how long ago", () => {
  expect(withStored([{ id: "a", name: "A" }], "b").map((c) => c.id)).toEqual(["a", "b"]);
  expect(withStored(undefined, null)).toEqual([]);
  expect([ago(0, 10_000), ago(0, 300_000), ago(0, 7_200_000)]).toEqual(["now", "5 min", "2 h"]);
  const now = new Date(2026, 11, 27, 12).getTime(), at = (...day: [number, number, number, number]) => ago(new Date(...day).getTime(), now);
  expect([at(2026, 11, 26, 9), at(2026, 11, 25, 23), at(2025, 11, 18, 9)]).toEqual(["Yesterday", "Dec 25", "Dec 18, 2025"]);
});

it("hands over the agent's address, only to who takes it", () => {
  const agent = { resourceId: "r1", agentId: "mira", name: "Mira", role: "Plans" };
  expect(handedAgent(agent, { types: ["@rightplace/agent:agent"], markdown: false }).items).toEqual([{ type: "@rightplace/agent:agent", value: { resourceId: "r1", agentId: "mira", name: "Mira" }, markdown: "**Mira**: Plans", label: "Mira" }]);
  expect(handedAgent(agent, { types: ["@rightplace/core:text"], markdown: false }).items).toEqual([]);
});

it("shows the letter without a portrait, keeps the middle square of a chosen picture, and takes it away", async () => {
  const drawImage = vi.fn();
  vi.stubGlobal("createImageBitmap", async (file: File) => { if (file.name === "note.txt") throw new Error("no"); return { width: 400, height: 200, close() {} }; });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {}, drawImage } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,QUJD");
  const { calls } = open();
  await settle();
  expect(document.querySelector(".comp-agent-face")!.textContent).toBe("M");
  fireEvent.change(screen.getByLabelText("Portrait file"), { target: { files: [new File(["x"], "me.png")] } });
  await settle();
  expect(calls).toEqual([["setPortrait", { resourceId: "r1", agentId: "mira", image: "QUJD" }]]);
  expect(drawImage.mock.calls[0]!.slice(1)).toEqual([100, 0, 200, 200, 0, 0, 256, 256]);
  fireEvent.change(screen.getByLabelText("Portrait file"), { target: { files: [new File(["x"], "note.txt")] } });
  await settle();
  expect(screen.getByRole("alert").textContent).toBe("note.txt is not a picture that can be read here.");
  cleanup();
  const later = open({ portrait: "data:image/jpeg;base64,QUJD" });
  await settle();
  expect(document.querySelector("img.comp-agent-face")!.getAttribute("src")).toBe("data:image/jpeg;base64,QUJD");
  fireEvent.click(screen.getByRole("button", { name: "Change picture or colour" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Remove portrait" }));
  await settle();
  expect(later.calls).toEqual([["setPortrait", { resourceId: "r1", agentId: "mira", image: null }]]);
});
