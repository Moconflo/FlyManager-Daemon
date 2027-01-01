#!/usr/bin/env node
/**
 * Node 包边界真实解析检查：根入口可导入，任何内部子路径必须被 Node 拒绝。
 */
"use strict";

const path = require("node:path");
const pkg = require(path.join(__dirname, "..", "package.json"));

async function main() {
  const name = pkg.name;
  try {
    await import(name);
  } catch (err) {
    console.error(`[boundary] FAIL —— 根入口 ${name} 无法导入: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  try {
    await import(`${name}/src/server/koa-app.js`);
    console.error("[boundary] FAIL —— 深导入内部子路径未被拒绝");
    process.exit(1);
  } catch (err) {
    if (!err || err.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") {
      console.error(`[boundary] FAIL —— 深导入错误类型不符: ${err && err.code ? err.code : String(err)}`);
      process.exit(1);
    }
  }
  console.log(
    `[boundary] OK —— ${name} 只暴露根入口（与 package.json）；内部子路径被 ERR_PACKAGE_PATH_NOT_EXPORTED 拒绝`
  );
}

void main();
