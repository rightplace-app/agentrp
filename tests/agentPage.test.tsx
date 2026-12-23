// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { AgentPage } from "../page/AgentPage.js";
import { ago, handedAgent, withStored } from "../page/agent.js";

afterEach(cleanup);
const settle = (ms = 60) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

function open(over: Record<string, unknown> = {}, failSave = false) {
  const agent = { resourceId: "a1", name: "Mira", role: "Plans", color: "#7c3aed", provider: "claude-code", model: null, mode: null, worktree: false, instructions: "Be brief.", memory: ["One", "Two"], skills: [], notes: [{ id: "n1", text: "A note", chatId: "c", chatTitle: "Export", createdAt: 1 }], ...over };
  const calls: [string, Record<string, unknown>][] = [];
  const methods = new Proxy({}, { get: (_, name: string) => async (params: Record<string, unknown>) => {
    const verb = name.split(".").pop()!;
    if (verb === "get") return agent;
    if (verb === "listProviders") return { available: true, providers: [{ id: "claude-code", name: "Claude Code" }] };
    if (verb === "listChats") return { chats: [{ id: "k1", title: "Build it", parentTitle: "Export", provider: "x", lastUsedAt: 1, resourceId: "ac" }] };
    calls.push([verb, params]);
    if (verb === "save" && failSave) throw new Error("disk full");
    return { ok: true };
  } });
  const openResource = vi.fn(async () => {});
  const ctx = { resourceId: "a1", projectId: "p", signal: new AbortController().signal, methods, sdk: { workspaces: { openResource } } } as unknown as AppletCtx;
  render(<AgentPage ctx={ctx} />);
  return { calls, openResource };
}

it("saves a change after typing and keeps the typed text when saving fails", async () => {
  const { calls } = open({}, true);
  await settle();
  const role = screen.getByLabelText("Role") as HTMLInputElement;
  fireEvent.change(role, { target: { value: "Leads" } });
  expect(calls).toEqual([]);
  fireEvent.blur(role);
  await settle();
  expect(calls).toEqual([["save", { resourceId: "a1", changes: { role: "Leads" } }]]);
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

it("moves a note into the agent's memory, and opens a chat where it is", async () => {
  const { calls, openResource } = open();
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Add to memory" }));
  await settle();
  expect(calls.map(([verb]) => verb)).toEqual(["setMemory", "deleteNote"]);
  expect(calls[0][1].entries).toEqual(["One", "Two", "A note"]);
  fireEvent.click(screen.getByText("Build it"));
  expect(openResource).toHaveBeenCalledWith({ resourceId: "ac", appletId: "@rightplace/agent-chat", seed: { chatId: "k1" } });
});

it("keeps a stored choice nobody offers, and says how long ago", () => {
  expect(withStored([{ id: "a", name: "A" }], "b").map((c) => c.id)).toEqual(["a", "b"]);
  expect(withStored(undefined, null)).toEqual([]);
  expect([ago(0, 10_000), ago(0, 300_000), ago(0, 7_200_000)]).toEqual(["now", "5 min", "2 h"]);
});

it("hands over the agent's address, only to who takes it", () => {
  const agent = { resourceId: "a1", name: "Mira", role: "Plans" };
  expect(handedAgent(agent, { types: ["@rightplace/agent:agent"], markdown: false }).items).toEqual([{ type: "@rightplace/agent:agent", value: { resourceId: "a1", name: "Mira" }, markdown: "**Mira**: Plans", label: "Mira" }]);
  expect(handedAgent(agent, { types: ["@rightplace/core:text"], markdown: false }).items).toEqual([]);
});
