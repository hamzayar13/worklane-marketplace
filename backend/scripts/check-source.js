import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const sourceRoot = path.resolve("src");
const files = [];

function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(fullPath);
    else if (entry.isFile() && fullPath.endsWith(".js")) files.push(fullPath);
  }
}

try {
  collect(sourceRoot);
} catch (error) {
  console.error(`Unable to scan backend source: ${error.message}`);
  process.exit(1);
}

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed += 1;
    console.error(`\nSyntax error in ${path.relative(process.cwd(), file)}\n${result.stderr || result.stdout}`);
  }
}

if (failed) {
  console.error(`\nBackend syntax check failed: ${failed}/${files.length} files.`);
  process.exit(1);
}

console.log(`Backend syntax check passed: ${files.length} JavaScript files.`);
