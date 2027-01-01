#!/usr/bin/env node
/**
 * 类型断言收敛门禁：统计非测试源码中的显式类型断言（`as`、非空 `!`、`<T>x`），并分类为
 * require 边界 / 模块互操作 / exports 常量 / 手写；与 architecture/type-assertions.baseline.json 比较；
 * 总数与手写 `as` 均只允许持平或下降（后者的门禁对应“require 外手写 as 收敛”）。
 * 用法：node scripts/check-casts.cjs [--update]
 */
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const BASELINE = path.join(ROOT, "architecture", "type-assertions.baseline.json");
const update = process.argv.includes("--update");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

const rows = [];
let total = 0;
let asCount = 0;
let nonNullCount = 0;
let requireBoundaryCount = 0;
let moduleInteropCount = 0;
let exportsConstantCount = 0;
let handwrittenCount = 0;
let asConstCount = 0;
/** 集中边界/互操作 helper 模块内的断言按“模块互操作/边界”计，不计入业务手写 as。 */
const INTEROP_HELPER_FILES = new Set(["src/shared/cjs-interop.ts", "src/shared/type-guards.ts", "src/runtime.ts"]);
for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  if (rel.includes("/tests/")) continue;
  const source = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  let count = 0;
  const visit = (node) => {
    if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      count += 1;
      asCount += 1;
      const text = node.getText(sf).replace(/\s+/g, " ");
      let boundary = /require\(/.test(text);
      let interop = false;
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (
          ts.isCallExpression(parent) &&
          ts.isIdentifier(parent.expression) &&
          ["require", "importDefault", "importStar"].includes(parent.expression.text)
        ) {
          boundary = true;
        }
        if (ts.isFunctionLike(parent)) {
          const outer = parent.parent;
          if (
            outer &&
            ts.isVariableDeclaration(outer) &&
            ts.isIdentifier(outer.name) &&
            /^import(Default|Star)/.test(outer.name.text)
          ) {
            interop = true;
          }
        }
      }
      if (/^exports\.[A-Za-z0-9_$]+ as /.test(text)) exportsConstantCount += 1;
      else if (/ as const$/.test(text)) asConstCount += 1;
      else if (boundary) requireBoundaryCount += 1;
      else if (interop || /__esModule/.test(text) || INTEROP_HELPER_FILES.has(rel)) moduleInteropCount += 1;
      else handwrittenCount += 1;
    } else if (ts.isNonNullExpression(node)) {
      count += 1;
      nonNullCount += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (count > 0) rows.push([count, rel]);
  total += count;
}
rows.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]));

if (update) {
  fs.writeFileSync(
    BASELINE,
    JSON.stringify(
      {
        note: "类型断言基线：非测试源码中的 as / ! / <T> 断言总数（scripts/check-casts.cjs --update 维护）。只允许持平或下降；新增后需评审。",
        total,
        asAssertions: asCount,
        nonNullAssertions: nonNullCount,
        asRequireBoundary: requireBoundaryCount,
        asModuleInterop: moduleInteropCount,
        asExportsConstant: exportsConstantCount,
        asConstAssertions: asConstCount,
        asHandwritten: handwrittenCount,
      },
      null,
      2
    ) + "\n"
  );
  console.log(
    `[casts] 已更新基线：${total} 个类型断言（as ${asCount} / ! ${nonNullCount}；` +
      `require 边界 ${requireBoundaryCount} / 互操作 ${moduleInteropCount} / exports 常量 ${exportsConstantCount} / 手写 ${handwrittenCount}）`
  );
  process.exit(0);
}

if (!fs.existsSync(BASELINE)) {
  console.error(
    "[casts] FAIL —— 缺少 architecture/type-assertions.baseline.json；请先运行 npm run casts:check -- --update 并评审"
  );
  process.exit(1);
}
const baseline = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
if (
  total > baseline.total ||
  (typeof baseline.asHandwritten === "number" && handwrittenCount > baseline.asHandwritten)
) {
  console.error(
    `[casts] FAIL —— 类型断言增加：当前 ${total} > 基线 ${baseline.total}（as ${asCount} / ! ${nonNullCount}；` +
      `手写 ${handwrittenCount} / 基线手写 ${baseline.asHandwritten ?? "未记录"}）`
  );
  console.error(
    "前 10 个模块：" +
      rows
        .slice(0, 10)
        .map(([c, f]) => `${f}=${c}`)
        .join("，")
  );
  process.exit(1);
}
if (total < baseline.total) {
  console.log(`[casts] 基线可收缩：当前 ${total} < 基线 ${baseline.total}（评审后运行 --update 收紧）`);
}
console.log(
  `[casts] OK —— ${total} 个类型断言（as ${asCount} / ! ${nonNullCount}；require 边界 ${requireBoundaryCount} / ` +
    `互操作 ${moduleInteropCount} / exports 常量 ${exportsConstantCount} / 手写 ${handwrittenCount}），基线 ${baseline.total}；最多模块：` +
    rows
      .slice(0, 5)
      .map(([c, f]) => `${f}(${c})`)
      .join("，")
);
