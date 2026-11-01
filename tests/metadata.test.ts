import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { parseAudioTags } from "../src/core/metadata-parser";
import {
  MetadataSchema,
  TrackSchema,
  ProfileSchema,
  fallbackProfile,
  type Run,
} from "../src/shared/model";
import { demoTracks } from "../src/core/demo";
import { bestForChart } from "../src/core/personal-bests";
const { toneWav, id3 } = createRequire(import.meta.url)("./fixtures/audio.cjs");
describe("audio tags", () => {
  it("reads ID3 artist/title/album/track/year/picture and original audio format", async () => {
    const cover = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const tags = await parseAudioTags(
      new Blob([toneWav({ cover })], { type: "audio/wav" }),
    );
    expect(tags.title).toBe("Tagged Current");
    expect(tags.artist).toBe("ID3 Artist");
    expect(tags.metadata).toMatchObject({
      album: "Signal Album",
      trackNumber: "3/12",
      year: 2020,
      duration: 8,
      sampleRate: 44100,
      bitrate: 705600,
    });
    expect(tags.picture?.format).toBe("image/png");
    expect([...tags.picture!.data]).toEqual([...cover]);
  });
  it("also reads ID3v2 on MPEG audio headers", async () => {
    const frame = Buffer.alloc(417);
    frame.set([0xff, 0xfb, 0x90, 0x64]);
    const bytes = Buffer.concat([
      id3(),
      ...Array.from({ length: 10 }, () => frame),
    ]);
    const tags = await parseAudioTags(
      new Blob([bytes], { type: "audio/mpeg" }),
    );
    expect(tags.title).toBe("Tagged Current");
    expect(tags.metadata.bitrate).toBe(128000);
    expect(tags.metadata.sampleRate).toBe(44100);
  });
  it("keeps missing tags empty, while reporting real format and duration", async () => {
    const tags = await parseAudioTags(
      new Blob([toneWav({ tagged: false })], { type: "audio/wav" }),
    );
    expect(tags.title).toBe("");
    expect(tags.artist).toBe("");
    expect(tags.metadata.album).toBe("");
    expect(tags.metadata.year).toBeNull();
    expect(tags.metadata.duration).toBe(8);
    expect(tags.picture).toBeNull();
  });
  it("defaults legacy JSON without touching charts and keeps display length separate", () => {
    const old = { ...demoTracks[0], metadata: undefined };
    const parsed = TrackSchema.parse(old);
    expect(parsed.metadata).toEqual(MetadataSchema.parse({}));
    expect(parsed.charts).toEqual(old.charts);
    const edited = TrackSchema.parse({
      ...parsed,
      metadata: { ...parsed.metadata, duration: 240 },
    });
    expect(edited.duration).toBe(old.duration);
    expect(edited.metadata.duration).toBe(240);
    expect(
      ProfileSchema.parse({ ...fallbackProfile, avatar: undefined }).avatar,
    ).toBe("");
    expect(
      MetadataSchema.safeParse({ trackNumber: "3 of twelve" }).success,
    ).toBe(false);
  });
  it("selects personal bests by audio identity, difficulty and exact chart", () => {
    const run = {
      trackId: "demo-glass",
      difficulty: "expert",
      chartHash: "a",
      score: 2000,
    } as Run;
    expect(
      bestForChart(
        [
          run,
          { ...run, score: 3000 },
          { ...run, chartHash: "b", score: 9000 },
          { ...run, difficulty: "pro", score: 8000 },
        ],
        "demo-glass",
        "expert",
        "a",
      ),
    ).toBe(3000);
    expect(bestForChart([run], "demo-glass", "beginner", "a")).toBeNull();
    expect(
      bestForChart([{ ...run, score: 0 }], "demo-glass", "expert", "a"),
    ).toBe(0);
  });
});
