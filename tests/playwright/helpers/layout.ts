import { expect, type Locator, type Page } from "@playwright/test";

export async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

export async function assertInsideViewport(
  locator: Locator,
  page: Page,
  label: string
): Promise<void> {
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  expect(box, `${label}: element has no boundingBox (hidden or detached)`).not.toBeNull();
  expect(vp, `${label}: page has no viewport size`).not.toBeNull();
  if (!box || !vp) return;

  expect(box.width, `${label}: width must be > 0`).toBeGreaterThan(0);
  expect(box.height, `${label}: height must be > 0`).toBeGreaterThan(0);
  expect(box.x, `${label}: left edge clipped (${box.x} < 0)`).toBeGreaterThanOrEqual(-1);
  expect(box.y, `${label}: top edge clipped (${box.y} < 0)`).toBeGreaterThanOrEqual(-1);
  expect(
    box.x + box.width,
    `${label}: right edge clipped (${box.x + box.width} > ${vp.width})`
  ).toBeLessThanOrEqual(vp.width + 1);
  expect(
    box.y + box.height,
    `${label}: bottom edge clipped (${box.y + box.height} > ${vp.height})`
  ).toBeLessThanOrEqual(vp.height + 1);
}

export async function assertAllVisibleImagesLoaded(page: Page, label: string): Promise<void> {
  const broken = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll("img"));
    const candidates = imgs.filter((img) => {
      const rect = img.getBoundingClientRect();
      const style = window.getComputedStyle(img);
      const isVisible =
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.opacity !== "0";
      if (!isVisible) return false;
      // Ignore un-fetched lazy images that are still offscreen (vertically or horizontally).
      if (
        img.loading === "lazy" &&
        !img.complete &&
        (rect.top > window.innerHeight + 100 ||
          rect.bottom < -100 ||
          rect.left > window.innerWidth + 100 ||
          rect.right < -100)
      ) {
        return false;
      }
      return true;
    });
    return candidates
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute("src") || "<no-src>");
  });
  expect(broken, `${label}: broken visible image(s)`).toEqual([]);
}
