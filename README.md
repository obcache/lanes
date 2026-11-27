# lanes

A five-lane rhythm game for Windows. Import your music, generate four difficulty maps, and play with a keyboard or MIDI controller. Electron, React, Vite, and TypeScript power the desktop app; a PHP/Apache API stores organization profiles, uploaded artwork, statistics, and community leaderboards in MySQL/MariaDB.

## Try it

Requires Node.js 22.12+ (24 LTS recommended), npm, and Windows x64.

```powershell
npm ci
npm run desktop
```

The original practice tracks work immediately. For the browser development preview run `npm run dev` and open http://127.0.0.1:5173. Desktop data lives in JSON under the Electron user-data directory (normally `%APPDATA%\LANES`); the browser preview uses localStorage and IndexedDB instead.

## Implemented

- Audio import with local spectral onset analysis, tempo estimation, and four deterministic, versioned charts.
- Beginner: lanes 1–3. Normal: lanes 1–4. Expert and Pro: all five. Pro adds chords.
- Audio-clock gameplay, hit judgements, scoring, combo, pause/resume, results, and touch input.
- Search, favorites, ordered playlists, and sequential playlist play using Next track.
- Keyboard remapping and MIDI note learning, input-device selection, and channels 1–16 or All (default).
- Metronome calibration with adaptive timing estimates and automatic saving after sufficient samples.
- Held notes with keyboard/MIDI/touch sustain and early-release judgement; explicit upgrades for older tap-only maps.
- Full-application background, highway-only lane texture, and separate theme artwork for the library banner and covers; local preview and profile sync.
- Local lane-length slider with a perspective highway and live preview.
- ID3/container metadata and embedded album-art import; local metadata editor with cover-file browsing and tag re-reading; current-chart personal bests in library rows.
- Custom profile pictures in the profile/sidebar account icons and authenticated profile sync.
- Full-height gameplay lanes with a right-side score/control/timeline panel; local per-song LRC/SRT lyrics scrolling down on the left; a pinnable navbar with play-mode auto-hide and left-edge reveal.
- Versioned JSON backup/import. Audio, playlists, calibration, and device/workspace settings stay local.
- PHP API with Google OIDC login, database-managed player/admin roles, PKCE-bound desktop sign-in, image validation and score/stat collection.
- Companion Library Manager detection/contextual launch, prompted verified download and silent installation; server-wide web manager links.
- Quiet player notifications and multiselect server-library sync; shared published songs/maps define the leaderboards while personal libraries and results remain local.

Automatic charting estimates musically useful transients; it is not an authored-chart quality guarantee. Community scores are unverified client submissions, with server-side consistency checks. No anti-cheat authority or public hosting is implied.

## Build and verify

```powershell
npm test
npm run test:api
npm run api:dependencies
npm run manager:stage
npm run package
npm run test:desktop
npm run package:installer
npm run deploy:check
```

With `npm run dev` running, `npm run test:smoke` exercises the complete browser workflow, `npm run test:game` checks holds and customization, `npm run test:metadata` checks large themes, proportional textures, tags/cover editing, personal bests and avatars, `npm run test:play-layout` checks the full-height panel, timed lyrics and navbar, and `npm run test:midi` checks permission recovery (also requires a packaged app). API tests need PHP with PDO SQLite, curl, and GD; production uses MySQL. Inno Setup 6 is required for the installer (or set `ISCC_PATH`). All shipped artifacts are under `dist/`:

- `dist/LANES-win32-x64/LANES.exe` — launch with its adjacent runtime files.
- `dist/installer/LANES-<version>-Setup.exe` — unsigned Windows installer (filename follows package version).
- `dist/server/` — PHP application and browser profile portal; configure Apache's document root to its `public/` directory.

## Online setup

The app runs locally without credentials. Stage the companion release from the adjacent `lanes-llibMgr` checkout, then deploy the combined server artifact with private Google OAuth/MySQL configuration. Fresh databases need migrations 001–005; apply only unapplied migrations on existing services. Migration 004 is the companion's shared catalog migration and must be applied only once. Migration 005 enables catalog-authorized boards while retaining score history. Set the API URL in Settings and sign in from Profile. Only current published maps can submit online scores. See [Google setup](docs/developer/google-oauth.md), [manager integration/deployment](docs/developer/library-manager.md) and [deployment](docs/developer/deployment.md). This implementation did not modify the live server or database.

## Documentation

- [User guide](docs/user/UserGuide.md)
- [Architecture and data ownership](docs/developer/architecture.md)
- [Build](docs/developer/build.md), [testing](docs/developer/testing.md), [manual QA](docs/manual-qa.md)
- [Plan](docs/planning/To-do.md), [ledger](docs/dev-ledger.md), [handoff](docs/handoffs/HANDOFF.md)
- [Version policy](docs/developer/versioning.md)

The project is private and unlicensed for public redistribution. Review first-party and dependency distribution terms and code signing before public release.
