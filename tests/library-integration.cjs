// Browser plugin not available; regular Playwright exercises the complete rendered integration.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const os = require("node:os");
const { toneWav } = require("./fixtures/audio.cjs");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const base = process.env.LANES_TEST_URL || "http://127.0.0.1:5173";
    const api = `${base}/api`;
    await p.goto(base);
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    const seed = await p.evaluate(async () => {
      const { defaults } = await import("/src/shared/model.ts");
      const { demoTracks } = await import("/src/core/demo.ts");
      return { settings: defaults, track: demoTracks[0] };
    });
    const bytes = Buffer.from(toneWav({ duration: 5 })),
      id = crypto.createHash("sha256").update(bytes).digest("hex");
    const song = {
      ...seed.track,
      id,
      title: "Midnight Signal",
      artist: "Catalog Artist",
      duration: 5,
      metadata: {
        ...seed.track.metadata,
        album: "Shared Sessions",
        year: 2026,
      },
      charts: Object.fromEntries(
        ["beginner", "normal", "expert", "pro"].map((d) => [
          d,
          {
            version: 2,
            difficulty: d,
            notes: [
              { time: 1, lane: 0, duration: 1 },
              { time: 3, lane: 1 },
            ],
          },
        ]),
      ),
      lyrics: {
        version: 1,
        format: "lrc",
        fileName: "signal.lrc",
        cues: [{ start: 1, end: null, text: "Meet me in the rhythm" }],
      },
    };
    const second = { ...song, id: "demo-catalog", title: "Neon Archive" };
    let entries = [song, second].map((track) => ({
      track,
      revision: 1,
      deleted: false,
      removeDownloads: false,
      hasAudio: true,
      updatedAt: 1,
    }));
    let role = "player",
      audioRequests = 0,
      badAudio = false;
    const boardRequests = [];
    await p.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/auth/session")
        return route.fulfill({
          json: {
            user: { id: "fixture", displayName: "Catalog Player", role },
          },
        });
      if (url.pathname === "/api/catalog")
        return route.fulfill({ json: { schemaVersion: 1, entries, role } });
      if (
        url.pathname === `/api/catalog/${id}` ||
        url.pathname === "/api/catalog/demo-catalog"
      )
        return route.fulfill({
          json: {
            schemaVersion: 1,
            entry: entries.find((e) => url.pathname.endsWith(e.track.id)),
          },
        });
      if (url.pathname === `/api/catalog/${id}/audio`) {
        audioRequests++;
        return route.fulfill({
          contentType: "application/octet-stream",
          body: badAudio ? Buffer.from("bad") : bytes,
        });
      }
      if (url.pathname === "/api/leaderboards") {
        boardRequests.push(url.href);
        return route.fulfill({
          json: {
            entries: [
              {
                id: "row",
                displayName: "Fixture player",
                score: 2000,
                accuracy: 100,
              },
            ],
          },
        });
      }
      throw Error(`Unexpected API operation: ${url}`);
    });
    await p.evaluate(
      ({ settings, api }) =>
        localStorage.setItem(
          "lanes.settings",
          JSON.stringify({ ...settings, apiUrl: api }),
        ),
      { settings: seed.settings, api },
    );
    await p.reload();
    const notice = p.getByRole("button", { name: "2 server songs available" });
    await notice.waitFor();
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-server-notice.png"),
    });
    await notice.click();
    const modal = p.getByRole("dialog", { name: "Sync server library" });
    await modal.waitFor();
    assert.equal(
      await modal.getByRole("checkbox", { checked: true }).count(),
      3,
    );
    await modal.getByLabel("Sync Neon Archive", { exact: true }).uncheck();
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-server-sync.png"),
    });
    await modal
      .getByRole("button", { name: "Sync from server", exact: true })
      .click();
    await p
      .getByRole("status")
      .filter({ hasText: "Selected songs are ready" })
      .waitFor();
    const stored = await p.evaluate(() => ({
      library: JSON.parse(localStorage.getItem("lanes.library")),
      catalog: JSON.parse(localStorage.getItem("lanes.catalog")),
    }));
    assert.equal(
      stored.library.tracks.find((t) => t.id === id).lyrics.fileName,
      "signal.lrc",
    );
    assert.equal(stored.catalog.entries.find((e) => e.id === id).owned, true);
    assert.equal(audioRequests, 1);
    assert.equal(
      stored.library.tracks.some((t) => t.id === second.id),
      false,
    );
    await modal.getByRole("button", { name: "Close", exact: true }).click();
    await p.getByRole("button", { name: "Leaderboards", exact: true }).click();
    const select = p.getByLabel("Leaderboard track", { exact: true });
    assert.deepEqual(await select.locator("option").allTextContents(), [
      song.title,
      second.title,
    ]);
    await p.getByText("Fixture player", { exact: true }).waitFor();
    assert.equal(
      boardRequests.some((url) => url.includes("chartHash=")),
      false,
    );
    await select.selectOption(second.id);
    await p.getByText("Fixture player", { exact: true }).waitFor();
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-catalog-leaderboards.png"),
    });
    await p.getByRole("button", { name: "Library", exact: true }).click();
    await p
      .getByRole("button", { name: `Select ${song.title}`, exact: true })
      .click();
    await p.getByRole("button", { name: "Edit metadata", exact: true }).click();
    assert.equal(
      await p
        .getByRole("form", { name: "Song metadata editor" })
        .getByRole("button", { name: "Library manager", exact: true })
        .count(),
      1,
    );
    await p.getByRole("button", { name: "Cancel", exact: true }).click();
    await p
      .locator(`[data-manager-track="${id}"].track-row`)
      .click({ button: "right" });
    const context = p.getByRole("menu", { name: "Library context actions" });
    await context
      .getByRole("menuitem", { name: "Edit note maps in manager", exact: true })
      .waitFor();
    const popup = p.waitForEvent("popup");
    await context
      .getByRole("menuitem", { name: "Server library on web", exact: true })
      .click();
    const web = await popup;
    assert.equal(web.url(), `${base}/manager/?page=server`);
    await web.close();
    await p.getByLabel("Library menu", { exact: true }).click();
    await p
      .getByRole("menuitem", { name: "Sync server library…", exact: true })
      .click();
    await modal.waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-server-sync-mobile.png"),
    });
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await p.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    await p.setViewportSize({ width: 1440, height: 950 });
    // An untouched managed copy follows an explicit remove-downloads tombstone.
    entries = entries.map((e) =>
      e.track.id === id
        ? { ...e, revision: 2, deleted: true, removeDownloads: true }
        : e,
    );
    await p.reload();
    await p.waitForFunction(
      (id) =>
        !JSON.parse(localStorage.getItem("lanes.library")).tracks.some(
          (t) => t.id === id,
        ),
      id,
    );
    for (let attempt = 0; attempt < 100; attempt++) {
      const absent = await p.evaluate(async (id) => {
        const db = await new Promise((resolve) => {
          const r = indexedDB.open("lanes.audio", 1);
          r.onsuccess = () => resolve(r.result);
        });
        const result = await new Promise((resolve) => {
          const r = db.transaction("files").objectStore("files").get(id);
          r.onsuccess = () => resolve(!r.result);
        });
        db.close();
        return result;
      }, id);
      if (absent) break;
      if (attempt === 99)
        throw Error("Managed audio was not removed after tombstone.");
      await p.waitForTimeout(25);
    }
    // Restore it, then exercise hash failure and retry without creating a partial song record.
    entries = entries.map((e) => ({
      ...e,
      revision: 3,
      deleted: false,
      removeDownloads: false,
    }));
    await p.reload();
    await p.getByRole("button", { name: "2 server songs available" }).click();
    await modal.getByLabel("Sync Neon Archive", { exact: true }).uncheck();
    badAudio = true;
    await modal
      .getByRole("button", { name: "Sync from server", exact: true })
      .click();
    await modal
      .getByRole("alert")
      .filter({ hasText: "checksum mismatch" })
      .waitFor();
    assert.equal(
      await p.evaluate(
        (id) =>
          JSON.parse(localStorage.getItem("lanes.library")).tracks.some(
            (t) => t.id === id,
          ),
        id,
      ),
      false,
    );
    badAudio = false;
    await modal
      .getByRole("button", { name: "Sync from server", exact: true })
      .click();
    await p
      .getByRole("status")
      .filter({ hasText: "Selected songs are ready" })
      .waitFor();
    await modal.getByRole("button", { name: "Close", exact: true }).click();
    await p
      .getByRole("button", { name: `Select ${song.title}`, exact: true })
      .click();
    await p.getByRole("button", { name: "Edit metadata", exact: true }).click();
    await p.getByLabel("Song title", { exact: true }).fill("My personal title");
    await p.getByRole("button", { name: "Save metadata", exact: true }).click();
    entries = entries.map((e) =>
      e.track.id === id
        ? { ...e, revision: 4, deleted: true, removeDownloads: true }
        : e,
    );
    await p.reload();
    await p
      .getByRole("button", { name: "Select My personal title", exact: true })
      .waitFor();
    role = "admin";
    await p.reload();
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    assert.equal(await p.locator(".server-song-notice").count(), 0);
    const exchange = await p.evaluate(async () => {
      const { defaults, fallbackProfile } =
        await import("/src/shared/model.ts");
      return {
        schemaVersion: 1,
        settings:
          JSON.parse(localStorage.getItem("lanes.settings")) || defaults,
        library: JSON.parse(localStorage.getItem("lanes.library")),
        playlists: { schemaVersion: 1, playlists: [] },
        profile: fallbackProfile,
        runs: { schemaVersion: 1, runs: [] },
      };
    });
    await p.getByRole("button", { name: "Settings", exact: true }).click();
    const chooser = p.waitForEvent("filechooser");
    await p.getByRole("button", { name: "Import JSON", exact: true }).click();
    await (
      await chooser
    ).setFiles({
      name: "manager-export.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(exchange)),
    });
    await p
      .getByRole("status")
      .filter({ hasText: "Local JSON backup imported" })
      .waitFor();
    assert.equal(
      await p.evaluate(
        () => JSON.parse(localStorage.getItem("lanes.catalog")).entries.length,
      ),
      0,
    );
    await p
      .getByRole("button", { name: "Select My personal title", exact: true })
      .waitFor();
    assert.equal(await p.locator("vite-error-overlay").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Library integration passed: catalog notice/modal selection, verified downloads/retry/removals/restoration/drafts, canonical boards, manager entry points/web links, desktop/mobile and clean console.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
