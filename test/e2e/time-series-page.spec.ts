import { test, expect, type Page } from "@playwright/test";
import { popupProblems, wheelProblem } from "./fits.js";

/** Two years of weekday readings with a six-week hole in the middle, for three players. */
function games(): string {
  const lines = ["order_date,region,player,points"];
  let d = new Date(Date.UTC(2022, 0, 1));
  for (let i = 0; i < 700; i++) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !(i > 300 && i < 340)) {
      for (const p of ["MJ", "Shaq", "LeBron"]) {
        lines.push(`${d.toISOString().slice(0, 10)},${["East", "West"][i % 2]},${p},${20 + Math.round(10 * Math.sin(i / 30)) + (p === "MJ" ? 8 : p === "Shaq" ? 3 : 0) + (i % 7)}`);
      }
    }
    d = new Date(d.getTime() + 86_400_000);
  }
  return lines.join("\n");
}

async function openPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "games.csv", mimeType: "text/csv", buffer: Buffer.from(games()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).click();
  await expect(page.locator(".ts-page .ts-strip")).toContainText("Periods");
}

test("the Time Series tab reads the loaded table and says what it plots", async ({ page }) => {
  await openPage(page);
  const sentence = page.locator(".ts-page [data-ref=sentence]");
  await expect(sentence).toContainText(/Daily sum of points/);
  await expect(page.locator(".ts-page [data-ref=subline]")).toContainText("order_date");
  // Weekends never have rows here: that is said, not counted as missing.
  await expect(page.locator(".ts-insight", { hasText: /never have rows/ })).toContainText(/Saturdays and Sundays never have rows/);

  // Split by a category column, then pick one value.
  await page.locator(".ts-tok[data-tok=groupBy]").click();
  await page.locator(".ts-popover button", { hasText: "player" }).click();
  await expect(sentence).toContainText("for player");
  await page.locator(".ts-tok[data-tok=group]").click();
  await page.locator(".ts-popover button", { hasText: "MJ" }).click();
  await expect(sentence).toContainText("MJ");
});

test("forecast, decompose and patterns each draw from the worker", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  // AutoARIMA starts by itself and adds a row of its own, searching or finished.
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeGreaterThanOrEqual(12);
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeLessThanOrEqual(13);
  await page.locator(".ts-page [data-ref=hNum]").fill("30");
  await page.locator(".ts-page [data-ref=hNum]").press("Enter");
  await expect(page.locator(".ts-page [data-ref=hUnit]")).toHaveText("days");
  await expect(page.locator(".ts-page [data-ref=modelCard]")).toContainText("30 days each");

  await page.locator(".ts-modes [data-mode=decompose]").click();
  await expect(page.locator(".ts-page [data-ref=periodSeg] button").first()).toContainText(/Weekly|Yearly/);

  await page.locator(".ts-modes [data-mode=patterns]").click();
  await expect(page.locator(".ts-page [data-ref=patFacts]")).toContainText("Peak day");
  await expect(page.locator(".ts-page [data-ref=patGrid]")).toContainText("no time of day to profile");
});

test("clicking a period filters the Table to it, shown as dates", async ({ page }) => {
  await openPage(page);
  // The banner and the findings sit above the chart, so it starts below the fold: bring it into view first.
  const overlay = page.locator(".ts-page canvas[data-ref=heroOverlay]");
  await overlay.scrollIntoViewIfNeeded();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("no chart");
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await expect(page.locator(".view-tabs [aria-selected=true]")).toHaveText("Table");
  await expect(page.locator(".filter-chip-label")).toContainText(/order_date · \d{4}-\d{2}-\d{2} – \d{4}-\d{2}-\d{2}/);
});

test("several rows per date are a calm note (a total is one series), with one-click splits", async ({ page }) => {
  await openPage(page);
  const banner = page.locator(".ts-mixed");
  await expect(banner).toContainText("Each point is the total of several rows");
  await expect(banner).toHaveClass(/ts-mixed-note/);
  await expect(banner).toContainText("holds 3 rows");
  await expect(banner).toContainText("one per player");
  await expect(banner).toContainText("To follow one player instead");
  // How the rows combine is the headline's word: the note does not offer sum or mean.
  await expect(banner.getByRole("button", { name: /Average|Keep the/ })).toHaveCount(0);
  await expect(page.locator(".ts-strip")).toContainText("Frequency");

  // Last among rows at the same moment is arbitrary: the note turns into a warning.
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: /^last$/ }).first().click();
  await expect(banner).toContainText("Each point keeps the last of several rows");
  await expect(banner).not.toHaveClass(/ts-mixed-note/);
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: /^sum$/ }).first().click();

  // Got it hides the note, and it stays hidden when the aggregation changes.
  await banner.getByRole("button", { name: "Got it" }).click();
  await expect(banner).toBeHidden();
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: "mean" }).first().click();
  await expect(banner).toBeHidden();

  // A fresh page: one player at a time makes one series, and the banner goes.
  await openPage(page);
  await page.locator(".ts-mixed").getByRole("button", { name: "One player at a time" }).click();
  await expect(page.locator(".ts-page [data-ref=sentence]")).toContainText("for player");
  await expect(page.locator(".ts-mixed")).toBeHidden();
});

