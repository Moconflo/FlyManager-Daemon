/**
 * 覆盖率补充测试：以纯函数/边界输入为主，覆盖各模块的分支。
 *
 * 与 typed-modules.test.ts 相同方式加载 dist/ts 运行时；测试只调用公开导出，
 * 不触碰私有状态、不发起真实网络/进程。
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface ValueHelpers {
  isEmpty(value: unknown): boolean;
  toText(value: unknown): string | null;
  toNumber(value: unknown): number | null;
  toBoolean(value: unknown): boolean | null;
  supposeValue<T>(value: T | null | undefined, fallback: T): T;
  configureEntityParams(
    target: Record<string, unknown>,
    source: Record<string, unknown>,
    key: string,
    cast: (v: unknown) => unknown
  ): boolean;
}

describe("覆盖率补充：core helpers", () => {
  const v = api<ValueHelpers>("shared/is-empty-to");

  it("isEmpty / toText / toNumber / toBoolean 覆盖空值与非空值分支", () => {
    expect(v.isEmpty(null)).toBe(true);
    expect(v.isEmpty(undefined)).toBe(true);
    expect(v.isEmpty("")).toBe(false);
    expect(v.toText(" abc ")).toBe(" abc ");
    expect(v.toText(123)).toBe("123");
    expect(v.toText(null)).toBeNull();
    expect(v.toNumber("12")).toBe(12);
    expect(v.toNumber("x")).toBeNull();
    expect(v.toBoolean("true")).toBe(true);
    expect(v.toBoolean("false")).toBe(true);
    expect(v.toBoolean(1)).toBe(true);
  });

  it("supposeValue / configureEntityParams 分支", () => {
    expect(v.supposeValue(null, 5)).toBe(5);
    expect(v.supposeValue(0, 5)).toBe(0);
    const target: Record<string, unknown> = { a: "1" };
    v.configureEntityParams(target, { a: "2" }, "a", Number);
    expect(target.a).toBe(1);
    v.configureEntityParams(target, { b: "5" }, "b", Number);
    expect(target.b).toBe(5);
    v.configureEntityParams(target, { c: 1 }, "c", Boolean);
    expect(target.c).toBe(true);
    v.configureEntityParams(target, { d: 1 }, "d", String);
    expect(target.d).toBe("1");
  });

  it("arrayUnique / removeTrail / commandStringToArray 边界", () => {
    const au = api<{ arrayUnique(value: unknown): unknown[] }>("shared/array-unique");
    expect(au.arrayUnique([1, 1, 2])).toEqual([1, 2]);
    expect(au.arrayUnique([])).toEqual([]);
    expect(au.arrayUnique("ab")).toEqual(["a", "b"]);
    const rt = api<{ removeTrail(value: unknown, trail?: string): string }>("shared/remove-trail");
    expect(rt.removeTrail("abc///", "/")).toBe("abc//");
    expect(rt.removeTrail("abc", "/")).toBe("abc");
    expect(rt.removeTrail("", "/")).toBe("");
    const cs = api<{ commandStringToArray(value: unknown): string[] }>("shared/command-string-to");
    expect(cs.commandStringToArray("a b")).toEqual(["a", "b"]);
    expect(cs.commandStringToArray('"a b" c')).toEqual(["a b", "c"]);
    expect(cs.commandStringToArray("")).toEqual([]);
  });

  it("uuidGlobalIs / protocolVersionMin / sleepFormatTime 分支", () => {
    const u = api<{
      GLOBAL_INSTANCE_UUID: string;
      isGlobalInstanceUuid(value: unknown): boolean;
      requestTargetsGlobalInstance(value: unknown): boolean;
    }>("shared/uuid-global-is");
    expect(u.isGlobalInstanceUuid(u.GLOBAL_INSTANCE_UUID)).toBe(true);
    expect(u.isGlobalInstanceUuid("x")).toBe(false);
    expect(u.requestTargetsGlobalInstance(null)).toBe(false);
    expect(u.requestTargetsGlobalInstance({ instanceUuid: u.GLOBAL_INSTANCE_UUID })).toBe(true);
    expect(u.requestTargetsGlobalInstance({ instanceUuids: ["a", u.GLOBAL_INSTANCE_UUID] })).toBe(true);
    expect(u.requestTargetsGlobalInstance({ parameter: { targetInstanceUuid: u.GLOBAL_INSTANCE_UUID } })).toBe(true);
    const p = api<{
      PROTOCOL_VERSION: number;
      MIN_SUPPORTED_PROTOCOL_VERSION: number;
      isSupportedProtocolVersion(value: number): boolean;
    }>("shared/protocol-version-min");
    expect(p.isSupportedProtocolVersion(p.PROTOCOL_VERSION)).toBe(true);
    expect(p.isSupportedProtocolVersion(p.MIN_SUPPORTED_PROTOCOL_VERSION - 1)).toBe(false);
    const t = api<{ formatTime(value: number): string; sleep(ms: number): Promise<void> }>("shared/sleep-format-time");
    expect(typeof t.formatTime(0)).toBe("string");
    expect(typeof t.formatTime(3661000)).toBe("string");
    expect(typeof t.formatTime(-5)).toBe("string");
    return t.sleep(0).then(() => undefined);
  });

  it("CircularBuffer 溢出与快照分支", () => {
    const mod = api<{
      CircularBuffer: new (limit: number) => {
        push(value: unknown): void;
        pushLog(items: string): void;
        getCache(): { items: unknown[]; wasDeleted: boolean };
        snapshot(): unknown[];
        reset(): void;
      };
    }>("shared/circular-buffer");
    expect(() => new mod.CircularBuffer(0)).toThrow();
    const buffer = new mod.CircularBuffer(2);
    buffer.push(1);
    buffer.push(2);
    buffer.push(3);
    expect(buffer.snapshot().length).toBe(2);
    expect(buffer.getCache().items.length).toBe(2);
    buffer.pushLog("x".repeat(600));
    buffer.reset();
    expect(buffer.snapshot().length).toBe(0);
  });
});

describe("覆盖率补充：download/upload helpers", () => {
  it("resolveDownloadAccess 分支", () => {
    const m = api<{
      resolveDownloadAccessLeaseExpiresAt(value: { accessLeaseExpiresAt: unknown }, now?: number): number;
    }>("files/download/resolve-download-access");
    const future = Date.now() + 60000;
    expect(m.resolveDownloadAccessLeaseExpiresAt({ accessLeaseExpiresAt: future })).toBe(future);
    expect(() => m.resolveDownloadAccessLeaseExpiresAt({ accessLeaseExpiresAt: 1 })).toThrow();
    expect(() => m.resolveDownloadAccessLeaseExpiresAt({ accessLeaseExpiresAt: "x" })).toThrow();
    expect(() => m.resolveDownloadAccessLeaseExpiresAt({ accessLeaseExpiresAt: future }, Number.NaN)).toThrow();
  });

  it("mergeTrackedUploadRange 合并/越界分支", () => {
    const m = api<{
      MAX_TRACKED_UPLOAD_RANGES: number;
      mergeTrackedUploadRange(
        ranges: Array<{ start: number; end: number }>,
        start: number,
        end: number
      ): Array<{ start: number; end: number }>;
      assertUploadRangeCapacity(ranges: unknown, start: number, end: number): void;
    }>("files/upload/max-tracked-upload");
    const ranges1: Array<{ start: number; end: number }> = [];
    expect(m.mergeTrackedUploadRange(ranges1, 0, 10)).toBeUndefined();
    expect(ranges1).toEqual([{ start: 0, end: 10 }]);
    const ranges2: Array<{ start: number; end: number }> = [
      { start: 0, end: 10 },
      { start: 20, end: 30 },
    ];
    m.mergeTrackedUploadRange(ranges2, 9, 21);
    expect(ranges2).toEqual([{ start: 0, end: 30 }]);
    expect(() => m.assertUploadRangeCapacity([], -1, 1)).toThrow();
  });

  it("checkFileName / normalizedJoin / clearUploadFiles 分支", () => {
    const m = api<{
      checkFileName(value: string): boolean;
      normalizedJoin(...segments: string[]): string;
      clearUploadFiles(files: unknown): void;
    }>("files/manager/check-name-clear");
    expect(m.checkFileName("a.txt")).toBe(true);
    expect(m.checkFileName("../a")).toBe(false);
    expect(m.checkFileName("a:b")).toBe(true);
    expect(m.normalizedJoin("a", "b")).toBe("a/b");
    expect(m.normalizedJoin("/a", "/b")).toBe("/a/b");
    m.clearUploadFiles([]);
  });
});

describe("覆盖率补充：security helpers", () => {
  it("sanitizeClientErrorPayload 分支", () => {
    const m = api<{
      sanitizeClientErrorPayload(value: unknown, secretValues?: readonly unknown[], depth?: number): unknown;
    }>("shared/sanitize-client-error");
    expect(m.sanitizeClientErrorPayload("error: password=abcde", ["abcde"])).toContain("[redacted-secret]");
    expect(m.sanitizeClientErrorPayload(new Error("boom token=abcdef12"))).toContain("boom");
    const obj: Record<string, unknown> = { password: "secret", token: "abcdef12", ok: 1 };
    obj.self = obj;
    const sanitized = m.sanitizeClientErrorPayload(obj) as Record<string, unknown>;
    expect(sanitized.password).toBe("[redacted-secret]");
    expect(sanitized.token).toBe("[redacted-secret]");
    expect(sanitized.self).toBe("[redacted-error-detail]");
    expect(m.sanitizeClientErrorPayload(null)).toBeNull();
    expect(m.sanitizeClientErrorPayload(42)).toBe(42);
  });

  it("redactProxyServiceConfig / redactInstanceConfigSecrets / settingRequiresAdminCapability 分支", () => {
    const m = api<{
      redactProxyServiceConfig(value: unknown, stats: unknown): Record<string, unknown>;
      redactInstanceConfigSecrets(value: unknown): unknown;
      settingRequiresAdminCapability(value: unknown): boolean;
    }>("proxies/redact-proxy-service");
    const redacted = m.redactProxyServiceConfig(
      { mode: "pool", pool: { provider: { key: "k", password: "p", server: "s" } }, tunnel: { key: "k" } },
      { available: 1 }
    );
    expect(redacted.mode).toBe("pool");
    expect(m.settingRequiresAdminCapability({ language: "zh" })).toBe(false);
    expect(m.settingRequiresAdminCapability({ nickname: "x" })).toBe(true);
    expect(m.settingRequiresAdminCapability(null)).toBe(false);
    const instance = m.redactInstanceConfigSecrets({
      enableRcon: true,
      rconPassword: "p",
      terminalOption: { pty: true },
    });
    expect(instance).toBeTruthy();
    expect(m.redactInstanceConfigSecrets(null)).toBeNull();
  });

  it("summarize* 分支", () => {
    const m = api<{
      summarizeInstanceConfigForLog(value: unknown): { configuredFields: string[] };
      summarizeCommandForLog(value: unknown): { configured: boolean; argumentCount: number | undefined };
      summarizeTextForLog(value: unknown): { configured: boolean; byteLength: number; lineCount: number };
      summarizeScheduleTaskForLog(value: unknown): Record<string, unknown>;
      summarizeExternalUrlForLog(value: unknown): string;
    }>("platform/summarize-for-log");
    expect(m.summarizeInstanceConfigForLog({ nickname: "a", cwd: "/x" }).configuredFields.length).toBeGreaterThan(0);
    expect(m.summarizeCommandForLog(["java", "-jar", "a.jar"]).argumentCount).toBe(2);
    expect(m.summarizeCommandForLog("").configured).toBe(false);
    expect(m.summarizeTextForLog("a\nb").lineCount).toBeGreaterThan(1);
    expect(m.summarizeTextForLog("x".repeat(5000)).byteLength).toBe(5000);
    expect(typeof m.summarizeScheduleTaskForLog({ cron: "* * * * *", command: "x" })).toBe("object");
    expect(m.summarizeExternalUrlForLog("https://user:pass@example.com/a?token=abcdef")).not.toContain("pass");
    expect(m.summarizeExternalUrlForLog("not a url")).toBeTruthy();
  });
});
