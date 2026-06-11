import type { BrowserContext, Page } from "patchright";
import {
  extractDomain,
  getAkamaiCookies,
  isAbckLikelyValid,
  isPageBlocked,
  visitAndPassSensors,
  waitForAkamaiSensors,
} from "./akamai";
import { randomIdle } from "./human";

/** Extract domain name from a domainsearch URL or return the raw query. */
export function domainFromTargetUrl(targetUrl: string): string | null {
  try {
    const q = new URL(targetUrl).searchParams.get("domainToCheck");
    return q?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Navigate via the homepage search UI — mimics a real user instead of cold deep-linking.
 * Falls back to direct URL if the search box isn't found.
 */
export async function navigateToDomainSearch(
  page: Page,
  context: BrowserContext,
  warmupUrl: string,
  targetUrl: string,
): Promise<void> {
  await visitAndPassSensors(page, context, warmupUrl, "warmup");
  await randomIdle(page, 1500, 3000);

  const domainQuery = domainFromTargetUrl(targetUrl);
  if (!domainQuery) {
    await visitAndPassSensors(page, context, targetUrl, "target");
    return;
  }

  console.log(`[nav] UI search → ${domainQuery}`);

  const searchSelectors = [
    'input[name="domainToCheck"]',
    'input[data-testid="domain-search-input"]',
    'input[placeholder*="domain" i]',
    'input[type="search"]',
    'input[type="text"]',
  ];

  let filled = false;
  for (const selector of searchSelectors) {
    const input = page.locator(selector).first();
    if (await input.isVisible({ timeout: 2000 }).catch(() => false)) {
      await input.click();
      await randomIdle(page, 300, 700);
      await input.fill(domainQuery);
      filled = true;
      console.log(`[nav] Typed domain into ${selector}`);
      break;
    }
  }

  if (!filled) {
    console.warn("[nav] Search input not found — falling back to direct URL");
    await visitAndPassSensors(page, context, targetUrl, "target");
    return;
  }

  await randomIdle(page, 500, 1200);

  const submitSelectors = [
    'button[data-testid="domain-search-button"]',
    'button[type="submit"]',
    'input[type="submit"]',
  ];

  let submitted = false;
  for (const selector of submitSelectors) {
    const btn = page.locator(selector).first();
    if (await btn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await btn.click();
      submitted = true;
      console.log(`[nav] Submitted via ${selector}`);
      break;
    }
  }

  if (!submitted) {
    await page.keyboard.press("Enter");
    console.log("[nav] Submitted via Enter key");
  }

  await randomIdle(page, 2000, 4000);

  const hostname = extractDomain(page.url());
  if (await isPageBlocked(page)) {
    throw new Error("post-search: page blocked after UI navigation");
  }

  const sensorsOk = await waitForAkamaiSensors(page, context, hostname);
  if (!sensorsOk) {
    const cookies = await getAkamaiCookies(context, hostname);
    if (!isAbckLikelyValid(cookies._abck)) {
      throw new Error("post-search: sensors did not settle after UI navigation");
    }
  }
}
