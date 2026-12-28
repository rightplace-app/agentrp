import { describe, expect, it } from "vitest";
import { contextOf, type Row } from "../page/copyContext.js";
import { asDeclared } from "./declared.js";

const textOf = (row: Row) => contextOf({ resourceId: "r-1", projectId: "p" }, row).text;

describe("what Copy context hands over", () => {
  it("tells a chat how to inherit that agent", () => {
    const args = /--id @rightplace\/agent\.inherit --args '(.*)'$/m.exec(textOf({ kind: "agent", id: "kai", name: "Kai" }))?.[1];
    expect(asDeclared("@rightplace/agent.inherit", JSON.parse(args!))).toEqual({ resourceId: "r-1", agentId: "kai" });
  });

  // `inherit` marks a chat's connection with the same item (AGENT_ITEM in backend/src/lib.rs).
  it("names the agent as an item of its Resource", () => {
    expect(contextOf({ resourceId: "r-1", projectId: "p" }, { kind: "agent", id: "kai", name: "Kai" }).refs[0])
      .toEqual({ type: "agent.agent", id: "kai", resourceId: "r-1", label: "Kai" });
  });

  it("offers it for no team, and not for the place where agents are made", () => {
    expect(textOf({ kind: "team", id: "t", name: "Feature team" })).not.toContain("inherit");
    expect(textOf({ kind: "all" })).not.toContain("inherit");
  });
});
