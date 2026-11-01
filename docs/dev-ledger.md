# Dev Ledger

This ledger is the development journal and changelog source for the project. Use it to preserve decisions, rationale, validation, rollback plans, and handoff context.

## Purpose

- Track meaningful development progress before and after commits.
- Preserve why a change was made, not only what changed.
- Keep rollback and follow-up tasks close to the work that created them.
- Provide source material for commit messages, release notes, and session handoffs.

## How To Use

- Add an entry for behavior changes, build changes, dependency updates, infrastructure work, or important investigations.
- Use `Status: Planned`, `Status: Draft`, or `Status: Complete`.
- Set entries to `Complete` when they should be considered ready for commit/release tooling.
- Include validation commands and rollback notes whenever practical.

## Entry Template

### [YYYY-MM-DD] Entry Title (Status: Planned)
Author: <name/initials>

Summary
- What changed and why.

Impact
- Areas/modules: <paths or systems>
- Risk: Low | Medium | High

Validation
- [ ] Command or manual check.

Follow-ups
- [ ] Remaining work.

Rollback Strategy
- How to revert or disable the change.

## Entries

### [2026-11-01] Commit implementation checkpoint at 0.1.1 (Status: Complete)
Author: Codex

Summary
- User requested a commit of the current implementation before proceeding through the gameplay plan. Synchronized first-party version targets from 0.1.0 to 0.1.1 using the package patch command; committing locally because the release wrapper also pushes when a remote exists.
- Checkpoint includes the prior holds/customization/metadata/avatar work, documentation and the three unchecked gameplay tasks. Artifacts will be rebuilt after the next gameplay implementation; existing compiled artifacts retain 0.1.0 until then.

Validation and rollback
- npm test passes (25 TypeScript tests, three version-sync tests and PHP domain checks); npm run typecheck and git diff --check pass. Prior full workflow validation is recorded below.
- No push, deployment or live migration. Restore this checkpoint to roll back subsequent gameplay work; keep local JSON/media backups when changing clients.

### [2026-11-01] Plan gameplay layout, timed lyrics and auto-hide navigation (Status: Planned)
Author: Codex

Summary
- Added the requested next gameplay work to the active to-do list: move the current above/below-lane HUD and timeline into a right-side panel to maximize lane height; import per-song .lrc/.srt lyrics with downward scrolling and a centered active line on the left; add play-mode navbar pinning and an approximately 60-pixel left-edge reveal zone.
- Recorded local ownership for lyric files/library data and the navbar preference, plus pause/resume/retry synchronization, resizing and accessibility acceptance criteria. These features remain planned; application code and shipped artifacts are unchanged by this entry.

Validation and follow-up
- npm run todo, npm run scaffold:check and git diff --check pass for the planning update.
- Implement and verify the three features together against the combined play-screen layout; update the UserGuide when the behavior is available.
- No schema migration, distribution rebuild or deployment is required for this planning update. Amend or remove these unchecked tasks if scope changes.

### [2026-11-01] Large artwork fixes, song metadata and profile pictures (Status: Complete)
Author: Codex

