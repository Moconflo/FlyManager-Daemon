/**
 * 覆盖率补充：低覆盖热点（文件稳定删除/归档操作/路径守卫/Legacy Ping）。
 *
 * - files/manager/remove-stable-no：真实模块 + 注入 fake fs 环境，覆盖平台守卫、
 *   条目校验、符号链接/普通文件删除、目录递归、身份变化与 ENOTEMPTY/EBUSY 重试。
 * - files/manager/file-archive-ops：直接构造 FileArchiveOps 并注入 fake 上下文。
 * - files/manager/file-path-guard：真实临时目录 + 受控 fs-extra realpath 失败。
 * - instances/query/minecraft-legacy-ping：替换 net.connect 为内存 socket。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as nodePath from "node:path";
import * as os from "node:os";

import type { FileArchiveOpsContext } from "@flymanager/contracts/types";

const requireCjs = createRequire(nodePath.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

/* -------------------------------------------------------------------------- *
 * files/manager/remove-stable-no
 * -------------------------------------------------------------------------- */

interface RemoveStat {
  dev: number;
  ino: number;
  isSymbolicLink(): boolean;
  isDirectory(): boolean;
}
interface RemoveHandle {
  fd: number;
  stat(): Promise<RemoveStat>;
  close(): Promise<void>;
}
interface RemoveEnv {
  platform: string;
  constants: { O_RDONLY: number; O_NOFOLLOW: number; O_DIRECTORY: number };
  open(path: string, flags: number): Promise<RemoveHandle>;
  lstat(path: string): Promise<RemoveStat>;
  readdir(path: string): Promise<string[]>;
  unlink(path: string): Promise<void>;
  rmdir(path: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}
interface RemoveStableModule {
  removeStableEntryNoFollow(
    parent: { fd: number; stableDirectoryPath: string },
    name: string,
    env?: RemoveEnv
  ): Promise<void>;
}

interface RemoveEnvOptions {
  platform?: string;
  noFollow?: number;
  directoryFlag?: number;
  lstat?: (target: string) => Promise<RemoveStat>;
  open?: (target: string, flags: number) => Promise<RemoveHandle>;
  readdir?: (target: string) => Promise<string[]>;
  unlink?: (target: string) => Promise<void>;
  rmdir?: (target: string) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
}

interface RemoveEnvCalls {
  open: Array<{ path: string; flags: number }>;
  unlink: string[];
  rmdir: string[];
  sleep: number[];
  close: number;
}

function makeRemoveStat(directory: boolean, symlink = false, dev = 1, ino = 2): RemoveStat {
  return {
    dev,
    ino,
    isDirectory: () => directory,
    isSymbolicLink: () => symlink,
  };
}

function createRemoveEnv(options: RemoveEnvOptions = {}): { env: RemoveEnv; calls: RemoveEnvCalls } {
  const calls: RemoveEnvCalls = { open: [], unlink: [], rmdir: [], sleep: [], close: 0 };
  const env: RemoveEnv = {
    platform: options.platform ?? "linux",
    constants: {
      O_RDONLY: 0,
      O_NOFOLLOW: options.noFollow ?? 0o400000,
      O_DIRECTORY: options.directoryFlag ?? 0o200000,
    },
    open: async (target, flags) => {
      calls.open.push({ path: target, flags });
      if (options.open) return options.open(target, flags);
      return {
        fd: 9,
        stat: async () => makeRemoveStat(true),
        close: async () => {
          calls.close += 1;
        },
      };
    },
    lstat: async (target) => {
      if (options.lstat) return options.lstat(target);
      return makeRemoveStat(false);
    },
    readdir: async (target) => (options.readdir ? options.readdir(target) : []),
    unlink: async (target) => {
      calls.unlink.push(target);
      if (options.unlink) await options.unlink(target);
    },
    rmdir: async (target) => {
      calls.rmdir.push(target);
      if (options.rmdir) await options.rmdir(target);
    },
    sleep: async (ms) => {
      calls.sleep.push(ms);
      if (options.sleep) await options.sleep(ms);
    },
  };
  return { env, calls };
}

describe("覆盖率补充：files/manager/remove-stable-no", () => {
  const mod = api<RemoveStableModule>("files/manager/remove-stable-no");
  const parent = { fd: 7, stableDirectoryPath: "/proc/self/fd/7" };
  const remove = (
    env: RemoveEnv,
    name = "leaf",
    handle: { fd: number; stableDirectoryPath: string } = parent
  ): Promise<void> => mod.removeStableEntryNoFollow(handle, name, env);

  it("拒绝非 Linux、缺少目录标志、非稳定句柄与非法条目名", async () => {
    await expect(remove(createRemoveEnv({ platform: "darwin" }).env)).rejects.toThrow(
      "Linux stable directory handles are required on this platform"
    );
    await expect(remove(createRemoveEnv({ noFollow: 0 }).env)).rejects.toThrow(
      "O_NOFOLLOW and O_DIRECTORY are required"
    );
    await expect(remove(createRemoveEnv({ directoryFlag: 0 }).env)).rejects.toThrow(
      "O_NOFOLLOW and O_DIRECTORY are required"
    );
    await expect(
      remove(createRemoveEnv().env, "leaf", { fd: 7, stableDirectoryPath: "/proc/self/fd/8" })
    ).rejects.toThrow("the parent directory is not addressed by its stable handle");
    for (const name of ["", ".", "..", "a/b", "/a"]) {
      await expect(remove(createRemoveEnv().env, name)).rejects.toThrow("invalid directory entry name");
    }
  });

  it("lstat ENOENT 静默忽略，其他错误（含空值）原样抛出", async () => {
    const missing = createRemoveEnv({
      lstat: async () => {
        throw Object.assign(new Error("gone"), { code: "ENOENT" });
      },
    });
    await expect(remove(missing.env)).resolves.toBeUndefined();
    expect(missing.calls.unlink).toEqual([]);

    const denied = Object.assign(new Error("denied"), { code: "EACCES" });
    await expect(
      remove(
        createRemoveEnv({
          lstat: async () => {
            throw denied;
          },
        }).env
      )
    ).rejects.toBe(denied);

    await expect(
      remove(
        createRemoveEnv({
          lstat: async () => {
            throw null;
          },
        }).env
      )
    ).rejects.toBeNull();
  });

  it("普通文件与符号链接直接 unlink，不打开目录句柄", async () => {
    const file = createRemoveEnv({ lstat: async () => makeRemoveStat(false) });
    await expect(remove(file.env)).resolves.toBeUndefined();
    expect(file.calls.unlink).toEqual(["/proc/self/fd/7/leaf"]);
    expect(file.calls.open).toEqual([]);

    const link = createRemoveEnv({ lstat: async () => makeRemoveStat(true, true) });
    await expect(remove(link.env)).resolves.toBeUndefined();
    expect(link.calls.unlink).toEqual(["/proc/self/fd/7/leaf"]);
    expect(link.calls.open).toEqual([]);
  });

  it("递归删除目录树、关闭子句柄并校验每次身份", async () => {
    let closed = 0;
    const topStat = makeRemoveStat(true, false, 1, 20);
    const nestedStat = makeRemoveStat(true, false, 1, 30);
    const lstats = new Map<string, RemoveStat>([
      ["/proc/self/fd/7/dir", topStat],
      ["/proc/self/fd/8/file.txt", makeRemoveStat(false)],
      ["/proc/self/fd/8/nested", nestedStat],
    ]);
    const directories = new Map<string, string[]>([
      ["/proc/self/fd/8", ["file.txt", "nested"]],
      ["/proc/self/fd/9", []],
    ]);
    const { env, calls } = createRemoveEnv({
      lstat: async (target) => {
        const stat = lstats.get(target);
        if (!stat) throw new Error("unexpected lstat " + target);
        return stat;
      },
      open: async (target) => {
        if (target === "/proc/self/fd/7/dir") {
          return {
            fd: 8,
            stat: async () => topStat,
            close: async () => {
              closed += 1;
            },
          };
        }
        if (target === "/proc/self/fd/8/nested") {
          return {
            fd: 9,
            stat: async () => nestedStat,
            close: async () => {
              closed += 1;
            },
          };
        }
        throw new Error("unexpected open " + target);
      },
      readdir: async (target) => {
        const entries = directories.get(target);
        if (!entries) throw new Error("unexpected readdir " + target);
        return entries;
      },
    });

    await expect(remove(env, "dir")).resolves.toBeUndefined();
    expect(calls.unlink).toEqual(["/proc/self/fd/8/file.txt"]);
    expect(calls.rmdir).toEqual(["/proc/self/fd/8/nested", "/proc/self/fd/7/dir"]);
    expect(closed).toBe(2);
    expect(calls.open.map((entry) => entry.path)).toEqual(["/proc/self/fd/7/dir", "/proc/self/fd/8/nested"]);
  });

  it("打开后目录身份/类型/符号链接变化时拒绝并关闭句柄", async () => {
    const topStat = makeRemoveStat(true, false, 1, 20);
    const opened = makeRemoveStat(true, false, 1, 20);
    const cases: Array<{ opened: RemoveStat; third: RemoveStat }> = [
      { opened: makeRemoveStat(true, true, 1, 20), third: topStat },
      { opened: makeRemoveStat(false, false, 1, 20), third: topStat },
      { opened: makeRemoveStat(true, false, 1, 99), third: topStat },
      { opened, third: makeRemoveStat(true, true, 1, 20) },
      { opened, third: makeRemoveStat(false, false, 1, 20) },
      { opened, third: makeRemoveStat(true, false, 2, 20) },
    ];
    for (const testCase of cases) {
      let closed = 0;
      let lstatCalls = 0;
      const { env } = createRemoveEnv({
        lstat: async () => {
          lstatCalls += 1;
          return lstatCalls === 1 ? topStat : testCase.third;
        },
        open: async () => ({
          fd: 8,
          stat: async () => testCase.opened,
          close: async () => {
            closed += 1;
          },
        }),
        readdir: async () => [],
      });
      await expect(remove(env, "dir")).rejects.toThrow("directory changed while it was being opened");
      expect(closed).toBe(1);
    }
  });

  it("rmdir 遇到 ENOTEMPTY/EBUSY 时按 100ms 递增重试并最终成功", async () => {
    let attempts = 0;
    const { env, calls } = createRemoveEnv({
      lstat: async () => makeRemoveStat(true),
      open: async () => ({ fd: 8, stat: async () => makeRemoveStat(true), close: async () => undefined }),
      readdir: async () => [],
      rmdir: async () => {
        attempts += 1;
        if (attempts <= 2) {
          throw Object.assign(new Error("busy"), { code: attempts === 1 ? "ENOTEMPTY" : "EBUSY" });
        }
      },
    });
    await expect(remove(env, "dir")).resolves.toBeUndefined();
    expect(calls.rmdir).toHaveLength(3);
    expect(calls.sleep).toEqual([100, 200]);
  });

  it("连续 9 次 EBUSY 后抛出，非重试错误直接抛出", async () => {
    const exhausted = createRemoveEnv({
      lstat: async () => makeRemoveStat(true),
      open: async () => ({ fd: 8, stat: async () => makeRemoveStat(true), close: async () => undefined }),
      readdir: async () => [],
      rmdir: async () => {
        throw Object.assign(new Error("busy"), { code: "EBUSY" });
      },
    });
    await expect(remove(exhausted.env, "dir")).rejects.toMatchObject({ code: "EBUSY" });
    expect(exhausted.calls.rmdir).toHaveLength(9);
    expect(exhausted.calls.sleep).toEqual([100, 200, 300, 400, 500, 600, 700, 800]);

    const denied = createRemoveEnv({
      lstat: async () => makeRemoveStat(true),
      open: async () => ({ fd: 8, stat: async () => makeRemoveStat(true), close: async () => undefined }),
      readdir: async () => [],
      rmdir: async () => {
        throw Object.assign(new Error("denied"), { code: "EPERM" });
      },
    });
    await expect(remove(denied.env, "dir")).rejects.toMatchObject({ code: "EPERM" });
    expect(denied.calls.rmdir).toHaveLength(1);
    expect(denied.calls.sleep).toEqual([]);
  });

  it("rmdir 抛出空值时不重试并原样抛出", async () => {
    const { env, calls } = createRemoveEnv({
      lstat: async () => makeRemoveStat(true),
      open: async () => ({ fd: 8, stat: async () => makeRemoveStat(true), close: async () => undefined }),
      readdir: async () => [],
      rmdir: async () => {
        throw null;
      },
    });
    await expect(remove(env, "dir")).rejects.toBeNull();
    expect(calls.rmdir).toHaveLength(1);
    expect(calls.sleep).toEqual([]);
  });

  it("环境缺少 sleep 时回退到共享 sleep", async () => {
    vi.useFakeTimers();
    try {
      let attempts = 0;
      const { env } = createRemoveEnv({
        lstat: async () => makeRemoveStat(true),
        open: async () => ({ fd: 8, stat: async () => makeRemoveStat(true), close: async () => undefined }),
        readdir: async () => [],
        rmdir: async () => {
          attempts += 1;
          if (attempts === 1) throw Object.assign(new Error("busy"), { code: "ENOTEMPTY" });
        },
      });
      (env as unknown as { sleep?: RemoveEnv["sleep"] | undefined }).sleep = undefined;
      const pending = remove(env, "dir");
      await vi.advanceTimersByTimeAsync(100);
      await expect(pending).resolves.toBeUndefined();
      expect(attempts).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

/* -------------------------------------------------------------------------- *
 * files/manager/file-archive-ops
 * -------------------------------------------------------------------------- */

interface ArchiveLstat {
  isSymbolicLink(): boolean;
  isDirectory(): boolean;
  size: number;
}
interface ArchiveOperations {
  zipFileCheck(targetPath: string): void;
  unzip(value: string, target: string, code?: string): Promise<unknown>;
  zip(value: string, items: string[], code?: string): Promise<unknown>;
}
interface FileArchiveOpsModule {
  FileArchiveOps: new (ctx: FileArchiveOpsContext) => ArchiveOperations;
}
interface ArchiveCallState {
  toAbsolute: string[];
  assertSafeTree: string[];
  check: string[];
  checkPath: string[];
  forbidden: string[];
  translate: Array<{ key: string; options: Record<string, unknown> | undefined }>;
  compress: Array<{
    filePath: string;
    items: string[];
    code: string;
    options: { allowDirectories: boolean; trustedOwner: unknown };
  }>;
  decompress: Array<{ filePath: string; dest: string; options: unknown; owner: unknown }>;
}
interface ArchiveState {
  maxZipFileSize: number;
  fileCode: string | undefined;
  check: boolean;
  checkPath: boolean;
  trustedOwner: unknown;
  existingPaths: Set<string>;
  fileSizes: Map<string, number>;
  readdirs: Map<string, string[] | Error>;
  lstats: Map<string, ArchiveLstat | Error>;
  forbidden: (target: string) => boolean;
  absolute: Map<string, string>;
  decompressResult: unknown;
  compressResult: unknown;
  decompressError: unknown;
  compressError: unknown;
  calls: ArchiveCallState;
}

function makeArchiveLstat(directory: boolean, size = 0, symlink = false): ArchiveLstat {
  return { isDirectory: () => directory, isSymbolicLink: () => symlink, size };
}

const archiveOpsModule = api<FileArchiveOpsModule>("files/manager/file-archive-ops");

function createArchiveOps(initial: Partial<ArchiveState> = {}): {
  state: ArchiveState;
  ops: ArchiveOperations;
} {
  const calls: ArchiveCallState = {
    toAbsolute: [],
    assertSafeTree: [],
    check: [],
    checkPath: [],
    forbidden: [],
    translate: [],
    compress: [],
    decompress: [],
  };
  const state: ArchiveState = {
    maxZipFileSize: 1,
    fileCode: undefined,
    check: true,
    checkPath: true,
    trustedOwner: { owner: "trusted" },
    existingPaths: new Set(),
    fileSizes: new Map(),
    readdirs: new Map(),
    lstats: new Map(),
    forbidden: () => false,
    absolute: new Map(),
    decompressResult: "decompressed",
    compressResult: "compressed",
    decompressError: undefined,
    compressError: undefined,
    calls,
    ...initial,
  };
  const ctx: FileArchiveOpsContext = {
    fs: {
      existsSync: (target) => state.existingPaths.has(target),
      statSync: (target) => ({ size: state.fileSizes.get(target) ?? 0 }),
      readdirSync: (target) => {
        const entries = state.readdirs.get(target);
        if (entries instanceof Error) throw entries;
        return entries ?? [];
      },
      lstatSync: (target) => {
        const stat = state.lstats.get(target);
        if (stat instanceof Error) throw stat;
        return stat ?? makeArchiveLstat(false);
      },
    },
    path: {
      join: (...parts) => nodePath.join(...parts),
      basename: (target) => nodePath.basename(target),
    },
    archive: {
      decompress: async (filePath, dest, options, owner) => {
        calls.decompress.push({ filePath, dest, options, owner });
        if (state.decompressError) throw state.decompressError;
        return state.decompressResult;
      },
      compress: async (filePath, items, code, options) => {
        calls.compress.push({ filePath, items, code, options });
        if (state.compressError) throw state.compressError;
        return state.compressResult;
      },
    },
    getMaxZipFileSize: () => state.maxZipFileSize,
    translate: (key, options) => {
      calls.translate.push({ key, options });
      return key + (options ? ":" + JSON.stringify(options) : "");
    },
    check: (value) => {
      calls.check.push(value);
      return state.check;
    },
    checkPath: (value) => {
      calls.checkPath.push(value);
      return state.checkPath;
    },
    toAbsolutePath: (value) => {
      calls.toAbsolute.push(value);
      return state.absolute.get(value) ?? "/abs/" + value;
    },
    assertSafeTree: (targetPath) => {
      calls.assertSafeTree.push(targetPath);
    },
    isAbsolutePathForbidden: (value) => {
      calls.forbidden.push(value);
      return state.forbidden(value);
    },
    getFileCode: () => state.fileCode,
    getTrustedOwner: () => state.trustedOwner,
  };
  return { state, ops: new archiveOpsModule.FileArchiveOps(ctx) };
}

describe("覆盖率补充：files/manager/file-archive-ops", () => {
  const illegal = "TXT_CODE_system_file.illegalAccess";

  it("zipFileCheck 在超过上限时抛错，等于上限时放行", () => {
    const { state, ops } = createArchiveOps({ maxZipFileSize: 1 });
    state.fileSizes.set("/exact.zip", 1073741824);
    state.fileSizes.set("/big.zip", 1073741825);
    expect(() => ops.zipFileCheck("/exact.zip")).not.toThrow();
    expect(() => ops.zipFileCheck("/big.zip")).toThrow('TXT_CODE_system_file.unzipLimit:{"max":1}');

    state.maxZipFileSize = 0;
    state.fileSizes.set("/empty.zip", 0);
    state.fileSizes.set("/one.zip", 1);
    expect(() => ops.zipFileCheck("/empty.zip")).not.toThrow();
    expect(() => ops.zipFileCheck("/one.zip")).toThrow('TXT_CODE_system_file.unzipLimit:{"max":0}');
  });

  it("unzip 校验路径与大小、按 code/fileCode/utf-8 选择编码", async () => {
    const denied = createArchiveOps({ check: false });
    await expect(denied.ops.unzip("a.zip", "dest")).rejects.toThrow(illegal);
    expect(denied.state.calls.checkPath).toEqual([]);
    expect(denied.state.calls.toAbsolute).toEqual([]);

    const badTarget = createArchiveOps({ checkPath: false });
    await expect(badTarget.ops.unzip("a.zip", "dest")).rejects.toThrow(illegal);
    expect(badTarget.state.calls.toAbsolute).toEqual([]);

    const defaultValue = createArchiveOps();
    await expect(defaultValue.ops.unzip("a.zip", "dest")).resolves.toBe("decompressed");
    expect(defaultValue.state.calls.decompress).toEqual([
      { filePath: "/abs/a.zip", dest: "/abs/dest", options: "utf-8", owner: { owner: "trusted" } },
    ]);
    expect(defaultValue.state.calls.assertSafeTree).toEqual(["/abs/a.zip"]);

    const explicitCode = createArchiveOps({ fileCode: "latin" });
    explicitCode.state.existingPaths.add("/abs/dest");
    await expect(explicitCode.ops.unzip("a.zip", "dest", "gbk")).resolves.toBe("decompressed");
    expect(explicitCode.state.calls.decompress[0]?.options).toBe("gbk");
    expect(explicitCode.state.calls.assertSafeTree).toEqual(["/abs/a.zip", "/abs/dest"]);

    const fileCode = createArchiveOps({ fileCode: "cp936" });
    await expect(fileCode.ops.unzip("a.zip", "dest")).resolves.toBe("decompressed");
    expect(fileCode.state.calls.decompress[0]?.options).toBe("cp936");
  });

  it("unzip 源文件过大或解压失败时抛出原错误", async () => {
    const tooBig = createArchiveOps({ maxZipFileSize: 0 });
    tooBig.state.fileSizes.set("/abs/a.zip", 1);
    await expect(tooBig.ops.unzip("a.zip", "dest")).rejects.toThrow('TXT_CODE_system_file.unzipLimit:{"max":0}');
    expect(tooBig.state.calls.decompress).toEqual([]);

    const failure = new Error("decompress failed");
    const broken = createArchiveOps({ decompressError: failure });
    await expect(broken.ops.unzip("a.zip", "dest")).rejects.toBe(failure);
  });

  it("zip 校验路径、条目与总量，并按编码调用压缩器", async () => {
    const denied = createArchiveOps({ checkPath: false });
    await expect(denied.ops.zip("out.zip", [])).rejects.toThrow(illegal);

    const itemDenied = createArchiveOps({ check: false });
    await expect(itemDenied.ops.zip("out.zip", ["a.txt"])).rejects.toThrow(illegal);
    expect(itemDenied.state.calls.assertSafeTree).toEqual([]);

    const forbidden = createArchiveOps({
      forbidden: (target) => target.endsWith("/secret.txt"),
    });
    await expect(forbidden.ops.zip("out.zip", ["secret.txt"])).rejects.toThrow('文件 "secret.txt" 被禁止压缩');
    expect(forbidden.state.calls.compress).toEqual([]);

    for (const [code, fileCode, expected] of [
      ["zip-code", "latin", "zip-code"],
      [undefined, "latin", "latin"],
      [undefined, undefined, "utf-8"],
    ] as const) {
      const { state, ops } = createArchiveOps({ fileCode });
      state.lstats.set("/abs/a.txt", makeArchiveLstat(false, 3));
      await expect(ops.zip("out.zip", ["a.txt"], code)).resolves.toBe("compressed");
      expect(state.calls.compress).toEqual([
        {
          filePath: "/abs/out.zip",
          items: ["/abs/a.txt"],
          code: expected,
          options: { allowDirectories: true, trustedOwner: { owner: "trusted" } },
        },
      ]);
    }

    const existingTarget = createArchiveOps();
    existingTarget.state.existingPaths.add("/abs/out.zip");
    existingTarget.state.lstats.set("/abs/a.txt", makeArchiveLstat(false, 3));
    await expect(existingTarget.ops.zip("out.zip", ["a.txt"])).resolves.toBe("compressed");
    expect(existingTarget.state.calls.assertSafeTree).toEqual(["/abs/out.zip", "/abs/a.txt"]);
  });

  it("zip 目录遍历成功，嵌套目录中的文件计入压缩项", async () => {
    const { state, ops } = createArchiveOps();
    state.lstats.set("/abs/dir", makeArchiveLstat(true, 1));
    state.lstats.set("/abs/dir/a.txt", makeArchiveLstat(false, 2));
    state.lstats.set("/abs/dir/sub", makeArchiveLstat(true, 4));
    state.lstats.set("/abs/dir/sub/b.txt", makeArchiveLstat(false, 8));
    state.readdirs.set("/abs/dir", ["a.txt", "sub"]);
    state.readdirs.set("/abs/dir/sub", ["b.txt"]);
    await expect(ops.zip("out.zip", ["dir"])).resolves.toBe("compressed");
    expect(state.calls.compress[0]?.items).toEqual(["/abs/dir"]);
    expect(state.calls.forbidden).toEqual(["/abs/dir", "/abs/dir/a.txt", "/abs/dir/sub", "/abs/dir/sub/b.txt"]);
  });

  it("zip 目录含符号链接/禁止文件/读取失败/子目录违规时拒绝", async () => {
    const cases: Array<{
      name: string;
      setup: (state: ArchiveState) => void;
      message: string;
    }> = [
      {
        name: "symbolic link",
        setup: (state) => {
          state.lstats.set("/abs/dir", makeArchiveLstat(true));
          state.lstats.set("/abs/dir/link", makeArchiveLstat(false, 0, true));
          state.readdirs.set("/abs/dir", ["link"]);
        },
        message: '目录 "dir" 包含被禁止压缩的文件',
      },
      {
        name: "forbidden child",
        setup: (state) => {
          state.lstats.set("/abs/dir", makeArchiveLstat(true));
          state.lstats.set("/abs/dir/secret", makeArchiveLstat(false, 1));
          state.readdirs.set("/abs/dir", ["secret"]);
          state.forbidden = (target) => target === "/abs/dir/secret";
        },
        message: '目录 "dir" 包含被禁止压缩的文件',
      },
      {
        name: "nested forbidden",
        setup: (state) => {
          state.lstats.set("/abs/dir", makeArchiveLstat(true));
          state.lstats.set("/abs/dir/sub", makeArchiveLstat(true));
          state.lstats.set("/abs/dir/sub/link", makeArchiveLstat(false, 0, true));
          state.readdirs.set("/abs/dir", ["sub"]);
          state.readdirs.set("/abs/dir/sub", ["link"]);
        },
        message: '目录 "dir" 包含被禁止压缩的文件',
      },
      {
        name: "readdir failure",
        setup: (state) => {
          state.lstats.set("/abs/dir", makeArchiveLstat(true));
          state.readdirs.set("/abs/dir", new Error("readdir"));
        },
        message: '目录 "dir" 包含被禁止压缩的文件',
      },
      {
        name: "lstat failure",
        setup: (state) => {
          state.lstats.set("/abs/dir", makeArchiveLstat(true));
          state.lstats.set("/abs/dir/broken", new Error("lstat"));
          state.readdirs.set("/abs/dir", ["broken"]);
        },
        message: '目录 "dir" 包含被禁止压缩的文件',
      },
    ];
    for (const testCase of cases) {
      const { state, ops } = createArchiveOps();
      testCase.setup(state);
      await expect(ops.zip("out.zip", ["dir"])).rejects.toThrow(testCase.message);
      expect(state.calls.compress, testCase.name).toEqual([]);
    }
  });

  it("zip 忽略读取 size 失败，但总量超限与压缩器错误会抛出", async () => {
    const { state, ops } = createArchiveOps();
    const weird: ArchiveLstat = {
      isDirectory: () => false,
      isSymbolicLink: () => false,
      get size(): number {
        throw new Error("no size");
      },
    };
    state.lstats.set("/abs/weird", weird);
    await expect(ops.zip("out.zip", ["weird"])).resolves.toBe("compressed");
    expect(state.calls.compress[0]?.items).toEqual(["/abs/weird"]);

    const overLimit = createArchiveOps({ maxZipFileSize: 0 });
    overLimit.state.lstats.set("/abs/a.txt", makeArchiveLstat(false, 1));
    await expect(overLimit.ops.zip("out.zip", ["a.txt"])).rejects.toThrow('TXT_CODE_system_file.unzipLimit:{"max":0}');
    expect(overLimit.state.calls.compress).toEqual([]);

    const failure = new Error("compress failed");
    const broken = createArchiveOps({ compressError: failure });
    broken.state.lstats.set("/abs/a.txt", makeArchiveLstat(false, 1));
    await expect(broken.ops.zip("out.zip", ["a.txt"])).rejects.toBe(failure);
  });
});

/* -------------------------------------------------------------------------- *
 * files/manager/file-path-guard
 * -------------------------------------------------------------------------- */

interface PathGuardContext {
  topPath: string;
  cwd: string;
  illegalAccess(): never;
  isRootTopRath(): boolean;
  relationEscapesRoot(relativePath: string): boolean;
  pathContainsSymbolicLink(filePath: string): boolean;
}
interface PathGuardModule {
  safeRealPath(ctx: PathGuardContext, filePath: string): string;
  isDangerousRealPath(prefixes: string[], value: string): boolean;
  isPathInsideTopPath(ctx: PathGuardContext, prefixes: string[], filePath: string): boolean;
  toAbsolutePath(ctx: PathGuardContext, prefixes: string[], filePath?: string): string;
}

interface FsExtraRealPath {
  (target: string): string;
  native?: ((target: string) => string) | undefined;
}
interface FsExtraLike {
  realpathSync: FsExtraRealPath;
}

function makePathGuardContext(overrides: Partial<PathGuardContext> = {}): PathGuardContext {
  return {
    topPath: "/",
    cwd: "/",
    illegalAccess: () => {
      throw new Error("illegal access");
    },
    isRootTopRath: () => false,
    relationEscapesRoot: (relativePath) => relativePath === ".." || relativePath.startsWith("../"),
    pathContainsSymbolicLink: () => false,
    ...overrides,
  };
}

describe("覆盖率补充：files/manager/file-path-guard", () => {
  const mod = api<PathGuardModule>("files/manager/file-path-guard");
  const fsExtra = requireCjs("fs-extra") as FsExtraLike;
  const originalNative = fsExtra.realpathSync.native;
  let root: string;
  let realRoot: string;
  let base: string;
  let outside: string;

  beforeEach(() => {
    base = fs.mkdtempSync(nodePath.join(os.tmpdir(), "c2-path-guard-"));
    root = nodePath.join(base, "top");
    outside = nodePath.join(base, "outside");
    fs.mkdirSync(root);
    fs.mkdirSync(outside);
    realRoot = fs.realpathSync(root);
  });

  afterEach(() => {
    fsExtra.realpathSync.native = originalNative;
    fs.rmSync(base, { recursive: true, force: true });
  });

  it("safeRealPath 解析已存在/缺失/父级为文件以及 realpath 非原生回退", () => {
    const file = nodePath.join(root, "a.txt");
    fs.writeFileSync(file, "x");
    const ctx = makePathGuardContext();
    expect(mod.safeRealPath(ctx, file)).toBe(nodePath.join(realRoot, "a.txt"));
    expect(mod.safeRealPath(ctx, nodePath.join(root, "missing", "deep"))).toBe(
      nodePath.join(realRoot, "missing", "deep")
    );
    expect(mod.safeRealPath(ctx, nodePath.join(file, "child"))).toBe(nodePath.join(realRoot, "a.txt", "child"));

    fsExtra.realpathSync.native = undefined;
    expect(mod.safeRealPath(ctx, file)).toBe(nodePath.join(realRoot, "a.txt"));
  });

  it("safeRealPath 遇到非 ENOENT/ENOTDIR 错误时调用 illegalAccess", () => {
    const failing: PathGuardContext = makePathGuardContext({
      illegalAccess: () => {
        throw new Error("blocked realpath");
      },
    });
    fsExtra.realpathSync.native = () => {
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    };
    expect(() => mod.safeRealPath(failing, nodePath.join(root, "x"))).toThrow("blocked realpath");
  });

  it("isDangerousRealPath 匹配前缀与反斜杠变体", () => {
    expect(mod.isDangerousRealPath(["/etc"], "/etc")).toBe(true);
    expect(mod.isDangerousRealPath(["/etc"], "/etc/passwd")).toBe(true);
    expect(mod.isDangerousRealPath(["/etc"], "/etcetera/passwd")).toBe(false);
    expect(mod.isDangerousRealPath(["C:/Windows"], "C:\\Windows\\System32")).toBe(true);
    expect(mod.isDangerousRealPath([], "/etc/passwd")).toBe(false);
  });

  it("isPathInsideTopPath 覆盖相对路径逃逸、符号链接、危险前缀与根路径", () => {
    const file = nodePath.join(root, "a.txt");
    fs.writeFileSync(file, "x");
    const inside = makePathGuardContext({ topPath: root });
    expect(mod.isPathInsideTopPath(inside, [], root)).toBe(true);
    expect(mod.isPathInsideTopPath(inside, [], file)).toBe(true);
    expect(mod.isPathInsideTopPath(inside, [], nodePath.join(root, "..", "outside"))).toBe(false);
    expect(mod.isPathInsideTopPath(inside, [], file)).toBe(true);
    expect(
      mod.isPathInsideTopPath(makePathGuardContext({ topPath: root, pathContainsSymbolicLink: () => true }), [], file)
    ).toBe(false);
    expect(
      mod.isPathInsideTopPath(inside, [nodePath.join(realRoot, "blocked")], nodePath.join(root, "blocked", "x"))
    ).toBe(false);

    const skipRoot: PathGuardContext = makePathGuardContext({
      topPath: root,
      isRootTopRath: () => true,
    });
    expect(mod.isPathInsideTopPath(skipRoot, [], file)).toBe(true);

    const rootTop: PathGuardContext = makePathGuardContext({
      topPath: "/",
      isRootTopRath: () => true,
    });
    expect(mod.isPathInsideTopPath(rootTop, [], "/")).toBe(true);
    const backslashTop: PathGuardContext = makePathGuardContext({
      topPath: "\\",
      isRootTopRath: () => true,
    });
    expect(mod.isPathInsideTopPath(backslashTop, [], "/")).toBe(true);
  });

  it("isPathInsideTopPath 在真实符号链接解析后落在根外时返回 false", () => {
    const link = nodePath.join(root, "link");
    fs.symlinkSync(outside, link, "dir");
    const outsideFile = nodePath.join(outside, "secret.txt");
    fs.writeFileSync(outsideFile, "secret");
    const ctx = makePathGuardContext({ topPath: root });
    expect(mod.isPathInsideTopPath(ctx, [], nodePath.join(link, "secret.txt"))).toBe(false);
  });

  it("toAbsolutePath 处理默认路径、绝对路径在/不在根内与非 Windows 逃逸", () => {
    fs.mkdirSync(nodePath.join(root, "sub"));
    const ctx = makePathGuardContext({ topPath: root, cwd: "sub" });
    expect(mod.toAbsolutePath(ctx, [])).toBe(nodePath.join(realRoot, "sub"));
    expect(mod.toAbsolutePath(ctx, [], nodePath.join(root, "sub"))).toBe(nodePath.join(realRoot, "sub"));
    expect(mod.toAbsolutePath(ctx, [], "/etc/passwd")).toBe(
      nodePath.normalize(nodePath.join(root, "sub", "/etc/passwd"))
    );
    expect(() => mod.toAbsolutePath(makePathGuardContext({ topPath: root, cwd: "" }), [], "..")).toThrow(
      "illegal access"
    );
  });

  it("toAbsolutePath 在 win32 下按 cwd/绝对盘符/回退拼接", () => {
    const osCjs = requireCjs("os") as { platform: () => string };
    const originalPlatform = osCjs.platform;
    osCjs.platform = () => "win32";
    try {
      const rootCtx: PathGuardContext = makePathGuardContext({
        topPath: "/",
        cwd: "C:\\root\\cwd",
        isRootTopRath: () => true,
      });
      expect(mod.toAbsolutePath(rootCtx, [], "sub")).toBe(nodePath.normalize(nodePath.join("C:\\root\\cwd", "sub")));

      const absoluteFileCtx: PathGuardContext = makePathGuardContext({
        topPath: "/",
        cwd: "/posix/cwd",
        isRootTopRath: () => true,
      });
      expect(mod.toAbsolutePath(absoluteFileCtx, [], "D:/data/file.txt")).toBe(nodePath.normalize("D:/data/file.txt"));

      expect(mod.toAbsolutePath(absoluteFileCtx, [], "sub")).toBe(
        nodePath.normalize(nodePath.join("/", "/posix/cwd", "sub"))
      );
    } finally {
      osCjs.platform = originalPlatform;
    }
  });
});

/* -------------------------------------------------------------------------- *
 * instances/query/minecraft-legacy-ping
 * -------------------------------------------------------------------------- */

class FakePingSocket extends EventEmitter {
  writes: Buffer[] = [];
  ended = false;
  removedListeners = false;
  write(data: Buffer): boolean {
    this.writes.push(Buffer.from(data));
    return true;
  }
  end(): void {
    this.ended = true;
  }
  override removeAllListeners(event?: string | symbol): this {
    this.removedListeners = true;
    return super.removeAllListeners(event);
  }
}

interface PingStatus {
  online: boolean;
  host: string;
  port: number;
  version: string;
  motd: string;
  current_players: number | string;
  max_players: number | string;
  latency: number;
}
interface LegacyPingInstance {
  client: FakePingSocket | null;
  status: PingStatus;
  createOfflineStatus(): PingStatus;
  connectSocket(callback: () => void): FakePingSocket;
  sendLegacyListPing(): void;
  parseLegacyListPing(payload: Buffer): PingStatus;
  getStatus(): Promise<PingStatus>;
  destroy(): void;
  asyncStatus(): Promise<PingStatus>;
}
interface LegacyPingModule {
  default: new (port: number, host: string) => LegacyPingInstance;
}

class PingNetState {
  options: unknown;
  callback: (() => void) | undefined;
  socket = new FakePingSocket();
}

describe("覆盖率补充：instances/query/minecraft-legacy-ping", () => {
  const mod = api<LegacyPingModule>("instances/query/minecraft-legacy-ping");
  const netCjs = requireCjs("net") as { connect: unknown };
  let originalConnect: unknown;
  let netState: PingNetState;

  beforeEach(() => {
    originalConnect = netCjs.connect;
    netState = new PingNetState();
    netCjs.connect = (options: unknown, callback?: () => void): FakePingSocket => {
      netState.options = options;
      netState.callback = callback;
      return netState.socket;
    };
  });

  afterEach(() => {
    netCjs.connect = originalConnect;
  });

  it("connectSocket 传入 host/port/timeout 并转发回调", () => {
    const status = new mod.default(25565, "mc.example");
    const calls: number[] = [];
    const socket = status.connectSocket(() => calls.push(1));
    expect(socket).toBe(netState.socket);
    expect(netState.options).toEqual({ host: "mc.example", port: 25565, timeout: 15000 });
    netState.callback?.();
    expect(calls).toEqual([1]);
  });

  it("getStatus 收到数据后解析并结束 socket", async () => {
    const status = new mod.default(25565, "mc.example");
    const pending = status.getStatus();
    netState.callback?.();
    expect(netState.socket.writes).toHaveLength(1);
    expect(netState.socket.writes[0]?.equals(Buffer.from([254, 1]))).toBe(true);
    const payload = Buffer.from(["x", "y", "v1", "motd", "5", "20"].join("\u0000\u0000"));
    netState.socket.emit("data", payload);
    const result = await pending;
    expect(result).toMatchObject({
      online: true,
      host: "mc.example",
      port: 25565,
      version: "v1",
      motd: "motd",
      current_players: "5",
      max_players: "20",
    });
    expect(result.latency).toBeGreaterThanOrEqual(0);
    expect(netState.socket.ended).toBe(true);
    expect(netState.socket.removedListeners).toBe(true);
  });

  it("getStatus 在 end 时返回离线状态，在 error 时拒绝", async () => {
    const endStatus = new mod.default(25565, "mc.example");
    const endPending = endStatus.getStatus();
    netState.socket.emit("end");
    await expect(endPending).resolves.toEqual({
      online: false,
      host: "mc.example",
      port: 25565,
      version: "",
      motd: "",
      current_players: 0,
      max_players: 0,
      latency: 0,
    });
    expect(netState.socket.removedListeners).toBe(true);

    netState.socket = new FakePingSocket();
    const errorStatus = new mod.default(25565, "mc.example");
    const errorPending = errorStatus.getStatus();
    const failure = new Error("connection refused");
    netState.socket.emit("error", failure);
    await expect(errorPending).rejects.toBe(failure);
    expect(netState.socket.removedListeners).toBe(true);
  });

  it("asyncStatus 复用 getStatus 流程", async () => {
    const status = new mod.default(25565, "mc.example");
    const pending = status.asyncStatus();
    netState.socket.emit("data", Buffer.from(["x", "y", "v2", "world", "1", "2"].join("\u0000\u0000")));
    await expect(pending).resolves.toMatchObject({ online: true, version: "v2", motd: "world" });
  });

  it("parseLegacyListPing 缺省字段与内嵌 NUL 清洗", () => {
    const status = new mod.default(25565, "mc.example");
    expect(status.parseLegacyListPing(Buffer.from(""))).toEqual({
      online: true,
      host: "mc.example",
      port: 25565,
      version: "",
      motd: "",
      current_players: "",
      max_players: "",
      latency: 0,
    });
    const cleaned = status.parseLegacyListPing(
      Buffer.from(["x", "y", "v\u0000", "m\u0000", "p\u0000", "q\u0000"].join("\u0000\u0000"))
    );
    expect(cleaned).toMatchObject({ version: "v", motd: "m", current_players: "p", max_players: "q" });
  });

  it("sendLegacyListPing 与 destroy 在无 client 时安全", () => {
    const status = new mod.default(25565, "mc.example");
    expect(status.createOfflineStatus().online).toBe(false);
    expect(() => status.sendLegacyListPing()).not.toThrow();
    expect(() => status.destroy()).not.toThrow();
    status.client = netState.socket;
    status.sendLegacyListPing();
    expect(netState.socket.writes).toEqual([Buffer.from([254, 1])]);
    status.destroy();
    expect(netState.socket.removedListeners).toBe(true);
  });
});
