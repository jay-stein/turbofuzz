import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

const BIRDS = ["rob", "tom", "davo"];
const SPECIES = Array.from({ length: 13 }, (_, i) => `species${String(i + 1).padStart(2, "0")}`);

/** Three birds on their own loops, plus a roost where all three sit; a sex for each row and one of 13 species. */
function birds(): string {
  const lines = ["bird_name,sex,species,lat,lon"];
  for (let i = 0; i < 90; i++) {
    // More rows for the earlier species, so the most common are known: species01..10 keep colours, 11..13 are Other.
    const species = SPECIES[12 - Math.min(12, Math.floor(Math.sqrt(i * 1.9)))]!;
    lines.push(`${BIRDS[i % 3]},${i % 2 === 0 ? "m" : "f"},${species},${(50 + (i % 3) * 2 + Math.sin(i) * 0.8).toFixed(3)},${(-2 + (i % 3) * 3 + Math.cos(i) * 0.8).toFixed(3)}`);
  }
  for (let i = 0; i < 9; i++) lines.push(`${BIRDS[i % 3]},m,species01,52.000,1.000`);
  return lines.join("\n");
}

async function openMap(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "birds.csv", mimeType: "text/csv", buffer: Buffer.from(birds()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Map" }).click();
  await expect(page.locator(".map-page canvas.chart-canvas")).toBeVisible();
}

const keyNames = (page: Page, group = 0) => page.locator(".map-key-group").nth(group).locator(".map-key-name");

test("a text column colours the default one-dot-per-place map, with a key that hides values and picks their colours", async ({ page }) => {
  await openMap(page);
  await expect(page.locator('.map-page select[aria-label="Map display mode"]')).toHaveValue("places");
  const colour = page.locator('.map-page select[aria-label="Colour column"]');
  // Not greyed out for one dot per place any more.
  await expect(colour.locator("option", { hasText: "bird_name" })).toBeEnabled();
  await colour.selectOption({ label: "bird_name (Category)" });
  await expect(page.locator(".map-key-title").first()).toHaveText("bird_name");
  await expect(keyNames(page)).toHaveText(["davo", "rob", "tom"]);

  // Hiding a value strikes it through in the key.
  await keyNames(page).filter({ hasText: "tom" }).click();
  await expect(page.locator(".map-key-entry").filter({ hasText: "tom" })).toHaveClass(/off/);
  await keyNames(page).filter({ hasText: "tom" }).click();
  await expect(page.locator(".map-key-entry").filter({ hasText: "tom" })).not.toHaveClass(/off/);

  // The swatch picks the value's own colour.
  const fill = () => page.locator(".map-key-entry").filter({ hasText: "rob" }).locator("path").getAttribute("fill");
  const before = await fill();
  await page.getByRole("button", { name: "Colour of rob" }).click();
  await page.locator(".chart-selection-bar .chart-swatch, .chart-selection .chart-swatch").last().click();
  await expect.poll(fill).not.toBe(before);
});

test("past ten values the rest share a grey Other, and shapes come from a second column, in the export too", async ({ page }) => {
  await openMap(page);
  const colour = page.locator('.map-page select[aria-label="Colour column"]');
  await colour.selectOption({ label: "species (Category)" });
  await expect(keyNames(page)).toHaveCount(11);
  await expect(keyNames(page).last()).toHaveText("Other");
  await expect(keyNames(page).first()).toHaveText("species01");

  await colour.selectOption({ label: "bird_name (Category)" });
  await page.locator('.map-page select[aria-label="Dot shape"]').selectOption({ label: "sex" });
  await expect(page.locator(".map-key-title")).toHaveText(["bird_name", "sex"]);
  // Most rows first: the roost's rows are all m.
  await expect(keyNames(page, 1)).toHaveText(["m", "f"]);
  const shapes = await page.locator(".map-key-group").nth(1).locator("path").evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
  expect(new Set(shapes).size).toBe(2);
  await keyNames(page).filter({ hasText: "tom" }).click();

  await page.getByRole("button", { name: "Export map" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".context-menu .context-item", { hasText: "Interactive web page" }).click()]);
  const html = readFileSync((await download.path())!, "utf8");
  const data = JSON.parse(/<script type="application\/json" id="map-data">([\s\S]*?)<\/script>/.exec(html)![1]!.replace(/\\u003c/g, "<")) as {
    dots: { shapes?: string[]; frames: { s?: number[]; m?: (number[] | 0)[]; tips: string[][] }[] };
    legend: { classes: { label: string }[]; shapes?: { title: string; classes: { label: string }[] } };
  };
  // The key travels, without the value switched off, and the shapes and split places with it.
  expect(data.legend.classes.map((item) => item.label)).toEqual(["davo", "rob"]);
  expect(data.legend.shapes?.classes.map((item) => item.label)).toEqual(["m", "f"]);
  expect(data.dots.shapes?.length).toBe(8);
  const frame = data.dots.frames[0]!;
  expect(new Set(frame.s).size).toBe(2);
  const split = (frame.m ?? []).filter((entry) => entry !== 0);
  expect(split).toHaveLength(1);
  expect(frame.tips.some((lines) => lines.some((line) => /^bird_name: .*rob 3.*davo 3|^bird_name: .*davo 3.*rob 3/.test(line)))).toBe(true);

  // The page draws it with no errors.
  const viewer = await page.context().newPage();
  const errors: string[] = [];
  viewer.on("pageerror", (error) => errors.push(error.message));
  await viewer.setContent(html);
  await expect(viewer.locator(".legend")).toContainText("sex");
  expect(errors).toEqual([]);
});

