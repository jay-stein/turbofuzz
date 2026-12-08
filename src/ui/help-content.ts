export interface HelpBlock {
  kind: "p" | "list" | "note";
  text?: string;
  items?: string[];
}

export interface HelpSection {
  id: string;
  title: string;
  summary: string;
  blocks: HelpBlock[];
}

function p(text: string): HelpBlock {
  return { kind: "p", text };
}

function list(...items: string[]): HelpBlock {
  return { kind: "list", items };
}

function note(text: string): HelpBlock {
  return { kind: "note", text };
}

/**
 * In-app user guide. Authored as structured data so it is bundled with the app
 * and works fully offline (no fetches, no external docs site).
 */
export const HELP_SECTIONS: readonly HelpSection[] = [
  {
    id: "getting-started",
    title: "Getting started",
    summary: "Load a file or paste rows, then fix what the app flags.",
    blocks: [
      p(
        "Drop a file on the start screen, click to browse, or paste rows. Supported formats: CSV/TSV/PSV/TXT, JSON, Excel (.xlsx/.xls), Parquet and ZIP/GZ/BZ2 archives. Everything is parsed on your device — the file is never uploaded. Files estimated above about 8 million cells ask how to proceed first: take the first 100,000 rows as a sample, load everything anyway, or cancel — and if a file still exhausts browser memory the worker restarts cleanly with an explanation instead of hanging the tab.",
      ),
      p(
        "A workbook with several worksheets lists them (up to 100), all ticked. Untick what you don't want (a contents page, say), or click None and tick just the ones you need: one ticked loads on its own, several are stacked into one table. Stacked sheets need the same columns (the order may differ; rows are lined up by column name), and a column excel_worksheetname says which sheet each row came from; untick it to leave it out.",
      ),
      p(
        "After loading you land in the workspace: filters on the left, the table in the middle, and the Data QA strip on top. Chips above columns and in the sidebar say View: when they narrow the table and Fix: when they change data. View chips replace any current filters with just that issue; fixes ask for confirmation first. When a header has more than two fixes they collapse into a Fix issues menu.",
      ),
      list(
        "Click a View chip to isolate that issue, then confirm a Fix action to apply it — every fix is reversible from the Recipe.",
        "Columns carry a logical type — Text, Category, Integer, Number, Date, Date & time, Time of day, Duration, Boolean, ID — inferred from the values and changeable from the header dropdown. Date stays a calendar date; a timestamp keeps its time-of-day (and any zone offset); ambiguous clock text such as 09:30 stays text until you choose an interpretation.",
        "Click a column name to read about it: completeness, profile, distribution, most common values and findings. Clicking only informs. Right-click a header (or press Shift+F10 on its name) for every action on the column, grouped as Fix / View / Column / Clean / Transform / Check, with submenus and a search box: type to find any action. Parameter-free cleans (Trim, UPPERCASE, lowercase, Title Case, Convert to number, Keep only numbers, Keep only text, formula escaping) apply instantly with an Undo toast; Convert to date opens the date format window (the format it guessed, every other format, or your own, with a preview), the same as changing the type to Date;configurable operations open their panel with that column (and operation) already selected. Drag the divider on a header's right edge to resize it (double-click the divider to reset).",
        "Use Export… when you are done; the dialog states exactly which rows will be written, with an optional first-N subset.",
        "Ten tabs, all always available: Table, Overview, Clean, Pivot View and Chart, then, after a thin green divider, the deeper tools: Time Series, Map, Outliers, Clusters and Relationships. Keys 1–9 and 0 reach them in that order.",
        "The header Theme control cycles Auto / Light / Dark — Auto follows your operating system.",
        "Help (this drawer) is searchable; the Chart tab shows a chart of the current result set and exports it as a PNG.",
      ),
    ],
  },
  {
    id: "commands",
    title: "Command bar",
    summary: "“Enter a command” (Ctrl/⌘+K) reaches navigation, cleaning, transforms and outputs.",
    blocks: [
      p(
        "Open “Enter a command” in the toolbar or press Ctrl/⌘+K. Start typing to filter suggestions, use the arrow keys to choose, and Enter to run. Data-changing commands ask for confirmation and land in Recipe.",
      ),
      list(
        "Navigation — overview, table, pivot view, quality (the score details), chart, help; outliers, relationships, forecast and map open the deeper tools.",
        "Mode — research · general · mode research.",
        "Columns — rename notes memo · type amount number · drop notes · dropempty · merge region · headercase snake.",
        "Clean — upper/lower/title/trim (or “all”), number, date, datetime, repair, replace notes \"old\" with \"new\", escape.",
        "Transform — round amount 2 · fill amount median · knn amount 5 · split notes on , · splitregex notes on \\d+ · group region sum amount · dedupe last · melt keep region, year · combine dates · winsorize amount 1 · flag amount.",
        "Filter and sort — filter region active · filter amount 10..20 · sort amount desc · clear filters.",
        "Output — chart region · chart · export · recipe · stats.",
        "Workspace — shuffle · copy · tiles · goto 250 / goto file 1234 / goto amount · reverse · theme dark/light/auto · help.",
      ),
    ],
  },
  {
    id: "import-check",
    title: "Import check",
    summary: "What the import banner and encoding notes mean.",
    blocks: [
      p("The banner after loading reports anything that changed shape on the way in:"),
      list(
        "Short rows padded with empty cells — the file had rows with fewer fields than the header.",
        "Rows with extra cells beyond the known columns — those cells were trimmed, not silently merged.",
        "windows-1252 / encoding notes — the text was decoded with a legacy encoding and accents may need review.",
      ),
      p(
        "A column with a blank header is kept as “Column N” if any row has data there. Columns that are empty in every row are offered as a one-click drop in the Data QA block.",
      ),
    ],
  },
  {
    id: "data-qa",
    title: "Data QA and profiles",
    summary: "Empties, outliers, duplicates, mergeable values and the profile cards.",
    blocks: [
      p(
        "The Data QA strip starts expanded (it remembers if you collapse it) with the full controls and one profile card per column (histogram for numbers, top values for categories, length stats for text).",
      ),
      list(
        "N empty cells — click to show rows where that column is blank.",
        "N value outliers — outside the column's robust fence. Hover a tinted cell to see the median and expected range; the method is shown too (MAD, log-scale or quantile).",
        "N long values — much longer text than the column's 90th percentile.",
        "N mergeable — near-identical values such as Smith/Smyth; click to review and merge.",
        "constant value — every row repeats one value, so the column carries no information.",
      ),
      note(
        "Heavy-tailed numeric columns use a signed-log histogram and bounded quantile fences, so a few enormous values cannot swamp the chart or flag most of the column.",
      ),
    ],
  },
  {
    id: "data-quality",
    title: "The data-quality score and Clean",
    summary: "The Overview shows the score and the Excel report; Clean fixes the data with the points each fix adds, then holds the before and after, sensitive columns, rules, history and every check.",
    blocks: [
      p(
        "The score sits at the top of the Overview, beside the file's name, with the Excel report button (the DQ tile in the topbar takes you there). It scores the whole dataset — not the filtered rows — across six dimensions: Completeness, Validity, Uniqueness, Consistency, Timeliness and Accuracy. Clean lists what to fix, grouped by the kind of work: Standardise, Junk data, Dates, Fill the gaps, Duplicates, Unusual values and To review. Under the issues, Clean has tabs for the rest: Before and after, Sensitive, Rules, History and All checks. “How it's scored” on the Overview, or the “quality” palette command, opens All checks with the weights and bands.",
      ),
      list(
        "Missing values and All columns on the Overview each fold to one summary line from their heading or the Minimise button; the choice is remembered in this browser.",
        "The ring shows the overall score, a weighted mean of the dimensions that apply. The band word (good, fair, poor) follows the number, but one badly broken column holds it down: a required column more than half empty, or any column with more than a fifth of its values invalid, caps the band at fair; three-quarters empty or half invalid caps it at poor. The line under the title says which column and why.",
        "Clean's bar starts at the raw load (the file as read, before any step), shows what cleaning has gained in green and what is still on the table hatched. Each group says the points it adds when all of it is fixed and the dimension it lifts most; the points are worked out exactly from the same checks the report scores.",
        "The issue counts on the Overview are the same issues Clean lists. Under Clean's tabs, “Show the N rows that fail a check” filters the table to the distinct rows failing at least one check.",
        "Each issue card shows what is wrong with exact counts, a Now / After cleaning comparison where one applies, and a Preview before any change. Every fix lands in the Recipe and can be undone. “Fix all N…” at the top and on each group fixes everything that needs no decision from you, after one combined preview: each fix is one line there (open “Show the changes” for its values), and junk text found in several columns gets one list where unticking a value keeps it in every column. Beside the button, “+N need your choice” counts what it leaves for you to fix from the cards.",
        "Optional columns: a column named like notes, comment or middle name, or the only incomplete column in an otherwise complete table, counts its blanks at a quarter weight and never caps the band. Use “This column is optional” on its empty-cells card to change that; the choice lasts for the session.",
        "Mixed formats are flagged: a date column written two ways, a number column with $ on some values, thousands separators beside plain numbers. Impossible values are flagged for columns named age (0 to 120), percent (0 to 100) and year (1900 to next year).",
        "Sensitive lists columns that may hold personal data. It is advice only and never changes the score. Mask, hash or drop a column from there, and the exceptions file masks flagged columns unless you tick “Include raw values”.",
        "Rules: accept suggested rules (not empty, unique, number range, one of a list, end after start) or add your own. Rules are plain data, never code. Each becomes a scored check with a severity and an allowed share of failures. Download turbofuzz-rules.json to keep them; the same columns next time offer to apply them again.",
        "History keeps a small record of each load of a file on this device: scores, row counts and fill rates, never cell values. It shows the trend and what changed since the last load. It can be switched off and cleared.",
        "Download exceptions CSV gives one row per failing cell (row, column, check, value, reason) to send to whoever owns the source.",
        "All checks lists every check with exact pass · fail · n-a counts and a heat matrix. Copy report and Download HTML report export the breakdown.",
        "Every report opens with a Provenance block so it can be audited and repeated: the file or files it was read from (name, exact size, modified time and SHA-256, worked out when you export, so loading stays fast; not worked out above 512 MB or if the file changed), how it was read (encoding, delimiter, header row, rows and columns, whether only a sample was loaded), the words counted as missing, every change made since loading (so a report on a cleaned table says so), the score settings (weights, optional columns, reviewed issues, freshness rule, your rules) and the TurboFuzz version and build. Pasted text is fingerprinted too. Only names, counts and settings appear, never a cell value.",
      ),
      note(
        "Accuracy applies offline to columns named like country, currency, state, weekday or month, using lists bundled with the app (loaded only when needed). Accuracy carries zero weight by default, so it never moves the score unless you give it weight.",
      ),
      note(
        "Privacy: TurboFuzz runs in your browser. The page's content security policy blocks every outgoing connection and every dynamic-code call, and the test suite loads a file, opens each tab, runs the scans, rules and exports, and checks that no request leaves your machine. Rules, history and marks stay on this device unless you download them.",
      ),
    ],
  },
  {
    id: "fix-chips",
    title: "Fix chips (suggestions)",
    summary: "One-click fixes for sentinel values, mixed decimals, type conflicts and formulas.",
    blocks: [
      p(
        "Chips appear above a column header and in its sidebar card when the data shows a recognisable problem. Clicking one asks for confirmation, then applies the fix as a logged, reversible change.",
      ),
      list(
        "treat “TBC” as missing — repeated placeholder words (TBC) or repeated-digit codes (-999, 9999) are added to the column's missing-value rules. Click again in Clean → Nulls to remove the rule.",
        "repair N mixed decimals — some cells use the other decimal convention (613,26) while the column reads 1,234.56; only those cells are rewritten, the rest are untouched.",
        "N don't parse — repeated values that do not fit the column type (high in an integer column). Click to treat the column as text so nothing is coerced or blanked.",
        "escape N formulas — cells starting with =, @, + or - that Excel would execute. The fix prefixes them with an apostrophe.",
        "convert to number / convert to date / normalize yes/no — formatted text is converted in one step.",
      ),
      note("Prefer the sidebar chips? They do exactly the same and include longer explanations on hover."),
    ],
  },
  {
    id: "clean",
    title: "Clean a column",
    summary: "Trim, case, replace, convert, repair and missing-value rules.",
    blocks: [
      p(
        "Open Clean and pick a column. The Apply button always states what one click will commit — “Apply Trim whitespace” or “Apply 3 operations” — and the configured operation is included even if you never staged it. Use “Add another” to stage a multi-step list first. The preview shows the first cells, a “how many cells change” count and — for number/date conversions — how many non-empty cells still can’t be parsed. Every applied operation is reversible from the Recipe.",
      ),
      p(
        "Clean can also be opened from a column: right-click a header and choose Clean values… or Missing values… — the panel opens on that column and tab. Simple cleans (Trim, case, convert number/date, formula escaping) skip the panel and apply from the same menu with an Undo toast.",
      ),
      list(
        "Trim whitespace, change case (upper/lower/title), find and replace.",
        "Convert to number (choose the decimal convention) or to date / date & time. The Date format list reads day-first or month-first automatically, lists the common formats that fit the column first (with how many values each reads), and takes a custom format such as YYYY-MM, DD.MM.YYYY HH:mm, MMM-YY, YYYY [Q]Q or strftime %Y-%m. Parts a format leaves out start at 1, so 1749-01 becomes 1749-01-01. The same list is in the dialog when you change a column's type to Date.",
        "Repair mixed decimals — fixes only the values written in the other convention.",
        "Escape formula-like cells — for values that would execute on spreadsheet import.",
        "Keep only numbers — the number in each cell: digits, the column's decimal mark and a leading minus ($1,234.50 → 1234.50). Keep only text — the words: letters and spaces, with ' and - inside a word (Unit 4B, Level 2 → Unit B Level). Both change the cells in place, are recorded in the Recipe, and leave missing-value markers such as N/A alone.",
        "Apply to all columns — run the same operation list across every column.",
      ),
      p(
        "The Nulls tab controls what counts as missing per column: review the tokens already treated as empty, un-treat legitimate values (a town called NULL), or add custom sentinels such as -999.",
      ),
    ],
  },
  {
    id: "transform",
    title: "Transform the table",
    summary: "Dedupe, drop, round, group by, impute, combine dates and reshape.",
    blocks: [
      p(
        "Transforms change the shape of the working set. They run against the base data captured before the first transform, so the pipeline is re-derived from scratch on every change - the Recipe shows the ordered list. Right-click any column header and choose Transform dataset. to jump straight in. The Apply button commits the step configured in the builder together with the list, so you rarely need to stage first; “Add another” stages a longer pipeline. Every staged step gets its own impact note with before → after samples: filled cells and the strategy, identical rows removed, rows that could not be combined, flagged outliers.",
      ),
      list(
        "Remove duplicate rows - keep first, keep last, or remove all copies.",
        "Drop or round columns.",
        "Group by a column with count/sum/min/max/mean/median measures.",
        "Fill missing values - constant, mean, median, mode, forward/backward within a group, or KNN from similar rows (Fix: empty cells, then Fill from similar rows). KNN fills numbers and text: pick the column to fill, tick the columns that describe a similar row (ranked by how strongly each goes with it; the column itself is greyed out), and check how it does on values it was not shown before filling.",
        "Melt wide columns into variable/value pairs. One filter picks the columns, read forgivingly: case does not matter, _ - . and spaces count as the same, * is anything and commas give several (kwh, _202*); /…/ is a regular expression. Stack all, Keep all and Leave out all act on every column the filter shows, or all of them when it is empty.",
        "The Table toolbar's Reshape button lists every way of changing the table's shape, each with a before → after line. Beside it, chips point out shapes one reshape fixes: three or more columns that are one measure over time (kwh_2019, kwh_2020, …) → Melt; a column whose cells hold lists (soccer;tennis) → Explode; a key column beside a value column → Spread. A chip opens the window filled in; nothing changes until you apply, and × hides the chip.",
        "Combine date/time columns - tick any set of columns (year, month, day, hour, minute, second, AM/PM, UTC offset, full date, full datetime, time, unix epoch) and give each a role. Auto-detect reads the column name and values, including US (MM/DD) vs day-first dates, 12-hour clocks, compact 1430 times, month names and embedded offsets. Columns named Year, Month and Day (any case) are ticked for you — hour + minute are added when both exist, so the usual case is one click. Offsets found in the data always win and the result is a sortable ISO column.",
        "Split a column - pandas-style str.split(expand=True): split one column into new columns (prefix_1, prefix_2, …) on a text delimiter (comma, semicolon, pipe, any characters) or a simple regular expression. Regex mode uses the pattern's capture groups; without groups it splits on every match. Parts are trimmed, empty parts are dropped by default, the original can be removed, and the number of new columns follows the largest cell (limit 50).",
      ),
      note(
        "KNN imputation works best when the predictor columns genuinely relate to the column being filled — with useful predictors a hold-out test showed roughly a 70% error reduction versus mean/median filling, but with unrelated predictors it can be slightly worse than the mean. The panel runs that test for you: it hides some known values, fills them back with each number of neighbours (k) and shows the typical error beside the median, so you can pick k and see whether KNN is worth it. Afterwards the filled cells are highlighted and a card lists a few of them with the rows they were copied from. Applying a transform bakes the changes made so far into the base data; later undos rebuild from there.",
      ),
    ],
  },
  {
    id: "search",
    title: "Search and filter",
    summary: "Text modes, value sets, ranges and live counts.",
    blocks: [
      p(
        "Every column has a filter card in the left sidebar. Facet counts and histograms update as you type, and the result count is always visible above the table.",
      ),
      list(
        "Contains / Exact / Fuzzy / Phonetic — exact for IDs, fuzzy for typos (Smith vs Smyth), phonetic for sound-alikes.",
        "Pick values — checkbox lists for categories with counts.",
        "Ranges — drag the histogram or type exact bounds; works for numbers and dates.",
        "Shuffle — show every row in a random order (no sampling).",
      ),
      p("Clicking highlighted text or using a chip filters instantly. “Clear all” resets every filter."),
    ],
  },
  {
    id: "new-column",
    title: "Add a column",
    summary: "A column from an Excel-style formula over the others, or one value for every row.",
    blocks: [
      p("Click + after the last column, Add column in the bar under the Table, Insert column left/right in a header's menu, or type add column in the command bar. The window previews the first rows and says how many come out empty and why before anything changes. The column is one Recipe step: computed once, undone from the Recipe."),
      list(
        "Formula: columns in brackets, [Price] * [Qty]; typing [ suggests columns and typing a function name suggests functions. A leading = is allowed and ignored, as in Excel. Functions as in Excel. Logic: IF, IFS, SWITCH, IFERROR, AND, OR, NOT, ISBLANK, ISNUMBER, ISTEXT, COALESCE, IFBLANK. Numbers: ROUND, ROUNDUP, ROUNDDOWN, INT, TRUNC, MOD, ABS, SQRT, POWER, LN, CEILING, FLOOR, MIN, MAX, SUM, AVERAGE. Text: TEXT, VALUE, CONCAT and &, TEXTJOIN, UPPER, LOWER, PROPER, TRIM, LEN, LEFT, RIGHT, MID, FIND, SEARCH, SUBSTITUTE, REPLACE, TEXTBEFORE, TEXTAFTER, CONTAINS, EXACT. Dates: YEAR, MONTH, DAY, WEEKDAY, HOUR, MINUTE, SECOND, WEEKNUM, DAYS, DATEDIF, DATE, EDATE, EOMONTH, TODAY, NOW. Whole column (read once, the same on every row): RANK, PERCENTOFTOTAL, RUNNINGSUM, PREVIOUS, BIN, COLUMNMEAN, COLUMNMEDIAN, COLUMNSTDEV, so a z-score is ([x] - COLUMNMEAN([x])) / COLUMNSTDEV([x]).",
        "Blank in, blank out: arithmetic with an empty cell gives an empty cell. A comparison with an empty cell is FALSE, except <>, which is TRUE. Text compares without regard to case.",
        "Dates: [End] - [Start] is days; [Date] + 30 is a date 30 days later. TEXT([Date], \"dddd\") writes the weekday; formats use d, m, y, h, s and AM/PM for dates, and 0, #, comma, point and % for numbers, with up to three sections (positive;negative;zero). Scientific and fraction formats are refused rather than guessed.",
        "An error in a row (divide by zero, text that is not a number) leaves that cell empty; the preview counts them by reason.",
        "Same value for every row: text, a number, a date or Yes/No.",
        "If / then: pick a column, a test (is, is not, >, ≥, <, ≤, contains, is empty) and a value, and what the row gets; add more ifs and an otherwise. Show as formula carries on in the formula box.",
        "From examples: type what the new column should say for a row or two; the formulas that give exactly that (text before or after a separator, first or last characters, case, joined columns, date parts, sums and products) are offered, simplest first, as formulas you can edit.",
        "Quick column: a copy, row number, text length, joined columns, a date part, or across the column: rank (1 = largest), % of total, running total, change from the row above, equal-width bands. Each writes a formula you can edit.",
        "Whole-column functions for formulas: ROWNUMBER(), RANK([c]), PERCENTOFTOTAL([c]), RUNNINGSUM([c]), PREVIOUS([c]), BIN([c], count). They read the table's stored order (the file's), whatever the Table is sorted by.",
        "From the command bar: add column total = [price] * [qty] opens the window filled in.",
      ),
    ],
  },
  {
    id: "table-nav",
    title: "Moving around the Table",
    summary: "Where you are, Go to (Ctrl+G), Top and Bottom, Reverse, Shuffle and file row numbers.",
    blocks: [
      p(
        "The bar under the Table says which rows are on screen (Rows 41–66 of 12,480) and how they are ordered: file order, sorted by a column, shuffled or reversed, with Back to file order when they are not in the file's own order.",
      ),
      list(
        "Go to (Ctrl+G, or click the row read-out): 250 for row 250 in this order, -1 for the last row, 50% for halfway down, file 1234 for row 1,234 of the loaded data wherever sorting put it, or a column's name (a close spelling is fine).",
        "Top and Bottom (Ctrl+Home and Ctrl+End) jump to the first and last row.",
        "Reverse puts the last row first, whatever the order (file order or a sort). Sorting by a header starts a fresh order, not reversed; a shuffle ends it.",
        "Shuffle shows every row in a random order; click it again for a new one. Back to file order undoes it.",
        "First / last N keeps only the first or last rows of the current order (as pandas head() and tail() do). It is a filter like any other: a chip shows it, Clear all removes it, and Copy, Chart, Pivot View and Export use the same rows. After a shuffle, the first N are a random N.",
        "File row shows each row's number in the loaded data next to #. It stays with the row through sorting, filtering and shuffling; # is the place in the current order.",
        "From the command bar: goto 250, goto -1, goto file 1234, goto amount, reverse, head 100, tail 50, head all.",
        "Columns: right-click a header and type to find an action. Hide column takes it off screen (filters, charts and exports keep it; the bar under the Table shows how many are hidden, with Show all). Freeze columns up to here keeps those columns in place when scrolling sideways.",
        "The cell under the cursor shows in full at the right of the bar under the Table. Paste cells copied from a spreadsheet at the cursor to change a block at once (one confirm; each column's edits are one Recipe step).",
        "Cells: click one to put the cursor on it. Arrow keys move, Page Up/Down a screen, Ctrl+arrows to the edge of the data, Ctrl+C copies the cell, Esc clears the cursor.",
        "Edit a cell: double-click it, press Enter or F2, or just start typing. Enter keeps the change and moves down, Tab moves right, Esc cancels. The app asks first (Don't ask again turns that off for the session) and warns when the value does not fit the column's type. Each edit is a Recipe step tied to the row's file number, so it stays with the row through sorting and filtering; edits in a row on one column are one step, undone together from the Recipe. Edited cells show with Changes.",
      ),
    ],
  },
  {
    id: "charts",
    title: "Charts",
    summary: "Plot the current result set as one or more charts, animate over time or any number column, and export PNG, GIF or MP4.",
    blocks: [
      p(
        "The Chart tab in the results bar plots the rows currently matching your filters: histograms for numeric columns, a time series for dates, count plots and treemaps for categories, scatter/density/bubble for two numeric columns, and terms for text.",
      ),
      list(
        "The Chart page is one workspace: tabs along the top (one chart each), your fields on the left, the chart in the middle at the full height of the window, and every setting in one panel beside it, which Hide settings puts away. “+ Add chart” opens a new tab with a data-first panel: start from a quick start (one click makes the chart), or pick fields — the charts that fit them appear with a one-line reason and the best one marked — or choose a chart type. Click a field on the left to use it on the open chart (the ones in use are marked). The Chart type button shows every type as a picture; switching keeps the fields that still fit. Undo (or Ctrl+Z) steps back through this chart's changes. The mouse wheel scrolls the page; Ctrl+wheel zooms a chart. A click on a bar or cell marks it and offers Filter to this and Show rows; nothing is filtered until you choose. Above twelve categories a bar chart lies on its side and shows the Top bars (raise the number in the settings); a total gathers the rest as Other. PNG asks for its size when you use it. The Error bars box (off by default) adds bars to an average, median, spread or percentile on a single-series bar or line chart: a 95% confidence interval by formula or by bootstrap (1,000 seeded resamples, with progress and Cancel), standard error, standard deviation, or the middle 95% of rows. Totals and counts have none, since they describe the rows you have. On a time series the note warns that the intervals are likely too narrow, because periods are related. Extract stats shows the numbers behind the chart, ready to copy into a spreadsheet: bin counts and the KDE width for a histogram, quartiles and whiskers for a box plot, r and the straight line for a scatter, every place in every period for an animated map, and the error bars with how they were made.",
        "Bar: pick a category and a numeric measure; Aggregate chooses mean, sum, median, min or max, and Group by splits the measure into one series per category value. Set Value to Count of rows when the bars should simply count rows.",
        "Bubble: pick X and Y numeric columns and the plane is divided into a grid (Grid = cells per axis, default 40). Each cell with rows becomes a circle (seaborn-style): “Size” is what the circle represents — Count of rows by default, or any numeric column; when a column is chosen, “Reduce” says how the rows in the same area combine (Sum / Mean / Min / Max, e.g. total distance or mean trip duration), and “Mapping” says how values become radius — Area proportional (honest default), Radius proportional, or Log for extreme ranges. A legend at the bottom lists every group when “Group” is used.",
        "Scatter: pick X and Y (numeric or date) and optionally a Colour column (numeric ramp or category palette) and a Size column (numeric). Above 20,000 matching pairs the card switches to a density grid automatically; “Render: Points / Density” overrides that choice. The Pearson r of the plotted pair is annotated in the corner.",
        "Density: an exact 2D histogram of every matching row, drawn with a “Style” control — Heat (exact), Filled contours (smoothed bands, seaborn-style), Contour lines (labelled like a topographic map, in rows per grid cell) or Heat + contour lines. Both axes follow the same p1–p99 clipping as the other charts.",
        "Box plot: a numeric Value column grouped by a category column. Boxes show q1–median–q3 with 1.5×IQR whiskers and sampled outlier dots; the median value and group size are labelled on each box, and Top groups / “Group rest as Other” work like the count plot.",
        "Heatmap: two category columns cross-tabulated as a count grid, with “Top per axis” and an Other bucket keeping it readable.",
        "Correlation: pick two or more numeric columns in the list to get a Pearson matrix (pairwise-complete observations). Blue is positive, red negative, and dashed-out cells have too few pairs to measure.",
        "Group: on lines, histograms and bubbles, “Group” splits the chart by a category column — one line or curve per value (histograms), one overlaid bubble set per value (bubbles). Legend entries toggle each group on and off.",
        "Animate: bar, bubble, histogram, treemap, density and map (one dot per place) charts can step through a date column or a number column. The button is always on the chart; grey means it cannot run yet, and hovering says why. One click picks the first date column (or, with none, the first number column) and shows the playback bar, ready for Play. The 🎥 Animate button opens a visible setup row: which column, and for a date the frame length (hour → year, defaulted from the data's span); for a number, frames in numeric order, one per value (the default up to 60 values) or in steps (sizes giving about 10, 20 or 50 frames). Shaded regions on a map step through dates only. A playback bar appears under the chart: play/pause, frame scrubbing, a speed picker (0.5× through 2× plus a Custom multiplier) and loop. Frames are aggregated in the worker in one pass; the date labels each frame.",
        "Export animation: the 🎥 Export button offers Animated GIF (.gif, loops anywhere online) or Video (.mp4, H.264/VP9 via WebCodecs — plays in Windows Media Player, Films & TV, PowerPoint and VLC). Both encode exactly one loop at the current speed. Note: some desktop viewers (e.g. Windows Photos) show animated GIFs as a still first frame; use MP4 there.",
        "Axes: count axes use round ticks (0, 20,000, 40,000 …) instead of the raw maximum, and value axes drop insignificant digits (50k, 1.5M). Axis titles default to the column names — override them and add a unit such as kWh in Settings; long titles truncate with a hover tooltip. Temporal ticks adapt to the span (clock times intraday, dates at day scale, month buckets over years), tick density follows the card width, and timestamp columns read with source offsets are labelled “shown in UTC”. Settings has an X axis box (green) and a Y axis box (purple), each with its field, its Labels angle (Auto, 0°, 45°, 90° or any angle typed in) and its Range and ticks. Auto tilts X labels 45° only when level ones would be skipped or cut short.",
        "Focus: the frame icon expands a card into an overlay for a closer look; Escape or × returns it to the grid with every setting intact.",
        "Zoom and pan: charts with a continuous axis zoom with the mouse wheel (anchored at the pointer) and pan by dragging; double-click or the Reset view chip returns to the full range. Lines and histograms zoom their X range through the bins, count plots show a movable window over the sorted categories (wheel shows more/fewer, drag moves the window), and scatter/density/map cards zoom their data viewport. Marks clip to the plot area, not the axes.",
        "Select by dragging: hold Shift and drag on a scatter, density, bubble, histogram or time series to filter the table to that box or period. Scatter-style charts filter both columns to the rectangle; a histogram or time series filters its own column (a time series snaps to whole periods). The filter shows as a normal chip you can clear. The chart note says \"Shift+drag to filter\" when a chart supports it.",
        "Linked highlight: with several charts on screen, hovering a bar, bin, cell or period in one outlines the same slice in every other chart of the same column (a month in one time series lights the matching weeks in another). Nothing is filtered and nothing is stored, the outline just follows the pointer. Charts over a different column show the slice's share instead: hover East in a region chart and every histogram, count plot and time series gets an orange overlay for East (rows, or the sum/mean/min/max of the chart's measure per bar, bin or period), labelled \"Highlighted: East\". On a scatter the slice's own points are drawn in orange over the rest. Density, box and heatmap charts do not show the overlay yet.",
        "Colour map: tab10 is the default; ColorBrewer and the seaborn palettes are included (deep, muted, pastel, bright, dark, colorblind, rocket, mako, flare, crest, vlag, icefire). Reverse flips the map in one click. Custom… takes two or more hex colours (#abc and #aabbcc both work), e.g. #2563eb, #f97316, and is saved with the card.",
        "Legends toggle series by click or keyboard (each entry is a button with a pressed state); empty charts explain what to pick instead of rendering blank axes.",
        "Leave things out of one chart: right-click a bar, box, bin, heatmap cell, treemap tile or legend entry and choose “Leave out …”. That removes those rows from this chart only — the table and other charts are untouched — and the stats are recomputed (a box plot without Spain, a histogram without one bin). On scatter, density and bubble charts, right-click a point to leave out everything above or below it on either axis. Each leave-out shows as a chip above the chart; click a chip to put it back, or use the ⋯ menu. The same menu can also show only that value in the chart, filter the table to it, or leave it out of the table too.",
        "Numeric: Start/End default to the column's full range, but when a few extreme values dwarf the rest the End is clipped to the 95th percentile with the “> Max” bar switched on (Full range restores everything). Bounds accept thousands commas and the Bins count is free. “KDE curve” overlays a smooth density line and the median is marked with a dashed line.",
        "Categories: set any number of top bars (default 10) and optionally group the rest as “Other”; every bar shows its count and share above it.",
        "Colours: choose a ColourBrewer/matplotlib colour map (qualitative, sequential, diverging, or a custom hex list) — the default tab10 applies to multi-series charts immediately; single-series charts use the palette's first colour until you pick a swatch or type a hex code.",
        "Title: defaults to “source — column” with the type, rows shown and distinct count underneath; type your own title to override it.",
        "Export PNG per card at 1280×720, 1920×1080 (default) or 2560×1440; charts are drawn in logical coordinates so every size keeps the same 16:9 layout.",
      ),
    ],
  },
  {
    id: "outliers",
    title: "Outliers and relationships",
    summary:
      "An outlier map with its method, flag level and tree count on the chart, method agreement and a text-aware column network.",
    blocks: [
      p(
        "The Outliers and Relationships lenses are separate top-level pages. Outliers studies the current rows (or the whole dataset) without changing them. The page opens on the outlier map, drawn by Isolation Forest. The switches on the map change the method (Isolation Forest, PCA, LOF) and how much to flag (top 0.5% to 5%); each switch rings the rows newly flagged and the rows no longer flagged, and says how many. Isolation Forest grows 100 trees by default; 200 or 500 give steadier scores and take longer. The map says whether more trees are likely to help this data, from how much two halves of the forest agree, the number of columns and the rows on the line, and how long each choice takes. A donut shows the real work done while a run takes long enough to notice. Click a red dot, or a ranked row below the map, to see the row in the table, why it was flagged and how many methods agree, then keep, fix or remove it. Every run reports scope, analysed rows, excluded rows, sampling and elapsed time.",
      ),
      list(
        "Isolation Forest finds global multivariate anomalies. PCA reconstruction finds rows that break the linear correlations between metrics. LOF finds local anomalies where a row is unlike its own neighbourhood, and projects to six components when there are more than ten features.",
        "The anomaly landscape plots a sampled 2-D projection: orange points are flagged. Hover a point for its row, click a ranked row for every value and the reasons behind its score.",
        "The score distribution marks the threshold; Compare methods fills the agreement chart so you can see rows found by two or more methods.",
        "Value outliers reuse the robust single-column fences; Group-relative finds values unusual next to their category peers. Rare categories, unexpected formats and overlong values are listed below as text-friendly coverage.",
        "The Relationships page leads with a column network: a matrix of every selected column, including free text. Text ↔ text uses row-level token overlap; text ↔ category/number uses the text's top values + Other for short repeating text, or the strongest token presence for free text. Switch to Network for a node-link view and click a text column to focus its neighbourhood. Text cards below list each text column's strongest links.",
        "Below the column network are the Pearson heatmap, ranked Pearson/Spearman/Cramér's V/η² associations, functional-dependency links and an explain-a-column narrative. Click a matrix cell, text link, association or dependency edge for detail.",
        "The column network uses at most 6 text, 6 category and 8 numeric columns, and samples up to 20,000 rows for the analysis. Sampling and analysed-row counts are stated above the matrix.",
        "Show flagged rows turns the last analysis into a normal table filter; Clear outlier filter removes it. Missing values are excluded from the matrix and counted explicitly, never imputed silently.",
        "Add outlier info to table (the big button by the heading) adds is_outlier as true/false, 1/0 or both (is_outlier plus is_outlier_flag as 1/0), scored with the map's method, columns and flag level over the whole table, and, if ticked, the score, how many of the three methods agree, and the column furthest from typical. It is a seeded Recipe step, so the same flags come back on reload; rows with a missing value get an empty cell.",
      ),
      note(
        "No network request is made: the analysis runs in the worker from the loaded data. Results are deterministic for the same rows, features, threshold and seed.",
      ),
    ],
  },
  {
    id: "clusters",
    title: "Clusters",
    summary: "Group rows that look alike, see what sets each group apart, and add the group to the table as a column.",
    blocks: [
      p(
        "The Clusters tab groups rows on number columns. Until you tick a column yourself, it picks them: columns that are mostly empty (over 30%), 0/1 flags, or one value in 95% of rows are left out; of columns whose ranks move together (|ρ| above 0.9) one stands in for the rest; then sparse k-means (Witten and Tibshirani, 2010) weighs each column by how much of its variation lies between the groups rather than within them, and columns under a tenth of the strongest one's pull are left out as noise (at most 12 are kept). The weights come from the number of groups that beats shuffled copies of the data most, and if no number of groups beats them clearly, no column is dropped for noise: the page then says the rows may not form real groups. Every column says why it is in or out, and any can be ticked back. Columns that Cluster or Outlier steps added are never offered.",
      ),
      p(
        "k is picked too, until you change it: the largest k from 2 to 8 whose silhouette is within 0.02 of the best, since the silhouette leans to two groups and more groups say more. Picking can take a few seconds on a wide table; coloured clouds then show the real steps as they finish.",
      ),
      p(
        "Each column is first logged if it is right-skewed (skew above 1, named on screen; untick to keep it as it is) and then scaled, so a column measured in thousands does not outweigh one measured in fractions. Standardize is the default; Robust resists outliers; Min–max squeezes each column into 0 to 1; None shows why scaling matters.",
      ),
      list(
        "Methods: k-means (round groups, every row in one), Gaussian mixture (stretched groups, a confidence per row) and DBSCAN (dense groups of any shape; rows that fit nowhere are noise and stay unassigned). A table under the methods fits all three on a 4,000-row sample and suggests one: stable when a fifth of the rows are left out, few unassigned rows, best separated, and k-means when it is about as good.",
        "The number of clusters sits above the map. Its bars compare the k-means silhouette for k = 2 to 8; after you change k, Pick for me goes back to the picked one. DBSCAN finds the count itself from ε, which starts at the 85th percentile of each row's 10th-nearest-neighbour distance.",
        "The map draws up to 5,000 rows on the first two principal components, coloured by cluster, with numbered centres. Its caption says how much of the variation the two axes keep. Hover a point for its values, click to pin it, scroll to zoom, drag to pan; Column arrows show which way each column pulls. Export saves it as a PNG or as a web page with hover details.",
        "Each cluster gets a card: a name you can edit (suggested from its two most distinctive columns), its size, the columns where it differs most from everyone else (in standard deviations, with medians), and the simplest one- or two-condition rule that finds it, with how much of the cluster the rule finds and how much of what it finds belongs. The heatmap shows the same differences for every numeric column.",
        "Quality: separation is the silhouette on an 800-row sample; stability re-fits on three resamples that each leave out 20% of the rows and measures agreement with the adjusted Rand index.",
        "Large tables: k-means fits on a 50,000-row sample and is then refined on all rows; the mixture fits on 30,000 rows; DBSCAN finds dense groups in 4,000 rows and every other row joins its nearest core point within ε. Every row of the table is assigned.",
      ),
      note(
        "Add cluster info to table adds the cluster number and its name (cluster and cluster_name), or just one of them (and, if ticked, the distance to the centre and the mixture's confidence) to every row. It is a Recipe step that stores the fitted model, so the column comes back the same when the file reloads, and the pandas and Polars scripts rebuild it with numpy. Rows with a missing value get an empty cell.",
      ),
    ],
  },
  {
    id: "timeseries",
    title: "Time Series",
    summary: "Trend, season, forecast and the typical day, week and year of one column over a date column.",
    blocks: [
      p(
        "The Time Series tab (keyboard 8, or type forecast in the command bar) turns the current rows into one series: a date column, a measure and how to combine the rows in each period. Every highlighted word in the sentence at the top is a choice: the grain (5-minute up to yearly), sum, mean, time-weighted mean (each reading counts for as long as it held, for levels read at uneven times) or count, the measure, the date column, a column to split by and one of its values, how empty periods are shown and whether a partial last period counts.",
      ),
      list(
        "Source: the Table's rows, or a Pivot View grouped by a time grain (Month, Week…) with a measure. A view's periods are read at its own grain and not aggregated again; its other dimensions become the split-by choices, and editing the view or the filters updates the series. A first or last period the data only partly covers is marked partial, as for the Table.",
        "Several rows in one point: when a moment in the date column holds more than one row (one per store, car park or sensor), a note says so and names the column that tells the rows apart. Columns that only describe the moment (weekday, month, hour, a holiday or semester flag) are never offered as that column, so one gym or sensor read every ten minutes stays one series. A total, average, median, lowest or highest of the rows is one series and fine to forecast, so the note is calm; first or last among rows at the same moment keeps an arbitrary row, so that is a warning. One at a time splits by that column and shows one value; Got it hides the note. How the rows combine is the aggregation word in the headline.",
        "Frequency, in the strip, is how far apart the moments are and how regular: regular, regular with some missing, or irregular with the usual gap and the range most gaps fall in.",
        "Explore draws the series with a rolling mean, median, min or max, the same period a year (or, below a day, a week) earlier, and the trend's one clear shift when there is one. Scroll to zoom, drag to pan, Shift-drag a range to zoom into it, double-click to reset. Click a period to filter the Table to its rows.",
        "Decompose splits the series into trend, season and the rest, and flags unusual periods. Below a day it can show the daily cycle and what each weekday adds on top as separate rows; Daily view reads the same data at daily grain for the weekly and yearly season, and Back returns. A season needs two full cycles plus two periods of history (this page's rule): ones the series is too short for are shown greyed with what they need. A year is 365.25 days or 52.18 weeks (as in Hyndman and Athanasopoulos, Forecasting: Principles and Practice, 3rd ed.), so a yearly season stays on the calendar. When the season swings more as the level rises, it is fitted as a share of the trend; the parts still add up to the series.",
        "Forecast fits eight models, and Auto uses the Combination of best smoothing, steady trend and smooth and damp (a rival has to beat it on the backtests, on unseen data and in a significance test; seasons longer than 24 periods use the backtest winner), backtests each from earlier dates against repeating the last cycle, and grades them. Validate on an expanding window (all history before each test) or a rolling one (a fixed-length window), rank by MASE, MAE, RMSE, WAPE, sMAPE, MAPE or bias, and open Which model, and why? for what each measure means and when to use it. The band is built from those backtest errors. Forecast ahead goes as far as the history can test; drag the split line to forecast from an earlier date and compare with what happened.",
        "Patterns shows a typical day (median and middle half, weekdays and weekends), the day of the week, a weekday-by-hour heatmap and the month of the year, using only complete periods.",
        "Empty periods can be left empty or filled: smartly (the usual pattern for short gaps, the nearby typical value for long ones), with the nearby typical value (the median of the same time in nearby cycles), copied from the cycle before, with the usual pattern, interpolated, carried forward or with zero. Whatever is shown, the models bridge gaps with the smart fill; no model learns from filled periods (the smoothing models carry their state across them, the regression leaves them out) and forecast errors are never scored on them. Each choice's popover gives the exact rule with this series' numbers.",
        "Export ▾ downloads: the forecast with its 80% and 95% bands; every period (actual, filled or forecast) with its rolling value, trend, season and remainder; the model scorecard (every measure, check and fitted parameter); and the backtest detail (each model, fold and step ahead against the actual). Show data table lists the periods in view, each marked actual, filled or forecast.",
      ),
      p(
        "On Chart, a line card's Open in Time Series link (also in its ⋯ menu) opens the same date column, measure and bucket here. Weekdays or hours that never have rows, such as a business-hours timetable, are not counted as missing. A column that repeats one total on every group's row at a moment is flagged before it is summed across groups.",
      ),
      note(
        "Everything runs in the worker on the loaded rows and respects the Table's filters. The page never guesses what a column means from its name; it reads the dates and values only.",
      ),
    ],
  },
  {
    id: "map",
    title: "Map",
    summary: "Points on a world map (land and water are built in, so it works offline), with markers you add.",
    blocks: [
      p(
        "The Map tab in Research (keyboard 9, or type map in the command bar) is where maps live: the Chart page points here when a file has coordinates. Three kinds of map, as pictures at the top: Markers, Heat grid and Choropleth. For Markers, Show picks one dot per place (the default: rows at the same spot become one dot, sized by how many they hold) or one dot per row. Colour colours the dots: per place, by the average (or total, lowest, highest) of a number, blue for low and red for high, on a linear or logarithmic scale spanning the middle 90% of places; per row, by a number. A text column (a name, a species, a type) colours each value, in either view: its ten most common values over the whole table get their own colours and the rest share a grey Other, so a value keeps its colour while you filter. A place whose rows hold several values is split into slices by their share, and hovering it lists them. Shape picks one shape for every dot, or a shape for each value of a text column (eight shapes; past eight values the rest share the last) — the same column as Colour or another. The key above the map lists the values: click a name to hide or show it, click its swatch to choose its colour or keep only it in colour; exports carry the key and leave hidden values out. Size scales dots by a number. The Dots settings set the smallest and largest radius, the value range they span (so one extreme cannot shrink the rest), the scale (linear, area, Flannery or logarithmic) and the opacity. Animate steps the places through a date column on one scale. With boundaries loaded, Only inside boundaries beside Cities hides names outside the regions. Hover a dot for its name and numbers; Label picks the column that names it. Extract stats gives every place in every period. Type a title above the map to carry it onto exports. Export map offers a PNG or an interactive web page: one file with zoom, pan, hover and any time slider that opens in any browser with no internet (heat grids are PNG only). Shift+drag draws a filter rectangle. The map follows the Table's filters; Choropleth colours regions from a boundary file (GeoJSON or a zipped Shapefile, from anywhere). Drop the file on the map, or use Load boundaries. What its coordinates are in comes from the file; if it does not say and they are not degrees you are asked, with good guesses, and the globe button can always override, by searching for a place, name or code. A zip with several layers lets you choose. Rows connect to regions in Match up…, which shows both tables: click a column in each. By name or code (case, spacing and leading zeros do not count, and a tab lists what did not match) or by location, the region each row\'s coordinates fall inside. Divide by area or a field in the file to show intensity rather than size. Colours: natural breaks by default, or quantile, equal interval, fixed interval, standard deviation, pretty, logarithmic, or continuous, with any break and colour editable in the class table. Regions start labelled with their names. Labels can name each region from a field in the boundary file, a column in your table (its commonest value among the region\'s rows) or the value itself, with a size, colours and a buffer around the text; where there is not room, the smallest regions give way and the note says how many.",
      ),
      list(
        "The dock on the map holds the Cities switch (the largest cities in view, with names, kept clear of your markers), and a Your markers group: a Size slider (resizes the markers you added, not the dots from your data), Click map to add, and Add markers. Clear in the marker table asks before removing them all.",
        "Add markers opens a window: paste rows separated by commas, tabs or semicolons, load a CSV, or find a city, and a preview shows what will be added. Each row needs a latitude and a longitude; a header is optional, and label, symbol, colour and size columns are used when present. Rows without a label are numbered Marker 1, Marker 2 and on. The style row sets the symbol, colour and size for rows that do not name their own.",
        "Markers: up to 100 points with a symbol, a colour, a size and a label, listed under the map where any of them can be edited. Symbols are a ring, dot, cross, plus, square, triangle, diamond, star or pin, or your own SVG: only its shapes are read and they are filled with the marker colour. Download CSV saves them, sizes included.",
        "The markers are kept for this dataset in this browser only. Nothing is uploaded and the Map never uses the network.",
      ),
    ],
  },
  {
    id: "process-log",
    title: "Recipe (undo)",
    summary: "Every applied change, individually reversible, plus a pandas or Polars recipe.",
    blocks: [
      p(
        "Recipe lists the changes currently applied to the working set: clean operations, missing-value rules, column type changes, deleted rows and transform steps. The number next to the button counts actions, with batches collapsed.",
      ),
      list(
        "Batches from one action are condensed — for example a clean applied to 20 columns, or the steps from one Transform commit. Click + on a batch to expand its sub-steps, or use the batch's undo icon to reverse the whole batch in one click.",
        "The undo icon reverses one entry; clean operations can be reordered within their column.",
        "Undo all restores the original data (except the loaded file itself).",
        "Copy recipe exports the clean, missing-value, type and transform steps as a pandas or Polars Python script for reproducibility. The drawer shows how many steps export as executable code; steps that need manual translation (KNN, outlier flags, data-dependent fences) are listed in the script header and in the warning comments — never silently omitted.",
      ),
      note(
        "Deleting rows is undoable here too. Type changes and missing-value fixes now appear in the log as well, so nothing the chips do is a dead end.",
      ),
    ],
  },
  {
    id: "export",
    title: "Export",
    summary: "Scope, null handling and Excel-safe output.",
    blocks: [
      p(
        "Export… writes a CSV built in your browser. The dialog always states the scope in numbers: all rows after the step pipeline, or only the rows matching the current filters. When filters are active it defaults to all rows so a filtered view cannot ship by accident.",
      ),
      list(
        "Rows to include — all rows (default) or a first-N subset (default 1,000) taken in the current display order.",
        "Blank null values — treat recognised missing markers as empty cells.",
        "Escape formula-like cells — prefix =, @ and signed expressions so Excel and Sheets import them as text (on by default).",
        "A UTF-8 BOM is included so Excel opens accented text correctly.",
        "Copy puts the filtered rows on the clipboard; the button title states the scope.",
      ),
    ],
  },
  {
    id: "compare",
    title: "Compare two datasets",
    summary: "Line up two versions of a table and see what changed.",
    blocks: [
      p(
        "With data loaded, Load more ▾ → Compare with a file… compares it (as it is now, cleans included, deleted rows left out) with another file. From the start screen, Compare two datasets… lets you choose both files. Compare is a one-off analysis: Exit compare clears both datasets and returns to the start screen (it asks first if the data had Recipe steps).",
      ),
      list(
        "Match rows on — a key column that is filled and unique on both sides is suggested (up to 1% of rows may have an empty or repeated key; they are counted and shown as warnings). Choose another column, match on row position (row 1 of A with row 1 of B, for files with the same shape and order where only values change), or match whole rows when there is no key.",
        "Columns — pair by name, ignoring case, spaces and punctuation. A renamed column is paired by hand with Pair with…; the rest are listed as only in A or only in B.",
        "Values count as equal when — numbers within a tolerance (absolute or %), case ignored or not, extra spaces ignored or not, and whether an empty cell equals an empty cell. Dates must match exactly.",
        "Value differences — for every row in both files, the number columns they share, combined as B − A by default (or A − B, % change, a ratio, or the size of the change) and coloured on a cool–warm scale: blue where a value fell, light grey for no change, red where it rose. Scale each column on its own or all on one scale; the colour can be switched to green above and red below, or off. Each header shows the column's mean difference.",
        "Report — identical, changed, only-in-A and only-in-B rows, warnings about repeated or empty keys, the changes by column with the most common old → new values, columns added, removed, renamed or retyped, and a totals check of each number column over all rows and over matched rows. Click a count or a column to see those rows.",
        "Big Picture — A and B compared as whole populations, so no key is needed. Each column is ranked by how far its values moved: numbers and dates by their distribution (mean, median, percentiles, an overlaid histogram; Population Stability Index and the mean difference in standard deviations), categories by their mix of values (shares side by side, values new in B or gone; Cramér's V). Verdicts are no real shift, mild or large, measuring size, not statistical significance. By group shows a measure per group (mean or sum of a number column, or the row count) for A and B with the change, biggest moves first.",
        "Spot the difference — A and B in two panes that scroll together, rows lined up by the key, a hatched gap where a side has no row, changed cells boxed. It opens on Differences: every row that changed, or is only in A or only in B. Or show all, changed, only in A, only in B or identical rows; tick Only columns with changes to hide the rest; n and p jump to the next and previous difference. One grid shows each changed cell's new value over the old one, struck through.",
      ),
      p(
        "Export ▾ saves the comparison: Report (HTML page) holds the report and Big Picture as one page to share or print, with counts and summaries but not the rows; Changes (CSV) has one line per changed cell (key, row numbers, column, value in A and in B) and one per row only one side has, with formula-like cells escaped; Report (Excel) is a formatted workbook: a Summary with the counts and totals check, Differences (every compared column as A and B side by side, only the rows that differ, changed cells in colour, number changes as B − A), Changed cells (one line per changed cell), Only in A, Only in B, Columns and Big Picture; numbers and dates are real numbers and dates, and codes like 007 stay as text.",
      ),
      note(
        "Compare reads CSV, TSV, JSON and Parquet. Save a workbook sheet as CSV first. While comparing, the rest of the app is locked; Exit compare clears both datasets.",
      ),
      p(
        "Load more ▾ → Append rows from a file… stacks another file's rows under the data as it is now (deleted rows left out). Columns line up by name, ignoring case and spacing; a column only one file has stays empty for the other's rows, and _input_filename says where each row came from. Recipe steps so far stay in the values but can no longer be undone, so you are asked first when there are any.",
      ),
    ],
  },
  {
    id: "memory",
    title: "Memory",
    summary: "How much the data takes, and how close it is to what the browser allows.",
    blocks: [
      p(
        "The ring in the top bar (and in compare mode) shows the memory in use against what the browser allows one tab, usually a few GB however much the computer has. It turns amber past 60% and red past 85%. Click it for the details: the data's own estimate (A and B while comparing), the browser's measurement of the whole tab where it allows one (Chrome and Edge), the device memory where the browser shares it, and the limit.",
      ),
      p(
        "Before a large file loads, the app works out what it will need and offers a sample when it would take most of the limit. Comparing with or appending a file that would push the total past 85% asks first. Running out stops the tab, and the data in it is lost.",
      ),
    ],
  },
  {
    id: "privacy",
    title: "Privacy and security",
    summary: "Nothing leaves this tab — enforced by the browser.",
    blocks: [
      p(
        "Files are read with the File API and parsed in a Web Worker. There is no server API, no analytics and no URL loading.",
      ),
      list(
        "The production page sends a Content-Security-Policy with connect-src 'none', so the browser blocks any outbound request from the page.",
        "Security headers add cross-origin isolation, no-referrer and nosniff.",
        "The site is deployed as static assets — there is no backend to talk to.",
      ),
      note("If you need an audit trail, use Export… or Copy recipe; both are generated locally."),
    ],
  },
];
