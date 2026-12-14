import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");
const outputRel = pkg.build?.directories?.output ?? "release";
const releaseDir = path.resolve(process.cwd(), outputRel);
const stagingDirs = ["win-unpacked", "win-unpacked.tmp"];

for (const name of stagingDirs) {
    const target = path.join(releaseDir, name);
    if (!fs.existsSync(target)) continue;
    fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    console.log(`Removed ${path.relative(process.cwd(), target)}`);
}
