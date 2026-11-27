const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const sharp = require("sharp");
const crypto = require("node:crypto");
const { toneWav } = require("./fixtures/audio.cjs");
(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "lanes-desktop-"));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  const errors = [];
  try {
    app = await _electron.launch({
      executablePath: path.resolve(
        process.env.LANES_TEST_EXECUTABLE || "dist/LANES-win32-x64/LANES.exe",
      ),
      args: [`--user-data-dir=${temp}`],
      env,
      timeout: 30000,
    });
    const p = await app.firstWindow();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await p.getByRole("heading", { name: "Your library" }).waitFor();
    assert.equal(await p.evaluate(() => typeof window.require), "undefined");
    assert.equal(await p.evaluate(() => Boolean(window.lanes)), true);
    const button = (name) => p.getByRole("button", { name, exact: true });
    const waitStore = async (name, predicate) => {
      let last;
      // Large artwork decoding can contend with installer compression in CI.
      for (let i = 0; i < 400; i++) {
        const value = await p.evaluate((name) => window.lanes.read(name), name);
        last = value;
        if (value && predicate(value)) return;
        await p.waitForTimeout(50);
      }
      const lengths =
        name === "profile"
          ? Object.fromEntries(
              ["background", "laneSkin", "theme", "avatar"].map((k) => [
                k,
                last?.[k]?.length,
              ]),
            )
          : last;
      const notices = await p.locator(".toast").allTextContents();
      throw Error(
        `Timed out waiting for ${name}.json: ${JSON.stringify(lengths)}; ${notices.join("; ")}`,
      );
    };
    await button("Settings").click();
    await p.getByRole("spinbutton", { name: "Timing offset (ms)" }).fill("42");
    await p
      .getByRole("slider", { name: "Lane length", exact: true })
      .press("End");
    await waitStore("settings", (s) => s.offsetMs === 42 && s.laneLength === 3);
    const saved = JSON.parse(
      await fs.readFile(path.join(temp, "settings.json"), "utf8"),
    );
    assert.equal(saved.offsetMs, 42);
    assert.equal(saved.laneLength, 3);
    await assert.rejects(() =>
      p.evaluate(() => window.lanes.read("../escape")),
    );
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-desktop.png"),
      fullPage: true,
    });
    await button("Profile").click();
    for (const label of [
      "Upload background",
      "Upload lane texture",
      "Upload theme",
      "Upload profile picture",
    ])
      await p
        .getByLabel(label, { exact: true })
        .setInputFiles(path.resolve("public/art/aurora.webp"));
    const largeTheme = await sharp(crypto.randomBytes(900 * 650 * 3), {
      raw: { width: 900, height: 650, channels: 3 },
    })
      .png()
      .toBuffer();
    await p.getByLabel("Upload theme", { exact: true }).setInputFiles({
      name: "large-theme.png",
      mimeType: "image/png",
      buffer: largeTheme,
    });
    await waitStore(
      "profile",
      (p) =>
        p.background.length > 100 &&
        p.laneSkin.length > 100 &&
        p.theme.length > 2097152 &&
        p.avatar.length > 100,
    );
    const profile = JSON.parse(
      await fs.readFile(path.join(temp, "profile.json"), "utf8"),
    );
    assert.ok(
      profile.theme.startsWith("data:image/png"),
      profile.theme.slice(0, 65),
    );
    await button("Library").click();
    await p.waitForFunction(() =>
      getComputedStyle(
        document.querySelector(".flow-banner"),
      ).backgroundImage.includes("blob:"),
    );
    assert.equal(
      await p.evaluate(async () => {
        const src = getComputedStyle(
            document.querySelector(".flow-banner"),
          ).backgroundImage.slice(5, -2),
          image = new Image();
        await new Promise((r, j) => {
          image.onload = r;
          image.onerror = j;
          image.src = src;
        });
        return image.naturalWidth;
      }),
      900,
    );
    const cover = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "#2468a9" },
    })
      .png()
      .toBuffer();
    await p.getByLabel("Import music files", { exact: true }).setInputFiles({
      name: "native-tags.wav",
      mimeType: "audio/wav",
      buffer: toneWav({ cover }),
    });
    await button("Select Tagged Current").waitFor({ timeout: 30000 });
    await waitStore("library", (p) =>
      p.tracks.some(
        (t) =>
          t.title === "Tagged Current" &&
          t.metadata.albumArt.length > 100 &&
          t.metadata.sampleRate === 44100,
      ),
    );
    assert.equal(await p.locator(".track-detail .album-cover img").count(), 1);
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-desktop-metadata.png"),
    });
    await button("Select Glass Current").click();
    await button("Edit metadata").click();
    await p.getByLabel("Import timed lyrics").setInputFiles({
      name: "native.lrc",
      mimeType: "text/plain",
      buffer: Buffer.from("[00:01]Native lyric line\n[00:09]Next phrase"),
    });
    await p.getByText("native.lrc · 2 timed lines", { exact: true }).waitFor();
    await button("Save metadata").click();
    await waitStore(
      "library",
      (s) =>
        s.tracks.find((t) => t.id === "demo-glass")?.lyrics?.fileName ===
        "native.lrc",
    );
    await button("Beginner").click();
    await button("Play track").click();
    await p.locator(".game-stats").waitFor();
    await p.waitForFunction(
      () =>
        window.render_game_to_text &&
        JSON.parse(window.render_game_to_text()).time > 2.02,
    );
    await p.keyboard.down("d");
    await p.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).holds.length === 1,
    );
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-desktop-hold.png"),
    });
    await p.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).time > 2.85,
    );
    await p.keyboard.up("d");
    assert.ok(
      (await p.evaluate(() => JSON.parse(window.render_game_to_text()))).score >
        0,
    );
    await button("Pause").click();
    await button("Resume").waitFor();
    await p
      .locator(".lyric-line.current")
      .filter({ hasText: "Native lyric line" })
      .waitFor();
    const beforePin = await p.evaluate(() =>
      JSON.parse(window.render_game_to_text()),
    );
    await button("Unpin navigation").click();
    await p.mouse.move(1300, 600);
    await waitStore("settings", (s) => s.playNavPinned === false);
    await p.waitForTimeout(250);
    assert.equal(
      (await p.evaluate(() => JSON.parse(window.render_game_to_text()))).time,
      beforePin.time,
    );
    assert.ok(
      (await p.locator(".highway-container").boundingBox()).height > 850,
    );
    await p.mouse.move(40, 400);
    await p.locator(".nav-open").waitFor();
    await button("Pin navigation").waitFor();
    await p.mouse.move(1300, 600);
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-desktop-game.png"),
    });
    await app.close();
    app = null;
    const restarted = await _electron.launch({
      executablePath: path.resolve(
        process.env.LANES_TEST_EXECUTABLE || "dist/LANES-win32-x64/LANES.exe",
      ),
      args: [`--user-data-dir=${temp}`],
      env,
      timeout: 30000,
    });
    app = restarted;
    const next = await app.firstWindow();
    await next.getByRole("heading", { name: "Your library" }).waitFor();
    assert.equal(
      await next.evaluate(
        async () => (await window.lanes.read("settings")).offsetMs,
      ),
      42,
    );
    assert.equal(
      await next.evaluate(
        async () => (await window.lanes.read("settings")).laneLength,
      ),
      3,
    );
    assert.equal(
      await next.evaluate(
        async () => (await window.lanes.read("settings")).playNavPinned,
      ),
      false,
    );
    assert.equal(
      await next.evaluate(
        async () =>
          (await window.lanes.read("library")).tracks.find(
            (t) => t.id === "demo-glass",
          ).lyrics.fileName,
      ),
      "native.lrc",
    );
    assert.equal(
      JSON.parse(
        await fs.readFile(path.join(temp, "library.json"), "utf8"),
      ).tracks.find((t) => t.id === "demo-glass").lyrics.cues[0].text,
      "Native lyric line",
    );
    assert.equal(
      await next.evaluate(
        async () => (await window.lanes.read("profile")).theme,
      ),
      profile.theme,
    );
    assert.equal(
      await next.evaluate(
        async () => (await window.lanes.read("profile")).avatar,
      ),
      profile.avatar,
    );
    assert.equal(
      await next.locator(".player-profile .small-avatar img").count(),
      1,
    );
    assert.equal(await next.locator(".album-cover img").count(), 1);
    assert.equal(
      await next.locator(".app.has-background.has-theme").count(),
      1,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS packaged Windows startup/preload/IPC; large theme actually decodes; metadata worker/ID3/art import; avatar/lyrics/navbar JSON restart persistence; full-height HUD, timed lyrics and navbar without audio reset; keyboard holds/perspective; CSP and clean console.",
    );
  } finally {
    if (app) await app.close();
    await fs.rm(temp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
