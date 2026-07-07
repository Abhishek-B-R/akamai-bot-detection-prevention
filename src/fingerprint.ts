import { platform } from "node:os";

/** Consistent browser fingerprint for one session — matches host OS so TLS/UA align. */
export interface BrowserFingerprint {
  userAgent: string;
  viewport: { width: number; height: number };
  locale: string;
  timezoneId: string;
  deviceScaleFactor: number;
  colorScheme: "light" | "dark";
}

const MAC_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
  { width: 1280, height: 800 },
  { width: 1680, height: 1050 },
] as const;

const WIN_VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1536, height: 864 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
] as const;

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function buildMacFingerprint(): BrowserFingerprint {
  const chromeMajor = 131;
  const viewport = pick(MAC_VIEWPORTS);
  const userAgent = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;

  return {
    userAgent,
    viewport,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    deviceScaleFactor: 2,
    colorScheme: "light",
  };
}

function buildWindowsFingerprint(): BrowserFingerprint {
  const chromeMajor = 131;
  const viewport = pick(WIN_VIEWPORTS);
  const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;

  return {
    userAgent,
    viewport,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    deviceScaleFactor: 1,
    colorScheme: "light",
  };
}

/** One fingerprint per scraper run; reused across all pages in the session. */
export function generateFingerprint(): BrowserFingerprint {
  const os = platform();
  if (os === "darwin") return buildMacFingerprint();
  if (os === "win32") return buildWindowsFingerprint();
  return buildMacFingerprint();
}
