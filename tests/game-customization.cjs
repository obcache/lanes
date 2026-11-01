const { chromium } = require("playwright");
const sharp = require("sharp");
const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 950 } }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await p.addInitScript(() => {
      const input = {
        id: "test",
        name: "Fixture MIDI",
        state: "connected",
        onmidimessage: null,
        close: async () => {},
      };
      const access = {
        inputs: new Map([["test", input]]),
        outputs: new Map(),
        sysexEnabled: false,
        onstatechange: null,
      };
      Object.defineProperty(navigator, "requestMIDIAccess", {
        value: async () => access,
      });
      window.testMidi = (...data) =>
        input.onmidimessage?.({ data: new Uint8Array(data) });
      window.testUnplug = () => {
        input.state = "disconnected";
        access.onstatechange?.({
          port: { type: "input", state: "disconnected", id: "test" },
        });
      };
    });
    const button = (name) => p.getByRole("button", { name, exact: true });
    const state = () =>
      p.evaluate(() => JSON.parse(window.render_game_to_text()));
    const advance = async (time) => {
      await p.evaluate(
        (t) =>
          window.advanceTime(
            (t - JSON.parse(window.render_game_to_text()).time) * 1000,
          ),
        time,
      );
      await p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
    };
    await p.goto(process.env.LANES_TEST_URL || "http://127.0.0.1:5173");
    assert.equal(await p.title(), "lanes — Your music. Your rhythm.");
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    await button("Profile").click();
    for (const [label, color] of [
      ["Upload background", "#154d78"],
      ["Upload lane texture", "#a73976"],
      ["Upload theme", "#bb6926"],
    ]) {
      const buffer = await sharp({
        create: { width: 320, height: 200, channels: 3, background: color },
      })
        .png()
        .toBuffer();
      await p
        .getByLabel(label, { exact: true })
        .setInputFiles({ name: label + ".png", mimeType: "image/png", buffer });
    }
    await p.waitForFunction(() =>
      ["background", "laneSkin", "theme"].every((k) =>
        JSON.parse(localStorage.getItem("lanes.profile"))[k].startsWith(
          "data:image/png",
        ),
      ),
    );
    await p.reload();
    await p.locator(".has-background.has-theme").waitFor();
    assert.equal(await p.locator(".appearance-item").count(), 3);
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-custom-profile.png"),
    });
    await p.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-custom-mobile.png"),
    });
    await p.setViewportSize({ width: 1440, height: 950 });
    await button("Settings").click();
    await p
      .getByRole("slider", { name: "Lane length", exact: true })
      .press("End");
    assert.equal(
      await p
        .getByRole("slider", { name: "Lane length", exact: true })
        .inputValue(),
      "3",
    );
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-custom-settings.png"),
    });
    await button("Library").click();
    const appearance = await p.evaluate(() => ({
      background: getComputedStyle(document.querySelector(".app"))
        .backgroundImage,
      banner: getComputedStyle(document.querySelector(".flow-banner"))
        .backgroundImage,
      cover: getComputedStyle(document.querySelector(".cover")).backgroundImage,
      themeUrl: getComputedStyle(document.querySelector(".app"))
        .getPropertyValue("--theme-image")
        .trim(),
      profile: JSON.parse(localStorage.getItem("lanes.profile")),
    }));
    assert.ok(appearance.background.includes(appearance.profile.background));
    assert.equal(appearance.banner, appearance.themeUrl);
    assert.equal(appearance.cover, appearance.themeUrl);
    assert.ok(!appearance.background.includes(appearance.profile.laneSkin));
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-custom-library.png"),
    });
    // Simulate a pre-hold library: updating is explicit and leaves other records intact.
    await button("Unfavorite Glass Current").click();
    await p.evaluate(() => {
      const lib = JSON.parse(localStorage.getItem("lanes.library"));
      for (const chart of Object.values(lib.tracks[0].charts)) {
        chart.version = 1;
        for (const n of chart.notes) delete n.duration;
      }
      localStorage.setItem("lanes.library", JSON.stringify(lib));
    });
    await p.reload();
    await button("Add hold notes to maps").click();
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("lanes.library")).tracks[0].charts.pro
          .version === 2,
    );
    assert.ok(
      await p.evaluate(() =>
        JSON.parse(
          localStorage.getItem("lanes.library"),
        ).tracks[0].charts.beginner.notes.some((n) => n.duration),
      ),
    );
    // Controlled chart uses the actual game/audio engine and real input listeners.
    await p.evaluate(() => {
      const lib = JSON.parse(localStorage.getItem("lanes.library")),
        t = lib.tracks[0];
      t.duration = 16;
      for (const [d, c] of Object.entries(t.charts))
        c.notes = [2, 4, 6, 8, 10, 12, 14].map((time, i) => ({
          time,
          lane: i % { beginner: 3, normal: 4, expert: 5, pro: 5 }[d],
          duration: 0.8,
        }));
      localStorage.setItem("lanes.library", JSON.stringify(lib));
      const settings = JSON.parse(localStorage.getItem("lanes.settings"));
      Object.assign(settings, {
        difficulty: "expert",
        offsetMs: 0,
        midiEnabled: true,
        lastPage: "library",
      });
      localStorage.setItem("lanes.settings", JSON.stringify(settings));
    });
    await p.reload();
    await button("Play track").click();
    await p.waitForFunction(
      () =>
        window.advanceTime && JSON.parse(window.render_game_to_text()).time < 0,
    );
    await advance(2);
    await p.keyboard.down("d");
    assert.equal((await state()).holds.length, 1);
    await advance(2.3);
    await p.keyboard.press("Escape");
    await p.keyboard.up("d");
    assert.equal((await state()).mode, "paused");
    await button("Resume").click();
    await button("Pause").waitFor();
    await p.keyboard.down("d");
    await advance(2.85);
    await p.keyboard.up("d");
    assert.ok(["perfect", "good"].includes((await state()).judgements[0]));
    await advance(4);
    await p.evaluate(() => window.testMidi(0x95, 62, 100));
    await advance(4.75);
    await p.evaluate(() => window.testMidi(0x95, 62, 0));
    assert.ok(["perfect", "good"].includes((await state()).judgements[1]));
    await advance(6);
    await p.evaluate(() => window.testMidi(0x90, 64, 100));
    await advance(6.3);
    await p.evaluate(() => window.testMidi(0x80, 64, 64));
    assert.equal((await state()).judgements[2], "miss");
    const canvas = p.locator("canvas"),
      rect = await canvas.boundingBox();
    const x = rect.x + rect.width * 0.7,
      y = rect.y + rect.height - 80;
    await advance(8);
    await p.mouse.move(x, y);
    await p.mouse.down();
    assert.equal((await state()).holds.length, 1);
    await p.mouse.move(rect.x + rect.width + 20, rect.y + rect.height + 20);
    await advance(8.85);
    await p.mouse.up();
    assert.ok(["perfect", "good"].includes((await state()).judgements[3]));
    const cdp = await p.context().newCDPSession(p);
    await advance(10);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: rect.x + rect.width * 0.9, y }],
    });
    assert.equal((await state()).holds.length, 1);
    await advance(10.3);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchCancel",
      touchPoints: [],
    });
    assert.equal((await state()).judgements[4], "miss");
    await advance(12);
    await p.evaluate(() => window.testMidi(0x90, 60, 100));
    await p.evaluate(() => window.testUnplug());
    assert.equal((await state()).judgements[5], "miss");
    await advance(13.6);
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-custom-game.png"),
    });
    await advance(14);
    await p.keyboard.down("f");
    await advance(14.85);
    await p.keyboard.up("f");
    assert.ok(["perfect", "good"].includes((await state()).judgements[6]));
    await advance(16.2);
    await p
      .getByRole("heading", { name: "Track complete.", exact: true })
      .waitFor();
    const run = await p.evaluate(() =>
      JSON.parse(localStorage.getItem("lanes.runs")).runs.at(-1),
    );
    assert.equal(run.total, 7);
    assert.equal(run.miss, 3);
    assert.ok(run.score >= 2000);
    assert.equal(await p.locator("vite-error-overlay").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS appearance separation/persistence; theme banner/covers; lane-length slider and projection; explicit chart upgrade; keyboard/MIDI/pointer holds, pause/re-grab, early release and unplug; result counts; desktop/mobile layout and clean console.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
