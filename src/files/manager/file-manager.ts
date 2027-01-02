import type { Writable } from "node:stream";
import __fly_ext_0 from "@flymanager/runtime-ports/fs";
import __fly_ext_1 from "../../platform/file-system.js";
import __fly_ext_2 from "@flymanager/runtime-ports/fs-promises";
import __fly_ext_3 from "iconv-lite";
import __fly_ext_4 from "path";
import type { FileHandle } from "node:fs/promises";
import type { Stats } from "node:fs";
import type { FileArchiveOpsLike, FileInfo, FileListResult, FileOwner } from "@flymanager/contracts/types";

/** 以只读/只写方式打开的安全文件句柄（含稳定路径与打开时快照）。 */
interface OpenedFile {
  absolutePath: string;
  handle: FileHandle;
  stats: Stats;
}

/** 以 O_DIRECTORY 打开的安全目录句柄。 */
interface OpenedDirectory {
  handle: FileHandle;
  stableDirectoryPath: string;
}

/** `files/manager/file-forbidden-ops` 对外方法面。 */
interface FileForbiddenOpsLike {
  isAbsolutePathForbidden(value: string): boolean;
  assertEditablePath(value: string): void;
  assertTransferablePath(value: string): void;
  assertTransferableTree(targetPath: string): void;
}

/** `files/manager/file-delete-ops` 对外方法面。 */
interface FileDeleteOpsLike {
  deleteStableTarget(value: string): Promise<void>;
  deleteLegacyTarget(targetPath: string, flag: boolean): Promise<void>;
  deleteRegularFileWithPolicy(value: string, flag: boolean): Promise<boolean>;
  deleteRegularFile(value: string): Promise<boolean>;
  deleteWithPolicy(value: string, flag: boolean): Promise<boolean>;
  delete(value: string): Promise<boolean>;
  deleteWithStoppedInstanceLease(value: string): Promise<boolean>;
}

/** `files/manager/file-handle-ops` 对外方法面。 */
interface FileHandleOpsLike {
  assertSafeFileStat(stat: Stats): void;
  sameFileIdentity(first: Stats, second: Stats): boolean;
  assertOpenedHandleContained(handle: FileHandle): Promise<void>;
  validateOpenedFile(targetPath: string, handle: FileHandle): Promise<Stats>;
  openExistingFile(targetPath: string, flags: number): Promise<FileHandle>;
  assertSafeChmodStat(stat: Stats): void;
  openExistingNodeForChmod(targetPath: string): Promise<FileHandle>;
  openDirectoryForList(targetPath: string): Promise<OpenedDirectory>;
  parseChmodMode(text: string): number;
  collectChmodTargets(targetPath: string): string[];
  chmodOpenedNode(filePath: string, mode: number): Promise<void>;
  openFileForRead(value: string): Promise<OpenedFile>;
  openFileForWrite(value: string, flag?: boolean): Promise<OpenedFile>;
  createWriteStream(value: string): Promise<Writable>;
  openNewRegularFile(targetPath: string): Promise<FileHandle>;
  chmod(value: string, text: string, recursive: boolean): Promise<boolean>;
}

import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import __fly_dep_0 from "../../shared/error-shape.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../archive/archive-codec.js";
import __fly_dep_4 from "../../platform/i18next-translate.js";
import __fly_dep_5 from "./check-name-clear.js";
import __fly_dep_6 from "../../shared/safe-remove.js";
import __fly_dep_7 from "./resolve-owner-apply.js";
import __fly_dep_8 from "../../shared/handle-read-bounded.js";
import __fly_dep_9 from "./remove-stable-no.js";
import __fly_dep_10 from "./file-path-guard.js";
import __fly_dep_11 from "./file-archive-ops.js";
import __fly_dep_12 from "./file-forbidden-ops.js";
import __fly_dep_13 from "./file-delete-ops.js";
import __fly_dep_14 from "./file-handle-ops.js";

