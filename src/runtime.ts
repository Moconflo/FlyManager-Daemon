/**
 * daemon TS 运行时入口（可测试化版本）。
 *
 * 模块以语义化 specifier 标识：`<分类>/<模块名>`（如 platform/daemon-bootstrap）。
 * 运行时把 specifier 解析为 `dist/ts/<spec>.js`；npm 包 / Node 内置模块直接交给 Node require。
 *
 * 行为约定与 web 侧 `_meta/loader.js` 一致：
 *   - 注入 FLYMANAGER_RELEASE_ROOT / NODE_PATH，chdir 到组件目录，再装配入口模块
 *   - 模块默认导出 API 对象（原生 ESM）
 *
 * 编译：tsc -p src/tsconfig.json  →  daemon/dist/ts/*.js
 * 运行：node daemon/dist/ts/runtime.js [entrySpec] --cwd=<dir> --release-root=<dir>
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { ENTRY } from "./config.js";
import type { CliOptions, ModuleLike, RuntimeConfig, IsolatedTestLoader } from "@flymanager/contracts/types";

export const COMPONENT = "daemon";

const HERE = path.dirname(fileURLToPath(import.meta.url));

const TEST_ROOTS: string[] = [];
process.once("exit", () => {
  if (process.env.FLY_TEST_KEEP_ROOTS === "1") return;
  for (const root of TEST_ROOTS) {
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      /* best-effort: 进程退出时清理测试模块副本失败不影响测试结果 */
    }
  }
});

/** Vitest 下为每个 loader 复制独立模块图，避免原生 ESM 缓存共享核心服务/模块状态。 */
function isolateModulesRoot(sourceRoot: string): string {
  if (!process.env.VITEST) return sourceRoot;
  if (sourceRoot !== MODULES_ROOT) {
    dereferenceSymlinks(sourceRoot);
    const pkg = path.join(sourceRoot, "package.json");
    if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, JSON.stringify({ type: "module" }) + "\n");
    const nm = path.join(sourceRoot, "node_modules");
    if (!fs.existsSync(nm)) fs.symlinkSync(path.join(COMPONENT_DIR, "node_modules"), nm, "dir");
    return sourceRoot;
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fly-test-roots-"));
  fs.cpSync(sourceRoot, root, { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ type: "module" }) + "\n");
  fs.symlinkSync(path.join(COMPONENT_DIR, "node_modules"), path.join(root, "node_modules"), "dir");
  TEST_ROOTS.push(root);
  return root;
}

function dereferenceSymlinks(root: string): void {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isSymbolicLink()) {
      const real = fs.realpathSync(full);
      const stat = fs.statSync(real);
      fs.rmSync(full, { recursive: true, force: true });
      if (stat.isDirectory()) fs.cpSync(real, full, { recursive: true });
      else fs.copyFileSync(real, full);
    } else if (entry.isDirectory()) {
      dereferenceSymlinks(full);
    }
  }
}

const nodeRequire: NodeRequire = createRequire(import.meta.url);

/** dist/ts/runtime.js → daemon/ */
export const COMPONENT_DIR = path.resolve(HERE, "..", "..");
/** 编译产物里的模块根目录：dist/ts/ */
export const MODULES_ROOT = path.resolve(HERE);

export const CONFIG: RuntimeConfig = { entry: ENTRY };

export const MODULE_CATEGORIES = [
  "shared",
  "platform",
  "server",
  "files",
  "instances",
  "containers",
  "proxies",
  "scheduling",
  "security",
] as const;

const MODULE_SPEC_RE = new RegExp(
  "^(?:" + MODULE_CATEGORIES.join("|") + ")/(?:[a-z0-9]+(?:-[a-z0-9]+)*/)?[a-z0-9]+(?:-[a-z0-9]+)*$"
);

export function isModuleSpecifier(spec: string): boolean {
  return MODULE_SPEC_RE.test(spec);
}

/** 把模块 specifier 解析为编译后的文件路径（不存在返回 null）。 */
export function resolveModulePath(spec: string, modulesRoot: string = MODULES_ROOT): string | null {
  if (!isModuleSpecifier(spec)) return null;
  const candidate = path.join(modulesRoot, spec + ".js");
  return fs.existsSync(candidate) ? candidate : null;
}

export function usage(): void {
  console.error(
    [
      "Usage: node dist/ts/runtime.js [business/module] [options]",
      "",
      "Options:",
      "  --cwd=<dir>            working directory (default: <releaseRoot>/daemon)",
      "  --release-root=<dir>   release root (default: 组件目录的父目录，即 <app>)",
      "  --no-chdir             do not change working directory",
      "  --entry=<spec>         entry module spec (default: config.ENTRY)",
      "  -h, --help             show this help",
      "",
      "Env: FLYMANAGER_RELEASE_ROOT, FLYMANAGER_CWD, FLYMANAGER_NO_CHDIR=1",
    ].join("\n")
  );
}

export function parseArgv(argv: string[]): CliOptions {
  const out: CliOptions = { help: false, noChdir: false, positional: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg === "--no-chdir") out.noChdir = true;
    else if (arg === "--cwd") out.cwd = argv[++i]!;
    else if (arg.startsWith("--cwd=")) out.cwd = arg.slice("--cwd=".length);
    else if (arg === "--release-root") out.releaseRoot = argv[++i]!;
    else if (arg.startsWith("--release-root=")) out.releaseRoot = arg.slice("--release-root=".length);
    else if (arg === "--entry") out.entry = argv[++i]!;
    else if (arg.startsWith("--entry=")) out.entry = arg.slice("--entry=".length);
    else if (!arg.startsWith("-")) out.positional.push(arg);
    // 其余 flag 原样留在 process.argv 中供入口模块判断
  }
  return out;
}

