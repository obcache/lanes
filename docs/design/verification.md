# Visual and workflow verification — 2026-10-31

The primary library implementation was compared directly with `library-concept.png`
using `view_image` on the concept and latest browser screenshot. Native reference
size: 1586×992. Also checked 390×844 browser layout and 1440×950 packaged Windows
startup. Browser/IAB inventory was empty and the native computer-use pipe unavailable;
Playwright Chromium and Playwright's Electron launcher were the supported fallback.

| Comparison | Observation and action |
| --- | --- |
| Layout/containers | Preserved left rail, open library table, full banner and right track inspector. Adjusted desktop columns to 254 px sidebar / 455 px inspector and aligned table/banner positions to the reference. No card-grid substitution. |
| Typography | Increased initial heading/nav/table/control sizes after first comparison; locally bundled Manrope/DM Sans. Heading hierarchy, compact metadata and touch-sized main actions are deliberate. |
| Palette/selected states | Ink background, lime primary control/selection, muted blue-gray secondary text and colored note bars match the working reference. |
| Media | Generated a standalone original aurora asset, used in banner and covers. Production ribbon detail differs from the concept screenshot; it is the documented matching standalone art pass. No screenshot-as-interface. |
| Icons/controls | Lucide outline navigation and primary play/import actions preserve the intended metaphors. Branded five-stripe SVG produces app/launcher icons. |
| Copy | Kept Your library, Your music. Your rhythm., Find your flow., Every track becomes your playground., Import music, Search tracks, All tracks, Favorites, nav labels and difficulty names. Added functional map count/import explanation/local player and source hints; listed below. |
| Responsive/accessibility | No document overflow at 390 px. Track inspector stacks after the table and remains reachable by scrolling. Found hidden-text navigation losing accessible names; added explicit aria-labels to all route controls. |
| Game state | Original and imported audio play on a real audio clock. Inspected descending-note screenshot from the installed web-game client plus text state, pause/resume and scored keyboard input. |

Intentional deviations: sidebar footer is a local-profile/session shortcut instead
of the concept's unrequested music mini-player; the browser preview identifies its
storage mode in the titlebar; the inspector shows a fourth-map count and real
track-source hint; the table and sidebar include functional import/save context.
Code-native note bars, lane geometry and the brand icon are functional primitives.
Album art variants use the same generated source with controlled hue changes.
These are documented product requirements/functional choices, not claims of pixel
identity with generated raster text. No material clipping, overlap, missing asset,
broken control, or unexplained copy mismatch remained in the final reviewed screen.

The main library was faithfully verified against the working design with those
explicit functional deviations. At least layout, copy, type, palette, media, icon
treatment, spacing and responsive behavior were inspected. The first pass's type
scale/column drift, right-panel overflow, rapid-upload race, inlined-font CSP block,
and mobile route accessibility were corrected and rechecked.

## Workflow proof

`npm run test:smoke` imports an actual generated WAV into the analysis worker,
checks four maps and lane limits, edits playlist order, remaps a key/channel/offset,
calibrates with real-time taps, uploads both artwork types rapidly, reloads, plays
the imported track, sends timed keyboard events, verifies a nonzero saved result,
retries, and checks mobile/offline leaderboard behavior. Browser page/console
errors are asserted empty. `npm run test:desktop` checks the packaged app/preload,
settings JSON across restart and original practice playback/pause.

Evidence is outside the repository in the OS temporary directory:
`lanes-library.png`, `lanes-settings.png`, `lanes-profile.png`, `lanes-game.png`,
`lanes-game-active.png`, `lanes-mobile.png`, `lanes-desktop.png`, and
`lanes-desktop-game.png`. The installed web-game client's `lanes-game-qa/` screenshots
and text state were also inspected. Temporary QA outputs are not shipped.

Physical MIDI, human musical-quality judgement, actual organization OIDC, production
MySQL and Apache configuration remain external acceptance items. No online data was
invented to fill an offline screen.

