// Bundles the notes page's 3D graph (web/graph3d.js + three.js + 3d-force-graph) into one file
// that ships inside dist/, so the page never loads code from the internet. Run by `npm run build`.
import { build } from "esbuild";

const out = "dist/vendor/graph3d.js";
const result = await build({
  entryPoints: ["web/graph3d.js"],
  outfile: out,
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2019",
  legalComments: "eof",
  metafile: true,
  logLevel: "warning",
});
const bytes = Object.values(result.metafile.outputs)[0].bytes;
console.log(`bundled ${out} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
