# Project Plan and To-Do

## Current Objective

- [ ] Expand the gameplay viewport with a right-side status panel, per-song timed lyrics on the left, and a pinnable navbar that can auto-hide during play.

- [x] Fix large theme artwork and projected lane previews; import/edit song tags, album art and personal bests; add synced profile pictures and rebuild/verify artifacts.

- [x] Build a playable Windows LANES application and deployable PHP/Apache/MySQL service implementing the requested local/online data split.
- [x] Recover from Web MIDI permission denial with a persistent notice, device-access settings control/help, and retry; fix the reproduced Electron permission-name mismatch.
- [x] Deliver held notes, a full-application background, perspective lane-length setting, and separate theme artwork; verify and rebuild desktop/server artifacts.

## Next Gameplay Work

- [ ] Move the information and controls currently above and below the lanes into a new right-side panel, including score, combo, accuracy, other stats, and the timeline/playhead. Let the lanes use as much of the viewport height as possible; preserve perspective, input alignment and resizing behavior.
- [ ] Add per-song import, replacement and removal of timestamped .lrc and .srt lyrics. Store the lyrics with the local library data, outside MySQL. Show a lyric column to the left of the lanes, scrolling downward with the current line highlighted in the middle; synchronize it to the song clock through pause, resume and retry. Handle missing or malformed timestamps clearly.
- [ ] Add a pin/unpin control to the left navbar in play mode. When unpinned, slide it out of view and reveal it when the pointer approaches the left edge (approximately x <= 60 px); allow pinning while open or re-collapse after the pointer leaves. Persist the preference in local settings JSON, retain accessible navigation, and keep normal navbar behavior outside play mode.
- [ ] Verify the combined layout at supported window sizes, lyric timing/import and local persistence, and navbar reveal/pin/re-collapse behavior before marking these gameplay tasks delivered.

## Next Actions

- [ ] Configure the operator's real organization OIDC issuer/client/group claims and MySQL/MariaDB database outside artifacts.
- [ ] Apply migrations 001 → 002 → 003 on a fresh server (only unapplied versions on existing servers; schema 2 needs 003); validate Apache routing, browser/desktop login, all four profile images, automatic stats and chart-specific boards.
- [ ] Run manual physical-MIDI calibration and musical chart-quality checks across genres and variable tempo.
- [ ] Validate backup/restore on the actual MySQL/MariaDB deployment runtime.
- [ ] Choose a signing/distribution policy before public release; builds are currently unsigned.

## Acceptance Delivered Locally

- [x] Library import with real decode/onset analysis and four deterministic maps; no synthetic notes for silence.
- [x] Beginner lanes 1–3, Normal 1–4, Expert/Pro all five; Pro chords.
- [x] Audio-clock play, hit judgements, combo, score, pause/resume, results/retry and touch input.
- [x] Search/favorites and ordered local playlists with sequential play controls.
- [x] Unique keyboard and MIDI-note mapping, device/channel filtering and All default.
- [x] Audible metronome, descending calibration notes, adaptive estimate, early apply and automatic session-end save.
- [x] Local JSON settings/library/playlists/artwork/results with versioned import/export and managed local audio.
- [x] Profile image customization and authenticated PHP upload/download, with private storage and raster validation.
- [x] Held-note analysis/scoring and explicit legacy-map upgrades; local perspective lane-length slider; independent app-background/lane-texture/theme uploads with server migration 002.
- [x] Large-theme regression reproduced/fixed; previews share actual lane-texture projection; local song-tag/album-art import and editor, current-chart personal bests, profile pictures with migration 003.
- [x] OIDC library integration, group-derived roles, main-process token handling and one-use PKCE login exchange.
- [x] Shared chart/run/stat schema, computed-score validation, idempotency, ownership and best-score boards.
- [x] Unit/domain, HTTP fixture, browser workflow and packaged desktop tests.
- [x] Real build/package scripts, Windows icons/installer, explicit migration/rollback and deployment docs.
- [x] Disposable Windows installer install, installed startup/persistence/playback, and uninstall smoke.
- [x] First-party version inventory; patch/minor/major synchronization tests exclude vendor/dependencies.
- [x] Reconcile package.json, manifest, foundation and all user/developer docs against implemented files and runtime assumptions.

## Backlog

- [ ] Improve generated charts with human playtest evidence; preserve existing maps and compatibility versions.
- [ ] Consider an authored-chart/editor workflow and a server-authoritative competitive mode if requested.
- [ ] Consider pending-run retry management and optional artwork retention cleanup if online operation requires them.

## Risks and Decisions

- Online deployment needs real credentials/provider/hosting; none were supplied or created. See `docs/developer/deployment.md`.
- Automatic transcription is heuristic and tempo estimates can be ambiguous. Generated map accuracy must be judged by listening/playtesting.
- Community scores are unverified client claims. Server consistency checks do not establish anti-cheat authority.
- Browser preview uses browser storage. The Windows app uses actual JSON files under userData; filesystem/device state never enters MySQL.
- Automated API integration uses a temporary SQLite fixture. Production uses MySQL/MariaDB; provider and database acceptance remain separate.
- See `docs/dev-ledger.md` for validation evidence and rollback notes.