const DEFAULT_MAX_EDIT_SIZE = 5242880;
let __fly_exp_0;
let __fly_exp_1;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;

  const AppError = __fly_dep_1.AppError;
  const fsExtra = __fly_ext_1;
  const fs = __fly_ext_0;
  const fsPromises = __fly_ext_2;
  const iconvLite = __fly_ext_3;
  const path = __fly_ext_4;
  const archive = __fly_dep_2;
  const i18n = __fly_dep_4;
  const fileNames = __fly_dep_5;
  const safeRemove = __fly_dep_6;
  const instanceOwner = __fly_dep_7;
  const boundedFile = __fly_dep_8;
  const fileRemoval = __fly_dep_9;
  const pathGuard = __fly_dep_10;
  const fileArchiveOpsModule = __fly_dep_11;
  const fileForbiddenOpsModule = __fly_dep_12;
  const fileDeleteOpsModule = __fly_dep_13;
  const fileHandleOpsModule = __fly_dep_14;
  const t = (0, i18n.$t)("TXT_CODE_system_file.illegalAccess");
  __fly_exp_0 = 420;
  const dmn07CopyDestinationAlreadyExists = "DMN-07: copy destination already exists";
  class FileManager {
    static DANGEROUS_REAL_PREFIXES: string[];
    /** 文件管理根目录（绝对路径）。 */
    topPath: string;
    /** 文本读写编码（iconv-lite）；构造时若为空会按语言补默认值。 */
    fileCode: string | undefined;
    /** 是否全局实例（决定权限/越权检查策略）。 */
    isGlobalInstance: boolean;
    /** 受信任的文件属主（由上层传入，见 files/manager/resolve-owner-apply）。 */
    trustedOwner: FileOwner | undefined;
    /** 当前工作目录（相对根目录，"." 表示根）。 */
    cwd: string;
    /** 禁止下载的文件名/路径规则。 */
    forbiddenDownloadFiles: string[];
    /** 单文件读写上限（字节）；实例级，不再通过模块级可变变量共享。 */
    maxEditSize: number;
    archiveOps: FileArchiveOpsLike;
    forbiddenOps: FileForbiddenOpsLike;
    deleteOps: FileDeleteOpsLike;
    handleOps: FileHandleOpsLike;
    constructor(
      topPath = "",
      fileCode?: string,
      isGlobalInstance = false,
      trustedOwner?: FileOwner,
      globalConfigurationArg?: GlobalConfigurationInstance
    ) {
      const globalConfiguration = globalConfigurationArg;
      if (!globalConfiguration)
        throw new AppError("SERVICE_NOT_CONFIGURED", "[files/manager/file-manager] globalConfiguration is required");
      this.topPath = topPath;
      this.fileCode = fileCode;
      this.isGlobalInstance = isGlobalInstance;
      this.trustedOwner = trustedOwner;
      this.maxEditSize = DEFAULT_MAX_EDIT_SIZE;
      this.cwd = ".";
      this.forbiddenDownloadFiles = [];
      if (path.isAbsolute(topPath)) {
        this.topPath = path.normalize(topPath);
      } else {
        this.topPath = path.normalize(path.join(process.cwd(), topPath));
      }
      if (!fileCode) {
        this.fileCode = "utf-8";
        if (i18n.i18next.language === "zh_cn") {
          this.fileCode = "gbk";
        }
      }
      this.archiveOps = new fileArchiveOpsModule.FileArchiveOps({
        fs: {
          existsSync: (target) => fsExtra.existsSync(target),
          statSync: (target) => fsExtra.statSync(target),
          readdirSync: (target) => fsExtra.readdirSync(target),
          lstatSync: (target) => fsExtra.lstatSync(target),
        },
        path: {
          join: (...parts) => path.join(...parts),
          basename: (target) => path.basename(target),
        },
        archive: {
          decompress: (target, dest, options, owner) =>
            archive.decompress(
              target,
              dest,
              typeof options === "string" ? options : undefined,
              owner,
              globalConfiguration
            ),
          compress: (target, itemList, encoding, options) =>
            archive.compress(target, itemList, encoding, options, globalConfiguration),
        },
        getMaxZipFileSize: () => globalConfiguration.config.maxZipFileSize,
        translate: (key, options) => i18n.$t(key, options),
        check: (value) => this.check(value),
        checkPath: (value) => this.checkPath(value),
        toAbsolutePath: (value) => this.toAbsolutePath(value),
        assertSafeTree: (targetPath) => this.assertSafeTree(targetPath),
        isAbsolutePathForbidden: (value) => this.isAbsolutePathForbidden(value),
        getFileCode: () => this.fileCode,
        getTrustedOwner: () => this.trustedOwner,
      });
      this.forbiddenOps = new fileForbiddenOpsModule.FileForbiddenOps({
        fs: {
          lstatSync: (target) => fsExtra.lstatSync(target),
          readdirSync: (target) => fsExtra.readdirSync(target),
        },
        path: {
          basename: (target) => path.basename(target),
          join: (...parts) => path.join(...parts),
        },
        getForbiddenFiles: () => this.forbiddenDownloadFiles,
      });
      this.deleteOps = new fileDeleteOpsModule.FileDeleteOps({
        fs: { unlink: (target) => fsExtra.unlink(target) },
        path: {
          dirname: (target) => path.dirname(target),
          basename: (target) => path.basename(target),
        },
        isRegularFile: (value) => this.isRegularFile(value),
        check: (value) => this.check(value),
        toAbsolutePath: (value) => this.toAbsolutePath(value),
        illegalAccess: () => this.illegalAccess(),
        deletePlatform: () => this.deletePlatform(),
        openDirectoryForList: (targetPath) => this.openDirectoryForList(targetPath),
        removeStableEntryNoFollow: (parent, name) => (0, fileRemoval.removeStableEntryNoFollow)(parent, name),
        safeRemove: (target) => (0, safeRemove.safeRemove)(target),
      });
      this.handleOps = new fileHandleOpsModule.FileHandleOps({
        fs: {
          open: (target, flags, mode) => fsPromises.open(target, flags, mode),
          constants: fs.constants,
          lstat: (target) => fsExtra.lstat(target),
          lstatSync: (target) => fsExtra.lstatSync(target),
          realpath: (target) => fsExtra.realpath(target),
          readdirSync: (target) => fsExtra.readdirSync(target),
          chmod: (target, mode) => fsExtra.chmod(target, mode),
        },
        path: { join: (...parts) => path.join(...parts) },
        platform: () => process.platform,
        check: (value) => this.check(value),
        checkPath: (value) => this.checkPath(value),
        toAbsolutePath: (value) => this.toAbsolutePath(value),
        isPathInsideTopPath: (value) => this.isPathInsideTopPath(value),
        illegalAccess: () => this.illegalAccess(),
        getTrustedOwner: () => this.trustedOwner,
        applyTrustedFileOwner: (target, owner) => (0, instanceOwner.applyTrustedFileOwner)(target, owner),
      });
    }
    isRootTopRath() {
      return this.topPath === "/" || this.topPath === "\\";
    }
    illegalAccess(): never {
      throw new AppError("FILE_MANAGER_ERROR", t);
    }
    relationEscapesRoot(targetPath: string): boolean {
      return path.isAbsolute(targetPath) || targetPath === ".." || targetPath.startsWith(".." + path.sep);
    }
    pathContainsSymbolicLink(filePath: string): boolean {
      const filePath2 = path.resolve(filePath);
      const filePath3 = path.resolve(this.topPath);
      const relativePath = this.isRootTopRath() ? path.parse(filePath2).root : filePath3;
      const relative = path.relative(relativePath, filePath2);
      if (this.relationEscapesRoot(relative)) {
        return true;
      }
      let filePath4 = relativePath;
      for (const item of relative.split(path.sep).filter(Boolean)) {
        filePath4 = path.join(filePath4, item);
        try {
          if (fsExtra.lstatSync(filePath4).isSymbolicLink()) {
            return true;
          }
        } catch (item2) {
          return rawErrorCode(item2) !== "ENOENT";
        }
      }
      return false;
    }
    assertSafeFileStat(stat: Stats): void {
      this.handleOps.assertSafeFileStat(stat);
    }
    assertSafeTree(targetPath2: string): void {
      if (!this.isPathInsideTopPath(targetPath2)) {
        this.illegalAccess();
      }
      const stat2 = fsExtra.lstatSync(targetPath2);
      if (stat2.isSymbolicLink()) {
        this.illegalAccess();
      }
      if (stat2.isFile()) {
        this.assertSafeFileStat(stat2);
      } else {
        if (!stat2.isDirectory()) {
          this.illegalAccess();
        }
        for (const item3 of fsExtra.readdirSync(targetPath2)) {
          this.assertSafeTree(path.join(targetPath2, item3));
        }
      }
    }
    sameFileIdentity(first: Stats, second: Stats): boolean {
      return this.handleOps.sameFileIdentity(first, second);
    }
    async assertOpenedHandleContained(handle: FileHandle): Promise<void> {
      await this.handleOps.assertOpenedHandleContained(handle);
    }
    async validateOpenedFile(targetPath: string, handle: FileHandle): Promise<Stats> {
      return await this.handleOps.validateOpenedFile(targetPath, handle);
    }
    async openExistingFile(targetPath: string, flags: number): Promise<FileHandle> {
      return await this.handleOps.openExistingFile(targetPath, flags);
    }
    assertSafeChmodStat(stat: Stats): void {
      this.handleOps.assertSafeChmodStat(stat);
    }
    async openExistingNodeForChmod(targetPath: string): Promise<FileHandle> {
      return await this.handleOps.openExistingNodeForChmod(targetPath);
    }
    async openDirectoryForList(targetPath: string): Promise<OpenedDirectory> {
      return await this.handleOps.openDirectoryForList(targetPath);
    }
    parseChmodMode(text: string): number {
      return this.handleOps.parseChmodMode(text);
    }
    collectChmodTargets(targetPath: string): string[] {
      return this.handleOps.collectChmodTargets(targetPath);
    }
    async chmodOpenedNode(filePath: string, mode: number): Promise<void> {
      await this.handleOps.chmodOpenedNode(filePath, mode);
    }
    async openFileForRead(value: string): Promise<OpenedFile> {
      return await this.handleOps.openFileForRead(value);
    }
    async openFileForWrite(value: string, flag: boolean = true): Promise<OpenedFile> {
      return await this.handleOps.openFileForWrite(value, flag);
    }
    async createWriteStream(value: string): Promise<Writable> {
      return await this.handleOps.createWriteStream(value);
    }
    safeRealPath(filePath7: string): string {
      return pathGuard.safeRealPath(this, filePath7);
    }
    isDangerousRealPath(value7: string): boolean {
      return pathGuard.isDangerousRealPath(FileManager.DANGEROUS_REAL_PREFIXES, value7);
    }
    isPathInsideTopPath(filePath10: string): boolean {
      return pathGuard.isPathInsideTopPath(this, FileManager.DANGEROUS_REAL_PREFIXES, filePath10);
    }
    toAbsolutePath(filePath14: string = ""): string {
      return pathGuard.toAbsolutePath(this, FileManager.DANGEROUS_REAL_PREFIXES, filePath14);
    }
    checkPath(value11: string): boolean {
      try {
        const targetPath9 = this.toAbsolutePath(value11);
        return this.isPathInsideTopPath(targetPath9);
      } catch (err11) {
        return false;
      }
    }
    check(value12: string): boolean {
      try {
        if (!this.checkPath(value12)) {
          return false;
        }
        const stat13 = fsExtra.lstatSync(this.toAbsolutePath(value12));
        return !stat13.isSymbolicLink() && (!stat13.isFile() || !(stat13.nlink > 1));
      } catch (err12) {
        return false;
      }
    }
    cd(value13: string): void {
      if (!this.check(value13)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      this.cwd = (0, fileNames.normalizedJoin)(this.cwd, value13);
    }
    static isFileForbidden(pattern: string, value: string, items: string[]): boolean {
      return fileForbiddenOpsModule.FileForbiddenOps.isFileForbidden(pattern, value, items);
    }
    isAbsolutePathForbidden(value: string): boolean {
      return this.forbiddenOps.isAbsolutePathForbidden(value);
    }
    assertEditablePath(value: string): void {
      this.forbiddenOps.assertEditablePath(value);
    }
    assertTransferablePath(value: string): void {
      this.forbiddenOps.assertTransferablePath(value);
    }
    assertTransferableTree(targetPath: string): void {
      this.forbiddenOps.assertTransferableTree(targetPath);
    }
    async openNewRegularFile(targetPath: string): Promise<FileHandle> {
      return await this.handleOps.openNewRegularFile(targetPath);
    }
    async copyRegularFile(value20: string, value21: string): Promise<boolean> {
      const openFileForRead = await this.openFileForRead(value20);
      let filePath17;
      try {
        this.assertTransferablePath(openFileForRead.absolutePath);
        const filePath18 = this.toAbsolutePath(value21);
        try {
          filePath17 = await this.openNewRegularFile(filePath18);
        } catch (err14) {
          if (rawErrorCode(err14) === "EEXIST") {
            this.copyDestinationAlreadyExists();
          }
          throw err14;
        }
        const bufferBuffer = Buffer.allocUnsafe(65536);
        let num = 0;
        while (true) {
          const { bytesRead: bytesRead } = await openFileForRead.handle.read(bufferBuffer, 0, bufferBuffer.length, num);
          if (bytesRead === 0) {
            break;
          }
          let num2 = 0;
          while (num2 < bytesRead) {
            const filePath17Written = await filePath17.write(bufferBuffer, num2, bytesRead - num2, num + num2);
            if (filePath17Written.bytesWritten <= 0) {
              throw new AppError("FILE_MANAGER_ERROR", "DMN-07: copy destination stopped accepting data");
            }
            num2 += filePath17Written.bytesWritten;
          }
          num += bytesRead;
        }
        await filePath17.chmod(openFileForRead.stats.mode & 511);
        await this.validateOpenedFile(filePath18, filePath17);
        return true;
      } finally {
        await (filePath17 == null ? undefined : filePath17.close());
        await openFileForRead.handle.close();
      }
    }
    copyDestinationAlreadyExists() {
      throw new AppError("FILE_MANAGER_ERROR", dmn07CopyDestinationAlreadyExists);
    }
    isCopyDestinationAlreadyExists(value23: unknown): boolean {
      return (
        rawErrorCode(value23) === "EEXIST" ||
        (value23 instanceof Error && value23.message === dmn07CopyDestinationAlreadyExists)
      );
    }
    duplicateCopyTarget(filePath19: string, count: number): string {
      const parsed = path.parse(filePath19);
      const count2 = count === 1 ? " (copy)" : " (copy " + count + ")";
      return path.join(parsed.dir, "" + parsed.name + count2 + parsed.ext);
    }
    async readEditableFile(value26: string, value27: string = this.fileCode || "utf-8"): Promise<string> {
      const openFileForRead2 = await this.openFileForRead(value26);
      try {
        this.assertEditablePath(openFileForRead2.absolutePath);
        if (openFileForRead2.stats.size > this.maxEditSize) {
          throw new AppError("FILE_MANAGER_ERROR", (0, i18n.$t)("TXT_CODE_system_file.execLimit"));
        }
        const boundedFileHandle = await (0, boundedFile.readBoundedFileHandle)(
          openFileForRead2.handle,
          openFileForRead2.stats.size,
          this.maxEditSize,
          "Editable file"
        );
        const stat14 = await openFileForRead2.handle.stat();
        if (
          !stat14.isFile() ||
          stat14.nlink > 1 ||
          stat14.size !== openFileForRead2.stats.size ||
          stat14.mtimeMs !== openFileForRead2.stats.mtimeMs ||
          !this.sameFileIdentity(openFileForRead2.stats, stat14)
        ) {
          this.illegalAccess();
        }
        return iconvLite.decode(boundedFileHandle, value27);
      } finally {
        await openFileForRead2.handle.close();
      }
    }
    async writeEditableFile(
      value28: string,
      value29: string,
      value30: string = this.fileCode || "utf-8"
    ): Promise<void> {
      if (!this.check(value28)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      const toAbsolutePath = this.toAbsolutePath(value28);
      this.assertEditablePath(toAbsolutePath);
      const encode = iconvLite.encode(value29, value30);
      if (encode.length > this.maxEditSize) {
        throw new AppError("FILE_MANAGER_ERROR", (0, i18n.$t)("TXT_CODE_system_file.execLimit"));
      }
      const openFileForWrite = await this.openFileForWrite(value28);
      try {
        await openFileForWrite.handle.writeFile(encode);
      } finally {
        await openFileForWrite.handle.close();
      }
    }
    async list(page: number, pageSize = 40, text2?: string): Promise<FileListResult> {
      if (pageSize > 100 || pageSize <= 0 || page < 0) {
        throw new AppError("FILE_MANAGER_ERROR", "Beyond the value limit");
      }
      const absolutePath3 = this.toAbsolutePath();
      const openDirectoryForList = await this.openDirectoryForList(absolutePath3);
      try {
        const mapped = (
          await fsExtra.readdir(openDirectoryForList.stableDirectoryPath, {
            withFileTypes: true,
          })
        )
          .filter((item11: { name: string }) => !text2 || item11.name.toLowerCase().includes(text2.toLowerCase()))
          .map(async (stat15: { name: string; isFile(): boolean }) => {
            let mode;
            try {
              const toAbsolutePath2 = this.toAbsolutePath(stat15.name);
              const filePath20 = path.join(openDirectoryForList.stableDirectoryPath, stat15.name);
              let stat16;
              try {
                stat16 = await fsExtra.lstat(filePath20);
              } catch (err15) {
                return null;
              }
              if (
                stat16.isSymbolicLink() ||
                (stat16.isFile() && stat16.nlink > 1) ||
                (!stat16.isFile() && !stat16.isDirectory())
              ) {
                return {
                  name: stat15.name,
                  size: 0,
                  time: new Date().toString(),
                  mode: 0,
                  type: stat15.isFile() ? 1 : 0,
                  downloadable: false,
                };
              }
              const parseInt2 = parseInt(
                String(
                  parseInt(
                    String((mode = stat16.mode) === null || mode === undefined ? undefined : mode.toString(8)),
                    10
                  )
                ).slice(-3)
              );
              const downloadable = !this.isAbsolutePathForbidden(toAbsolutePath2);
              return {
                name: stat15.name,
                size: stat16.isFile() ? stat16.size : 0,
                time: stat16.atime.toString(),
                mode: parseInt2,
                type: stat16.isFile() ? 1 : 0,
                downloadable: downloadable,
              };
            } catch (err16) {
              return null;
            }
          });
        const items6 = (await Promise.all(mapped)).filter((item12): item12 is FileInfo => item12 !== null);
        items6.sort((a, b) => (a.type !== b.type ? a.type - b.type : a.name.localeCompare(b.name)));
        const total = items6.length;
        const pageSize2 = page * pageSize;
        const pageSize3 = pageSize2 + pageSize;
        return {
          items: items6.slice(pageSize2, pageSize3),
          page: page,
          pageSize: pageSize,
          total: total,
          absolutePath: absolutePath3,
        };
      } finally {
        await openDirectoryForList.handle.close();
      }
    }
    async chmod(value: string, text: string, recursive: boolean): Promise<boolean> {
      return await this.handleOps.chmod(value, text, recursive);
    }
    async readFile(value44: string): Promise<string> {
      const openFileForRead3 = await this.openFileForRead(value44);
      try {
        if (openFileForRead3.stats.size > this.maxEditSize) {
          throw new AppError("FILE_MANAGER_ERROR", (0, i18n.$t)("TXT_CODE_system_file.execLimit"));
        }
        const boundedFileHandle2 = await (0, boundedFile.readBoundedFileHandle)(
          openFileForRead3.handle,
          openFileForRead3.stats.size,
          this.maxEditSize,
          "Managed text file"
        );
        const stat17 = await openFileForRead3.handle.stat();
        if (
          !stat17.isFile() ||
          stat17.nlink > 1 ||
          stat17.size !== openFileForRead3.stats.size ||
          stat17.mtimeMs !== openFileForRead3.stats.mtimeMs ||
          !this.sameFileIdentity(openFileForRead3.stats, stat17)
        ) {
          this.illegalAccess();
        }
        return iconvLite.decode(boundedFileHandle2, this.fileCode || "utf-8");
      } finally {
        await openFileForRead3.handle.close();
      }
    }
    async writeFile(value45: string, value46: string): Promise<void> {
      if (!this.check(value45)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      const encode2 = iconvLite.encode(value46, this.fileCode || "utf-8");
      if (encode2.length > this.maxEditSize) {
        throw new AppError("FILE_MANAGER_ERROR", (0, i18n.$t)("TXT_CODE_system_file.execLimit"));
      }
      const openFileForWrite2 = await this.openFileForWrite(value45);
      try {
        await openFileForWrite2.handle.writeFile(encode2);
      } finally {
        await openFileForWrite2.handle.close();
      }
    }
    async newFile(value48: string): Promise<void> {
      const openFileForWrite3 = await this.openFileForWrite(value48, false);
      try {
        await this.validateOpenedFile(openFileForWrite3.absolutePath, openFileForWrite3.handle);
      } finally {
        await openFileForWrite3.handle.close();
      }
    }
    async copy(value49: string, value50: string): Promise<boolean> {
      if (!this.checkPath(value50) || !this.check(value49)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      const targetPath12 = this.toAbsolutePath(value49);
      const targetPath13 = this.toAbsolutePath(value50);
      const stat18 = fsExtra.lstatSync(targetPath12);
      if (stat18.isSymbolicLink()) {
        this.illegalAccess();
      }
      if (stat18.isFile()) {
        return await this.copyRegularFile(value49, value50);
      }
      if (!stat18.isDirectory()) {
        this.illegalAccess();
      }
      this.assertSafeTree(targetPath12);
      this.assertTransferableTree(targetPath12);
      if (fsExtra.existsSync(targetPath13)) {
        this.copyDestinationAlreadyExists();
      }
      try {
        await fsExtra.copy(targetPath12, targetPath13, {
          overwrite: false,
          errorOnExist: true,
          dereference: false,
        });
      } catch (err17) {
        if (this.isCopyDestinationAlreadyExists(err17)) {
          this.copyDestinationAlreadyExists();
        }
        throw err17;
      }
      this.assertSafeTree(targetPath13);
      return true;
    }
    async copyForPaste(value51: string, value52: string): Promise<string> {
      for (let num3 = 0; num3 < 1000; num3 += 1) {
        const duplicateCopyTarget = num3 === 0 ? value52 : this.duplicateCopyTarget(value52, num3);
        try {
          await this.copy(value51, duplicateCopyTarget);
          return duplicateCopyTarget;
        } catch (err18) {
          if (!this.isCopyDestinationAlreadyExists(err18)) {
            throw err18;
          }
        }
      }
      throw new AppError("FILE_MANAGER_ERROR", "DMN-07: unable to allocate a unique copy destination");
    }
    async mkdir(value54: string): Promise<void> {
      if (!this.checkPath(value54)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      const dirPath = this.toAbsolutePath(value54);
      if (
        (await fsExtra.mkdir(dirPath, {
          recursive: true,
          mode: 511,
        })) === undefined
      ) {
        return;
      }
      try {
        await fsExtra.chmod(dirPath, 493);
      } catch (err19) {
        /* best-effort: 清理/探测失败不阻断文件主流程 */
      }
      if (!this.trustedOwner) {
        return;
      }
      const openExistingNodeForChmod2 = await this.openExistingNodeForChmod(dirPath);
      try {
        await (0, instanceOwner.applyTrustedFileOwner)(openExistingNodeForChmod2, this.trustedOwner);
      } finally {
        await openExistingNodeForChmod2.close();
      }
    }
    isRegularFile(value55: string): boolean {
      if (!this.check(value55)) {
        return false;
      }
      const stat19 = fsExtra.lstatSync(this.toAbsolutePath(value55));
      return !stat19.isSymbolicLink() && stat19.isFile() && stat19.nlink === 1;
    }
    deletePlatform() {
      return process.platform;
    }
    async deleteStableTarget(value: string): Promise<void> {
      await this.deleteOps.deleteStableTarget(value);
    }
    async deleteLegacyTarget(targetPath: string, flag: boolean): Promise<void> {
      await this.deleteOps.deleteLegacyTarget(targetPath, flag);
    }
    async deleteRegularFileWithPolicy(value: string, flag: boolean): Promise<boolean> {
      return await this.deleteOps.deleteRegularFileWithPolicy(value, flag);
    }
    async deleteRegularFile(value: string): Promise<boolean> {
      return await this.deleteOps.deleteRegularFile(value);
    }
    async deleteWithPolicy(value: string, flag: boolean): Promise<boolean> {
      return await this.deleteOps.deleteWithPolicy(value, flag);
    }
    async delete(value: string): Promise<boolean> {
      return await this.deleteOps.delete(value);
    }
    async deleteWithStoppedInstanceLease(value: string): Promise<boolean> {
      return await this.deleteOps.deleteWithStoppedInstanceLease(value);
    }
    async move(value67: string, targetPath15: string): Promise<void> {
      if (!this.check(value67)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      if (!this.checkPath(targetPath15)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      const targetPath16 = this.toAbsolutePath(value67);
      targetPath15 = this.toAbsolutePath(targetPath15);
      this.assertSafeTree(targetPath16);
      this.assertTransferableTree(targetPath16);
      if (fsExtra.existsSync(targetPath15)) {
        this.assertSafeTree(targetPath15);
      }
      await fsExtra.move(targetPath16, targetPath15);
      this.assertSafeTree(targetPath15);
    }
    zipFileCheck(targetPath17: string): void {
      this.archiveOps.zipFileCheck(targetPath17);
    }
    async unzip(value68: string, value69: string, value70?: string): Promise<unknown> {
      return await this.archiveOps.unzip(value68, value69, value70);
    }
    async zip(value71: string, value72: string[], value73?: string): Promise<unknown> {
      return await this.archiveOps.zip(value71, value72, value73);
    }
    async edit(value75: string, value76?: string): Promise<unknown> {
      if (!this.check(value75)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      if (value76 || typeof value76 == "string") {
        return await this.writeEditableFile(value75, value76);
      } else {
        return await this.readEditableFile(value75);
      }
    }
    rename(value77: string, value78: string): void {
      if (!this.check(value77)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      if (!this.checkPath(value78)) {
        throw new AppError("FILE_MANAGER_ERROR", t);
      }
      const targetPath21 = this.toAbsolutePath(value77);
      const targetPath22 = this.toAbsolutePath(value78);
      this.assertSafeTree(targetPath21);
      this.assertTransferableTree(targetPath21);
      if (fsExtra.existsSync(targetPath22)) {
        this.assertSafeTree(targetPath22);
      }
      if (this.isAbsolutePathForbidden(targetPath21)) {
        throw new AppError("FILE_MANAGER_ERROR", "此文件被禁止重命名");
      }
      fsExtra.renameSync(targetPath21, targetPath22);
      this.assertSafeTree(targetPath22);
    }
    static checkFileName(flag4: string): boolean {
      if (!flag4) {
        return false;
      }
      const items4 = ["/", "\\", "|", "?", "*", ">", "<", ";", '"'];
      for (const item21 of items4) {
        if (flag4.includes(item21)) {
          return false;
        }
      }
      return true;
    }
  }
  FileManager.DANGEROUS_REAL_PREFIXES = ["/proc", "/sys", "/dev"];
  __fly_exp_1 = FileManager;
}
const __fly_api = {
  DEFAULT_MANAGED_FILE_MODE: __fly_exp_0,
  default: __fly_exp_1,
};
Object.defineProperty(__fly_api, "MAX_EDIT_SIZE", {
  enumerable: true,
  get: () => DEFAULT_MAX_EDIT_SIZE,
});
export default __fly_api;
