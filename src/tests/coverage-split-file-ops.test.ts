/**
 * 覆盖率补充测试：files/manager 三个拆分模块。
 *
 * file-forbidden-ops：禁止规则/可编辑与可传输校验；
 * file-delete-ops：稳定句柄删除/平台兼容删除/策略入口；
 * file-handle-ops：安全句柄打开、目录句柄与 chmod。
 * 全部使用可控上下文替身，不触碰真实业务目录。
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

/* ------------------------------ file-forbidden-ops ------------------------------ */

interface ForbiddenStat {
  isDirectory(): boolean;
}
interface ForbiddenFs {
  lstatSync(target: string): ForbiddenStat;
  readdirSync(target: string): string[];
}
interface ForbiddenPath {
  basename(target: string): string;
  join(...parts: string[]): string;
}
interface ForbiddenContext {
  fs: ForbiddenFs;
  path: ForbiddenPath;
  getForbiddenFiles(): string[];
}
interface ForbiddenOpsLike {
  isAbsolutePathForbidden(value: string): boolean;
  assertEditablePath(value: string): void;
  assertTransferablePath(value: string): void;
  assertTransferableTree(targetPath: string): void;
}
interface ForbiddenModule {
  FileForbiddenOps: {
    new (ctx: ForbiddenContext): ForbiddenOpsLike;
    isFileForbidden(pattern: string, value: string, items: string[]): boolean;
  };
}

interface TreeFixture {
  dirs: Record<string, string[]>;
  files: string[];
  rules: string[];
}

function forbiddenOps(fixture: TreeFixture): ForbiddenOpsLike {
  const nodeStat = (target: string): ForbiddenStat => ({
    isDirectory: () => Object.prototype.hasOwnProperty.call(fixture.dirs, target),
  });
  const ctx: ForbiddenContext = {
    fs: {
      lstatSync: (target) => nodeStat(target),
      readdirSync: (target) => fixture.dirs[target] ?? [],
    },
    path: { basename: (target) => path.basename(target), join: (...parts) => path.join(...parts) },
    getForbiddenFiles: () => fixture.rules,
  };
  return new (api<ForbiddenModule>("files/manager/file-forbidden-ops").FileForbiddenOps)(ctx);
}

describe("file-forbidden-ops", () => {
  it("isFileForbidden 覆盖空规则、精确匹配、通配符、目录前缀与尾斜杠规则", () => {
    const FileForbiddenOps = api<ForbiddenModule>("files/manager/file-forbidden-ops").FileForbiddenOps;
    const cases: Array<{ pattern: string; value: string; items: string[]; expected: boolean; label: string }> = [
      { pattern: "x", value: "/dir/x", items: [], expected: false, label: "no rules" },
      { pattern: "x.txt", value: "/dir/x.txt", items: ["x.txt"], expected: true, label: "matches basename" },
      {
        pattern: "a",
        value: "C:\\dir\\x.txt",
        items: ["C:/dir/x.txt"],
        expected: true,
        label: "normalizes backslashes",
      },
      { pattern: "a.log", value: "/dir/a.log", items: ["*.log"], expected: true, label: "wildcard matches pattern" },
      { pattern: "a.txt", value: "/dir/b.log", items: ["*.log"], expected: true, label: "wildcard matches value" },
      { pattern: "a.txt", value: "/dir/b.txt", items: ["*.log"], expected: false, label: "wildcard misses both" },
      { pattern: "x", value: "/dir/secret", items: ["/secret"], expected: true, label: "absolute rule suffix" },
      { pattern: "x", value: "/dir/secretx", items: ["/secret"], expected: false, label: "absolute rule suffix miss" },
      { pattern: "x", value: "abc", items: ["/*"], expected: false, label: "absolute wildcard skips suffix" },
      { pattern: "x", value: "/dir/abc", items: ["abc"], expected: false, label: "relative rule no slash" },
      { pattern: "x", value: "dir/file", items: ["dir/"], expected: true, label: "directory prefix match" },
      { pattern: "x", value: "other/file", items: ["dir/"], expected: false, label: "directory prefix miss" },
      { pattern: "x", value: "/prefix/a", items: ["/prefix"], expected: true, label: "absolute directory prefix" },
      { pattern: "x", value: "/prefixx", items: ["/prefix"], expected: false, label: "absolute directory prefix miss" },
    ];
    for (const item of cases) {
      expect(FileForbiddenOps.isFileForbidden(item.pattern, item.value, item.items), item.label).toBe(item.expected);
    }
  });

  it("可编辑/可传输校验对禁止规则抛出对应错误", () => {
    const ops = forbiddenOps({ dirs: {}, files: [], rules: ["secret.txt", "secret-dir/"] });
    expect(ops.isAbsolutePathForbidden("/root/secret.txt")).toBe(true);
    expect(ops.isAbsolutePathForbidden("/root/public.txt")).toBe(false);
    expect(() => ops.assertEditablePath("/root/secret.txt")).toThrow("Access denied: File is forbidden to edit");
    expect(() => ops.assertEditablePath("/root/public.txt")).not.toThrow();
    expect(() => ops.assertTransferablePath("/root/secret.txt")).toThrow(
      "Access denied: File is forbidden to copy or move"
    );
    expect(() => ops.assertTransferablePath("/root/public.txt")).not.toThrow();
  });

  it("assertTransferableTree 递归检查目录内容与禁止文件", () => {
    const tree: TreeFixture = {
      dirs: {
        "/root": ["a.txt", "blocked.txt", "sub"],
        "/root/sub": ["b.txt"],
      },
      files: ["/root/a.txt", "/root/blocked.txt", "/root/sub/b.txt"],
      rules: [],
    };
    const ops = forbiddenOps(tree);
    expect(() => ops.assertTransferableTree("/root")).not.toThrow();
    expect(() => ops.assertTransferableTree("/root/a.txt")).not.toThrow();

    tree.rules = ["blocked.txt"];
    expect(() => ops.assertTransferableTree("/root")).toThrow("Access denied: File is forbidden to copy or move");
  });
});

/* ------------------------------ file-delete-ops ------------------------------ */

