import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";
import type * as NodePathType from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  ENTRY?: unknown;
  CONFIG: { entry: string };
  isModuleSpecifier(spec: string): boolean;
  resolveModulePath(spec: string, modulesRoot?: string): string | null;
  createIsolatedTestLoader(
    config?: { entry: string },
    modulesRoot?: string
  ): ((spec: string) => unknown) & Record<string, unknown>;
  parseArgv(argv: string[]): {
    help: boolean;
    noChdir: boolean;
    cwd?: string;
    releaseRoot?: string;
    entry?: string;
    positional: string[];
  };
};

describe("runtime（语义化模块 specifier）", () => {
  it("CONFIG.entry 使用语义化入口", () => {
    expect(runtime.CONFIG.entry).toBe("platform/daemon-bootstrap");
    expect(runtime.isModuleSpecifier("shared/sleep-format-time")).toBe(true);
    expect(runtime.isModuleSpecifier("instances/lifecycle/instance-base")).toBe(true);
    expect(runtime.isModuleSpecifier("instances/a/b/c")).toBe(false);
    expect(runtime.isModuleSpecifier("nope")).toBe(false);
    expect(runtime.isModuleSpecifier("core/../x")).toBe(false);
  });

  it("parseArgv 支持 --entry=<业务模块/模块> 与位置参数", () => {
    expect(runtime.parseArgv([])).toMatchObject({ help: false, noChdir: false });
    const opts = runtime.parseArgv([
      "--entry=shared/sleep-format-time",
      "--release-root=/tmp/app",
      "--cwd",
      "/tmp/app/daemon",
      "--no-chdir",
    ]);
    expect(opts.entry).toBe("shared/sleep-format-time");
    expect(opts.releaseRoot).toBe("/tmp/app");
    expect(opts.cwd).toBe("/tmp/app/daemon");
    expect(opts.noChdir).toBe(true);
  });

  it("resolveModulePath 解析 dist/ts 下的语义化模块，未知返回 null", () => {
    expect(runtime.resolveModulePath("shared/sleep-format-time")).toBe(
      path.resolve("dist/ts", "shared", "sleep-format-time.js")
    );
    expect(runtime.resolveModulePath("instances/lifecycle/instance-base")).toBe(
      path.resolve("dist/ts", "instances", "lifecycle", "instance-base.js")
    );
    expect(runtime.resolveModulePath("shared/does-not-exist")).toBeNull();
    expect(runtime.resolveModulePath("unknown/foo")).toBeNull();
  });

  it("createIsolatedTestLoader 加载模块、缓存并拒绝未知 specifier", () => {
    const req = runtime.createIsolatedTestLoader();
    const mod = req("shared/sleep-format-time") as { formatTime(v: number): string };
    expect(typeof mod.formatTime).toBe("function");
    expect(mod.formatTime(61)).toBe("1m 1s");
    expect(req("shared/sleep-format-time")).toBe(mod);
    expect(() => req("shared/does-not-exist")).toThrow(/module not found/);
    expect(() => req(123 as unknown as string)).toThrow(/invalid module specifier/);
    const pathMod = req("path") as typeof NodePathType;
    expect(typeof pathMod.join).toBe("function");
  });
});
