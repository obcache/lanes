// Stage only public distribution artifacts from the companion checkout; never its runtime/config files.
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
(async () => {
  const source = path.resolve(process.argv[2] || "../lanes-llibMgr");
  const { version } = JSON.parse(
    await fs.readFile(path.join(source, "package.json"), "utf8"),
  );
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Invalid manager version.");
  const fileName = `LANES-Library-Manager-${version}-Setup.exe`;
  const bytes = await fs.readFile(
    path.join(source, "dist/installer", fileName),
  );
  if (
    bytes.length < 1024 ||
    bytes.length > 250 * 1024 * 1024 ||
    bytes.subarray(0, 2).toString() !== "MZ"
  )
    throw Error("Invalid Windows installer artifact.");
  const target = path.resolve("build/library-manager-release");
  const webSource = path.join(source, "dist/server/public/manager");
  // Enumerate a fixed public asset allowlist, disallow symlinks and unexpected files.
  const files = await fs.readdir(webSource, {
    recursive: true,
    withFileTypes: true,
  });
  for (const entry of files) {
    if (entry.isDirectory()) continue;
    const folder = entry.parentPath ?? entry.path;
    const relative = path.relative(webSource, path.join(folder, entry.name));
    if (
      !entry.isFile() ||
      !/\.(?:html|js|css|svg|png|webp|woff2?)$/i.test(relative)
    )
      throw Error(`Unexpected manager public artifact: ${relative}`);
  }
  if (path.dirname(target) !== path.resolve("build"))
    throw Error("Invalid staging path.");
  await fs.rm(target, { recursive: true, force: true });
  await fs.mkdir(path.join(target, "downloads"), { recursive: true });
  await fs.writeFile(path.join(target, "downloads", fileName), bytes);
  await fs.writeFile(
    path.join(target, "downloads/latest.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        version,
        fileName,
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
      null,
      2,
    ),
  );
  await fs.cp(webSource, path.join(target, "web"), { recursive: true });
  console.log(
    `Staged manager ${version}: verified installer manifest and public web workspace. Run npm run build to assemble dist/server.`,
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
