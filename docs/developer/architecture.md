# Architecture and data ownership

LANES has two delivery boundaries: a Windows Electron game and an independently hosted PHP/Apache service. They share versioned JSON contracts, not database credentials or filesystem access.

## Desktop

`src/App.tsx` composes navigation, state persistence and feature screens. `src/components/` owns library, playlists, gameplay, profile, settings, and leaderboard views. `src/core/analysis.ts` computes positive spectral flux with an FFT, locally adaptive peak picking, and weighted tempo votes. Import mixes/downsamples to mono 22.05 kHz and transfers samples to a worker. Difficulty generation thins onsets with minimum gaps, maps spectral bands/pattern order into 3/4/5/5 lane sets, and adds deterministic Pro chords. Analysis is bounded to 100 MB files / 30-minute tracks / a two-minute worker timeout. Decode still requires enough memory for the source audio.

`metadata.worker.ts` uses [music-metadata](https://github.com/Borewit/music-metadata) parseBlob/selectCover for ID3/container tags and audio-header duration/sample rate/bitrate. A separate 30-second worker timeout and nonfatal import fallback isolate tag failures. Vite workers use ES modules for the parser's local dynamic chunks; Electron/Apache CSP remains self-only. Technical sample rate comes from the original header, since Web Audio decode may resample. Raster covers/avatars are validated and resized to at most 512 pixels; album covers are bounded to a 1 MB data URL. Metadata defaults preserve old library JSON. TrackEditor previews edits/tag re-reads before saving only title/artist/metadata; it never rewrites source media, physical duration, charts or runs. Current-chart personal bests match local run audio identity/difficulty/chart SHA-256, with weakly cached chart hashes.

Maps are import results identified by audio SHA-256 and chart JSON SHA-256. New maps use chart format 2: optional note duration (0.15–10 seconds), bounded tails, and no overlapping notes in the same lane. The analyzer follows energy in each onset's frequency band until decay or a new attack, generating holds for sustained sounds (up to 1.5 seconds on Beginner, 2.5 on other difficulties). Old format-1 maps remain unchanged/playable; the explicit library upgrade reanalyzes audio or replaces a demo's maps. Results and server records retain their old hashes. The outer JSON stores/API remain version 1 with defaults for missing theme/laneLength fields. BPM is a summary estimate; notes follow detected transients rather than forcing every event onto a constant beat grid. Variable tempo and perceptual musical salience require human evaluation.

`Game.tsx` schedules audio against `AudioContext.currentTime`, with two seconds of pre-roll. Render frames draw the highway; they do not drive musical time. Input applies the saved offset before judgement. Pausing stops the source and resumes at its saved audio position. Hits are consumed once; chords have separate lane judgements. DOM HUD updates are throttled while per-frame state remains in refs. Canvas notes/lines and SVG icons are intentionally code-native functional geometry, while aurora/background media is generated art.

`rhythm-engine.ts` owns input identities, pending holds, release windows and single-note scoring. MIDI note-off/zero velocity, all-notes-off, disconnects, keyup, pointer release/cancel, and pause re-grab are explicit transitions. `highway.ts` projects logical depth into the viewport and provides the matching pointer hit test. Settings above 100% increase logical depth with reciprocal perspective scaling; timing windows stay unchanged. The renderer caches lane artwork at projected device-pixel rows to avoid translucent strip seams. The app root owns the full background and theme CSS variable; lane texture remains confined to the projected road.

`texture.ts` now supplies that same projection to canvas previews and gameplay. `images.ts` stores durable data URLs in JSON but creates/revokes short blob URLs for theme CSS. A valid 1,758,842-byte PNG produced a 2,345,146-character data URL: the previous CSS variable was silently rejected and the banner used its fallback. This matches Chromium's [2 MiB variable limit](https://chromium.googlesource.com/chromium/src/+/ab30ca95a699b434a885dd6b573a9fe4158caa76/third_party/blink/renderer/core/css/css_variable_data.h). The new URL remains short and is recreated after restart; malformed restored base64 falls back without breaking the workspace. Cover precedence is album art, profile theme, then bundled art. PlayerAvatar shares picture/initial rendering between profile and sidebar.

`electron/main.ts` owns a sandboxed BrowserWindow, validated IPC sender checks, narrow store/media/API commands, the secure app protocol, and main-process-only online tokens. The renderer has no Node access. Media access accepts only a SHA-256 ID within the managed media directory. The trusted main process alone calls the configured server. The service URL requires HTTPS except loopback. The main-process bridge uses the Electron security practices in the [official guide](https://www.electronjs.org/docs/latest/tutorial/security/). MIDI uses the [Web MIDI API](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API) with sysex disabled, note-on/velocity/channel filtering, and selected device IDs.

## Ownership

Desktop MIDI permission handling accepts the Chromium `midi` and `midiSysex` permission names only for the owning `lanes://app` main frame and only when the local `midiAccessAllowed` preference permits access. Electron 45.2.1 was observed reporting `midiSysex` for a `requestMIDIAccess({sysex:false})` request; the old single-name allowlist caused `NotAllowedError`. LANES continues requesting standard MIDI with SysEx disabled; a real native test checks `sysexEnabled === false`. Other permissions and foreign/subframe requests remain denied. The renderer shows a persistent recovery notice and opens the relevant inline app control or browser-permission help. Browser pages cannot directly open protected `chrome://`/`edge://` settings URLs, so the browser flow offers address copy and site-specific steps.

| Data | Storage | Uploaded? |
| --- | --- | --- |
| Audio bytes | Desktop userData/media; browser IndexedDB in preview | Never |
| Library membership, favorites, playlists, song metadata/cover thumbnails | Local versioned JSON | No collection upload; chart title/artist/duration still accompany submitted scores |
| Keybinds, MIDI selection, calibration, volume, speed, last screen/difficulty | Local settings.json | Never |
| Local artwork/profile picture/display-name preview | Local profile.json | Only on Sync profile |
| Recent results (up to 2,000) | Local runs.json | Completed run attempts online sync when configured |
| Organization identity and group-derived role | Server MySQL | Through OIDC sign-in |
| Uploaded appearance assets | Private server filesystem; asset IDs in MySQL | Yes, profile-only |
| Public comparison chart metadata/map | Server MySQL charts | Registered with score submission; excludes library membership, paths and audio |
| Submitted runs and aggregate stats | Server MySQL | Yes, authenticated |
| Desktop API token | Main-process memory; hash/expiry in server MySQL | Never exposed to renderer or local JSON |

`electron/store.ts` validates schemas, serializes writes, writes a temporary file, preserves the previous `.bak`, then renames. Corrupt files fail closed without being replaced by defaults. An exported version-1 JSON backup covers local records, not audio blobs. Multi-file imports validate everything first, then write individual atomic stores; a power loss during a multi-file restore can require restoring the export again.

## PHP service

`server/public/api/index.php` routes bounded JSON requests to PDO and domain validation. `server/src/domain.php` enforces track/chart/lane/count/score invariants. `bootstrap.php` owns configuration, trusted authentication, JSON parsing, image decoding/re-encoding and private profile output. `auth.php` uses [Jumbojett OpenID Connect PHP](https://github.com/jumbojett/OpenID-Connect-PHP) for provider verification and authorization-code PKCE; roles come only from configured ID-token groups.

All routes except liveness and sign-in operations require an assigned player/admin role. Cookie writes require the canonical browser Origin. Desktop tokens are random opaque values stored only as hashes server-side, expire after eight hours, and can be revoked. One-use desktop tickets have an independent S256 verifier binding and 90-second expiry. API code never trusts a client-supplied user ID or role.

The server checks chart hashes against exact submitted JSON, validates lane/time bounds and duplicate notes, recomputes score and accuracy, limits per-user submission rate, enforces run ownership, and deduplicates retries. Boards partition by exact chart hash/difficulty/audio identity and choose one best result per player. These controls establish consistent records; they cannot prove a desktop client actually played the track. Scores remain explicitly unverified.

## Delivery

Source is not shipped. `tools/build/` and package scripts generate `dist/renderer`, `dist/server`, `dist/LANES-win32-x64`, and `dist/installer`. The server's only document root is its public subfolder. `LANES_CONFIG`, private image storage, local JSON, media, sessions, and database credentials stay outside immutable artifacts. MySQL migrations 001, 002 (theme reference) and 003 (avatar reference) are applied explicitly by an operator; runtime startup never applies them implicitly. Older clients omitting the new profile fields preserve server values.
