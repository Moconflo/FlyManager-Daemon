#!/usr/bin/env node
/**
 * 发布版本闸门：公共 API 基线变化必须伴随 package.json 版本提升。
 *
 * 口径：
 * - `architecture/release.baseline.json` 记录最近一次发布版本与该版本的公共 API 摘要；
 * - 当前公共 API 基线摘要变化时，package.json 版本必须高于已发布版本，或存在待发布 changeset；
 * - `npm run changeset` 创建变更集，`npm run release:prepare` 按最高 bump 提升版本并消费变更集；
 * - 发布后运行 `npm run release:update`，把版本与最新 API 摘要登记为发布基线。
 *
 * 用法：
 *   node scripts/check-release.cjs            # 校验
 *   node scripts/check-release.cjs --update   # 登记当前版本与 API 摘要
 */
"use strict";

const nodeCrypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const API_BASELINE_FILE = path.join(ROOT, "architecture", "public-api.baseline.json");
const RELEASE_BASELINE_FILE = path.join(ROOT, "architecture", "release.baseline.json");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const BUMP_ORDER = { patch: 1, minor: 2, major: 3 };

/** 公共 API 摘要：只覆盖 packageExports 与 declarations，避免 note 文案影响发布判定。 */
function computeApiDigest(api) {
  const declarations = api && api.declarations ? api.declarations : {};
  const sortedDeclarations = Object.fromEntries(
    Object.keys(declarations)
      .sort()
      .map((key) => [key, declarations[key]])
  );
  const payload = {
    declarations: sortedDeclarations,
    packageExports: api && api.packageExports ? api.packageExports : {},
  };
  return nodeCrypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function parseVersion(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/.exec(value.trim());
  if (!match) return null;
  return match.slice(1, 4).map(Number);
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

/** 读取待发布 changeset；只接受 { bump, summary } 且 bump 为 patch/minor/major。 */
function readChangesets(root = ROOT) {
  const dir = path.join(root, "changesets");
  if (!fs.existsSync(dir)) return [];
  const changesets = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith(".json")) continue;
    const file = path.join(dir, name);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (err) {
      throw new Error(`changeset ${name} 不是合法 JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!parsed || typeof parsed !== "object" || !(parsed.bump in BUMP_ORDER)) {
      throw new Error(`changeset ${name} 缺少合法 bump（patch/minor/major）`);
    }
    changesets.push({
      file: name,
      bump: parsed.bump,
      summary: typeof parsed.summary === "string" ? parsed.summary : "",
    });
  }
  return changesets;
}

function highestBump(changesets) {
  let best;
  for (const changeset of changesets) {
    if (!(changeset.bump in BUMP_ORDER)) continue;
    if (best === undefined || BUMP_ORDER[changeset.bump] > BUMP_ORDER[best]) best = changeset.bump;
  }
  return best;
}

function evaluateReleaseGate({ apiDigest, release, packageVersion, pendingChangesets = [] }) {
  const reasons = [];
  const releaseVersion = release && release.version;
  const releaseDigest = release && release.apiDigest;
  if (typeof apiDigest !== "string" || apiDigest.length === 0) reasons.push("缺少当前公共 API 摘要");
  if (parseVersion(releaseVersion) === null) reasons.push(`发布基线版本无效: ${String(releaseVersion)}`);
  if (parseVersion(packageVersion) === null) reasons.push(`package.json 版本无效: ${String(packageVersion)}`);
  if (typeof releaseDigest !== "string" || releaseDigest.length === 0) reasons.push("发布基线缺少 API 摘要");
  if (reasons.length > 0) return { ok: false, reasons };

  const versionCompare = compareVersions(packageVersion, releaseVersion);
  if (versionCompare < 0) {
    reasons.push(`package.json 版本 ${packageVersion} 低于已发布版本 ${releaseVersion}`);
  }
  if (apiDigest !== releaseDigest && versionCompare <= 0 && pendingChangesets.length === 0) {
    reasons.push(
      `公共 API 基线已变化，但 package.json 版本仍为 ${packageVersion}；请运行 npm run changeset 并在发布前执行 npm run release:prepare`
    );
  }
  return { ok: reasons.length === 0, reasons };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function run() {
  const update = process.argv.includes("--update");
  const api = readJson(API_BASELINE_FILE);
  const apiDigest = computeApiDigest(api);
  const pkg = readJson(PACKAGE_FILE);
  const packageVersion = pkg.version;

  let pendingChangesets;
  try {
    pendingChangesets = readChangesets();
  } catch (err) {
    console.error(`[release] FAIL —— ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (update) {
    if (pendingChangesets.length > 0) {
      console.error("[release] FAIL —— 存在待发布 changeset；请先运行 npm run release:prepare 提升版本并消费变更集");
      process.exit(1);
    }
    if (parseVersion(packageVersion) === null) {
      console.error(`[release] FAIL —— package.json 版本无效: ${String(packageVersion)}`);
      process.exit(1);
    }
    if (fs.existsSync(RELEASE_BASELINE_FILE)) {
      const previous = readJson(RELEASE_BASELINE_FILE);
      const compare = compareVersions(packageVersion, previous.version);
      if (compare === null || compare < 0) {
        console.error(
          `[release] FAIL —— 新版本 ${String(packageVersion)} 必须不低于已发布版本 ${String(previous.version)}`
        );
        process.exit(1);
      }
    }
    fs.writeFileSync(
      RELEASE_BASELINE_FILE,
      JSON.stringify(
        {
          note: "发布基线：记录已发布版本与公共 API 基线摘要；API 变化必须提升 package.json 版本后运行 npm run release:update。",
          version: packageVersion,
          apiDigest,
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
    console.log(`[release] 已登记发布基线：版本 ${packageVersion}；API 摘要 ${apiDigest.slice(0, 12)}…`);
    return;
  }

  if (!fs.existsSync(RELEASE_BASELINE_FILE)) {
    console.error("[release] FAIL —— 缺少 architecture/release.baseline.json；请先运行 npm run release:update");
    process.exit(1);
  }
  const release = readJson(RELEASE_BASELINE_FILE);
  const result = evaluateReleaseGate({ apiDigest, release, packageVersion, pendingChangesets });
  if (!result.ok) {
    console.error("[release] FAIL —— 发布版本校验未通过：");
    for (const reason of result.reasons) console.error("  - " + reason);
    process.exit(1);
  }
  const pendingBump = highestBump(pendingChangesets);
  if (apiDigest === release.apiDigest) {
    if (pendingChangesets.length > 0) {
      console.log(
        `[release] OK —— 公共 API 未变化，存在 ${pendingChangesets.length} 个待发布 changeset（最高 bump ${pendingBump}）；运行 npm run release:prepare 提升版本`
      );
    } else {
      console.log(`[release] OK —— 公共 API 与已发布版本 ${release.version} 一致（package.json ${packageVersion}）`);
    }
  } else if (compareVersions(packageVersion, release.version) > 0) {
    console.log(
      `[release] OK —— 公共 API 已变化，package.json 版本从 ${release.version} 提升到 ${packageVersion}；发布后运行 npm run release:update`
    );
  } else {
    console.log(
      `[release] OK —— 公共 API 已变化，存在 ${pendingChangesets.length} 个待发布 changeset（最高 bump ${pendingBump}）；运行 npm run release:prepare 提升版本`
    );
  }
}

if (require.main === module) run();

module.exports = {
  compareVersions,
  computeApiDigest,
  evaluateReleaseGate,
  highestBump,
  parseVersion,
  readChangesets,
};
