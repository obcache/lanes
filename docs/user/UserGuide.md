# LANES User Guide

## Start playing

Open LANES and select a practice track from Your library. Choose a difficulty, then Play track. A short count-in gives the first notes time to reach the judgement line. Press a lane's key when a note crosses the lime line. You can also tap lanes on a touch screen.

| Difficulty | Active lanes |
| --- | --- |
| Beginner | First three |
| Normal | First four |
| Expert | All five |
| Pro | All five, with additional chords |

Default keys are **D F J K L** from left to right. Escape pauses and resumes; the Pause button does the same. Switching away from the app pauses play. Results show score, accuracy, judgement counts, and best combo. Play again restarts the track; Library returns to your collection.

Perfect hits receive 1,000 points, Good hits 500, and misses zero. Accuracy weights those judgements as 100%, 50%, and 0%. Timing windows are ±45 ms for Perfect and ±110 ms for Good.

The highway fills the available gameplay height. The panel on the right holds song information, Pause/Resume, score, combo, accuracy, progress/time, Library and playlist advancement. Its controls scroll independently in short windows.

While playing, choose **Auto-hide** (the unpin icon above the navbar logo) to slide the navbar out of view. Move the mouse into the leftmost approximately 60 pixels to reveal it; move away to collapse it again. Choose **Pin navigation** to keep it visible. The **Show navigation** button also opens it with touch or keyboard and focuses the pin control. The choice saves in local settings.json. Navigation is fully visible outside gameplay; pinning does not restart the song.

Long notes have a connected head and tail. Press at the head and keep the keyboard key, MIDI note, or finger down until the tail reaches the lime line. A completed hold earns one judgement using the head's timing; releasing more than 110 ms before the tail is a miss and breaks the combo. Moving a finger or mouse outside the lane keeps the hold until release. Touch cancellation or unplugging a held MIDI input releases it. After pausing, resume and re-hold within 250 ms if you released the input while paused.

## Import music

Choose Import music and select one or several audio files. The app decodes audio locally, detects transients and rhythm, estimates tempo, and creates all four maps. Supported formats depend on the installed audio decoder; WAV, MP3, Ogg, FLAC, and M4A can be selected. A specific codec may need conversion to WAV if decoding fails.

The analyzer favors clear attacks relative to the surrounding sound, so quieter beats can matter too. Higher levels add selected two-note tap chords (and occasional three-note Pro chords). Beginner remains single-note. Extra taps are sparse while you hold a long note, increasing with difficulty. Automatic maps are a starting point; different musical styles still benefit from manual review. Existing maps stay unchanged. For an imported song, **Regenerate note maps…** in the right inspector offers an explicit replacement of all four maps, preserving metadata, lyrics and score history; custom maps are replaced only after confirmation.

Library rows show album, year, track, length, BPM, sample rate, bitrate and your best score in separate columns; title and artist stay together. Click column labels to sort, and click again to reverse. Sort preference saves on this device. The song list scrolls independently while the right inspector and **Play track** stay available. Narrow windows allow horizontal scrolling through metadata.

Tracks must be 3 seconds to 30 minutes long and no larger than 100 MB. Silence or recordings without detectable attacks can be rejected. The tempo estimate can have half/double-time ambiguity, and dense or changing-tempo music can produce imperfect maps. Sustained energy can generate holds in all four difficulty maps; short attacks stay taps. This is a heuristic, so review maps by listening and playing.

Existing tap-only maps stay stable. Select an older track and choose **Add hold notes to maps** to reanalyze its local audio for all four difficulties. Practice tracks use the updated practice maps. Previous results remain in session history and existing server leaderboards retain their original chart hashes; updated maps use separate boards. Export JSON before upgrading if you want to restore the original maps later. Reimporting identical audio alone does not update existing maps.

Search matches track titles and artists. The heart marks a favorite; Favorites narrows the library. Reimporting identical audio does not create a duplicate.

