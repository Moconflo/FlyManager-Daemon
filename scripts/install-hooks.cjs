#!/usr/bin/env node
/* 安装 git 钩子（Husky 风格目录 + lint-staged），兼容两种仓库布局：
 *   A) git 根 = 包根（zip 解压后的常见情况）→ core.hooksPath=daemon/.husky
 *   B) git 根 = daemon/ 自身 → 交给 husky 标准安装（.husky/_）
 * 部署时会以 `npm ci --omit=dev --ignore-scripts` 跳过本脚本。
 */
"use strict";

const { execFileSync } = require("node:child_process");
const path = require("node:path");

const DAEMON = path.resolve(__dirname, "..");

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

let root;
try {
  root = git(["rev-parse", "--show-toplevel"], DAEMON);
} catch {
  console.log("[hooks] 跳过：当前目录不在 git 仓库中（zip 不含 .git）");
  process.exit(0);
}

root = path.resolve(root);
const daemonIsRoot = root === DAEMON;

if (daemonIsRoot) {
  const huskyBin = path.join(DAEMON, "node_modules", ".bin", process.platform === "win32" ? "husky.cmd" : "husky");
  try {
    execFileSync(huskyBin, [], { cwd: DAEMON, stdio: "inherit" });
    process.exit(0);
  } catch {
    /* husky 未安装（--omit=dev）：退回 core.hooksPath 方案 */
  }
}

const hooksRel = daemonIsRoot ? ".husky" : "daemon/.husky";
git(["config", "core.hooksPath", hooksRel], root);
console.log("[hooks] core.hooksPath=" + hooksRel + "（git 根：" + root + "）");
