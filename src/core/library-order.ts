import type { Track } from "../shared/model";
export const libraryColumns = [
  "title",
  "artist",
  "album",
  "year",
  "trackNumber",
  "duration",
  "bpm",
  "sampleRate",
  "bitrate",
  "score",
  "favorite",
] as const;
export type LibrarySort = (typeof libraryColumns)[number];
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
export function orderedTracks(
  tracks: Track[],
  key: LibrarySort,
  direction: "asc" | "desc",
  bests: Record<string, number | null>,
) {
  const value = (track: Track): string | number | null => {
    switch (key) {
      case "album":
        return track.metadata.album || null;
      case "year":
        return track.metadata.year;
      case "trackNumber":
        return track.metadata.trackNumber
          ? Number.parseInt(track.metadata.trackNumber)
          : null;
      case "duration":
        return track.metadata.duration ?? track.duration;
      case "sampleRate":
        return track.metadata.sampleRate;
      case "bitrate":
        return track.metadata.bitrate;
      case "score":
        return bests[track.id] ?? null;
      case "favorite":
        return Number(track.favorite);
      default:
        return track[key] || null;
    }
  };
  return [...tracks].sort((a, b) => {
    const left = value(a),
      right = value(b);
    // Missing values stay at the end in either direction; stable tie-breaks keep rows predictable.
    if (left === null && right !== null) return 1;
    if (left !== null && right === null) return -1;
    const comparison =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : collator.compare(String(left ?? ""), String(right ?? ""));
    return (
      comparison * (direction === "asc" ? 1 : -1) ||
      collator.compare(a.title, b.title) ||
      a.id.localeCompare(b.id)
    );
  });
}
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  )
    return items;
  const next = [...items],
    [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
