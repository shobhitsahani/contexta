import { describe, expect, it } from "vitest";
import {
  computePopoverPosition,
  formatQuotedSelection,
} from "./selection-ask-popover";

describe("formatQuotedSelection", () => {
  it("quotes single-line selection with trailing blank line", () => {
    expect(formatQuotedSelection("  A higher-resolution screenshot  ")).toBe(
      "> A higher-resolution screenshot\n\n",
    );
  });

  it("quotes multi-line selection line by line preserving empty lines", () => {
    expect(formatQuotedSelection("First line\n\nSecond line")).toBe(
      "> First line\n>\n> Second line\n\n",
    );
  });
});

describe("computePopoverPosition", () => {
  it("places popover above centered selection when space is available", () => {
    expect(
      computePopoverPosition(
        { top: 240, bottom: 260, left: 400, width: 200 },
        1280,
      ),
    ).toEqual({
      top: 230,
      left: 500,
      placement: "above",
    });
  });

  it("flips below selection when too close to the top bar", () => {
    expect(
      computePopoverPosition(
        { top: 40, bottom: 60, left: 400, width: 120 },
        1280,
      ),
    ).toEqual({
      top: 70,
      left: 460,
      placement: "below",
    });
  });

  it("clamps horizontal position inside viewport edges", () => {
    const leftEdge = computePopoverPosition(
      { top: 200, bottom: 220, left: 0, width: 20 },
      390,
    );
    expect(leftEdge.left).toBe(84);

    const rightEdge = computePopoverPosition(
      { top: 200, bottom: 220, left: 375, width: 20 },
      390,
    );
    expect(rightEdge.left).toBe(306);
  });
});
