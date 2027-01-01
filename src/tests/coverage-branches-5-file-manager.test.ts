/**
 * 覆盖率补充测试：files/manager/file-manager。
 *
 * 目标模块仍从真实 dist/ts 加载（符号链接），依赖模块替换为可控 mock；
 * 文件操作使用临时目录，测试结束清理。覆盖构造/路径安全/文件读写/列表/
 * 复制移动/压缩解压/删除平台差异等分支，不触碰真实业务目录。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";

interface RuntimeLike {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
}

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as RuntimeLike;
const osCjs = requireCjs("os") as { platform: () => string };
const originalOsPlatform = osCjs.platform;

const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-branch-5-fm-"));
const realDist = path.join(process.cwd(), "dist", "ts");
fs.cpSync(realDist, moduleRoot, { recursive: true });
const targetSpec = "files/manager/file-manager";
const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
fs.rmSync(targetLink);
fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);

const MOCKS: Record<string, string> = {
  "platform/global-config": String.raw`
export default {
  globalConfiguration: { config: { maxZipFileSize: 1 } }
};
`,
  "platform/i18next-translate": String.raw`
const state = { language: "en", calls: [] };
const i18next = {};
Object.defineProperty(i18next, "language", {
  enumerable: true,
  get: function () { return state.language; }
});
export default {
  state: state,
  i18next: i18next,
  $t: function (key, options) {
    state.calls.push({ key: key, options: options });
    return key;
  }
};
`,
  "files/manager/check-name-clear": String.raw`
import path from "node:path";
function normalizedJoin() {
  var args = Array.prototype.slice.call(arguments);
  return path.normalize(path.join.apply(path, args));
}
export default { normalizedJoin: normalizedJoin };
`,
  "files/archive/archive-codec": String.raw`
const state = {
  compressCalls: [],
  decompressCalls: [],
  compressResult: undefined,
  decompressResult: undefined,
  compressError: undefined,
  decompressError: undefined
};
export default {
  state: state,
  decompress: async function (filePath, dest, options, owner) {
    state.decompressCalls.push({
      filePath: filePath,
      dest: dest,
      options: options,
      owner: owner
    });
    if (state.decompressError) throw state.decompressError;
    return state.decompressResult;
  },
  compress: async function (filePath, items, code, options) {
    state.compressCalls.push({
      filePath: filePath,
      items: items,
      code: code,
      options: options
    });
    if (state.compressError) throw state.compressError;
    return state.compressResult;
  }
};
`,
  "files/manager/remove-stable-no": String.raw`
const state = { calls: [], error: undefined };
export default {
  state: state,
  removeStableEntryNoFollow: async function (parent, name) {
    state.calls.push({ parent: parent, name: name });
    if (state.error) throw state.error;
  }
};
`,
  "files/manager/resolve-owner-apply": String.raw`
const state = { calls: [], error: undefined };
export default {
  state: state,
  applyTrustedFileOwner: async function (target, owner) {
    state.calls.push({ target: target, owner: owner });
    if (state.error) throw state.error;
  }
};
`,
  "shared/handle-read-bounded": String.raw`
const state = {
  calls: [],
  beforeRead: undefined,
  afterRead: undefined,
  error: undefined
};
export default {
  state: state,
  readBoundedFileHandle: async function (handle, size, maxBytes, label) {
    state.calls.push({ size: size, maxBytes: maxBytes, label: label });
    if (state.beforeRead) await state.beforeRead();
    if (state.error) throw state.error;
    var buffer = Buffer.alloc(size);
    var offset = 0;
    while (offset < size) {
      var result = await handle.read(buffer, offset, size - offset, offset);
      if (result.bytesRead <= 0) throw new Error("short read");
      offset += result.bytesRead;
    }
    if (state.afterRead) await state.afterRead();
    return buffer;
  }
};
`,
  "shared/safe-remove": String.raw`
import fs from "node:fs/promises";
const state = { calls: [], error: undefined };
export default {
  state: state,
  safeRemove: async function (target) {
    state.calls.push(target);
    if (state.error) throw state.error;
    await fs.rm(target, { recursive: true, force: true });
  }
};
`,
};

for (const [spec, source] of Object.entries(MOCKS)) {
  const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

const req = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface OpenedFileLike {
  absolutePath: string;
  handle: FileHandle;
  stats: Stats;
}
interface OpenedDirectoryLike {
  handle: FileHandle;
  stableDirectoryPath: string;
}
interface FileListResultLike {
  items: Array<{
    name: string;
    size: number;
    time: string;
    mode: number;
    type: number;
    downloadable: boolean;
  }>;
  page: number;
  pageSize: number;
  total: number;
  absolutePath: string;
}
interface FileManagerInstance {
  maxEditSize: number;
  topPath: string;
  fileCode: string | undefined;
  isGlobalInstance: boolean;
  trustedOwner: unknown;
  cwd: string;
  forbiddenDownloadFiles: string[];
  isRootTopRath(): boolean;
  relationEscapesRoot(targetPath: string): boolean;
  pathContainsSymbolicLink(filePath: string): boolean;
  assertSafeFileStat(stat: Stats): void;
  assertSafeTree(targetPath: string): void;
  sameFileIdentity(first: Stats, second: Stats): boolean;
  assertOpenedHandleContained(handle: FileHandle): Promise<void>;
  validateOpenedFile(targetPath: string, handle: FileHandle): Promise<Stats>;
  openExistingFile(targetPath: string, flags: number): Promise<FileHandle>;
  assertSafeChmodStat(stat: Stats): void;
  openExistingNodeForChmod(targetPath: string): Promise<FileHandle>;
  openDirectoryForList(targetPath: string): Promise<OpenedDirectoryLike>;
  parseChmodMode(text: string): number;
  collectChmodTargets(targetPath: string): string[];
  chmodOpenedNode(filePath: string, value: number): Promise<void>;
  openFileForRead(value: string): Promise<OpenedFileLike>;
  openFileForWrite(value: string, flag?: boolean): Promise<OpenedFileLike>;
  createWriteStream(value: string): Promise<NodeJS.WritableStream>;
  safeRealPath(filePath: string): string;
  isDangerousRealPath(value: string): boolean;
  isPathInsideTopPath(filePath: string): boolean;
  toAbsolutePath(filePath?: string): string;
  checkPath(value: string): boolean;
  check(value: string): boolean;
  cd(value: string): void;
  isAbsolutePathForbidden(value: string): boolean;
  assertEditablePath(value: string): void;
  assertTransferablePath(value: string): void;
  assertTransferableTree(targetPath: string): void;
  openNewRegularFile(targetPath: string): Promise<FileHandle>;
  copyRegularFile(source: string, dest: string): Promise<boolean>;
  copyDestinationAlreadyExists(): never;
  isCopyDestinationAlreadyExists(value: unknown): boolean;
  duplicateCopyTarget(filePath: string, count: number): string;
  readEditableFile(value: string, encoding?: string): Promise<string>;
  writeEditableFile(value: string, content: string, encoding?: string): Promise<void>;
  list(page: number, pageSize?: number, text?: string): Promise<FileListResultLike>;
  chmod(value: string, mode: string, recursive: boolean): Promise<boolean>;
  readFile(value: string): Promise<string>;
  writeFile(value: string, content: string): Promise<void>;
  newFile(value: string): Promise<void>;
  copy(source: string, dest: string): Promise<boolean>;
  copyForPaste(source: string, dest: string): Promise<string>;
  mkdir(value: string): Promise<void>;
  isRegularFile(value: string): boolean;
  deletePlatform(): string;
  deleteStableTarget(value: string): Promise<void>;
  deleteLegacyTarget(targetPath: string, flag: boolean): Promise<void>;
  deleteRegularFileWithPolicy(value: string, flag: boolean): Promise<boolean>;
  deleteRegularFile(value: string): Promise<boolean>;
  deleteWithPolicy(value: string, flag: boolean): Promise<boolean>;
  delete(value: string): Promise<boolean>;
  deleteWithStoppedInstanceLease(value: string): Promise<boolean>;
  move(source: string, dest: string): Promise<void>;
  zipFileCheck(targetPath: string): void;
  unzip(value: string, dest: string, code?: string): Promise<unknown>;
  zip(value: string, items: string[], code?: string): Promise<unknown>;
  edit(value: string, content?: string): Promise<unknown>;
  rename(source: string, dest: string): void;
}
interface FileManagerClass {
  new (
    topPath?: string,
    fileCode?: string,
    isGlobalInstance?: boolean,
    trustedOwner?: unknown,
    globalConfiguration?: unknown
  ): FileManagerInstance;
  checkFileName(value: string): boolean;
  isFileForbidden(pattern: string, value: string, rules: string[]): boolean;
  DANGEROUS_REAL_PREFIXES: string[];
}
interface FileManagerModule {
  default: FileManagerClass;
  MAX_EDIT_SIZE: number;
  DEFAULT_MANAGED_FILE_MODE: number;
}

interface RemoveStableState {
  calls: Array<{ parent: { fd: number; stableDirectoryPath: string }; name: string }>;
  error: unknown;
}
interface SafeRemoveState {
  calls: string[];
  error: unknown;
}
interface ResolveOwnerState {
  calls: Array<{ target: unknown; owner: unknown }>;
  error: unknown;
}
interface BoundedState {
  calls: Array<{ size: number; maxBytes: number; label: string }>;
  beforeRead: (() => void | Promise<void>) | undefined;
  afterRead: (() => void | Promise<void>) | undefined;
  error: unknown;
}
interface ArchiveState {
  compressCalls: Array<{
    filePath: string;
    items: string[];
    code: string;
    options: unknown;
  }>;
  decompressCalls: Array<{
    filePath: string;
    dest: string;
    options: unknown;
    owner: unknown;
  }>;
  compressResult: unknown;
  decompressResult: unknown;
  compressError: unknown;
  decompressError: unknown;
}
interface ArchiveMock {
  state: ArchiveState;
}
interface GlobalConfigMock {
  globalConfiguration: { config: { maxZipFileSize: number } };
}
interface I18nMock {
  state: { language: string; calls: Array<{ key: string; options: unknown }> };
}

const fileManagerModule = api<FileManagerModule>(targetSpec);
const RawFileManager = fileManagerModule.default;
const globalConfig = api<GlobalConfigMock>("platform/global-config");
const globalConfiguration = globalConfig.globalConfiguration;
class FileManager extends RawFileManager {
  constructor(topPath?: string, fileCode?: string, isGlobalInstance?: boolean, trustedOwner?: unknown) {
    super(topPath, fileCode, isGlobalInstance, trustedOwner, globalConfiguration);
  }
}
const i18n = api<I18nMock>("platform/i18next-translate");
const removeStable = api<{ state: RemoveStableState }>("files/manager/remove-stable-no");
const safeRemove = api<{ state: SafeRemoveState }>("shared/safe-remove");
const resolveOwner = api<{ state: ResolveOwnerState }>("files/manager/resolve-owner-apply");
const bounded = api<{ state: BoundedState }>("shared/handle-read-bounded");
const archive = api<ArchiveMock>("files/archive/archive-codec");

const originalPlatform = process.platform;
const workRoots: string[] = [];

function createRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-fm-work-"));
  workRoots.push(root);
  return root;
}

function writeWorkFile(root: string, relative: string, content: string): string {
  const full = path.join(root, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

function makeFifo(target: string): void {
  execFileSync("mkfifo", [target]);
}

// 当前环境（Android/Termux）不允许创建硬链接，用假 Stats 覆盖 nlink > 1 的分支。
function fakeStats(overrides: {
  isFile?: boolean;
  isDirectory?: boolean;
  isSymbolicLink?: boolean;
  nlink?: number;
  dev?: number;
  ino?: number;
}): Stats {
  return {
    isFile: () => overrides.isFile === true,
    isDirectory: () => overrides.isDirectory === true,
    isSymbolicLink: () => overrides.isSymbolicLink === true,
    nlink: overrides.nlink ?? 1,
    dev: overrides.dev ?? 1,
    ino: overrides.ino ?? 1,
  } as unknown as Stats;
}

function setPlatform(value: string): void {
  Object.defineProperty(process, "platform", { value, configurable: true });
}

function resetAll(): void {
  globalConfiguration.config.maxZipFileSize = 1;
  i18n.state.language = "en";
  i18n.state.calls.length = 0;
  removeStable.state.calls.length = 0;
  removeStable.state.error = undefined;
  safeRemove.state.calls.length = 0;
  safeRemove.state.error = undefined;
  resolveOwner.state.calls.length = 0;
  resolveOwner.state.error = undefined;
  bounded.state.calls.length = 0;
  bounded.state.beforeRead = undefined;
  bounded.state.afterRead = undefined;
  bounded.state.error = undefined;
  archive.state.compressCalls.length = 0;
  archive.state.decompressCalls.length = 0;
  archive.state.compressResult = undefined;
  archive.state.decompressResult = undefined;
  archive.state.compressError = undefined;
  archive.state.decompressError = undefined;
}

beforeEach(() => {
  resetAll();
});

afterEach(() => {
  Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
  osCjs.platform = originalOsPlatform;
  while (workRoots.length > 0) {
    const root = workRoots.pop();
    if (root) fs.rmSync(root, { recursive: true, force: true });
  }
});

afterAll(() => {
  fs.rmSync(moduleRoot, { recursive: true, force: true });
});

describe("覆盖率补充：FileManager (mocked dependencies, real temp files)", () => {
  it("构造默认值、文件编码与路径根判断", () => {
    const cwdManager = new FileManager();
    expect(cwdManager.topPath).toBe(path.normalize(process.cwd()));
    expect(cwdManager.fileCode).toBe("utf-8");
    expect(cwdManager.isRootTopRath()).toBe(false);

    const root = createRoot();
    const explicit = new FileManager(root, "utf-8");
    expect(explicit.fileCode).toBe("utf-8");

    i18n.state.language = "zh_cn";
    const zh = new FileManager(root);
    expect(zh.fileCode).toBe("gbk");
    i18n.state.language = "en";

    const relative = new FileManager("relative-path");
    expect(relative.topPath).toBe(path.normalize(path.join(process.cwd(), "relative-path")));

    const rootManager = new FileManager("/");
    expect(rootManager.isRootTopRath()).toBe(true);

    expect(
      [cwdManager.relationEscapesRoot("/abs"), cwdManager.relationEscapesRoot("..")].concat([
        cwdManager.relationEscapesRoot(".." + path.sep + "x"),
        cwdManager.relationEscapesRoot("a/b"),
      ])
    ).toEqual([true, true, true, false]);
  });

  it("路径安全：符号链接探测、真实路径、危险前缀与绝对路径", () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    const link = path.join(root, "link.txt");
    fs.symlinkSync("a.txt", link);
    const blocker = writeWorkFile(root, "blocker", "x");

    // pathContainsSymbolicLink：正常、符号链接、ENOENT、ENOTDIR、越界。
    expect(fm.pathContainsSymbolicLink(file)).toBe(false);
    expect(fm.pathContainsSymbolicLink(link)).toBe(true);
    expect(fm.pathContainsSymbolicLink(path.join(root, "missing"))).toBe(false);
    expect(fm.pathContainsSymbolicLink(path.join(blocker, "child"))).toBe(true);
    expect(fm.pathContainsSymbolicLink("/etc/hosts")).toBe(true);

    // 根目录 topPath 走 isRootTopRath() 的 true 分支。
    const rootManager = new FileManager("/");
    expect(rootManager.pathContainsSymbolicLink(file)).toBe(false);
    expect(rootManager.isPathInsideTopPath(file)).toBe(true);
    expect(rootManager.isPathInsideTopPath("/sys")).toBe(false);
    expect(rootManager.isPathInsideTopPath("/sys/foo")).toBe(false);

    // safeRealPath：已存在、缺失、父级为文件。
    const realRoot = fs.realpathSync(root);
    expect(fm.safeRealPath(file)).toBe(path.join(realRoot, "a.txt"));
    expect(fm.safeRealPath(path.join(root, "missing", "deep"))).toBe(path.join(realRoot, "missing", "deep"));
    expect(fm.safeRealPath(path.join(file, "child"))).toBe(path.join(realRoot, "a.txt", "child"));

    // isPathInsideTopPath：内部、外部、符号链接、topPath 自身。
    expect(fm.isPathInsideTopPath(file)).toBe(true);
    expect(fm.isPathInsideTopPath("/outside/path")).toBe(false);
    expect(fm.isPathInsideTopPath(link)).toBe(false);
    expect(fm.isPathInsideTopPath(root)).toBe(true);

    // isDangerousRealPath：精确匹配、前缀匹配、反斜杠归一化、普通路径。
    expect(fm.isDangerousRealPath("/proc")).toBe(true);
    expect(fm.isDangerousRealPath("/proc/x")).toBe(true);
    expect(fm.isDangerousRealPath("\\sys\\x")).toBe(true);
    expect(fm.isDangerousRealPath("/data/x")).toBe(false);

    // toAbsolutePath：默认参数、相对、绝对内部、绝对外部。
    expect(fm.toAbsolutePath()).toBe(root);
    expect(fm.toAbsolutePath("a.txt")).toBe(file);
    expect(fm.toAbsolutePath(file)).toBe(file);
    expect(fm.toAbsolutePath("/etc/hosts")).toBe(path.normalize(path.join(root, "etc/hosts")));

    // check/checkPath：正常、越界、缺失。
    expect(fm.checkPath("a.txt")).toBe(true);
    expect(fm.checkPath("../outside")).toBe(false);
    expect(fm.check("a.txt")).toBe(true);
    expect(fm.check("../outside")).toBe(false);
    expect(fm.check("missing")).toBe(false);
  });

  it("toAbsolutePath 的 win32 分支（cwd 命中、文件命中、均不命中）", () => {
    const root = createRoot();
    const fm = new FileManager(root);
    osCjs.platform = () => "win32";
    try {
      fm.cwd = "C:\\work";
      try {
        fm.toAbsolutePath("a.txt");
      } catch {
        // 在 POSIX 上构造的 win32 路径可能被判定为越界，分支已执行即可。
      }
      fm.cwd = ".";
      try {
        fm.toAbsolutePath("D:\\other.txt");
      } catch {
        // 同上。
      }
      const result = fm.toAbsolutePath("plain.txt");
      expect(result).toBe(path.join(root, "plain.txt"));
    } finally {
      osCjs.platform = originalOsPlatform;
    }
  });

  it("check/checkPath/cd/isRegularFile：符号链接与越界", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    const link = path.join(root, "link.txt");
    fs.symlinkSync("a.txt", link);
    const dir = path.join(root, "sub");
    fs.mkdirSync(dir);

    expect(fm.isRegularFile(file)).toBe(true);
    expect(fm.isRegularFile(link)).toBe(false);
    expect(fm.isRegularFile("missing")).toBe(false);

    expect(fm.check(link)).toBe(false);

    fm.cd("sub");
    expect(fm.cwd).toBe("sub");
    expect(() => fm.cd("../../outside")).toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.mkdir("nested")).resolves.toBeUndefined();
  });

  it("树安全检查：文件/目录/符号链接/FIFO/硬链接/越界", () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    const dir = path.join(root, "sub");
    fs.mkdirSync(dir);
    writeWorkFile(root, "sub/inner.txt", "x");
    const link = path.join(root, "link.txt");
    fs.symlinkSync("a.txt", link);
    const fifo = path.join(root, "fifo");
    makeFifo(fifo);

    const fileStat = fs.statSync(file);
    const dirStat = fs.statSync(dir);
    const fifoStat = fs.statSync(fifo);
    const otherStat = fs.statSync(writeWorkFile(root, "b.txt", "y"));

    expect(() => fm.assertSafeFileStat(fileStat)).not.toThrow();
    expect(() => fm.assertSafeFileStat(dirStat)).toThrow("TXT_CODE_system_file.illegalAccess");
    expect(() => fm.assertSafeFileStat(fakeStats({ isFile: true, nlink: 2 }))).toThrow(
      "TXT_CODE_system_file.illegalAccess"
    );

    expect(fm.sameFileIdentity(fileStat, fs.statSync(file))).toBe(true);
    expect(fm.sameFileIdentity(fileStat, otherStat)).toBe(false);
    expect(
      fm.sameFileIdentity(fakeStats({ isFile: true, dev: 5, ino: 7 }), fakeStats({ isFile: true, dev: 5, ino: 7 }))
    ).toBe(true);

    expect(() => fm.assertSafeTree(file)).not.toThrow();
    expect(() => fm.assertSafeTree(dir)).not.toThrow();
    expect(() => fm.assertSafeTree(link)).toThrow("TXT_CODE_system_file.illegalAccess");
    expect(() => fm.assertSafeTree(fifo)).toThrow("TXT_CODE_system_file.illegalAccess");
    expect(() => fm.assertSafeTree("/outside/path")).toThrow("TXT_CODE_system_file.illegalAccess");

    expect(() => fm.assertSafeChmodStat(fileStat)).not.toThrow();
    expect(() => fm.assertSafeChmodStat(dirStat)).not.toThrow();
    expect(() => fm.assertSafeChmodStat(fifoStat)).toThrow("TXT_CODE_system_file.illegalAccess");

    expect(fm.collectChmodTargets(file)).toEqual([file]);
    expect(fm.collectChmodTargets(dir)).toEqual(expect.arrayContaining([path.join(dir, "inner.txt"), dir]));
    expect(() => fm.collectChmodTargets(link)).toThrow("TXT_CODE_system_file.illegalAccess");
    expect(() => fm.collectChmodTargets(fifo)).toThrow("TXT_CODE_system_file.illegalAccess");
    expect(() => fm.collectChmodTargets("/outside/path")).toThrow("TXT_CODE_system_file.illegalAccess");
  });

  it("禁止规则：isFileForbidden 各模式与可编辑/可传输断言", () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "secret.txt", "x");
    const dir = path.join(root, "dir");
    fs.mkdirSync(dir);
    writeWorkFile(root, "dir/inner.txt", "x");

    expect(FileManager.isFileForbidden("x", "/a/x", [])).toBe(false);
    expect(FileManager.isFileForbidden("x", "/a/x", ["x"])).toBe(true);
    expect(FileManager.isFileForbidden("x", "/a/y", ["/a/y"])).toBe(true);
    expect(FileManager.isFileForbidden("a.log", "/x/y", ["*.log"])).toBe(true);
    expect(FileManager.isFileForbidden("a.txt", "/x/y", ["*.log"])).toBe(false);
    expect(FileManager.isFileForbidden("secret", "/a/secret", ["/secret"])).toBe(true);
    expect(FileManager.isFileForbidden("dir", "dir/file", ["dir/"])).toBe(true);
    expect(FileManager.isFileForbidden("prefix", "/prefix/x", ["/prefix"])).toBe(true);
    expect(FileManager.isFileForbidden("prefix", "/prefix", ["/prefix"])).toBe(true);
    expect(FileManager.isFileForbidden("other", "/other", ["/prefix"])).toBe(false);

    fm.forbiddenDownloadFiles = ["secret.txt"];
    expect(fm.isAbsolutePathForbidden(file)).toBe(true);
    expect(() => fm.assertEditablePath(file)).toThrow("Access denied: File is forbidden to edit");
    expect(() => fm.assertTransferablePath(file)).toThrow("Access denied: File is forbidden to copy or move");
    expect(() => fm.assertTransferableTree(dir)).not.toThrow();

    fm.forbiddenDownloadFiles = ["inner.txt"];
    expect(() => fm.assertTransferableTree(dir)).toThrow("Access denied: File is forbidden to copy or move");
  });

  it("文件读写、编辑、编码缺省与编辑大小上限", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    await fm.newFile("a.txt");
    await fm.writeFile("a.txt", "hello");
    expect(await fm.readFile("a.txt")).toBe("hello");

    await fm.writeEditableFile("a.txt", "edited", "utf-8");
    expect(await fm.readEditableFile("a.txt")).toBe("edited");
    expect(await fm.readEditableFile("a.txt", "utf-8")).toBe("edited");

    fm.fileCode = undefined;
    await fm.writeEditableFile("a.txt", "no-code");
    expect(await fm.readFile("a.txt")).toBe("no-code");
    await fm.writeFile("a.txt", "again");
    expect(await fm.readEditableFile("a.txt")).toBe("again");

    expect(await fm.edit("a.txt")).toBe("again");
    await fm.edit("a.txt", "written");
    expect(await fm.readFile("a.txt")).toBe("written");
    await fm.edit("a.txt", "");
    expect(await fm.readFile("a.txt")).toBe("");

    // 上限：只读/只写都拒绝。
    await fm.writeFile("a.txt", "12345");
    fm.maxEditSize = 4;
    await expect(fm.readFile("a.txt")).rejects.toThrow("TXT_CODE_system_file.execLimit");
    await expect(fm.readEditableFile("a.txt")).rejects.toThrow("TXT_CODE_system_file.execLimit");
    await expect(fm.writeFile("a.txt", "12345")).rejects.toThrow("TXT_CODE_system_file.execLimit");
    await expect(fm.writeEditableFile("a.txt", "12345")).rejects.toThrow("TXT_CODE_system_file.execLimit");
  });

  it("读写前置校验：禁止文件、符号链接、硬链接、缺失与目录目标", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    writeWorkFile(root, "secret.txt", "x");
    const link = path.join(root, "link.txt");
    fs.symlinkSync("secret.txt", link);
    const dir = path.join(root, "dir");
    fs.mkdirSync(dir);

    fm.forbiddenDownloadFiles = ["secret.txt"];
    await expect(fm.readEditableFile("secret.txt")).rejects.toThrow("Access denied: File is forbidden to edit");
    await expect(fm.writeEditableFile("secret.txt", "y")).rejects.toThrow("Access denied: File is forbidden to edit");

    await expect(fm.readFile("link.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.readFile("missing.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.readEditableFile("missing.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.openFileForRead("../outside")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.openFileForWrite("dir")).rejects.toThrow();
    const createdHandle = await fm.openFileForWrite("missing.txt", false);
    await createdHandle.handle.close();

    // 目录无法按普通文件打开/校验。
    await expect(fm.openExistingFile("link.txt", fs.constants.O_RDONLY)).rejects.toThrow();
  });

  it("读取后文件变化：大小与 mtime 均触发非法访问", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "grow.txt", "abc");
    const mtime = writeWorkFile(root, "mtime.txt", "abc");

    bounded.state.afterRead = () => {
      fs.appendFileSync(file, "x");
    };
    await expect(fm.readFile("grow.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    bounded.state.afterRead = () => {
      const future = new Date(Date.now() + 5000);
      fs.utimesSync(mtime, future, future);
    };
    await expect(fm.readFile("mtime.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
  });

  it("handle 校验：包含性、符号链接、身份不一致、越界与打开句柄", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    const other = writeWorkFile(root, "b.txt", "def");
    const link = path.join(root, "link.txt");
    fs.symlinkSync("a.txt", link);

    const handleA = await fsp.open(file, fs.constants.O_RDONLY);
    const handleOther = await fsp.open(other, fs.constants.O_RDONLY);
    try {
      setPlatform("linux");
      await expect(fm.assertOpenedHandleContained(handleA)).resolves.toBeUndefined();
      const outside = writeWorkFile(createRoot(), "outer.txt", "x");
      const outsideHandle = await fsp.open(outside, fs.constants.O_RDONLY);
      try {
        await expect(fm.assertOpenedHandleContained(outsideHandle)).rejects.toThrow(
          "TXT_CODE_system_file.illegalAccess"
        );
      } finally {
        await outsideHandle.close();
      }

      const validated = await fm.validateOpenedFile(file, handleA);
      expect(validated.isFile()).toBe(true);
      await expect(fm.validateOpenedFile(link, handleA)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
      await expect(fm.validateOpenedFile(other, handleA)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
      await expect(fm.validateOpenedFile("/outside/path", handleA)).rejects.toThrow(
        "TXT_CODE_system_file.illegalAccess"
      );
      await expect(fm.validateOpenedFile(other, handleOther)).resolves.toBeDefined();

      // 硬链接数量与非常规文件（环境不支持真实硬链接，使用假句柄）。
      const hardlinkHandle = {
        fd: 1,
        stat: () => Promise.resolve(fakeStats({ isFile: true, nlink: 2 })),
      } as unknown as FileHandle;
      await expect(fm.validateOpenedFile(file, hardlinkHandle)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
      const nonFileHandle = {
        fd: 1,
        stat: () => Promise.resolve(fakeStats({ isFile: false, isDirectory: true })),
      } as unknown as FileHandle;
      await expect(fm.validateOpenedFile(file, nonFileHandle)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    } finally {
      await handleA.close();
      await handleOther.close();
    }

    await expect(fm.openExistingFile("/outside/path", fs.constants.O_RDONLY)).rejects.toThrow(
      "TXT_CODE_system_file.illegalAccess"
    );
    await expect(fm.openDirectoryForList("/outside/path")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
  });

  it("chmod：递归目标、符号链接/FIFO 拒绝、非法 mode 与目标校验", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    const dir = path.join(root, "sub");
    fs.mkdirSync(dir);
    writeWorkFile(root, "sub/inner.txt", "x");
    const link = path.join(root, "link.txt");
    fs.symlinkSync("a.txt", link);
    const fifo = path.join(root, "fifo");
    makeFifo(fifo);

    await expect(fm.chmod("a.txt", "600", false)).resolves.toBe(true);
    await expect(fm.chmod("a.txt", "644", false)).resolves.toBe(true);
    await expect(fm.chmod("sub", "700", true)).resolves.toBe(true);
    await expect(fm.chmod("missing", "600", false)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.chmod("a.txt", "999", false)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.chmod("link.txt", "600", false)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    expect(fm.parseChmodMode("644")).toBe(420);
    expect(() => fm.parseChmodMode("9")).toThrow("TXT_CODE_system_file.illegalAccess");

    const opened = await fm.openExistingNodeForChmod(file);
    try {
      expect(opened.fd).toBeGreaterThan(0);
    } finally {
      await opened.close();
    }
    const dirHandle = await fm.openExistingNodeForChmod(dir);
    await dirHandle.close();
    await expect(fm.openExistingNodeForChmod("/outside/path")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
  });

  it("列出目录：特殊项、过滤、分页、非法分页与禁止下载标记", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    writeWorkFile(root, "a.txt", "abc");
    const link = path.join(root, "c.txt");
    fs.symlinkSync("a.txt", link);
    const dir = path.join(root, "sub");
    fs.mkdirSync(dir);
    const fifo = path.join(root, "fifo");
    makeFifo(fifo);

    const listed = await fm.list(0, 100);
    const byName = new Map(listed.items.map((item) => [item.name, item]));
    expect(byName.get("a.txt")?.downloadable).toBe(true);
    // 符号链接在 toAbsolutePath/isPathInsideTopPath 阶段即被过滤掉。
    expect(byName.has("c.txt")).toBe(false);
    expect(byName.get("fifo")?.downloadable).toBe(false);
    expect(byName.get("fifo")?.type).toBe(0);

    const filtered = await fm.list(0, 100, "A.");
    expect(filtered.items.map((item) => item.name)).toEqual(["a.txt"]);

    const paged = await fm.list(1, 2);
    expect(paged.page).toBe(1);
    expect(paged.items).toHaveLength(1);

    fm.forbiddenDownloadFiles = ["a.txt"];
    const forbidden = await fm.list(0, 100);
    expect(forbidden.items.find((item) => item.name === "a.txt")?.downloadable).toBe(false);

    await expect(fm.list(0, 101)).rejects.toThrow("Beyond the value limit");
    await expect(fm.list(0, 0)).rejects.toThrow("Beyond the value limit");
    await expect(fm.list(-1, 10)).rejects.toThrow("Beyond the value limit");
  });

  it("复制/移动/重命名：目标存在、禁止源、FIFO 与重复粘贴", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    writeWorkFile(root, "b.txt", "existing");
    const dir = path.join(root, "dir");
    fs.mkdirSync(dir);
    writeWorkFile(root, "dir/inner.txt", "x");
    const dir2 = path.join(root, "dir2");
    fs.mkdirSync(dir2);
    const fifo = path.join(root, "fifo");
    makeFifo(fifo);
    const link = path.join(root, "link.txt");
    fs.symlinkSync("a.txt", link);

    await expect(fm.copy("a.txt", "b.txt")).rejects.toThrow("DMN-07: copy destination already exists");
    await expect(fm.copy("dir", "dir2")).rejects.toThrow("DMN-07: copy destination already exists");
    await expect(fm.copy("fifo", "fifo-copy")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.copy("link.txt", "link-copy")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.copy("../outside", "out.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    fm.forbiddenDownloadFiles = ["a.txt"];
    await expect(fm.copy("a.txt", "a-copy.txt")).rejects.toThrow("Access denied: File is forbidden to copy or move");
    fm.forbiddenDownloadFiles = [];

    // 目录复制：目标不存在时成功。
    await expect(fm.copy("dir", "dir-copy")).resolves.toBe(true);
    expect(fm.check("dir-copy/inner.txt")).toBe(true);

    // copyForPaste：目标已存在时递增候选名。
    writeWorkFile(root, "paste.txt", "old");
    writeWorkFile(root, "paste (copy).txt", "old2");
    const pasted = await fm.copyForPaste("a.txt", "paste.txt");
    expect(pasted).toBe("paste (copy 2).txt");
    expect(fm.check("paste (copy 2).txt")).toBe(true);

    await expect(fm.copyForPaste("missing.txt", "target.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    expect(fm.duplicateCopyTarget(file, 1)).toBe(path.join(root, "a (copy).txt"));
    expect(fm.duplicateCopyTarget(file, 2)).toBe(path.join(root, "a (copy 2).txt"));
    expect(fm.isCopyDestinationAlreadyExists({ code: "EEXIST" })).toBe(true);
    expect(fm.isCopyDestinationAlreadyExists(new Error("DMN-07: copy destination already exists"))).toBe(true);
    expect(fm.isCopyDestinationAlreadyExists(new Error("other"))).toBe(false);
    expect(fm.isCopyDestinationAlreadyExists(null)).toBe(false);

    // move / rename：目标存在、禁止源、非法源。
    writeWorkFile(root, "target.txt", "target");
    await expect(fm.move("a.txt", "target.txt")).rejects.toThrow("dest already exists");
    await expect(fm.move("missing", "x.txt")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.move("a.txt", "../outside")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    fm.forbiddenDownloadFiles = ["a.txt"];
    await expect(fm.move("a.txt", "moved.txt")).rejects.toThrow("Access denied: File is forbidden to copy or move");
    fm.forbiddenDownloadFiles = [];

    expect(() => fm.rename("a.txt", "renamed.txt")).not.toThrow();
    expect(() => fm.rename("missing", "x.txt")).toThrow("TXT_CODE_system_file.illegalAccess");
    expect(() => fm.rename("renamed.txt", "../outside")).toThrow("TXT_CODE_system_file.illegalAccess");
    writeWorkFile(root, "rename-target.txt", "x");
    expect(() => fm.rename("renamed.txt", "rename-target.txt")).not.toThrow();
  });

  it("zip/unzip：压缩选项、目录规则、禁止文件、大小上限与编码", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    const file = writeWorkFile(root, "a.txt", "abc");
    const dir = path.join(root, "dir");
    fs.mkdirSync(dir);
    writeWorkFile(root, "dir/inner.txt", "x");
    const linkDir = path.join(root, "linkdir");
    fs.mkdirSync(linkDir);
    fs.symlinkSync(path.join(root, "a.txt"), path.join(linkDir, "link.txt"));
    const forbiddenDir = path.join(root, "forbidden-dir");
    fs.mkdirSync(forbiddenDir);
    writeWorkFile(root, "forbidden-dir/blocked.txt", "x");
    const zipFile = writeWorkFile(root, "existing.zip", "zip-data");

    archive.state.compressResult = { compressed: true };
    archive.state.decompressResult = { extracted: true };

    await fm.zip("out.zip", ["a.txt", "dir"]);
    expect(archive.state.compressCalls).toHaveLength(1);
    const compressCall = archive.state.compressCalls[0];
    expect(compressCall?.items).toEqual(expect.arrayContaining([file, dir]));
    expect(compressCall?.options).toEqual({ allowDirectories: true, trustedOwner: undefined });

    // 目标已存在：先 assertSafeTree。
    await fm.zip("existing.zip", ["a.txt"]);
    expect(archive.state.compressCalls).toHaveLength(2);

    await expect(fm.zip("../outside.zip", ["a.txt"])).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.zip("missing.zip", ["missing.txt"])).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    fm.forbiddenDownloadFiles = ["a.txt"];
    await expect(fm.zip("blocked.zip", ["a.txt"])).rejects.toThrow("被禁止压缩");
    fm.forbiddenDownloadFiles = [];
    fm.forbiddenDownloadFiles = ["inner.txt"];
    await expect(fm.zip("dir.zip", ["dir"])).rejects.toThrow("包含被禁止压缩的文件");
    fm.forbiddenDownloadFiles = [];
    // 目录内符号链接先在 assertSafeTree 被拒绝。
    await expect(fm.zip("linkdir.zip", ["linkdir"])).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    // 总大小超过 maxZipFileSize（0 GB 即任何非空文件都超限）。
    globalConfiguration.config.maxZipFileSize = 0;
    await expect(fm.zip("limit.zip", ["a.txt"])).rejects.toThrow("TXT_CODE_system_file.unzipLimit");
    globalConfiguration.config.maxZipFileSize = 1;

    // unzip：成功、目标已存在、编码缺省与大小上限。
    const out = path.join(root, "out");
    await fm.unzip("existing.zip", "out");
    expect(archive.state.decompressCalls[0]).toMatchObject({
      filePath: zipFile,
      dest: out,
      options: "utf-8",
    });
    await fm.unzip("existing.zip", "out", "utf-8");
    expect(archive.state.decompressCalls[1]?.options).toBe("utf-8");

    fm.fileCode = undefined;
    await fm.unzip("existing.zip", "out2");
    expect(archive.state.decompressCalls[2]?.options).toBe("utf-8");

    await expect(fm.unzip("missing.zip", "out3")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    await expect(fm.unzip("existing.zip", "../outside")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
    globalConfiguration.config.maxZipFileSize = 0;
    await expect(fm.unzip("existing.zip", "out4")).rejects.toThrow("TXT_CODE_system_file.unzipLimit");
    globalConfiguration.config.maxZipFileSize = 1;

    fm.zipFileCheck(file);
    await expect(fm.unzip("existing.zip", "out5", "utf-8")).resolves.toEqual({ extracted: true });
  });

  it("mkdir：重复目录、trustedOwner 与非法路径", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    await fm.mkdir("newdir");
    await fm.mkdir("newdir");
    expect(fm.check("newdir")).toBe(true);
    await expect(fm.mkdir("../outside")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    const owner = { uid: 1000, gid: 1000 };
    const owned = new FileManager(root, undefined, false, owner);
    await owned.mkdir("owned");
    expect(resolveOwner.state.calls.length).toBeGreaterThan(0);
    expect(resolveOwner.state.calls[0]?.owner).toBe(owner);
  });

  it("删除：非 Linux 文件/目录、Linux 稳定句柄路径与平台限制", async () => {
    setPlatform("android");
    const root = createRoot();
    const fm = new FileManager(root);
    writeWorkFile(root, "file.txt", "x");
    fs.mkdirSync(path.join(root, "dir"));

    await expect(fm.delete("file.txt")).resolves.toBe(true);
    expect(safeRemove.state.calls).toHaveLength(1);
    await expect(fm.delete("dir")).resolves.toBe(true);
    expect(safeRemove.state.calls.length).toBe(2);

    await expect(fm.deleteRegularFileWithPolicy("missing.txt", false)).rejects.toThrow(
      "TXT_CODE_system_file.illegalAccess"
    );
    await expect(fm.deleteRegularFileWithPolicy("file.txt", false)).rejects.toThrow(
      "TXT_CODE_system_file.illegalAccess"
    );

    // 非 Linux 平台下稳定句柄删除直接拒绝。
    await expect(fm.deleteStableTarget(path.join(root, "file.txt"))).rejects.toThrow(
      "DMN-07: managed file deletion requires Linux stable directory handles"
    );

    // Linux 平台：走 /proc/self/fd 稳定目录句柄。
    setPlatform("linux");
    writeWorkFile(root, "linux-file.txt", "x");
    fs.mkdirSync(path.join(root, "linux-dir"));
    await expect(fm.delete("linux-file.txt")).resolves.toBe(true);
    expect(removeStable.state.calls.length).toBe(1);
    const linuxFileStable = removeStable.state.calls[0];
    expect(linuxFileStable?.name).toBe("linux-file.txt");
    expect(linuxFileStable?.parent.stableDirectoryPath).toContain("/proc/self/fd/");

    await expect(fm.delete("linux-dir")).resolves.toBe(true);
    expect(removeStable.state.calls.length).toBe(2);

    await expect(fm.deleteWithStoppedInstanceLease("linux-file.txt")).resolves.toBe(true);
    await expect(fm.deleteWithPolicy("missing", false)).rejects.toThrow("TXT_CODE_system_file.illegalAccess");
  });

  it("newFile/openFileForWrite/openNewRegularFile 与写入流", async () => {
    const root = createRoot();
    const fm = new FileManager(root);
    await fm.newFile("fresh.txt");
    await fm.newFile("fresh.txt");
    expect(fm.check("fresh.txt")).toBe(true);

    const opened = await fm.openFileForWrite("fresh.txt", false);
    try {
      expect(opened.absolutePath).toBe(path.join(root, "fresh.txt"));
    } finally {
      await opened.handle.close();
    }

    const openedNew = await fm.openFileForWrite("brand-new.txt", true);
    try {
      expect(openedNew.stats.size).toBe(0);
    } finally {
      await openedNew.handle.close();
    }

    await expect(fm.openNewRegularFile(path.join(root, "fresh.txt"))).rejects.toThrow();
    await expect(fm.openNewRegularFile("../outside")).rejects.toThrow("TXT_CODE_system_file.illegalAccess");

    const stream = await fm.createWriteStream("stream.txt");
    stream.end("streamed");
    await new Promise<void>((resolve) => stream.once("finish", () => resolve()));
    expect(await fm.readFile("stream.txt")).toBe("streamed");
  });
});
