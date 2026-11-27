import { describe, expect, it } from "vitest";
import { parseLyrics, lyricPosition } from "../src/core/lyrics";
import {
  LyricsSchema,
  SettingsSchema,
  defaults,
  TrackSchema,
} from "../src/shared/model";
import { demoTracks } from "../src/core/demo";

describe("timed lyrics", () => {
  it("reads BOM/CRLF LRC, repeated timestamps, fractions, headers and offset", () => {
    const lyrics = parseLyrics(
      "\uFEFF[ar:Example]\r\n[offset:200]\r\n[00:02.20][00:06.200]Again\r\n[00:04.2]Middle",
      "Track.LRC",
    );
    expect(lyrics.cues).toEqual([
      { start: 2, end: 4, text: "Again" },
      { start: 4, end: 6, text: "Middle" },
      { start: 6, end: null, text: "Again" },
    ]);
    expect(
      parseLyrics("[offset:-1000]\n[00:01]Later", "a.lrc").cues[0].start,
    ).toBe(2);
  });
  it("honors empty LRC break markers, SRT end times and out-of-order cues", () => {
    const lrc = parseLyrics("[00:01]First\n[00:02]\n[00:04]Next", "a.lrc");
    expect(lyricPosition(lrc.cues, 1.5)).toEqual({ index: 0, active: true });
    expect(lyricPosition(lrc.cues, 3)).toEqual({ index: 0, active: false });
    const srt = parseLyrics(
      "2\n00:00:04,000 --> 00:00:05,100\nNext\n\n1\n00:00:01,200 --> 00:00:02,500\n<i>Two</i>\nlines",
      "a.srt",
    );
    expect(srt.cues[0]).toEqual({ start: 1.2, end: 2.5, text: "Two\nlines" });
    expect(lyricPosition(srt.cues, -1)).toEqual({ index: -1, active: false });
    expect(lyricPosition(srt.cues, 1.2)).toEqual({ index: 0, active: true });
    expect(lyricPosition(srt.cues, 2.5)).toEqual({ index: 0, active: false });
    expect(lyricPosition(srt.cues, 9)).toEqual({ index: 1, active: false });
  });
  it("rejects malformed, unbounded and reversed-time imports without discarding old data", () => {
    for (const [text, file] of [
      ["not timed", "a.lrc"],
      ["bad cue", "a.srt"],
      ["[00:99]Bad", "a.lrc"],
      ["[00:01]", "a.lrc"],
      ["1\n00:00:02,000 --> 00:00:01,000\nBad", "a.srt"],
      ["[00:01]Valid", "a.txt"],
      ["x".repeat(1_000_001), "a.lrc"],
      ["[00:01]" + "x".repeat(1001), "a.lrc"],
      [
        Array.from({ length: 5001 }, () => "[00:01]Repeated").join("\n"),
        "a.lrc",
      ],
    ])
      expect(() => parseLyrics(text, file)).toThrow();
  });
  it("keeps lyrics in library JSON without changing chart identity and defaults legacy pin state", () => {
    const lyrics = parseLyrics("[00:01]Local", "local.lrc");
    const track = TrackSchema.parse({ ...demoTracks[0], lyrics });
    expect(track.charts).toEqual(demoTracks[0].charts);
    expect(
      LyricsSchema.parse(JSON.parse(JSON.stringify(track.lyrics))),
    ).toEqual(lyrics);
    expect(TrackSchema.parse(demoTracks[0]).lyrics).toBeUndefined();
    expect(
      SettingsSchema.parse({ ...defaults, playNavPinned: undefined })
        .playNavPinned,
    ).toBe(true);
    expect(
      SettingsSchema.parse({ ...defaults, playNavPinned: false }).playNavPinned,
    ).toBe(false);
  });
});
