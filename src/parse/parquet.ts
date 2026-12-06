export interface ParquetGrid {
  headers: string[];
  rows: string[][];
}

export function isParquetName(name: string): boolean {
  return name.toLowerCase().endsWith(".parquet");
}

/**
 * Reads a parquet file (flat primitive columns) into a string grid. Nested
 * values are stringified; nulls become empty cells.
 *
 * hyparquet and its decompressors are imported lazily so they never touch the
 * core bundle and are only paid for when a parquet file is actually opened.
 */
export async function readParquetGrid(buffer: ArrayBuffer): Promise<ParquetGrid> {
  const { parquetMetadata, parquetReadObjects, parquetSchema } = await import("hyparquet");
  // The codecs one by one, never the package entry: that builds a WebAssembly Snappy decoder as it is imported,
  // which the deployed CSP (script-src 'self', no 'wasm-unsafe-eval') refuses, so every Parquet file failed in
  // production. Snappy (pandas' default) is left to hyparquet's own decoder, plain JavaScript and as quick.
  // fzstd (zstd, Polars' default) is hyparquet-compressors' own dependency, installed beside it.
  const [{ gunzip }, { decompressBrotli }, { decompressLz4, decompressLz4Raw }, { decompress: decompressZstd }] = await Promise.all([
    import("hyparquet-compressors/src/gzip.js"),
    import("hyparquet-compressors/src/brotli.js"),
    import("hyparquet-compressors/src/lz4.js"),
    import("fzstd"),
  ]);
  const compressors = {
    GZIP: (input: Uint8Array, length: number) => gunzip(input, new Uint8Array(length)),
    BROTLI: decompressBrotli,
    ZSTD: (input: Uint8Array) => decompressZstd(input),
    LZ4: decompressLz4,
    LZ4_RAW: decompressLz4Raw,
  };

  const file = {
    byteLength: buffer.byteLength,
    slice: (start: number, end?: number): ArrayBuffer => buffer.slice(start, end),
  };

  let headers: string[] = [];
  try {
    headers = parquetSchema(parquetMetadata(buffer)).children.map((child) => child.element.name);
  } catch {
    headers = [];
  }

  const objects = await parquetReadObjects({ file, compressors, rowFormat: "object" });
  if (headers.length === 0 && objects.length > 0) headers = Object.keys(objects[0]);
  const rows = objects.map((object) => headers.map((header) => cellToString(object[header])));
  return { headers, rows };
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return new TextDecoder().decode(value);
  return JSON.stringify(value) ?? "";
}
