// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { AgentPage } from "../page/AgentPage.js";
import { ago, handedAgent, withPicked, withStored } from "../page/agent.js";

afterEach(cleanup);
const settle = (ms = 60) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

function open(over: Record<string, unknown> = {}, failSave = false) {
  const agent = { id: "r1/mira", resourceId: "r1", agentId: "mira", name: "Mira", role: "Plans", color: "#7c3aed", provider: "claude-code", model: null, mode: null, worktree: false, instructions: "Be brief.", notes: ["One", "Two"], skills: [], silos: [{ id: "s-9", name: "Old" }], deviceNotes: [{ id: "n1", text: "A note", chatId: "c", chatTitle: "Export", createdAt: 1 }], ...over };
  const calls: [string, Record<string, unknown>][] = [];
  const methods = new Proxy({}, { get: (_, name: string) => async (params: Record<string, unknown>) => {
    const verb = name.split(".").pop()!;
    if (verb === "get") return agent;
    if (verb === "listProviders") return { available: true, providers: [{ id: "claude-code", name: "Claude Code" }] };
    if (verb === "listSilos") return { silos: [{ id: "s-1", name: "Work" }] };
    if (verb === "listChats") return { chats: [{ id: "k1", title: "Build it", parentTitle: "Export", provider: "x", lastUsedAt: 1, resourceId: "ac" }] };
    calls.push([verb, params]);
    if (verb === "save" && failSave) throw new Error("disk full");
    return { ok: true };
  } });
  const openResource = vi.fn(async () => {});
  const ctx = { resourceId: "r1", projectId: "p", signal: new AbortController().signal, methods, sdk: { workspaces: { openResource } } } as unknown as AppletCtx;
  render(<AgentPage ctx={ctx} agentId="mira" teams={[{ id: "t", name: "Feature team", leader: "mira", members: ["mira"], plans: 1 }]} />);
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
  fireEvent.click(screen.getByRole("button", { name: "Add to Mira's notes" }));
  await settle();
  expect(calls.map(([verb]) => verb)).toEqual(["setNotes", "deleteNote"]);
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
  fireEvent.click(screen.getByRole("button", { name: "Remove portrait" }));
  await settle();
  expect(later.calls).toEqual([["setPortrait", { resourceId: "r1", agentId: "mira", image: null }]]);
});

it("picks the silos the agent may search, and shows one that is gone", async () => {
  const { calls } = open();
  await settle();
  expect(screen.getByText("not found")).toBeTruthy();
  fireEvent.click(screen.getByRole("switch", { name: "Work" }));
  await settle();
  fireEvent.click(screen.getByRole("switch", { name: "Old" }));
  await settle();
  expect(calls).toEqual([
    ["setSilos", { resourceId: "r1", agentId: "mira", silos: [{ id: "s-9", name: "Old" }, { id: "s-1", name: "Work" }] }],
    ["setSilos", { resourceId: "r1", agentId: "mira", silos: [] }],
  ]);
  // Until the list is there, nothing is said to be gone.
  expect(withPicked(undefined, [{ id: "a", name: "A" }])).toEqual([{ id: "a", name: "A", gone: false }]);
});