test("the several-series notice shows up to 100 example rows in a window that fits and scrolls", async ({ page }) => {
  await openPage(page);
  // A short laptop screen: the window must still fit, and its table scroll.
  await page.setViewportSize({ width: 1280, height: 620 });
  await page.locator(".ts-mixed").getByRole("button", { name: "Data peek" }).click();
  const dialog = page.getByRole("dialog", { name: "Rows behind this line" });
  await expect(dialog).toBeVisible();
  // Whole moments only: 33 days of 3 players is 99 rows, not a day cut in half.
  await expect(dialog.locator("tbody tr")).toHaveCount(99);
  await expect(dialog.locator(".ts-example-summary")).toContainText("99 of");
  await expect(dialog.locator(".ts-example-summary")).toContainText("each “player” is its own series");
  // The date, the column that tells the series apart and the measure come first.
  await expect(dialog.locator("thead th").nth(0)).toHaveText("order_date");
  await expect(dialog.locator("thead th").nth(1)).toHaveText("player");
  await expect(dialog.locator("thead th").nth(2)).toHaveText("points");
  // Each day is one band: the first day's three rows plain, the next three shaded.
  await expect(dialog.locator("tbody tr").nth(2)).not.toHaveClass(/ts-ex-band/);
  await expect(dialog.locator("tbody tr").nth(3)).toHaveClass(/ts-ex-band/);

  expect(await popupProblems(dialog)).toEqual([]);
  expect(await wheelProblem(page, dialog)).toBeNull();
  // The wheel over the table reaches its last row, with the header row still on top.
  const scroller = dialog.locator(".ts-example-scroll");
  const box = (await scroller.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 400);
  await expect.poll(async () => scroller.evaluate((node) => node.scrollTop + node.clientHeight >= node.scrollHeight - 1)).toBe(true);
  const head = (await dialog.locator("thead th").first().boundingBox())!;
  expect(Math.abs(head.y - box.y)).toBeLessThan(3);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("a series narrowed to one value: the peek shows that column next to the date, highlighted", async ({ page }) => {
  await openPage(page);
  const sentence = page.locator(".ts-page [data-ref=sentence]");
  await page.locator(".ts-tok[data-tok=groupBy]").click();
  await page.locator(".ts-popover button", { hasText: "region" }).click();
  await page.locator(".ts-tok[data-tok=group]").click();
  await page.locator(".ts-popover button", { hasText: "East" }).click();
  await expect(sentence).toContainText("East");
  // Each East day still holds three players: the notice stays, with its peek.
  await page.locator(".ts-mixed").getByRole("button", { name: "Data peek" }).click();
  const dialog = page.getByRole("dialog", { name: "Rows behind this line" });
  await expect(dialog.locator("thead th").nth(1)).toHaveText("region");
  await expect(dialog.locator("thead th").nth(1)).toHaveClass(/ts-ex-filter/);
  await expect(dialog.locator("tbody tr").first().locator("td").nth(1)).toHaveClass(/ts-ex-filter/);
  await expect(dialog.locator("tbody tr").first().locator("td").nth(1)).toHaveText("East");
  await expect(dialog.locator(".ts-example-summary")).toContainText("Only rows where “region” is “East”");
  expect(await popupProblems(dialog)).toEqual([]);
});

test("a Pivot View can be the source: its periods are read at its own grain, not aggregated again", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "games.csv", mimeType: "text/csv", buffer: Buffer.from(games()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  // Pivot View starts with a "Rows by order_date month" view.
  await page.locator(".view-tabs button", { hasText: "Pivot View" }).click();
  await page.locator(".view-tabs button", { hasText: "Time Series" }).click();
  await expect(page.locator(".ts-page .ts-strip")).toContainText("Periods");

  await page.locator(".ts-tok[data-tok=source]").click();
  await page.locator(".ts-popover button", { hasText: "Pivot View: Rows by order_date month" }).click();
  const sentence = page.locator(".ts-page [data-ref=sentence]");
  await expect(sentence).toContainText("Monthly");
  await expect(page.locator(".ts-page [data-ref=subline]")).toContainText("Periods of order_date (month)");
  await expect(page.locator(".ts-page [data-ref=why]")).toContainText("not aggregated again");
  await expect(page.locator(".ts-strip")).toContainText("Every month");
  // The grain is the view's own.
  await page.locator(".ts-tok[data-tok=grain]").click();
  await expect(page.locator(".ts-popover button")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Back to the Table's rows.
  await page.locator(".ts-tok[data-tok=source]").click();
  await page.locator(".ts-popover button", { hasText: "Table" }).click();
  await expect(page.locator(".ts-page [data-ref=subline]")).toContainText("Dates from");
});

test("decompose: half-hourly data splits into daily + weekly, and one click reads it at daily grain", async ({ page }) => {
  const lines = ["snapshot_time,occupied"];
  let t = Date.UTC(2026, 3, 1);
  for (let i = 0; i < 90 * 48; i++) {
    const d = new Date(t), hour = d.getUTCHours() + d.getUTCMinutes() / 60, wd = (d.getUTCDay() + 6) % 7;
    lines.push(`${d.toISOString().slice(0, 16).replace("T", " ")},${Math.round(50 + 30 * Math.sin(((hour - 6) / 24) * 2 * Math.PI) + (wd >= 5 ? -15 : 0) + (i % 5))}`);
    t += 30 * 60_000;
  }
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "park.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).click();
  await page.locator(".ts-modes [data-mode=decompose]").click();
  const seasons = page.locator(".ts-page [data-ref=periodSeg]");
  await expect(seasons).toContainText("Daily + weekly");

  const regrain = page.locator(".ts-page [data-ref=decGrain]");
  await expect(regrain).toHaveText(/Daily view/);
  await regrain.click();
  await expect(page.locator(".ts-page [data-ref=sentence]")).toContainText("Daily");
  await expect(page.locator(".ts-modes [data-mode=decompose]")).toHaveAttribute("aria-selected", "true");
  // Ninety days fit a weekly season; a yearly one is shown greyed, with what it needs.
  await expect(seasons.locator("button:not([disabled])")).toContainText(["Weekly"]);
  const yearly = seasons.locator("button[disabled]");
  await expect(yearly).toContainText("needs 733");
  await expect(yearly).toHaveAttribute("title", /This series has 90/);

  await expect(regrain).toHaveText(/Back to/);
  await regrain.click();
  await expect(seasons).toContainText("Daily + weekly");
});

test("the board validates on an expanding or rolling window, ranks by any measure, and explains them", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const card = page.locator(".ts-page [data-ref=modelCard]");
  await expect(card).toContainText("expanding window");
  await expect(card).toContainText(/MASE \d.*WAPE \d.*sMAPE \d/);

  await page.locator(".ts-fold[data-fold=hood]").click();
  await page.getByRole("button", { name: "Rolling window" }).click();
  await expect(page.getByRole("button", { name: "Rolling window" })).toHaveAttribute("aria-pressed", "true");
  await expect(card).toContainText(/each trained on the \d+ days before it \(rolling window\)/);

  // The measure's explainer opens from "Which one?" beside Judge by: a guide to choosing, then the chosen measure explained.
  const exp = page.locator(".ts-page [data-ref=metricExp]");
  await expect(exp).toBeHidden();
  // It opens and closes on the click itself, not on the next refit (it once waited for a background run to redraw).
  await page.getByRole("button", { name: "Which one?" }).click();
  await expect(exp).toBeVisible({ timeout: 500 });
  await page.getByRole("button", { name: "Which one?" }).click();
  await expect(exp).toBeHidden({ timeout: 500 });
  await page.getByRole("button", { name: "Which one?" }).click();
  await expect(exp).toBeVisible({ timeout: 500 });
  await expect(exp.locator(".ts-mg-row.on")).toContainText("MASE");
  await exp.locator(".ts-mg-row", { hasText: "typical miss in the column's own units" }).click();
  await expect(page.getByLabel("Judge by")).toHaveValue("mae");
  await expect(exp.locator(".ts-mg-row.on")).toContainText("MAE");
  await page.getByLabel("Judge by").selectOption("mase");
  await expect(exp).toContainText("MASE: mean absolute scaled error");
  await page.getByLabel("Judge by").selectOption("wape");
  await expect(exp).toContainText("WAPE: weighted absolute percentage error");
  await expect(exp).toContainText(/Its misses add up to [\d.]+% of the total/);
  await expect(page.locator("[data-ref=board] thead th").nth(1)).toContainText("WAPE");
  await expect(page.locator("[data-ref=board] tbody tr").first().locator("td").nth(1)).toHaveText(/%$/);
  await expect(page.locator("[data-ref=board] thead")).toContainText("Folds beaten");

  await expect(page.locator(".ts-page [data-ref=legend]")).toContainText(/Auto · /);
  await expect(page.locator(".ts-page [data-ref=boardNote]")).toContainText("Ranked by WAPE");
  await page.getByRole("button", { name: "Which model, and why?", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "Which model, and why?" });
  await expect(guide.locator(".ts-metric-table").last().locator("thead th")).toHaveText(["Metric", "Why it's good (strengths)", "When to use it", "Math (formula)"]);
  await expect(guide.locator(".ts-metric-table").last().locator("tbody tr")).toHaveCount(7);
  await expect(guide).toContainText("Overfitting");
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
});

test("Export offers the forecast, the series, the model scorecard and the backtest", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  // AutoARIMA starts by itself and adds a row of its own, searching or finished.
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeGreaterThanOrEqual(12);
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeLessThanOrEqual(13);
  const grab = async (item: string): Promise<string> => {
    await page.getByRole("button", { name: "Export ▾" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: item }).click()]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "");
  };
  const forecast = await grab("Forecast: future periods and bands");
  expect(forecast.split("\n")[0]).toContain("forecast,lo80,hi80,lo95,hi95");
  const series = await grab("Series and forecast: every period");
  expect(series).toContain("row_type");
  expect(series).toMatch(/,forecast,/);
  const models = await grab("Model scorecard: measures and parameters");
  expect(models.trim().split("\n")).toHaveLength(13);
  expect(models).toContain("ETS(A,");
  const backtest = await grab("Backtest detail: every fold, step and model");
  expect(backtest.split("\n")[0]).toContain("model,fold,fold_origin,step_ahead,period_start,actual,forecast,error");
  expect(backtest.trim().split("\n").length).toBeGreaterThan(100);
});

