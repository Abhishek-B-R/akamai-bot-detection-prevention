import { CONFIG } from "./src/config";
import { isCdpAvailable, connectCdp, activePage, disconnectCdp } from "./src/cdp";
import { ensureChromeRunning } from "./src/ensure-chrome";
import {
  extractDomain,
  getAkamaiCookies,
  isAbckLikelyValid,
  isPageBlocked,
  navigateToTarget,
} from "./src/cdp-akamai";

async function main(): Promise<void> {
  if (!CONFIG.useCdp && process.env.AUTO_START_CHROME !== "0") {
    await ensureChromeRunning();
  } else if (!await isCdpAvailable()) {
    console.error("\n[error] CDP Chrome is not running on port 9222.");
    console.error("Start it first:\n  bun run chrome\n");
    console.error("Then run:\n  bun run start\n");
    process.exit(1);
  }

  console.log("[mode] CDP — attached to real Chrome (Akamai-safe)");
  const browser = await connectCdp();
  const page = await activePage(browser);
  const domain = extractDomain(CONFIG.targetUrl);

  try {
    console.log(`[target] ${CONFIG.targetUrl}`);

    await navigateToTarget(page, CONFIG.targetUrl);

    const cookies = await getAkamaiCookies(page, domain);
    console.log(`[result] _abck valid: ${isAbckLikelyValid(cookies._abck)}`);
    console.log(`[result] bm_sz present: ${Boolean(cookies.bm_sz)}`);
    console.log(`[result] blocked: ${await isPageBlocked(page)}`);
    console.log(`[result] title: ${await page.title()}`);

    await page.screenshot({ path: CONFIG.screenshotPath, fullPage: true });
    console.log(`[result] Screenshot → ${CONFIG.screenshotPath}`);

    if (await isPageBlocked(page)) {
      throw new Error("Scrape blocked by Akamai after all bypass steps");
    }
  } finally {
    await disconnectCdp(browser);
    await browser.close()
  }
}

main().catch((err) => {
  console.error("[fatal]", err instanceof Error ? err.message : err);
  process.exit(1);
});
