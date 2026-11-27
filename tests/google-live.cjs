// Opt-in live Google OAuth smoke; local SQL is an isolated SQLite fixture, never production.
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const net = require("node:net");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { request } = require("playwright");

let stage = "environment",
  serverErrors = "";

(async () => {
  const envFile = process.env.LANES_GOOGLE_ENV_FILE || "server/.env.local";
  try {
    process.loadEnvFile(envFile);
  } catch {}

  for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) {
    assert.ok(process.env[key], `Missing ${key}`);
  }

  const root = path.resolve(__dirname, "..");
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "lanes-google-live-"));
  const built = process.env.LANES_GOOGLE_TEST_DIST === "1";
  const serverRoot = path.join(root, built ? "dist/server" : "server");
  let php;

  try {
    const port = await new Promise((resolve, reject) => {
      const socket = net.createServer();
      socket.once("error", reject);
      socket.listen(0, "127.0.0.1", () => {
        const port = socket.address().port;
        socket.close(() => resolve(port));
      });
    });

    const env = {
      ...process.env,
      LANES_CONFIG: path.join(serverRoot, "config.google.example.php"),
      LANES_DB_DSN: `sqlite:${path.join(temp, "fixture.db")}`,
      LANES_STORAGE_PATH: path.join(temp, "assets"),
      LANES_BASE_URL: "http://127.0.0.1:8080",
    };

    php = spawn(
      "php",
      [
        "-d",
        "date.timezone=America/Chicago",
        "-d",
        "extension=pdo_sqlite",
        "-d",
        "extension=curl",
        "-d",
        "extension=openssl",
        ...(process.env.LANES_CA_BUNDLE
          ? [
              "-d",
              `curl.cainfo=${process.env.LANES_CA_BUNDLE}`,
              "-d",
              `openssl.cafile=${process.env.LANES_CA_BUNDLE}`,
            ]
          : []),
        "-S",
        `127.0.0.1:${port}`,
        "-t",
        path.join(serverRoot, "public"),
        built ? "server/router-dist.php" : "server/router.php",
      ],
      {
        cwd: root,
        env,
        stdio: ["ignore", "ignore", "pipe"],
        windowsHide: true,
      },
    );

    php.stderr.on("data", (chunk) => {
      serverErrors = (serverErrors + chunk.toString()).slice(-4000);
    });

    let spawnError;
    php.once("error", (e) => {
      spawnError = e;
    });

    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) {
      if (spawnError) throw Error("Could not start isolated PHP fixture.");
      try {
        if ((await fetch(`${base}/api/health`)).ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }

    stage = "PHP Google redirect";
    const response = await fetch(`${base}/api/auth/start`, {
      redirect: "manual",
    });

    assert.equal(
      response.status,
      302,
      "PHP must redirect to the Google OAuth authorize endpoint",
    );

    const authorize = new URL(response.headers.get("location"));
    assert.equal(authorize.hostname, "accounts.google.com");
    assert.equal(authorize.pathname, "/o/oauth2/v2/auth");
    assert.equal(
      authorize.searchParams.get("client_id"),
      process.env.GOOGLE_CLIENT_ID,
    );
    assert.equal(
      authorize.searchParams.get("redirect_uri"),
      "http://127.0.0.1:8080/api/auth/callback",
    );
    assert.equal(authorize.searchParams.get("response_type"), "code");
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorize.searchParams.get("code_challenge").length >= 43);
    assert.ok(authorize.searchParams.get("state"));
    assert.ok(authorize.searchParams.get("nonce"));
    assert.ok(authorize.searchParams.get("scope").includes("openid"));

    stage = "Google OAuth endpoint probe";
    const context = await request.newContext();
    let status, url;
    try {
      const login = await context.get(authorize.toString());
      status = login.status();
      url = login.url();
    } finally {
      await context.dispose();
    }

    assert.equal(
      status,
      200,
      "Google OAuth sign-in endpoint must respond with HTTP 200",
    );
    assert.equal(new URL(url).hostname, "accounts.google.com");

    console.log(
      "PASS Google OAuth discovery and PHP authorization-code + S256/state/nonce redirect reaches Google sign-in. No production DB or user credentials were used.",
    );
  } finally {
    if (php?.pid && php.exitCode === null) {
      const closed = new Promise((r) => php.once("exit", r));
      php.kill();
      await closed;
    }
    const resolved = path.resolve(temp);
    if (
      !resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) ||
      !path.basename(resolved).startsWith("lanes-google-live-")
    ) {
      throw Error("Invalid fixture cleanup target");
    }
    await fs.rm(resolved, { recursive: true, force: true });
  }
})().catch((error) => {
  const redact = (text) =>
    String(text)
      .split(process.env.GOOGLE_CLIENT_SECRET || "__NO_SECRET__")
      .join("[REDACTED]");
  console.error(redact(`Stage: ${stage}. ${error.message}`));
  if (stage === "PHP Google redirect") console.error(redact(serverErrors));
  console.error(
    "Google OAuth live smoke failed; no credential values were printed. Check PHP extensions, outbound CA trust and registered callback.",
  );
  process.exitCode = 1;
});
