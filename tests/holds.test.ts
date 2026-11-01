import { describe, expect, it } from "vitest";
import { RhythmEngine, midiAction } from "../src/core/rhythm-engine";
import { highway } from "../src/core/highway";
import { analyze, makeCharts } from "../src/core/analysis";
import {
  ChartSchema,
  ProfileSchema,
  SettingsSchema,
  defaults,
  fallbackProfile,
  difficulties,
  TrackSchema,
} from "../src/shared/model";
import { demoTracks } from "../src/core/demo";

describe("hold scoring", () => {
  it("preserves combo order when a frame skips a missed head and a later tail", () => {
    const e = new RhythmEngine([
      { time: 0.5, lane: 1 },
      { time: 1, lane: 0, duration: 2 },
      { time: 1.5, lane: 1 },
    ]);
    e.press("tap", 1, 0.5);
    e.release("tap", 0.6);
    e.press("hold", 0, 1);
    e.advance(3.5);
    expect(e.combo).toBe(1);
    expect(e.maxCombo).toBe(1);
  });
  const notes = [
    { time: 1, lane: 0, duration: 1 },
    { time: 1.5, lane: 1 },
  ];
  it("awards once at the tail, preserving head timing and chords", () => {
    const e = new RhythmEngine(notes);
    e.press("keyboard", 0, 1.08);
    expect(e.judged.size).toBe(0);
    e.press("keyboard", 0, 1.08);
    e.press("chord", 1, 1.5);
    e.advance(2);
    e.release("keyboard", 2.01);
    expect([...e.judged.values()]).toEqual(["perfect", "good"]);
    expect(e.maxCombo).toBe(2);
  });
  it("breaks early releases, misses unpressed heads and never repairs a broken hold", () => {
    const e = new RhythmEngine(notes);
    e.press("key", 0, 1);
    e.release("key", 1.4);
    e.press("key", 0, 1.5);
    e.advance(3);
    expect(e.judged.get(0)).toBe("miss");
    expect(e.judged.get(1)).toBe("miss");
    expect(e.combo).toBe(0);
  });
  it("allows the release window and requires every physical source to release", () => {
    const e = new RhythmEngine(notes);
    e.press("key", 0, 1);
    e.press("midi:device:0:60", 0, 1.2);
    e.release("key", 1.3);
    expect(e.holds.size).toBe(1);
    e.releasePrefix("midi:device:", 1.95);
    expect(e.judged.get(0)).toBe("perfect");
  });
  it("pauses releases and allows a brief re-grab, but fails an abandoned hold", () => {
    const e = new RhythmEngine(notes);
    e.press("key", 0, 1);
    e.release("key", 1.4, true);
    e.resume(1.4);
    e.advance(1.5);
    e.press("key", 0, 1.55);
    e.advance(2);
    expect(e.judged.get(0)).toBe("perfect");
    const abandoned = new RhythmEngine(notes);
    abandoned.press("key", 0, 1);
    abandoned.release("key", 1.4, true);
    abandoned.resume(1.4);
    abandoned.advance(1.7);
    expect(abandoned.judged.get(0)).toBe("miss");
    const late = new RhythmEngine(notes);
    late.press("key", 0, 1);
    late.release("key", 1.4, true);
    late.resume(1.4);
    late.press("key", 0, 1.8);
    expect(late.judged.get(0)).toBe("miss");
  });
  it("interprets both MIDI note-off encodings and keeps channel identities", () => {
    expect(
      midiAction(new Uint8Array([0x95, 60, 127]), defaults.midiNotes, "all"),
    ).toEqual({ lane: 0, down: true, id: "5:60" });
    expect(
      midiAction(new Uint8Array([0x85, 60, 64]), defaults.midiNotes, 6)?.down,
    ).toBe(false);
    expect(
      midiAction(new Uint8Array([0x95, 60, 0]), defaults.midiNotes, 6)?.down,
    ).toBe(false);
    expect(
      midiAction(new Uint8Array([0x95, 60, 127]), defaults.midiNotes, 1),
    ).toBeNull();
  });
});
describe("sustain analysis and compatible JSON", () => {
  it("detects sustained tones, without turning short percussion into holds", () => {
    const sr = 22050,
      samples = new Float32Array(sr * 6);
    for (let i = sr; i < sr * 2.3; i++)
      samples[i] =
        Math.sin((2 * Math.PI * 440 * i) / sr) *
        0.3 *
        Math.min(1, (i - sr) / 200, (sr * 2.3 - i) / 200);
    const result = analyze(samples, sr);
    for (const d of difficulties) {
      expect(result.charts[d].notes.some((n) => (n.duration || 0) > 1)).toBe(
        true,
      );
      expect(ChartSchema.safeParse(result.charts[d]).success).toBe(true);
    }
    const taps = makeCharts([{ time: 1, band: 0, strength: 1 }]);
    expect(taps.pro.notes.every((n) => n.duration === undefined)).toBe(true);
    for (const t of demoTracks)
      expect(TrackSchema.safeParse(t).success).toBe(true);
  });
  it("preserves v1 and defaults missing local appearance/length fields", () => {
    expect(
      ChartSchema.parse({
        version: 1,
        difficulty: "beginner",
        notes: [{ time: 1, lane: 0 }],
      }).version,
    ).toBe(1);
    expect(
      ChartSchema.safeParse({
        version: 1,
        difficulty: "beginner",
        notes: [{ time: 1, lane: 0, duration: 1 }],
      }).success,
    ).toBe(false);
    expect(
      ChartSchema.safeParse({
        version: 2,
        difficulty: "expert",
        notes: [
          { time: 1, lane: 0, duration: 1 },
          { time: 1.5, lane: 0 },
        ],
      }).success,
    ).toBe(false);
    expect(
      SettingsSchema.parse({ ...defaults, laneLength: undefined }).laneLength,
    ).toBe(1);
    expect(
      ProfileSchema.parse({ ...fallbackProfile, theme: undefined }).theme,
    ).toBe("");
  });
});
describe("lane projection", () => {
  it("keeps the near edge full width while fitting longer, narrower far edges", () => {
    const flat = highway(500, 600, 1),
      long = highway(500, 600, 3);
    expect(flat.point(0, flat.depth).x).toBe(0);
    expect(long.point(0, 0)).toEqual({ x: 0, y: 525, scale: 1 });
    expect(long.point(5, long.depth).y).toBeCloseTo(18);
    expect(
      long.point(5, long.depth).x - long.point(0, long.depth).x,
    ).toBeCloseTo(500 / 3);
    for (let lane = 0; lane < 5; lane++) {
      const p = long.point(lane + 0.5, long.depth * 0.7);
      expect(long.laneAt(p.x, p.y)).toBe(lane);
    }
    expect(long.laneAt(0, 20)).toBe(-1);
  });
});
