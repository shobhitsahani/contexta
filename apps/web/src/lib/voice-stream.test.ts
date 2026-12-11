import { describe, expect, it } from "vitest";
import { downsampleToPcm16 } from "./voice-stream";

describe("downsampleToPcm16", () => {
  it("converts 16kHz Float32 samples to clamped Int16 PCM", () => {
    const input = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]);
    const out = downsampleToPcm16(input, 16000, 16000);
    expect(out.length).toBe(5);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(16383);
    expect(out[2]).toBe(-16384);
    expect(out[3]).toBe(32767);
    expect(out[4]).toBe(-32768);
  });

  it("downsamples 48kHz audio to 16kHz", () => {
    const input = new Float32Array(480).fill(0.25);
    const out = downsampleToPcm16(input, 48000, 16000);
    expect(out.length).toBe(160);
    expect(out[0]).toBeGreaterThan(8000);
  });
});
