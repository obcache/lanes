const path = require("node:path");
const fs = require("node:fs");
const { spawnSync, spawn } = require("node:child_process");

const root = path.resolve(__dirname, "../..");
const file =
  process.env.LANES_AUTH0_ENV_FILE || path.join(root, "server/.env.local");
try {
  // Runtime loading only. Never print or inspect credential values.
  process.loadEnvFile(file);
} catch {
  console.error(
    "Auth0 server environment is unavailable. Use the MCP credential-save tool for server/.env.local, or set LANES_AUTH0_ENV_FILE to its private path.",
  );
  process.exit(1);
}
for (const key of ["AUTH0_DOMAIN", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET"]) {
  if (!process.env[key]) {
    console.error(`Missing server environment setting: ${key}`);
    process.exit(1);
  }
}
const configFile = path.join(root, "server/config.auth0.example.php");
const env = { ...process.env, LANES_CONFIG: configFile };
const check = process.argv.includes("--check");
if (!check)
  env.LANES_BASE_URL =
    process.env.LANES_DEV_BASE_URL || "http://127.0.0.1:8080";
const probe = spawnSync(
  "php",
  [
    "-d",
    "date.timezone=America/Chicago",
    "-r",
    '$c = require getenv("LANES_CONFIG"); echo json_encode(["origin"=>$c["base_url"],"issuer"=>$c["oidc_issuer"],"callback"=>$c["base_url"]."/api/auth/callback","groupsClaim"=>$c["oidc_groups_claim"],"credentialsConfigured"=>strlen($c["oidc_client_secret"])>0]);',
  ],
  { cwd: root, env, encoding: "utf8", windowsHide: true },
);
if (probe.status !== 0) {
  console.error(
    "Auth0 configuration is invalid. Check the service origin and tenant hostname; credential values were not printed.",
  );
  process.exit(1);
}
const info = JSON.parse(probe.stdout);
if (check) {
  console.log(
    JSON.stringify(
      {
        ...info,
        databaseEnvironmentConfigured: !!process.env.LANES_DB_DSN,
        storageEnvironmentConfigured: !!process.env.LANES_STORAGE_PATH,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}
if (!fs.existsSync(path.join(root, "dist/server/public/index.html"))) {
  console.error("Run npm run build before starting the Auth0 preview.");
  process.exit(1);
}
const origin = new URL(info.origin);
if (
  origin.protocol !== "http:" ||
  !["127.0.0.1", "localhost"].includes(origin.hostname)
) {
  console.error(
    "LANES_DEV_BASE_URL must be a local HTTP origin. Use Apache for the public HTTPS service.",
  );
  process.exit(1);
}
console.log(
  `Auth0-enabled PHP preview: ${origin.origin}. Configure local MySQL and LANES_STORAGE_PATH before sign-in.`,
);
const child = spawn(
  "php",
  [
    "-d",
    "date.timezone=America/Chicago",
    ...["pdo_mysql", "curl", "openssl", "gd", "mbstring", "fileinfo"].flatMap(
      (name) => ["-d", `extension=${name}`],
    ),
    ...(process.env.LANES_CA_BUNDLE
      ? [
          "-d",
          `curl.cainfo=${process.env.LANES_CA_BUNDLE}`,
          "-d",
          `openssl.cafile=${process.env.LANES_CA_BUNDLE}`,
        ]
      : []),
    "-S",
    `${origin.hostname}:${origin.port || 80}`,
    "-t",
    "dist/server/public",
    "server/router-dist.php",
  ],
  { cwd: root, env, stdio: "inherit", windowsHide: true },
);
child.on("error", () => {
  console.error("Could not start PHP.");
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill());
