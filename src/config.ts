export const CONFIG = {
  targetUrl:
    process.env.TARGET_URL ??
    "https://www.godaddy.com/en-in/domainsearch/find?domainToCheck=abhishekbr.com",
  sessionDir: ".session",
  sessionFile: ".session/godaddy-state.json",
  headless: false,
  /** Max sensor wait after page load (ms) */
  sensorTimeoutMs: 15_000,
  /** _abck stable window before we stop waiting (ms) */
  abckStableMs: 1_500,
  sensorPollMs: 400,
  screenshotPath: "bot_bypass_test.png",
  cdpUrl: process.env.CDP_URL ?? "http://127.0.0.1:9222",
  useCdp: process.env.USE_CDP === "1",
} as const;
