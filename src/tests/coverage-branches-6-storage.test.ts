/**
 * 覆盖率补充测试：platform/text-storage 的校验、备份恢复与原子写入分支。
 *
 * 与 coverage-branches-1 相同方式加载 dist/ts 运行时；测试使用 os.tmpdir 下的临时目录，
 * 只调用公开导出，不发起网络/进程，结束后清理临时文件。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface FsExtraLike {
  fdatasyncSync: ((fd: number) => void) | undefined;
  fsyncSync: (fd: number) => void;
  openSync: (target: string, flags: number | string, mode?: number) => number;
  writeFileSync: (...args: unknown[]) => void;
}

interface StorageLike {
  maxStorageFileBytes: number;
  checkFileName(value: string): boolean;
  resolveSafePath(filePath: string): string;
  lstatIfPresent(target: string): fs.Stats | null;
  assertRealPathContained(target: string): void;
  assertSafePathComponents(target: string, checkTrailing?: boolean): void;
  assertSafeDirectory(target: string): void;
  ensurePrivateDirectory(target: string): void;
  assertSafeRegularFile(target: string): fs.Stats;
  readSafeRegularFile(target: string): string;
  makeAtomicTempPath(target: string): string;
  openAtomicTempFileSync(target: string): { fd: number; tmpPath: string };
  flushFileSync(fd: number): void;
  fsyncDirectoryBestEffort(target: string): void;
  makeBackupPath(target: string): string;
  getTargetNameFromBackupName(name: string): string | null;
  listBackupPathsForTarget(target: string): string[];
  recoverBackupIfTargetMissing(target: string): boolean;
  recoverMissingBackupsInDirectory(dirPath: string, callback: (targetName: string) => boolean): void;
  removeBackupsForTargetBestEffort(target: string): void;
  shouldUseWindowsRenameFallback(value: unknown): boolean;
  renameAtomicTempSync(temp: string, target: string): void;
  replacementMetadata(target: string): { mode: number; uid: number; gid: number } | null;
  applyReplacementMetadata(fd: number, stat: { mode: number; uid: number; gid: number } | null): void;
  atomicWriteFileSync(target: string, text: string): void;
  writeFile(target: string, text: string): void;
  readFile(target: string): string;
  readDir(target: string): string[];
  deleteFile(target: string): void;
  fileExists(target: string): boolean;
  store(dir: string, uuid: string, value: unknown): void;
  defineAttr(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown>;
  load<T>(dir: string, ctor: new () => T, uuid: string): T | null;
  list(dir: string): string[];
  delete(dir: string, uuid: string): void;
}

interface StorageModule {
  MAX_STORAGE_FILE_BYTES: number;
  assertStorageTextSize(json: string, count?: string, maxBytes?: number): void;
  default: {
    new (): StorageLike;
    DATA_PATH: string;
    INDEX_PATH: string;
    PRIVATE_FILE_MODE: number;
    PRIVATE_DIRECTORY_MODE: number;
    PRIVATE_EXISTING_FILE_MASK: number;
  };
}

const storageModule = api<StorageModule>("platform/text-storage");
const StorageClass = storageModule.default;
const fsExtra = requireCjs("fs-extra") as FsExtraLike;
const originalDataPath = StorageClass.DATA_PATH;

let root = "";
let storage: StorageLike;

function makeBackupName(targetName: string, id: number): string {
  return targetName + ".11" + id + "." + (1000 + id) + ".ab12.bak";
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "fly-c2-storage-"));
  StorageClass.DATA_PATH = root;
  storage = new StorageClass();
});

afterAll(() => {
  StorageClass.DATA_PATH = originalDataPath;
  fs.rmSync(root, { recursive: true, force: true });
});

describe("覆盖率补充：text-storage path validation", () => {
  it("checkFileName / resolveSafePath / assertStorageTextSize", () => {
    expect(storage.checkFileName("ok-name")).toBe(true);
    expect(storage.checkFileName("a/b")).toBe(false);
    expect(storage.checkFileName("a\\b")).toBe(false);
    expect(storage.checkFileName("a..b")).toBe(false);
    expect(storage.resolveSafePath("")).toBe(path.resolve(root));
    expect(storage.resolveSafePath("dir/file.json")).toBe(path.join(root, "dir/file.json"));
    expect(() => storage.resolveSafePath("../escape")).toThrow(/escapes storage root/);

    expect(() => storageModule.assertStorageTextSize("1234", undefined, 4)).not.toThrow();
    expect(() => storageModule.assertStorageTextSize("12345", undefined, 4)).toThrow(/safety limit/);
    expect(() => storageModule.assertStorageTextSize("12345", "Storage record", 4)).toThrow(/Storage record/);
  });

  it("lstatIfPresent / assertRealPathContained 覆盖缺失、ENOTDIR、非目录与越界", () => {
    const missing = path.join(root, "missing");
    expect(storage.lstatIfPresent(missing)).toBeNull();
    const plain = path.join(root, "plain.txt");
    fs.writeFileSync(plain, "x");
    expect(storage.lstatIfPresent(plain)?.isFile()).toBe(true);
    expect(() => storage.lstatIfPresent(path.join(plain, "child"))).toThrow();

    storage.assertRealPathContained(path.join(root, "not-there"));
    storage.assertRealPathContained(plain);

    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "fly-c2-outside-"));
    const outsideFile = path.join(outsideDir, "out.txt");
    fs.writeFileSync(outsideFile, "o");
    try {
      expect(() => storage.assertRealPathContained(outsideFile)).toThrow(/Unsafe storage path/);
      const symlinkRoot = path.join(root, "root-link");
      fs.symlinkSync(root, symlinkRoot, "dir");
      StorageClass.DATA_PATH = symlinkRoot;
      expect(() => storage.assertRealPathContained(path.join(symlinkRoot, "plain.txt"))).toThrow(/Unsafe storage path/);
      StorageClass.DATA_PATH = plain;
      expect(() => storage.assertRealPathContained(path.join(plain))).toThrow(/Unsafe storage path/);
    } finally {
      StorageClass.DATA_PATH = root;
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  it("assertSafePathComponents / assertSafeDirectory / ensurePrivateDirectory", () => {
    const safeDir = path.join(root, "safe-dir");
    fs.mkdirSync(safeDir);
    expect(() => storage.assertSafePathComponents(safeDir)).not.toThrow();
    expect(() => storage.assertSafePathComponents(path.join(safeDir, "a.txt"), false)).not.toThrow();
    expect(() => storage.assertSafePathComponents(path.join(root, "..", "escape"))).toThrow(/Unsafe storage path/);

    const file = path.join(root, "component.txt");
    fs.writeFileSync(file, "x");
    expect(() => storage.assertSafePathComponents(path.join(file, "child"))).toThrow(/Unsafe storage path/);
    expect(() => storage.assertSafePathComponents(path.join(root, "missing", "child"))).not.toThrow();

    const link = path.join(root, "component-link");
    fs.symlinkSync(safeDir, link, "dir");
    expect(() => storage.assertSafePathComponents(link)).toThrow(/Unsafe storage path/);
    expect(() => storage.assertSafePathComponents(path.join(link, "a.txt"))).toThrow(/Unsafe storage path/);

    expect(() => storage.assertSafeDirectory(safeDir)).not.toThrow();
    expect(() => storage.assertSafeDirectory(path.join(root, "absent-dir"))).toThrow(/Unsafe storage path/);
    expect(() => storage.assertSafeDirectory(file)).toThrow(/Unsafe storage path/);
    expect(() => storage.assertSafeDirectory(link)).toThrow(/Unsafe storage path/);

    const nested = path.join(root, "created", "nested");
    storage.ensurePrivateDirectory(nested);
    expect(fs.statSync(nested).isDirectory()).toBe(true);
  });

  it("assertSafeRegularFile / readSafeRegularFile 覆盖普通文件、硬链接和超限", () => {
    const file = path.join(root, "regular.txt");
    fs.writeFileSync(file, "hello");
    expect(storage.assertSafeRegularFile(file).isFile()).toBe(true);
    expect(storage.readSafeRegularFile(file)).toBe("hello");
    expect(() => storage.assertSafeRegularFile(path.join(root, "no-file"))).toThrow(/Unsafe storage path/);
    expect(() => storage.assertSafeRegularFile(root)).toThrow(/Unsafe storage path/);

    const link = path.join(root, "regular-link");
    fs.symlinkSync(file, link);
    expect(() => storage.assertSafeRegularFile(link)).toThrow(/Unsafe storage path/);

    const previous = storage.maxStorageFileBytes;
    storage.maxStorageFileBytes = 4;
    try {
      expect(() => storage.readSafeRegularFile(file)).toThrow(/exceeds the 4-byte safety limit/);
    } finally {
      storage.maxStorageFileBytes = previous;
    }
  });
});

describe("覆盖率补充：text-storage atomic and backup helpers", () => {
  it("makeAtomicTempPath / openAtomicTempFileSync 成功与 EEXIST/其他错误", () => {
    const target = path.join(root, "atomic.txt");
    const tmp = storage.makeAtomicTempPath(target);
    expect(path.dirname(tmp)).toBe(path.dirname(target));
    expect(tmp.endsWith(".tmp")).toBe(true);

    const opened = storage.openAtomicTempFileSync(target);
    expect(fs.fstatSync(opened.fd).isFile()).toBe(true);
    fs.closeSync(opened.fd);
    fs.unlinkSync(opened.tmpPath);

    const originalOpen = fsExtra.openSync;
    let calls = 0;
    fsExtra.openSync = (targetPath: string, flags: number | string, mode?: number): number => {
      calls += 1;
      if (calls === 1) {
        const err = new Error("exists") as Error & { code?: string };
        err.code = "EEXIST";
        throw err;
      }
      if (calls === 2) {
        return originalOpen(targetPath, flags, mode);
      }
      return originalOpen(targetPath, flags, mode);
    };
    try {
      const retried = storage.openAtomicTempFileSync(target);
      expect(fs.fstatSync(retried.fd).isFile()).toBe(true);
      fs.closeSync(retried.fd);
      fs.unlinkSync(retried.tmpPath);
      expect(calls).toBe(2);
    } finally {
      fsExtra.openSync = originalOpen;
    }

    fsExtra.openSync = (): number => {
      const err = new Error("denied") as Error & { code?: string };
      err.code = "EACCES";
      throw err;
    };
    try {
      expect(() => storage.openAtomicTempFileSync(target)).toThrow(/denied/);
    } finally {
      fsExtra.openSync = originalOpen;
    }

    fsExtra.openSync = (): number => {
      const err = new Error("exists") as Error & { code?: string };
      err.code = "EEXIST";
      throw err;
    };
    try {
      expect(() => storage.openAtomicTempFileSync(target)).toThrow(/exists/);
    } finally {
      fsExtra.openSync = originalOpen;
    }
  });

  it("flushFileSync / fsyncDirectoryBestEffort 双路径", () => {
    const originalFdatasync = fsExtra.fdatasyncSync;
    const originalFsync = fsExtra.fsyncSync;
    const synced: number[] = [];
    fsExtra.fsyncSync = (fd: number): void => {
      synced.push(fd);
    };
    try {
      fsExtra.fdatasyncSync = undefined;
      storage.flushFileSync(7);
      expect(synced).toEqual([7]);
      fsExtra.fdatasyncSync = (fd: number): void => {
        synced.push(fd + 100);
      };
      storage.flushFileSync(7);
      expect(synced).toEqual([7, 107]);
    } finally {
      fsExtra.fdatasyncSync = originalFdatasync;
      fsExtra.fsyncSync = originalFsync;
    }

    const dir = path.join(root, "fsync-dir");
    fs.mkdirSync(dir);
    expect(() => storage.fsyncDirectoryBestEffort(dir)).not.toThrow();
    expect(() => storage.fsyncDirectoryBestEffort(path.join(root, "missing-dir"))).not.toThrow();
  });

  it("backup names / list / recover / remove 分支", () => {
    const backup = storage.makeBackupPath("target.json");
    expect(backup.startsWith("target.json.")).toBe(true);
    expect(backup.endsWith(".bak")).toBe(true);
    expect(storage.getTargetNameFromBackupName(backup)).toBe("target.json");
    expect(storage.getTargetNameFromBackupName("plain.json")).toBeNull();

    const dir = path.join(root, "backups");
    expect(storage.listBackupPathsForTarget(path.join(dir, "target.json"))).toEqual([]);
    fs.mkdirSync(dir);
    const targetName = "value.json";
    const first = path.join(dir, makeBackupName(targetName, 1));
    const second = path.join(dir, makeBackupName(targetName, 2));
    const other = path.join(dir, makeBackupName("other.json", 3));
    const broken = path.join(dir, "value.json.55.66.cd.bak");
    fs.writeFileSync(first, "one");
    fs.writeFileSync(second, "two");
    fs.writeFileSync(other, "other");
    fs.symlinkSync(first, broken);
    fs.utimesSync(first, new Date(1000), new Date(1000));
    fs.utimesSync(second, new Date(2000), new Date(2000));
    const listed = storage.listBackupPathsForTarget(path.join(dir, targetName));
    expect(listed).toEqual([second, first]);

    const existingTarget = path.join(dir, "exists.json");
    fs.writeFileSync(existingTarget, "keep");
    expect(storage.recoverBackupIfTargetMissing(existingTarget)).toBe(false);
    expect(storage.recoverBackupIfTargetMissing(path.join(dir, "none.json"))).toBe(false);

    const missingTarget = path.join(dir, "missing-target.json");
    const missingBackup = path.join(dir, makeBackupName("missing-target.json", 9));
    fs.writeFileSync(missingBackup, "restored");
    expect(storage.recoverBackupIfTargetMissing(missingTarget)).toBe(true);
    expect(fs.readFileSync(missingTarget, "utf8")).toBe("restored");

    const recoverDir = path.join(root, "recover-dir");
    fs.mkdirSync(recoverDir);
    filesInRecoverDir(recoverDir);
    storage.recoverMissingBackupsInDirectory(path.join(root, "no-recover-dir"), () => true);
    storage.recoverMissingBackupsInDirectory(recoverDir, (name) => name !== "skip.json");
    expect(fs.readFileSync(path.join(recoverDir, "restore.json"), "utf8")).toBe("backup");
    expect(fs.readFileSync(path.join(recoverDir, "keep.json"), "utf8")).toBe("current");
    expect(fs.existsSync(path.join(recoverDir, "skip.json"))).toBe(false);
    expect(fs.existsSync(path.join(recoverDir, "bad.json"))).toBe(false);

    const removable = path.join(root, "remove-target.json");
    fs.writeFileSync(removable, "t");
    fs.writeFileSync(path.join(root, makeBackupName("remove-target.json", 11)), "b");
    storage.removeBackupsForTargetBestEffort(removable);
    expect(storage.listBackupPathsForTarget(removable)).toEqual([]);
  });

  it("shouldUseWindowsRenameFallback / renameAtomicTempSync 成功", () => {
    expect(storage.shouldUseWindowsRenameFallback({ code: "EEXIST" })).toBe(false);
    expect(storage.shouldUseWindowsRenameFallback({})).toBe(false);
    const dir = path.join(root, "rename-dir");
    fs.mkdirSync(dir);
    const temp = path.join(dir, "value.tmp");
    const target = path.join(dir, "value.json");
    fs.writeFileSync(temp, "new");
    fs.writeFileSync(target, "old");
    storage.renameAtomicTempSync(temp, target);
    expect(fs.readFileSync(target, "utf8")).toBe("new");
    expect(fs.existsSync(temp)).toBe(false);
    const temp2 = path.join(dir, "value2.tmp");
    const target2 = path.join(dir, "value2.json");
    fs.writeFileSync(temp2, "fresh");
    storage.renameAtomicTempSync(temp2, target2);
    expect(fs.readFileSync(target2, "utf8")).toBe("fresh");
  });

  it("replacementMetadata / applyReplacementMetadata / atomicWriteFileSync 成功与失败", () => {
    const missing = path.join(root, "replacement-missing.json");
    expect(storage.replacementMetadata(missing)).toBeNull();

    const file = path.join(root, "replacement.json");
    fs.writeFileSync(file, "x");
    const metadata = storage.replacementMetadata(file);
    expect(metadata).not.toBeNull();
    expect(metadata?.mode).toBeGreaterThan(0);

    const fd = fs.openSync(file, "r+");
    storage.applyReplacementMetadata(fd, null);
    expect(fs.fstatSync(fd).mode & 0o777).toBe(0o600);
    const customMode = 0o640;
    storage.applyReplacementMetadata(fd, {
      mode: customMode,
      uid: process.getuid?.() ?? 0,
      gid: process.getgid?.() ?? 0,
    });
    expect(fs.fstatSync(fd).mode & 0o777).toBe(customMode);
    fs.closeSync(fd);

    const target = path.join(root, "atomic-write.json");
    storage.atomicWriteFileSync(target, "first");
    expect(fs.readFileSync(target, "utf8")).toBe("first");
    storage.atomicWriteFileSync(target, "second");
    expect(fs.readFileSync(target, "utf8")).toBe("second");

    const originalWrite = fsExtra.writeFileSync;
    fsExtra.writeFileSync = (): void => {
      throw new Error("write failed");
    };
    try {
      const failing = path.join(root, "atomic-fail.json");
      expect(() => storage.atomicWriteFileSync(failing, "x")).toThrow(/write failed/);
      expect(fs.existsSync(failing)).toBe(false);
    } finally {
      fsExtra.writeFileSync = originalWrite;
    }
  });
});

function filesInRecoverDir(dir: string): void {
  fs.writeFileSync(path.join(dir, "plain.txt"), "plain");
  fs.writeFileSync(path.join(dir, "restore.json.11.1001.ab12.bak"), "backup");
  fs.writeFileSync(path.join(dir, "keep.json"), "current");
  fs.writeFileSync(path.join(dir, "keep.json.12.1002.ab12.bak"), "backup-keep");
  fs.writeFileSync(path.join(dir, "skip.json.13.1003.ab12.bak"), "skip");
  fs.symlinkSync(path.join(dir, "keep.json"), path.join(dir, "bad.json.14.1004.ab12.bak"));
}

describe("覆盖率补充：text-storage write/read/list/delete/store", () => {
  it("writeFile / readFile（含备份恢复）/ fileExists", () => {
    expect(storage.writeFile("value.json", "payload")).toBeUndefined();
    expect(storage.readFile("value.json")).toBe("payload");
    expect(storage.fileExists("value.json")).toBe(true);
    expect(storage.fileExists("absent.json")).toBe(false);
    expect(storage.fileExists("../outside.json")).toBe(false);
    expect(() => storage.writeFile("../outside.json", "nested")).toThrow(/escapes storage root/);

    const previous = storage.maxStorageFileBytes;
    storage.maxStorageFileBytes = 4;
    try {
      expect(() => storage.writeFile("too-big.json", "12345")).toThrow(/safety limit/);
    } finally {
      storage.maxStorageFileBytes = previous;
    }

    fs.writeFileSync(path.join(root, makeBackupName("recover-read.json", 21)), "from-backup");
    expect(storage.readFile("recover-read.json")).toBe("from-backup");
    expect(storage.fileExists("recover-read.json")).toBe(true);
  });

  it("readDir 覆盖过滤、缺失目录与符号链接", () => {
    expect(storage.readDir("absent-dir")).toEqual([]);
    const dir = path.join(root, "list-dir");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, ".hidden"), "h");
    fs.writeFileSync(path.join(dir, "value.json"), "v");
    fs.writeFileSync(path.join(dir, "value.json.11.1001.ab12.bak"), "b");
    fs.writeFileSync(path.join(dir, "temp.tmp"), "t");
    fs.writeFileSync(path.join(dir, "other.txt"), "o");
    const items = storage.readDir("list-dir");
    expect(items).toContain(path.normalize(path.join("list-dir", "value.json")));
    expect(items).toContain(path.normalize(path.join("list-dir", "other.txt")));
    expect(items).not.toContain(path.normalize(path.join("list-dir", ".hidden")));
    expect(items).not.toContain(path.normalize(path.join("list-dir", "temp.tmp")));
    expect(items).not.toContain(path.normalize(path.join("list-dir", "value.json.11.1001.ab12.bak")));

    const linkDir = path.join(root, "list-link-dir");
    fs.mkdirSync(linkDir);
    fs.symlinkSync(path.join(dir, "value.json"), path.join(linkDir, "link.json"));
    expect(() => storage.readDir("list-link-dir")).toThrow(/Unsafe storage path/);
  });

  it("deleteFile 覆盖存在与仅有备份", () => {
    const file = path.join(root, "delete-me.json");
    fs.writeFileSync(file, "x");
    fs.writeFileSync(path.join(root, makeBackupName("delete-me.json", 31)), "b");
    storage.deleteFile("delete-me.json");
    expect(fs.existsSync(file)).toBe(false);
    expect(storage.listBackupPathsForTarget(file)).toEqual([]);

    fs.writeFileSync(path.join(root, makeBackupName("only-backup.json", 32)), "b");
    storage.deleteFile("only-backup.json");
    expect(storage.listBackupPathsForTarget(path.join(root, "only-backup.json"))).toEqual([]);
    expect(() => storage.deleteFile("../outside")).toThrow(/escapes storage root/);
  });

  it("store / load / list / delete 数据记录与备份", () => {
    class StoredRecord {
      a = 0;
      nested: Record<string, unknown> = {};
      items: unknown[] = [];
    }
    expect(() => storage.store("records", "bad/name", {})).toThrow(/does not conform/);
    storage.store("records", "id-1", { a: 1, nested: { x: 1 }, items: [1] });
    const loaded = storage.load("records", StoredRecord, "id-1");
    expect(loaded).not.toBeNull();
    expect(loaded?.a).toBe(1);
    expect(loaded?.nested).toEqual({ x: 1 });
    expect(loaded?.items).toEqual([1]);
    expect(storage.load("records", StoredRecord, "missing")).toBeNull();
    expect(() => storage.load("records", StoredRecord, "bad/name")).toThrow(/does not conform/);

    const previous = storage.maxStorageFileBytes;
    storage.maxStorageFileBytes = 8;
    try {
      expect(() => storage.store("records", "too-big", { a: "0123456789" })).toThrow(/Storage record/);
    } finally {
      storage.maxStorageFileBytes = previous;
    }

    const listDir = path.join(root, "list-records");
    storage.store("list-records", "alpha", { a: 1 });
    storage.store("list-records", "beta", { a: 2 });
    fs.writeFileSync(path.join(listDir, ".hidden.json"), "h");
    fs.writeFileSync(path.join(listDir, "notes.txt"), "n");
    fs.writeFileSync(path.join(listDir, "gamma.json.11.1001.ab12.bak"), "g");
    const ids = storage.list("list-records").sort();
    expect(ids).toEqual(["alpha", "beta", "gamma"]);

    expect(() => storage.delete("list-records", "bad/name")).toThrow(/does not conform/);
    storage.delete("list-records", "alpha");
    expect(fs.existsSync(path.join(listDir, "alpha.json"))).toBe(false);
    storage.delete("list-records", "alpha");
    expect(() => storage.delete("list-records", "beta")).not.toThrow();
    storage.delete("missing-dir", "whatever");
    expect(() => storage.delete("missing-dir", "bad/name")).toThrow(/does not conform/);
  });

  it("defineAttr 覆盖数组、空对象、null 与递归合并", () => {
    const target: Record<string, unknown> = {
      arr: [1],
      empty: {},
      nullValue: null,
      primitive: { old: 1 },
      keep: "x",
    };
    const source: Record<string, unknown> = {
      arr: [2],
      empty: { nested: true },
      nullValue: { nested: true },
      primitive: { old: 2 },
      keep: undefined,
      absent: 1,
    };
    const result = storage.defineAttr(target, source);
    expect(result.arr).toEqual([2]);
    expect(result.empty).toEqual({ nested: true });
    expect(result.nullValue).toEqual({ nested: true });
    expect(result.primitive).toEqual({ old: 2 });
    expect(result.keep).toBe("x");
    expect(result.absent).toBeUndefined();
  });
});
