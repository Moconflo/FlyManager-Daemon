#!/usr/bin/env node
/**
 * 公共 API 契约快照门禁。
 *
 * 口径：
 * - package.json `exports`：只允许显式公共入口，任何外层新增/修改公共子路径都要评审；
 * - dist/ts/**\/*.d.ts：逐个业务/共享模块的类型声明哈希。任何声明文件的新增、删改都会失败，
 *   修复后必须运行 `npm run api:update` 并把 baseline diff 与源码变更一起评审。
 *
 * 用法：
 *   node scripts/check-public-api.cjs            # 校验（CI 门禁，需先构建 dist）
 *   node scripts/check-public-api.cjs --update   # 评审后更新快照
 *   node scripts/check-public-api.cjs --root=/path/to/daemon
 */
"use strict";

const nodeCrypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_ARG = process.argv.find((arg) => arg.startsWith("--root="));
const ROOT = ROOT_ARG ? path.resolve(ROOT_ARG.slice("--root=".length)) : path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist", "ts");
const CONTRACTS_DIST = path.join(ROOT, "packages", "contracts", "dist");
const PORTS_DIST = path.join(ROOT, "packages", "ports", "dist");
const DOMAIN_DIST = path.join(ROOT, "packages", "domain", "dist");
const SHARED_DIST = path.join(ROOT, "packages", "shared", "dist");
const PLATFORM_DIST = path.join(ROOT, "packages", "platform", "dist");
const BASELINE_FILE = path.join(ROOT, "architecture", "public-api.baseline.json");
const UPDATE = process.argv.includes("--update");

function walkDeclarations(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDeclarations(full, out);
    else if (entry.isFile() && entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable(value[key])])
    );
  }
  return value;
}

function sha256(value) {
  return nodeCrypto.createHash("sha256").update(value).digest("hex");
}

const ALLOWED_EXPORTS = new Set([".", "./package.json", "./*"]);

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const packageExports = stable(pkg.exports ?? null);
const exportKeys = Object.keys(pkg.exports ?? {});
const unexpectedExports = exportKeys.filter((key) => !ALLOWED_EXPORTS.has(key));
if (unexpectedExports.length > 0) {
  console.error(
    "[api] FAIL: package exports 只允许公共入口 .、./package.json 与显式拒绝内部子路径的 ./*: null；新增/修改公共入口必须先修改门禁： " +
      unexpectedExports.join(", ")
  );
  process.exit(1);
}
for (const [key, target] of [
  [".", pkg.exports?.["."]],
  ["./package.json", pkg.exports?.["./package.json"]],
]) {
  if (!target) {
    console.error(`[api] FAIL: package exports 缺少 ${key}`);
    process.exit(1);
  }
  const targets = typeof target === "string" ? { default: target } : target;
  for (const [condition, value] of Object.entries(targets)) {
    const resolved = path.resolve(ROOT, value);
    if (!resolved.startsWith(ROOT + path.sep) || !fs.existsSync(resolved)) {
      console.error(`[api] FAIL: package exports ${key} (${condition}) 目标无效：${value}`);
      process.exit(1);
    }
  }
}
function daemonDeclarations() {
  return walkDeclarations(DIST)
    .map((file) => {
      const rel = path.relative(DIST, file).replace(/\\/g, "/");
      // 忽略构建目录里已删除模块残留的旧 .d.ts：只对仍有对应源文件的声明做契约快照。
      const base = rel.replace(/\.d\.ts$/, "");
      if (
        !fs.existsSync(path.join(ROOT, "src", base + ".ts")) &&
        !fs.existsSync(path.join(ROOT, "src", base + ".d.ts"))
      ) {
        return null;
      }
      const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      return [rel, sha256(text)];
    })
    .filter(Boolean);
}

function contractsDeclarations() {
  return walkDeclarations(CONTRACTS_DIST)
    .map((file) => {
      const rel = path.relative(CONTRACTS_DIST, file).replace(/\\/g, "/");
      const base = rel.replace(/\.d\.ts$/, "");
      if (!fs.existsSync(path.join(ROOT, "packages", "contracts", "src", base + ".ts"))) {
        return null;
      }
      const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      return ["contracts/" + rel, sha256(text)];
    })
    .filter(Boolean);
}