Summary
- Reproduced the reported theme failure with a valid 1,758,842-byte PNG whose data URL was 2,345,146 characters. Chromium computed the previous theme CSS variable as empty and the banner showed bundled art. Small prior fixtures had missed the size-dependent regression. Durable JSON still stores original artwork; revocable short blob URLs now drive theme CSS in library/covers/profile preview. Malformed restored base64 falls back without crashing or framework/console errors.
- Replaced the preview's flat SVG image clipping with canvas texture projection shared with gameplay through texture.ts. Both use the same logical road/perspective mapping. Pixel checks on five vertical stripes prove proportional placement near the horizon; transparent-image seams remain avoided by device-pixel rows.
- Added music-metadata 12.3.3, locked with zero npm audit findings at install. A bounded ES-module worker reads ID3/container title, artist, track number, album, year, embedded art and audio-header duration/sample rate/bitrate. Technical values come from original headers, not resampled Web Audio. Missing/unsupported tags fall back safely; original audio stays available for later reading. Vite ships the worker's local parser chunks; deploy checks ensure they also exist in the PHP portal artifact.
- Added backward-compatible local metadata defaults and resized embedded raster covers. Cover precedence is song art, uploaded theme, bundled art, applied in library, playlists and game header. Library rows now include album/year/track, sample rate/bitrate and the local personal best for the selected difficulty and exact current chart; asynchronous chart hashes are cached by chart object.
- Added the inline TrackEditor with all requested fields, artwork browse/remove, original-file tag re-read, Save and Cancel. Edits only update local library JSON, preserving source audio, track identity, charts and runs. Editable length is display metadata; actual play time stays tied to decoded audio. Unknown artists still submit a valid descriptive fallback with scores.
- Added profile-picture upload/removal in the identity area and shared PlayerAvatar rendering in profile/sidebar. Raster thumbnails are resized to at most 512 pixels, stored locally and included in authenticated profile sync. Migration 003 adds nullable avatar_asset; older clients omitting avatar/theme preserve existing server values. Profile request cap is now 30 MB for four bounded 5 MB images. No live database was touched.
- Updated user, README, foundation, build/deployment/testing/manual QA, design verification, package commands (including test:metadata and nested test formatting), manifest and artifact checks. Application version stays 0.1.0; no commit, release bump, install or deployment was requested.

Validation
- [x] npm test: 25 TypeScript tests, three disposable release-version checks, PHP domain tests. New coverage includes original synthetic ID3v2.3 WAV/MPEG headers, embedded-picture payload, missing tags, original format fields, legacy defaults, display/physical duration separation and chart-specific personal bests.
- [x] npm run test:metadata: actual tagged WAV/cover import through workers; large-theme image render/decode and reload; proportional texture pixel checks; edit/art browse/save/cancel/tag re-read; exact-chart/difficulty scores; game cover; profile picture/reset and malformed-theme recovery; 1440x950 and 390x844 without relevant console/framework errors.
- [x] npm run test:desktop: current packaged Electron worker and dynamic chunks parse real ID3/WAV/art under native CSP; >2 MiB theme actually decodes; avatar/art/metadata/offset/length survive real JSON restart; keyboard holds score and perspective plays/pauses; preload/IPC isolation and console health pass.
- [x] npm run test:api: actual 002/003 SQL applied to an isolated SQLite schema-1 fixture and rolled back on a restored copy; four images round-trip, omitted avatar/theme preservation, resets, account scope, prior auth/score/board/PKCE checks and score preservation pass. This does not establish real MySQL or IdP acceptance.
- [x] npm run test:smoke, test:game and test:midi: prior import/play/calibration/playlist/hold and native MIDI permission workflows pass.
- [x] npm run package and package:installer rebuilt renderer, PHP artifact, Windows app and Inno installer; deploy:check/scaffold:check and git diff --check pass. Reviewed package/lock, manifest, foundation and current docs against files, commands and runtime assumptions.
- [x] Inspected OS-temp screenshots lanes-large-theme-fixed.png, lanes-projected-preview.png, lanes-metadata-{library,editor,mobile}.png, lanes-profile-picture.png and lanes-desktop-metadata.png. Browser plugin not available; regular Playwright is the fallback. Installed game client ran; its cached pre-navigation canvas captured a preview, so an OS-temp copy reacquired the canvas after navigation. The actual gameplay screenshot/text in lanes-metadata-game-client-active was inspected. No installed skill or product code was changed for that client workaround.

Risks and rollback
- Apply migration 003 before deploying this PHP API on schema 2; fresh deployments apply 001, 002, 003 in order. Configure 30 MB host request limits. No production configuration, deployment, live-user files, physical MIDI or real tagged music collection was changed by tests. Production MySQL/Apache/SSO and diverse real-codec/tag quality remain operator acceptance.
- Preserve current JSON exports/backups before downgrading: older clients may strip metadata/avatar fields on writes. Original media is never rewritten. Restore the current backup to return to this client; metadata defaults allow older libraries to load safely.
- Revert renderer/API/schema changes together and rebuild for a code rollback. Prefer retaining the nullable avatar column; rollback 003 removes its references/version record, retaining private files and scores. Back up DB/assets first. Chart format and score formulas are unchanged by this follow-up.

