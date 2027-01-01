/**
 * 覆盖率补充：runtime 的模块解析/缓存、隔离测试加载器与 CLI 入口。
 *
 * 辅助函数使用 os.tmpdir 下的最小模块根目录，不写入仓库；main 只加载无副作用的
 * shared/sleep-format-time，并对 process.exit/chdir 做受控替身。
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

interface CliOptionsLike {
  help: boolean;
  noChdir: boolean;
  cwd?: string;
  releaseRoot?: string;
  entry?: string;
  positional: string[];
}

interface IsolatedTestLoaderLike {
  (spec: string): unknown;
}

interface RuntimeModule {
  COMPONENT: string;
  COMPONENT_DIR: string;
  MODULES_ROOT: string;
  CONFIG: { entry: string };
  usage(): void;
  parseArgv(argv: string[]): CliOptionsLike;
  isModuleSpecifier(spec: string): boolean;
  resolveModulePath(spec: string, modulesRoot?: string): string | null;
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): IsolatedTestLoaderLike;
  main(argv?: string[]): void;
  resolveInvokedScript(argv1: string | undefined): string;
}

const originalCwd = process.cwd();
const requireCjs = createRequire(path.join(originalCwd, "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as RuntimeModule;

const tempRoots: string[] = [];

function makeRoot(name: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-runtime-" + name + "-"));
  tempRoots.push(root);
  return root;
}

function writeModule(root: string, spec: string, source: string): void {
  const file = path.join(root, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

afterAll(() => {
  for (const root of tempRoots) fs.rmSync(root, { recursive: true, force: true });
});

describe("覆盖率补充：runtime parseArgv/isModuleSpecifier/resolveModulePath", () => {
  it("覆盖全部参数形态与位置参数", () => {
    expect(runtime.parseArgv(["-h"]).help).toBe(true);
    expect(runtime.parseArgv(["--help"]).help).toBe(true);
    expect(runtime.parseArgv(["--no-chdir"]).noChdir).toBe(true);

    expect(runtime.parseArgv(["--cwd"])).toMatchObject({ cwd: undefined });
    expect(runtime.parseArgv(["--cwd", "/a"]).cwd).toBe("/a");
    expect(runtime.parseArgv(["--cwd=/b"]).cwd).toBe("/b");

    expect(runtime.parseArgv(["--release-root"])).toMatchObject({ releaseRoot: undefined });
    expect(runtime.parseArgv(["--release-root", "/r"]).releaseRoot).toBe("/r");
    expect(runtime.parseArgv(["--release-root=/s"]).releaseRoot).toBe("/s");

    expect(runtime.parseArgv(["--entry"])).toMatchObject({ entry: undefined });
    expect(runtime.parseArgv(["--entry", "shared/a"]).entry).toBe("shared/a");
    expect(runtime.parseArgv(["--entry=shared/b"]).entry).toBe("shared/b");

    const opts = runtime.parseArgv(["--unknown", "shared/pos", "-x", "second"]);
    expect(opts.positional).toEqual(["shared/pos", "second"]);
    expect(opts.help).toBe(false);
  });

  it("specifier 校验与自定义模块根目录", () => {
    expect(runtime.COMPONENT).toBe("daemon");
    expect(runtime.isModuleSpecifier("instances/lifecycle/instance-base")).toBe(true);
    expect(runtime.isModuleSpecifier("instances/a/b/c")).toBe(false);
    expect(runtime.isModuleSpecifier("files/download/dns-max-public")).toBe(true);
    expect(runtime.isModuleSpecifier("")).toBe(false);

    const root = makeRoot("resolve");
    writeModule(root, "shared/present", "export default {};\n");
    expect(runtime.resolveModulePath("shared/present", root)).toBe(path.join(root, "shared", "present.js"));
    expect(runtime.resolveModulePath("shared/missing", root)).toBeNull();
    expect(runtime.resolveModulePath("not-a-module", root)).toBeNull();
  });
});

describe("覆盖率补充：隔离测试加载器", () => {
  it("加载原生 ESM API 对象并命中缓存", () => {
    const root = makeRoot("loader");
    writeModule(root, "shared/present", "export default { value: 42 };\n");
    const loader = runtime.createIsolatedTestLoader({ entry: "shared/none" }, root);
    const first = loader("shared/present");
    expect(first).toEqual({ value: 42 });
    expect(loader("shared/present")).toBe(first);
  });

  it("模块缺失/非法导出回退到普通 Error", () => {
    const root = makeRoot("negative");
    writeModule(root, "shared/app-error", 'throw new Error("app-error unavailable");\nexport default {};\n');
    writeModule(root, "shared/bad-export", "export default 42;\n");
    const req = runtime.createIsolatedTestLoader({ entry: "shared/none" }, root);

    expect(() => req("shared/missing")).toThrow(/module not found: shared\/missing/);
    expect(() => req("shared/bad-export")).toThrow(/invalid module export: shared\/bad-export/);
    expect(() => req("")).toThrow(/invalid module specifier/);
    expect(() => req(123 as unknown as string)).toThrow(/invalid module specifier/);

    const builtin = req("path") as { join(...parts: string[]): string };
    expect(builtin.join("a", "b")).toBe("a/b");
  });

  it("原生装载返回模块 default，不构造隐式单例，并复用已覆盖模块", () => {
    const servicesRoot = makeRoot("services");
    writeModule(
      servicesRoot,
      "platform/subsystem-new",
      `export default {
  marker: "subsystem",
  createStorageSubsystem() { return { kind: "storage-instance" }; }
};
`
    );
    writeModule(
      servicesRoot,
      "platform/global-config",
      `export default {
  marker: "config",
  createGlobalConfiguration() { return { kind: "config-instance" }; }
};
`
    );
    writeModule(
      servicesRoot,
      "instances/lifecycle/instance-tasks",
      `export default {
  marker: "tasks",
  createInstanceTasks() { return { kind: "tasks-instance" }; }
};
`
    );

    const req = runtime.createIsolatedTestLoader({ entry: "platform/subsystem-new" }, servicesRoot);
    const subsystem = req("platform/subsystem-new") as { default?: unknown; marker?: string };
    expect(subsystem.marker).toBe("subsystem");
    expect(subsystem.default).toBeUndefined();
    expect(req("platform/subsystem-new")).toBe(subsystem);

    const globalConfig = req("platform/global-config") as { globalConfiguration?: unknown; marker?: string };
    expect(globalConfig.marker).toBe("config");
    expect(globalConfig.globalConfiguration).toBeUndefined();

    const tasks = req("instances/lifecycle/instance-tasks") as { default?: unknown; marker?: string };
    expect(tasks.marker).toBe("tasks");
    expect(tasks.default).toBeUndefined();

    const rawRoot = makeRoot("services-raw");
    writeModule(rawRoot, "platform/subsystem-new", "export default { raw: true };\n");
    writeModule(rawRoot, "platform/global-config", "export default { rawGlobal: true };\n");
    writeModule(rawRoot, "instances/lifecycle/instance-tasks", "export default { rawTasks: true };\n");
    const rawReq = runtime.createIsolatedTestLoader({ entry: "platform/global-config" }, rawRoot);
    expect(rawReq("platform/global-config")).toEqual({ rawGlobal: true });
    expect(rawReq("platform/global-config")).toEqual({ rawGlobal: true });
    expect(rawReq("platform/subsystem-new")).toEqual({ raw: true });
    expect(rawReq("instances/lifecycle/instance-tasks")).toEqual({ rawTasks: true });
  });
});

describe("覆盖率补充：runtime main", () => {
  const envKeys = ["FLYMANAGER_RELEASE_ROOT", "FLYMANAGER_CWD", "FLYMANAGER_NO_CHDIR", "NODE_PATH"] as const;
  const savedEnv: Record<(typeof envKeys)[number], string | undefined> = {
    FLYMANAGER_RELEASE_ROOT: undefined,
    FLYMANAGER_CWD: undefined,
    FLYMANAGER_NO_CHDIR: undefined,
    NODE_PATH: undefined,
  };
  let exitSpy: MockInstance<typeof process.exit> | undefined;
  let errorSpy: MockInstance<typeof console.error> | undefined;
  let envSaved = false;

  function saveEnv(): void {
    for (const key of envKeys) savedEnv[key] = process.env[key];
    envSaved = true;
  }

  function resetEnv(): void {
    if (!envSaved) return;
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    envSaved = false;
  }

  function expectExit(code: number, action: () => void): void {
    let exitCode: number | undefined;
    exitSpy = vi.spyOn(process, "exit").mockImplementation(((value?: number) => {
      exitCode = value;
      throw new Error("process.exit:" + String(value));
    }) as never);
    expect(action).toThrow(/process\.exit/);
    expect(exitCode).toBe(code);
    exitSpy?.mockRestore();
    exitSpy = undefined;
  }

  it("usage 输出帮助文本", () => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    runtime.usage();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const message = String(errorSpy.mock.calls[0]?.[0] as unknown);
    expect(message).toContain("Usage: node dist/ts/runtime.js");
    expect(message).toContain("--release-root");
    errorSpy.mockRestore();
    errorSpy = undefined;
  });

  it("--help 与缺失入口退出，不改变工作目录", () => {
    saveEnv();
    try {
      const root = makeRoot("main-help");
      errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      runtime.main(["--help"]);
      expect(errorSpy).toHaveBeenCalled();

      errorSpy.mockClear();
      expectExit(2, () => runtime.main(["--no-chdir", "--release-root=" + root, "--entry=shared/missing"]));
      const notFound = String(errorSpy.mock.calls.at(-1)?.[0] as unknown);
      expect(notFound).toContain("entry module not found: shared/missing");
      expect(process.cwd()).toBe(originalCwd);
    } finally {
      errorSpy?.mockRestore();
      errorSpy = undefined;
      exitSpy?.mockRestore();
      exitSpy = undefined;
      resetEnv();
    }
  });

  it("有效入口、依赖目录、环境变量与工作目录分支", async () => {
    saveEnv();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const releaseRoot = makeRoot("main-release");
      const componentDir = path.join(releaseRoot, runtime.COMPONENT);
      const depsDir = path.join(componentDir, "node_modules");
      fs.mkdirSync(depsDir, { recursive: true });

      process.env.NODE_PATH = "/existing";
      runtime.main([
        "--no-chdir",
        "--release-root=" + releaseRoot,
        "--cwd=" + componentDir,
        "--entry=shared/sleep-format-time",
      ]);
      expect(process.env.FLYMANAGER_RELEASE_ROOT).toBe(releaseRoot);
      expect(String(process.env.NODE_PATH).split(path.delimiter)[0]).toBe(depsDir);
      expect(process.cwd()).toBe(originalCwd);
      expect(errorSpy).toHaveBeenCalled();

      process.env.NODE_PATH = [depsDir, "/existing"].join(path.delimiter);
      const beforeLength = String(process.env.NODE_PATH).split(path.delimiter).length;
      runtime.main(["--no-chdir", "--release-root=" + releaseRoot, "shared/sleep-format-time"]);
      expect(String(process.env.NODE_PATH).split(path.delimiter)).toHaveLength(beforeLength);

      const sleepFormat = requireCjs("./dist/ts/shared/sleep-format-time.js") as {
        default: { formatTime(value: number): string; sleep(value: number): Promise<void> };
      };
      expect(sleepFormat.default.formatTime(30)).toBe("30s");
      expect(sleepFormat.default.formatTime(61)).toBe("1m 1s");
      await sleepFormat.default.sleep(0);
    } finally {
      errorSpy?.mockRestore();
      errorSpy = undefined;
      exitSpy?.mockRestore();
      exitSpy = undefined;
      resetEnv();
    }
  });

  it("使用环境变量与 --no-chdir=环境变量 抑制 chdir", () => {
    saveEnv();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const releaseRoot = makeRoot("main-env");
      fs.mkdirSync(path.join(releaseRoot, runtime.COMPONENT, "node_modules"), { recursive: true });
      process.env.FLYMANAGER_RELEASE_ROOT = releaseRoot;
      process.env.FLYMANAGER_CWD = path.join(releaseRoot, runtime.COMPONENT);
      process.env.FLYMANAGER_NO_CHDIR = "1";
      process.env.NODE_PATH = "";
      runtime.main(["shared/sleep-format-time"]);
      expect(process.cwd()).toBe(originalCwd);
      expect(String(process.env.NODE_PATH).split(path.delimiter)[0]).toBe(
        path.join(releaseRoot, runtime.COMPONENT, "node_modules")
      );

      const chdirRoot = makeRoot("main-chdir");
      const target = path.join(chdirRoot, runtime.COMPONENT);
      fs.mkdirSync(target, { recursive: true });
      delete process.env.FLYMANAGER_RELEASE_ROOT;
      delete process.env.FLYMANAGER_CWD;
      delete process.env.FLYMANAGER_NO_CHDIR;
      runtime.main(["--release-root=" + chdirRoot, "--cwd=" + target, "shared/sleep-format-time"]);
      expect(process.cwd()).toBe(target);
    } finally {
      process.chdir(originalCwd);
      errorSpy?.mockRestore();
      errorSpy = undefined;
      exitSpy?.mockRestore();
      exitSpy = undefined;
      resetEnv();
    }
  });

  it("无法 chdir 时退出码 2", () => {
    saveEnv();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const root = makeRoot("main-bad-cwd");
      const notDirectory = path.join(root, "file");
      fs.writeFileSync(notDirectory, "x");
      expectExit(2, () =>
        runtime.main(["--release-root=" + root, "--cwd=" + notDirectory, "--entry=shared/sleep-format-time"])
      );
      const message = String(errorSpy.mock.calls.at(-1)?.[0] as unknown);
      expect(message).toContain("chdir failed");
      expect(process.cwd()).toBe(originalCwd);
    } finally {
      errorSpy?.mockRestore();
      errorSpy = undefined;
      exitSpy?.mockRestore();
      exitSpy = undefined;
      resetEnv();
    }
  });

  afterEach(() => {
    exitSpy?.mockRestore();
    errorSpy?.mockRestore();
    exitSpy = undefined;
    errorSpy = undefined;
    resetEnv();
    if (process.cwd() !== originalCwd) process.chdir(originalCwd);
  });
  it("main 在入口模块抛错时记录 bootstrap failed 并 exit(1)", () => {
    const dir = path.join(process.cwd(), "dist", "ts", "shared");
    const file = path.join(dir, "runtime-boom-test.js");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, 'throw new Error("runtime boom");\nexport default {};\n');
    try {
      expectExit(1, () => runtime.main(["--no-chdir", "--entry=shared/runtime-boom-test"]));
    } finally {
      fs.rmSync(file, { force: true });
    }
  });
  it("main 默认 argv / 默认入口回退 / 非 Error 的 chdir 与 bootstrap 失败 / 非法 default 回退", () => {
    saveEnv();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const savedArgv = process.argv.slice();
    try {
      process.argv = [savedArgv[0]!, savedArgv[1]!, "--help"];
      runtime.main();
      expect(errorSpy).toHaveBeenCalled();
      process.argv = savedArgv;

      const oldEntry = runtime.CONFIG.entry;
      runtime.CONFIG.entry = "shared/sleep-format-time";
      try {
        runtime.main(["--no-chdir"]);
      } finally {
        runtime.CONFIG.entry = oldEntry;
      }

      const root = makeRoot("main-nonerror");
      const chdirSpy = vi.spyOn(process, "chdir").mockImplementation(() => {
        throw "chdir non-error";
      });
      try {
        expectExit(2, () =>
          runtime.main(["--release-root=" + root, "--cwd=" + root, "--entry=shared/sleep-format-time"])
        );
      } finally {
        chdirSpy.mockRestore();
      }
      const chdirMessage = String(errorSpy.mock.calls.at(-1)?.[0] as unknown);
      expect(chdirMessage).toContain("chdir failed");

      const sharedDir = path.join(process.cwd(), "dist", "ts", "shared");
      const boomFile = path.join(sharedDir, "runtime-boom-string.js");
      fs.mkdirSync(sharedDir, { recursive: true });
      fs.writeFileSync(boomFile, 'throw "boom string";\nexport default {};\n');
      try {
        expectExit(1, () => runtime.main(["--no-chdir", "--entry=shared/runtime-boom-string"]));
      } finally {
        fs.rmSync(boomFile, { force: true });
      }

      const modulesRoot = makeRoot("ensure-null");
      writeModule(modulesRoot, "platform/subsystem-new", "export default null;\n");
      writeModule(modulesRoot, "platform/global-config", "export default {};\n");
      const req = runtime.createIsolatedTestLoader({ entry: "platform/global-config" }, modulesRoot);
      expect(() => req("platform/subsystem-new")).toThrow(/invalid module export: platform\/subsystem-new/);
      expect(req("platform/global-config")).toEqual({});

      expect(runtime.resolveInvokedScript(undefined)).toBe("");
    } finally {
      process.argv = savedArgv;
      errorSpy?.mockRestore();
      errorSpy = undefined;
      resetEnv();
      if (process.cwd() !== originalCwd) process.chdir(originalCwd);
    }
  });
});
