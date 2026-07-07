import type { BrowserContext, Page, Response } from "patchright";
import { CONFIG } from "./config";
import { randomIdle, simulateHumanBehavior } from "./human";

export const AKAMAI_COOKIE_NAMES = ["_abck", "bm_sz", "ak_bmsc"] as const;

const BLOCK_TITLE_PATTERNS = [
  /access denied/i,
  /blocked/i,
  /robot or human/i,
  /unusual traffic/i,
  /verify you are human/i,
];

const BLOCK_BODY_PATTERNS = [
  /akamai/i,
  /reference\s*#\d/i,
  /errors\.edgesuite\.net/i,
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function extractDomain(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

export async function getAkamaiCookies(
  context: BrowserContext,
  domain: string,
): Promise<Record<string, string>> {
  const cookies = await context.cookies();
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

/** Heuristic: _abck must exist, be long enough, and not be a known failure suffix. */
export function isAbckLikelyValid(abck: string | undefined): boolean {
  if (!abck) return false;
  if (abck.length < 80) return false;
  // Common invalid terminal states from failed sensor submissions
  if (abck.endsWith("~-1~-1~-1") || abck.endsWith("~-1~")) return false;
  return true;
}

export async function isPageBlocked(page: Page): Promise<boolean> {
  if (page.isClosed()) return true;

  try {
    const title = await page.title();
    if (BLOCK_TITLE_PATTERNS.some((p) => p.test(title))) return true;

    const bodyText = await page.evaluate(() => (globalThis as any).document?.body?.innerText?.slice(0, 2000) ?? "");
    if (BLOCK_BODY_PATTERNS.some((p) => p.test(bodyText)) && /denied|blocked|error/i.test(bodyText)) {
      return true;
    }
  } catch {
    return true;
  }

  return false;
}

export async function waitForAkamaiSensors(
  page: Page,
  context: BrowserContext,
  domain: string,
): Promise<boolean> {
  const deadline = Date.now() + CONFIG.sensorTimeoutMs;
  let lastAbck: string | undefined;
  let stableSince: number | null = null;

  console.log("[akamai] Waiting for sensor scripts…");

  // Run human behavior in parallel while polling cookies
  const humanTask = simulateHumanBehavior(page, CONFIG.sensorTimeoutMs - 5_000);

  while (Date.now() < deadline) {
    const cookies = await getAkamaiCookies(context, domain);
    const abck = cookies._abck;
    const bmSz = cookies.bm_sz;

    if (abck && bmSz && isAbckLikelyValid(abck)) {
      if (abck === lastAbck) {
        if (stableSince === null) stableSince = Date.now();
        if (Date.now() - stableSince >= CONFIG.abckStableMs) {
          await humanTask.catch(() => {});
          console.log("[akamai] Sensors settled — _abck stable");
          return true;
        }
      } else {
        lastAbck = abck;
        stableSince = null;
        console.log("[akamai] _abck updated, waiting for stability…");
      }
    }

    await sleep(CONFIG.sensorPollMs);
  }

  await humanTask.catch(() => {});
  console.warn("[akamai] Sensor wait timed out");
  return false;
}

/** Visit a URL, run sensors, and confirm the page isn't blocked. */
export async function visitAndPassSensors(
  page: Page,
  context: BrowserContext,
  url: string,
  label: string,
): Promise<Response | null> {
  const domain = extractDomain(url);
  console.log(`[nav] ${label} → ${url}`);

  let response: Response | null = null;
  try {
    response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
  } catch {
    console.warn(`[nav] ${label} domcontentloaded timeout — continuing sensor wait`);
  }

  await randomIdle(page, 1200, 2500);

  if (await isPageBlocked(page)) {
    throw new Error(`${label}: page blocked before sensor execution`);
  }

  const sensorsOk = await waitForAkamaiSensors(page, context, domain);

  if (page.isClosed()) {
    throw new Error(`${label}: browser page closed during sensor execution`);
  }

  if (await isPageBlocked(page)) {
    throw new Error(`${label}: page blocked after sensor execution`);
  }

  if (!sensorsOk) {
    const cookies = await getAkamaiCookies(context, domain);
    if (!isAbckLikelyValid(cookies._abck)) {
      throw new Error(`${label}: Akamai sensors did not produce a valid _abck cookie`);
    }
  }

  await randomIdle(page, 1500, 3000);
  return response;
}