### [2026-10-31] Holds, full-app background, perspective and theme artwork (Status: Complete)
Author: Codex

Summary
- Added chart format 2 with optional hold durations, bounded tails and per-lane overlap checks in TypeScript and PHP. Spectral-band energy decay/reattacks inform new hold placement; practice tracks include matching sustained tones. Existing version-1 maps are preserved until Add hold notes to maps explicitly reanalyzes local audio. Historical runs/server hashes remain intact; store/export/API envelopes remain version 1.
- Extracted a physical-input rhythm engine: one judgement per hold using head timing, award at tail, early release miss beyond the 110 ms window, chords and multiple input sources, MIDI note-off/zero velocity/all-notes-off/unplug, pointer capture/cancel, keyup, focus pause and 250 ms re-grab. Delayed frames process missed heads and completed tails chronologically to preserve combo ordering; late presses cannot revive an abandoned hold even when no frame ran before the press.
- Added local laneLength 60–300% (default 100%) with a live settings/library preview. Reciprocal perspective fits longer logical roads into the viewport, narrows the horizon and leaves the hit edge full width. Pointer mapping uses the inverse projection; scoring stays on the audio clock. Fixed initial texture alpha seams with cached device-pixel projection rows.
- Moved background artwork from the lane canvas to the app root. Kept laneSkin confined to the road and added independent theme artwork for library banner/track covers, with separate profile upload/reset controls and JSON persistence.
- Added explicit migration 002 for nullable users.theme_asset; PHP profile sync validates/re-encodes the third image, preserves theme when older clients omit it, and supports reset. Raised bounded JSON cap to 24 MB for three 5 MB images. No live database or server was changed.
- Updated README, foundation, architecture, user/deployment/testing/manual QA, manifest source/command/migration inventory, and deploy artifact checks. No dependencies or application-version targets changed; app remains 0.1.0.

Validation
- [x] npm test: 20 TypeScript tests, three version synchronization tests, and PHP domain checks; sustained-tone analysis, holds/releases/pause/delayed-frame ordering, chart compatibility and perspective geometry included.
- [x] npm run test:api: authenticated three-image round trip, old-client preservation/reset, held-note chart/score/leaderboard paths and prior API checks. Actual 002 migration/rollback SQL executed on temporary SQLite schema-1/restored fixtures, retaining scores. This does not claim production MySQL DDL verification.
- [x] npm run test:game: 1440x950/390x844, distinct app/lane/theme fixtures and reload persistence, slider, explicit old-map upgrade, keyboard/MIDI/mouse/touch holds, pause/re-grab, early release/cancel/unplug, completed counts and clean console.
- [x] npm run test:smoke: existing real WAV import/worker/playlist/calibration/upload/play/result/retry workflow. Updated its keyboard driver to emit releases and sustain holds.
- [x] npm run test:desktop: current packaged app, real-time keyboard hold scores, all three image fields and lane length persist in actual JSON across restart, isolated preload/validated IPC/CSP. Fixed a test persistence-wait race by polling awaited bridge reads before inspecting disk.
- [x] npm run test:midi: browser denial/retry and real Electron permission recovery with SysEx disabled still pass.
- [x] npm run package and package:installer rebuilt renderer/server/Windows executable/installer. deploy:check and scaffold:check pass. Reviewed package.json, manifest, foundation and current docs against actual files/commands/runtime; git diff --check passed.
- [x] Browser plugin not available; Playwright fallback. Inspected OS-temp screenshots lanes-custom-{library,profile,mobile,settings,game}.png and native lanes-desktop-hold.png. Installed web-game client ran with action bursts; inspected screenshot/text state in lanes-holds-client/. No framework overlays or relevant page/console errors.

