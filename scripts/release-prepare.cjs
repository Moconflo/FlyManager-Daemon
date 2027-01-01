#!/usr/bin/env node
/**
 * 发布准备：按待发布 changeset 的最高 bump 提升版本，并消费变更集。
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { highestBump, parseVersion, readChangesets } = require("./check-release.cjs");

const ROOT = path.resolve(__dirname, "..");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const LOCK_FILE = path.join(ROOT, "package-lock.json");
const CHANGESETS_DIR = path.join(ROOT, "changesets");

function nextVersion(version, bump) {
  const parsed = parseVersion(version);
  if (!parsed) return null;
  const [major, minor, patch] = parsed;
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  if (bump === "patch") return `${major}.${minor}.${patch + 1}`;
  return null;
}

function main() {
  let changesets;
  try {
    changesets = readChangesets();
  } catch (err) {
    console.error(`[release:prepare] FAIL —— ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  if (changesets.length === 0) {
    console.error("[release:prepare] FAIL —— 没有待发布 changeset；请先运行 npm run changeset");
    process.exit(1);
  }
  const bump = highestBump(changesets);
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_FILE, "utf8"));
  const next = nextVersion(pkg.version, bump);
  if (!next) {
    console.error(`[release:prepare] FAIL —— 无法从版本 ${String(pkg.version)} 计算 ${String(bump)} 提升`);
    process.exit(1);
  }
  pkg.version = next;
  fs.writeFileSync(PACKAGE_FILE, JSON.stringify(pkg, null, 2) + "\n", "utf8");
  if (fs.existsSync(LOCK_FILE)) {
    const lock = JSON.parse(fs.readFileSync(LOCK_FILE, "utf8"));
    lock.version = next;
    if (lock.packages && lock.packages[""]) lock.packages[""].version = next;
    fs.writeFileSync(LOCK_FILE, JSON.stringify(lock, null, 2) + "\n", "utf8");
  }
  for (const changeset of changesets) fs.rmSync(path.join(CHANGESETS_DIR, changeset.file), { force: true });
  console.log(
    `[release:prepare] OK —— ${pkg.version} 由 ${changesets.length} 个 changeset 聚合提升（最高 bump ${bump}）；变更集已消费`
  );
  console.log("[release:prepare] 下一步：运行测试/CI；发布后运行 npm run release:update 登记发布基线");
}

main();
