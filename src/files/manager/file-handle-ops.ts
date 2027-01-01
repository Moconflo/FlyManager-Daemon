import type { Writable } from "node:stream";
/**
 * 安全句柄打开与权限操作（从 `files/manager/file-manager` 抽出的稳定打开 / 目录句柄 / chmod 底层操作）。
 *
 * 通过上下文注入 fs / path / 根路径校验与属主设置方法，保持原错误消息、校验顺序与公开方法行为不变。
 */
import type { FileHandle } from "node:fs/promises";
import type { Stats } from "node:fs";
import type { FileOwner } from "@flymanager/contracts/types";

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

interface FileHandleFsConstantsLike {
  O_NOFOLLOW?: number;
  O_RDONLY: number;
  O_WRONLY: number;
  O_CREAT: number;
  O_EXCL: number;
  O_DIRECTORY?: number;
}

interface FileHandleOpsContext {
  fs: {
    open(target: string, flags: number, mode?: number): Promise<FileHandle>;
    constants: FileHandleFsConstantsLike;
    lstat(target: string): Promise<Stats>;
    lstatSync(target: string): Stats;
    realpath(target: string): Promise<string>;
    readdirSync(target: string): string[];
    chmod(target: string, mode: number): Promise<void>;
  };
  path: {
    join(...parts: string[]): string;
  };
  platform(): string;
  check(value: string): boolean;
  checkPath(value: string): boolean;
  toAbsolutePath(value: string): string;
  isPathInsideTopPath(value: string): boolean;
  illegalAccess(): void;
  getTrustedOwner(): FileOwner | undefined;
  applyTrustedFileOwner(
    target: { chown(uid: number, gid: number): Promise<void> },
    owner: FileOwner | undefined
  ): Promise<void>;
}

