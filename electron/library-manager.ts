import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  ManagerReleaseSchema,
  ManagerRequestSchema,
  serviceUrl,
  type ManagerRequest,
} from "../src/shared/integration";

const execFileAsync = promisify(execFile);
export const managerExeName = "LANES-Library-Manager.exe";
export const silentInstallArgs = [
  "/VERYSILENT",
  "/SUPPRESSMSGBOXES",
  "/NORESTART",
  "/SP-",
  "/NOCLOSEAPPLICATIONS",
  "/NORESTARTAPPLICATIONS",
];
export function managerArguments(request: ManagerRequest, dataRoot: string) {
  const valid = ManagerRequestSchema.parse(request);
  return [
    `--page=${valid.page}`,
    ...(valid.track ? [`--track=${valid.track}`] : []),
    `--lanes-data=${dataRoot}`,
  ];
}
export function protocolExecutable(command: string) {
  return /^"([^"\r\n]+\\LANES-Library-Manager\.exe)"\s+"%1"\s*$/i.exec(
    command,
  )?.[1];
}
export async function detectManager(
  options: {
    localAppData?: string;
    registered?: () => Promise<string | undefined>;
    exists?: (file: string) => Promise<boolean>;
  } = {},
) {
  const exists =
    options.exists ??
    (async (file: string) =>
      (await fs.stat(file).catch(() => null))?.isFile() === true);
  const registered =
    options.registered ??
    (async () => {
      const { stdout } = await execFileAsync(
        "reg.exe",
        [
          "query",
          "HKCU\\Software\\Classes\\lanes-library\\shell\\open\\command",
          "/ve",
        ],
        { windowsHide: true, timeout: 5000 },
      );
      return protocolExecutable(stdout.split(/REG_SZ\s+/)[1]?.trim() || "");
    });
  const fromRegistry = await registered().catch(() => undefined);
  const candidates = [
    fromRegistry,
    path.join(
      options.localAppData ??
        process.env.LOCALAPPDATA ??
        path.join(os.homedir(), "AppData", "Local"),
      "Programs",
      "LANES Library Manager",
      managerExeName,
    ),
  ];
  for (const file of candidates)
    if (
      file &&
      path.isAbsolute(file) &&
      path.basename(file).toLowerCase() === managerExeName.toLowerCase() &&
      (await exists(file))
    )
      return file;
  return null;
}
export async function downloadVerified(
  url: string,
  file: string,
  expected: { size?: number; sha256: string },
  headers: Record<string, string> = {},
) {
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!response.ok || !response.body)
    throw Error(`Download failed (${response.status}).`);
  const max = expected.size ?? 100 * 1024 * 1024;
  const declared = response.headers.get("content-length");
  if (declared && Number(declared) > max)
    throw Error("Download exceeds its size limit.");
  const output = await fs.open(file, "wx");
  const digest = createHash("sha256");
  const reader = response.body.getReader();
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      const bytes = part.value;
      size += bytes.byteLength;
      if (size > max) throw Error("Download exceeds its size limit.");
      digest.update(bytes);
      await output.writeFile(bytes);
    }
    if (
      !size ||
      (expected.size !== undefined && size !== expected.size) ||
      digest.digest("hex") !== expected.sha256
    )
      throw Error(
        "Download checksum or size did not match. Nothing was installed.",
      );
  } finally {
    await reader.cancel();
    await output.close();
  }
}
export async function launchManager(executable: string, args: string[]) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env,
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
export async function installManager(
  apiUrl: string,
  confirm: (version: string, size: number) => Promise<boolean>,
  options: {
    run?: (file: string, args: string[]) => Promise<void>;
    detect?: () => Promise<string | null>;
  } = {},
) {
  const base = serviceUrl(apiUrl, "downloads/library-manager/");
  const response = await fetch(`${base}latest.json`, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw Error(
      "The library manager download is unavailable. Ask your server operator to deploy the manager release files.",
    );
  if (!response.body) throw Error("Missing manager release manifest.");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 4096) throw Error("Invalid manager release manifest.");
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel();
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  const release = ManagerReleaseSchema.parse(JSON.parse(raw));
  if (!(await confirm(release.version, release.size))) return null;
  const folder = await fs.mkdtemp(
    path.join(os.tmpdir(), "lanes-manager-install-"),
  );
  try {
    const file = path.join(folder, release.fileName);
    await downloadVerified(`${base}${release.fileName}`, file, release);
    if (options.run) await options.run(file, silentInstallArgs);
    else
      await execFileAsync(file, silentInstallArgs, {
        windowsHide: true,
        timeout: 10 * 60 * 1000,
      });
    const installed = await (options.detect ?? detectManager)();
    if (!installed)
      throw Error(
        "Installation finished, but LANES could not find the manager. Try opening its installer manually.",
      );
    return installed;
  } finally {
    // Only remove this function's freshly created temporary directory.
    await fs.rm(folder, { recursive: true, force: true });
  }
}
