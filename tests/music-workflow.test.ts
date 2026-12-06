import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { parseAudioTags } from "../src/core/metadata-parser";
import {
  extractEmbeddedLyrics,
  lyricsFromTags,
} from "../src/core/embedded-lyrics";
import { analyze, makeCharts } from "../src/core/analysis";
import { orderedTracks, moveItem } from "../src/core/library-order";
import { demoTracks } from "../src/core/demo";
import { ChartSchema, difficulties } from "../src/shared/model";
const { toneWav } = createRequire(import.meta.url)("./fixtures/audio.cjs");
describe("embedded lyric import", () => {
  it("reads real SYLT/USLT frames, prioritizes synced lines, and clips outside audio", async () => {
    const tags = await parseAudioTags(
      new Blob(
        [
          toneWav({
            syncedLyrics: [
              [500, "First line"],
              [2500, "Second line"],
              [9000, "Beyond end"],
            ],
            unsyncedLyrics: "Estimated one\nEstimated two",
          }),
        ],
        { type: "audio/wav" },
      ),
    );
    const lyrics = lyricsFromTags(tags.embeddedLyrics, 8, "Song.wav");
    expect(lyrics?.fileName).toContain("SYLT");
    expect(lyrics?.cues).toEqual([
      { start: 0.5, end: 2.5, text: "First line" },
      { start: 2.5, end: 8, text: "Second line" },
    ]);
  });
  it("spreads USLT lines evenly, keeps genuine LRC timings and rejects blank data", async () => {
    const tags = await parseAudioTags(
      new Blob([toneWav({ unsyncedLyrics: "One\r\n\r\nTwo\nThree\nFour" })], {
        type: "audio/wav",
      }),
    );
    const lyrics = lyricsFromTags(tags.embeddedLyrics, 8, "Song.wav");
    expect(lyrics?.cues.map((c) => [c.start, c.end])).toEqual([
      [0, 2],
      [2, 4],
      [4, 6],
      [6, 8],
    ]);
    expect(lyrics?.fileName).toContain("estimated");
    expect(
      lyricsFromTags(
        { timed: [], unsynced: "[00:01.00]First\n[00:04.00]Next" },
        8,
        "a.mp3",
      )?.cues.map((c) => c.start),
    ).toEqual([1, 4]);
    expect(
      lyricsFromTags({ timed: [], unsynced: "\n " }, 8, "a.mp3"),
    ).toBeNull();
  });
  it("joins syllables into lines and converts known MPEG-frame timestamps", () => {
    const embedded = extractEmbeddedLyrics([
      {
        timeStampFormat: 2,
        contentType: 1,
        syncText: [
          { timestamp: 1000, text: "\nHel" },
          { timestamp: 1200, text: "lo" },
          { timestamp: 3000, text: "\nWorld" },
        ],
      },
    ]);
    expect(embedded.timed).toEqual([
      { seconds: 1, text: "Hello" },
      { seconds: 3, text: "World" },
    ]);
    const frame = {
      timeStampFormat: 1,
      syncText: [{ timestamp: 100, text: "Frame" }],
    };
    expect(
      extractEmbeddedLyrics([frame], 44100, "MPEG 1 Layer 3").timed[0].seconds,
    ).toBeCloseTo((100 * 1152) / 44100);
    expect(extractEmbeddedLyrics([frame], 44100, "PCM").timed).toEqual([]);
  });
});
describe("musical map shaping", () => {
  it("favors the stronger nearby accent and places deliberate chords on higher levels", () => {
    const maps = makeCharts(
      Array.from({ length: 60 }, (_, i) => ({
        time: 1 + i * 0.25,
        strength: i % 4 === 0 ? 5 : 1,
        band: i % 5,
      })).concat({ time: 0.94, strength: 0.1, band: 0 }),
    );
    expect(maps.beginner.notes.some((n) => n.time === 1)).toBe(true);
    expect(maps.beginner.notes.some((n) => n.time === 0.94)).toBe(false);
    for (const d of ["normal", "expert", "pro"] as const)
      expect(
        maps[d].notes.some((n, i, all) => i > 0 && n.time === all[i - 1].time),
      ).toBe(true);
    expect(new Set(maps.beginner.notes.map((n) => n.time)).size).toBe(
      maps.beginner.notes.length,
    );
  });
  it("greatly reduces accompanying taps during holds without losing release safety", () => {
    const onsets = Array.from({ length: 120 }, (_, i) => ({
      time: 1 + i * 0.1,
      strength: 2,
      band: i % 5,
      ...(i % 20 === 0 ? { duration: 1.8 } : {}),
    }));
    const maps = makeCharts(onsets);
    for (const d of difficulties) {
      const chart = maps[d];
      expect(ChartSchema.safeParse(chart).success).toBe(true);
      for (const hold of chart.notes.filter((n) => n.duration)) {
        const inside = chart.notes.filter(
          (n) =>
            n.time > hold.time && n.time < hold.time + hold.duration! - 0.1,
        );
        expect(inside.length).toBeLessThanOrEqual(
          d === "beginner" ? 1 : d === "normal" ? 1 : d === "expert" ? 2 : 3,
        );
        expect(inside.every((n) => !n.duration && n.lane !== hold.lane)).toBe(
          true,
        );
      }
    }
  });
  it("keeps quiet percussive beats despite loud sustained sound and rejects a gradual swell", () => {
    const sr = 22050,
      signal = new Float32Array(sr * 8);
    for (let i = 0; i < signal.length; i++)
      signal[i] = 0.45 * Math.sin((2 * Math.PI * 110 * i) / sr);
    for (let t = 0.5; t < 7.5; t += 0.5)
      for (let j = 0; j < 700; j++)
        signal[Math.round(t * sr) + j] +=
          0.04 * Math.sin((2 * Math.PI * 4200 * j) / sr) * Math.exp(-j / 70);
    const beats = analyze(signal, sr).onsets.filter((n) => n.time > 0.3);
    expect(beats.length).toBeGreaterThanOrEqual(12);
    expect(
      beats.every(
        (n) => Math.abs(n.time / 0.5 - Math.round(n.time / 0.5)) < 0.1,
      ),
    ).toBe(true);
    const swell = Float32Array.from(
      { length: sr * 6 },
      (_, i) =>
        0.5 * (i / (sr * 6)) ** 2 * Math.sin((2 * Math.PI * 220 * i) / sr),
    );
    expect(
      analyze(swell, sr).onsets.filter((n) => n.time > 0.4).length,
    ).toBeLessThan(3);
  });
});
describe("library order", () => {
  it("sorts numbers naturally, keeps missing values last and does not mutate songs", () => {
    const tracks = demoTracks
      .slice(0, 3)
      .map((t, i) => ({
        ...t,
        title: `Song ${[10, 2, 1][i]}`,
        metadata: {
          ...t.metadata,
          year: [2000, null, 2020][i],
          trackNumber: ["10/12", "2/12", ""][i],
        },
      }));
    expect(
      orderedTracks(tracks, "title", "asc", {}).map((t) => t.title),
    ).toEqual(["Song 1", "Song 2", "Song 10"]);
    expect(
      orderedTracks(tracks, "year", "desc", {}).map((t) => t.metadata.year),
    ).toEqual([2020, 2000, null]);
    expect(
      orderedTracks(tracks, "trackNumber", "asc", {}).map(
        (t) => t.metadata.trackNumber,
      ),
    ).toEqual(["2/12", "10/12", ""]);
    expect(tracks[0].title).toBe("Song 10");
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], -1, 2)).toEqual([1, 2, 3]);
  });
});
