import { spawn } from "node:child_process";
import { CONFIG } from "./config";
import { isCdpAvailable } from "./cdp";

const CHROME_PATH =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PROFILE_DIR = process.env.CHROME_PROFILE_DIR ?? "/tmp/godaddy-chrome";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Start Chrome with CDP if nothing is listening on the configured port. */
export async function ensureChromeRunning(): Promise<void> {
  if (await isCdpAvailable()) {
    console.log(`[chrome] Already running → ${CONFIG.cdpUrl}`);
    return;
  }

  console.log("[chrome] Not detected — starting CDP Chrome…");
  console.log(`[chrome] Profile: ${PROFILE_DIR}`);

  const child = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${new URL(CONFIG.cdpUrl).port || "9222"}`,
      "--remote-allow-origins=*",
      `--user-data-dir=${PROFILE_DIR}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { detached: true, stdio: "ignore" },
  );
  child.unref();

  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if (await isCdpAvailable()) {
      console.log(`[chrome] Ready → ${CONFIG.cdpUrl}`);
      return;
    }
  }

  throw new Error(
    `Chrome did not open CDP on ${CONFIG.cdpUrl} within 20s.\n` +
      "Run manually: bun run chrome",
  );
}
