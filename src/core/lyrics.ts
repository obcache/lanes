import { LyricsSchema, type Lyrics } from "../shared/model";

const stamp = /\[(\d{1,3}):([0-5]\d)(?:\.(\d{1,3}))?\]/g;
const subtitleTime = /^(\d{2}):([0-5]\d):([0-5]\d)[,.](\d{3})$/;
const seconds = (parts: RegExpMatchArray) =>
  Number(parts[1]) * 3600 +
  Number(parts[2]) * 60 +
  Number(parts[3]) +
  Number(parts[4]) / 1000;

// Text is rendered by React as text, never injected as subtitle HTML.
export function parseLyrics(source: string, fileName: string): Lyrics {
  if (source.length > 1_000_000)
    throw Error("Choose lyrics smaller than 1 MB.");
  const format = fileName.toLowerCase().endsWith(".lrc")
    ? "lrc"
    : fileName.toLowerCase().endsWith(".srt")
      ? "srt"
      : null;
  if (!format) throw Error("Choose a timestamped .lrc or .srt file.");
  const text = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const cues: Lyrics["cues"] = [];
  if (format === "lrc") {
    const offsets = [...text.matchAll(/^\[offset:([+-]?\d+)\]\s*$/gim)];
    const offset = Number(offsets.at(-1)?.[1] || 0) / 1000;
    if (!Number.isFinite(offset) || Math.abs(offset) > 3600)
      throw Error("LRC offset is outside the supported range.");
    for (const line of text.split("\n")) {
      if (
        !line.trim() ||
        /^\[(?:ar|al|ti|au|by|re|ve|length|offset):[^\]]*\]\s*$/i.test(line)
      )
        continue;
      const times = [...line.matchAll(stamp)];
      if (!times.length || !line.trimStart().startsWith(times[0][0]))
        throw Error("LRC lines need [mm:ss.xx] timestamps.");
      const content = line.replace(stamp, "").trim();
      // Empty timestamps delimit an instrumental break rather than visible text.
      for (const time of times)
        cues.push({
          start: Math.max(
            0,
            Number(time[1]) * 60 +
              Number(time[2]) +
              Number(`0.${time[3] || "0"}`) -
              offset,
          ),
          end: null,
          text: content,
        });
      if (cues.length > 5000)
        throw Error("Use at most 5,000 timed lyric lines.");
    }
    cues.sort((a, b) => a.start - b.start);
    let nextStart: number | null = null;
    for (let i = cues.length - 1; i >= 0; i--) {
      if (i < cues.length - 1 && cues[i + 1].start > cues[i].start)
        nextStart = cues[i + 1].start;
      cues[i].end = nextStart;
    }
  } else {
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split("\n");
      if (/^\d+$/.test(lines[0].trim())) lines.shift();
      const range = lines
        .shift()
        ?.trim()
        .split(/\s+-->\s+/);
      const start = range?.[0]?.match(subtitleTime),
        end = range?.[1]?.match(subtitleTime);
      if (!start || !end || !lines.some((line) => line.trim()))
        throw Error("SRT cues need a start/end time and lyric text.");
      cues.push({
        start: seconds(start),
        end: seconds(end),
        text: lines
          .join("\n")
          .replace(/<\/?(?:b|i|u|font)(?:\s[^>]*)?>/gi, "")
          .trim(),
      });
      if (cues.length > 5000)
        throw Error("Use at most 5,000 timed lyric lines.");
    }
    cues.sort((a, b) => a.start - b.start);
  }
  const parsed = LyricsSchema.safeParse({
    version: 1,
    format,
    fileName: fileName.slice(0, 200),
    cues: cues.filter((cue) => cue.text),
  });
  if (!parsed.success)
    throw Error(
      "No valid timed lyrics, invalid time ranges, or too many/too long lines (maximum 5,000 lines, 1,000 characters each).",
    );
  return parsed.data;
}

export async function readLyrics(file: File): Promise<Lyrics> {
  if (file.size > 1_000_000) throw Error("Choose lyrics smaller than 1 MB.");
  return parseLyrics(await file.text(), file.name);
}

// Last-starting cue wins an overlap. End times keep SRT gaps/instrumental breaks quiet.
export function lyricPosition(cues: Lyrics["cues"], time: number) {
  let low = 0,
    high = cues.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (cues[middle].start <= time) low = middle + 1;
    else high = middle;
  }
  const index = low - 1;
  return {
    index,
    active: index >= 0 && (cues[index].end === null || time < cues[index].end!),
  };
}
