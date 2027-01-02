#!/usr/bin/env node
/**
 * 架构边界门禁：把业务模块边界、依赖方向、适配器归属、循环依赖与共享状态变成可执行规则。
 *
 * 规则来源：daemon/ARCHITECTURE.md（ADR-001 ~ ADR-004）。
 * 用法：
 *   node scripts/check-architecture.cjs                     # 校验（CI 门禁）
 *   node scripts/check-architecture.cjs --update            # 更新循环依赖与共享状态基线（需评审）
 *
 * 说明：业务模块通过原生 ESM 静态 import（含 `import type`、side-effect import）与
 * 动态 `import()` 引用；这里用 TypeScript AST 解析真实依赖图，并区分运行时依赖与仅类型依赖，
 * 不依赖外部 architecture 工具。
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { builtinModules } = require("node:module");
const ts = require("typescript");

const ROOT_ARG = process.argv.find((arg) => arg.startsWith("--root="));
const ROOT = ROOT_ARG ? path.resolve(ROOT_ARG.slice("--root=".length)) : path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const BASELINE_FILE = path.join(ROOT, "architecture", "cycles.baseline.json");
const STATE_BASELINE_FILE = path.join(ROOT, "architecture", "state.baseline.json");

/** 业务模块目录与分层。新增业务模块必须同步更新这里的策略。 */
const CATEGORY_LAYER = {
  shared: "foundation",
  platform: "foundation",
  server: "interface",
  files: "domain",
  instances: "domain",
  containers: "domain",
  proxies: "domain",
  scheduling: "domain",
  security: "domain",
};

/** 组合根：唯一允许依赖全部层的模块。 */
const COMPOSITION_ROOT = "platform/daemon-bootstrap";
/** 不允许任何 reexport 聚合：跨模块引用必须指向具体模块。 */
const REEXPORT_ALLOWED = new Set();
/** 路由注册表：接口层中允许被领域模块引用的唯一入口（插件注册模式，见 ADR-002）。 */
const ROUTE_REGISTRY = "server/router-navigation";
const KOA_APP = "server/koa-app";

/** 外部 SDK 的适配器归属：第三方框架/驱动只能在其适配器层内出现。 */
const ADAPTER_CONFINEMENT = {
  koa: ["server"],
  axios: ["platform/http-client"],
  "fs-extra": ["platform/file-system", "module-shapes"],
  "koa-body": ["server"],
  "@koa/router": ["server"],
  "socket.io": ["platform/daemon-bootstrap"],
  dockerode: ["platform/docker-client"],
  "node-schedule": ["scheduling"],
  "rcon-srcds": ["platform/rcon-client"],
  log4js: ["platform"],
  "@iarna/toml": ["platform"],
  yaml: ["platform"],
  properties: ["platform"],
  pidusage: ["platform/process-usage"],
  uuid: ["platform/random"],
  child_process: ["platform/process"],
  fs: ["platform/file-system"],
  "fs/promises": ["platform/file-system"],
  net: ["platform/http-client"],
  dns: ["platform/http-client"],
  "dns/promises": ["platform/http-client"],
  http: ["platform/http-client"],
  https: ["platform/http-client"],
};

const FOUNDATION = new Set(
  Object.entries(CATEGORY_LAYER)
    .filter(([, layer]) => layer === "foundation")
    .map(([category]) => category)
);

const builtins = new Set(builtinModules);
function isBuiltin(spec) {
  if (spec.startsWith("node:")) return true;
  const bare = spec.replace(/^node:/, "");
  if (builtins.has(bare)) return true;
  // 子路径内置模块（如 fs/promises、stream/promises）在部分 Node 版本不在 builtinModules 中。
  const head = bare.split("/")[0];
  return bare.includes("/") && builtins.has(head) && !bare.startsWith("@");
}

function walkTs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

