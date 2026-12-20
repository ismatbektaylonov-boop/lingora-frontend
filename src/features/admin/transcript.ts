export type TranscriptCue = {
  order?: number;
  startMs: number;
  endMs: number;
  speaker?: string;
  text: string;
  translations?: { languageCode: string; text: string }[];
};

export type Transcript = { videoId: string; description?: string; videoDurationMs?: number; cues: TranscriptCue[] };

function timestamp(value: string): number {
  const parts = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value);
  if (!parts) throw new Error(`Invalid timestamp ${value}.`);
  const result = ((Number(parts[1] ?? 0) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000 + Number(parts[4]);
  if (!Number.isSafeInteger(result)) throw new Error("Timestamp exceeds the supported range.");
  return result;
}

function decodeCaption(value: string) {
  const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " " };
  return value.replace(/<[^>]+>/gu, "").replace(/&(?:amp|lt|gt|quot|apos|nbsp);/gu, (entity) => entities[entity]);
}

export function parseTranscript(raw: string, videoId: string): Transcript {
  const text = raw.replace(/^\uFEFF/u, "").trim().replace(/\r\n?/gu, "\n");
  if (!text) throw new Error("Provide a transcript first.");
  if (text.startsWith("{")) {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || !("videoId" in value) || typeof value.videoId !== "string" ||
        !("cues" in value) || !Array.isArray(value.cues) || !value.cues.length ||
        value.cues.some((cue: unknown) => !cue || typeof cue !== "object" || Array.isArray(cue))) {
      throw new Error("JSON must contain a video ID and a nonempty array of cue objects.");
    }
    // The server validates every field and cue before this data can be confirmed.
    return value as Transcript;
  }

  const blocks = text.split(/\n[ \t]*\n/u);
  if (/^WEBVTT(?:[ \t\n]|$)/u.test(blocks[0])) blocks.shift();
  const cues = blocks.flatMap((block): TranscriptCue[] => {
    if (/^(?:NOTE|STYLE|REGION)(?:[ \t\n]|$)/u.test(block)) return [];
    const lines = block.split("\n");
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    const timing = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/u.exec(lines[timingIndex] ?? "");
    if (!timing || timingIndex > 1 || timingIndex === lines.length - 1) {
      throw new Error("A caption block is missing timestamps or dialogue text.");
    }
    const cueOrder = timingIndex === 1 && /^\d+$/u.test(lines[0]) ? Number(lines[0]) : undefined;
    const caption = lines.slice(timingIndex + 1).join(" ");
    const voice = /^\s*<v(?:\.[^\s>]+)*\s+([^>]+)>/u.exec(caption)?.[1];
    const spoken = decodeCaption(caption).trim();
    const label = !voice ? /^([\p{L}][\p{L}\p{N} .'-]{0,39}):\s+/u.exec(spoken) : null;
    return [{
      ...(cueOrder !== undefined && { order: cueOrder }),
      startMs: timestamp(timing[1]),
      endMs: timestamp(timing[2]),
      ...((voice || label) && { speaker: decodeCaption(voice ?? label?.[1] ?? "").trim() }),
      text: label ? spoken.slice(label[0].length) : spoken,
    }];
  });
  if (!cues.length) throw new Error("The transcript has no dialogue cues.");
  return { videoId, cues };
}
