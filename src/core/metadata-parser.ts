import { parseBlob, selectCover } from "music-metadata";
import { MetadataSchema } from "../shared/model";
import { extractEmbeddedLyrics } from "./embedded-lyrics";

/** Normalizes container/ID3 tags; playback duration remains owned by decoded audio. */
export async function parseAudioTags(file: Blob) {
  const { common, format } = await parseBlob(file, { duration: true });
  const text = (v: string | undefined) =>
    v?.replace(/\0/g, "").trim().slice(0, 200) || "";
  const number = (n: number | undefined, min: number, max: number) =>
    Number.isFinite(n) && n! >= min && n! <= max ? n! : null;
  const no = number(common.track.no ?? undefined, 1, 9999),
    total = number(common.track.of ?? undefined, 1, 9999);
  const year = common.year ?? Number(common.date?.slice(0, 4));
  const picture = selectCover(common.picture);
  return {
    title: text(common.title),
    artist: text(
      common.artist || common.artists?.join(", ") || common.albumartist,
    ),
    embeddedLyrics: extractEmbeddedLyrics(common.lyrics, format.sampleRate, format.codec),
    metadata: MetadataSchema.parse({
      album: text(common.album),
      year: number(year, 1000, 9999),
      trackNumber: no ? `${no}${total ? "/" + total : ""}` : "",
      duration: number(format.duration, 0.001, 86400),
      sampleRate: number(format.sampleRate, 1, 2_000_000),
      bitrate: number(format.bitrate, 1, 100_000_000),
    }),
    picture:
      picture &&
      picture.data.byteLength <= 5 * 1024 * 1024 &&
      ["image/png", "image/jpeg", "image/webp"].includes(picture.format)
        ? { data: picture.data, format: picture.format }
        : null,
  };
}
export type AudioTags = Awaited<ReturnType<typeof parseAudioTags>>;