test("the data table says which rows are actual, filled or forecast", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  // AutoARIMA starts by itself and adds a row of its own, searching or finished.
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeGreaterThanOrEqual(12);
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeLessThanOrEqual(13);
  await page.getByRole("button", { name: "Show data table" }).click();
  await expect(page.getByRole("button", { name: "Hide data table" })).toHaveAttribute("aria-expanded", "true");
  const table = page.locator(".ts-page [data-ref=tableWrap]");
  await expect(table.locator("thead th").nth(1)).toHaveText("Status");
  await expect(table.locator("thead th").nth(2)).toContainText("Actual");
  await expect(table.locator("thead")).toContainText(/Forecast\s*\S/);
  await expect(table.locator("tr.ts-row-forecast").first()).toContainText("Forecast");
  await expect(table.locator("tr.ts-row-actual").first()).toContainText("Actual");
  await expect(table.locator(".ts-table-note")).toContainText("in view");
});

test("the mode bar stays in view while the page scrolls", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const host = page.locator(".timeseries-host");
  const top = (await host.boundingBox())!.y;
  await host.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(300);
  const bar = (await page.locator(".ts-modes").boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(top - 1);
  expect(bar.y).toBeLessThan(top + 70);
  // The bar is a whole row, not squashed, and opaque, so what scrolls under it does not show through.
  const row = (await page.locator(".ts-modebar").boundingBox())!;
  expect(row.height).toBeGreaterThan(bar.height);
  expect(await page.locator(".ts-modebar").evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  // And it still works from down there.
  await page.locator(".ts-modes [data-mode=explore]").click();
  await expect(page.locator(".ts-modes [data-mode=explore]")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".ts-modebar")).toBeVisible();
});

