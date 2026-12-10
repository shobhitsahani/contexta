import { describe, expect, it } from "vitest";
import { extractWebSearchQuery, isWebSearchRequest } from "./message-content";

describe("isWebSearchRequest", () => {
  it.each([
    "use the web",
    "use web",
    "please use the web",
    "use the internet",
    "use the web to check latest TypeScript release",
    "what is the capital of France? use the web",
    "search it on web",
    "search it on the web",
    "Search the web for what backend means",
    "search online for this",
    "please search the internet for X",
    "do a web search on this topic",
    "check the web",
    "check online",
    "google it",
    "google this online",
    "look that up on the web",
    "answer from the web",
  ])("treats %j as a web-search request", (content) => {
    expect(isWebSearchRequest(content)).toBe(true);
  });

  it.each([
    "what is backend",
    "summarise the document",
    "search my document for react hooks",
    "search for flights to Delhi",
    "how does the web app work?",
    "check the web server config",
    "hi",
    "",
  ])("treats %j as a normal message", (content) => {
    expect(isWebSearchRequest(content)).toBe(false);
  });
});

describe("extractWebSearchQuery", () => {
  it("returns null for pure follow-up commands", () => {
    expect(extractWebSearchQuery("use the web")).toBeNull();
    expect(extractWebSearchQuery("please use the web")).toBeNull();
    expect(extractWebSearchQuery("search it on the web")).toBeNull();
    expect(extractWebSearchQuery("do a web search on this topic")).toBeNull();
    expect(extractWebSearchQuery("google it")).toBeNull();
    expect(extractWebSearchQuery("look that up on the web")).toBeNull();
  });

  it("extracts standalone question when combined with use the web", () => {
    expect(extractWebSearchQuery("what is React 19? use the web")).toBe("what is React 19?");
    expect(extractWebSearchQuery("use the web to check who won the prize")).toBe(
      "check who won the prize",
    );
    expect(extractWebSearchQuery("Search the web for what backend means")).toBe(
      "what backend means",
    );
  });
});
