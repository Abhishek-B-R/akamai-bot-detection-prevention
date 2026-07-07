import { CONFIG } from "./src/config";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function main(): Promise<void> {
  const ip = await fetch("https://ifconfig.me/ip").then((r) => r.text());
  console.log(`[check] Public IP: ${ip.trim()}`);

  const resp = await fetch(CONFIG.targetUrl, {
    headers: { "User-Agent": UA },
    redirect: "manual",
  });

  console.log(`[check] curl-like fetch → HTTP ${resp.status}`);
  const text = await resp.text();
  const title = text.match(/<title>([^<]*)</i)?.[1] ?? "(no title)";
  console.log(`[check] Title: ${title}`);

  if (resp.status === 403 || /access denied/i.test(title)) {
    console.log("\n[check] BLOCKED at Akamai edge — before any browser automation runs.");
    console.log("[check] This is network/TLS/IP level, not a bug in the scraper.");
    console.log("[check] Try:");
    console.log("  1. Open https://www.godaddy.com/en-in in normal Chrome — does it load?");
    console.log("  2. If yes, use CDP mode:");
    console.log(
      "     /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 --user-data-dir=/tmp/godaddy-chrome",
    );
    console.log("     USE_CDP=1 bun run index.ts");
    process.exit(1);
  }

  console.log("[check] Network looks OK — bun run index.ts should work.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