interface DeleteHandle {
  fd: number;
  close(): Promise<void>;
}
interface DeleteContext {
  fs: { unlink(target: string): Promise<void> };
  path: { dirname(target: string): string; basename(target: string): string };
  isRegularFile(value: string): boolean;
  check(value: string): boolean;
  toAbsolutePath(value: string): string;
  illegalAccess(): void;
  deletePlatform(): string;
  openDirectoryForList(targetPath: string): Promise<{ handle: DeleteHandle; stableDirectoryPath: string }>;
  removeStableEntryNoFollow(parent: { fd: number; stableDirectoryPath: string }, name: string): Promise<void>;
  safeRemove(target: string): Promise<void>;
}
interface DeleteOpsLike {
  deleteStableTarget(value: string): Promise<void>;
  deleteLegacyTarget(targetPath: string, flag: boolean): Promise<void>;
  deleteRegularFileWithPolicy(value: string, flag: boolean): Promise<boolean>;
  deleteRegularFile(value: string): Promise<boolean>;
  deleteWithPolicy(value: string, flag: boolean): Promise<boolean>;
  delete(value: string): Promise<boolean>;
  deleteWithStoppedInstanceLease(value: string): Promise<boolean>;
}
interface DeleteState {
  platform: string;
  regular: boolean;
  check: boolean;
  illegalCalls: number;
  opened: string[];
  closed: number;
  removed: Array<{ parent: { fd: number; stableDirectoryPath: string }; name: string }>;
  unlinked: string[];
  safeRemoved: string[];
  removeError?: Error;
  openError?: Error;
}

interface DeleteHarness {
  ops: DeleteOpsLike;
  state: DeleteState;
}

function deleteHarness(overrides: Partial<DeleteState> = {}): DeleteHarness {
  const state: DeleteState = {
    platform: "linux",
    regular: true,
    check: true,
    illegalCalls: 0,
    opened: [],
    closed: 0,
    removed: [],
    unlinked: [],
    safeRemoved: [],
    ...overrides,
  };
  const ctx: DeleteContext = {
    fs: {
      unlink: async (target) => {
        state.unlinked.push(target);
      },
    },
    path: { dirname: (target) => path.dirname(target), basename: (target) => path.basename(target) },
    isRegularFile: () => state.regular,
    check: () => state.check,
    toAbsolutePath: (value) => "/abs/" + value,
    illegalAccess: () => {
      state.illegalCalls += 1;
      throw new Error("Access denied: illegal access");
    },
    deletePlatform: () => state.platform,
    openDirectoryForList: async (targetPath) => {
      state.opened.push(targetPath);
      if (state.openError) throw state.openError;
      return {
        handle: {
          fd: 9,
          close: async () => {
            state.closed += 1;
          },
        },
        stableDirectoryPath: "/proc/self/fd/9",
      };
    },
    removeStableEntryNoFollow: async (parent, name) => {
      state.removed.push({ parent, name });
      if (state.removeError) throw state.removeError;
    },
    safeRemove: async (target) => {
      state.safeRemoved.push(target);
    },
  };
  return {
    ops: new (api<{ FileDeleteOps: new (ctx: DeleteContext) => DeleteOpsLike }>(
      "files/manager/file-delete-ops"
    ).FileDeleteOps)(ctx),
    state,
  };
}

describe("file-delete-ops", () => {
  it("稳定目录删除要求 Linux 并使用目录句柄，finally 关闭句柄", async () => {
    const success = deleteHarness();
    await success.ops.deleteStableTarget("/abs/dir/file.txt");
    expect(success.state.opened).toEqual(["/abs/dir"]);
    expect(success.state.removed).toEqual([
      { parent: { fd: 9, stableDirectoryPath: "/proc/self/fd/9" }, name: "file.txt" },
    ]);
    expect(success.state.closed).toBe(1);

    const failing = deleteHarness({ removeError: new Error("remove failed") });
    await expect(failing.ops.deleteStableTarget("/abs/dir/file.txt")).rejects.toThrow("remove failed");
    expect(failing.state.closed).toBe(1);

    const nonLinux = deleteHarness({ platform: "darwin" });
    await expect(nonLinux.ops.deleteStableTarget("/abs/file.txt")).rejects.toThrow(
      "DMN-07: managed file deletion requires Linux stable directory handles"
    );
    expect(nonLinux.state.opened).toHaveLength(0);
  });

  it("平台兼容删除按 flag 选择 unlink 或 safeRemove", async () => {
    const harness = deleteHarness();
    await harness.ops.deleteLegacyTarget("/abs/a", true);
    await harness.ops.deleteLegacyTarget("/abs/b", false);
    expect(harness.state.unlinked).toEqual(["/abs/a"]);
    expect(harness.state.safeRemoved).toEqual(["/abs/b"]);
  });

  it("普通文件策略：非普通文件非法、Linux 走稳定句柄、其他平台按 flag 选择 safeRemove/unlink", async () => {
    const illegal = deleteHarness({ regular: false });
    await expect(illegal.ops.deleteRegularFileWithPolicy("a", false)).rejects.toThrow("Access denied");
    expect(illegal.state.illegalCalls).toBe(1);

    const linux = deleteHarness();
    await expect(linux.ops.deleteRegularFileWithPolicy("dir/file.txt", true)).resolves.toBe(true);
    expect(linux.state.removed[0]!.name).toBe("file.txt");
    expect(linux.state.unlinked).toHaveLength(0);

    const legacy = deleteHarness({ platform: "win32" });
    await expect(legacy.ops.deleteRegularFileWithPolicy("file.txt", false)).resolves.toBe(true);
    expect(legacy.state.safeRemoved).toEqual(["/abs/file.txt"]);
    expect(legacy.state.unlinked).toEqual([]);
    await expect(legacy.ops.deleteRegularFileWithPolicy("leased.txt", true)).resolves.toBe(true);
    expect(legacy.state.unlinked).toEqual(["/abs/leased.txt"]);
    expect(legacy.state.removed).toHaveLength(0);
  });

  it("deleteWithPolicy 区分普通文件/目录与 Linux/非 Linux，并保留策略 flag", async () => {
    // 普通文件分支委托给 deleteRegularFileWithPolicy。
    const regular = deleteHarness({ platform: "win32" });
    await expect(regular.ops.deleteWithPolicy("file.txt", true)).resolves.toBe(true);
    expect(regular.state.unlinked).toEqual(["/abs/file.txt"]);

    // 目录但 check 失败 -> illegalAccess。
    const denied = deleteHarness({ regular: false, check: false });
    await expect(denied.ops.deleteWithPolicy("dir", false)).rejects.toThrow("Access denied");
    expect(denied.state.illegalCalls).toBe(1);

    // 目录 + Linux 稳定删除。
    const linuxDir = deleteHarness({ regular: false });
    await expect(linuxDir.ops.deleteWithPolicy("dir", false)).resolves.toBe(true);
    expect(linuxDir.state.removed[0]!.name).toBe("dir");

    // 目录 + 非 Linux 始终 safeRemove（unlink 不能删目录）；flag 仅对普通文件生效。
    const legacyDir = deleteHarness({ regular: false, platform: "darwin" });
    await expect(legacyDir.ops.deleteWithPolicy("dir", false)).resolves.toBe(true);
    await expect(legacyDir.ops.deleteWithStoppedInstanceLease("dir")).resolves.toBe(true);
    expect(legacyDir.state.safeRemoved).toEqual(["/abs/dir", "/abs/dir"]);
    expect(legacyDir.state.unlinked).toEqual([]);
  });

  it("delete/deleteRegularFile 委托到固定 flag 的策略入口", async () => {
    const harness = deleteHarness({ platform: "darwin", regular: false });
    await expect(harness.ops.delete("dir")).resolves.toBe(true);
    expect(harness.state.safeRemoved).toEqual(["/abs/dir"]);

    const regular = deleteHarness({ platform: "darwin" });
    await expect(regular.ops.deleteRegularFile("file.txt")).resolves.toBe(true);
    expect(regular.state.safeRemoved).toEqual(["/abs/file.txt"]);
    await expect(regular.ops.deleteWithStoppedInstanceLease("leased.txt")).resolves.toBe(true);
    expect(regular.state.unlinked).toEqual(["/abs/leased.txt"]);
  });
});

