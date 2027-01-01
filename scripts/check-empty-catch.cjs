#!/usr/bin/env node
/**
 * 空 catch 审计门禁：非测试源码中的每个空 catch 都必须包含 `best-effort:` 原因注释。
 * 空 catch 只允许用于“清理/探测/可选操作失败不阻断主流程”；主路径错误必须继续抛出或转换为 AppError。
 * 用法：node scripts/check-empty-catch.cjs
 */
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");

function walkTs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

let total = 0;
const violations = [];
const byFile = new Map();
for (const file of walkTs(SRC)) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  if (rel.includes("/tests/")) continue;
  const source = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isCatchClause(node) && node.block.statements.length === 0) {
      total += 1;
      byFile.set(rel, (byFile.get(rel) || 0) + 1);
      const clauseText = source.slice(node.getStart(sf), node.getEnd());
      if (!clauseText.includes("best-effort:")) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        violations.push(`${rel}:${line}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}
if (violations.length > 0) {
  console.error(`[catch-audit] FAIL —— ${violations.length} 处空 catch 缺少 best-effort 原因标注：`);
  for (const item of violations) console.error(`  - ${item}`);
  console.error("空 catch 必须注释为 `/* best-effort: 原因 */`；主路径错误请抛出或转换为 AppError。");
  process.exit(1);
}
console.log(`[catch-audit] OK —— ${total} 个空 catch 均已标注 best-effort 原因（涉及 ${byFile.size} 个模块）`);