test("the simple method a forecast is judged against is named in the badge, tagged on the board, and one click away", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const badge = page.locator(".ts-page [data-ref=heroBadge]");
  const yard = badge.locator(".ts-yard");
  // The verdict and its checks are in How it was checked, open; the yardstick is inside.
  await page.locator(".ts-fold[data-fold=hood]").click();
  await expect(yard).toContainText("Compared with");
  const name = ((await yard.locator("b").textContent()) ?? "").trim();
  expect(name.length).toBeGreaterThan(2);
  // The board marks the same method, so the analyst can see where it ranks.
  await expect(page.locator("[data-ref=boardCompact] tr", { hasText: name }).first().locator(".ts-yardtag, .ts-simpletag")).toHaveCount(1);
  // One click makes it the forecast.
  await yard.getByRole("button", { name: "Use it instead" }).click();
  await expect(badge).toContainText("picked by you");
  await expect(badge.locator(".ts-badge-top b").first()).toHaveText(name);
});

test("the chart names the forecast model and how it did; Trend flexibility explains itself and draws its validation curve", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const badge = page.locator(".ts-page [data-ref=heroBadge]");
  // The verdict sits in How it was checked, which starts closed like the other cards under the hood.
  await expect(page.locator(".ts-page [data-ref=foldHood]")).toBeHidden();
  await page.locator(".ts-fold[data-fold=hood]").click();
  await expect(badge).toBeVisible();
  await expect(badge).toContainText(/Auto · /);
  // One verdict, in the words people ask in, and the three questions answered in order.
  await expect(badge.locator(".ts-verdict")).toHaveText(/^(Reliable|Use with care|Can't judge yet)$/);
  await expect(badge.locator(".ts-qa-q")).toContainText(["Does it beat a simple method?", "Is it the best available?", "Can you trust the shaded band?"]);
  await expect(badge.locator(".ts-qa-row").first()).toContainText(/less error than|no better than|too little history|did better on data it never saw|beats repeating|beat repeating the last year in only|did poorly/);
  // The strip and the findings say the same word as the badge, not a second grade.
  const word = (await badge.locator(".ts-verdict").textContent()) ?? "";
  await expect(page.locator(".ts-page [data-ref=strip]")).toContainText(word);
  // On Forecast the strip and the findings rail give way to the answer card; the findings sit in Notes on this series,
  // without a second forecast card.
  await expect(page.locator(".ts-page [data-ref=strip]")).toBeHidden();
  await page.locator(".ts-fold[data-fold=notes]").click();
  const notes = page.locator(".ts-page [data-ref=foldNotes]");
  await expect(notes.locator(".ts-insight").first()).toBeVisible();
  await expect(notes).not.toContainText("Forecast ·");
  await page.locator(".ts-modes [data-mode=explore]").click();
  await expect(page.locator(".ts-page .ts-rail [data-ref=insights]")).toContainText(`Forecast · ${word}`);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  await expect(page.locator(".ts-page")).not.toContainText(/Heads up:|error vs naive|Holds up|Middling|Doubtful/);
  await expect(badge).not.toContainText("lead");
  await expect(page.locator(".ts-fold[data-fold=compare]")).toHaveAttribute("aria-expanded", "false");
  // The numbers behind the verdict are in the same card.
  const detail = page.locator(".ts-page [data-ref=heroDetail]");
  await expect(detail).toContainText(/repeating the last cycle at the same horizons, over \d+ backtest folds · MASE \d\.\d\d/);
  await expect(detail).toContainText(/Unseen-data check: selected on backtests 1–\d+; on backtest \d+, kept unseen until the selection was made, it ranked #\d of 8/);
  // The scatter of every model on top, then every model in one list, lowest error first, the pick marked Auto.
  const answer = page.locator("[data-ref=answer]");
  await expect(answer.locator("g.ts-pt").first()).toBeVisible();
  // The long explanation is folded into one link.
  const howto = answer.locator(".ts-howto");
  await expect(howto.locator("p")).toBeHidden();
  await howto.locator("summary").click();
  await expect(howto.locator("p")).toContainText(/Each dot is a model.+benchmark/);
  await expect(answer.locator(".ts-pick-side")).toContainText(/Auto-selected model.+Accuracy · backtests.+Accuracy · unseen data/s);
  await expect(answer.locator(".ts-pk-ring")).toHaveCount(1);
  await expect(answer.locator(".ts-pk-tag")).toContainText("FORECASTING");
  await expect(answer.locator(".ts-pk-dot.best")).toHaveCount(1);
  const compact = page.locator("[data-ref=boardCompact]");
  await expect(compact.locator("thead th")).toHaveCount(4);
  await expect(compact.locator("tr[data-model]")).toHaveCount(12, { timeout: 30_000 });
  await expect(compact.locator(".ts-group")).toHaveCount(0);
  const ratios = (await compact.locator("tr[data-model] .ts-ratio").allTextContents()).map((t) => parseFloat(t));
  expect(ratios).toEqual([...ratios].sort((p, q) => p - q));
  await expect(compact.locator("tr[data-model] .ts-autotag")).toHaveCount(1);
  await expect(page.locator("[data-ref=board] thead")).toContainText("Unseen fold");
  await expect(page.locator(".ts-page [data-ref=flexNote]")).toContainText(/ridge \(L2\) penalty of λ = /);
  // Trend flexibility sits in the board, in the row straight under the one model it changes, and survives a refit.
  await expect(page.locator('[data-ref=board] tr[data-model="reg"] + tr.ts-flexrow [data-ref=flex]')).toBeVisible();
  await page.locator("[data-ref=board] [data-ref=flex]").fill("8");
  await expect(page.locator("[data-ref=board] [data-ref=flexOut]")).toHaveText("8 · Bendy");
  await expect(page.locator('[data-ref=board] tr[data-model="reg"] + tr.ts-flexrow [data-ref=flex]')).toHaveValue("8", { timeout: 30_000 });
  await page.getByRole("button", { name: "Check every setting" }).click();
  const curve = page.locator(".ts-page [data-ref=flexCurve]");
  await expect(curve.locator("svg circle")).toHaveCount(10, { timeout: 30_000 });
  await expect(curve).toContainText(/Lowest at \d+/);
  await expect(curve).toContainText(/Suggested: \d+/);
});

test("Explore can plot the difference from n periods earlier, and gap choices state their rule", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-page [data-ref=diffPresets] button", { hasText: "weekly" }).click();
  await expect(page.locator(".ts-page [data-ref=diffOn]")).toBeChecked();
  await expect(page.locator(".ts-page [data-ref=legend]")).toContainText("points − points 7 days earlier");
  await expect(page.locator(".ts-page [data-ref=diffNote]")).toContainText(/Mean change .* SD/);
  await page.locator(".ts-page [data-ref=diffLag]").fill("1");
  await page.locator(".ts-page [data-ref=diffLag]").press("Enter");
  await expect(page.locator(".ts-page [data-ref=legend]")).toContainText("1 day earlier");
  await page.locator(".ts-page [data-ref=diffOn]").uncheck();
  await expect(page.locator(".ts-page [data-ref=legend]")).not.toContainText("earlier");

  await page.locator(".ts-tok[data-tok=gaps]").click();
  const smart = page.locator(".ts-popover button", { hasText: "filled smartly" });
  await expect(smart).toContainText(/Gaps of up to \d+ days? \(a quarter of the shortest season, 7\)/);
  await expect(page.locator(".ts-popover button", { hasText: /^filled with the nearby typical value/ })).toContainText("t ± k·");
});

test("Deep check tests the pick against every rival, by horizon, for calibration and in its residuals", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  // AutoARIMA starts by itself and adds a row of its own, searching or finished.
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeGreaterThanOrEqual(12);
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeLessThanOrEqual(13);
  await page.locator(".ts-fold[data-fold=hood]").click();
  await page.getByRole("button", { name: "Deep check", exact: true }).click();
  const box = page.locator(".ts-page [data-ref=deepBox]");
  await expect(box).toBeVisible();
  await expect(box.locator("section").first().locator("tbody tr")).toHaveCount(11);
  await expect(box).toContainText("Diebold–Mariano");
  await expect(box).toContainText("Error by steps ahead");
  await expect(box).toContainText("Are the bands honest?");
  await expect(box).toContainText(/Ljung–Box: Q = [\d.]+ on \d+ lags, p = /);
  await expect(page.getByRole("button", { name: "Run deep check again" })).toBeVisible();
});