/* ------------------------------ file-handle-ops ------------------------------ */

interface FakeStat {
  nlink: number;
  dev: number;
  ino: number;
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}
interface FakeStatInput {
  file?: boolean;
  dir?: boolean;
  symlink?: boolean;
  nlink?: number;
  dev?: number;
  ino?: number;
}
function fakeStat(input: FakeStatInput = {}): FakeStat {
  return {
    nlink: input.nlink ?? 1,
    dev: input.dev ?? 1,
    ino: input.ino ?? 1,
    isFile: () => input.file === true,
    isDirectory: () => input.dir === true,
    isSymbolicLink: () => input.symlink === true,
  };
}

interface HandleCalls {
  stat: number;
  close: number;
  chmod: number[];
  truncate: number[];
  createWriteStreamOptions: unknown[];
}
interface FakeHandle {
  fd: number;
  calls: HandleCalls;
  stat(): Promise<FakeStat>;
  close(): Promise<void>;
  chmod(mode: number): Promise<void>;
  truncate(length: number): Promise<void>;
  createWriteStream(options: unknown): NodeJS.WritableStream;
}
interface HandleOptions {
  fd?: number;
  stats?: FakeStat;
  statImpl?: (index: number) => Promise<FakeStat>;
  chmodError?: Error;
  truncateError?: Error;
  closeError?: Error;
  stream?: NodeJS.WritableStream;
}
function makeHandle(options: HandleOptions = {}): FakeHandle {
  const calls: HandleCalls = { stat: 0, close: 0, chmod: [], truncate: [], createWriteStreamOptions: [] };
  const defaultStat = options.stats ?? fakeStat({ file: true });
  const stream = options.stream ?? ({ fakeStream: true } as unknown as NodeJS.WritableStream);
  let statIndex = 0;
  return {
    fd: options.fd ?? 5,
    calls,
    async stat(): Promise<FakeStat> {
      calls.stat += 1;
      const index = statIndex;
      statIndex += 1;
      if (options.statImpl) return options.statImpl(index);
      return defaultStat;
    },
    async close(): Promise<void> {
      calls.close += 1;
      if (options.closeError) throw options.closeError;
    },
    async chmod(mode: number): Promise<void> {
      calls.chmod.push(mode);
      if (options.chmodError) throw options.chmodError;
    },
    async truncate(length: number): Promise<void> {
      calls.truncate.push(length);
      if (options.truncateError) throw options.truncateError;
    },
    createWriteStream(opts: unknown): NodeJS.WritableStream {
      calls.createWriteStreamOptions.push(opts);
      return stream;
    },
  };
}

interface FakeFsConstants {
  O_NOFOLLOW?: number;
  O_RDONLY: number;
  O_WRONLY: number;
  O_CREAT: number;
  O_EXCL: number;
  O_DIRECTORY?: number;
}
interface OpenCall {
  target: string;
  flags: number;
  mode: number | undefined;
}
interface HandleContext {
  fs: {
    open(target: string, flags: number, mode?: number): Promise<FakeHandle>;
    constants: FakeFsConstants;
    lstat(target: string): Promise<FakeStat>;
    lstatSync(target: string): FakeStat;
    realpath(target: string): Promise<string>;
    readdirSync(target: string): string[];
    chmod(target: string, mode: number): Promise<void>;
  };
  path: { join(...parts: string[]): string };
  platform(): string;
  check(value: string): boolean;
  checkPath(value: string): boolean;
  toAbsolutePath(value: string): string;
  isPathInsideTopPath(value: string): boolean;
  illegalAccess(): void;
  getTrustedOwner(): unknown;
  applyTrustedFileOwner(target: unknown, owner: unknown): Promise<void>;
}
interface HandleOpsLike {
  assertSafeFileStat(stat: FakeStat): void;
  sameFileIdentity(first: FakeStat, second: FakeStat): boolean;
  assertOpenedHandleContained(handle: FakeHandle): Promise<void>;
  validateOpenedFile(targetPath: string, handle: FakeHandle): Promise<FakeStat>;
  openExistingFile(targetPath: string, flags: number): Promise<FakeHandle>;
  assertSafeChmodStat(stat: FakeStat): void;
  openExistingNodeForChmod(targetPath: string): Promise<FakeHandle>;
  openDirectoryForList(targetPath: string): Promise<{ handle: FakeHandle; stableDirectoryPath: string }>;
  parseChmodMode(text: string): number;
  collectChmodTargets(targetPath: string): string[];
  chmodOpenedNode(filePath: string, mode: number): Promise<void>;
  openFileForRead(value: string): Promise<{ absolutePath: string; handle: FakeHandle; stats: FakeStat }>;
  openFileForWrite(
    value: string,
    flag?: boolean
  ): Promise<{ absolutePath: string; handle: FakeHandle; stats: FakeStat }>;
  createWriteStream(value: string): Promise<unknown>;
  openNewRegularFile(targetPath: string): Promise<FakeHandle>;
  chmod(value: string, text: string, recursive: boolean): Promise<boolean>;
}
interface HandleModule {
  FileHandleOps: new (ctx: HandleContext) => HandleOpsLike;
}

