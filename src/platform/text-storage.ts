import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_ext_0 from "./file-system.js";
import __fly_ext_1 from "path";
import type { FsExtraModule } from "../module-shapes.js";
import type * as NodeFs from "node:fs";
import type { ClockPort, RandomPort } from "@flymanager/contracts/types";

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/error-shape.js";
import __fly_dep_2 from "../shared/app-error.js";
import __fly_dep_3 from "../shared/read-bounded-descriptor.js";

const DEFAULT_MAX_STORAGE_FILE_BYTES = 67108864;
let __fly_exp_0;
let __fly_exp_1;
{
  const asRecord = __fly_dep_0.asRecord;
  const parseJsonRecord = __fly_dep_0.parseJsonRecord;
  const rawErrorCode = __fly_dep_1.rawErrorCode;
  const AppError = __fly_dep_2.AppError;
  __fly_exp_0 = undefined;
  const path = __fly_ext_1;
  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const file = __fly_dep_3;
  function assertStorageTextSize(
    json2: string,
    count: string = "Storage value",
    maxBytes: number = DEFAULT_MAX_STORAGE_FILE_BYTES
  ) {
    if (Buffer.byteLength(json2, "utf8") > maxBytes) {
      throw new AppError("TEXT_STORAGE_ERROR", count + " exceeds the " + maxBytes + "-byte safety limit");
    }
  }
  __fly_exp_0 = assertStorageTextSize;
  class Storage {
    /** 单文件读取/存储上限（字节）；实例级，不再通过模块级可变变量共享。 */
    maxStorageFileBytes: number;
    static DATA_PATH: string;
    static INDEX_PATH: string;
    static PRIVATE_FILE_MODE: number;
    static PRIVATE_DIRECTORY_MODE: number;
    static PRIVATE_EXISTING_FILE_MASK: number;
    clock: ClockPort;
    random: RandomPort;
    constructor(
      maxStorageFileBytes: number = DEFAULT_MAX_STORAGE_FILE_BYTES,
      clock: ClockPort = __fly_clock_0,
      random: RandomPort = __fly_random_0
    ) {
      this.maxStorageFileBytes = maxStorageFileBytes;
      this.clock = clock;
      this.random = random;
    }
    checkFileName(value3: string) {
      const items = ["\\", "/", ".."];
      for (const item of items) {
        if (value3.includes(item)) {
          return false;
        }
      }
      return true;
    }
    resolveSafePath(filePath: string) {
      const filePath2 = Storage.DATA_PATH;
      const filePath3 = path.resolve(filePath2, filePath);
      const targetPath = path.relative(filePath2, filePath3);
      if (targetPath === "") {
        return filePath3;
      }
      if (targetPath.startsWith("..") || path.isAbsolute(targetPath)) {
        throw new AppError("TEXT_STORAGE_ERROR", "Path " + filePath + " escapes storage root");
      }
      return filePath3;
    }
    unsafePathError() {
      return new Error("Unsafe storage path");
    }
    lstatIfPresent(targetPath2: string): NodeFs.Stats | null {
      try {
        return fsExtra.lstatSync(targetPath2);
      } catch (err) {
        if (rawErrorCode(err) === "ENOENT") {
          return null;
        }
        throw err;
      }
    }
    assertRealPathContained(targetPath3: string) {
      if (!fsExtra.existsSync(Storage.DATA_PATH) || !fsExtra.existsSync(targetPath3)) {
        return;
      }
      const stat = fsExtra.lstatSync(Storage.DATA_PATH);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw this.unsafePathError();
      }
      const relativePath = fsExtra.realpathSync.native(Storage.DATA_PATH);
      const relativePath2 = fsExtra.realpathSync.native(targetPath3);
      const targetPath4 = path.relative(relativePath, relativePath2);
      if (targetPath4.startsWith("..") || path.isAbsolute(targetPath4)) {
        throw this.unsafePathError();
      }
    }
    assertSafePathComponents(value4: string, value5: boolean = true) {
      const relativePath3 = Storage.DATA_PATH;
      const relativePath4 = value5 ? value4 : path.dirname(value4);
      const targetPath5 = path.relative(relativePath3, relativePath4);
      if (targetPath5.startsWith("..") || path.isAbsolute(targetPath5)) {
        throw this.unsafePathError();
      }
      const stat2 = this.lstatIfPresent(relativePath3);
      if (!stat2) {
        return;
      }
      if (stat2.isSymbolicLink() || !stat2.isDirectory()) {
        throw this.unsafePathError();
      }
      let filePath4 = relativePath3;
      const items2 = targetPath5 === "" ? [] : targetPath5.split(path.sep).filter(Boolean);
      for (let num = 0; num < items2.length; num++) {
        filePath4 = path.join(filePath4, items2[num]!);
        const stat3 = this.lstatIfPresent(filePath4);
        if (!stat3) {
          break;
        }
        if (stat3.isSymbolicLink()) {
          throw this.unsafePathError();
        }
        if (num < items2.length - 1 && !stat3.isDirectory()) {
          throw this.unsafePathError();
        }
      }
      this.assertRealPathContained(relativePath4);
    }
    assertSafeDirectory(value7: string) {
      this.assertSafePathComponents(value7);
      const stat4 = this.lstatIfPresent(value7);
      if (!stat4 || stat4.isSymbolicLink() || !stat4.isDirectory()) {
        throw this.unsafePathError();
      }
      this.assertRealPathContained(value7);
    }
    ensurePrivateDirectory(value8: string) {
      this.assertSafePathComponents(value8);
      fsExtra.ensureDirSync(value8, {
        mode: Storage.PRIVATE_DIRECTORY_MODE,
      });
      this.assertSafeDirectory(value8);
    }
    assertSafeRegularFile(value9: string): NodeFs.Stats {
      this.assertSafePathComponents(value9);
      const stat5 = this.lstatIfPresent(value9);
      if (!stat5 || stat5.isSymbolicLink() || !stat5.isFile() || (typeof stat5.nlink == "number" && stat5.nlink > 1)) {
        throw this.unsafePathError();
      }
      this.assertRealPathContained(value9);
      return stat5;
    }
    readSafeRegularFile(value10: string) {
      const stat6 = this.assertSafeRegularFile(value10);
      if (stat6.size > this.maxStorageFileBytes) {
        throw new AppError(
          "TEXT_STORAGE_ERROR",
          "Storage file exceeds the " + this.maxStorageFileBytes + "-byte safety limit"
        );
      }
      const flags = Number(fsExtra.constants.O_NOFOLLOW || 0);
      const handle = fsExtra.openSync(value10, fsExtra.constants.O_RDONLY | flags);
      try {
        const stat7 = fsExtra.fstatSync(handle);
        if (
          !stat7.isFile() ||
          (typeof stat7.nlink == "number" && stat7.nlink > 1) ||
          (stat6.dev !== 0 && stat7.dev !== stat6.dev) ||
          (stat6.ino !== 0 && stat7.ino !== stat6.ino) ||
          stat7.size !== stat6.size ||
          stat7.size > this.maxStorageFileBytes
        ) {
          throw this.unsafePathError();
        }
        const readBoundedFileDescriptorSync = (0, file.readBoundedFileDescriptorSync)(
          handle,
          stat7.size,
          this.maxStorageFileBytes,
          "Storage file"
        );
        const stat8 = fsExtra.fstatSync(handle);
        if (
          !stat8.isFile() ||
          (typeof stat8.nlink == "number" && stat8.nlink > 1) ||
          stat8.size !== stat7.size ||
          stat8.mtimeMs !== stat7.mtimeMs ||
          (stat7.dev !== 0 && stat8.dev !== stat7.dev) ||
          (stat7.ino !== 0 && stat8.ino !== stat7.ino)
        ) {
          throw this.unsafePathError();
        }
        return readBoundedFileDescriptorSync.toString("utf-8");
      } finally {
        fsExtra.closeSync(handle);
      }
    }
    makeAtomicTempPath(value11: string) {
      const filePath5 = path.dirname(value11);
      const basename = path.basename(value11);
      const text = process.pid + "." + this.clock.now() + "." + this.random.uuid().replace(/-/g, "");
      return path.join(filePath5, basename + "." + text + ".tmp");
    }
    openAtomicTempFileSync(count2: string): { fd: number; tmpPath: string } {
      let err42;
      for (let num2 = 0; num2 < 10; num2++) {
        const tmpPath = this.makeAtomicTempPath(count2);
        try {
          const flags2 = Number(fsExtra.constants.O_NOFOLLOW || 0);
          const flags22 = fsExtra.constants.O_WRONLY | fsExtra.constants.O_CREAT | fsExtra.constants.O_EXCL | flags2;
          const handle2 = fsExtra.openSync(tmpPath, flags22, Storage.PRIVATE_FILE_MODE);
          try {
            const stat9 = fsExtra.fstatSync(handle2);
            const stat10 = this.assertSafeRegularFile(tmpPath);
            if (
              !stat9.isFile() ||
              (typeof stat9.nlink == "number" && stat9.nlink > 1) ||
              (stat10.dev !== 0 && stat9.dev !== stat10.dev) ||
              (stat10.ino !== 0 && stat9.ino !== stat10.ino)
            ) {
              throw this.unsafePathError();
            }
            return {
              fd: handle2,
              tmpPath: tmpPath,
            };
          } catch (err2) {
            fsExtra.closeSync(handle2);
            try {
              fsExtra.unlinkSync(tmpPath);
            } catch (err3) {
              /* best-effort: 清理/回退失败不阻断存储主流程 */
            }
            throw err2;
          }
        } catch (err4) {
          if (rawErrorCode(err4) !== "EEXIST") {
            throw err4;
          }
          err42 = err4;
        }
      }
      throw err42 ?? new Error("Unable to create temporary file for " + count2);
    }
    flushFileSync(value16: number) {
      if (typeof fsExtra.fdatasyncSync != "function") {
        fsExtra.fsyncSync(value16);
      } else {
        fsExtra.fdatasyncSync(value16);
      }
    }
    fsyncDirectoryBestEffort(value17: string) {
      let openSync;
      try {
        openSync = fsExtra.openSync(value17, "r");
        fsExtra.fsyncSync(openSync);
      } catch (err5) {
        /* best-effort: 清理/回退失败不阻断存储主流程 */
      } finally {
        if (openSync !== undefined) {
          try {
            fsExtra.closeSync(openSync);
          } catch (err6) {
            /* best-effort: 清理/回退失败不阻断存储主流程 */
          }
        }
      }
    }
    makeBackupPath(count3: string) {
      return count3 + "." + process.pid + "." + this.clock.now() + "." + this.random.uuid().replace(/-/g, "") + ".bak";
    }
    getTargetNameFromBackupName(pattern: string) {
      const pattern2 = /\.\d+\.\d+\.[0-9a-f]+\.bak$/i;
      if (pattern2.test(pattern)) {
        return pattern.replace(pattern2, "");
      } else {
        return null;
      }
    }
    listBackupPathsForTarget(value20: string) {
      const dirPath = path.dirname(value20);
      if (!this.lstatIfPresent(dirPath)) {
        return [];
      }
      this.assertSafeDirectory(dirPath);
      const basename2 = path.basename(value20);
      return fsExtra
        .readdirSync(dirPath)
        .filter((item2: string) => this.getTargetNameFromBackupName(item2) === basename2)
        .map((filePath6: string) => path.join(dirPath, filePath6))
        .filter((item3: string) => {
          try {
            this.assertSafeRegularFile(item3);
            return true;
          } catch (err7) {
            return false;
          }
        })
        .sort((a: string, b: string) => this.assertSafeRegularFile(b).mtimeMs - this.assertSafeRegularFile(a).mtimeMs);
    }
    recoverBackupIfTargetMissing(value22: string) {
      if (this.lstatIfPresent(value22)) {
        this.assertSafeRegularFile(value22);
        return false;
      }
      const flag2 = this.listBackupPathsForTarget(value22)[0];
      return (
        !!flag2 &&
        (this.assertSafeRegularFile(flag2),
        this.assertSafeDirectory(path.dirname(value22)),
        fsExtra.renameSync(flag2, value22),
        this.assertSafeRegularFile(value22),
        this.fsyncDirectoryBestEffort(path.dirname(value22)),
        true)
      );
    }
    recoverMissingBackupsInDirectory(dirPath2: string, callback: (targetName: string) => boolean) {
      if (!this.lstatIfPresent(dirPath2)) {
        return;
      }
      this.assertSafeDirectory(dirPath2);
      const sorted = fsExtra
        .readdirSync(dirPath2)
        .map((filePath7: string) => {
          const targetName = this.getTargetNameFromBackupName(filePath7);
          if (targetName) {
            return {
              backupPath: path.join(dirPath2, filePath7),
              targetName: targetName,
            };
          } else {
            return null;
          }
        })
        .filter((item4): item4 is { backupPath: string; targetName: string } => item4 !== null)
        .filter(({ targetName: targetName2 }: { backupPath: string; targetName: string }) => callback(targetName2))
        .filter(({ backupPath: backupPath }: { backupPath: string; targetName: string }) => {
          try {
            this.assertSafeRegularFile(backupPath);
            return true;
          } catch (err8) {
            return false;
          }
        })
        .sort(
          (a2: { backupPath: string }, b2: { backupPath: string }) =>
            this.assertSafeRegularFile(b2.backupPath).mtimeMs - this.assertSafeRegularFile(a2.backupPath).mtimeMs
        );
      for (const { backupPath: backupPath2, targetName: targetName3 } of sorted) {
        const filePath8 = path.join(dirPath2, targetName3);
        if (this.lstatIfPresent(filePath8)) {
          this.assertSafeRegularFile(filePath8);
        } else {
          this.assertSafeRegularFile(backupPath2);
          fsExtra.renameSync(backupPath2, filePath8);
          this.assertSafeRegularFile(filePath8);
          this.fsyncDirectoryBestEffort(dirPath2);
        }
      }
    }
    removeBackupsForTargetBestEffort(value25: string) {
      for (const item5 of this.listBackupPathsForTarget(value25)) {
        try {
          fsExtra.removeSync(item5);
        } catch (item6) {
          /* best-effort: 清理/回退失败不阻断存储主流程 */
        }
      }
    }
    shouldUseWindowsRenameFallback(value26: unknown) {
      const code = rawErrorCode(value26);
      return process.platform === "win32" && (code === "EEXIST" || code === "EPERM");
    }
    renameAtomicTempSync(value28: string, targetPath6: string) {
      this.assertSafeRegularFile(value28);
      this.assertSafeDirectory(path.dirname(targetPath6));
      if (this.lstatIfPresent(targetPath6)) {
        this.assertSafeRegularFile(targetPath6);
      }
      try {
        fsExtra.renameSync(value28, targetPath6);
        return;
      } catch (err9) {
        if (!this.shouldUseWindowsRenameFallback(err9)) {
          throw err9;
        }
      }
      const targetPath7 = this.makeBackupPath(targetPath6);
      let flag = false;
      try {
        this.assertSafeRegularFile(targetPath6);
        fsExtra.renameSync(targetPath6, targetPath7);
        flag = true;
        this.assertSafeRegularFile(targetPath7);
        this.assertSafeRegularFile(value28);
        fsExtra.renameSync(value28, targetPath6);
        this.assertSafeRegularFile(targetPath6);
        try {
          fsExtra.removeSync(targetPath7);
        } catch (err10) {
          /* best-effort: 清理/回退失败不阻断存储主流程 */
        }
      } catch (err11) {
        if (flag && !fsExtra.existsSync(targetPath6) && fsExtra.existsSync(targetPath7)) {
          try {
            fsExtra.renameSync(targetPath7, targetPath6);
          } catch (err12) {
            /* best-effort: 清理/回退失败不阻断存储主流程 */
          }
        }
        throw err11;
      }
    }
    replacementMetadata(targetPath8: string) {
      if (!this.lstatIfPresent(targetPath8)) {
        return null;
      }
      this.assertSafeRegularFile(targetPath8);
      const stats = fsExtra.statSync(targetPath8);
      return {
        mode: stats.mode & Storage.PRIVATE_EXISTING_FILE_MASK,
        uid: stats.uid,
        gid: stats.gid,
      };
    }
    applyReplacementMetadata(value29: number, stat11: { mode: number; uid: number; gid: number } | null) {
      if (stat11 && process.platform !== "win32") {
        fsExtra.fchownSync(value29, stat11.uid, stat11.gid);
      }
      fsExtra.fchmodSync(value29, (stat11 == null ? undefined : stat11.mode) ?? Storage.PRIVATE_FILE_MODE);
    }
    atomicWriteFileSync(value30: string, filePath9: string) {
      this.ensurePrivateDirectory(path.dirname(value30));
      const replacementMetadata = this.replacementMetadata(value30);
      const { fd: fd, tmpPath: tmpPath2 } = this.openAtomicTempFileSync(value30);
      let value32: number | undefined = fd;
      try {
        fsExtra.writeFileSync(fd, filePath9, {
          encoding: "utf-8",
        });
        this.applyReplacementMetadata(fd, replacementMetadata);
        this.flushFileSync(fd);
        fsExtra.closeSync(fd);
        value32 = undefined;
        this.assertSafeDirectory(path.dirname(value30));
        if (this.lstatIfPresent(value30)) {
          this.assertSafeRegularFile(value30);
        }
        this.renameAtomicTempSync(tmpPath2, value30);
        this.fsyncDirectoryBestEffort(path.dirname(value30));
      } catch (err13) {
        if (value32 !== undefined) {
          try {
            fsExtra.closeSync(value32);
          } catch (err14) {
            /* best-effort: 清理/回退失败不阻断存储主流程 */
          }
        }
        try {
          if (fsExtra.existsSync(tmpPath2)) {
            fsExtra.removeSync(tmpPath2);
          }
        } catch (err15) {
          /* best-effort: 清理/回退失败不阻断存储主流程 */
        }
        throw err13;
      }
    }
    writeFile(value33: string, value34: string) {
      assertStorageTextSize(value34, undefined, this.maxStorageFileBytes);
      const safePath = this.resolveSafePath(value33);
      this.atomicWriteFileSync(safePath, value34);
    }
    readFile(value36: string) {
      const safePath2 = this.resolveSafePath(value36);
      this.recoverBackupIfTargetMissing(safePath2);
      return this.readSafeRegularFile(safePath2);
    }
    readDir(filePath10: string) {
      const dirPath3 = this.resolveSafePath(filePath10);
      if (this.lstatIfPresent(dirPath3)) {
        this.assertSafeDirectory(dirPath3);
        this.recoverMissingBackupsInDirectory(dirPath3, () => true);
        return fsExtra
          .readdirSync(dirPath3)
          .filter((item7: string) => !item7.startsWith("."))
          .filter((item8: string) => this.getTargetNameFromBackupName(item8) === null)
          .filter((item9: string) => !item9.endsWith(".tmp"))
          .filter((filePath11: string) => {
            const filePath12 = path.join(dirPath3, filePath11);
            const stat12 = this.lstatIfPresent(filePath12);
            if (!stat12 || stat12.isSymbolicLink()) {
              throw this.unsafePathError();
            }
            if (stat12.isFile() && typeof stat12.nlink == "number" && stat12.nlink > 1) {
              throw this.unsafePathError();
            }
            this.assertRealPathContained(filePath12);
            return true;
          })
          .map((filePath13: string) => path.normalize(path.join(filePath10, filePath13)));
      } else {
        return [];
      }
    }
    deleteFile(value38: string) {
      const safePath3 = this.resolveSafePath(value38);
      if (this.lstatIfPresent(safePath3)) {
        this.assertSafeRegularFile(safePath3);
        fsExtra.removeSync(safePath3);
        this.removeBackupsForTargetBestEffort(safePath3);
      } else {
        this.removeBackupsForTargetBestEffort(safePath3);
      }
    }
    fileExists(value40: string) {
      try {
        const safePath4 = this.resolveSafePath(value40);
        this.recoverBackupIfTargetMissing(safePath4);
        this.assertSafeRegularFile(safePath4);
        return true;
      } catch (err16) {
        return false;
      }
    }
    store(value42: string, count4: string, value44: unknown) {
      if (!this.checkFileName(count4)) {
        throw new AppError("TEXT_STORAGE_ERROR", "UUID " + count4 + " does not conform to specification");
      }
      const filePath14 = this.resolveSafePath(value42);
      this.ensurePrivateDirectory(filePath14);
      const filePath15 = path.join(filePath14, count4 + ".json");
      const json = JSON.stringify(value44, null, 4);
      assertStorageTextSize(json, "Storage record", this.maxStorageFileBytes);
      this.atomicWriteFileSync(filePath15, json);
    }
    defineAttr(value45: Record<string, unknown>, value46: Record<string, unknown>): Record<string, unknown> {
      for (const item10 of Object.keys(value45)) {
        const item11 = value46[item10];
        if (item11 !== undefined) {
          if (item11 instanceof Array) {
            value45[item10] = item11;
          } else {
            if (item11 instanceof Object && typeof item11 == "object") {
              const item12 = value45[item10];
              if (
                item12 === null ||
                typeof item12 != "object" ||
                item12 instanceof Array ||
                Object.keys(item12).length === 0
              ) {
                value45[item10] = item11;
              } else {
                this.defineAttr(asRecord(item12), asRecord(item11));
              }
              continue;
            }
            value45[item10] = item11;
          }
        }
      }
      return value45;
    }
    load<T extends object>(value47: string, value48: new () => T, count5: string): T | null {
      if (!this.checkFileName(count5)) {
        throw new AppError("TEXT_STORAGE_ERROR", "UUID " + count5 + " does not conform to specification");
      }
      const filePath16 = this.resolveSafePath(value47);
      this.ensurePrivateDirectory(filePath16);
      const filePath17 = path.join(filePath16, count5 + ".json");
      this.recoverBackupIfTargetMissing(filePath17);
      if (!this.lstatIfPresent(filePath17)) {
        return null;
      }
      const filePath18 = this.readSafeRegularFile(filePath17);
      const parsed = parseJsonRecord(filePath18);
      const value482 = new value48();
      return this.defineAttr(value482 as unknown as Record<string, unknown>, parsed) as unknown as T;
    }
    list(value50: string) {
      const dirPath4 = this.resolveSafePath(value50);
      this.ensurePrivateDirectory(dirPath4);
      this.recoverMissingBackupsInDirectory(dirPath4, (value51: string) => path.extname(value51) === ".json");
      const readdirSync = fsExtra.readdirSync(dirPath4);
      const array: string[] = [];
      readdirSync.forEach((filePath19: string) => {
        if (filePath19.startsWith(".")) {
          return;
        }
        if (path.extname(filePath19) !== ".json") {
          return;
        }
        const filePath20 = path.join(dirPath4, filePath19);
        this.assertSafeRegularFile(filePath20);
        array.push(path.basename(filePath19, ".json"));
      });
      return array;
    }
    delete(value52: string, count6: string) {
      if (!this.checkFileName(count6)) {
        throw new AppError("TEXT_STORAGE_ERROR", "UUID " + count6 + " does not conform to specification");
      }
      const filePath21 = this.resolveSafePath(value52);
      if (!this.lstatIfPresent(filePath21)) {
        return;
      }
      this.assertSafeDirectory(filePath21);
      const filePath22 = path.join(filePath21, count6 + ".json");
      if (this.lstatIfPresent(filePath22)) {
        this.assertSafeRegularFile(filePath22);
        fsExtra.removeSync(filePath22);
      }
      this.removeBackupsForTargetBestEffort(filePath22);
    }
  }
  Storage.DATA_PATH = path.normalize(path.join(process.cwd(), "data"));
  Storage.INDEX_PATH = path.normalize(path.join(process.cwd(), "data", "index"));
  Storage.PRIVATE_FILE_MODE = 384;
  Storage.PRIVATE_DIRECTORY_MODE = 448;
  Storage.PRIVATE_EXISTING_FILE_MASK = 416;
  __fly_exp_1 = Storage;
}
const __fly_api = {
  assertStorageTextSize: __fly_exp_0,
  default: __fly_exp_1,
};
Object.defineProperty(__fly_api, "MAX_STORAGE_FILE_BYTES", {
  enumerable: true,
  get: () => DEFAULT_MAX_STORAGE_FILE_BYTES,
});
export default __fly_api;