test("each model has a technical page with its equations, this series' fit and its sources", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  // AutoARIMA starts by itself and adds a row of its own, searching or finished.
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeGreaterThanOrEqual(12);
  await expect.poll(async () => page.locator("[data-ref=board] tbody tr:not(.ts-flexrow)").count()).toBeLessThanOrEqual(13);
  await page.locator(".ts-fold[data-fold=compare]").click();
  await page.getByRole("button", { name: "How Best smoothing works" }).click();
  const win = page.getByRole("dialog", { name: "How the forecasts work" });
  await expect(win.locator("h2").nth(1)).toContainText("Best smoothing");
  await expect(win).toContainText("On this series");
  await expect(win).toContainText("AICc = −2 ln L + 2k");
  await expect(win).toContainText("Where this differs from the textbook");
  // A citation jumps to the Sources list and shows what it was used for.
  await win.locator("a.ts-cite", { hasText: "Hyndman & Khandakar (2008)" }).first().click();
  await expect(win.locator("h2").nth(1)).toContainText("Sources and credits");
  await expect(win.locator("#src-forecastpkg")).toContainText("Journal of Statistical Software, 27(3)");
  await expect(win).toContainText("no code was copied from other projects");
  // Topics.
  await win.getByRole("button", { name: "How Auto chooses" }).click();
  await expect(win).toContainText("Diebold–Mariano test");
  await win.getByRole("button", { name: "Seasons: testing and removing them" }).click();
  await expect(win).toContainText("Cleveland");
  await page.keyboard.press("Escape");
  await expect(win).toHaveCount(0);
  // The same window opens from the button beside the guide.
  await page.locator(".ts-fold[data-fold=hood]").click();
  await page.getByRole("button", { name: "How the models work" }).click();
  await expect(page.getByRole("dialog", { name: "How the forecasts work" })).toBeVisible();
});

test("a slow calculation shows a Calculating pill with a spinner, and quick ones show nothing", async ({ page }) => {
  // Hold the worker's answer for a series for 700 ms so the wait is long enough to notice.
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    (window as unknown as { __slowTs: boolean }).__slowTs = false;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]) {
      const m = message as { type?: string } | null;
      if (m?.type === "getTimeSeries" && (window as unknown as { __slowTs: boolean }).__slowTs) {
        window.setTimeout(() => (post as (...a: unknown[]) => void).call(this, message, ...rest), 700);
        return;
      }
      (post as (...a: unknown[]) => void).call(this, message, ...rest);
    } as typeof Worker.prototype.postMessage;
  });
  await openPage(page);
  const busy = page.locator(".ts-page [data-ref=busy]");
  await expect(busy).toBeHidden();
  await page.evaluate(() => { (window as unknown as { __slowTs: boolean }).__slowTs = true; });
  await page.locator(".ts-modes [data-mode=forecast]").click();
  await page.getByRole("button", { name: "More settings" }).click();
  await page.locator(".ts-page [data-ref=hPresets] button").first().click();
  await expect(busy).toBeVisible();
  await expect(busy).toContainText("Calculating");
  await expect(busy.locator(".ts-spinner")).toBeVisible();
  await expect(busy).toBeHidden({ timeout: 5000 });
  // Without the delay a change answers in milliseconds and the pill never appears.
  await page.evaluate(() => { (window as unknown as { __slowTs: boolean }).__slowTs = false; });
  await page.locator(".ts-page [data-ref=hPresets] button").nth(1).click();
  await page.waitForTimeout(400);
  await expect(busy).toBeHidden();
});

