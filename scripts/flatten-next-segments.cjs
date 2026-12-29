const fs = require("fs");
const path = require("path");

const outDir = path.join(process.cwd(), "out");

function collectFiles(directory, relative, files) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const nextRelative = [...relative, entry.name];
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, nextRelative, files);
    } else if (entry.isFile()) {
      files.push({ relative: nextRelative, fullPath });
    }
  }
}

function flatten(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.name.startsWith("__next")) {
      const files = [];
      collectFiles(fullPath, [], files);
      for (const file of files) {
        const target = path.join(directory, [entry.name, ...file.relative].join("."));
        if (!fs.existsSync(target)) {
          fs.copyFileSync(file.fullPath, target);
          flattened += 1;
        }
      }
      fs.rmSync(fullPath, { recursive: true, force: true });
    } else if (entry.name !== "_next" && entry.name !== "assets") {
      flatten(fullPath);
    }
  }
}

let flattened = 0;
if (fs.existsSync(outDir)) {
  flatten(outDir);
}
console.log(`Flattened ${flattened} Next.js segment payloads for static export.`);

// The host canonicalises the stock frames' .html URLs to trailing-slash
// routes. Export directory entries too, including for cached navigation code.
const stockDir = path.join(outDir, "stock");
for (const page of ["planning", "live"]) {
  const source = path.join(stockDir, page + ".html");
  if (!fs.existsSync(source)) continue;
  const directory = path.join(stockDir, page);
  const target = path.join(directory, "index.html");
  if (fs.existsSync(target)) continue;
  let html = fs.readFileSync(source, "utf8");
  if (page === "live") {
    // Both photo formats live under /stock/p/, one level above the new URL.
    html = html.replaceAll('"p/" + id', '"/stock/p/" + id');
  }
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(target, html);
}

// Refresh the stock sign-in controls even when a browser has cached the old script.
// Change only the asset URL in the generated pages, leaving both reports intact.
const stockConfig = path.join(outDir, "stock", "db", "config.js");
if (fs.existsSync(stockConfig)) {
  const configText = fs.readFileSync(stockConfig, "utf8");
  fs.writeFileSync(stockConfig, configText.replace("centre.js?v=22c", "centre.js?v=counts30c"));
  const version = require("node:crypto").createHash("sha256")
    .update(fs.readFileSync(stockConfig)).digest("hex").slice(0, 12);
  for (const entry of ["index.html", "dashboard/index.html"]) {
    const file = path.join(outDir, "stock", entry);
    if (!fs.existsSync(file)) continue;
    const source = fs.readFileSync(file, "utf8");
    const output = source.replace('src="/stock/db/config.js"', `src="/stock/db/config.js?v=${version}"`);
    if (source !== output) fs.writeFileSync(file, output);
  }
}

require('./boma-reader.cjs');
