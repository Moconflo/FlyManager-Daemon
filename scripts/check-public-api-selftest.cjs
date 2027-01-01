#!/usr/bin/env node
/**
 * 公共 API 契约门禁自测：验证快照新增/变更会失败、--update 可更新、
 * package exports 不允许绕过白名单暴露内部子路径。
 */
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const GATE = path.join(__dirname, "check-public-api.cjs");

function write(root, rel, text) {
  const file = path.join(root, ...rel.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "api-selftest-"));
  write(
    root,
    "package.json",
    JSON.stringify(
      {
        name: "api-selftest",
        type: "module",
        exports: {
          ".": { types: "./dist/ts/runtime.d.ts", default: "./dist/ts/runtime.js" },
          "./package.json": "./package.json",
          "./*": null,
        },
      },
      null,
      2
    ) + "\n"
  );
  write(root, "src/runtime.ts", "export const value = 'x';\n");
  write(root, "dist/ts/runtime.d.ts", "export declare const value: string;\n");
  write(root, "dist/ts/runtime.js", "export const value = 'x';\n");
  return root;
}

function run(root, args = []) {
  const result = spawnSync(process.execPath, [GATE, "--root=" + root, ...args], { encoding: "utf8" });
  return { status: result.status, output: (result.stdout || "") + (result.stderr || "") };
}

let failed = 0;
function check(name, condition, detail) {
  if (condition) console.log(`[api:selftest] OK ${name}`);
  else {
    failed += 1;
    console.error(`[api:selftest] FAIL ${name}`);
    if (detail) console.error(detail);
  }
}

const root = makeFixture();
try {
  const update = run(root, ["--update"]);
  check("首次 --update 创建快照", update.status === 0 && update.output.includes("已更新快照"), update.output);

  const ok = run(root);
  check("快照一致时通过", ok.status === 0 && ok.output.includes("[api] OK"), ok.output);

  write(root, "dist/ts/runtime.d.ts", "export declare const value: number;\n");
  const changed = run(root);
  check("声明文件变化时阻断", changed.status === 1 && changed.output.includes("公共 API 契约发生变化"), changed.output);

  const reupdated = run(root, ["--update"]);
  check("--update 可接受已评审变更", reupdated.status === 0, reupdated.output);

  const pkgFile = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));
  pkg.exports["./internal/files"] = "./dist/ts/runtime.js";
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + "\n");
  const deep = run(root);
  check("新增内部子路径 exports 被阻断", deep.status === 1 && deep.output.includes("只允许公共入口"), deep.output);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`[api:selftest] FAIL —— ${failed} 个用例失败`);
  process.exit(1);
}
console.log("[api:selftest] OK —— 5/5 用例通过");