test("Transform under the hood asks for a power transformation and the model card says what happened", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  await page.locator(".ts-fold[data-fold=hood]").click();
  const seg = page.locator("[data-ref=trSeg]");
  await expect(seg.locator("button[data-tr=none]")).toHaveAttribute("aria-pressed", "true");
  await seg.locator("button[data-tr=log]").click();
  await expect(seg.locator("button[data-tr=log]")).toHaveAttribute("aria-pressed", "true");
  // Applied (the series is above zero) or declined with the reason: either way the card says so.
  await expect(page.locator("[data-ref=modelCard]")).toContainText(/Transform\s*(Box-Cox with λ = 0\.00 \(the log, as you chose\)|Asked for, but not applied)/);
  await seg.locator("button[data-tr=none]").click();
  await expect(page.locator("[data-ref=modelCard]")).not.toContainText("Transform");
});

test("a text column of months is offered as the date, and one click makes the page usable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const rows = ["month,sales"];
  for (let i = 0; i < 36; i++) rows.push(`${2022 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")},${100 + i * 3 + (i % 12)}`);
  await page.locator('input[type="file"]').setInputFiles({ name: "monthly.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).first().click();
  // The page says plainly what is missing, and the fix is its first button.
  await expect(page.locator(".ts-page .page-empty-title")).toHaveText("No dates in this table");
  const offer = page.locator(".ts-page .page-empty").getByRole("button", { name: "Use month as dates" });
  await expect(offer).toBeVisible({ timeout: 20_000 });
  await offer.click();
  await expect(page.locator(".ts-page [data-ref=empty]")).toBeHidden({ timeout: 20_000 });
});

test("an error code in the measure is called out, and one click treats it as missing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const rows = ["date,pm25"];
  for (let i = 0; i < 120; i++) rows.push(`${new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)},${i % 9 === 4 ? -999 : 12 + (i % 7) * 2}`);
  await page.locator('input[type="file"]').setInputFiles({ name: "sensor.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).first().click();
  const banner = page.locator(".ts-page [data-ref=sentinel]");
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button[data-val=mean]").click();
  await expect(banner).toBeVisible({ timeout: 20_000 });
  await expect(banner).toContainText("-999");
  await banner.locator("button[data-sentinel]").click();
  await expect(banner).toBeHidden({ timeout: 20_000 });
});

test("a column that moves the series is offered as a driver with the error it cuts, and one click adds it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  let seed = 9;
  const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  const rows = ["date,demand,temp_c,pressure"];
  for (let i = 0; i < 400; i++) {
    const temp = 20 + 6 * Math.sin((2 * Math.PI * i) / 365) + 9 * rnd();
    const demand = 500 + 40 * Math.sin((2 * Math.PI * i) / 7) + 12 * (temp - 20) + 40 * rnd();
    rows.push(`${new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)},${demand.toFixed(1)},${temp.toFixed(1)},${(1000 + 30 * rnd()).toFixed(1)}`);
  }
  await page.locator('input[type="file"]').setInputFiles({ name: "demand.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).first().click();
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: "mean" }).first().click();
  await page.locator(".ts-page button", { hasText: "Show all" }).first().click();
  const finding = page.locator(".ts-page").getByText("cuts the error by").first();
  await expect(finding).toBeVisible({ timeout: 30_000 });
  await expect(finding).toContainText("temp_c");
  await page.locator(".ts-page button", { hasText: "Add temp_c" }).first().click();
  await expect(page.locator(".ts-page .ts-drv:not(.add)").first()).toContainText("temp_c", { timeout: 20_000 });
});

test("a holiday region can be chosen on the page, and the calendar is then offered as a driver", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const { holidaysBetween } = await import("../../src/data/timeseries/holidays");
  const start = Date.UTC(2023, 0, 1), n = 365 * 3;
  const hol = new Set(holidaysBetween("AU-WA", start, start + n * 86_400_000).map((h) => h.ms));
  let seed = 4;
  const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  const rows = ["date,sales"];
  for (let i = 0; i < n; i++) {
    const t = start + i * 86_400_000;
    rows.push(`${new Date(t).toISOString().slice(0, 10)},${(hol.has(t) ? 40 : 100 + 20 * Math.sin((2 * Math.PI * i) / 7) + 3 * rnd()).toFixed(1)}`);
  }
  await page.locator('input[type="file"]').setInputFiles({ name: "shop.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).first().click();
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: "mean" }).first().click();
  const chip = page.locator(".ts-tok[data-tok=holidays]");
  await expect(chip).toHaveText("not set", { timeout: 20_000 });
  await chip.click();
  await page.locator(".ts-popover button", { hasText: "Western Australia" }).first().click();
  await expect(chip).toContainText("Western Australia");
  await page.locator(".ts-page button", { hasText: "Show all" }).first().click();
  await expect(page.locator(".ts-page").getByText("Public holiday cuts the error by").first()).toBeVisible({ timeout: 30_000 });
});