interface HandleState {
  platform: string;
  check: boolean;
  checkPath: boolean;
  inside: boolean;
  insideImpl?: (value: string) => boolean;
  trustedOwner: unknown;
  constants: FakeFsConstants;
  openCalls: OpenCall[];
  openImpl?: (target: string, flags: number, mode?: number) => Promise<FakeHandle>;
  lstatResult: FakeStat;
  lstatImpl?: (target: string) => FakeStat;
  lstatCalls: string[];
  lstatSyncResult: FakeStat;
  lstatSyncImpl?: (target: string) => FakeStat;
  readdirResult: string[];
  readdirImpl?: (target: string) => string[];
  realpathResult: string;
  realpathCalls: string[];
  fsChmodCalls: Array<{ target: string; mode: number }>;
  fsChmodError?: Error;
  applyOwnerCalls: Array<{ target: unknown; owner: unknown }>;
  applyOwnerError?: Error;
  illegalCalls: number;
}
interface HandleHarness {
  ops: HandleOpsLike;
  state: HandleState;
}

function handleHarness(overrides: Partial<HandleState> = {}): HandleHarness {
  const state: HandleState = {
    platform: "linux",
    check: true,
    checkPath: true,
    inside: true,
    trustedOwner: { uid: 7 },
    constants: { O_RDONLY: 1, O_WRONLY: 2, O_CREAT: 4, O_EXCL: 8, O_NOFOLLOW: 16, O_DIRECTORY: 32 },
    openCalls: [],
    lstatResult: fakeStat({ file: true }),
    lstatCalls: [],
    lstatSyncResult: fakeStat({ file: true }),
    readdirResult: [],
    realpathResult: "/top/file.txt",
    realpathCalls: [],
    fsChmodCalls: [],
    applyOwnerCalls: [],
    illegalCalls: 0,
    ...overrides,
  };
  if (overrides.openCalls === undefined) state.openCalls = [];
  const ctx: HandleContext = {
    fs: {
      open: async (target, flags, mode) => {
        state.openCalls.push({ target, flags, mode });
        if (state.openImpl) return await state.openImpl(target, flags, mode);
        return makeHandle();
      },
      constants: state.constants,
      lstat: async (target) => {
        state.lstatCalls.push(target);
        if (state.lstatImpl) return state.lstatImpl(target);
        return state.lstatResult;
      },
      lstatSync: (target) => {
        if (state.lstatSyncImpl) return state.lstatSyncImpl(target);
        return state.lstatSyncResult;
      },
      realpath: async (target) => {
        state.realpathCalls.push(target);
        return state.realpathResult;
      },
      readdirSync: (target) => {
        if (state.readdirImpl) return state.readdirImpl(target);
        return state.readdirResult;
      },
      chmod: async (target, mode) => {
        state.fsChmodCalls.push({ target, mode });
        if (state.fsChmodError) throw state.fsChmodError;
      },
    },
    path: { join: (...parts) => path.join(...parts) },
    platform: () => state.platform,
    check: () => state.check,
    checkPath: () => state.checkPath,
    toAbsolutePath: (value) => path.join("/top", value),
    isPathInsideTopPath: (value) => (state.insideImpl ? state.insideImpl(value) : state.inside),
    illegalAccess: () => {
      state.illegalCalls += 1;
      throw new Error("Access denied: illegal access");
    },
    getTrustedOwner: () => state.trustedOwner,
    applyTrustedFileOwner: async (target, owner) => {
      state.applyOwnerCalls.push({ target, owner });
      if (state.applyOwnerError) throw state.applyOwnerError;
    },
  };
  return {
    ops: new (api<HandleModule>("files/manager/file-handle-ops").FileHandleOps)(ctx),
    state,
  };
}

function errnoError(code: string): Error & { code: string } {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  return error;
}

async function rejectionReason(promise: Promise<unknown>): Promise<{ rejected: boolean; reason: unknown }> {
  try {
    await promise;
    return { rejected: false, reason: undefined };
  } catch (err) {
    return { rejected: true, reason: err };
  }
}

