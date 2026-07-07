# Bot Detection Prevention — Akamai Bypass for GoDaddy

A scraper that bypasses **Akamai Bot Manager** on GoDaddy's domain search by attaching to **real Chrome** via CDP instead of launching an automated browser.

Works on residential WiFi, mobile networks, and public VPNs — because the core problem is **automation fingerprinting**, not just IP reputation.

---

## Quick start

```sh
bun install

# Scrape a domain (~15–20 seconds)
TARGET_URL="https://www.godaddy.com/en-in/domainsearch/find?domainToCheck=example.com" bun run start
```

Chrome auto-starts if it isn't already running. Output: logs + `bot_bypass_test.png`.

### Optional commands

```sh
# Start Chrome manually first
bun run chrome

# Diagnose network-level blocks (no browser)
bun run check
```

### Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `TARGET_URL` | `abhishekbr.com` search URL | Full GoDaddy domain search URL |
| `CDP_URL` | `http://127.0.0.1:9222` | Chrome DevTools Protocol endpoint |
| `CHROME_PROFILE_DIR` | `/tmp/godaddy-chrome` | Chrome user-data directory |
| `AUTO_START_CHROME` | `1` (enabled) | Set to `0` to require manual `bun run chrome` |
| `USE_CDP` | `0` | Force CDP-only mode (no auto-start) |

---

## The problem: what Akamai actually checks

GoDaddy uses **Akamai Bot Manager**. It is not one check — it is a stack of layers:

| Layer | What Akamai looks at | What kills naive scrapers |
|-------|----------------------|---------------------------|
| **Network** | IP reputation, TLS fingerprint (JA3/JA4) | Datacenter IPs, wrong TLS from automation Chrome |
| **Headers** | `sec-ch-ua`, `sec-fetch-*`, order and values | Fake or mismatched headers from `fetch` or curl |
| **Fingerprint** | Canvas, WebGL, fonts, screen, timezone | Headless Chrome, wrong OS in UA vs TLS |
| **Sensors (JS)** | `bmak.js` runs in browser, collects telemetry | Script cannot run or returns bad data |
| **Session** | `_abck`, `bm_sz`, `ak_bmsc` cookies | Missing or invalid cookies on next request |

If any layer fails, you get **Access Denied** from `errors.edgesuite.net` — often before the real page loads.

---

## What the original approach did (and why it failed)

The first version looked like this:

```ts
patchright.chromium.launch({ headless: false, args: ['--disable-blink-features=AutomationControlled'] })
→ newContext with Windows UA on a Mac
→ page.goto(targetUrl)
→ wait 30 seconds
→ screenshot
```

Problems:

1. **Patchright launches Chrome** — Akamai can fingerprint automation-launched browsers (CDP connection, launch flags, TLS differences).
2. **Windows UA on macOS** — TLS says Mac, headers say Windows. Mismatch = bot.
3. **Manual stealth args** — Patchright already patches these; adding more can conflict.
4. **No Akamai awareness** — No check for `_abck`, block pages, or sensor completion.

On many networks, even **plain `curl`** got HTTP 403. That showed the block was not only bad scraping logic — the **automation-launched browser** was the main issue.

---

## The insight that fixed everything

GoDaddy works in a **normal browser** on the same machine. Same IP, same laptop — only *how the browser was opened* differed.

The fix was not better fake headers. It was:

> **Do not launch an automated browser. Attach to real Chrome that Akamai already trusts.**

That is **CDP (Chrome DevTools Protocol)** attach.

```
Patchright launch (BLOCKED):
  Script launches Chrome → automation fingerprints → Akamai 403

CDP attach (WORKS):
  Real Chrome starts → script connects via port 9222 → same browser humans use → GoDaddy loads
```

---

## How a run works (step by step)

When you run `bun run start`:

### 1. `index.ts` — orchestrator

The main entry point:

1. Ensures Chrome is running with CDP (`ensureChromeRunning`)
2. Connects via puppeteer (`connectCdp`)
3. Navigates to your URL (`navigateToTarget`)
4. Validates cookies and block state
5. Takes a screenshot
6. Disconnects and closes Chrome

### 2. `src/ensure-chrome.ts` — auto-start Chrome

Checks `http://127.0.0.1:9222/json/version`. If nothing responds, it spawns Chrome:

```
--remote-debugging-port=9222       # opens CDP API
--remote-allow-origins=*          # lets puppeteer connect via WebSocket
--user-data-dir=/tmp/godaddy-chrome # separate profile, not your daily Chrome
```

**Why a separate profile?** Scraping does not mess with your personal cookies/logins, and CDP can attach cleanly.

**Why auto-start?** Without it, the scraper used to fall back to patchright launch → instant Akamai block.

### 3. `src/cdp.ts` — connect to Chrome

Uses **puppeteer-core** (not full puppeteer — no bundled Chromium).

```ts
puppeteer.connect({ browserURL: "http://127.0.0.1:9222" })
```

**Why puppeteer-core instead of patchright for CDP?**

- Patchright's `connectOverCDP` hangs under **Bun** (WebSocket compatibility issue).
- Patchright's CDP connect also errored with `Browser.setDownloadBehavior` on user-started Chrome.
- Puppeteer-core's `connect({ browserURL })` works reliably with Bun.

`activePage()` picks an open tab or creates one — avoids attaching to a tab you already closed.

### 4. `src/cdp-akamai.ts` — Akamai-specific logic

