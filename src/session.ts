import { existsSync, mkdirSync } from "node:fs";
import type { BrowserContext } from "patchright";
import { CONFIG } from "./config";

export class SessionManager {
  private readonly sessionPath = CONFIG.sessionFile;

  ensureSessionDir(): void {
    if (!existsSync(CONFIG.sessionDir)) {
      mkdirSync(CONFIG.sessionDir, { recursive: true });
    }
  }

  hasStoredSession(): boolean {
    return existsSync(this.sessionPath);
  }

  getStorageStatePath(): string | undefined {
    return this.hasStoredSession() ? this.sessionPath : undefined;
  }

  async save(context: BrowserContext): Promise<void> {
    this.ensureSessionDir();
    await context.storageState({ path: this.sessionPath });
    console.log(`[session] Saved state → ${this.sessionPath}`);
  }

  async clear(): Promise<void> {
    if (existsSync(this.sessionPath)) {
      const { unlink } = await import("node:fs/promises");
      await unlink(this.sessionPath);
      console.log("[session] Cleared stored session");
    }
  }

  /** Quick health check: Akamai cookies still present and not obviously stale. */
  async isSessionHealthy(context: BrowserContext, domain: string): Promise<boolean> {
    const cookies = await context.cookies();
    const domainCookies = cookies.filter(
      (c) => c.domain.includes(domain) || domain.includes(c.domain.replace(/^\./, "")),
    );

    const abck = domainCookies.find((c) => c.name === "_abck");
    const bmSz = domainCookies.find((c) => c.name === "bm_sz");

    if (!abck || !bmSz) return false;

    // Expired cookies mean we need a fresh session
    if (abck.expires && abck.expires > 0 && abck.expires < Date.now() / 1000) {
      return false;
    }

    // Very short _abck values are usually pre-sensor placeholders
    if (abck.value.length < 80) return false;

    return true;
  }
}