Imports also read available artist, title, track number, year, album, embedded album art, duration, sample rate, and bitrate. Tags come from ID3 or the file's supported tagging format; technical values come from its audio headers. Missing title falls back to the filename. Unsupported or missing tags do not prevent a playable import. Embedded raster artwork is resized to a local thumbnail; unusually large or unsupported pictures can be skipped.

The library row shows album/year/track number, sample rate and bitrate, and **Your best** for the selected difficulty and exact current chart. Best scores use this device's saved sessions; an old map's score does not carry over after a map upgrade. A dash means no matching run. Search also matches album and year.

Select a track and choose **Edit metadata** to fill in or correct these fields. **Browse album art** selects a PNG/JPEG/WebP cover; Remove album art restores the theme/default fallback. **Read file tags** reads an existing import's original audio into the editor, including imports created before metadata support. Review and choose Save metadata, or Cancel to discard the draft. This edits local library JSON and leaves original audio bytes, audio identity, note maps, and scores intact. The editable length is display metadata; playback and scoring always use decoded audio length. Album art appears in library/playlist covers and the gameplay header, with theme art used when a song has no cover.

## Timed lyrics

Select a song in Library, choose **Edit metadata**, then **Import lyrics** under Timed lyrics. Select a UTF-8 `.lrc` or `.srt` file and choose **Save metadata**. **Replace lyrics** changes the draft file, **Remove lyrics** clears it, and Cancel discards those changes. Each song keeps its own parsed lyrics in local library.json and JSON backups; lyrics are never sent to the server.

Audio imports also read ID3 synced lyrics (SYLT). If usable synced lyrics are absent, unsynced lyrics (USLT) receive evenly spaced line timestamps over the song; these are estimates, not vocal recognition. Embedded LRC timestamps are retained when valid. **Read file tags** can fill missing lyrics on older imports without replacing existing lyrics. Use the Library Manager lyric editor to refine estimated timings.

LRC accepts `[mm:ss]`, fractional seconds, repeated timestamps, common metadata headers and a millisecond `[offset:...]`. A positive LRC offset brings lines forward; an empty timestamped line ends the previous phrase for an instrumental break. SRT accepts numbered or unnumbered `hh:mm:ss,mmm --> hh:mm:ss,mmm` cues and multiline text. SRT end times clear the highlight during gaps. Files are limited to 1 MB, 5,000 timed lines and 1,000 characters per line. Invalid imports leave the existing draft intact. This is line timing; word-level karaoke tags are not interpreted.

Lyrics appear to the left of the highway. Upcoming lines arrive from above and move downward, with the current line highlighted in the middle. Timing follows song playback, including count-in, pause/resume and retry; input calibration does not shift the lyrics. Long lines are shortened visually to fit their row. Songs without lyrics use the space for gameplay.

## Library Manager

**Library manager** buttons in Library, Playlists and the metadata editor open the separate LANES Library Manager. The titlebar **Library** menu and right-click menus also offer it, including note-map and lyric shortcuts for a song. LANES detects its Windows installation. If missing, it asks whether to download and install it; **Install and open** verifies the download and installs quietly, while **Cancel** leaves it uninstalled. A configured server with the manager release files is required to download it. In a browser, the buttons open the corresponding web manager instead. **Server library on web** opens the shared catalog workspace, where server changes require an administrator account.

The desktop manager reads the current game library into its own workspace. To return edits, choose **Export LANES JSON** in the manager and **Settings → Import JSON** in LANES. Export a current game backup first. Audio stays local; keep the media folder. The manager does not automatically overwrite a running game's JSON.

## Playlists

Open Playlists, choose New playlist, enter a name, and add tracks from the library. Drag songs to reorder them, or use the up/down arrows; X removes a song from that playlist. Playlist cards can also be dragged or reordered with their arrows. **Play difficulty** selects the saved difficulty for the session. Play playlist starts the first track, and Next track advances through the selected playlist. Right-click a song or playlist for playback, ordering, removal and manager actions. **Delete** asks you to confirm removing the playlist; its songs stay in your library. In Library, right-click a song and choose **Add to playlist…** to add it to an existing or new playlist. All playlist data stays local.

