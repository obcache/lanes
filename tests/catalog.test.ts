import { it, expect } from "vitest";
import { demoTracks } from "../src/core/demo";
import {
  CatalogSnapshotSchema,
  catalogDownloadRecord,
  reconcileCatalog,
  rememberCatalogDownload,
} from "../src/core/catalog";
import {
  ManagerRequestSchema,
  managerWebUrl,
  serviceUrl,
} from "../src/shared/integration";
const server = "https://example.com/lanes/public/api";
const track = structuredClone(demoTracks[0]);
const entry = {
  track,
  revision: 1,
  deleted: false,
  removeDownloads: false,
  hasAudio: true,
  updatedAt: 1,
};
it("preserves ownership when a song is explicitly reused across different servers", async () => {
  const first = await catalogDownloadRecord(server, entry, track, true);
  const second = { ...first, server: "https://other.example/api" };
  const merged = rememberCatalogDownload(
    { schemaVersion: 1, entries: [first] },
    second,
    true,
  );
  expect(merged.entries.every((e) => !e.owned)).toBe(true);
  const fresh = rememberCatalogDownload(
    { schemaVersion: 1, entries: [first] },
    second,
    false,
  );
  expect(fresh.entries.find((e) => e.server === second.server)?.owned).toBe(
    true,
  );
  expect(fresh.entries.find((e) => e.server === first.server)?.owned).toBe(
    false,
  );
});
it("uses subpath-safe web links and validates launch context without exposing local paths", () => {
  expect(managerWebUrl(server, { page: "maps", track: track.id })).toBe(
    `https://example.com/lanes/public/manager/?page=maps&track=${track.id}`,
  );
  expect(serviceUrl(server, "downloads/library-manager/")).toBe(
    "https://example.com/lanes/public/downloads/library-manager/",
  );
  expect(() =>
    serviceUrl("https://example.com/api?redirect=evil", "manager"),
  ).toThrow();
  expect(() =>
    serviceUrl("https://me:secret@example.com/api", "manager"),
  ).toThrow();
  expect(() =>
    ManagerRequestSchema.parse({ page: "shell", track: "../file" }),
  ).toThrow();
});
it("requires complete unique valid snapshots before reconciliation", () => {
  expect(() =>
    CatalogSnapshotSchema.parse({ schemaVersion: 2, entries: [] }),
  ).toThrow();
  expect(() =>
    CatalogSnapshotSchema.parse({
      schemaVersion: 1,
      role: "player",
      entries: [entry, entry],
    }),
  ).toThrow();
  expect(() =>
    CatalogSnapshotSchema.parse({
      schemaVersion: 1,
      role: "admin",
      entries: [{ ...entry, track: { ...track, charts: {} } }],
    }),
  ).toThrow();
});
it("honors removal policy only for an unchanged copy owned by the matching server", async () => {
  const owned = await catalogDownloadRecord(server, entry, track, true);
  const removed = {
    ...entry,
    revision: 2,
    deleted: true,
    removeDownloads: true,
  };
  const snapshot = {
    schemaVersion: 1 as const,
    role: "player" as const,
    entries: [removed],
  };
  const provenance = { schemaVersion: 1 as const, entries: [owned] };
  expect(
    (await reconcileCatalog(server, snapshot, [track], provenance)).tracks,
  ).toEqual([]);
  expect(
    (
      await reconcileCatalog(
        server,
        { ...snapshot, entries: [{ ...removed, removeDownloads: false }] },
        [track],
        provenance,
      )
    ).tracks,
  ).toHaveLength(1);
  expect(
    (
      await reconcileCatalog(
        server,
        snapshot,
        [{ ...track, title: "My draft" }],
        provenance,
      )
    ).tracks[0].title,
  ).toBe("My draft");
  expect(
    (
      await reconcileCatalog(server, snapshot, [track], {
        ...provenance,
        entries: [{ ...owned, owned: false }],
      })
    ).tracks,
  ).toHaveLength(1);
  expect(
    (
      await reconcileCatalog(
        "https://other.example/api",
        snapshot,
        [track],
        provenance,
      )
    ).tracks,
  ).toHaveLength(1);
  expect(
    (
      await reconcileCatalog(
        server,
        { ...snapshot, entries: [] },
        [track],
        provenance,
      )
    ).tracks,
  ).toHaveLength(1);
});
it("updates only untouched managed copies, preserves favorites and rejects stale revisions", async () => {
  const owned = await catalogDownloadRecord(server, entry, track, true);
  const snapshot = {
    schemaVersion: 1 as const,
    role: "player" as const,
    entries: [
      {
        ...entry,
        revision: 2,
        track: { ...track, title: "New published title" },
      },
    ],
  };
  const provenance = { schemaVersion: 1 as const, entries: [owned] };
  const result = await reconcileCatalog(
    server,
    snapshot,
    [{ ...track, favorite: true }],
    provenance,
  );
  expect(result.tracks[0].title).toBe("New published title");
  expect(result.tracks[0].favorite).toBe(true);
  expect(result.provenance.entries[0].revision).toBe(2);
  const edited = {
    ...track,
    lyrics: {
      version: 1 as const,
      format: "lrc" as const,
      fileName: "mine.lrc",
      cues: [{ start: 1, end: null, text: "My lyrics" }],
    },
  };
  const preserved = await reconcileCatalog(
    server,
    snapshot,
    [edited],
    provenance,
  );
  expect(preserved.tracks[0]).toEqual(edited);
  expect(preserved.provenance.entries[0].owned).toBe(false);
  expect(
    (
      await reconcileCatalog(
        server,
        {
          ...snapshot,
          entries: [{ ...entry, deleted: true, removeDownloads: true }],
        },
        result.tracks,
        result.provenance,
      )
    ).tracks,
  ).toHaveLength(1);
});
