import { describe, expect, it } from "vitest";
import {
  extractPromptVariables,
  normalizeSlashCommand,
  substitutePromptVariables,
} from "./prompts-skills";

describe("prompts-skills helpers", () => {
  it("extracts unique variable placeholders cleanly", () => {
    const vars = extractPromptVariables(
      "Compare {{topic_a}} and {{topic_b}} focusing on {{topic_a}} and {{ deadline }}.",
    );
    expect(vars).toEqual(["topic_a", "topic_b", "deadline"]);
  });

  it("returns empty array when no variables exist", () => {
    expect(extractPromptVariables("Plain prompt without variables.")).toEqual([]);
  });

  it("substitutes provided variables and keeps unfilled placeholders intact", () => {
    const out = substitutePromptVariables(
      "Compare {{topic_a}} vs {{topic_b}} for {{audience}}.",
      {
        topic_a: "Section 2",
        audience: "engineering",
      },
    );
    expect(out).toBe("Compare Section 2 vs {{topic_b}} for engineering.");
  });

  it("normalizes slash commands", () => {
    expect(normalizeSlashCommand("compare", "Compare Sections")).toBe("/compare");
    expect(normalizeSlashCommand("/My Command ", "Fallback")).toBe("/my-command");
    expect(normalizeSlashCommand("/", "Clause Review")).toBe("/clause-review");
  });
});