function listModuleFiles(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listModuleFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

function collectModules() {
  const modules = new Map();
  for (const category of Object.keys(CATEGORY_LAYER)) {
    const dir = path.join(SRC, category);
    if (!fs.existsSync(dir)) {
      fail(`缺少业务模块目录: src/${category}`);
      continue;
    }
    for (const file of listModuleFiles(dir, [])) {
      const rel = path.relative(SRC, file).replace(/\\/g, "/").replace(/\.ts$/, "");
      modules.set(rel, { file, category, text: fs.readFileSync(file, "utf8") });
    }
  }
  return modules;
}

const errors = [];
const MAX_MODULE_LINES = 1000;
function fail(message) {
  errors.push(message);
}

function importIsTypeOnly(node) {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  const bindings = clause.namedBindings;
  if (!bindings || ts.isNamespaceImport(bindings)) return false;
  return bindings.elements.length > 0 && bindings.elements.every((element) => element.isTypeOnly);
}

function recordDependency(id, spec, typeOnly, file, modules, all, runtime, ext) {
  if (spec.startsWith("/")) {
    fail(`${id}: 禁止绝对路径导入 -> "${spec}"`);
    return;
  }
  if (!spec.startsWith(".")) {
    ext.add(spec);
    return;
  }
  if (spec.endsWith(".json")) {
    const target = path.resolve(path.dirname(file), spec);
    if (!fs.existsSync(target)) fail(`${id}: JSON 资源不存在 -> "${spec}"`);
    return;
  }
  if (!spec.endsWith(".js")) {
    fail(`${id}: 相对导入必须带 .js 扩展名 -> "${spec}"`);
    return;
  }
  const target = path.resolve(path.dirname(file), spec.slice(0, -3) + ".ts");
  if (target !== SRC && !target.startsWith(SRC + path.sep)) {
    fail(`${id}: 导入越出 src -> "${spec}"`);
    return;
  }
  const rel = path.relative(SRC, target).replace(/\\/g, "/");
  const targetId = rel.replace(/\.ts$/, "");
  if (modules.has(targetId)) {
    all.add(targetId);
    if (!typeOnly) runtime.add(targetId);
    return;
  }
  if (targetId === "types" || targetId === "module-shapes") {
    if (!typeOnly) fail(`${id}: ${targetId}.ts 只能 import type -> "${spec}"`);
    return;
  }
  if (targetId === "runtime" || targetId === "config") {
    fail(`${id}: 业务模块不得依赖运行时入口/配置模块 -> "${spec}"`);
    return;
  }
  if (targetId === "tests" || targetId.startsWith("tests/")) {
    fail(`${id}: 业务模块不得依赖测试代码 -> "${spec}"`);
    return;
  }
  if (!fs.existsSync(target)) {
    fail(`${id}: 引用了不存在的模块 -> "${spec}"`);
    return;
  }
  fail(`${id}: 只能导入业务模块入口或 types/module-shapes -> "${spec}"`);
}

/** 解析原生 ESM 依赖图：static import / side-effect import / export-from / 动态 import。 */
function parseGraph(modules, deps) {
  const edges = new Map();
  const runtimeEdges = new Map();
  const externals = new Map();
  for (const [id, { file, text }] of modules) {
    const all = new Set();
    const runtime = new Set();
    const ext = new Set();
    const sf = ts.createSourceFile(id + ".ts", text, ts.ScriptTarget.Latest, true);

    const visit = (node) => {
      if (ts.isImportDeclaration(node)) {
        if (!ts.isStringLiteral(node.moduleSpecifier)) {
          fail(`${id}: import 的模块说明符必须是字符串字面量`);
        } else {
          recordDependency(id, node.moduleSpecifier.text, importIsTypeOnly(node), file, modules, all, runtime, ext);
        }
      } else if (ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier) {
          if (!REEXPORT_ALLOWED.has(id)) {
            fail(`${id}: 禁止 reexport 聚合（跨模块引用必须指向具体模块）`);
          }
          if (ts.isStringLiteral(node.moduleSpecifier)) {
            const typeOnly =
              node.isTypeOnly ||
              (node.exportClause &&
                ts.isNamedExports(node.exportClause) &&
                node.exportClause.elements.length > 0 &&
                node.exportClause.elements.every((element) => element.isTypeOnly));
            recordDependency(id, node.moduleSpecifier.text, typeOnly, file, modules, all, runtime, ext);
          }
        } else if (node.exportClause && ts.isNamedExports(node.exportClause)) {
          const namedRuntime = node.exportClause.elements.filter((element) => !element.isTypeOnly);
          if (namedRuntime.length > 0 && !node.isTypeOnly) {
            fail(`${id}: 业务模块只允许默认导出；禁止命名运行时导出（发现 export { ... }）`);
          }
        }
      } else if (ts.isExportAssignment(node)) {
        if (node.isExportEquals) fail(`${id}: 禁止 export =；业务模块只能默认导出 API`);
      } else if (ts.isImportEqualsDeclaration(node)) {
        fail(`${id}: 禁止 import = require；请使用原生 import`);
      } else if (ts.isCallExpression(node)) {
        if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
          fail(`${id}: 业务模块禁止 require()，请使用原生 import`);
        } else if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          if (node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
            recordDependency(id, node.arguments[0].text, false, file, modules, all, runtime, ext);
          } else {
            fail(`${id}: 禁止非字面量的动态 import()`);
          }
        } else if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === "d" &&
          id === "instances/lifecycle/dispatcher" &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          const spec = node.arguments[0].text;
          if (!modules.has(spec)) fail(`${id}: 动态命令表引用了不存在的模块 -> "${spec}"`);
          else {
            all.add(spec);
            runtime.add(spec);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);

    for (const spec of ext) {
      const declared = deps.has(spec) || [...deps.keys()].some((dep) => spec === dep || spec.startsWith(dep + "/"));
      if (!isBuiltin(spec) && !declared) {
        fail(`${id}: 引用了未声明的外部依赖 -> "${spec}"（请加入 package.json dependencies）`);
      }
    }
    edges.set(id, [...all].sort());
    runtimeEdges.set(id, [...runtime].sort());
    externals.set(id, [...ext].sort());
  }
  return { edges, runtimeEdges, externals };
}

