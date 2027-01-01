#!/usr/bin/env node
/* daemon 发布入口：先 tsc 生成 dist/ts，再生成原生 ESM 入口启动器 dist/daemon.webpack.cjs。
 * 说明：native ESM 迁移后不再生成 factory map / 打包 bundle；启动器直接调用 dist/ts/runtime.js。
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const DAEMON = path.resolve(__dirname, "..");
const DIST = path.join(DAEMON, "dist");
const TS = path.join(DIST, "ts");
const OUT = path.join(DIST, "daemon.webpack.cjs");

function fail(msg) {
  console.error("[build:entry] FAIL: " + msg);
  process.exit(1);
}

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log("用法: node scripts/build-webpack.cjs   (生成 dist/daemon.webpack.cjs 原生 ESM 启动器)");
  process.exit(0);
}

execSync("npm run build:ts", { cwd: DAEMON, stdio: "inherit" });
if (!fs.existsSync(TS)) fail("缺少 dist/ts");

function listJsFiles(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listJsFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

const categories = fs
  .readdirSync(TS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
let moduleCount = 0;
for (const category of categories) moduleCount += listJsFiles(path.join(TS, category), []).length;

const launcher = `#!/usr/bin/env node
/* daemon 启动入口 —— 原生 ESM 运行时（由 scripts/build-webpack.cjs 生成，请勿手改）。 */
"use strict";
require("./ts/runtime.js").main(process.argv.slice(2));
`;
fs.writeFileSync(OUT, launcher, { mode: 0o755 });
const size = fs.statSync(OUT).size;
const entry = require(path.join(TS, "config.js")).ENTRY;
fs.writeFileSync(
  path.join(DIST, "build-info.webpack.json"),
  JSON.stringify(
    {
      component: "daemon",
      builder: "native-esm-entry",
      entry,
      moduleCount,
      output: "daemon.webpack.cjs",
      bytes: size,
      builtAt: new Date().toISOString(),
      node: process.version,
    },
    null,
    2
  ) + "\n"
);
console.log(
  "[build:entry] OK -> dist/daemon.webpack.cjs (" + (size / 1024).toFixed(1) + " KiB), modules=" + moduleCount
);
