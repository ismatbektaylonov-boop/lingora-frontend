import { describe, expect, it } from "vitest";
import { formatVideoTime, previewPosition, validSegment, youtubeVideoId } from "./youtube";

const id = "M7lc1UVf-VE";

describe("YouTube video source", () => {
  it.each([
    `  ${id}  `,
    `https://www.youtube.com/watch?v=${id}&t=12s`,
    `youtu.be/${id}?si=example`,
    `https://m.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
  ])("extracts the ID from %s", (source) => {
    expect(youtubeVideoId(source)).toBe(id);
  });

  it.each([
    `https://youtube.com.example.org/watch?v=${id}`,
    `https://youtube.com@other.example/watch?v=${id}`,
    `https://user@youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&v=${id}`,
    `https://youtu.be/${id}/extra`,
    `ftp://youtube.com/watch?v=${id}`,
    "https://youtube.com/playlist?list=example",
    "invalid",
  ])("rejects %s", (source) => {
    expect(youtubeVideoId(source)).toBeNull();
  });
});

it("formats exact timestamps without rounding across clip boundaries", () => {
  expect(formatVideoTime(62_345, true)).toBe("1:02.345");
  expect(formatVideoTime(3_662_345, true)).toBe("1:01:02.345");
  expect(formatVideoTime(999)).toBe("0:00");
  expect(validSegment({ startMs: 0, endMs: 1 })).toBe(true);
  expect(validSegment({ startMs: 19, endMs: 19 })).toBe(false);
  expect(validSegment({ startMs: 0, endMs: 1.5 })).toBe(false);
});

it("ignores the previous clip time until playback reaches the requested range", () => {
  const clip = { startMs: 2345, endMs: 4567 };
  expect(previewPosition(clip, false, 12000)).toBe("outside");
  expect(previewPosition(clip, false, 2300)).toBe("outside");
  expect(previewPosition(clip, false, 2345)).toBe("inside");
  expect(previewPosition(clip, true, 4566)).toBe("inside");
  expect(previewPosition(clip, true, 4567)).toBe("ended");
});