function checkSpecifiers(modules, edges, externals, deps) {
  for (const [id, targets] of edges) {
    for (const target of targets) {
      const sourceCategory = id.split("/")[0];
      const category = CATEGORY_LAYER[sourceCategory];
      const targetCategory = target.split("/")[0];
      const layer = CATEGORY_LAYER[targetCategory];

      // 规则 1：基础层不可依赖领域层/接口层（组合根除外）。
      if (FOUNDATION.has(sourceCategory) && id !== COMPOSITION_ROOT && (layer === "domain" || layer === "interface")) {
        fail(`${id} -> ${target}: 基础层不得依赖 ${layer} 层（仅 ${COMPOSITION_ROOT} 例外）`);
      }
      // 规则 2：接口层只能被组合根（koa-app）或路由注册表消费者引用。
      if (layer === "interface" && category !== "interface") {
        const allowed = target === ROUTE_REGISTRY || (target === KOA_APP && id === COMPOSITION_ROOT);
        if (!allowed) {
          fail(`${id} -> ${target}: 领域模块不得直接依赖接口层 ${target}（路由注册请使用 ${ROUTE_REGISTRY}）`);
        }
      }
      // 规则 3：组合根不得被任何业务模块引用（只允许运行时入口加载）。
      if (target === COMPOSITION_ROOT) {
        fail(`${id} -> ${COMPOSITION_ROOT}: 组合根只能由运行时入口加载`);
      }
    }
  }

  // 规则 3b：时间读取统一走 platform/clock 端口适配器，禁止业务模块直接调用 Date.now()。
  for (const [id, { text }] of modules) {
    if (id !== "platform/clock" && /\bDate\.now\s*\(/.test(text)) {
      fail(`${id}: 禁止直接调用 Date.now()；请使用 platform/clock 端口适配器`);
    }
  }

  // 规则 4：第三方框架/驱动的适配器归属。
  for (const [id, specs] of externals) {
    const category = id.split("/")[0];
    for (const spec of specs) {
      const allowed = ADAPTER_CONFINEMENT[spec];
      if (!allowed) continue;
      const ok = allowed.includes(id) || allowed.includes(category);
      if (!ok) {
        fail(`${id}: ${spec} 只能出现在适配器范围 [${allowed.join(", ")}] 内（外部 SDK 不得渗透到核心/领域层）`);
      }
    }
  }

  // 规则 5：业务模块只允许默认导出；允许 type-only 导出（interface/type）用于声明可命名类型，
  // 禁止命名运行时代码导出（class/function/const/let/var/enum）。
  for (const [id, { text }] of modules) {
    const exported = [...text.matchAll(/^export\s+(?!default\b)(class|function|const|let|var|enum)\b/gm)];
    for (const match of exported) {
      fail(`${id}: 业务模块只允许默认导出；仅允许 type-only 导出（发现 export ${match[1]}）`);
    }
  }
  const contractsTypes = path.join(ROOT, "packages", "contracts", "src", "types.ts");
  const typesPath = fs.existsSync(contractsTypes) ? contractsTypes : path.join(SRC, "types.ts");
  const typesText = fs.readFileSync(typesPath, "utf8");
  for (const match of typesText.matchAll(/^import[\s\S]*?from\s+"([^"]+)"/gm)) {
    // 共享类型只允许依赖 node:* 类型或纯类型品牌模块；第三方 SDK 类型不得进入公共契约。
    if (
      !match[1].startsWith("node:") &&
      match[1] !== "./brand-types.js" &&
      match[1] !== "@flymanager/contracts/brand-types"
    ) {
      fail(
        `types.ts: 共享类型只允许依赖 node:* 类型或 brand-types（发现 "${match[1]}"）；第三方 SDK 类型不得进入公共契约`
      );
    }
  }
  // 规则 6：非 node 类型导入只允许出现在 module-shapes.ts（SDK 形状别名边界）。
  const typeImportRe = /^import\s+type\s+[^;]*?from\s+"([^"]+)"/gm;
  for (const file of walkTs(SRC)) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    if (rel === "src/module-shapes.ts" || rel === "src/tests" || rel.startsWith("src/tests/")) continue;
    if (rel === "src/types.ts") continue; // 已由独立规则约束
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(typeImportRe)) {
      const from = match[1];
      if (
        from.startsWith("node:") ||
        from.startsWith(".") ||
        from === "@flymanager/contracts" ||
        from.startsWith("@flymanager/contracts/")
      )
        continue;
      const moduleId = rel.replace(/^src\//, "").replace(/\.ts$/, "");
      const category = moduleId.split("/")[0];
      const allowed = ADAPTER_CONFINEMENT[from];
      const adapterOwned = Array.isArray(allowed) && (allowed.includes(category) || allowed.includes(moduleId));
      if (adapterOwned) continue;
      fail(
        `${rel}: 第三方 SDK 类型只允许在 src/module-shapes.ts 或对应的适配器模块内引入（发现 import type from "${from}"）`
      );
    }
  }
  // 未使用参数保留：deps 在 parseGraph 已用于校验，这里显式引用以表明契约。
  void deps;
}

