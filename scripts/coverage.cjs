#!/usr/bin/env node
/* daemon 覆盖率门禁：nyc require-hook 统计 dist/ts 实际执行（source map 映射回 src），
 * 通过 nyc.checkCoverage 强制最低阈值；补充测试后覆盖率基线提升，阈值设为
 * 78/73/76/78（statements/branches/functions/lines）防止回退。
 *
 * 注意：Termux 上 os.cpus() 返回空数组会让 nyc 的并发度变成 0 而报错，这里做最小补丁。
 */
"use strict";
const { execSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const originalCpus = os.cpus.bind(os);
os.cpus = () => {
  const list = originalCpus();
  return list.length > 0 ? list : [{}];
};

const THRESHOLDS = { statements: 78, branches: 73, functions: 76, lines: 78 };
const cwd = path.resolve(__dirname, "..");
process.chdir(cwd);

fs.rmSync(path.join(cwd, ".nyc_output"), { recursive: true, force: true });
fs.rmSync(path.join(cwd, "coverage"), { recursive: true, force: true });

const coverageRoots = path.join(cwd, "t");
const TEST_ROOTS_PREFIX = "fly-test-roots-";
function cleanTestRoots() {
  fs.rmSync(coverageRoots, { recursive: true, force: true });
}
cleanTestRoots();
fs.mkdirSync(coverageRoots, { recursive: true });
const testRootsGlob = "t/" + TEST_ROOTS_PREFIX + "*/**/*.js";

execSync("npm run build:ts", { cwd, stdio: "inherit" });
const nodeOptions = [process.env.NODE_OPTIONS, "--require " + path.join(cwd, "scripts/nyc-cpus-patch.cjs")]
  .filter(Boolean)
  .join(" ");
execSync(
  "npx nyc --include 'dist/ts/**/*.js' --include " +
    JSON.stringify(testRootsGlob) +
    " --exclude '**/*.map' npx vitest run --config vitest.config.mjs --testTimeout=20000 --hookTimeout=30000",
  {
    cwd,
    stdio: "inherit",
    env: { ...process.env, NODE_OPTIONS: nodeOptions, TMPDIR: coverageRoots, FLY_TEST_KEEP_ROOTS: "1" },
  }
);

const NYC = require("nyc");
const nyc = new NYC({
  cwd,
  reporter: ["text", "text-summary"],
  reportDir: path.join(cwd, "coverage"),
  tempDirectory: path.join(cwd, ".nyc_output"),
  include: ["dist/ts/**/*.js", testRootsGlob],
  exclude: ["**/*.map"],
});

nyc.report().then(() => {
  nyc
    .checkCoverage(THRESHOLDS)
    .then(() => cleanTestRoots())
    .catch((err) => {
      console.error("[coverage] FAIL: " + (err && err.message ? err.message : String(err)));
      cleanTestRoots();
      process.exit(1);
    });
});
