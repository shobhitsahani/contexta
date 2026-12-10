import { describe, expect, it } from "vitest";
import { isWebSearchRequest } from "./message-content";

describe("isWebSearchRequest", () => {
  it.each([
    "search it on web",
    "search it on the web",
    "Search the web for what backend means",
    "search online for this",
    "please search the internet for X",
    "do a web search on this topic",
    "google it",
    "google this online",
    "look that up on the web",
  ])("treats %j as a web-search request", (content) => {
    expect(isWebSearchRequest(content)).toBe(true);
  });

  it.each([
    "what is backend",
    "summarise the document",
    "search my document for react hooks",
    "search for flights to Delhi",
    "hi",
    "",
  ])("treats %j as a normal message", (content) => {
    expect(isWebSearchRequest(content)).toBe(false);
  });
});
