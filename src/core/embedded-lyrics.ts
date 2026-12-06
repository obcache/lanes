import { LyricsSchema, type Lyrics } from "../shared/model";
import { parseLyrics } from "./lyrics";
export type EmbeddedLyrics = {
  timed: { seconds: number; text: string }[];
  unsynced: string;
};
type LyricTag = {
  text?: string;
  syncText?: { timestamp?: number; text: string }[];
  timeStampFormat?: number;
  contentType?: number;
};
export function extractEmbeddedLyrics(
  tags: readonly LyricTag[] = [],
  sampleRate?: number,
  codec = "",
): EmbeddedLyrics {
  let timed: EmbeddedLyrics["timed"] = [];
  const ordered = tags
    .filter(
      (tag) =>
        tag.contentType === undefined ||
        tag.contentType === 0 ||
        tag.contentType === 1,
    )
    .sort((a, b) => Number(b.contentType === 1) - Number(a.contentType === 1));
  for (const tag of ordered) {
    if (!tag.syncText?.length || tag.syncText.length > 5000) continue;
    let scale = tag.timeStampFormat === 2 ? 0.001 : 0;
    if (tag.timeStampFormat === 1 && sampleRate) {
      const mpeg = /MPEG\s*(1|2(?:\.5)?)\s+Layer\s*(1|2|3|III|II|I)\b/i.exec(
        codec,
      );
      if (mpeg) {
        const layer = mpeg[2].toUpperCase();
        scale =
          (layer === "1" || layer === "I"
            ? 384
            : (layer === "3" || layer === "III") && mpeg[1] !== "1"
              ? 576
              : 1152) / sampleRate;
      }
    }
    if (!scale) continue; // MPEG frame timestamps need a known audio frame duration.
    const parts = tag.syncText
      .filter((part) => Number.isFinite(part.timestamp) && part.timestamp! >= 0)
      .map((part) => ({
        seconds: part.timestamp! * scale,
        text: part.text.replace(/\0/g, "").replace(/\r\n?/g, "\n"),
      }));
    if (parts.some((part) => part.text.includes("\n"))) {
      let text = "",
        start = 0;
      const flush = () => {
        if (text.trim()) timed.push({ seconds: start, text: text.trim() });
        text = "";
      };
      for (const part of parts)
        for (const [index, fragment] of part.text.split("\n").entries()) {
          if (index) flush();
          if (!text) start = part.seconds;
          text += fragment;
        }
      flush();
    } else timed = parts;
    if (timed.some((part) => part.text.trim())) break;
  }
  return {
    timed,
    unsynced:
      tags
        .find((tag) => typeof tag.text === "string" && tag.text.trim())
        ?.text?.replace(/\0/g, "")
        .slice(0, 1_000_000) || "",
  };
}
export function lyricsFromTags(
  embedded: EmbeddedLyrics | undefined,
  duration: number,
  fileName: string,
): Lyrics | null {
  if (!embedded || !Number.isFinite(duration) || duration <= 0) return null;
  const name = fileName.replace(/\.[^.]+$/, "").slice(0, 165);
  const timed = embedded.timed
    .filter(
      (part) =>
        Number.isFinite(part.seconds) &&
        part.seconds >= 0 &&
        part.seconds < duration &&
        part.text.trim(),
    )
    .sort((a, b) => a.seconds - b.seconds);
  if (timed.length) {
    const lines: { seconds: number; text: string }[] = [];
    for (const line of timed) {
      const previous = lines.at(-1);
      if (previous?.seconds === line.seconds)
        previous.text += `\n${line.text.trim()}`;
      else lines.push({ seconds: line.seconds, text: line.text.trim() });
    }
    const candidate = LyricsSchema.safeParse({
      version: 1,
      format: "lrc",
      fileName: `${name} (ID3 SYLT).lrc`,
      cues: lines.slice(0, 5000).map((line, i) => ({
        start: line.seconds,
        end: lines[i + 1]?.seconds ?? duration,
        text: line.text.slice(0, 1000),
      })),
    });
    if (candidate.success) return candidate.data;
  }
  if (!embedded.unsynced.trim()) return null;
  try {
    const lrc = parseLyrics(embedded.unsynced, `${name} (ID3 USLT).lrc`);
    if (
      lrc.cues.every(
        (cue) =>
          cue.start < duration && (cue.end === null || cue.end <= duration),
      )
    )
      return lrc;
  } catch {
    /* Plain USLT text receives the requested evenly spaced line timing. */
  }
  const lines = embedded.unsynced
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) =>
      Array.from({ length: Math.ceil(line.length / 1000) }, (_, i) =>
        line.slice(i * 1000, (i + 1) * 1000),
      ),
    )
    .slice(0, 5000);
  const candidate = LyricsSchema.safeParse({
    version: 1,
    format: "lrc",
    fileName: `${name} (ID3 USLT, estimated).lrc`,
    cues: lines.map((text, i) => ({
      start: (i * duration) / lines.length,
      end: ((i + 1) * duration) / lines.length,
      text,
    })),
  });
  return candidate.success ? candidate.data : null;
}
