import { describe, it, expect, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AuthSession, AuthVault, type Transport } from "../electron/auth";
import { ApiError } from "../src/shared/auth";
const base = "https://fixture.invalid/api",
  other = "https://other.invalid/api";
const user = { id: "fixture", displayName: "Fixture Player", role: "player" };
const credential = "a".repeat(32) + "." + "b".repeat(64);
const response = () => ({
  token: "c".repeat(64),
  expiresIn: 3600,
  remember: credential,
  user,
});
async function fixture(run: (vault: AuthVault, root: string) => Promise<void>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lanes-auth-test-"));
  const key = randomBytes(32);
  const vault = new AuthVault(root, {
    available: async () => true,
    encrypt: async (value) => {
      const iv = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, iv);
      const encrypted = Buffer.concat([
        cipher.update(value, "utf8"),
        cipher.final(),
      ]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    },
    decrypt: async (value) => {
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        value.subarray(0, 12),
      );
      decipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([
        decipher.update(value.subarray(28)),
        decipher.final(),
      ]).toString();
    },
  });
  try {
    await run(vault, root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
describe("remembered desktop accounts", () => {
  it("restores after a restart without browser login and never saves a plaintext credential", async () =>
    fixture(async (vault) => {
      const send = vi.fn<Transport>(async (_base, route) =>
        route === "/auth/session" ? { user } : response(),
      );
      await new AuthSession(vault, send).accept(base, response());
      const bytes = await fs.readFile(vault.file);
      expect(bytes.includes(Buffer.from(credential))).toBe(false);
      const restarted = new AuthSession(vault, send);
      expect(await restarted.status(base)).toMatchObject({
        connected: true,
        remembered: true,
        user,
      });
      expect(
        send.mock.calls.filter((c) => c[1] === "/auth/refresh"),
      ).toHaveLength(1);
      expect(await restarted.status(other)).toMatchObject({ connected: false });
      expect(send.mock.calls.some((c) => c[0] === other)).toBe(false);
    }));
  it("keeps remembered identity through outages but clears invalidated credentials", async () =>
    fixture(async (vault) => {
      await vault.write({
        server: base,
        remember: credential,
        user: user as any,
      });
      let status = 503;
      const send: Transport = async () => {
        throw new ApiError(status, "Fixture failure");
      };
      const session = new AuthSession(vault, send);
      expect(await session.status(base)).toMatchObject({
        connected: false,
        remembered: true,
        user,
      });
      expect(await vault.read()).not.toBeNull();
      status = 401;
      expect(await session.status(base)).toMatchObject({
        connected: false,
        remembered: false,
      });
      expect(await vault.read()).toBeNull();
    }));
  it("single-flights refresh and cannot resurrect an explicit logout", async () =>
    fixture(async (vault) => {
      await vault.write({
        server: base,
        remember: credential,
        user: user as any,
      });
      let release!: () => void;
      const hold = new Promise<void>((resolve) => (release = resolve));
      const send = vi.fn<Transport>(async (_base, route) => {
        if (route === "/auth/refresh") {
          await hold;
          return response();
        }
        return { user };
      });
      const session = new AuthSession(vault, send);
      const restoring = session.status(base);
      await vi.waitFor(() =>
        expect(send.mock.calls.some((c) => c[1] === "/auth/refresh")).toBe(
          true,
        ),
      );
      const loggedOut = session.logout(base);
      release();
      await Promise.all([restoring, loggedOut]);
      expect(await vault.read()).toBeNull();
      expect(await session.status(base)).toMatchObject({
        connected: false,
        remembered: false,
      });
      expect(
        send.mock.calls.filter((c) => c[1] === "/auth/refresh"),
      ).toHaveLength(1);
    }));
  it("retries an expired access token once and sends authorization only to its server", async () =>
    fixture(async (vault) => {
      let failed = false;
      const send = vi.fn<Transport>(async (_base, route) => {
        if (route === "/profile" && !failed) {
          failed = true;
          throw new ApiError(401, "Expired");
        }
        return route === "/auth/refresh" ? response() : { ok: true };
      });
      const session = new AuthSession(vault, send);
      await session.accept(base, response());
      expect(await session.request(base, "/profile", "GET")).toEqual({
        ok: true,
      });
      await session.request(other, "/profile", "GET");
      expect(send.mock.calls.at(-1)?.[4]).toBe("");
      expect(
        send.mock.calls.filter((c) => c[1] === "/auth/refresh"),
      ).toHaveLength(1);
    }));
});
