import fs from "node:fs";
import path from "node:path";
import { listEntries } from "./entries.js";
import { readJson, writeJson } from "./fsutil.js";
import { paths } from "./paths.js";
import { toDoc, type Doc } from "./recall.js";

/**
 * The recall index, cached on disk. The prompt hook runs on every message, so it must not parse
 * every entry file each time: it stats them, and rebuilds only when one was added, removed or
 * rewritten. Suppressed entries are left out.
 */

const VERSION = 1;

interface IndexFile {
  stamp: string;
  docs: Doc[];
}

/** Changes whenever an entry file is added, removed or rewritten. */
export function entriesStamp(): string {
  let files: string[];
  try {
    files = fs.readdirSync(paths.entries()).filter((f) => f.endsWith(".md"));
  } catch {
    return `${VERSION}:0:0`;
  }
  let newest = 0;
  for (const f of files) {
    try {
      newest = Math.max(newest, fs.statSync(path.join(paths.entries(), f)).mtimeMs);
    } catch {
      // removed between readdir and stat
    }
  }
  return `${VERSION}:${files.length}:${Math.round(newest)}`;
}

export function readIndex(): Doc[] {
  const stamp = entriesStamp();
  const cached = readJson<IndexFile | null>(paths.index(), null);
  if (cached && cached.stamp === stamp && Array.isArray(cached.docs)) return cached.docs;
  const docs = listEntries().filter((e) => !e.suppressed).map(toDoc);
  try {
    writeJson(paths.index(), { stamp, docs } satisfies IndexFile);
  } catch {
    // a read-only home still gets answers, just without the cache
  }
  return docs;
}
