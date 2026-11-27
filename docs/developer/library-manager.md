# Library Manager integration

The companion is the separate `../lanes-llibMgr` project (currently 0.1.2). Its local workspace and chart/lyric editors remain independently owned. The game implements the companion's `docs/developer/integration.md` contract; no companion source or installed application was modified.

## Desktop launch and installation

`electron/library-manager.ts` detects the per-user `lanes-library` protocol's quoted executable, then the conventional `%LOCALAPPDATA%/Programs/LANES Library Manager/LANES-Library-Manager.exe`. Both checks require an existing file with the expected executable name. Custom installer directories work through registration. No development-checkout path is a production fallback.

Buttons appear in Library, Playlists and the metadata editor. The themed titlebar's Library menu and right-click menus offer launch context, map/lyric editor shortcuts and the server web workspace. Before launching, LANES flushes its current fixed JSON records; the executable receives separate `--page=`, optional `--track=` and `--lanes-data=` arguments. Launch is detached without a shell, strips ELECTRON_RUN_AS_NODE and carries no OAuth tokens or database credentials. The manager reads this source without writing back. Return edits with its Export LANES JSON and the game's Settings → Import JSON; exports without catalog provenance are treated as independent personal imports.

If absent, the main process reads the small release manifest beside the configured API, shows an Install and open / Cancel prompt identifying the host, version and size, then downloads and verifies exact length/SHA-256 before execution. URLs cannot be supplied by the renderer: they derive from the saved HTTPS API base (loopback HTTP is allowed for development). Redirects, unexpected release filenames and oversized downloads are rejected. The temporary installer is removed on completion/failure. Cancellation performs no installer download or execution. Installation uses the documented [Inno command-line options](https://jrsoftware.org/ishelp/topic_setupcmdline.htm), including VERYSILENT, SUPPRESSMSGBOXES, SP- and NORESTART, and does not force-close applications. Detection runs again before launching. A missing release produces an actionable operator message. There is no automatic updater for an already installed manager.

## Build and deployment

```powershell
# Build the companion's package/installer first if its release has changed.
npm run manager:stage
npm run package
npm run package:installer
npm run deploy:check
```

`manager:stage` reads the adjacent project's versioned installer and built public manager UI, then stages only those public files under ignored `build/library-manager-release/`. An alternate companion checkout can be passed as its argument. The stage includes a generated schemaVersion=1 manifest with version, filename, size and SHA-256; no URL, secret or machine path is published. Normal builds copy it into `dist/server/public/downloads/library-manager/` and the web UI into `dist/server/public/manager/`. A fresh checkout needs staging before the combined deployment check passes. Restage after a companion release; the game installer contains the game only.

The game's server contains a verbatim snapshot of the companion's catalog extension (`library-manager.php`, manager-api/index.php and migration/rollback 004). Review compatibility when updating that snapshot. Migration 004 is the same migration as the companion's: **apply it once**, not once per app. Then apply the game's new **005_catalog_leaderboards.sql**. It adds nullable catalog/source hashes and indexes to charts, retaining chart/run history. Apply only unapplied versions and back up SQL/private storage first. No migration was applied to production during implementation.

Deploy the complete combined `dist/server/`, preserving private Google configuration, vendor dependencies and private uploaded assets/catalog-audio storage. For a subpath deployment with API `/lanes/public/api`, links derive `/lanes/public/manager/?page=server` and downloads derive `/lanes/public/downloads/library-manager/latest.json`. The manager's web counterpart uses `/manager-api`; Apache and local routers handle it. The game exposes authenticated GET `/api/catalog`, `/api/catalog/<id>` and `/api/catalog/<sha256>/audio` against the **same library_catalog table**. The single-entry read checks revisions after download without fetching the full catalog per song. Admin mutations retain the companion's role/revision checks. Google authentication and database-managed roles are unchanged.

## Sync and ownership

A validated full schemaVersion=1 snapshot is required before any reconciliation. Invalid, incomplete, duplicate-ID or failed responses cannot remove local music. Players get a quiet sidebar notice for active published IDs absent locally; admins use the Library menu. Open the modal to select missing songs (all checked initially). Different local maps are offered unchecked, with explicit replacement text. Sync copies the server's metadata, artwork, lyrics and all four maps without generating replacements. Every original audio file is SHA-256 checked against its ID before it becomes a local song. The entry revision is checked again after downloading. Successful songs remain installed if a later selection fails; retry handles the remaining items.

`catalog.json` is a version-1 local provenance file, included in game JSON exports. It records source API, song/revision, baseline content fingerprint and whether this app created the managed copy. Favorites/import timestamps do not count as content edits. Untouched owned copies follow published higher revisions. Explicit removeDownloads tombstones remove only an unchanged owned library/media copy; personal imports, independently edited songs, scores and playlist definitions remain. Keep-downloads tombstones retain copies. Omitted entries and network failures never imply removal. A restoration becomes discoverable again. Reimporting identical audio marks it personal. Copies from another server cannot acquire deletion authority over an existing personal song.

All game library writes are serialized against the latest in-memory state. Audio downloads use exclusive temporary files in the main process and atomic rename only after verification. Metadata/library records are committed only after successful download/revision validation. JSON and provenance are individually atomic, not one filesystem transaction: interruption may leave an unreferenced cached audio file. Missing provenance defaults to personal ownership, favoring preservation. Removal also checks that the media ID is no longer referenced by the native library before deleting cached bytes.

## Canonical leaderboards

The track selector uses active server songs even if not installed locally. The server validates every registration/result against the active song's duration and difficulty map. Private maps and removed/older published maps remain local. Boards select the current published map's normalized server fingerprint; supplied client chartHash parameters cannot choose another board. Equivalent JSON key order/numeric spelling shares one board and one best per player. Actual note/hold/version changes yield a new board while retaining history.

Client chart hashes remain unchanged for local personal bests and JSON exchange. Server registrations use an audio-scoped key and retain the source hash as an alias, so two songs with identical patterns can register/play independently. Existing clients can submit their original source hash; the API resolves it within track/difficulty. Legacy registrations become eligible only after their stored map is revalidated against the current catalog. Community submissions remain unverified scores; this is consistency enforcement, not anti-cheat.

## Verification and rollback

`npm test` covers launch parsing/detection, cancellation, verified installer execution with an injected fixture executor, redirects/corruption and provenance policies. `test:api` exercises real PHP/SQL authorization, canonical chart/run checks, identity isolation, equivalent maps, historical registrations, revision changes and rollback using an isolated SQLite fixture; MySQL-only 004/rollback index syntax is translated for that fixture. The companion's own `test:api` also passes against this checkout's identity boundary.

`test:library-integration` needs the Vite server; `test:library-integration:desktop` needs the current packaged app. Browser plugin not available, so regular Playwright is the fallback. The native test uses disposable JSON/media, reads the real Windows registration, intercepts process launch/web opening, simulates absence and cancels the native install prompt; it also downloads actual synthetic audio through native IPC. No real install/uninstall or protocol reassignment is performed. Screenshots are in OS temp (`lanes-server-{notice,sync,sync-mobile}.png`, `lanes-catalog-leaderboards.png`, `lanes-manager-native.png`). Production MySQL/Apache/Google and actual silent installation on a disposable Windows profile remain deployment acceptance.

Roll back the matching game/API artifacts together. Preserve local JSON/media and private server config/audio. Rollback 005 removes only its indexes/nullable columns and migration record; back up first. Leave 004 in place if the companion still uses it. Deliberate removal of 004 requires exporting catalog/audit/private audio first. Original runs are retained by 005 rollback. Restore the previous complete artifact to disable the integration; do not remove the user's independently installed manager or its workspace.
