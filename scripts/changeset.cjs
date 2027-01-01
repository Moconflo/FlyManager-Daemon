#!/usr/bin/env node
/**
 * 创建 changeset：记录待发布变更的 bump 级别与摘要。
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "changesets");
const BUMPS = new Set(["patch", "minor", "major"]);

function argValue(name) {
  const prefix = name + "=";
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = process.argv.indexOf(name);
  if (index >= 0) return process.argv[index + 1];
  return undefined;
}

function main() {
  const bump = argValue("--bump");
  const summary = argValue("--summary");
  if (!bump || !BUMPS.has(bump)) {
    console.error("[changeset] FAIL —— 需要 --bump patch|minor|major");
    process.exit(1);
  }
  if (!summary || !summary.trim()) {
    console.error('[changeset] FAIL —— 需要 --summary "变更摘要"');
    process.exit(1);
  }
  fs.mkdirSync(DIR, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, "")
    .slice(0, 14);
  const name = `${stamp}-${Math.random().toString(36).slice(2, 8)}.json`;
  const file = path.join(DIR, name);
  fs.writeFileSync(file, JSON.stringify({ bump, summary: summary.trim() }, null, 2) + "\n", "utf8");
  console.log(`[changeset] 已创建 changesets/${name}（bump: ${bump}）`);
}

main();