## Hold and customization follow-up

User-requested changes intentionally extend the reference: the full application can
now use a profile background, theme artwork replaces the banner/covers independently,
and the highway tilts as local lane length exceeds 100%. Code-native long-note
bodies/tails share the projected road and pointer geometry. No new generated art
was needed. Reviewed color-coded upload fixtures at 1440×950 and 390×844; controls
remain readable and the profile page scrolls to all three uploads without overflow.
An initial projected-texture strip implementation produced visible alpha seams;
cached device-pixel rows corrected them, confirmed in the final game screenshot.

`npm run test:game` proves the new controls and game transitions. The installed
web-game client also produced inspected `lanes-holds-client/shot-0.png` and text
state in OS temp. Further evidence: `lanes-custom-{library,profile,mobile,settings,game}.png`
and packaged `lanes-desktop-hold.png`. Artwork fixture colors distinguish the app
background (blue), lane skin (magenta) and theme (orange); they are QA inputs only.

## Metadata and profile follow-up — 2026-11-01

Reproduced the reported theme failure using a 900×650 noise PNG (1.76 MB, data URL
2.35 million characters): the old root CSS variable computed to empty and the
banner used bundled art. Short object URLs now render that image in banner/covers
and profile preview across reload. This corrects the previous small-fixture gap.
Pixel samples from a five-stripe image verify that previews actually project the
texture into its lane boundaries near the horizon, sharing gameplay's renderer.

Reviewed library rows at 1440×950 and 390×844 with album/year/track, format details
and the selected chart's personal best. Album covers take precedence over themed
fallbacks. The metadata editor expands within the library and scrolls to its
remaining fields/buttons; no modal was added. Profile and sidebar use the same
uploaded avatar. Intentional additions preserve the original high-contrast visual
language. No new production art was required; synthetic colors/noise are QA inputs.

`test:metadata` exercises import/edit/art browse/tag re-read/cancel, score scoping,
large images/reload, malformed-theme fallback, game cover, avatar/reset and mobile
fit, asserting no console/framework errors. Packaged tests verify worker chunks,
large-theme decoding and actual JSON persistence under native CSP. Evidence files
are listed in the testing guide and were inspected with view_image.

## Gameplay layout and lyrics — 2026-11-01

The user's follow-up intentionally moves the HUD to the right to free lane height.
Reviewed 1440x950, 1024x768 and 390x844 screenshots: the highway runs from just below
the custom titlebar to just above the statusbar. Lyrics occupy the left column,
with upcoming lines above the centered highlighted current line and past lines
moving down. The navbar overlays that column while revealed and otherwise frees
the width. The keyboard/touch reveal control remains reachable. Corrected the
gameplay stat font to the bundled Manrope face after reviewing the first layout.

Browser test:play-layout verifies timing, drafts, gaps, pause/retry, pinning and
local persistence; native desktop evidence also shows the perspective highway,
lyrics and side panel together under CSP. Synthetic native theme noise is a prior
large-image regression fixture, not production artwork. Inspected OS-temp
lanes-play-{desktop,1024,390}.png and lanes-desktop-game.png, plus the active canvas
client's screenshot/text. No new generated art or screenshot assets are shipped.

2026-11-27: Inspected the 1586×992 pinned library at the bottom of an 80-song
collection, readable horizontal metadata/translucent sort labels, ordered playlist
cards and song rows, plus the branded 1000×750 sign-in confirmation. The Library
titlebar dot uses the existing lime accent. The launch footer stays available
while the inspector body and collection scroll separately. A growing playlist
context form is clamped back into the viewport. Playwright verifies those flows,
390px behavior and actual native account restoration. Evidence stays in OS temp:
lanes-workspace-{pinned,playlists}.png, lanes-login-confirmation.png,
lanes-returning-account.png and lanes-workspace-game-client/{shot-1.png,state-1.json}.
