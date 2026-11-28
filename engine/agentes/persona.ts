// skills/<name>/SKILL.md is the only copy of each prompt. Its frontmatter is not sent.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const lerPersona = (nome: string) =>
  readFileSync(join(process.cwd(), "skills", nome, "SKILL.md"), "utf8")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .trim();
