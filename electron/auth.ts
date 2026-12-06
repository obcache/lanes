import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AccountSchema, ApiError, type AuthStatus } from "../src/shared/auth";

const SavedSchema = z.object({
  server: z.string().url(),
  remember: z.string().regex(/^[a-f0-9]{32}\.[a-f0-9]{64}$/),
  user: AccountSchema,
});
type Saved = z.infer<typeof SavedSchema>;
type Protection = {
  available(): Promise<boolean>;
  encrypt(value: string): Promise<Buffer>;
  decrypt(value: Buffer): Promise<string>;
};
export class AuthVault {
  readonly file: string;
  constructor(
    root: string,
    private protection: Protection,
  ) {
    this.file = path.join(root, "account.enc");
  }
  async read(): Promise<Saved | null> {
    const data = await fs
      .readFile(this.file)
      .catch((e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return null;
        throw e;
      });
    if (!data) return null;
    if (data.length > 32768 || !(await this.protection.available()))
      throw Error("Unlock your Windows account to restore the saved login.");
    try {
      return SavedSchema.parse(JSON.parse(await this.protection.decrypt(data)));
    } catch {
      throw Error(
        "Saved login could not be unlocked. Try again or sign in again.",
      );
    }
  }
  async write(saved: Saved) {
    if (!(await this.protection.available()))
      throw Error(
        "Windows credential protection is unavailable. Sign in again after restarting.",
      );
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const encrypted = await this.protection.encrypt(
      JSON.stringify(SavedSchema.parse(saved)),
    );
    const temporary = this.file + ".tmp";
    await fs.writeFile(temporary, encrypted, { mode: 0o600 });
    await fs.rename(temporary, this.file);
  }
  async clear() {
    await fs.rm(this.file, { force: true });
  }
}
export type Transport = (
  base: string,
  route: string,
  method: string,
  body?: unknown,
  token?: string,
) => Promise<Record<string, any>>;
export class AuthSession {
  private saved: Saved | null = null;
  private token = "";
  private server = "";
  private expires = 0;
  private generation = 0;
  private pending?: Promise<void>;
  private loaded = false;
  private message = "";
  constructor(
    private vault: AuthVault,
    private send: Transport,
  ) {}
  private async load() {
    if (!this.loaded) {
      this.saved = await this.vault.read();
      this.loaded = true;
    }
  }
  async accept(
    base: string,
    data: Record<string, any>,
    generation = this.generation,
  ) {
    if (generation !== this.generation) return;
    const user = AccountSchema.parse(data.user);
    if (!/^[a-f0-9]{64}$/.test(data.token))
      throw Error("Invalid sign-in response.");
    this.server = base;
    this.token = data.token;
    this.expires =
      Date.now() +
      (z.number().int().min(60).max(86400).parse(data.expiresIn) - 30) * 1000;
    this.saved = data.remember
      ? SavedSchema.parse({ server: base, remember: data.remember, user })
      : null;
    // A missing offline grant still allows an interactive session, without
    // promising persistence across application restarts.
    this.loaded = true;
    this.message = "";
    this.account = user;
    if (this.saved) {
      try {
        await this.vault.write(this.saved);
      } catch {
        this.message =
          "Signed in for this session. Windows could not save the login.";
      }
    } else {
      await this.vault.clear();
      this.message =
        "Signed in for this session. The server did not provide a remembered login.";
    }
  }
  private account?: z.infer<typeof AccountSchema>;
  async ensure(base: string, force = false): Promise<void> {
    if (
      !force &&
      this.server === base &&
      this.token &&
      this.expires > Date.now()
    )
      return;
    if (this.pending) {
      await this.pending;
      if (this.server === base && this.token) return;
    }
    const generation = this.generation;
    this.pending = (async () => {
      await this.load();
      if (!this.saved || this.saved.server !== base) return;
      const remembered = this.saved;
      try {
        const data = await this.send(base, "/auth/refresh", "POST", {
          remember: remembered.remember,
        });
        await this.accept(base, data, generation);
      } catch (error) {
        if (generation !== this.generation) return;
        this.token = "";
        this.expires = 0;
        this.account = undefined;
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          this.saved = null;
          await this.vault.clear();
        }
        this.message =
          error instanceof Error
            ? error.message
            : "Cannot restore account. Try again when online.";
        throw error;
      }
    })();
    try {
      await this.pending;
    } finally {
      this.pending = undefined;
    }
  }
  async status(base: string): Promise<AuthStatus> {
    try {
      await this.ensure(base);
      if (this.server === base && this.token) {
        const response = await this.request(base, "/auth/session", "GET");
        this.account = AccountSchema.parse(response.user);
      }
    } catch (error) {
      this.token = "";
      this.expires = 0;
      this.account = undefined;
      this.message =
        error instanceof Error ? error.message : "Cannot restore account.";
    }
    const connected =
      this.server === base && !!this.token && this.expires > Date.now();
    return {
      connected,
      user: connected
        ? this.account
        : this.saved?.server === base
          ? this.saved.user
          : undefined,
      remembered: this.saved?.server === base,
      message: this.message,
    };
  }
  async headers(base: string): Promise<Record<string, string>> {
    await this.ensure(base);
    return this.server === base && this.token
      ? { Authorization: `Bearer ${this.token}` }
      : {};
  }
  async request(base: string, route: string, method: string, body?: unknown) {
    await this.ensure(base);
    try {
      return await this.send(
        base,
        route,
        method,
        body,
        this.server === base ? this.token : "",
      );
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.status !== 401 ||
        this.saved?.server !== base
      )
        throw error;
      await this.ensure(base, true);
      return this.send(
        base,
        route,
        method,
        body,
        this.server === base ? this.token : "",
      );
    }
  }
  async logout(base: string) {
    this.generation++;
    // Let any older rotation finish before removing the vault, so a delayed
    // disk write cannot restore a login the player explicitly cleared.
    await this.pending?.catch(() => {});
    await this.load().catch(() => {});
    const saved = this.saved,
      token = this.server === base ? this.token : "";
    this.saved = null;
    this.account = undefined;
    this.token = "";
    this.expires = 0;
    this.loaded = true;
    this.message = "";
    await this.vault.clear();
    try {
      await this.send(
        base,
        "/auth/logout",
        "POST",
        saved?.server === base ? { remember: saved.remember } : {},
        token,
      );
    } catch {
      /* Explicit local logout also works offline. */
    }
  }
}