Risks and rollback
- Production deployment requires migration 002 before this API (001 then 002 on fresh databases), 24 MB request limits, actual MySQL/Apache/SSO acceptance and physical MIDI/musical-quality playtests. Cross-genre sustain analysis remains heuristic.
- Restore a pre-upgrade JSON export to recover old maps or run an old client; old clients cannot read format-2 maps. Previous .bak files provide single-store recovery. Revert gameplay/schema/UI/API changes together and rebuild for code rollback.
- Prefer leaving the nullable theme column during code rollback. Rollback 002 removes theme references and its migration record; back up database/private assets first. Existing scores and chart rows are not rewritten. No deployment, commit or version bump was requested.

### [2026-10-31] MIDI access notice, settings recovery and Electron permission fix (Status: Complete)
Author: Codex

Summary
- Reproduced the reported NotAllowedError in the actual packaged app. With requestMIDIAccess({sysex:false}), Electron 45.2.1 called the permission request handler with permission="midiSysex"; the existing "midi"-only policy rejected it. The observation required no physical controller and was captured before changing the policy.
- The trusted desktop permission helper now handles both MIDI names, checks the owning webContents, exact local app URL and main frame, and honors a local midiAccessAllowed preference. Other permissions and foreign/subframe requests remain denied. LANES still requests sysex:false; native recovery tests verify sysexEnabled=false.
- Added a persistent inline MIDI-access alert with Open device access settings and Try MIDI again. It appears for NotAllowedError and SecurityError, including automatic reconnect failures, rather than disappearing in a raw error toast.
- The button navigates to Settings and expands/focuses MIDI device access. Desktop users can change Allow LANES to access MIDI devices, saved in settings.json. Disabling closes active input ports and invalidates pending connections; older JSON defaults to the prior intended allowed policy without a schema-version bump.
- Browser users receive site-permission steps plus a copyable Chrome/Edge MIDI settings address. Browser pages cannot open protected settings URLs directly. No unrelated Windows privacy setting is presented as the cause, and no actual OS/browser preferences were changed by this work.
- Updated package commands, manifest source/command inventory, planning, user guide, architecture, testing and manual QA. The foundation's local settings ownership and inline expansion conventions are preserved.

Validation
- [x] npm test: 11 TypeScript tests including both MIDI permission types, exact-origin/frame/owner scope, disabled access and unrelated permissions; three release-version tests and PHP domain checks.
- [x] npm run test:midi: browser denial → persistent alert → settings help/copy → successful retry, 390x844 fit; real packaged Electron saved denial → checkbox → persisted allow → native MIDI success with SysEx disabled. Native denial was also asserted directly, not just simulated in the UI. No page/console errors.
- [x] npm run test:desktop and npm run test:smoke: existing packaged persistence/playback and complete import/playlist/calibration/artwork/game workflows passed.
- [x] npm run package and npm run package:installer rebuilt dist/renderer, dist/server, the Windows app and installer; npm run deploy:check and scaffold:check passed. Version remains 0.1.0; no commit/release bump was requested.
- [x] Playwright screenshots at 1440x950 and 390x844 inspected with view_image. Browser plugin is absent; regular Playwright was the documented fallback. Evidence: OS temp lanes-midi-alert-desktop.png, lanes-midi-permission-{desktop,browser,mobile}.png and lanes-midi-recovered-desktop.png.
- [x] Reviewed package.json, manifest, local settings compatibility and changed docs against actual files/behavior. git diff --check passed. No SQL migration or server configuration changes were needed; no hosting deployment performed.

Risks and rollback
- Physical MIDI controller input/latency remains a manual check. Successful native access with no attached controller establishes permission recovery, not device signal quality.
- Browser-managed or embedded-page permissions may require administrator intervention. The app provides guidance and retry without claiming it can override those policies.
- Revert the MIDI notice/permission/service changes together and rebuild artifacts. midiAccessAllowed is a backward-compatible optional-on-read preference in version-1 local JSON; no database rollback is needed.

