import { describe, expect, it } from "vitest";
import { parseTranscript } from "./transcript";

describe("authorized transcript parser", () => {
  it("reads SRT source time, orders, and speaker labels", () => {
    expect(parseTranscript("1\r\n00:00:12,910 --> 00:00:16,100\r\nTeacher: 안녕하세요.", "Fictional01"))
      .toEqual({ videoId: "Fictional01", cues: [{ order: 1, startMs: 12910, endMs: 16100, speaker: "Teacher", text: "안녕하세요." }] });
  });

  it("reads WebVTT voice tags, skips notes, and preserves caption text", () => {
    expect(parseTranscript("WEBVTT\n\nNOTE Header note\n\n01:02.100 --> 01:04.200 align:start\n<v Alex>Tea &amp; coffee.</v>", "Fictional01").cues)
      .toEqual([{ startMs: 62100, endMs: 64200, speaker: "Alex", text: "Tea & coffee." }]);
  });

  it("rejects malformed timestamps and empty JSON before preview", () => {
    expect(() => parseTranscript("1\n00:61,000 --> 00:62,012\nHello.", "Fictional01")).toThrow(/timestamp/i);
    expect(() => parseTranscript('{"videoId":"Fictional01","cues":[]}', "Fictional01")).toThrow(/nonempty/i);
  });
});
