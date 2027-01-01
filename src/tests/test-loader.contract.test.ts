/**
 * 契约测试：锁定 src/types.ts 的 `IsolatedTestLoader` 返回值契约。
 *
 * `IsolatedTestLoader` 的返回值契约（2026-12-17 typed require 迁移）：
 * 调用点通过 `require<T>(spec)` 显式声明模块导出形状；默认返回 **unknown**，
 * 不允许退回 any。本文件锁定该契约：
 *
 * 1. 编译期锁：`IsUnknown<ReturnType<IsolatedTestLoader>>` 必须为 true，且 `IsAny` 必须为 false。
 * 2. 运行时锁：createIsolatedTestLoader() 必须可调用，且同一 spec 命中模块缓存。
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

import type { IsolatedTestLoader } from "@flymanager/contracts/types";

/** `ReturnType<IsolatedTestLoader>` = 默认返回值（契约值）。 */
type ContractReturn = ReturnType<IsolatedTestLoader>;

/** 判断 T 是否为 any。 */
type IsAny<T> = 0 extends 1 & T ? true : false;
/** 判断 T 是否为 unknown（排除 any）。 */
type IsUnknown<T> =
  IsAny<T> extends true ? false : unknown extends T ? ([keyof T] extends [never] ? true : false) : false;

// 编译期锁：默认返回值必须是 unknown，且不得为 any。
const contractMustStayUnknown: IsUnknown<ContractReturn> = true;
const contractMustNotBeAny: IsAny<ContractReturn> = false;

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(): ((spec: string) => unknown) & Record<string, unknown>;
};

describe("IsolatedTestLoader 契约", () => {
  it("编译期：默认返回值必须是 unknown 且不得为 any（typed require 契约，见 types.ts）", () => {
    // 运行时占位：真正的校验发生在 tsc --noEmit。
    expect(contractMustStayUnknown).toBe(true);
    expect(contractMustNotBeAny).toBe(false);
  });

  it("运行时：createIsolatedTestLoader 可调用且同一 spec 命中模块缓存", () => {
    const req = runtime.createIsolatedTestLoader();
    expect(typeof req).toBe("function");
    const first = req("shared/sleep");
    expect(first).toBeDefined();
    expect(req("shared/sleep")).toBe(first);
  });

  it("显式泛型：调用点声明模块导出形状后获得精确类型", () => {
    const req = runtime.createIsolatedTestLoader() as unknown as IsolatedTestLoader;
    const shape = req<{
      rawErrorCode(input: unknown): string | number | undefined;
      rawStatusCode(input: unknown): string | number | undefined;
    }>("shared/error-shape");
    const code: string | number | undefined = shape.rawErrorCode({ code: "ENOENT" });
    expect(code).toBe("ENOENT");
    expect(shape.rawStatusCode({ statusCode: 404 })).toBe(404);
    const appError = req<{
      AppError: new (...args: unknown[]) => unknown;
      errorMessage(value: unknown): string;
    }>("shared/app-error");
    expect(typeof appError.AppError).toBe("function");
    expect(appError.errorMessage(new Error("x"))).toBe("x");
  });
});