### [2026-10-31] Playable LANES desktop and PHP service (Status: Complete)
Author: Codex

Summary
- Implemented the requested five-lane rhythm game from the empty Reponator scaffold: local music decode/onset analysis, four deterministic maps, 3/4/5/5 lanes, Pro chords, audio-clock play/scoring/pause/results, keyboard/MIDI mapping, metronome calibration, ordered playlists, artwork customization and versioned JSON import/export.
- Added a deployable PHP/Apache API and shared browser profile portal with established Jumbojett OIDC, ID-token group-derived roles, bounded one-use PKCE desktop ticket exchange, main-process-only API tokens, raster validation/re-encoding, chart registration, score/stat collection and exact-chart best-score boards.
- Preserved local ownership: filesystem/device/workspace state, audio, playlists and calibration stay under desktop userData JSON/media (browser preview uses localStorage/IndexedDB). Only profile artwork and chart/run metadata are uploaded. Online service requires operator configuration; no real user credentials or production service were created.
- Generated the complete working library concept and standalone aurora artwork with built-in ImageGen. Implemented dark/lime high-contrast UI, custom titlebar, themed forms/scrollbars, five-stripe SVG brand and PNG/ICO build variants. Design tokens, prompts and comparison/deviation record are under docs/design/.
- Replaced package placeholder commands with real build/test/package/deploy checks. Added Windows x64 distribution, Inno installer, explicit MySQL migration/rollback, PHP dependencies and all user/developer guides.

Decisions and evidence
- Preserved the audio clock as time authority; rendering and input are separate projections. Tests verify nearest-hit consumption, chords, score arithmetic and pause persistence. A two-second pre-roll makes imported opening notes playable.
- Generated maps follow detected transients rather than an imposed fixed BPM grid. Spectral flux and adaptive peak picking pass periodic-pulse/silence tests; BPM remains a summary estimate and human musical quality is still an acceptance task.
- Store writes serialize validated JSON, preserve .bak, and rename a temporary file. Corrupt data fails without replacement. Tests verify concurrent writes, backups, invalid data/store names and corruption preservation.
- API recomputes scores and partitions boards by chart hash, but an untrusted desktop can fabricate play. UI/docs label submissions unverified community scores; no anti-cheat claim is made.
- Group roles are assigned at the trusted server boundary. Subjects retain exact case-sensitive identity values. No app-managed password/admin bootstrap is used despite the scaffold's generic bootstrap guidance.
- Updated vulnerable build dependencies and bounded glob/minimatch overrides; package/installer/start tests establish compatibility. npm audit reports zero vulnerabilities for the resolved tree.

Fixes found during verification
- Rapid background and lane-texture selections could overwrite one another; partial profile updates now merge against current state.
- Leaderboard requests initially omitted chart hash; requests now select the exact registered chart version.
- Hidden mobile navigation labels lost their accessible names; route buttons now have explicit aria-labels.
- Bundled small font subsets were inlined as data URLs; desktop/Apache font CSP now permits local data fonts while remote fonts were removed.
- Resume UI state could race the asynchronous audio context; paused state now updates after successful resume.
- The broad scaffold build/ ignore also hid tools/build/; root artifact ignore patterns are now anchored so real build tools are tracked.

Impact
- Areas: src/, electron/, server/, installer/, public/, tests/, tools/build/, version tooling, package scripts/lockfiles and project docs.
- Risk: Medium. Real IdP/MySQL/Apache setup, physical MIDI latency and cross-genre chart quality remain external acceptance work. Installer/executable are unsigned.
- Migration: added server/database/migrations/001_initial.sql and a destructive fresh-deployment rollback script. No migration applied to any production database.