test("the verdict says why Auto chose its model, and the scatter picks another in place", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const badge = page.locator(".ts-page [data-ref=heroBadge]");
  const answer = page.locator("[data-ref=answer]");
  // Beside the scatter: why Auto chose its model, in one plain sentence.
  const why = answer.locator(".ts-pick-side .ts-why");
  await expect(why).toContainText(/\w/, { timeout: 30_000 });
  await expect(why).not.toContainText("Picked by you");
  // The three checks are in How it was checked, open, with their answers in view.
  await page.locator(".ts-fold[data-fold=hood]").click();
  await expect(badge.locator(".ts-badge-more > summary .ts-chk")).toHaveCount(3);
  await expect(badge.locator(".ts-qa")).toBeVisible();
  const dots = answer.locator("g.ts-pt");
  expect(await dots.count()).toBeGreaterThanOrEqual(8);
  // Hover a dot: its card has its errors and fitted values.
  const other = answer.locator("g.ts-pt:not(.shown)").first();
  const id = (await other.getAttribute("data-pcard"))!;
  // Centre the plot: scrolled only "if needed", the dot lands under the sticky tab bar.
  await answer.locator(".ts-pick-fig").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await other.hover();
  // Visible, not only present: the card must not sit inside a folded section.
  await expect(page.locator(".ts-page [data-ref=pcard]")).toBeVisible();
  await expect(page.locator(".ts-page [data-ref=pcard]")).toContainText(/Backtests \d\.\d\d× · unseen data/);
  // Click it: the chart shows it, the ring moves, and the verdict says it was picked by hand. The page stays put.
  const before = await page.evaluate(() => window.scrollY);
  await other.click();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(5);
  await expect(answer.locator(`g.ts-pt.shown[data-pcard="${id}"]`)).toHaveCount(1);
  await expect(badge).toContainText("picked by you");
  // The panel says it is your choice and weighs it against Auto's; the why line gives way to that comparison.
  await expect(answer.locator(".ts-dc-kick")).toHaveText("Selected by you");
  await expect(answer.locator(".ts-dc-vs")).toContainText("Against the auto-selected model");
  await expect(why).toHaveCount(0);
  // Back to Auto undoes it.
  await answer.getByRole("button", { name: "Back to Auto" }).click();
  await expect(answer.locator(".ts-dc-kick")).toHaveText("Auto-selected model");
  await expect(why).not.toContainText("Picked by you");
  // The Model select in the toolbar says Auto, and choosing a model there does what a click on its dot does.
  const modelSel = page.locator(".ts-page [data-ref=modelSel]");
  await expect(modelSel).toHaveValue("auto");
  await modelSel.selectOption(id);
  await expect(answer.locator(`g.ts-pt.shown[data-pcard="${id}"]`)).toHaveCount(1);
  await expect(modelSel).toHaveValue(id);
  await modelSel.selectOption("auto");
  await expect(why).not.toContainText("Picked by you");
  // Enter on a focused dot picks it, and focus stays on that dot through the redraw.
  const third = answer.locator("g.ts-pt:not(.shown)").nth(1);
  const id3 = (await third.getAttribute("data-pcard"))!;
  await third.focus();
  await page.keyboard.press("Enter");
  await expect(answer.locator(`g.ts-pt.shown[data-pcard="${id3}"]`)).toHaveCount(1);
  await expect(answer.locator(`g.ts-pt[data-pcard="${id3}"]`)).toBeFocused();
});

test("hovering or focusing a model's name shows its tier, how many values it fits and what they are", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const fold = page.locator(".ts-fold[data-fold=compare]");
  if ((await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
  const card = page.locator(".ts-page [data-ref=pcard]");
  await page.locator(".ts-board-compact [data-pcard=ets]").hover({ timeout: 30_000 });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Full smoothing");
  await expect(card).toContainText(/Fits about \d+ values/);
  await expect(card).toContainText("α (alpha)");
  await page.mouse.move(5, 5);
  await expect(card).toBeHidden();
  await page.locator(".ts-board-compact [data-pcard=comb]").focus();
  await expect(card).toContainText("none of its own");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

test("the forecast verdict says the typical miss in the series' own units and as a share of the total, by name", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  // In the verdict, in How it was checked.
  await page.locator(".ts-fold[data-fold=hood]").click();
  const miss = page.locator(".ts-page .ts-miss").first();
  await expect(miss).toBeVisible();
  await expect(miss).toContainText("(MAE)");
  await expect(miss).toContainText("(WAPE)");
  await expect(miss).toContainText("per day");
});

test("on a seasonal series the latest change is shown with the season taken out, and says so", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const rows = ["date,units"];
  for (let i = 0; i < 400; i++) rows.push(`${new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)},${(100 + 40 * Math.sin((2 * Math.PI * i) / 7) + (i % 5) * 0.2).toFixed(1)}`);
  await page.locator('input[type="file"]').setInputFiles({ name: "weekly.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).first().click();
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: "mean" }).first().click();
  await expect(page.locator(".ts-strip")).toContainText("seasonally adjusted", { timeout: 20_000 });
});

test("Decompose shows a typical week and a typical year, not just the wave laid end to end", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/");
  const rows = ["date,sales"];
  for (let i = 0; i < 365 * 4; i++) rows.push(`${new Date(Date.UTC(2022, 0, 1 + i)).toISOString().slice(0, 10)},${(200 + 25 * Math.sin((2 * Math.PI * i) / 7) + 40 * Math.sin((2 * Math.PI * i) / 365.25) + (i % 9) * 0.3).toFixed(1)}`);
  await page.locator('input[type="file"]').setInputFiles({ name: "d.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Time Series" }).first().click();
  await page.locator(".ts-tok[data-tok=agg]").click();
  await page.locator(".ts-popover button", { hasText: "mean" }).first().click();
  await page.locator(".ts-modes [data-mode=decompose]").click();
  const figs = page.locator("[data-ref=seasonFigs]");
  await expect(figs).toContainText("A typical week", { timeout: 20_000 });
  await expect(figs).toContainText("A typical year");
  await expect(figs.locator("figure").first().locator("text", { hasText: "Mon" })).toBeVisible();
});