**`navigateToTarget`** — goes **directly** to your `TARGET_URL`. No homepage warmup, no typing in the search box.

**`waitForSensorsBrief`** — after load, polls cookies for up to 15 seconds:

- `_abck` — Akamai's main bot score cookie (long, signed value)
- `bm_sz` — sensor submission receipt

Waits until `_abck` is valid and stable for ~1.5s.

**`isAbckLikelyValid`** — heuristics:

- Must exist and be long (>80 chars)
- Must not end with `~-1~-1~-1` (failed sensor signature)

**`isPageBlocked`** — detects Access Denied pages by title/body patterns.

### 5. `src/config.ts` — configuration

| Setting | Default | Purpose |
|---------|---------|---------|
| `TARGET_URL` | GoDaddy search URL | Which domain to check (via env) |
| `sensorTimeoutMs` | `15000` | Max wait for Akamai sensors |
| `abckStableMs` | `1500` | How long `_abck` must stay unchanged |
| `cdpUrl` | `http://127.0.0.1:9222` | CDP endpoint |
| `screenshotPath` | `bot_bypass_test.png` | Output screenshot |

### 6. `scripts/start-chrome.sh` — manual Chrome start

Same flags as `ensure-chrome.ts`, for when you want Chrome open before running.

### 7. `check.ts` — diagnostic

Runs a plain `fetch` to GoDaddy **without a browser**. If that gets 403, the block is at network/TLS level (curl-like clients). Useful for debugging: is it IP or automation?

---

## Legacy files (in repo, not used by main flow)

Built for the **patchright launch** path that was abandoned:

| File | Purpose |
|------|---------|
| `src/browser.ts` | Patchright launch + old CDP via patchright |
| `src/akamai.ts` | Same Akamai logic for patchright `Page` |
| `src/navigate.ts` | Homepage warmup + UI search typing |
| `src/human.ts` / `human-puppeteer.ts` | Mouse wiggle / scroll simulation |
| `src/fingerprint.ts` | OS-matched UA, viewport, timezone |
| `src/session.ts` | Save/restore cookies to `.session/` |

Fingerprint, session, and human behavior matter when you are **faking** a browser. With CDP attach, **real Chrome already has a real fingerprint** — so most of that became unnecessary for the working path.

---

## Why it works on VPN too

Public VPN IPs are often flagged. You might expect harder blocks.

But the failure mode here was **automation detection**, not purely IP:

- Patchright launch → fingerprinted as bot → 403 even on home WiFi
- Real Chrome via CDP → passes Akamai → works on home WiFi, mobile, VPN

VPN can still cause CAPTCHAs or rate limits on some sites. For GoDaddy domain search, CDP + real Chrome cleared the wall that was being hit.

---

## Akamai cookies (quick reference)

When a page loads successfully, you will typically see:

| Cookie | Role |
|--------|------|
| `bm_sz` | Set when sensor JS runs and submits telemetry |
| `_abck` | Access token; HMAC-signed bot score. Must be valid on subsequent requests |
| `ak_bmsc` | Short-lived session anomaly cookie (sometimes present) |

The scraper logs whether `_abck` and `bm_sz` look good after each run.

---

## Project structure

```
Bot-detection-prevention/
├── index.ts                 # Main entry — run this
├── check.ts                 # Network diagnostic
├── scripts/start-chrome.sh  # Optional manual Chrome start
└── src/
    ├── config.ts            # URLs, timeouts, env vars
    ├── ensure-chrome.ts     # Auto-start CDP Chrome
    ├── cdp.ts               # Puppeteer connect/disconnect
    ├── cdp-akamai.ts        # Navigate + Akamai checks (active path)
    ├── human-puppeteer.ts   # Tiny random delay
    ├── browser.ts           # Patchright launch (legacy)
    ├── akamai.ts            # Patchright Akamai helpers (legacy)
    ├── navigate.ts          # Warmup / UI search (legacy)
    ├── fingerprint.ts       # Fake fingerprint (legacy)
    ├── session.ts           # Cookie persistence (legacy)
    └── human.ts             # Mouse simulation (legacy)
```

---

## Mental model

1. **Akamai checks the whole stack** — not just IP.
2. **Launching Chrome from automation** leaves fingerprints Akamai catches.
3. **CDP attach** = control a browser that is already real.
4. **puppeteer-core + Bun** connects reliably; patchright CDP attach did not.
5. **Go straight to the URL** — sensors run on the target page; no need for homepage warmup.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `CDP Chrome is not running` | Port 9222 closed | Run `bun run chrome` or let auto-start run |
| `Page blocked by Akamai` | Using patchright launch path | Use CDP mode (default `bun run start`) |
| `browser page closed during…` | Closed Chrome mid-run | Keep the window open until finished |
| `check` shows 403 but browser works | Network/TLS block for non-browser clients | Use CDP path, not curl/fetch |
| Hangs forever on landing page | Old warmup flow | Current code goes direct to `TARGET_URL` |

---

## Dependencies

- **[patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright)** — Patched Playwright (legacy launch path; Akamai-aware patches)
- **[puppeteer-core](https://github.com/puppeteer/puppeteer)** — CDP attach to real Chrome (active path)
- **[Bun](https://bun.sh)** — Runtime

---

## Disclaimer

For educational and personal use. Respect GoDaddy's terms of service and robots policies. The authors are not responsible for misuse of this code.