## Keyboard and MIDI

In Settings, click a keyboard mapping and press its replacement key. Escape cancels; learning expires after ten seconds. Each lane needs a unique key. Letters, numbers, space, arrows, and the listed punctuation keys are supported.

Connect your controller, choose Connect MIDI, then select a device and channel. All devices and **All channels** are the defaults. Click a MIDI mapping and play a note to learn it. Learning and gameplay honor the selected device and channel. Note-off and zero-velocity messages do not trigger hits. The default MIDI notes are 60, 62, 64, 65, and 67. Once MIDI is enabled, the app reconnects on the next launch. Keyboard input remains available.

If access is denied, a **MIDI device access is blocked** notice stays visible with **Open device access settings** and **Try MIDI again** buttons. In the desktop app, the settings button opens the **Allow LANES to access MIDI devices** checkbox. Turn it on and retry. This preference saves in local `settings.json`; turning it off closes active MIDI inputs. Existing installations retain their enabled access policy.

In a browser, the button shows the site-permission steps. Use the site information button beside the address bar → Site settings → MIDI devices → Allow for the current site, then retry. Chrome and Edge also get a **Copy settings address** button; paste that address into a new tab to reach their MIDI settings. Web pages cannot directly open protected browser settings. Organization policy or an embedded page's permissions policy may require administrator help. A Web MIDI denial does not by itself identify a Windows privacy switch that needs changing.

## Calibrate timing

Use your normal headphones or speakers and controller. In Settings, start calibration, wait for the count-in, and tap any mapped key, mapped MIDI note, Space, or the calibration lane at each metronome click. Notes descend to the line at 120 BPM.

The estimate changes as samples arrive and filters inconsistent outliers. With at least eight valid taps, the offset saves automatically when the 16-second metronome session finishes. Apply offset saves it earlier. Repeat if the sample timing was inconsistent. Positive offsets compensate for late input; manual adjustment is limited to ±250 ms. Volume and note speed also save locally.

**Settings → Audio & gameplay → Lane length** ranges from 60% to 300%, with a live preview. Up to 100%, lanes remain flat. Above 100%, the longer highway tilts back to fit the screen: distant notes and lane widths shrink while the lower edge stays full width. This changes look-ahead distance, not the musical clock or scoring windows. Lane length saves locally in settings.json.

## Customize your profile

Open Profile to set your display name and three independent images. **Application background** fills the entire application behind its readable controls, including gameplay. **Lane texture** decorates only the highway. **Theme artwork** replaces the library banner and track-cover backgrounds, including the selected track's large cover; lettering stays readable above it. Upload PNG, JPEG, or WebP images, up to 5 MB each and between 16 and 4096 pixels per side. Each image has its own Use default control.

Theme artwork applies to covers without album art. Large theme images now use temporary image URLs so they render in the library as well as the profile preview, without restarting. Lane artwork uses the same perspective transformation in previews and gameplay, rather than clipping a flat image.

**Upload picture** beside your profile identity selects a custom profile picture for that page and the sidebar account icon. **Remove picture** restores the initial. Pictures and album covers accept the same raster types and source limits, and are resized to at most 512 pixels on their longest side. The profile picture saves locally and is included in Sync profile/Load online profile.

Images apply locally immediately. To upload them to your organization profile, configure the server, Sign in with SSO, and choose Sync profile. Load online profile downloads the saved look to this device and replaces the local display name and artwork. It does not import another computer's library or timing settings.

## Online profiles and leaderboards

