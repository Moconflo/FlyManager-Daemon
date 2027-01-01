/**
 * 覆盖率补充测试：files/upload/upload-manager 的注册表上限、撤销与清理分支。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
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

interface WriterLike {
  instanceUuid?: string;
  accessGrantUuid?: string;
  path: string;
  id?: string;
  size: number;
  lastUpdate: number;
  stopToken?: string;
  isLeaseActive(at?: number): boolean;
  markAccessGrantRevoked(): void;
  stop(): Promise<unknown> | unknown;
}

interface UploadManagerLike {
  uploads: Map<string, WriterLike>;
  cleanupPromise: Promise<void> | null;
  exitPromise: Promise<void> | null;
  janitor: unknown;
  exiting: boolean;
  add(writer: WriterLike): string;
  get(id: string): WriterLike | undefined;
  delete(id: string): boolean;
  getByPath(filePath: string): { id: string; writer: WriterLike } | undefined;
  getByPathInside(filePath: string): Array<{ id: string; writer: WriterLike }>;
  revokeGrantBoundUploads(
    identity: { instanceUuid?: unknown; accessGrantUuid?: unknown },
    callback?: (writer: WriterLike) => Promise<unknown> | unknown
  ): Promise<number>;
  revokeUploadsByAccessGrantUuid(
    value: unknown,
    callback?: (writer: WriterLike) => Promise<unknown> | unknown
  ): Promise<number>;
  collectExpiredUploadKeys(now?: number): string[];
  stopAndForget(key: string, writer: WriterLike): Promise<void>;
  clearExpired(): Promise<void>;
  exit(): Promise<void>;
}

interface UploadManagerModule {
  MAX_ACTIVE_UPLOADS_PER_NODE: number;
  MAX_ACTIVE_UPLOADS_PER_INSTANCE: number;
  MAX_ACTIVE_UPLOAD_RESERVED_BYTES: number;
  matchesUploadToken(value: { stopToken?: unknown } | null | undefined, token: unknown): boolean;
  normalizeUploadPath(value: string): string;
  isSameOrNestedUploadPath(parent: string, child: string): boolean;
  startUploadJanitor(next: () => Promise<unknown>): ReturnType<typeof setInterval>;
  UploadManager: new (startJanitor?: boolean) => UploadManagerLike;
  default: UploadManagerLike;
}

const mod = api<UploadManagerModule>("files/upload/upload-manager");
const UploadManager = mod.UploadManager;

function makeWriter(overrides: Partial<WriterLike> = {}): WriterLike {
  return {
    instanceUuid: "instance-1",
    accessGrantUuid: "grant-1",
    path: "/root/upload.bin",
    size: 10,
    lastUpdate: Date.now(),
    stopToken: "token",
    isLeaseActive: () => true,
    markAccessGrantRevoked: () => undefined,
    stop: async () => undefined,
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("覆盖率补充：upload-manager path and token helpers", () => {
  it("normalize / nested 判断与 matchesUploadToken", () => {
    expect(mod.normalizeUploadPath("/root/a/../b")).toBe(path.resolve("/root/b"));
    expect(mod.isSameOrNestedUploadPath("/root/a", "/root/a/b")).toBe(true);
    expect(mod.isSameOrNestedUploadPath("/root/a", "/root/a")).toBe(true);
    expect(mod.isSameOrNestedUploadPath("/root/a/b", "/root/a")).toBe(false);
    expect(mod.matchesUploadToken({ stopToken: "abc" }, "abc")).toBe(true);
    expect(mod.matchesUploadToken({ stopToken: "abc" }, "abcd")).toBe(false);
    expect(mod.matchesUploadToken({ stopToken: "abc" }, "xyz")).toBe(false);
    expect(mod.matchesUploadToken({ stopToken: "" }, "")).toBe(false);
    expect(mod.matchesUploadToken(null, "abc")).toBe(false);
    expect(mod.matchesUploadToken(undefined, undefined)).toBe(false);
  });

  it("startUploadJanitor 的首次触发、并发跳过与失败/成功收敛", async () => {
    vi.useFakeTimers();
    let calls = 0;
    let settle: (() => void) | undefined;
    const janitor = mod.startUploadJanitor(() => {
      calls += 1;
      if (calls === 1) {
        return new Promise<void>((resolve) => {
          settle = resolve;
        });
      }
      return Promise.resolve();
    });
    try {
      await vi.advanceTimersByTimeAsync(300000);
      expect(calls).toBe(1);
      await vi.advanceTimersByTimeAsync(300000);
      expect(calls).toBe(1);
      settle?.();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(300000);
      expect(calls).toBe(2);
    } finally {
      clearInterval(janitor);
    }

    const failing = mod.startUploadJanitor(async () => {
      throw new Error("janitor failed");
    });
    try {
      await vi.advanceTimersByTimeAsync(300000);
      await Promise.resolve();
    } finally {
      clearInterval(failing);
    }
  });
});

describe("覆盖率补充：upload-manager registration limits", () => {
  it("add 拒绝退出、过期租约、非法大小与节点/实例/字节上限", () => {
    const manager = new UploadManager(false);
    expect(manager.get("missing")).toBeUndefined();
    expect(() => manager.add(makeWriter({ isLeaseActive: () => false }))).toThrow(/lease expired/);
    expect(() => manager.add(makeWriter({ size: Number.NaN }))).toThrow(/Invalid upload reserved size/);
    expect(() => manager.add(makeWriter({ size: -1 }))).toThrow(/Invalid upload reserved size/);
    expect(() => manager.add(makeWriter({ size: mod.MAX_ACTIVE_UPLOAD_RESERVED_BYTES + 1 }))).toThrow(
      /reserved bytes limit/
    );

    const perInstance = new UploadManager(false);
    for (let i = 0; i < mod.MAX_ACTIVE_UPLOADS_PER_INSTANCE; i += 1) {
      perInstance.add(makeWriter({ instanceUuid: "same" }));
    }
    expect(() => perInstance.add(makeWriter({ instanceUuid: "same" }))).toThrow(/Instance active upload task limit/);

    const perNode = new UploadManager(false);
    for (let i = 0; i < mod.MAX_ACTIVE_UPLOADS_PER_NODE; i += 1) {
      perNode.add(makeWriter({ instanceUuid: "node-" + i }));
    }
    expect(() => perNode.add(makeWriter({ instanceUuid: "node-over" }))).toThrow(/Node active upload task limit/);

    const exiting = new UploadManager(false);
    exiting.exiting = true;
    expect(() => exiting.add(makeWriter())).toThrow(/shutting down/);
  });

  it("get / delete / getByPath / getByPathInside 路径匹配", () => {
    const manager = new UploadManager(false);
    const writer = makeWriter({ path: "/root/a/b.bin" });
    const id = manager.add(writer);
    expect(manager.get(id)).toBe(writer);
    expect(manager.getByPath("/root/a/./b.bin")?.id).toBe(id);
    expect(manager.getByPath("/root/other.bin")).toBeUndefined();
    expect(manager.getByPathInside("/root/a").map((entry) => entry.id)).toEqual([id]);
    expect(manager.getByPathInside("/root/a/b.bin").map((entry) => entry.id)).toEqual([id]);
    expect(manager.getByPathInside("/root/a/b.bin/child")).toEqual([]);
    expect(manager.getByPathInside("/elsewhere")).toEqual([]);
    expect(manager.delete(id)).toBe(true);
    expect(manager.delete(id)).toBe(false);
  });
});

describe("覆盖率补充：upload-manager revocation and cleanup", () => {
  it("revokeGrantBoundUploads 校验身份、撤销匹配并容忍 callback 失败", async () => {
    await expect(managerOf().revokeGrantBoundUploads({ instanceUuid: "", accessGrantUuid: "g" })).rejects.toThrow(
      /incomplete/
    );
    await expect(managerOf().revokeGrantBoundUploads({ instanceUuid: "i", accessGrantUuid: "" })).rejects.toThrow(
      /incomplete/
    );

    const manager = new UploadManager(false);
    let revoked = 0;
    const matching = makeWriter({
      markAccessGrantRevoked: () => {
        revoked += 1;
      },
    });
    const other = makeWriter({ accessGrantUuid: "other" });
    manager.add(matching);
    manager.add(other);
    const stopping = makeWriter({ stop: async () => undefined });
    manager.add(stopping);
    const failed = makeWriter({
      stop: async () => {
        throw new Error("stop failed");
      },
    });
    manager.add(failed);
    const count = await manager.revokeGrantBoundUploads(
      { instanceUuid: "instance-1", accessGrantUuid: "grant-1" },
      async (w) => {
        return await w.stop();
      }
    );
    expect(count).toBe(3);
    expect(revoked).toBe(1);
    expect(manager.uploads.size).toBe(1);
    expect(await manager.revokeGrantBoundUploads({ instanceUuid: "none", accessGrantUuid: "none" })).toBe(0);
  });

  it("revokeUploadsByAccessGrantUuid 校验空值、撤销并容忍 callback 失败", async () => {
    await expect(managerOf().revokeUploadsByAccessGrantUuid("")).rejects.toThrow(/incomplete/);
    await expect(managerOf().revokeUploadsByAccessGrantUuid("  ")).rejects.toThrow(/incomplete/);

    const manager = new UploadManager(false);
    const matching = makeWriter({
      stop: async () => {
        throw new Error("fail");
      },
    });
    manager.add(matching);
    manager.add(makeWriter({ accessGrantUuid: "other" }));
    const count = await manager.revokeUploadsByAccessGrantUuid("grant-1", async (w) => await w.stop());
    expect(count).toBe(1);
    expect(manager.uploads.size).toBe(1);
    expect(await manager.revokeUploadsByAccessGrantUuid("unknown")).toBe(0);
  });

  it("collectExpiredUploadKeys / stopAndForget 覆盖租约、超时与 stop 失败", async () => {
    const manager = new UploadManager(false);
    let active = true;
    const inactive = manager.add(makeWriter({ isLeaseActive: () => active }));
    active = false;
    const stale = manager.add(makeWriter({ instanceUuid: "stale", lastUpdate: 0 }));
    const fresh = manager.add(makeWriter({ instanceUuid: "fresh", lastUpdate: Date.now() }));
    const keys = manager.collectExpiredUploadKeys(Date.now()).sort();
    expect(keys).toEqual([inactive, stale].sort());
    expect(keys).not.toContain(fresh);

    await manager.stopAndForget(inactive, manager.get(inactive)!);
    expect(manager.get(inactive)).toBeUndefined();
    const failing = manager.get(stale)!;
    failing.stop = async () => {
      throw new Error("stop error");
    };
    await manager.stopAndForget(stale, failing);
    expect(manager.get(stale)).toBeUndefined();
  });

  it("clearExpired 覆盖并发 cleanupPromise、空集合与退出后跳过", async () => {
    const manager = new UploadManager(false);
    await manager.clearExpired();
    let release: (() => void) | undefined;
    const stale = makeWriter({
      lastUpdate: 0,
      stop: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    });
    const id = manager.add(stale);
    const first = manager.clearExpired();
    const second = manager.clearExpired();
    expect(manager.cleanupPromise).not.toBeNull();
    release?.();
    await Promise.all([first, second]);
    expect(manager.cleanupPromise).toBeNull();
    expect(manager.get(id)).toBeUndefined();

    const exiting = new UploadManager(false);
    const staleExiting = makeWriter({ lastUpdate: 0 });
    exiting.add(staleExiting);
    exiting.exiting = true;
    await exiting.clearExpired();
    expect(exiting.uploads.size).toBe(1);
  });

  it("exit 覆盖 janitor 清理、cleanupPromise 等待与幂等", async () => {
    const withJanitor = new UploadManager(true);
    expect(withJanitor.janitor).not.toBeNull();
    const exitPromise = withJanitor.exit();
    expect(withJanitor.janitor).toBeNull();
    await withJanitor.exit();
    await exitPromise;

    const manager = new UploadManager(false);
    let release: (() => void) | undefined;
    const stale = makeWriter({
      lastUpdate: 0,
      stop: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    });
    manager.add(stale);
    const cleanup = manager.clearExpired();
    const exit = manager.exit();
    release?.();
    await Promise.all([cleanup, exit]);
    expect(manager.uploads.size).toBe(0);
    expect(manager.exiting).toBe(true);
  });
});

function managerOf(): UploadManagerLike {
  return new UploadManager(false);
}
