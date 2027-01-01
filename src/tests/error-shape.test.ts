/** shared/error-shape：从普通错误对象提取 code/statusCode，替代重复 `as` 断言。 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";
import nodePath from "node:path";
import fsExtra from "fs-extra";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface ErrorShapeModule {
  rawErrorCode(value: unknown): string | number | undefined;
  rawStatusCode(value: unknown): number | undefined;
}

describe("shared/error-shape", () => {
  const mod = api<ErrorShapeModule>("shared/error-shape");

  it("rawErrorCode 提取字符串/数字 code，忽略缺失与非法类型", () => {
    expect(mod.rawErrorCode({ code: "ENOENT" })).toBe("ENOENT");
    expect(mod.rawErrorCode({ code: 404 })).toBe(404);
    expect(mod.rawErrorCode({ code: true })).toBeUndefined();
    expect(mod.rawErrorCode({})).toBeUndefined();
    expect(mod.rawErrorCode(null)).toBeUndefined();
    expect(mod.rawErrorCode("err")).toBeUndefined();
  });

  it("rawStatusCode 仅接受数字 statusCode", () => {
    expect(mod.rawStatusCode({ statusCode: 404 })).toBe(404);
    expect(mod.rawStatusCode({ statusCode: "404" })).toBeUndefined();
    expect(mod.rawStatusCode({})).toBeUndefined();
    expect(mod.rawStatusCode(undefined)).toBeUndefined();
  });
});

describe("原生 ESM 默认导入形状", () => {
  it("内部模块默认导出为 API 对象且不带 __esModule 标记", () => {
    const mod = api<Record<string, unknown>>("shared/app-error");
    expect(typeof mod.AppError).toBe("function");
    expect("__esModule" in mod).toBe(false);
  });

  it("CJS 包使用 Node 原生默认导入，无需 .default 解包", () => {
    expect(typeof fsExtra.existsSync).toBe("function");
  });

  it("Node 内置模块默认导入直接暴露 API", () => {
    expect(nodePath.join("a", "b")).toContain("a");
  });
});
