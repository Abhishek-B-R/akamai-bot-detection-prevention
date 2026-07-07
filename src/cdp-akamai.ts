import type { Page } from "puppeteer-core";
import { CONFIG } from "./config";
import { randomIdle } from "./human-puppeteer";

export const AKAMAI_COOKIE_NAMES = ["_abck", "bm_sz", "ak_bmsc"] as const;

const BLOCK_TITLE_PATTERNS = [
  /access denied/i,
  /blocked/i,
  /robot or human/i,
  /unusual traffic/i,
  /verify you are human/i,
];

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function extractDomain(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

export async function getAkamaiCookies(
  page: Page,
  domain: string,
): Promise<Record<string, string>> {
  const cookies = await page.cookies();
  const result: Record<string, string> = {};

  for (const name of AKAMAI_COOKIE_NAMES) {
    const match = cookies.find(
      (c) =>
        c.name === name &&
        (c.domain.includes(domain) || domain.includes(c.domain.replace(/^\./, ""))),
    );
    if (match) result[name] = match.value;
  }

  return result;
}

export function isAbckLikelyValid(abck: string | undefined): boolean {
  if (!abck) return false;
  if (abck.length < 80) return false;
  if (abck.endsWith("~-1~-1~-1") || abck.endsWith("~-1~")) return false;
  return true;
}

export async function isPageBlocked(page: Page): Promise<boolean> {
  if (page.isClosed()) return true;

  try {
    const title = await page.title();
    if (BLOCK_TITLE_PATTERNS.some((p) => p.test(title))) return true;

    const bodyText = await page.evaluate(() => (globalThis as any).document.body?.innerText?.slice(0, 2000) ?? "");
    if (/akamai|errors\.edgesuite\.net/i.test(bodyText) && /denied|blocked|error/i.test(bodyText)) {
      return true;
    }
  } catch {
    return true;
  }

  return false;
}

/** Short poll for _abck — skips if page already loaded fine. */
async function waitForSensorsBrief(page: Page, domain: string): Promise<void> {
  const deadline = Date.now() + CONFIG.sensorTimeoutMs;
  let lastAbck: string | undefined;
  let stableSince: number | null = null;

  while (Date.now() < deadline) {
    const cookies = await getAkamaiCookies(page, domain);
    const abck = cookies._abck;

    if (abck && cookies.bm_sz && isAbckLikelyValid(abck)) {
      if (abck === lastAbck) {
        if (stableSince === null) stableSince = Date.now();
        if (Date.now() - stableSince >= CONFIG.abckStableMs) return;
      } else {
        lastAbck = abck;
        stableSince = null;
      }
    }

    await sleep(CONFIG.sensorPollMs);
  }
}

/** Go straight to target URL — no homepage warmup, no UI typing. */
export async function navigateToTarget(page: Page, targetUrl: string): Promise<void> {
  const domain = extractDomain(targetUrl);
  console.log(`[nav] → ${targetUrl}`);

  await page.goto(targetUrl, { waitUntil: "networkidle2", timeout: 60_000 });

  if (page.isClosed()) {
    throw new Error("Browser page closed during navigation");
  }

  if (await isPageBlocked(page)) {
    throw new Error("Page blocked by Akamai");
  }

  // Brief sensor settle — don't block for minutes if page is already good
  await waitForSensorsBrief(page, domain);
  await randomIdle(page, 500, 1000);
}
