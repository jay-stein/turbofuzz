export interface ArchiveEntry {
  path: string;
  name: string;
  size: number;
}

const ARCHIVE_DATA_EXTENSIONS = [".csv", ".tsv", ".psv", ".txt", ".xlsx", ".xls"];

function extensionOf(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? "" : lower.slice(dot);
}

function basename(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? path : path.slice(slash + 1);
}

function isJunk(path: string): boolean {
  if (path.endsWith("/")) return true;
  const base = basename(path);
  if (base === "" || base.startsWith(".") || base.toLowerCase() === "thumbs.db") return true;
  return path.split("/").includes("__MACOSX");
}

export function isArchiveDataName(path: string): boolean {
  return ARCHIVE_DATA_EXTENSIONS.includes(extensionOf(path));
}

/**
 * Lists supported data files (CSV/TSV/PSV/TXT/XLSX/XLS) inside a ZIP without
 * decompressing them — fflate calls the filter for every entry, so rejecting
 * all of them yields names and uncompressed sizes at directory-scan speed.
 */
export async function listArchiveEntries(buffer: ArrayBuffer): Promise<ArchiveEntry[]> {
  // Loaded on demand so the main bundle stays lean.
  const { unzipSync } = await import("fflate");
  const entries: ArchiveEntry[] = [];
  unzipSync(new Uint8Array(buffer), {
    filter: (file) => {
      if (!isJunk(file.name) && isArchiveDataName(file.name)) {
        entries.push({ path: file.name, name: basename(file.name), size: file.originalSize });
      }
      return false;
    },
  });
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return entries;
}

// Every read here uses fflate's synchronous unzip. Its async `unzip` inflates large entries in
// workers made from blob: URLs, which the site's CSP (worker-src 'self') blocks; the callback then
// never fires and the load hangs, in production only. Inflating synchronously costs ~170 ms for a
// 64 MB workbook.

/** Decompresses a single entry by path (other entries are skipped). */
export async function readArchiveEntry(buffer: ArrayBuffer, path: string): Promise<Uint8Array> {
  const { unzipSync } = await import("fflate");
  const data = unzipSync(new Uint8Array(buffer), { filter: (file) => file.name === path })[path];
  if (data === undefined) throw new Error(`“${path}” not found in archive`);
  return data;
}

/** Decompresses several entries in one pass (used by the Import-all flow). */
export async function readArchiveEntries(
  buffer: ArrayBuffer,
  paths: readonly string[],
): Promise<Map<string, Uint8Array>> {
  const { unzipSync } = await import("fflate");
  const wanted = new Set(paths);
  return new Map(Object.entries(unzipSync(new Uint8Array(buffer), { filter: (file) => wanted.has(file.name) })));
}

/**
 * Reads only the first `maxBytes` of several entries, one at a time, so a ZIP
 * of large files can be header-checked without inflating everything into
 * memory at once: it peaks at one file. Between files it yields, so progress
 * can paint. (`concurrency` is accepted for callers and no longer used: the
 * reads are synchronous, see above.)
 */
export async function readArchivePrefixes(
  buffer: ArrayBuffer,
  paths: readonly string[],
  maxBytes: number,
  options: { concurrency?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<Map<string, Uint8Array>> {
  const { unzipSync } = await import("fflate");
  const data = new Uint8Array(buffer);
  const out = new Map<string, Uint8Array>();
  for (const [index, path] of paths.entries()) {
    const bytes = unzipSync(data, { filter: (file) => file.name === path })[path];
    if (bytes === undefined) throw new Error(`“${path}” not found in archive`);
    out.set(path, bytes.slice(0, maxBytes));
    options.onProgress?.(index + 1, paths.length);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return out;
}