describe("file-handle-ops", () => {
  it("assertSafeFileStat/sameFileIdentity 覆盖文件、硬链接与普通目录分支", () => {
    const harness = handleHarness();
    expect(() => harness.ops.assertSafeFileStat(fakeStat({ file: true }))).not.toThrow();
    expect(() => harness.ops.assertSafeFileStat(fakeStat({ file: true, nlink: 2 }))).toThrow("Access denied");
    expect(() => harness.ops.assertSafeFileStat(fakeStat({ dir: true }))).toThrow("Access denied");
    expect(harness.state.illegalCalls).toBe(2);

    const first = fakeStat({ file: true, dev: 10, ino: 20 });
    expect(harness.ops.sameFileIdentity(first, fakeStat({ file: true, dev: 10, ino: 20 }))).toBe(true);
    expect(harness.ops.sameFileIdentity(first, fakeStat({ file: true, dev: 11, ino: 20 }))).toBe(false);
    expect(harness.ops.sameFileIdentity(first, fakeStat({ file: true, dev: 10, ino: 21 }))).toBe(false);
  });

  it("assertOpenedHandleContained 在 Linux 校验 /proc fd，其他平台直接返回", async () => {
    const nonLinux = handleHarness({ platform: "darwin" });
    await nonLinux.ops.assertOpenedHandleContained(makeHandle({ fd: 8 }));
    expect(nonLinux.state.realpathCalls).toHaveLength(0);

    const inside = handleHarness({ realpathResult: "/top/file.txt" });
    await inside.ops.assertOpenedHandleContained(makeHandle({ fd: 8 }));
    expect(inside.state.realpathCalls).toEqual(["/proc/self/fd/8"]);

    const outside = handleHarness({
      realpathResult: "/elsewhere/file.txt",
      insideImpl: (value) => value === "/top/file.txt",
    });
    await expect(outside.ops.assertOpenedHandleContained(makeHandle({ fd: 8 }))).rejects.toThrow("Access denied");
    expect(outside.state.illegalCalls).toBe(1);
  });

  it("validateOpenedFile 校验句柄/路径/符号链接/身份", async () => {
    const success = handleHarness();
    const fileStat = fakeStat({ file: true });
    const handle = makeHandle({ stats: fileStat });
    await expect(success.ops.validateOpenedFile("/top/file.txt", handle)).resolves.toBe(fileStat);

    const dirHandle = handleHarness();
    await expect(
      dirHandle.ops.validateOpenedFile("/top/file.txt", makeHandle({ stats: fakeStat({ dir: true }) }))
    ).rejects.toThrow("Access denied");

    const outsideRealpath = handleHarness({
      realpathResult: "/elsewhere/file.txt",
      insideImpl: (value) => value === "/top/file.txt",
    });
    await expect(outsideRealpath.ops.validateOpenedFile("/top/file.txt", makeHandle())).rejects.toThrow(
      "Access denied"
    );

    const outsideTop = handleHarness({ insideImpl: (value) => value === "/top/file.txt" });
    await expect(outsideTop.ops.validateOpenedFile("/elsewhere/file.txt", makeHandle())).rejects.toThrow(
      "Access denied"
    );

    const symlinkPath = handleHarness({ lstatResult: fakeStat({ symlink: true }) });
    await expect(symlinkPath.ops.validateOpenedFile("/top/file.txt", makeHandle())).rejects.toThrow("Access denied");

    const dirPath = handleHarness({ lstatResult: fakeStat({ dir: true }) });
    await expect(dirPath.ops.validateOpenedFile("/top/file.txt", makeHandle())).rejects.toThrow("Access denied");

    const mismatched = handleHarness({ lstatResult: fakeStat({ file: true, dev: 2 }) });
    await expect(mismatched.ops.validateOpenedFile("/top/file.txt", makeHandle())).rejects.toThrow("Access denied");

    // 非 Linux 平台不读取 /proc，但仍完成其余校验。
    const nonLinux = handleHarness({ platform: "darwin" });
    const validated = await nonLinux.ops.validateOpenedFile("/top/file.txt", makeHandle());
    expect(validated.isFile()).toBe(true);
    expect(nonLinux.state.realpathCalls).toHaveLength(0);
  });

  it("openExistingFile 校验根路径、O_NOFOLLOW 回退与失败时关闭句柄", async () => {
    const defined = handleHarness();
    const handle = makeHandle({ fd: 4 });
    defined.state.openImpl = async () => handle;
    await expect(defined.ops.openExistingFile("/top/file.txt", 2)).resolves.toBe(handle);
    expect(defined.state.openCalls[0]).toEqual({ target: "/top/file.txt", flags: 18, mode: undefined });

    const undefinedNoFollow = handleHarness({
      constants: { O_RDONLY: 1, O_WRONLY: 2, O_CREAT: 4, O_EXCL: 8 },
    });
    undefinedNoFollow.state.openImpl = async () => makeHandle();
    await undefinedNoFollow.ops.openExistingFile("/top/file.txt", 2);
    expect(undefinedNoFollow.state.openCalls[0]!.flags).toBe(2);

    const outside = handleHarness({ inside: false });
    await expect(outside.ops.openExistingFile("/top/file.txt", 2)).rejects.toThrow("Access denied");
    expect(outside.state.openCalls).toHaveLength(0);

    const invalid = handleHarness({ lstatResult: fakeStat({ symlink: true }) });
    const badHandle = makeHandle();
    invalid.state.openImpl = async () => badHandle;
    await expect(invalid.ops.openExistingFile("/top/file.txt", 2)).rejects.toThrow("Access denied");
    expect(badHandle.calls.close).toBe(1);
  });

  it("assertSafeChmodStat 接受文件/目录并拒绝其他节点与硬链接文件", () => {
    const harness = handleHarness();
    expect(() => harness.ops.assertSafeChmodStat(fakeStat({ file: true }))).not.toThrow();
    expect(() => harness.ops.assertSafeChmodStat(fakeStat({ dir: true }))).not.toThrow();
    expect(() => harness.ops.assertSafeChmodStat(fakeStat({}))).toThrow("Access denied");
    expect(() => harness.ops.assertSafeChmodStat(fakeStat({ file: true, nlink: 2 }))).toThrow("Access denied");
  });

  it("openExistingNodeForChmod 校验节点与身份，失败时关闭句柄", async () => {
    const success = handleHarness();
    const handle = makeHandle();
    success.state.openImpl = async () => handle;
    await expect(success.ops.openExistingNodeForChmod("/top/file.txt")).resolves.toBe(handle);
    expect(success.state.openCalls[0]!.flags).toBe(1 | 16);

    const fallback = handleHarness({
      constants: { O_RDONLY: 1, O_WRONLY: 2, O_CREAT: 4, O_EXCL: 8 },
    });
    fallback.state.openImpl = async () => makeHandle();
    await fallback.ops.openExistingNodeForChmod("/top/file.txt");
    expect(fallback.state.openCalls[0]!.flags).toBe(1);

    const outside = handleHarness({ inside: false });
    await expect(outside.ops.openExistingNodeForChmod("/top/file.txt")).rejects.toThrow("Access denied");
    expect(outside.state.openCalls).toHaveLength(0);

    const otherNode = handleHarness();
    const otherHandle = makeHandle({ stats: fakeStat({}) });
    otherNode.state.openImpl = async () => otherHandle;
    await expect(otherNode.ops.openExistingNodeForChmod("/top/file.txt")).rejects.toThrow("Access denied");
    expect(otherHandle.calls.close).toBe(1);

    const symlinkPath = handleHarness({ lstatResult: fakeStat({ symlink: true }) });
    const symlinkHandle = makeHandle();
    symlinkPath.state.openImpl = async () => symlinkHandle;
    await expect(symlinkPath.ops.openExistingNodeForChmod("/top/file.txt")).rejects.toThrow("Access denied");
    expect(symlinkHandle.calls.close).toBe(1);

    const mismatched = handleHarness({ lstatResult: fakeStat({ file: true, dev: 3 }) });
    const mismatchedHandle = makeHandle();
    mismatched.state.openImpl = async () => mismatchedHandle;
    await expect(mismatched.ops.openExistingNodeForChmod("/top/file.txt")).rejects.toThrow("Access denied");
    expect(mismatchedHandle.calls.close).toBe(1);
  });

  it("openDirectoryForList 校验目录身份并返回平台相关稳定路径", async () => {
    const linux = handleHarness();
    const linuxHandle = makeHandle({ fd: 9, stats: fakeStat({ dir: true }) });
    linux.state.openImpl = async () => linuxHandle;
    linux.state.lstatResult = fakeStat({ dir: true });
    await expect(linux.ops.openDirectoryForList("/top/dir")).resolves.toEqual({
      handle: linuxHandle,
      stableDirectoryPath: "/proc/self/fd/9",
    });
    expect(linux.state.openCalls[0]!.flags).toBe(1 | 16 | 32);

    const nonLinux = handleHarness({
      platform: "win32",
      constants: { O_RDONLY: 1, O_WRONLY: 2, O_CREAT: 4, O_EXCL: 8 },
    });
    const winHandle = makeHandle({ fd: 3, stats: fakeStat({ dir: true }) });
    nonLinux.state.openImpl = async () => winHandle;
    nonLinux.state.lstatResult = fakeStat({ dir: true });
    await expect(nonLinux.ops.openDirectoryForList("/top/dir")).resolves.toEqual({
      handle: winHandle,
      stableDirectoryPath: "/top/dir",
    });
    expect(nonLinux.state.openCalls[0]!.flags).toBe(1);

    const outside = handleHarness({ inside: false });
    await expect(outside.ops.openDirectoryForList("/top/dir")).rejects.toThrow("Access denied");
    expect(outside.state.openCalls).toHaveLength(0);

    const fileHandle = handleHarness();
    const notDir = makeHandle({ stats: fakeStat({ file: true }) });
    fileHandle.state.openImpl = async () => notDir;
    await expect(fileHandle.ops.openDirectoryForList("/top/dir")).rejects.toThrow("Access denied");
    expect(notDir.calls.close).toBe(1);

    const symlinkPath = handleHarness({ lstatResult: fakeStat({ symlink: true }) });
    const symlinkHandle = makeHandle({ stats: fakeStat({ dir: true }) });
    symlinkPath.state.openImpl = async () => symlinkHandle;
    await expect(symlinkPath.ops.openDirectoryForList("/top/dir")).rejects.toThrow("Access denied");
    expect(symlinkHandle.calls.close).toBe(1);

    const nonDirPath = handleHarness({ lstatResult: fakeStat({}) });
    const nonDirHandle = makeHandle({ stats: fakeStat({ dir: true }) });
    nonDirPath.state.openImpl = async () => nonDirHandle;
    await expect(nonDirPath.ops.openDirectoryForList("/top/dir")).rejects.toThrow("Access denied");
    expect(nonDirHandle.calls.close).toBe(1);

    const mismatched = handleHarness({ lstatResult: fakeStat({ dir: true, dev: 2 }) });
    const mismatchHandle = makeHandle({ stats: fakeStat({ dir: true }) });
    mismatched.state.openImpl = async () => mismatchHandle;
    await expect(mismatched.ops.openDirectoryForList("/top/dir")).rejects.toThrow("Access denied");
    expect(mismatchHandle.calls.close).toBe(1);
  });

  it("parseChmodMode 接受 1-4 位八进制并拒绝非法输入", () => {
    const harness = handleHarness();
    expect(harness.ops.parseChmodMode("600")).toBe(384);
    expect(harness.ops.parseChmodMode(" 777 ")).toBe(511);
    expect(harness.ops.parseChmodMode("0")).toBe(0);
    expect(() => harness.ops.parseChmodMode("9x")).toThrow("Access denied");
    expect(() => harness.ops.parseChmodMode("77777")).toThrow("Access denied");
    expect(() => harness.ops.parseChmodMode("")).toThrow("Access denied");
  });

  it("collectChmodTargets 递归收集目录树并在最后包含目录本身", () => {
    const tree: Record<string, FakeStat> = {
      "/top/dir": fakeStat({ dir: true }),
      "/top/dir/a.txt": fakeStat({ file: true }),
      "/top/dir/sub": fakeStat({ dir: true }),
      "/top/dir/sub/b.txt": fakeStat({ file: true }),
    };
    const children: Record<string, string[]> = {
      "/top/dir": ["a.txt", "sub"],
      "/top/dir/sub": ["b.txt"],
    };
    const harness = handleHarness({
      lstatSyncImpl: (target) => tree[target] ?? fakeStat({}),
      readdirImpl: (target) => children[target] ?? [],
    });
    const targets = harness.ops.collectChmodTargets("/top/dir");
    expect(new Set(targets)).toEqual(new Set(["/top/dir/a.txt", "/top/dir/sub/b.txt", "/top/dir/sub", "/top/dir"]));
    expect(targets.at(-1)).toBe("/top/dir");

    const fileHarness = handleHarness({ lstatSyncResult: fakeStat({ file: true }) });
    expect(fileHarness.ops.collectChmodTargets("/top/file.txt")).toEqual(["/top/file.txt"]);

    const outside = handleHarness({ inside: false });
    expect(() => outside.ops.collectChmodTargets("/top/dir")).toThrow("Access denied");

    const symlink = handleHarness({ lstatSyncResult: fakeStat({ symlink: true }) });
    expect(() => symlink.ops.collectChmodTargets("/top/link")).toThrow("Access denied");

    const other = handleHarness({ lstatSyncResult: fakeStat({}) });
    expect(() => other.ops.collectChmodTargets("/top/other")).toThrow("Access denied");
  });

  it("chmodOpenedNode 在 chmod 失败时仅 win32 回退到 fs.chmod，且始终关闭句柄", async () => {
    const success = handleHarness();
    const handle = makeHandle();
    success.state.openImpl = async () => handle;
    await success.ops.chmodOpenedNode("/top/file.txt", 384);
    expect(handle.calls.chmod).toEqual([384]);
    expect(handle.calls.close).toBe(1);
    expect(success.state.fsChmodCalls).toHaveLength(0);

    const linuxFailure = handleHarness();
    const linuxHandle = makeHandle({ chmodError: new Error("chmod failed") });
    linuxFailure.state.openImpl = async () => linuxHandle;
    await expect(linuxFailure.ops.chmodOpenedNode("/top/file.txt", 384)).rejects.toThrow("chmod failed");
    expect(linuxHandle.calls.close).toBe(1);
    expect(linuxFailure.state.fsChmodCalls).toHaveLength(0);

    const winFallback = handleHarness({ platform: "win32" });
    const winHandle = makeHandle({ chmodError: new Error("chmod failed") });
    winFallback.state.openImpl = async () => winHandle;
    await winFallback.ops.chmodOpenedNode("/top/file.txt", 384);
    expect(winHandle.calls.close).toBe(1);
    expect(winFallback.state.fsChmodCalls).toEqual([{ target: "/top/file.txt", mode: 384 }]);
  });

  it("openFileForRead 要求 check 通过，读取失败时关闭句柄", async () => {
    const success = handleHarness();
    const handle = makeHandle();
    success.state.openImpl = async () => handle;
    const opened = await success.ops.openFileForRead("file.txt");
    expect(opened.absolutePath).toBe("/top/file.txt");
    expect(opened.handle).toBe(handle);
    expect(opened.stats.isFile()).toBe(true);

    const denied = handleHarness({ check: false });
    await expect(denied.ops.openFileForRead("file.txt")).rejects.toThrow("Access denied");
    expect(denied.state.openCalls).toHaveLength(0);

    const statFailure = handleHarness();
    const flaky = makeHandle({
      statImpl: async (index) => {
        if (index > 0) throw new Error("stat failed");
        return fakeStat({ file: true });
      },
    });
    statFailure.state.openImpl = async () => flaky;
    await expect(statFailure.ops.openFileForRead("file.txt")).rejects.toThrow("stat failed");
    expect(flaky.calls.close).toBe(1);
  });

  it("openFileForWrite 覆盖已存在文件、flag=false、创建/EEXIST 回退与错误处理", async () => {
    // 已存在文件：不创建/不 chmod，flag 控制 truncate。
    const existing = handleHarness();
    const existingHandle = makeHandle();
    existing.ops.openExistingFile = async () => existingHandle;
    const existingResult = await existing.ops.openFileForWrite("file.txt");
    expect(existingResult.handle).toBe(existingHandle);
    expect(existingHandle.calls.chmod).toEqual([]);
    expect(existingHandle.calls.truncate).toEqual([0]);
    expect(existing.state.applyOwnerCalls).toEqual([{ target: existingHandle, owner: { uid: 7 } }]);

    const noTruncate = handleHarness();
    const noTruncateHandle = makeHandle();
    noTruncate.ops.openExistingFile = async () => noTruncateHandle;
    await noTruncate.ops.openFileForWrite("file.txt", false);
    expect(noTruncateHandle.calls.truncate).toEqual([]);

    const denied = handleHarness({ checkPath: false });
    await expect(denied.ops.openFileForWrite("file.txt")).rejects.toThrow("Access denied");

    // ENOENT -> 以 O_CREAT|O_EXCL 创建，成功后 chmod 420 并 truncate。
    const created = handleHarness();
    const createdHandle = makeHandle();
    created.ops.openExistingFile = async () => {
      throw errnoError("ENOENT");
    };
    created.state.openImpl = async () => createdHandle;
    const createdResult = await created.ops.openFileForWrite("new.txt");
    expect(createdResult.handle).toBe(createdHandle);
    expect(created.state.openCalls[0]).toEqual({ target: "/top/new.txt", flags: 4 | 8 | 2 | 16, mode: 420 });
    expect(createdHandle.calls.chmod).toEqual([420]);
    expect(createdHandle.calls.truncate).toEqual([0]);

    // O_NOFOLLOW 缺失时创建 flags 中回退为 0。
    const noFollowFallback = handleHarness({
      constants: { O_RDONLY: 1, O_WRONLY: 2, O_CREAT: 4, O_EXCL: 8 },
    });
    noFollowFallback.ops.openExistingFile = async () => {
      throw errnoError("ENOENT");
    };
    noFollowFallback.state.openImpl = async () => makeHandle();
    await noFollowFallback.ops.openFileForWrite("new.txt");
    expect(noFollowFallback.state.openCalls[0]!.flags).toBe(4 | 8 | 2);

    // 创建遇到 EEXIST -> 重新以已存在文件打开。
    const race = handleHarness();
    const raceHandle = makeHandle();
    let existingCalls = 0;
    race.ops.openExistingFile = async () => {
      existingCalls += 1;
      if (existingCalls === 1) throw errnoError("ENOENT");
      return raceHandle;
    };
    race.state.openImpl = async () => {
      throw errnoError("EEXIST");
    };
    const raceResult = await race.ops.openFileForWrite("file.txt");
    expect(raceResult.handle).toBe(raceHandle);
    expect(existingCalls).toBe(2);
    expect(raceHandle.calls.chmod).toEqual([]);

    // 创建遇到非 EEXIST 错误 -> 直接抛出。
    const createFailed = handleHarness();
    createFailed.ops.openExistingFile = async () => {
      throw errnoError("ENOENT");
    };
    createFailed.state.openImpl = async () => {
      throw errnoError("EACCES");
    };
    await expect(createFailed.ops.openFileForWrite("file.txt")).rejects.toThrow("EACCES");

    // 首次打开失败且不是 ENOENT -> 不尝试创建。
    const openFailed = handleHarness();
    openFailed.ops.openExistingFile = async () => {
      throw errnoError("EACCES");
    };
    await expect(openFailed.ops.openFileForWrite("file.txt")).rejects.toThrow("EACCES");
    expect(openFailed.state.openCalls).toHaveLength(0);

    // 首次打开抛出 null，覆盖 `err == null` 分支。
    const nullError = handleHarness();
    nullError.ops.openExistingFile = async () => {
      throw null;
    };
    const nullRejection = await rejectionReason(nullError.ops.openFileForWrite("file.txt"));
    expect(nullRejection.rejected).toBe(true);
    expect(nullRejection.reason).toBeNull();

    // 创建时抛出 null，覆盖 `err3 == null` 分支。
    const nullCreate = handleHarness();
    nullCreate.ops.openExistingFile = async () => {
      throw errnoError("ENOENT");
    };
    nullCreate.state.openImpl = async () => {
      throw null;
    };
    const nullCreateRejection = await rejectionReason(nullCreate.ops.openFileForWrite("file.txt"));
    expect(nullCreateRejection.rejected).toBe(true);
    expect(nullCreateRejection.reason).toBeNull();

    // 创建期间校验失败：内部 catch 关闭句柄并重新抛出。
    const invalidNew = handleHarness({ lstatResult: fakeStat({ symlink: true }) });
    const invalidHandle = makeHandle();
    invalidNew.ops.openExistingFile = async () => {
      throw errnoError("ENOENT");
    };
    invalidNew.state.openImpl = async () => invalidHandle;
    await expect(invalidNew.ops.openFileForWrite("new.txt")).rejects.toThrow("Access denied");
    expect(invalidHandle.calls.close).toBe(1);

    // applyTrustedFileOwner 失败：外层 catch 关闭句柄。
    const ownerFailed = handleHarness({ applyOwnerError: new Error("owner failed") });
    const ownerHandle = makeHandle();
    ownerFailed.ops.openExistingFile = async () => ownerHandle;
    await expect(ownerFailed.ops.openFileForWrite("file.txt")).rejects.toThrow("owner failed");
    expect(ownerHandle.calls.close).toBe(1);
  });

  it("createWriteStream 使用安全写入句柄并透传 autoClose", async () => {
    const harness = handleHarness();
    const stream = { fake: true } as unknown as NodeJS.WritableStream;
    const handle = makeHandle({ stream });
    harness.ops.openExistingFile = async () => handle;
    await expect(harness.ops.createWriteStream("file.txt")).resolves.toBe(stream);
    expect(handle.calls.createWriteStreamOptions).toEqual([{ autoClose: true }]);
  });

  it("openNewRegularFile 校验根路径、属主与创建后校验失败关闭句柄", async () => {
    const success = handleHarness();
    const handle = makeHandle();
    success.state.openImpl = async () => handle;
    await expect(success.ops.openNewRegularFile("/top/new.txt")).resolves.toBe(handle);
    expect(success.state.openCalls[0]).toEqual({ target: "/top/new.txt", flags: 4 | 8 | 2 | 16, mode: 420 });
    expect(handle.calls.chmod).toEqual([420]);
    expect(success.state.applyOwnerCalls).toHaveLength(1);

    const fallback = handleHarness({
      constants: { O_RDONLY: 1, O_WRONLY: 2, O_CREAT: 4, O_EXCL: 8 },
    });
    fallback.state.openImpl = async () => makeHandle();
    await fallback.ops.openNewRegularFile("/top/new.txt");
    expect(fallback.state.openCalls[0]!.flags).toBe(4 | 8 | 2);

    const outside = handleHarness({ inside: false });
    await expect(outside.ops.openNewRegularFile("/top/new.txt")).rejects.toThrow("Access denied");
    expect(outside.state.openCalls).toHaveLength(0);

    const ownerFailed = handleHarness({ applyOwnerError: new Error("owner failed") });
    const ownerHandle = makeHandle();
    ownerFailed.state.openImpl = async () => ownerHandle;
    await expect(ownerFailed.ops.openNewRegularFile("/top/new.txt")).rejects.toThrow("owner failed");
    expect(ownerHandle.calls.close).toBe(1);

    const chmodFailed = handleHarness();
    const chmodHandle = makeHandle({ chmodError: new Error("chmod failed") });
    chmodFailed.state.openImpl = async () => chmodHandle;
    await expect(chmodFailed.ops.openNewRegularFile("/top/new.txt")).rejects.toThrow("chmod failed");
    expect(chmodHandle.calls.close).toBe(1);

    const validateFailed = handleHarness({ lstatResult: fakeStat({ symlink: true }) });
    const validateHandle = makeHandle();
    validateFailed.state.openImpl = async () => validateHandle;
    await expect(validateFailed.ops.openNewRegularFile("/top/new.txt")).rejects.toThrow("Access denied");
    expect(validateHandle.calls.close).toBe(1);
  });

  it("chmod 检查权限、解析模式并按 recursive 收集目标", async () => {
    const denied = handleHarness({ check: false });
    await expect(denied.ops.chmod("file.txt", "600", false)).rejects.toThrow("Access denied");

    const single = handleHarness();
    const singleHandle = makeHandle();
    single.state.openImpl = async () => singleHandle;
    await expect(single.ops.chmod("file.txt", "600", false)).resolves.toBe(true);
    expect(singleHandle.calls.chmod).toEqual([384]);

    const recursive = handleHarness();
    const chmodTargets: string[] = [];
    recursive.ops.collectChmodTargets = () => ["/top/a.txt", "/top/b.txt"];
    recursive.ops.chmodOpenedNode = async (filePath, mode) => {
      chmodTargets.push(`${filePath}:${mode}`);
    };
    await expect(recursive.ops.chmod("dir", "700", true)).resolves.toBe(true);
    expect(chmodTargets).toEqual(["/top/a.txt:448", "/top/b.txt:448"]);
    expect(recursive.state.openCalls).toHaveLength(0);
  });
});
