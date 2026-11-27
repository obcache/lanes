import { z } from "zod";
import { TrackSchema, type Track, type CatalogState } from "../shared/model";
import { api, hash } from "./storage";

export const CatalogEntrySchema = z.object({
  track: TrackSchema,
  revision: z.number().int().positive(),
  deleted: z.boolean(),
  removeDownloads: z.boolean(),
  hasAudio: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
export const CatalogSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    role: z.enum(["player", "admin"]),
    entries: z.array(CatalogEntrySchema).max(2000),
  })
  .refine(
    (s) => new Set(s.entries.map((e) => e.track.id)).size === s.entries.length,
    "Duplicate catalog songs.",
  );
export type CatalogSnapshot = z.infer<typeof CatalogSnapshotSchema>;
export type CatalogEntry = CatalogSnapshot["entries"][number];
export const catalogServer = (url: string) => url.replace(/\/$/, "");
export function fetchCatalog(url: string) {
  return api(url, "/catalog").then((data) => CatalogSnapshotSchema.parse(data));
}
export function activeCatalog(snapshot: CatalogSnapshot | null) {
  return snapshot?.entries.filter((e) => !e.deleted && e.hasAudio) ?? [];
}
export async function trackFingerprint(track: Track) {
  const {
    favorite: _favorite,
    importedAt: _imported,
    ...content
  } = TrackSchema.parse(track);
  return hash(JSON.stringify(content));
}
// A complete validated snapshot is required. Never infer deletion from an error or an absent row.
export async function reconcileCatalog(
  serverUrl: string,
  snapshot: CatalogSnapshot,
  tracks: Track[],
  provenance: CatalogState,
) {
  const server = catalogServer(serverUrl),
    next = new Map(tracks.map((t) => [t.id, t]));
  const records = provenance.entries.map((e) => ({ ...e }));
  let changed = false;
  for (const entry of snapshot.entries) {
    const record = records.find(
      (r) => r.server === server && r.id === entry.track.id,
    );
    const local = next.get(entry.track.id);
    if (!record || !local || entry.revision < record.revision) continue;
    const unchanged = (await trackFingerprint(local)) === record.fingerprint;
    if (!unchanged) record.owned = false;
    if (entry.deleted) {
      if (entry.removeDownloads && record.owned && unchanged) {
        next.delete(local.id);
        changed = true;
      }
      record.revision = entry.revision;
    } else if (
      entry.hasAudio &&
      entry.revision > record.revision &&
      record.owned &&
      unchanged
    ) {
      const updated = {
        ...entry.track,
        favorite: local.favorite,
        importedAt: local.importedAt,
      };
      next.set(local.id, updated);
      record.revision = entry.revision;
      record.fingerprint = await trackFingerprint(updated);
      changed = true;
    }
  }
  return {
    tracks: changed ? [...next.values()] : tracks,
    provenance: { schemaVersion: 1 as const, entries: records },
    changed,
  };
}
export async function catalogDownloadRecord(
  server: string,
  entry: CatalogEntry,
  track: Track,
  owned: boolean,
) {
  return {
    server: catalogServer(server),
    id: track.id,
    revision: entry.revision,
    fingerprint: await trackFingerprint(track),
    owned,
  };
}
export function rememberCatalogDownload(
  stored: CatalogState,
  record: CatalogState["entries"][number],
  replacesLocal: boolean,
): CatalogState {
  const otherSource = stored.entries.some(
    (e) => e.id === record.id && e.server !== record.server,
  );
  return {
    schemaVersion: 1,
    entries: [
      ...stored.entries
        .filter((e) => !(e.server === record.server && e.id === record.id))
        .map((e) => (e.id === record.id ? { ...e, owned: false } : e)),
      { ...record, owned: record.owned && !(replacesLocal && otherSource) },
    ],
  };
}