import __fly_dep_0 from "../../shared/error-shape.js";
let __fly_exp_0;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;

  class FileHandleOps {
    ctx: FileHandleOpsContext;
    constructor(ctx: FileHandleOpsContext) {
      this.ctx = ctx;
    }
    assertSafeFileStat(stat: Stats): void {
      if (!stat.isFile() || stat.nlink > 1) {
        this.ctx.illegalAccess();
      }
    }
    sameFileIdentity(first: Stats, second: Stats): boolean {
      return first.dev === second.dev && first.ino === second.ino;
    }
    async assertOpenedHandleContained(handle: FileHandle): Promise<void> {
      if (this.ctx.platform() !== "linux") {
        return;
      }
      const realPath = await this.ctx.fs.realpath("/proc/self/fd/" + handle.fd);
      if (!this.ctx.isPathInsideTopPath(realPath)) {
        this.ctx.illegalAccess();
      }
    }
    async validateOpenedFile(targetPath: string, handle: FileHandle): Promise<Stats> {
      const stat = await handle.stat();
      this.assertSafeFileStat(stat);
      await this.assertOpenedHandleContained(handle);
      if (!this.ctx.isPathInsideTopPath(targetPath)) {
        this.ctx.illegalAccess();
      }
      const pathStat = await this.ctx.fs.lstat(targetPath);
      if (pathStat.isSymbolicLink()) {
        this.ctx.illegalAccess();
      }
      this.assertSafeFileStat(pathStat);
      if (!this.sameFileIdentity(stat, pathStat)) {
        this.ctx.illegalAccess();
      }
      return stat;
    }
    async openExistingFile(targetPath: string, flags: number): Promise<FileHandle> {
      if (!this.ctx.isPathInsideTopPath(targetPath)) {
        this.ctx.illegalAccess();
      }
      const noFollow = this.ctx.fs.constants.O_NOFOLLOW || 0;
      const handle = await this.ctx.fs.open(targetPath, flags | noFollow);
      try {
        await this.validateOpenedFile(targetPath, handle);
        return handle;
      } catch (err) {
        await handle.close();
        throw err;
      }
    }
    assertSafeChmodStat(stat: Stats): void {
      if (stat.isFile()) {
        this.assertSafeFileStat(stat);
      } else if (!stat.isDirectory()) {
        this.ctx.illegalAccess();
      }
    }
    async openExistingNodeForChmod(targetPath: string): Promise<FileHandle> {
      if (!this.ctx.isPathInsideTopPath(targetPath)) {
        this.ctx.illegalAccess();
      }
      const noFollow = this.ctx.fs.constants.O_NOFOLLOW || 0;
      const handle = await this.ctx.fs.open(targetPath, this.ctx.fs.constants.O_RDONLY | noFollow);
      try {
        const stat = await handle.stat();
        this.assertSafeChmodStat(stat);
        await this.assertOpenedHandleContained(handle);
        const pathStat = await this.ctx.fs.lstat(targetPath);
        if (pathStat.isSymbolicLink()) {
          this.ctx.illegalAccess();
        }
        this.assertSafeChmodStat(pathStat);
        if (!this.sameFileIdentity(stat, pathStat)) {
          this.ctx.illegalAccess();
        }
        return handle;
      } catch (err) {
        await handle.close();
        throw err;
      }
    }
    async openDirectoryForList(targetPath: string): Promise<OpenedDirectory> {
      if (!this.ctx.isPathInsideTopPath(targetPath)) {
        this.ctx.illegalAccess();
      }
      const noFollow = this.ctx.fs.constants.O_NOFOLLOW || 0;
      const directory = this.ctx.fs.constants.O_DIRECTORY || 0;
      const handle = await this.ctx.fs.open(targetPath, this.ctx.fs.constants.O_RDONLY | noFollow | directory);
      try {
        const stat = await handle.stat();
        if (!stat.isDirectory()) {
          this.ctx.illegalAccess();
        }
        await this.assertOpenedHandleContained(handle);
        const pathStat = await this.ctx.fs.lstat(targetPath);
        if (!!pathStat.isSymbolicLink() || !pathStat.isDirectory()) {
          this.ctx.illegalAccess();
        }
        if (!this.sameFileIdentity(stat, pathStat)) {
          this.ctx.illegalAccess();
        }
        return {
          handle: handle,
          stableDirectoryPath: this.ctx.platform() === "linux" ? "/proc/self/fd/" + handle.fd : targetPath,
        };
      } catch (err) {
        await handle.close();
        throw err;
      }
    }
    parseChmodMode(text: string): number {
      const trimmed = String(text).trim();
      if (!/^[0-7]{1,4}$/.test(trimmed)) {
        this.ctx.illegalAccess();
      }
      return Number.parseInt(trimmed, 8);
    }
    collectChmodTargets(targetPath: string): string[] {
      if (!this.ctx.isPathInsideTopPath(targetPath)) {
        this.ctx.illegalAccess();
      }
      const stat = this.ctx.fs.lstatSync(targetPath);
      if (stat.isSymbolicLink()) {
        this.ctx.illegalAccess();
      }
      this.assertSafeChmodStat(stat);
      if (stat.isFile()) {
        return [targetPath];
      }
      const targets: string[] = [];
      for (const item of this.ctx.fs.readdirSync(targetPath)) {
        targets.push(...this.collectChmodTargets(this.ctx.path.join(targetPath, item)));
      }
      targets.push(targetPath);
      return targets;
    }
    async chmodOpenedNode(filePath: string, mode: number): Promise<void> {
      const handle = await this.openExistingNodeForChmod(filePath);
      try {
        try {
          await handle.chmod(mode);
        } catch (err) {
          if (this.ctx.platform() !== "win32") {
            throw err;
          }
          await this.ctx.fs.chmod(filePath, mode);
        }
      } finally {
        await handle.close();
      }
    }
    async openFileForRead(value: string): Promise<OpenedFile> {
      if (!this.ctx.check(value)) {
        this.ctx.illegalAccess();
      }
      const absolutePath = this.ctx.toAbsolutePath(value);
      const handle = await this.openExistingFile(absolutePath, this.ctx.fs.constants.O_RDONLY);
      try {
        return {
          absolutePath: absolutePath,
          handle: handle,
          stats: await handle.stat(),
        };
      } catch (err) {
        await handle.close();
        throw err;
      }
    }
    async openFileForWrite(value: string, flag: boolean = true): Promise<OpenedFile> {
      if (!this.ctx.checkPath(value)) {
        this.ctx.illegalAccess();
      }
      const absolutePath = this.ctx.toAbsolutePath(value);
      let handle;
      let created = false;
      try {
        handle = await this.openExistingFile(absolutePath, this.ctx.fs.constants.O_WRONLY);
      } catch (err) {
        if (rawErrorCode(err) !== "ENOENT") {
          throw err;
        }
        const noFollow = this.ctx.fs.constants.O_NOFOLLOW || 0;
        try {
          handle = await this.ctx.fs.open(
            absolutePath,
            this.ctx.fs.constants.O_CREAT | this.ctx.fs.constants.O_EXCL | this.ctx.fs.constants.O_WRONLY | noFollow,
            420
          );
          created = true;
          try {
            await this.validateOpenedFile(absolutePath, handle);
          } catch (err2) {
            await handle.close();
            throw err2;
          }
        } catch (err3) {
          if (rawErrorCode(err3) !== "EEXIST") {
            throw err3;
          }
          handle = await this.openExistingFile(absolutePath, this.ctx.fs.constants.O_WRONLY);
        }
      }
      try {
        await this.ctx.applyTrustedFileOwner(handle, this.ctx.getTrustedOwner());
        await this.validateOpenedFile(absolutePath, handle);
        if (created) {
          await handle.chmod(420);
        }
        if (flag) {
          await handle.truncate(0);
        }
        return {
          absolutePath: absolutePath,
          handle: handle,
          stats: await handle.stat(),
        };
      } catch (err) {
        await handle.close();
        throw err;
      }
    }
    async createWriteStream(value: string): Promise<Writable> {
      return (await this.openFileForWrite(value)).handle.createWriteStream({
        autoClose: true,
      });
    }
    async openNewRegularFile(targetPath: string): Promise<FileHandle> {
      if (!this.ctx.isPathInsideTopPath(targetPath)) {
        this.ctx.illegalAccess();
      }
      const noFollow = this.ctx.fs.constants.O_NOFOLLOW || 0;
      const handle = await this.ctx.fs.open(
        targetPath,
        this.ctx.fs.constants.O_CREAT | this.ctx.fs.constants.O_EXCL | this.ctx.fs.constants.O_WRONLY | noFollow,
        420
      );
      try {
        await this.ctx.applyTrustedFileOwner(handle, this.ctx.getTrustedOwner());
        await handle.chmod(420);
        await this.validateOpenedFile(targetPath, handle);
        return handle;
      } catch (err) {
        await handle.close();
        throw err;
      }
    }
    async chmod(value: string, text: string, recursive: boolean): Promise<boolean> {
      if (!this.ctx.check(value)) {
        this.ctx.illegalAccess();
      }
      const absolutePath = this.ctx.toAbsolutePath(value);
      const mode = this.parseChmodMode(text);
      const targets = recursive ? this.collectChmodTargets(absolutePath) : [absolutePath];
      for (const target of targets) {
        await this.chmodOpenedNode(target, mode);
      }
      return true;
    }
  }
  __fly_exp_0 = FileHandleOps;
}
const __fly_api = {
  FileHandleOps: __fly_exp_0,
};
export default __fly_api;
