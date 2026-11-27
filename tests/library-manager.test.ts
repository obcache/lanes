import { it, expect } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import {
  detectManager,
  downloadVerified,
  installManager,
  managerArguments,
  protocolExecutable,
  silentInstallArgs,
} from "../electron/library-manager";

it("detects registered/custom or conventional installs and passes read-only game context as separate arguments", async () => {
  const root = "C:\\Users\\Fixture\\AppData\\Local";
  const registered = "D:\\Custom Tools\\LANES-Library-Manager.exe";
  expect(protocolExecutable(`"${registered}" "%1"`)).toBe(registered);
  expect(protocolExecutable(`cmd.exe /c "${registered}" "%1"`)).toBeUndefined();
  expect(
    await detectManager({
      localAppData: root,
      registered: async () => registered,
      exists: async (file) => file === registered,
    }),
  ).toBe(registered);
  expect(
    await detectManager({
      localAppData: root,
      registered: async () => undefined,
      exists: async () => true,
    }),
  ).toBe(
    path.join(
      root,
      "Programs",
      "LANES Library Manager",
      "LANES-Library-Manager.exe",
    ),
  );
  expect(
    await detectManager({
      registered: async () => registered,
      exists: async () => false,
    }),
  ).toBeNull();
  expect(
    managerArguments({ page: "lyrics", track: "demo-glass" }, "C:\\Game Data"),
  ).toEqual([
    "--page=lyrics",
    "--track=demo-glass",
    "--lanes-data=C:\\Game Data",
  ]);
});
it("prompts before downloading/executing, verifies the installer and never executes a corrupt or redirected release", async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "lanes-manager-test-"));
  const bytes = Buffer.from("MZ fixture installer payload"),
    sha256 = createHash("sha256").update(bytes).digest("hex");
  let downloads = 0,
    runs = 0,
    corrupt = false,
    redirect = false;
  const server = createServer((req, res) => {
    if (req.url?.endsWith("latest.json")) {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          schemaVersion: 1,
          version: "1.2.3",
          fileName: "LANES-Library-Manager-1.2.3-Setup.exe",
          size: bytes.length,
          sha256,
        }),
      );
    } else if (redirect) {
      res.writeHead(302, { Location: "https://evil.invalid/installer.exe" });
      res.end();
    } else {
      downloads++;
      res.end(corrupt ? Buffer.alloc(bytes.length) : bytes);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number },
    base = `http://127.0.0.1:${address.port}/api`;
  try {
    const run = async (file: string, args: string[]) => {
      runs++;
      expect(await readFile(file)).toEqual(bytes);
      expect(args).toEqual(silentInstallArgs);
    };
    expect(await installManager(base, async () => false, { run })).toBeNull();
    expect(downloads).toBe(0);
    expect(runs).toBe(0);
    expect(
      await installManager(base, async () => true, {
        run,
        detect: async () => "installed.exe",
      }),
    ).toBe("installed.exe");
    expect(runs).toBe(1);
    corrupt = true;
    await expect(
      installManager(base, async () => true, { run }),
    ).rejects.toThrow("checksum");
    expect(runs).toBe(1);
    redirect = true;
    await expect(
      installManager(base, async () => true, { run }),
    ).rejects.toThrow();
    expect(runs).toBe(1);
    await writeFile(path.join(temp, "existing"), "keep");
    await expect(
      downloadVerified(`${base}/file`, path.join(temp, "existing"), { sha256 }),
    ).rejects.toThrow();
    expect(await readFile(path.join(temp, "existing"), "utf8")).toBe("keep");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(temp, { recursive: true, force: true });
  }
});