test("Patterns shows the full series chart, and a click folds it to a strip", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=patterns]").click();
  const fold = page.locator(".ts-page [data-ref=heroFold]");
  const hero = page.locator(".ts-page [data-ref=hero]");
  await expect(fold).toContainText("Fold the series chart");
  await expect.poll(async () => (await hero.boundingBox())!.height).toBeGreaterThan(200);
  await fold.click();
  await expect(fold).toContainText("Show the full series chart");
  await expect.poll(async () => (await hero.boundingBox())!.height).toBeLessThan(90);
});

test("the decision card says whose choice the model is, its two scores, and the forecast in words", async ({ page }) => {
  await openPage(page);
  const card = page.locator(".ts-page [data-ref=answerCard]");
  await expect(card).toBeHidden();
  await page.locator(".ts-modes [data-mode=forecast]").click();
  await expect(card.locator(".ts-ac-h")).toHaveText(/^The forecast About .+ a day over the next \d+ days, most likely between .+ and .+$/);
  await expect(card).toContainText("Typical miss so far");
  // Whether the series is stationary, in a word, with the tests one click away.
  const stat = card.locator(".ts-ac-stat");
  await expect(stat.locator("b")).toHaveText(/^(Stationary|Stationary once de-seasoned|Trend-stationary|Not stationary)$/);
  await expect(card.locator(".ts-ac-statmore")).toHaveCount(0);
  await stat.getByRole("button", { name: "The tests ▾" }).click();
  await expect(card.locator(".ts-ac-statmore")).toContainText("KPSS on the raw series, level");
  // Step 1 is the measure, at the top of the card, not assumed out of sight.
  await expect(card.locator(".ts-decide-head").getByLabel("Judge by")).toHaveValue("mase");
  // The decision comes first: the auto-selected model, with its error on the backtests and on unseen data, each over the benchmark's.
  await expect(card.getByRole("button", { name: "Auto-selected" })).toHaveAttribute("aria-pressed", "true");
  const side = card.locator(".ts-pick-side");
  await expect(side.locator(".ts-dc-kick")).toHaveText("Auto-selected model");
  await expect(side.locator(".ts-dc-scores b")).toHaveText([/^\d\.\d\d×$/, /^(\d\.\d\d×|–)$/]);
  await expect(side.locator(".ts-dc-checks li")).toHaveCount(3);
  // Choosing another model says so, compares it with Auto's, and Auto is one click back.
  await card.locator("select[data-choose]").selectOption({ index: 2 });
  await expect(side.locator(".ts-dc-kick")).toHaveText("Selected by you");
  await expect(side.locator(".ts-dc-vs")).toContainText(/Against the auto-selected model, .+ on the backtests/);
  await expect(card.locator(".ts-choice-hint")).toContainText("Auto would select");
  await card.getByRole("button", { name: "Auto-selected" }).click();
  await expect(side.locator(".ts-dc-kick")).toHaveText("Auto-selected model");
  // Peak and low are on the chart; the card no longer repeats them.
  await expect(card).not.toContainText("Peak");
  const [download] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Export this forecast" }).click()]);
  expect(download.suggestedFilename()).toMatch(/-forecast\.csv$/);
  // Everything under the hood starts closed.
  await expect(page.locator(".ts-fold[aria-expanded=true]")).toHaveCount(0);
  await page.locator(".ts-modes [data-mode=explore]").click();
  await expect(card).toBeHidden();
});

test("each finding shows two lines, and More opens the rest", async ({ page }) => {
  await openPage(page);
  const more = page.locator(".ts-insights .ts-more").first();
  await expect(more).toBeVisible({ timeout: 20_000 });
  const p = more.locator("xpath=preceding-sibling::p[1]");
  const closed = (await p.boundingBox())!.height;
  await more.click();
  await expect(more).toContainText("Less");
  expect((await p.boundingBox())!.height).toBeGreaterThan(closed);
});

test("the simplest yardstick is named for the cycle it copies on this series", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const compact = page.locator("[data-ref=boardCompact]");
  await page.locator(".ts-fold[data-fold=compare]").click();
  await expect(compact).toContainText(/Same day last week/, { timeout: 20_000 });
  await expect(compact).not.toContainText("Repeat last cycle");
});

test("the band levels can be set, are remembered, and the outer band can be turned off", async ({ page }) => {
  await openPage(page);
  await page.locator(".ts-modes [data-mode=forecast]").click();
  const inner = page.locator(".ts-page [data-ref=bandInner]");
  const outer = page.locator(".ts-page [data-ref=bandOuter]");
  // Bands are under More settings: out of sight until asked for.
  await expect(inner).toBeHidden();
  await page.getByRole("button", { name: "More settings" }).click();
  await expect(page.locator(".ts-page [data-ref=moreBtn]")).toHaveAttribute("aria-expanded", "true");
  await expect(inner).toHaveValue("80");
  await expect(outer).toHaveValue("95");
  await expect(page.locator(".ts-page [data-ref=legend]")).toContainText("80% and 95% range");
  await inner.fill("90");
  await inner.press("Tab");
  await outer.fill("99");
  await outer.press("Tab");
  await expect(page.locator(".ts-page [data-ref=legend]")).toContainText("90% and 99% range");
  // An outer band that is not wider than the inner one is the same as none.
  await outer.fill("85");
  await outer.press("Tab");
  await expect(page.locator(".ts-page [data-ref=legend]")).toContainText("90% range");
  await expect(page.locator(".ts-page [data-ref=legend]")).not.toContainText("% and");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("turbofuzz.timeseries.bands") ?? "{}"));
  expect(stored).toEqual({ inner: 90, outer: 0 });
});
