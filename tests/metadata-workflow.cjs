const { chromium } = require("playwright"),
  sharp = require("sharp"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  os = require("node:os"),
  path = require("node:path");
const { toneWav } = require("./fixtures/audio.cjs");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 950 } }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const button = (name) => p.getByRole("button", { name, exact: true });
    const capture = (name) =>
      p.screenshot({
        path: path.join(os.tmpdir(), `lanes-${name}.png`),
        fullPage: true,
      });
    const large = await sharp(crypto.randomBytes(900 * 650 * 3), {
      raw: { width: 900, height: 650, channels: 3 },
    })
      .png()
      .toBuffer();
    const art = await sharp({
      create: { width: 128, height: 128, channels: 3, background: "#397eaf" },
    })
      .composite([
        {
          input: Buffer.from(
            '<svg width="128" height="128"><circle cx="64" cy="64" r="40" fill="#efaa4b"/><path d="M25 65H45L54 40L70 85L80 65H103" stroke="white" stroke-width="5" fill="none"/></svg>',
          ),
        },
      ])
      .png()
      .toBuffer();
    await p.goto(process.env.LANES_TEST_URL || "http://127.0.0.1:5173");
    assert.equal(await p.title(), "lanes — Your music. Your rhythm.");
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    await button("Profile").click();
    await p.getByLabel("Upload theme", { exact: true }).setInputFiles({
      name: "large-theme.png",
      mimeType: "image/png",
      buffer: large,
    });
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("lanes.profile")).theme.length >
        2097152,
    );
    await button("Library").click();
    async function assertTheme() {
      await p.waitForFunction(() =>
        getComputedStyle(
          document.querySelector(".flow-banner"),
        ).backgroundImage.includes("blob:"),
      );
      const result = await p.evaluate(async () => {
        const css = getComputedStyle(
            document.querySelector(".flow-banner"),
          ).backgroundImage,
          src = css.slice(5, -2),
          image = new Image();
        await new Promise((r, j) => {
          image.onload = r;
          image.onerror = j;
          image.src = src;
        });
        return {
          width: image.naturalWidth,
          variableLength: getComputedStyle(
            document.querySelector(".app"),
          ).getPropertyValue("--theme-image").length,
          cover:
            getComputedStyle(document.querySelector(".cover"))
              .backgroundImage === css,
        };
      });
      assert.equal(result.width, 900);
      assert.ok(result.variableLength < 200);
      assert.equal(result.cover, true);
    }
    await assertTheme();
    await p.reload();
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    await assertTheme();
    await capture("large-theme-fixed");
    await button("Profile").click();
    // Keep later screenshots readable after proving the large-upload regression.
    await p
      .getByLabel("Upload theme", { exact: true })
      .setInputFiles(path.resolve("public/art/aurora.webp"));
    await p
      .getByLabel("Upload profile picture", { exact: true })
      .setInputFiles({
        name: "avatar.png",
        mimeType: "image/png",
        buffer: art,
      });
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("lanes.profile")).avatar.length > 100,
    );
    assert.equal(await p.locator(".profile-identity .avatar img").count(), 1);
    assert.equal(
      await p.locator(".player-profile .small-avatar img").count(),
      1,
    );
    await capture("profile-picture");
    await button("Settings").click();
    await p
      .getByRole("slider", { name: "Lane length", exact: true })
      .press("End");
    await button("Profile").click();
    // Five solid vertical stripes must remain proportional to lane boundaries.
    const stripes = await sharp(
      Buffer.from(
        '<svg width="500" height="300"><path fill="#ff0000" d="M0 0h100v300H0z"/><path fill="#00ff00" d="M100 0h100v300H100z"/><path fill="#0000ff" d="M200 0h100v300H200z"/><path fill="#ffff00" d="M300 0h100v300H300z"/><path fill="#ff00ff" d="M400 0h100v300H400z"/></svg>',
      ),
    )
      .png()
      .toBuffer();
    await p.getByLabel("Upload lane texture", { exact: true }).setInputFiles({
      name: "stripes.png",
      mimeType: "image/png",
      buffer: stripes,
    });
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("lanes.profile")).laneSkin.length > 100,
    );
    await p.waitForTimeout(100);
    const pixels = await p.locator(".skin-preview canvas").evaluate((c) => {
      const g = c.getContext("2d"),
        dpr = devicePixelRatio,
        w = c.clientWidth,
        h = c.clientHeight,
        target = h - 10,
        depth = (target - 18) * 3,
        distance = depth * 0.9,
        scale = 1 / (1 + (2 * distance) / depth),
        y = target - distance * scale;
      return [0, 1, 2].map((lane) =>
        Array.from(
          g.getImageData(
            Math.round((w / 2 + ((lane + 0.5) / 5 - 0.5) * w * scale) * dpr),
            Math.round(y * dpr),
            1,
            1,
          ).data,
        ),
      );
    });
    assert.ok(
      pixels[0][0] > pixels[0][1] * 2,
      "red stripe follows lane 1 at the horizon",
    );
    assert.ok(
      pixels[1][1] > pixels[1][0] * 2,
      "green stripe follows lane 2 at the horizon",
    );
    assert.ok(
      pixels[2][2] > pixels[2][0] * 2,
      "blue stripe follows lane 3 at the horizon",
    );
    await p.locator(".skin-preview").scrollIntoViewIfNeeded();
    await capture("projected-preview");
    await button("Library").click();
    await p.getByLabel("Import music files", { exact: true }).setInputFiles({
      name: "filename-fallback.wav",
      mimeType: "audio/wav",
      buffer: toneWav({ cover: art }),
    });
    await button("Select Tagged Current")
      .waitFor({ timeout: 30000 })
      .catch(async (error) => {
        throw Error(
          `${error.message}; notices=${JSON.stringify(await p.locator(".toast,.import-progress").allTextContents())}; tracks=${JSON.stringify(await p.locator(".track-select strong").allTextContents())}; console=${JSON.stringify(errors)}`,
        );
      });
    let song = await p.evaluate(() =>
      JSON.parse(localStorage.getItem("lanes.library")).tracks.find(
        (t) => t.title === "Tagged Current",
      ),
    );
    assert.equal(song.artist, "ID3 Artist");
    assert.equal(song.metadata.trackNumber, "3/12");
    assert.equal(song.metadata.year, 2020);
    assert.equal(song.metadata.album, "Signal Album");
    assert.equal(song.metadata.sampleRate, 44100);
    assert.equal(song.metadata.bitrate, 705600);
    assert.ok(song.metadata.albumArt.startsWith("data:image/webp"));
    const row = p
      .locator(".track-row")
      .filter({ has: button("Select Tagged Current") });
    assert.match(await row.innerText(), /Signal Album/);
    assert.match(await row.innerText(), /44.1 kHz/);
    assert.equal(await row.locator(".album-cover img").count(), 1);
    const charts = JSON.stringify(song.charts),
      audioId = song.id;
    await button("Edit metadata").click();
    await p
      .getByRole("textbox", { name: "Song title", exact: true })
      .fill("My Edited Song");
    await p
      .getByRole("textbox", { name: "Song artist", exact: true })
      .fill("My Artist");
    await p
      .getByRole("textbox", { name: "Song album", exact: true })
      .fill("My Album");
    await p
      .getByRole("textbox", { name: "Track number", exact: true })
      .fill("7/12");
    await p
      .getByRole("spinbutton", { name: "Release year", exact: true })
      .fill("2024");
    await p
      .getByRole("spinbutton", { name: "Song length (seconds)", exact: true })
      .fill("9.5");
    await p
      .getByRole("spinbutton", { name: "Sample rate (Hz)", exact: true })
      .fill("48000");
    await p
      .getByRole("spinbutton", { name: "Bitrate (kbps)", exact: true })
      .fill("320");
    const replacement = await sharp({
      create: { width: 128, height: 128, channels: 3, background: "#a348b9" },
    })
      .png()
      .toBuffer();
    await p.getByLabel("Upload album art", { exact: true }).setInputFiles({
      name: "replacement.png",
      mimeType: "image/png",
      buffer: replacement,
    });
    await button("Save metadata").click();
    await button("Select My Edited Song").waitFor();
    song = await p.evaluate(() =>
      JSON.parse(localStorage.getItem("lanes.library")).tracks.find(
        (t) => t.title === "My Edited Song",
      ),
    );
    assert.equal(song.id, audioId);
    assert.equal(JSON.stringify(song.charts), charts);
    assert.equal(song.duration, 8);
    assert.equal(song.metadata.duration, 9.5);
    assert.equal(song.metadata.bitrate, 320000);
    assert.equal(song.metadata.year, 2024);
    await p.evaluate(async (id) => {
      const t = JSON.parse(localStorage.getItem("lanes.library")).tracks.find(
          (t) => t.id === id,
        ),
        serialized = JSON.stringify(t.charts.expert),
        bytes = new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(serialized),
          ),
        ),
        chartHash = [...bytes]
          .map((n) => n.toString(16).padStart(2, "0"))
          .join(""),
        total = t.charts.expert.notes.length;
      const run = {
        id: crypto.randomUUID(),
        trackId: id,
        chartHash,
        difficulty: "expert",
        total,
        perfect: 1,
        good: 0,
        miss: total - 1,
        maxCombo: 1,
        score: 1000,
        accuracy: 100 / total,
        completedAt: new Date().toISOString(),
      };
      localStorage.setItem(
        "lanes.runs",
        JSON.stringify({
          schemaVersion: 1,
          runs: [
            run,
            {
              ...run,
              id: crypto.randomUUID(),
              chartHash: "0".repeat(64),
              perfect: total,
              miss: 0,
              maxCombo: total,
              score: total * 1000,
              accuracy: 100,
            },
          ],
        }),
      );
    }, song.id);
    await p.reload();
    await button("Select My Edited Song").click();
    await p
      .getByLabel("Personal best for My Edited Song, expert: 1000", {
        exact: true,
      })
      .waitFor();
    await button("Beginner").click();
    await p
      .getByLabel("Personal best for My Edited Song, beginner: not played", {
        exact: true,
      })
      .waitFor();
    await button("Expert").click();
    await button("Edit metadata").click();
    await button("Read file tags").click();
    await p.waitForFunction(
      () =>
        document.querySelector('[aria-label="Song title"]').value ===
        "Tagged Current",
    );
    await button("Cancel").click();
    await button("Select My Edited Song").waitFor();
    await button("Edit metadata").click();
    await capture("metadata-editor");
    await button("Cancel").click();
    await capture("metadata-library");
    await button("Play track").click();
    await p.locator(".game-track-identity .album-cover img").waitFor();
    await button("Library").last().click();
    await p.setViewportSize({ width: 390, height: 844 });
    await button("Select My Edited Song").click();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await capture("metadata-mobile");
    await button("Profile").click();
    await button("Remove picture").click();
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem("lanes.profile")).avatar === "",
    );
    assert.equal(await p.locator(".small-avatar img").count(), 0);
    await p.evaluate(() => {
      const profile = JSON.parse(localStorage.getItem("lanes.profile"));
      profile.theme = "data:image/png;base64,=";
      localStorage.setItem("lanes.profile", JSON.stringify(profile));
    });
    await p.reload();
    await p
      .getByRole("heading", { name: "Your profile", exact: true })
      .waitFor();
    assert.equal(await p.locator("vite-error-overlay").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS large theme image survives reload and actually decodes; proportional lane-texture pixels; ID3+format/artwork import; edit/manual art/cancel/re-read; exact-chart personal bests; game album art; profile pictures/reset; desktop/mobile and clean console.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
