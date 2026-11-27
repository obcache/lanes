const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createServer } = require("node:http");
const { createHash } = require("node:crypto");
const { toneWav } = require("./fixtures/audio.cjs");
(async () => {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "lanes-manager-desktop-"),
  );
  let downloads = 0,
    manifests = 0,
    app;
  let entries = [],
    audioRequests = 0;
  const bytes = Buffer.from(toneWav({ duration: 5 })),
    audioId = createHash("sha256").update(bytes).digest("hex");
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/catalog")
      return res.end(
        JSON.stringify({ schemaVersion: 1, role: "player", entries }),
      );
    if (req.url === `/api/catalog/${audioId}`)
      return res.end(JSON.stringify({ schemaVersion: 1, entry: entries[0] }));
    if (req.url === `/api/catalog/${audioId}/audio`) {
      audioRequests++;
      res.setHeader("Content-Type", "application/octet-stream");
      return res.end(bytes);
    }
    if (req.url.endsWith("latest.json")) {
      manifests++;
      return res.end(
        JSON.stringify({
          schemaVersion: 1,
          version: "1.2.3",
          fileName: "LANES-Library-Manager-1.2.3-Setup.exe",
          sha256: "0".repeat(64),
          size: 1024,
        }),
      );
    }
    downloads++;
    res.end("should never be downloaded after Cancel");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  try {
    app = await _electron.launch({
      executablePath: path.resolve("dist/LANES-win32-x64/LANES.exe"),
      args: [`--user-data-dir=${root}`],
      env,
    });
    const p = await app.firstWindow(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p
      .getByRole("heading", { name: "Your library", exact: true })
      .waitFor();
    await app.evaluate(({ dialog, shell }) => {
      const cp = process.getBuiltinModule("child_process"),
        { EventEmitter } = process.getBuiltinModule("events");
      const actualSpawn = cp.spawn;
      globalThis.managerLaunches = [];
      globalThis.managerPrompts = [];
      globalThis.managerLinks = [];
      cp.spawn = (file, args, options) => {
        if (/LANES-Library-Manager\.exe$/i.test(file)) {
          globalThis.managerLaunches.push({
            file,
            args,
            hasRunAsNode: Object.hasOwn(options.env, "ELECTRON_RUN_AS_NODE"),
            detached: options.detached,
          });
          const child = new EventEmitter();
          child.unref = () => {};
          queueMicrotask(() => child.emit("spawn"));
          return child;
        }
        return actualSpawn(file, args, options);
      };
      dialog.showMessageBox = async (_window, options) => {
        globalThis.managerPrompts.push(options);
        return { response: 1 };
      };
      shell.openExternal = async (url) => {
        globalThis.managerLinks.push(url);
      };
    });
    const button = (name) => p.getByRole("button", { name, exact: true });
    await button("Settings").click();
    await p.getByLabel("API base URL", { exact: true }).fill(`${base}/api`);
    await button("Save connection").click();
    await button("Library").click();
    // Existing Windows registration is read only. All manager spawning is intercepted above.
    const installed = await p.evaluate(() => window.lanes.managerStatus());
    if (installed.installed) {
      await button("Library manager").click();
      await p
        .getByRole("status")
        .filter({ hasText: "Library manager opened" })
        .waitFor();
      const launches = await app.evaluate(() => globalThis.managerLaunches);
      assert.equal(launches.length, 1);
      assert.equal(launches[0].args.includes(`--lanes-data=${root}`), true);
      assert.equal(launches[0].args.includes("--page=library"), true);
      assert.equal(launches[0].hasRunAsNode, false);
      await button("Edit metadata").click();
      await p
        .getByRole("form", { name: "Song metadata editor" })
        .getByRole("button", { name: "Library manager", exact: true })
        .click();
      await p
        .getByRole("button", { name: "Opening manager…", exact: true })
        .first()
        .waitFor({ state: "hidden" });
      assert.equal(
        (
          await app.evaluate(() => globalThis.managerLaunches.at(-1).args)
        ).includes("--track=demo-glass"),
        true,
      );
      await button("Cancel").click();
    }
    // Simulate absence without modifying the real installation, registration or user data.
    await app.evaluate(() => {
      const fs = process.getBuiltinModule("fs/promises"),
        stat = fs.stat;
      fs.stat = async (file, ...args) => {
        if (/LANES-Library-Manager\.exe$/i.test(String(file))) {
          const e = new Error("Fixture missing");
          e.code = "ENOENT";
          throw e;
        }
        return stat(file, ...args);
      };
    });
    assert.equal(
      (await p.evaluate(() => window.lanes.managerStatus())).installed,
      false,
    );
    await button("Library manager").click();
    await p
      .getByRole("button", { name: "Opening manager…", exact: true })
      .waitFor({ state: "hidden" });
    const prompts = await app.evaluate(() => globalThis.managerPrompts);
    assert.equal(prompts.length, 1);
    assert.equal(
      prompts[0].message,
      "Would you like to install LANES Library Manager?",
    );
    assert.equal(manifests, 1);
    assert.equal(downloads, 0);
    await p.getByLabel("Library menu", { exact: true }).click();
    await p
      .getByRole("menuitem", { name: "Server library on web", exact: true })
      .click();
    assert.deepEqual(await app.evaluate(() => globalThis.managerLinks), [
      `${base}/manager/?page=server`,
    ]);
    const library = JSON.parse(
      await fs.readFile(path.join(root, "library.json"), "utf8"),
    );
    const song = {
      ...library.tracks[0],
      id: audioId,
      title: "Desktop catalog song",
      duration: 5,
      charts: Object.fromEntries(
        ["beginner", "normal", "expert", "pro"].map((d) => [
          d,
          { version: 2, difficulty: d, notes: [{ time: 1, lane: 0 }] },
        ]),
      ),
    };
    entries = [
      {
        track: song,
        revision: 1,
        deleted: false,
        removeDownloads: false,
        hasAudio: true,
        updatedAt: 1,
      },
    ];
    await p.reload();
    await button("1 server song available").click();
    const modal = p.getByRole("dialog", { name: "Sync server library" });
    await modal
      .getByRole("button", { name: "Sync from server", exact: true })
      .click();
    await p
      .getByRole("status")
      .filter({ hasText: "Selected songs are ready" })
      .waitFor();
    assert.equal(audioRequests, 1);
    assert.equal(
      createHash("sha256")
        .update(await fs.readFile(path.join(root, "media", audioId)))
        .digest("hex"),
      audioId,
    );
    assert.equal(
      JSON.parse(await fs.readFile(path.join(root, "catalog.json"), "utf8"))
        .entries[0].owned,
      true,
    );
    await modal.getByRole("button", { name: "Close", exact: true }).click();
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-manager-native.png"),
    });
    for (const name of ["library", "playlists", "settings", "profile", "runs"])
      assert.equal(
        (await fs.stat(path.join(root, name + ".json"))).isFile(),
        true,
      );
    assert.deepEqual(errors, []);
    console.log(
      "Native integration passed: installed registry detection, launch/context IPC, metadata action, install prompt cancellation, safe web links, verified catalog audio and JSON/media handoff. Real installation untouched.",
    );
  } finally {
    if (app) await app.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
