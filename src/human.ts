import type { Page } from "patchright";

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Mouse moves + scroll + idle — gives Akamai sensors real interaction telemetry. */
export async function simulateHumanBehavior(page: Page, durationMs = 8_000): Promise<void> {
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  const start = Date.now();

  while (Date.now() - start < durationMs) {
    const x = randomBetween(80, viewport.width - 80);
    const y = randomBetween(80, viewport.height - 80);
    const steps = Math.floor(randomBetween(8, 25));

    await page.mouse.move(x, y, { steps });
    await sleep(randomBetween(120, 450));

    if (Math.random() < 0.35) {
      await page.mouse.wheel(0, randomBetween(60, 220));
      await sleep(randomBetween(200, 600));
    }
  }
}

export async function randomIdle(page: Page, minMs = 800, maxMs = 2_000): Promise<void> {
  await sleep(randomBetween(minMs, maxMs));
}
