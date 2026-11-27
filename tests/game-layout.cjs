const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");

(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const button = (name) =>
      p.getByRole("button", { name, exact: true }).last();
    const state = () =>
      p.evaluate(() => JSON.parse(window.render_game_to_text()));
    const capture = (name) =>
      p.screenshot({ path: path.join(os.tmpdir(), `lanes-play-${name}.png`) });
    const lyrics =
      "[ar:Fixture]\n[00:01]Find the rhythm\n[00:03]Follow the light\n[00:05]Hold the moment\n[00:07]\n[00:09]And begin again";
    const file = (name, text) => ({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(text),
    });
    const advance = async (time) => {
      await p.evaluate(
        (t) =>
          window.advanceTime(
            (t - JSON.parse(window.render_game_to_text()).time) * 1000,
          ),
        time,
      );
      await p.waitForFunction(
        (text) =>
          document.querySelector(".lyric-line.current")?.textContent === text,
        time < 3
          ? "Find the rhythm"
          : time < 5
            ? "Follow the light"
            : time < 7
              ? "Hold the moment"
              : time < 9
                ? undefined
                : "And begin again",
      );
    };
    await p.goto(process.env.LANES_TEST_URL || "http://127.0.0.1:5173");
    assert.equal(await p.title(), "lanes — Your music. Your rhythm.");
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    await button("Edit metadata").click();
    await p
      .getByLabel("Import timed lyrics")
      .setInputFiles(file("rhythm.lrc", lyrics));
    await p.getByText("rhythm.lrc · 4 timed lines", { exact: true }).waitFor();
    await p
      .getByLabel("Import timed lyrics")
      .setInputFiles(file("bad.srt", "bad cue"));
    await p.getByRole("alert").filter({ hasText: "SRT cues" }).waitFor();
    assert.equal(
      await p.getByText("rhythm.lrc · 4 timed lines", { exact: true }).count(),
      1,
    );
    await button("Save metadata").click();
    const saved = await p.evaluate(
      () => JSON.parse(localStorage.getItem("lanes.library")).tracks[0],
    );
    assert.equal(saved.lyrics.cues[2].end, 7);
    const charts = JSON.stringify(saved.charts);
    await button("Edit metadata").click();
    await button("Remove lyrics").click();
    await button("Cancel").click();
    assert.equal(
      await p.evaluate(
        () =>
          JSON.parse(localStorage.getItem("lanes.library")).tracks[0].lyrics
            .fileName,
      ),
      "rhythm.lrc",
    );
    await button("Edit metadata").click();
    await p
      .getByLabel("Import timed lyrics")
      .setInputFiles(
        file(
          "replacement.srt",
          "1\n00:00:01,000 --> 00:00:02,500\nSubtitle line",
        ),
      );
    await p
      .getByText("replacement.srt · 1 timed lines", { exact: true })
      .waitFor();
    await button("Save metadata").click();
    await button("Play track").click();
    await p.waitForFunction(
      () => window.render_game_to_text && !document.querySelector(".loading"),
    );
    await p.evaluate(() =>
      window.advanceTime(
        (1.3 - JSON.parse(window.render_game_to_text()).time) * 1000,
      ),
    );
    await p
      .locator(".lyric-line.current")
      .filter({ hasText: "Subtitle line" })
      .waitFor();
    await p.evaluate(() => window.advanceTime(2000));
    await p.waitForFunction(
      () => !document.querySelector(".lyric-line.current"),
    );
    await button("Library").click();
    await button("Edit metadata").click();
    await p
      .getByLabel("Import timed lyrics")
      .setInputFiles(file("rhythm.lrc", lyrics));
    await p.getByText("rhythm.lrc · 4 timed lines", { exact: true }).waitFor();
    await button("Save metadata").click();
    await p.reload();
    await button("Play track").click();
    await p.waitForFunction(
      () => window.render_game_to_text && !document.querySelector(".loading"),
    );
    await advance(2);
    const road = await p.locator(".highway-container").boundingBox();
    const panel = await p.locator(".game-panel").boundingBox();
    const lyricBox = await p.locator(".lyrics-column").boundingBox();
    assert.ok(road.height > 850 && road.y < 50);
    assert.ok(
      panel.x >= road.x + road.width && lyricBox.x + lyricBox.width <= road.x,
    );
    assert.equal(await p.locator(".game-panel .game-stats").count(), 1);
    assert.equal(await p.locator(".game-panel progress").count(), 1);
    const first = await p
      .getByText("Find the rhythm", { exact: true })
      .boundingBox();
    assert.ok(
      Math.abs(
        first.y + first.height / 2 - (lyricBox.y + lyricBox.height / 2),
      ) < 2,
    );
    await advance(3.3);
    await p.waitForTimeout(320);
    const moved = await p
      .getByText("Find the rhythm", { exact: true })
      .boundingBox();
    assert.ok(moved.y > first.y, "old lyric moves down");
    await button("Pause").click();
    const paused = await state();
    await p.waitForTimeout(250);
    assert.equal((await state()).time, paused.time);
    assert.equal(
      await p.locator(".lyric-line.current").textContent(),
      "Follow the light",
    );
    await button("Unpin navigation").click();
    await p.mouse.move(1400, 700);
    await p.waitForTimeout(250);
    assert.ok(
      (await p.locator(".sidebar").boundingBox()).x +
        (await p.locator(".sidebar").boundingBox()).width <=
        1,
    );
    assert.equal(
      (await state()).time,
      paused.time,
      "pin setting must not reset song",
    );
    assert.deepEqual((await state()).judgements, paused.judgements);
    await p.mouse.move(40, 500);
    await p.locator(".nav-open").waitFor();
    await button("Pin navigation").click();
    await p.waitForFunction(() => !document.querySelector(".nav-auto-hide"));
    assert.equal((await state()).time, paused.time);
    await button("Unpin navigation").click();
    await p.mouse.move(1400, 700);
    await p.waitForTimeout(250);
    await button("Show navigation").focus();
    await p.keyboard.press("Enter");
    await button("Pin navigation").waitFor();
    assert.equal(
      await button("Pin navigation").evaluate(
        (e) => e === document.activeElement,
      ),
      true,
    );
    // Move focus and pointer outside, allowing the unpinned panel to collapse again.
    await button("Resume").focus();
    await p.mouse.move(1400, 700);
    await p.waitForFunction(() => !document.querySelector(".nav-open"));
    await capture("desktop");
    await button("Resume").click();
    await advance(6);
    assert.equal((await state()).lyrics.text, "Hold the moment");
    await advance(8);
    assert.equal((await state()).lyrics.active, false);
    await p.evaluate(() => window.advanceTime(60000));
    await p.getByRole("heading", { name: "Track complete." }).waitFor();
    await button("Play again").click();
    await p.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).time < 0,
    );
    assert.equal((await state()).lyrics.active, false);
    await advance(2);
    await button("Pause").click();
    for (const [width, height] of [
      [1024, 768],
      [900, 450],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(250);
      const b = await p.locator(".highway-container").boundingBox();
      assert.ok(b.height > height - 110 && b.width > 70);
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      await capture(String(width));
      if (height === 450) {
        assert.ok(
          await p
            .locator(".game-panel")
            .evaluate((e) => e.scrollHeight > e.clientHeight),
        );
        await p.locator(".game-panel").evaluate((e) => {
          e.scrollTop = e.scrollHeight;
        });
        await p
          .getByText(
            "Hit at the lime line. Hold long notes until the tail. Esc to pause.",
            { exact: true },
          )
          .scrollIntoViewIfNeeded();
      }
    }
    await p.setViewportSize({ width: 1440, height: 950 });
    await button("Library").click();
    await p.locator(".sidebar:not([inert])").waitFor();
    assert.equal(await p.locator(".nav-auto-hide").count(), 0);
    await p.reload();
    await button("Play track").click();
    await p.locator(".nav-auto-hide").waitFor();
    assert.equal(
      await p.evaluate(
        () => JSON.parse(localStorage.getItem("lanes.settings")).playNavPinned,
      ),
      false,
    );
    await button("Library").click();
    await button("Edit metadata").click();
    await button("Remove lyrics").click();
    await button("Save metadata").click();
    assert.equal(
      await p.evaluate(
        () =>
          JSON.parse(localStorage.getItem("lanes.library")).tracks[0].lyrics,
      ),
      null,
    );
    assert.equal(
      await p.evaluate(() =>
        JSON.stringify(
          JSON.parse(localStorage.getItem("lanes.library")).tracks[0].charts,
        ),
      ),
      charts,
    );
    await button("Play track").click();
    assert.equal(await p.locator(".lyrics-column").count(), 0);
    await button("Library").click();
    await button("Playlists").click();
    await button("New playlist").click();
    await p
      .getByRole("textbox", { name: "Playlist name" })
      .fill("Layout sequence");
    await button("Create playlist").click();
    await p.getByLabel("Add track to playlist").selectOption("demo-glass");
    await p.getByLabel("Add track to playlist").selectOption("demo-after");
    await button("Play playlist").click();
    await p
      .locator(".game-panel")
      .getByRole("button", { name: "Next track: After Hours", exact: true })
      .click();
    await p
      .locator(".game-track-identity strong")
      .filter({ hasText: "After Hours" })
      .waitFor();
    await p.waitForFunction(
      () => window.render_game_to_text && !document.querySelector(".loading"),
    );
    assert.equal(await p.locator(".game-panel .next-track").count(), 0);
    await button("Pause").click();
    await button("Show navigation").focus();
    await p.keyboard.press("Enter");
    await button("Pin navigation").waitFor();
    await p.waitForTimeout(250);
    await capture("navbar");
    assert.equal(await p.locator("vite-error-overlay").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS full-height lanes/right HUD and playlist advance; LRC/SRT draft import/replacement/removal/restart; downward centered lyrics, pauses/gaps/retry; navbar edge/keyboard/pin/persistence without song reset; 1440/1024/900-short/390 layouts; clean console.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
