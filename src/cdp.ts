import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { CONFIG } from "./config";

export async function isCdpAvailable(url = CONFIG.cdpUrl): Promise<boolean> {
  try {
    const res = await fetch(`${url}/json/version`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function connectCdp(url = CONFIG.cdpUrl): Promise<Browser> {
  return puppeteer.connect({ browserURL: url, defaultViewport: null });
}

/** Pick an open tab or open a fresh one — avoids stale closed tabs after reconnect. */
export async function activePage(browser: Browser): Promise<Page> {
  const pages = await browser.pages();
  const open = pages.find((p) => !p.isClosed());
  if (open) return open;
  return browser.newPage();
}

export async function disconnectCdp(browser: Browser): Promise<void> {
  browser.disconnect();
}