Your operator supplies the API base URL, such as `https://lanes.example.com/api` or a URL ending in `/lanes/public/api`. Save it in Settings, then use Sign in with SSO from Profile. Google identifies your account; LANES stores player/admin access in its database. Desktop sign-in opens your system browser and returns to LANES; the confirmation page tells you when you can close it. On an updated server, the last account reconnects automatically after restarting. Initial sign-in may request permission to remember access. Explicit Sign out, revoked authorization or an expired remembered device requires a fresh sign-in. A remembered device expires after 90 days without renewal. When temporarily offline, **Continue as…** retries the remembered account without opening a browser. Loading online artwork remains an explicit action.

The operator manages LANES access and administrator assignments on the service. Google account/profile data does not grant administrator rights. Sign out ends the LANES session while your Google browser session may remain active.

Players see a small **server songs available** button in the sidebar and a lime dot on the titlebar **Library** menu when published songs are missing locally. Open the button, or choose **Library → Sync server library…**, to review the list. Every missing song starts checked; uncheck songs or use the select-all checkbox, then choose **Sync from server**. LANES downloads verified audio with the published metadata, covers, lyrics and four note maps. Successful downloads remain available if another selected song fails; retry the rest. Different local maps are offered unchecked and only replaced if explicitly selected.

Untouched server downloads follow newer published revisions. When an administrator removes a song, their keep/remove-downloads choice applies only to unchanged managed copies. Your own imports, edited songs and score history remain. Favorites do not make a managed copy independent; reimporting the original audio does. Failed refreshes never imply a server removal. Restored songs become available again. The manager's shared catalog is also visible to players; publication/removal controls require an administrator.

Finished runs save locally first. While signed in, eligible scores upload automatically and the results screen shows their status. Temporary failures stay queued in local history and retry when the same account/server reconnects or on the next retry interval, including after restart. Private, removed or changed maps remain local with an explanation. Scores played anonymously are not automatically assigned to a later account; **Sync score** offers a manual submission. A queued score cannot transfer between accounts. Retries do not duplicate a run. Profile statistics on the server aggregate submitted runs. The profile's session counters describe this device's recent local history (up to 2,000 runs).

Leaderboards list active server songs, including songs you have not downloaded. Each board compares the current published map and difficulty, with one best score per player. Private maps and older published maps remain playable and retain local results, but cannot submit to the current board. These are community submissions, not verified competitive scores. No invented scores are displayed when offline or when a board is empty. A server connection and sign-in are required.

## Local files and backups

The installed app stores `settings.json`, `library.json`, `playlists.json`, `profile.json`, `runs.json` and server-download ownership in `catalog.json` under Electron's user-data directory (normally `%APPDATA%\LANES`). Original imported/downloaded audio is copied into its `media/` folder using content hashes. Installed application files are separate. Mutable JSON writes keep a `.bak` copy of the previous file. Game exports include download ownership; imports from older tools without that information are treated as personal copies.

Settings → Export JSON downloads metadata, playlists, preferences, artwork, and recent results in format version 1. Audio is excluded. Import JSON replaces those local records after validation. Export a backup before importing. To move the library to another machine, keep the local media folder too, or reimport the same audio files.

The browser preview stores JSON in localStorage and audio blobs in IndexedDB. Clearing browser site data removes that preview's collection. The preview does not read the desktop's files.

Remembered desktop login uses a separate Windows-protected `account.enc` file, outside the JSON stores and exports. Moving a JSON backup does not sign another computer in. Browser login uses HttpOnly cookies. Sign out clears the local remembered login even when offline; reconnect and sign out while online to revoke that device on the server as well.

## Troubleshooting

- Missing audio: restore the media folder or reimport the same file.
- Import failed: try a supported codec, a shorter file, or a recording with clearer transients.
- MIDI not responding: reconnect the controller, choose Connect MIDI, and check input device, channel, and note mappings.
- Poor timing: recalibrate after changing sound devices, Bluetooth connections, or controllers.
- Local data cannot open: original files are preserved. Restore the affected JSON from its `.bak` file or a known-good export.
- Online error: check the API URL, sign in again, and ask the operator to check PHP extensions, migrations, Google configuration and database access roles.