/** 共享可变状态基线：模块级可变变量 + 模块级工厂单例/对象状态。 */
function collectSharedState(modules) {
  const entries = [];
  for (const [id, { text }] of modules) {
    // 1) 普通模块级 let/var（生成式 __fly_exp_* 装载变量除外）
    for (const match of text.matchAll(/^(?:let|var)\s+(?!__fly_)([A-Za-z_$][A-Za-z0-9_$]*)/gm)) {
      entries.push(`${id}:${match[1]}`);
    }
    // 2) default API 中暴露的模块级工厂单例 / 模块级对象状态
    const apiProps = new Map();
    for (const match of text.matchAll(/^\s{2}([A-Za-z_$][A-Za-z0-9_$]*): __fly_exp_(\d+),?$/gm)) {
      apiProps.set(Number(match[2]), match[1]);
    }
    const addState = (match, kind) => {
      const index = Number(match[1]);
      const prop = apiProps.get(index) || `__fly_exp_${index}`;
      entries.push(`${id}:${prop}#${kind}`);
    };
    for (const match of text.matchAll(/^ {2}__fly_exp_(\d+) = __fly_exp_\d+\(\);$/gm)) addState(match, "factory");
    for (const match of text.matchAll(/^ {2}__fly_exp_(\d+) = \{/gm)) addState(match, "object");
    // 模块级 `const X = new ...`（含 class 表达式）再经 `__fly_exp_N = X` 导出为 API 单例。
    const instanceVars = new Set();
    for (const match of text.matchAll(/^ {2}const ([A-Za-z_$][\w$]*) = new\b/gm)) instanceVars.add(match[1]);
    for (const match of text.matchAll(/^ {2}__fly_exp_(\d+) = ([A-Za-z_$][\w$]*);$/gm)) {
      if (instanceVars.has(match[2])) addState(match, "instance");
    }
    for (const match of text.matchAll(/^ {2}__fly_exp_(\d+) = new\b/gm)) addState(match, "instance");
  }
  return [...new Set(entries)].sort();
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

function computeSccs(ids, edges) {
  let index = 0;
  const idx = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const sccs = [];
  function strong(v) {
    idx.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of edges.get(v) || []) {
      if (!idx.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), idx.get(w)));
      }
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      for (;;) {
        const w = stack.pop();
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1 || (edges.get(v) || []).includes(v)) sccs.push(comp.sort());
    }
  }
  for (const id of [...ids].sort()) if (!idx.has(id)) strong(id);
  return sccs;
}

