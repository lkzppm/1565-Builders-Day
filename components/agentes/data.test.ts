import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type AgentInfo, TREE } from "./data";

const todos = (a: AgentInfo): AgentInfo[] => [a, ...(a.children ?? []).flatMap(todos)];

describe("agent tree", () => {
  it("links only to files that exist in this tree", () => {
    for (const file of todos(TREE).flatMap((a) => a.files)) {
      // The bus sheet lives on its own branch until it is merged.
      if (file.ref !== "ficha")
        expect(existsSync(join(process.cwd(), file.path)), file.path).toBe(true);
    }
  });

  it("has one id per agent", () => {
    const ids = todos(TREE).map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