test("stepping through the days keeps each bird's colour and shape, and a place's colours follow that day's rows", async ({ page }) => {
  // Each bird on its own track over three days; on day 2 rob and tom share the roost, on day 3 only davo is there.
  const lines = ["bird_name,sex,date_time,lat,lon"];
  BIRDS.forEach((bird, b) => {
    for (let day = 1; day <= 3; day++) {
      for (let k = 0; k < 4; k++) lines.push(`${bird},${b === 1 ? "f" : "m"},2013-08-0${day} 0${k}:00:00,${(50 + b * 2 + k * 0.1).toFixed(3)},${(-2 + b * 3 + day * 0.2).toFixed(3)}`);
    }
  });
  lines.push("rob,m,2013-08-02 09:00:00,52.000,1.000", "tom,f,2013-08-02 09:00:00,52.000,1.000", "davo,m,2013-08-03 09:00:00,52.000,1.000");
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "tracks.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Map" }).click();
  const card = page.locator(".map-card");
  await card.locator('select[aria-label="Colour column"]').selectOption({ label: "bird_name (Category)" });
  await card.locator('select[aria-label="Dot shape"]').selectOption({ label: "sex" });
  await card.locator(".chart-animate-btn").click();
  await expect(card.getByRole("combobox", { name: "Frame length" })).toHaveValue("day");
  await expect(keyNames(page)).toHaveText(["davo", "rob", "tom"]);

  await page.getByRole("button", { name: "Export map" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".context-menu .context-item", { hasText: "Interactive web page" }).click()]);
  const html = readFileSync((await download.path())!, "utf8");
  const data = JSON.parse(/<script type="application\/json" id="map-data">([\s\S]*?)<\/script>/.exec(html)![1]!.replace(/\\u003c/g, "<")) as {
    dots: { colors: string[]; frames: { c: number[]; s?: number[]; m?: (number[] | 0)[]; tips: string[][] }[] };
  };
  const frames = data.dots.frames;
  expect(frames).toHaveLength(3);
  // Every frame has three birds' colours, not one colour for all, and two shapes for the two sexes.
  for (const frame of frames) {
    expect(new Set(frame.c).size).toBeGreaterThanOrEqual(3);
    expect(new Set(frame.s).size).toBe(2);
  }
  // The roost is split on day 2 only (rob and tom), and is davo's alone on day 3.
  expect((frames[0]!.m ?? []).filter((entry) => entry !== 0)).toHaveLength(0);
  expect((frames[1]!.m ?? []).filter((entry) => entry !== 0)).toHaveLength(1);
  expect((frames[2]!.m ?? []).filter((entry) => entry !== 0)).toHaveLength(0);
  expect(frames[1]!.tips.some((tip) => tip.some((line) => /^bird_name: .*rob 1.*tom 1/.test(line)))).toBe(true);
});
