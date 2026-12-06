// Uses a disposable user-data directory and fake account API. It never opens a
// real sign-in browser, changes installed apps or touches the player's data.
const { _electron, chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lanes-native-auth-"));
  const user = {
    id: "fixture",
    displayName: "Returning Native Player",
    role: "player",
  };
  const credential = "a".repeat(32) + "." + "b".repeat(64);
  let revoked = false,
    refreshes = 0,
    app,
    browser;
  const service = http.createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const send = (value, status = 200) => {
      res.writeHead(status);
      res.end(JSON.stringify(value));
    };
    if (req.url === "/api/auth/exchange" || req.url === "/api/auth/refresh") {
      if (req.url.endsWith("refresh")) refreshes++;
      if (revoked) return send({ error: "Account authorization revoked" }, 401);
      return send({
        token: "c".repeat(64),
        expiresIn: 3600,
        remember: credential,
        user,
      });
    }
    if (req.url === "/api/auth/session")
      return revoked ? send({ error: "Revoked" }, 401) : send({ user });
    if (req.url === "/api/profile")
      return send({
        profile: {
          schemaVersion: 1,
          displayName: user.displayName,
          background: "",
          laneSkin: "",
          theme: "",
          avatar: "",
        },
      });
    if (req.url === "/api/catalog")
      return send({ schemaVersion: 1, role: "player", entries: [] });
    if (req.url === "/api/auth/logout") return send({ ok: true });
    send({ error: "Unknown fixture route" }, 404);
  });
  await new Promise((resolve) => service.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${service.address().port}/api`;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const errors = [];
  const start = async () => {
    app = await _electron.launch({
      executablePath: path.resolve(
        process.env.LANES_TEST_EXECUTABLE || "dist/LANES-win32-x64/LANES.exe",
      ),
      args: [`--user-data-dir=${root}`],
      env,
    });
    await app.evaluate(({ shell }) => {
      globalThis.__lanesTestOpens = 0;
      shell.openExternal = async (target) => {
        globalThis.__lanesTestOpens++;
        const request = new URL(target);
        if (!request.pathname.endsWith("/auth/start"))
          throw Error("Unexpected external URL");
        const callback = new URL(request.searchParams.get("callback"));
        callback.searchParams.set("state", request.searchParams.get("state"));
        callback.searchParams.set("code", "fixture-code");
        const response = await fetch(callback);
        globalThis.__lanesTestCallback = {
          status: response.status,
          type: response.headers.get("content-type"),
          csp: response.headers.get("content-security-policy"),
          html: await response.text(),
        };
      };
    });
    const p = await app.firstWindow();
    p.on("pageerror", (e) => errors.push(e.message));
    await p.getByRole("button", { name: "Profile", exact: true }).waitFor();
    return p;
  };
  try {
    let p = await start();
    await p.getByRole("button", { name: "Settings", exact: true }).click();
    await p.getByLabel("API base URL", { exact: true }).fill(base);
    await p
      .getByRole("button", { name: "Save connection", exact: true })
      .click();
    await p.getByRole("button", { name: "Profile", exact: true }).click();
    await p
      .getByRole("button", { name: "Sign in with SSO", exact: true })
      .click();
    await p
      .getByRole("button", { name: "Account connected", exact: true })
      .waitFor();
    await p.waitForFunction(() =>
      document.body.innerText.includes("Connected as Returning Native Player"),
    );
    const callback = await app.evaluate(() => globalThis.__lanesTestCallback);
    assert.equal(callback.status, 200);
    assert.match(callback.type, /text\/html/);
    assert.match(callback.csp, /default-src 'none'/);
    assert.match(callback.html, /You can close this tab now/);
    assert.ok(!callback.html.includes(credential));
    assert.ok(
      !(await fs.readFile(path.join(root, "account.enc"))).includes(
        Buffer.from(credential),
      ),
    );
    const html = path.join(root, "callback.html");
    await fs.writeFile(html, callback.html);
    browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: { width: 1000, height: 750 },
    });
    await page.goto(require("node:url").pathToFileURL(html).href);
    await page.getByRole("heading", { name: "You’re signed in." }).waitFor();
    await page.screenshot({
      path: path.join(os.tmpdir(), "lanes-login-confirmation.png"),
    });
    await browser.close();
    browser = null;
    await app.close();
    app = null;
    p = await start();
    await p.getByRole("button", { name: "Profile", exact: true }).click();
    await p
      .getByRole("button", { name: "Account connected", exact: true })
      .waitFor();
    assert.equal(await app.evaluate(() => globalThis.__lanesTestOpens), 0);
    assert.ok(refreshes >= 1);
    await p.screenshot({
      path: path.join(os.tmpdir(), "lanes-returning-account.png"),
    });
    await p.getByRole("button", { name: "Sign out", exact: true }).click();
    await p
      .getByRole("button", { name: "Sign in with SSO", exact: true })
      .waitFor();
    await assert.rejects(fs.stat(path.join(root, "account.enc")), {
      code: "ENOENT",
    });
    await app.close();
    app = null;
    p = await start();
    await p.getByRole("button", { name: "Profile", exact: true }).click();
    await p
      .getByRole("button", { name: "Sign in with SSO", exact: true })
      .waitFor();
    await p
      .getByRole("button", { name: "Sign in with SSO", exact: true })
      .click();
    await p
      .getByRole("button", { name: "Account connected", exact: true })
      .waitFor();
    revoked = true;
    await app.close();
    app = null;
    p = await start();
    await p.getByRole("button", { name: "Profile", exact: true }).click();
    await p
      .getByRole("button", { name: "Sign in with SSO", exact: true })
      .waitFor();
    await assert.rejects(fs.stat(path.join(root, "account.enc")), {
      code: "ENOENT",
    });
    assert.deepEqual(errors, []);
    console.log(
      "Native auth passed: actual Windows safeStorage, restart auto-login, no browser on restore, styled callback, explicit logout and invalidated credential removal. Screenshots in OS temp: lanes-login-confirmation.png, lanes-returning-account.png",
    );
  } finally {
    await browser?.close();
    await app?.close();
    await new Promise((resolve) => service.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
