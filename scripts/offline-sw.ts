/**
 * Builds /sw.js, the service worker that saves the whole app on the device so it works with no internet.
 * After `vite build` writes dist/, this lists every file there and fills scripts/sw-template.js with that
 * list, its total size and a version hashed from the files' bytes (a deploy that changes nothing keeps it).
 * `vite preview` serves sw.js with the policy public/_headers gives it on Cloudflare, so it runs locally too.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Plugin } from "vite";

/** What the service worker may do: fetch from this site, nothing else. Kept the same as public/_headers. */
export const SW_CSP = "default-src 'none'; connect-src 'self'";

/** Not part of the app: host settings, and the worker itself. */
const SKIP = new Set(["_headers", "_redirects", "sw.js"]);

/** Every file under dir, as paths relative to it with forward slashes. */
function walk(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full, base) : [relative(base, full).replace(/\\/g, "/")];
  });
}

/** The URLs to save for these build files: index.html is the page at "/", source maps and host files are left out. */
export function precacheList(paths: readonly string[]): string[] {
  return paths
    .filter((path) => !SKIP.has(path) && !path.endsWith(".map"))
    .map((path) => (path === "index.html" ? "/" : `/${path}`))
    .sort();
}

/** The template with the list, size and version written in. */
export function swSource(template: string, files: readonly string[], version: string, bytes: number): string {
  return template
    .replace('"__VERSION__"', JSON.stringify(version))
    .replace("__FILES__", JSON.stringify(files))
    .replace("__BYTES__", String(bytes));
}

export function offlinePlugin(): Plugin {
  let outDir = "dist";
  return {
    name: "turbofuzz-offline",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const paths = walk(outDir);
      const files = precacheList(paths);
      const hash = createHash("sha256");
      let bytes = 0;
      for (const url of files) {
        const data = readFileSync(join(outDir, url === "/" ? "index.html" : url.slice(1)));
        bytes += data.length;
        hash.update(url).update(data);
      }
      const template = readFileSync(resolve(import.meta.dirname, "sw-template.js"), "utf8");
      writeFileSync(join(outDir, "sw.js"), swSource(template, files, hash.digest("hex").slice(0, 12), bytes));
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] === "/sw.js") {
          // The page's policy forbids fetching; the worker's own allows this site, as on Cloudflare.
          const set = response.setHeader.bind(response);
          response.setHeader = ((name: string, value: number | string | readonly string[]) =>
            set(name, name.toLowerCase() === "content-security-policy" ? SW_CSP : value)) as typeof response.setHeader;
          response.setHeader("Content-Security-Policy", SW_CSP);
          response.setHeader("Cache-Control", "no-cache");
        }
        next();
      });
    },
  };
}
