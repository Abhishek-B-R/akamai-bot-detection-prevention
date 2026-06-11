import * as patchright from "patchright";
import type { Browser, BrowserContext } from "patchright";
import { CONFIG } from "./config";
import type { BrowserFingerprint } from "./fingerprint";
import { SessionManager } from "./session";

export interface BrowserSetup {
  browser: Browser;
  context: BrowserContext;
  fingerprint: BrowserFingerprint;
  /** false when attached via CDP — don't close the user's Chrome */
  ownsBrowser: boolean;
}

/**
 * Real Chrome via patchright, or attach to a manually started Chrome via CDP.
 */
export async function launchBrowser(
  fingerprint: BrowserFingerprint,
  sessionManager: SessionManager,
): Promise<BrowserSetup> {
  const storageState = sessionManager.getStorageStatePath();

  if (CONFIG.useCdp) {
    console.log(`[browser] Attaching via CDP → ${CONFIG.cdpUrl}`);
    const browser = await patchright.chromium.connectOverCDP(CONFIG.cdpUrl);
    const context =
      browser.contexts()[0] ??
      await browser.newContext({
        userAgent: fingerprint.userAgent,
        viewport: fingerprint.viewport,
        locale: fingerprint.locale,
        timezoneId: fingerprint.timezoneId,
        deviceScaleFactor: fingerprint.deviceScaleFactor,
        colorScheme: fingerprint.colorScheme,
        storageState,
      });

    console.log("[browser] CDP attached — using your real Chrome session");
    return { browser, context, fingerprint, ownsBrowser: false };
  }

  const browser = await patchright.chromium.launch({
    headless: CONFIG.headless,
    channel: "chrome",
  });

  const context = await browser.newContext({
    userAgent: fingerprint.userAgent,
    viewport: fingerprint.viewport,
    locale: fingerprint.locale,
    timezoneId: fingerprint.timezoneId,
    deviceScaleFactor: fingerprint.deviceScaleFactor,
    colorScheme: fingerprint.colorScheme,
    javaScriptEnabled: true,
    storageState,
  });

  console.log(
    `[browser] Chrome launched | UA: ${fingerprint.userAgent.slice(0, 55)}… | session: ${storageState ? "restored" : "new"}`,
  );

  return { browser, context, fingerprint, ownsBrowser: true };
}