Validation
- [x] npm test: 8 TypeScript unit/integration tests, three disposable patch/minor/major version tests and PHP domain checks.
- [x] npm run test:api: isolated PHP HTTP/PDO SQLite tests for auth, profile artwork, chart checksum/lane validation, score arithmetic, idempotency/ownership, stats, best-score ranking, chart isolation, PKCE/replay/logout, and fixture backup/restore.
- [x] npm run test:smoke: actual WAV import/worker analysis, playlists, key/channel/offset persistence, real-time calibration, simultaneous artwork uploads/reload, timed keyboard scoring, pause/result/retry, mobile and offline board; no page/console errors.
- [x] npm run package and npm run test:desktop: packaged Windows startup, sandboxed preload, renderer Node isolation, rejected IPC traversal, settings JSON across restart, practice playback/pause and CSP/console health.
- [x] npm run package:installer: Inno Setup 6.7.0 compiled dist/installer/LANES-0.1.0-Setup.exe. A disposable install, installed executable restart/persistence/playback test and uninstall all returned success; application files were removed. Existing product registration was checked before the test.
- [x] npm run scaffold:check, npm run deploy:check and npm run version:show.
- [x] Native-size concept/browser view_image comparison at 1586x992; 390x844 responsive review and packaged 1440x950 screenshots. At least copy, layout, type, palette, media, icons and spacing checked; intentional differences documented.
- [x] Installed web-game Playwright client run against descending notes; screenshot/text state opened and inspected.
- [x] PHP syntax/domain checks, Composer configuration/locked dependency install and npm audit (zero findings).

Scaffold reconciliation
- Reviewed package commands/dependencies, manifest current layout/runtime assumptions, foundation local/shared ownership, explicit version targets and every startup/user/developer guide against actual source and artifacts.
- Version targets are root package/lock metadata, VERSION, server/composer.json and Inno MyAppVersion. Schema/API compatibility versions and vendor/dependency metadata are intentionally excluded. Patch/minor/major tests verify the complete target list without mutating the working release version (0.1.0).
- Historical manifest hashes remain creation-time evidence; implementation paths and executable checks describe current state. Runtime credentials/data are excluded from dist/. No commit, version bump, push or live deployment was requested.

Follow-ups
- [ ] Operator: configure real OIDC issuer/client/group claims, private LANES_CONFIG, Apache and MySQL; apply migration 001; perform browser/desktop live sign-in and data checks.
- [ ] Validate backup/restore on the actual MySQL/MariaDB runtime; the automated restore is an isolated SQLite fixture.
- [ ] Test real MIDI hardware and latency, representative codecs/genres, and intended signing/distribution policy.

Rollback Strategy
- Revert the application/tool/doc changes as a unit or redeploy the prior complete dist artifact. Keep local userData JSON/media and private server assets/configuration untouched.
- Restore a known-good .bak/export for local data. Multi-file imports are individually atomic, so a power loss during restore can require repeating the complete export import.
- No live database was changed. For an unused first deployment the rollback SQL removes the initial schema; for a live service restore a verified pre-migration database/asset backup rather than dropping tables.

### [2026-10-31] Initial Project Bootstrap (Status: Complete)
Author: reponator

Summary
- Created the initial project-management, documentation, handoff, and versioning scaffold.

Impact
- Areas/modules: docs, tools/project-mgmt, package.json
- Risk: Low

Validation
- [x] Run `npm run version:show`.
- [x] Run `npm run handoff`.

Follow-ups
- [x] Replace README outline text with project-specific content.
- [x] Add build, test, and deployment commands once the application stack is chosen.
- [x] After choosing the application stack, update version tooling for all real version locations.
- [x] Reconcile package.json, manifest.json, foundation and docs once the structure is finalized.

Rollback Strategy
- Revert the initial scaffold commit or remove generated workflow files.

## Changelog

Committed ledger entries can be moved here by project tooling.

## Rollback Task Template

### Rollback: <Title/ID>

Prereqs
- Current branch/commit: <ref>
- Backups/snapshots: <paths or links>

Steps
- [ ] Step 1.
- [ ] Step 2.

Verification
- [ ] Build/test pass: <commands>
- [ ] Manual checks: <list>

Restore Plan
- Outline how to recover if the rollback fails.