function readBaseline() {
  if (!fs.existsSync(BASELINE_FILE)) return null;
  const parsed = JSON.parse(fs.readFileSync(BASELINE_FILE, "utf8"));
  return Array.isArray(parsed.groups) ? parsed.groups.map((group) => [...group].sort()) : null;
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const deps = new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.optionalDependencies || {})]);
  const modules = collectModules();
  const { edges, runtimeEdges, externals } = parseGraph(modules, deps);
  checkSpecifiers(modules, edges, externals, deps);

  const ids = [...modules.keys()];
  const sccs = computeSccs(ids, edges);
  const currentGroups = sccs.map((group) => [...group].sort());
  const singletons = collectSharedState(modules);
  let maxModuleLines = { lines: 0, id: "" };
  for (const [id, { text }] of modules) {
    const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    if (lines > maxModuleLines.lines) maxModuleLines = { lines, id };
    if (lines > MAX_MODULE_LINES) {
      fail(
        `模块行数超预算：${id}（${lines} 行 > ${MAX_MODULE_LINES}）；请按职责拆分（见 ARCHITECTURE.md 模块行数预算）`
      );
    }
  }

  if (process.argv.includes("--update")) {
    writeJson(BASELINE_FILE, {
      note: "循环依赖基线：仅登记已评审的存量循环。门禁禁止新增循环/合并循环；修复循环后请用 --update 收缩基线。",
      groups: currentGroups,
    });
    const previousState = fs.existsSync(STATE_BASELINE_FILE)
      ? JSON.parse(fs.readFileSync(STATE_BASELINE_FILE, "utf8"))
      : {};
    const reviewed = previousState.reviewed || {};
    const nextReviewed = {};
    for (const entry of singletons) {
      if (typeof reviewed[entry] === "string" && reviewed[entry].trim()) nextReviewed[entry] = reviewed[entry];
    }
    writeJson(STATE_BASELINE_FILE, {
      note: "共享可变状态基线：模块级 let/var、模块级工厂单例与对象状态；每条存量必须填写 reviewed 理由（见 ARCHITECTURE.md）。",
      singletons,
      reviewed: nextReviewed,
    });
    console.log(
      `[arch] 已更新基线：循环 ${currentGroups.length} 组 / ${currentGroups.reduce((n, g) => n + g.length, 0)} 个模块；` +
        `共享单例 ${singletons.length} 个`
    );
  } else {
    const baseline = readBaseline();
    if (!baseline) {
      fail(`缺少循环依赖基线 ${path.relative(ROOT, BASELINE_FILE)}（首次建立请运行 --update 并评审）`);
    } else {
      for (const group of currentGroups) {
        const covered = baseline.some((base) => group.every((node) => base.includes(node)));
        if (!covered) {
          fail(`新增循环依赖（未在基线内）: ${group.join(", ")}`);
        }
      }
      for (const base of baseline) {
        const covered = currentGroups.some((group) => group.every((node) => base.includes(node)));
        if (!covered && base.length > 0) {
          console.log(`[arch] 基线组已消除，可在下次评审后收缩基线: ${base.join(", ")}`);
        }
      }
    }
    const stateBaselineFile = fs.existsSync(STATE_BASELINE_FILE)
      ? JSON.parse(fs.readFileSync(STATE_BASELINE_FILE, "utf8"))
      : null;
    const stateBaseline = stateBaselineFile ? stateBaselineFile.singletons || [] : null;
    if (!stateBaseline) {
      fail(`缺少共享状态基线 ${path.relative(ROOT, STATE_BASELINE_FILE)}（首次建立请运行 --update 并评审）`);
    } else {
      const reviewed = (stateBaselineFile && stateBaselineFile.reviewed) || {};
      for (const entry of stateBaseline) {
        if (typeof reviewed[entry] !== "string" || !reviewed[entry].trim()) {
          fail(`共享状态基线缺少 reviewed 理由 -> ${entry}（请补充理由或移除存量）`);
        }
      }
      for (const entry of singletons) {
        if (!stateBaseline.includes(entry)) {
          fail(
            `新增共享可变状态 ${entry}：优先通过显式参数/事件/注入依赖传递；确需共享请评审后运行 --update 登记（见 ARCHITECTURE.md）`
          );
        }
      }
      for (const entry of stateBaseline) {
        if (!singletons.includes(entry)) {
          console.log(`[arch] 基线中的共享单例已移除，可在下次评审后收缩基线: ${entry}`);
        }
      }
    }
  }

  // 统一输出。
  if (errors.length > 0) {
    console.error(`\n[arch] FAIL —— 架构门禁未通过（${errors.length} 项）：`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log(
    `[arch] OK —— ${ids.length} 个模块、${[...runtimeEdges.values()].reduce((n, list) => n + list.length, 0)} 条运行时依赖 / ` +
      `${[...edges.values()].reduce((n, list) => n + list.length, 0)} 条含类型依赖；` +
      `基础层反向依赖 0（组合根除外）、适配器归属合规、循环依赖 ${currentGroups.length} 组（均在基线内）、` +
      `共享可变状态 ${singletons.length} 个（均在基线内）、模块行数 ≤ ${MAX_MODULE_LINES}（最大 ${maxModuleLines.id} ${maxModuleLines.lines} 行）。`
  );
}

main();