function portsDeclarations() {
  return walkDeclarations(PORTS_DIST)
    .map((file) => {
      const rel = path.relative(PORTS_DIST, file).replace(/\\/g, "/");
      const base = rel.replace(/\.d\.ts$/, "");
      if (!fs.existsSync(path.join(ROOT, "packages", "ports", "src", base + ".ts"))) {
        return null;
      }
      const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      return ["ports/" + rel, sha256(text)];
    })
    .filter(Boolean);
}

function domainDeclarations() {
  return walkDeclarations(DOMAIN_DIST)
    .map((file) => {
      const rel = path.relative(DOMAIN_DIST, file).replace(/\\/g, "/");
      const base = rel.replace(/\.d\.ts$/, "");
      if (!fs.existsSync(path.join(ROOT, "packages", "domain", "src", base + ".ts"))) {
        return null;
      }
      const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      return ["domain/" + rel, sha256(text)];
    })
    .filter(Boolean);
}

function sharedDeclarations() {
  return walkDeclarations(SHARED_DIST)
    .map((file) => {
      const rel = path.relative(SHARED_DIST, file).replace(/\\/g, "/");
      const base = rel.replace(/\.d\.ts$/, "");
      if (!fs.existsSync(path.join(ROOT, "packages", "shared", "src", base + ".ts"))) {
        return null;
      }
      const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      return ["shared/" + rel, sha256(text)];
    })
    .filter(Boolean);
}

function platformDeclarations() {
  return walkDeclarations(PLATFORM_DIST)
    .map((file) => {
      const rel = path.relative(PLATFORM_DIST, file).replace(/\\/g, "/");
      const base = rel.replace(/\.d\.ts$/, "");
      if (!fs.existsSync(path.join(ROOT, "packages", "platform", "src", base + ".ts"))) {
        return null;
      }
      const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      return ["platform/" + rel, sha256(text)];
    })
    .filter(Boolean);
}

const declarations = [
  ...daemonDeclarations(),
  ...contractsDeclarations(),
  ...portsDeclarations(),
  ...domainDeclarations(),
  ...sharedDeclarations(),
  ...platformDeclarations(),
].sort(([a], [b]) => a.localeCompare(b));

if (declarations.length === 0) {
  console.error("[api] FAIL: dist/ts 下没有 .d.ts；请先运行 npm run build:ts");
  process.exit(1);
}

const current = {
  note: "公共 API 类型快照：由 dist/ts/**/*.d.ts 生成；变更必须评审后 npm run api:update。",
  packageExports,
  declarations: Object.fromEntries(declarations),
};

if (UPDATE) {
  fs.mkdirSync(path.dirname(BASELINE_FILE), { recursive: true });
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(current, null, 2) + "\n");
  console.log(`[api] 已更新快照：${declarations.length} 个声明文件；package exports 已登记`);
  process.exit(0);
}

if (!fs.existsSync(BASELINE_FILE)) {
  console.error("[api] FAIL: 缺少 architecture/public-api.baseline.json；请先评审并运行 npm run api:update");
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, "utf8"));
const previousFiles = baseline.declarations || {};
const currentFiles = current.declarations;
const added = Object.keys(currentFiles).filter((file) => !(file in previousFiles));
const removed = Object.keys(previousFiles).filter((file) => !(file in currentFiles));
const changed = Object.keys(currentFiles).filter(
  (file) => file in previousFiles && currentFiles[file] !== previousFiles[file]
);
const exportsChanged = JSON.stringify(stable(baseline.packageExports)) !== JSON.stringify(packageExports);

if (added.length || removed.length || changed.length || exportsChanged) {
  console.error("[api] FAIL: 公共 API 契约发生变化；请评审后运行 npm run api:update");
  if (exportsChanged) console.error("  package.json exports 已变化");
  for (const file of added) console.error("  + " + file);
  for (const file of removed) console.error("  - " + file);
  for (const file of changed) console.error("  ~ " + file);
  process.exit(1);
}

console.log(
  `[api] OK —— ${declarations.length} 个声明文件与 package exports 均与基线一致（${path.relative(ROOT, BASELINE_FILE)}）`
);
