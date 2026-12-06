const fs = require("node:fs");
const cp = require("node:child_process");
const paths = [
  "dist/renderer/index.html",
  "dist/renderer/icon.png",
  "dist/server/public/api/index.php",
  "dist/server/src/auth.php",
  "dist/server/src/google-config.php",
  "dist/server/config.google.example.php",
  "dist/server/database/migrations/001_initial.sql",
  "dist/server/database/migrations/002_theme.sql",
  "dist/server/database/migrations/003_avatar.sql",
  "dist/server/database/migrations/004_library_catalog.sql",
  "dist/server/database/migrations/005_catalog_leaderboards.sql",
  "dist/server/database/migrations/006_remembered_login.sql",
  "dist/server/src/catalog.php",
  "dist/server/src/library-manager.php",
  "dist/server/public/manager/index.html",
  "dist/server/public/manager-api/index.php",
  "dist/server/public/downloads/library-manager/latest.json",
  "dist/server/vendor/autoload.php",
  "dist/LANES-win32-x64/LANES.exe",
  `dist/installer/LANES-${require("../../package.json").version}-x64.exe`,
];
let failed = false;
try {
  const release = JSON.parse(
    fs.readFileSync(
      "dist/server/public/downloads/library-manager/latest.json",
      "utf8",
    ),
  );
  if (
    release.schemaVersion !== 1 ||
    !/^\d+\.\d+\.\d+$/.test(release.version) ||
    release.fileName !== `LANES-Library-Manager-${release.version}-Setup.exe`
  )
    throw Error("Invalid companion release manifest");
  const bytes = fs.readFileSync(
    `dist/server/public/downloads/library-manager/${release.fileName}`,
  );
  if (
    bytes.length !== release.size ||
    require("node:crypto").createHash("sha256").update(bytes).digest("hex") !==
      release.sha256
  )
    throw Error("Companion installer checksum/size mismatch");
  console.log(`OK companion manager ${release.version} installer checksum`);
} catch (error) {
  console.error(error.message, "Run npm run manager:stage then rebuild.");
  failed = true;
}
for (const file of paths) {
  const ok = fs.existsSync(file);
  console.log(`${ok ? "OK" : "MISSING"} ${file}`);
  if (!ok) failed = true;
}
const assets = fs.existsSync("dist/renderer/assets")
  ? fs.readdirSync("dist/renderer/assets")
  : [];
if (
  !assets.some(
    (file) => file.startsWith("metadata.worker-") && file.endsWith(".js"),
  )
) {
  console.error("MISSING metadata worker asset");
  failed = true;
}
for (const file of assets.filter((file) => file.endsWith(".js"))) {
  if (!fs.existsSync(`dist/server/public/assets/${file}`)) {
    console.error("MISSING server parser/renderer asset", file);
    failed = true;
  }
}
for (const file of [
  ".env",
  ".env.local",
  "config.local.php",
  ".auth0-mcp-state.json",
  ".auth0-mcp-writes.log",
  ".auth0-setup.json",
])
  for (const folder of ["dist/server", "dist/server/public", "dist/renderer"])
    if (fs.existsSync(`${folder}/${file}`)) {
      console.error("Runtime configuration in artifact:", file);
      failed = true;
    }
cp.execFileSync(process.execPath, ["tools/project-mgmt/version-show.js"], {
  stdio: "inherit",
});
if (failed) process.exit(1);
console.log(
  "Artifacts ready for review. Apply MySQL migration and configure SSO before deployment.",
);
