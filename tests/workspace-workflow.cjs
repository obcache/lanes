// Browser plugin unavailable in this session; use regular Playwright against Vite.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");
const { toneWav } = require("./fixtures/audio.cjs");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1586, height: 992 } }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const url = process.env.LANES_TEST_URL || "http://127.0.0.1:5173";
    await p.goto(url);
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    const fixture = await p.evaluate(async () => {
      const { demoTracks } = await import("/src/core/demo.ts"),
        { defaults } = await import("/src/shared/model.ts");
      const tracks = Array.from({ length: 80 }, (_, i) => ({
        ...demoTracks[0],
        id: `demo-row${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + (i % 26))}`,
        title: `Track ${String(i + 1).padStart(2, "0")}`,
        artist: `Artist ${i % 7}`,
        duration: 5,
        metadata: {
          ...demoTracks[0].metadata,
          album: `Album ${i % 8}`,
          trackNumber: String(i + 1),
          year: 1990 + (i % 30),
        },
        charts: Object.fromEntries(
          ["beginner", "normal", "expert", "pro"].map((d) => [
            d,
            {
              version: 2,
              difficulty: d,
              notes: [
                { time: 0.5, lane: 0 },
                { time: 1, lane: 1 },
                { time: 2, lane: 2 },
              ],
            },
          ]),
        ),
      }));
      const playlists = [
        {
          id: crypto.randomUUID(),
          name: "Morning",
          trackIds: tracks.slice(0, 3).map((t) => t.id),
        },
        { id: crypto.randomUUID(), name: "Evening", trackIds: [] },
      ];
      localStorage.setItem(
        "lanes.library",
        JSON.stringify({ schemaVersion: 1, tracks }),
      );
      localStorage.setItem(
        "lanes.playlists",
        JSON.stringify({ schemaVersion: 1, playlists }),
      );
      localStorage.setItem(
        "lanes.settings",
        JSON.stringify({ ...defaults, apiUrl: location.origin + "/api" }),
      );
      return { tracks, playlists };
    });
    let connected = true,
      failScore = false,
      uploads = 0;
    const user = {
      id: "fixture",
      displayName: "Returning Player",
      role: "player",
    };
    await p.route("**/api/**", async (route) => {
      const r = route.request(),
        path = new URL(r.url()).pathname;
      if (path === "/api/auth/session" || path === "/api/auth/refresh")
        return route.fulfill({
          status: connected ? 200 : 401,
          json: connected ? { user } : { error: "Signed out" },
        });
      if (path === "/api/auth/logout") {
        connected = false;
        return route.fulfill({ json: { ok: true } });
      }
      if (path === "/api/catalog")
        return route.fulfill({
          json: {
            schemaVersion: 1,
            role: "player",
            entries: [
              {
                track: {
                  ...fixture.tracks[0],
                  id: "demo-new",
                  title: "New server song",
                },
                revision: 1,
                hasAudio: true,
                deleted: false,
                removeDownloads: false,
                updatedAt: 1,
              },
            ],
          },
        });
      if (path === "/api/charts") return route.fulfill({ json: { ok: true } });
      if (path === "/api/runs") {
        uploads++;
        assert.equal(r.postDataJSON().expectedUserId, user.id);
        return route.fulfill({
          status: failScore ? 503 : 200,
          json: failScore ? { error: "Try later" } : { ok: true },
        });
      }
      if (path === "/api/profile")
        return route.fulfill({
          json: {
            profile: {
              schemaVersion: 1,
              displayName: user.displayName,
              background: "",
              laneSkin: "",
              theme: "",
              avatar: "",
            },
          },
        });
      return route.fulfill({ json: { entries: [] } });
    });
    await p.reload();
    await p.locator(".track-row").nth(79).waitFor();
    const b = (name) => p.getByRole("button", { name, exact: true });
    const saved = (key) =>
      p.evaluate(
        (key) => JSON.parse(localStorage.getItem(`lanes.${key}`)),
        key,
      );
    const check = async (fn) => {
      for (let i = 0; i < 100; i++) {
        if (await fn()) return;
        await p.waitForTimeout(50);
      }
      assert.fail("Expected persisted state");
    };
    await p.getByRole("img", { name: "1 server songs not synced" }).waitFor();
    const initial = await p.locator(".track-launch-controls").boundingBox();
    await p
      .locator(".library-main")
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    await b("Select Track 80").click();
    const pinned = await p.locator(".track-launch-controls").boundingBox();
    assert.ok(
      Math.abs(initial.y - pinned.y) < 2 && pinned.y + pinned.height < 992,
    );
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-workspace-pinned.png"),
    });
    await b("Select Track 80").click({ button: "right" });
    await p.getByRole("menuitem", { name: "Add to playlist…" }).click();
    await p
      .getByRole("menuitem", { name: "New playlist with this song…" })
      .click();
    await p
      .getByRole("textbox", { name: "New playlist name" })
      .fill("Draft only");
    const expanded = await p
      .getByRole("menu", { name: "Library context actions" })
      .boundingBox();
    assert.ok(expanded.y >= 34 && expanded.y + expanded.height <= 992);
    await p.keyboard.press("Escape");
    await p.locator(".library-main").evaluate((el) => (el.scrollTop = 0));
    await b("Sort by Year").click();
    await b("Sort by Year").click();
    assert.equal(
      await p
        .locator(".track-row")
        .first()
        .locator('[role="cell"]')
        .nth(2)
        .textContent(),
      "2019",
    );
    await check(
      async () => (await saved("settings")).librarySortDirection === "desc",
    );
    await p.reload();
    await p.locator(".track-row").nth(79).waitFor();
    assert.equal((await saved("settings")).librarySort, "year");
    await p
      .locator(
        '[data-manager-track="' + fixture.tracks[3].id + '"] .track-select',
      )
      .click({ button: "right" });
    await p.getByRole("menuitem", { name: "Add to playlist…" }).click();
    await p.getByRole("menuitem", { name: "Morning" }).click();
    await check(
      async () => (await saved("playlists")).playlists[0].trackIds.length === 4,
    );
    await b("Playlists").click();
    await p.locator(".playlist-grid").waitFor();
    await p
      .locator(".playlist-difficulty")
      .getByRole("button", { name: "Pro", exact: true })
      .click();
    await check(async () => (await saved("settings")).difficulty === "pro");
    const rows = p.locator(".playlist-track");
    await rows.nth(0).dragTo(rows.nth(2));
    await check(
      async () =>
        (await saved("playlists")).playlists[0].trackIds[2] ===
        fixture.tracks[0].id,
    );
    await p
      .locator(".playlist-card")
      .nth(1)
      .dragTo(p.locator(".playlist-card").nth(0));
    await check(
      async () => (await saved("playlists")).playlists[0].name === "Evening",
    );
    await b("Move playlist Morning up").click();
    await check(
      async () => (await saved("playlists")).playlists[0].name === "Morning",
    );
    await rows.first().click({ button: "right" });
    await p.getByRole("menuitem", { name: "Move song down" }).click();
    await check(
      async () =>
        (await saved("playlists")).playlists[0].trackIds[1] ===
        fixture.tracks[1].id,
    );
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-workspace-playlists.png"),
    });
    await b("Delete playlist Morning").click();
    await b("Keep playlist").click();
    assert.equal((await saved("playlists")).playlists.length, 2);
    await b("Delete playlist Morning").click();
    await b("Delete playlist").click();
    await check(async () => (await saved("playlists")).playlists.length === 1);
    assert.equal((await saved("library")).tracks.length, 80);
    await b("Profile").click();
    await b("Account connected").waitFor();
    await b("Library").click();
    await p.locator('input[aria-label="Import music files"]').setInputFiles([
      {
        name: "Embedded.wav",
        mimeType: "audio/wav",
        buffer: toneWav({
          duration: 5,
          syncedLyrics: [
            [500, "In the rhythm"],
            [2500, "Keep it moving"],
          ],
          unsyncedLyrics: "Wrong\nTiming",
        }),
      },
    ]);
    await check(async () =>
      (await saved("library")).tracks.some((t) =>
        t.lyrics?.fileName.includes("SYLT"),
      ),
    );
    assert.equal(
      (await saved("library")).tracks.find((t) =>
        t.lyrics?.fileName.includes("SYLT"),
      ).lyrics.cues[0].start,
      0.5,
    );
    const original = (await saved("library")).tracks.find((t) =>
      t.lyrics?.fileName.includes("SYLT"),
    );
    await b("Regenerate note maps…").click();
    await b("Keep current maps").click();
    await b("Regenerate note maps…").click();
    await b("Regenerate four maps").click();
    await p
      .getByRole("status")
      .filter({ hasText: "Four maps regenerated" })
      .waitFor();
    const regenerated = (await saved("library")).tracks.find(
      (t) => t.id === original.id,
    );
    assert.deepEqual(regenerated.metadata, original.metadata);
    assert.deepEqual(regenerated.lyrics, original.lyrics);
    // Successful automatic upload, followed by a pending result recovered on restart.
    await b("Select Track 01").click();
    await p.locator(".play-button").click();
    await p.waitForFunction(
      () =>
        typeof window.advanceTime === "function" &&
        JSON.parse(window.render_game_to_text()).loading !== true,
    );
    await p.evaluate(() => window.advanceTime(8000));
    await p
      .getByText("Score synced automatically to the community leaderboard.", {
        exact: true,
      })
      .waitFor();
    assert.equal(uploads, 1);
    assert.equal((await saved("runs")).runs[0].online.state, "synced");
    await b("Back to library").click();
    failScore = true;
    const failedUpload = p.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/runs" &&
        response.status() === 503,
    );
    await p.locator(".play-button").click();
    await p.waitForFunction(() => typeof window.advanceTime === "function");
    await p.waitForTimeout(300);
    await p.evaluate(() => window.advanceTime(8000));
    await check(async () =>
      (await saved("runs")).runs.some((r) => r.online.state === "pending"),
    );
    await failedUpload;
    assert.equal(uploads, 2);
    failScore = false;
    await p.reload();
    await check(
      async () =>
        (await saved("runs")).runs.length === 2 &&
        (await saved("runs")).runs.every((r) => r.online.state === "synced"),
    );
    assert.equal(uploads, 3);
    await b("Profile").click();
    await b("Sign out").click();
    await b("Sign in with SSO").waitFor();
    await p.reload();
    await b("Profile").click();
    await b("Sign in with SSO").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Workspace workflow passed: pinned launch, sortable metadata/persistence, playlist difficulty/drag/order/delete/context, library add-to-playlist, ID3 lyrics, account restore/logout, automatic score sync and retry. Screenshots: " +
        path.join(os.tmpdir(), "lanes-workspace-{pinned,playlists}.png"),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
