#!/usr/bin/env node
/**
 * 发布版本闸门自测：验证 API 变化必须伴随版本提升、版本不得回退。
 */
"use strict";

const { computeApiDigest, evaluateReleaseGate, highestBump } = require("./check-release.cjs");

const digestA = "a".repeat(64);
const digestB = "b".repeat(64);
const cases = [
  {
    name: "版本与 API 均未变化时通过",
    input: { apiDigest: digestA, release: { version: "4.11.0", apiDigest: digestA }, packageVersion: "4.11.0" },
    ok: true,
  },
  {
    name: "API 变化且版本未提升时阻断",
    input: { apiDigest: digestB, release: { version: "4.11.0", apiDigest: digestA }, packageVersion: "4.11.0" },
    ok: false,
  },
  {
    name: "API 变化且版本提升时通过",
    input: { apiDigest: digestB, release: { version: "4.11.0", apiDigest: digestA }, packageVersion: "4.12.0" },
    ok: true,
  },
  {
    name: "仅版本提升时通过",
    input: { apiDigest: digestA, release: { version: "4.11.0", apiDigest: digestA }, packageVersion: "4.11.1" },
    ok: true,
  },
  {
    name: "版本低于已发布版本时阻断",
    input: { apiDigest: digestB, release: { version: "4.11.0", apiDigest: digestA }, packageVersion: "4.10.0" },
    ok: false,
  },
  {
    name: "无效版本阻断",
    input: { apiDigest: digestA, release: { version: "4.11.0", apiDigest: digestA }, packageVersion: "invalid" },
    ok: false,
  },
  {
    name: "API 变化且存在待发布 changeset 时通过",
    input: {
      apiDigest: digestB,
      release: { version: "4.11.0", apiDigest: digestA },
      packageVersion: "4.11.0",
      pendingChangesets: [{ bump: "minor", summary: "x" }],
    },
    ok: true,
  },
  {
    name: "版本回退即使存在 changeset 也阻断",
    input: {
      apiDigest: digestB,
      release: { version: "4.11.0", apiDigest: digestA },
      packageVersion: "4.10.0",
      pendingChangesets: [{ bump: "major", summary: "x" }],
    },
    ok: false,
  },
];
let failed = 0;
for (const testCase of cases) {
  const actual = evaluateReleaseGate(testCase.input);
  if (actual.ok !== testCase.ok) {
    failed += 1;
    console.error(`[release:selftest] FAIL ${testCase.name}: expected ${testCase.ok}, got ${actual.ok}`);
  }
}
const sampleApi = computeApiDigest({ declarations: { "a.d.ts": "x", "b.d.ts": "y" }, packageExports: {} });
const reorderedApi = computeApiDigest({ declarations: { "b.d.ts": "y", "a.d.ts": "x" }, packageExports: {} });
if (sampleApi !== reorderedApi) {
  failed += 1;
  console.error("[release:selftest] FAIL API 摘要应对声明顺序不敏感");
}
if (highestBump([{ bump: "patch" }, { bump: "minor" }, { bump: "major" }]) !== "major") {
  failed += 1;
  console.error("[release:selftest] FAIL highestBump 应聚合出 major");
}
if (highestBump([]) !== undefined) {
  failed += 1;
  console.error("[release:selftest] FAIL highestBump 空集应为 undefined");
}
if (failed > 0) {
  console.error(`[release:selftest] FAIL —— ${failed} 个用例未通过`);
  process.exit(1);
}
console.log(`[release:selftest] OK —— ${cases.length + 3}/${cases.length + 3} 用例通过`);