/** 创建测试隔离加载器：加载原生 ESM API 对象；生产入口不走此加载器。 */
export function createIsolatedTestLoader(
  _config: RuntimeConfig = CONFIG,
  modulesRoot: string = MODULES_ROOT
): IsolatedTestLoader {
  const cache = new Map<string, ModuleLike>();
  const isolatedRoot = isolateModulesRoot(modulesRoot);

  /**
   * 运行时加载器自身的错误统一走 AppError("RUNTIME_ERROR")；在 app-error 模块尚不可用时回退普通 Error，
   * 避免错误报告路径本身导致二次失败。
   */
  function createRuntimeAppError(message: string): Error {
    try {
      const appErrorModule = isolatedLoader<{
        AppError: new (code: string, message: string) => Error;
      }>("shared/app-error");
      return new appErrorModule.AppError("RUNTIME_ERROR", message);
    } catch {
      return new Error(message);
    }
  }

  const isolatedLoader = ((spec: string): unknown => {
    if (typeof spec !== "string" || spec.length === 0) {
      throw createRuntimeAppError("invalid module specifier: " + String(spec));
    }
    return loadRaw(spec);
  }) as IsolatedTestLoader;

  function loadRaw(spec: string): unknown {
    // 入口 isolatedLoader 已校验 spec 为非空字符串；这里只处理规范化与缓存。
    const cached = cache.get(spec);
    if (cached) return cached.exports;
    if (isModuleSpecifier(spec)) {
      const modulePath = resolveModulePath(spec, isolatedRoot);
      if (!modulePath) throw createRuntimeAppError("module not found: " + spec);
      const loaded = nodeRequire(modulePath) as { default?: unknown };
      const module: ModuleLike = { id: spec, exports: {}, loaded: false };
      cache.set(spec, module);
      // 原生 ESM 模块默认导出 API 对象；不再接受旧 factory 函数。
      if (
        !loaded ||
        typeof loaded !== "object" ||
        !("default" in loaded) ||
        !loaded.default ||
        typeof loaded.default !== "object"
      ) {
        throw createRuntimeAppError("invalid module export: " + spec);
      }
      module.exports = loaded.default;
      module.loaded = true;
      return module.exports;
    }
    // npm 包 / Node 内置模块
    return nodeRequire(spec);
  }

  return isolatedLoader;
}

export function main(argv: string[] = process.argv.slice(2)): void {
  const opts = parseArgv(argv);
  if (opts.help) {
    usage();
    return;
  }

  const releaseRoot = path.resolve(
    opts.releaseRoot || process.env.FLYMANAGER_RELEASE_ROOT || path.resolve(COMPONENT_DIR, "..")
  );
  const desiredCwd = path.resolve(opts.cwd || process.env.FLYMANAGER_CWD || path.join(releaseRoot, COMPONENT));
  const shouldChdir = !opts.noChdir && process.env.FLYMANAGER_NO_CHDIR !== "1";

  process.env.FLYMANAGER_RELEASE_ROOT = releaseRoot;

  const depsDir = path.join(releaseRoot, COMPONENT, "node_modules");
  let depsState = "absent";
  if (fs.existsSync(depsDir)) {
    const parts = String(process.env.NODE_PATH || "")
      .split(path.delimiter)
      .filter(Boolean);
    if (!parts.includes(depsDir)) parts.unshift(depsDir);
    process.env.NODE_PATH = parts.join(path.delimiter);
    (nodeRequire("module") as { _initPaths(): void })._initPaths();
    depsState = "on";
  }

  let chdirState = "off";
  if (shouldChdir) {
    try {
      process.chdir(desiredCwd);
      chdirState = "on";
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[ts-runtime] chdir failed: " + desiredCwd + ": " + message);
      process.exit(2);
    }
  }

  const entry = String(opts.entry || opts.positional[0] || CONFIG.entry);
  const entryPath = resolveModulePath(entry);
  if (!entryPath) {
    console.error("[ts-runtime] entry module not found: " + entry);
    process.exit(2);
  }

  console.error(
    "[ts-runtime] component=" +
      COMPONENT +
      " releaseRoot=" +
      releaseRoot +
      " cwd=" +
      desiredCwd +
      " actualCwd=" +
      process.cwd() +
      " entry=" +
      entry +
      " chdir=" +
      chdirState +
      " deps=" +
      depsState
  );

  try {
    // 生产入口直接使用 Node 原生 ESM 加载；隔离加载器只保留给测试。
    nodeRequire(entryPath);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[ts-runtime] bootstrap failed: " + message);
    process.exit(1);
  }
}

/** 解析当前被执行的脚本路径（仅作为 CLI 直接运行时非空）。 */
export function resolveInvokedScript(argv1: string | undefined): string {
  return argv1 ? fs.realpathSync(argv1) : "";
}

// 作为入口执行时启动；被测试 import/require 时不自动启动。
const invokedScript = resolveInvokedScript(process.argv[1]);
/* istanbul ignore if -- 仅作为脚本直接执行时命中；被 import/require 的测试不进入该入口。 */
if (invokedScript && invokedScript === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main();
}
