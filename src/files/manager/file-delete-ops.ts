/**
 * 文件删除操作（从 `files/manager/file-manager` 抽出的稳定句柄删除 / 平台兼容删除 / 策略入口）。
 *
 * 通过上下文注入 fs / path 与安全校验、稳定目录句柄方法，保持原错误消息、平台分支与公开方法行为不变。
 */

interface FileDeleteFsLike {
  unlink(target: string): Promise<void>;
}

interface FileDeletePathLike {
  dirname(target: string): string;
  basename(target: string): string;
}

interface FileDeleteOpenedDirectoryLike {
  handle: {
    fd: number;
    close(): Promise<void>;
  };
  stableDirectoryPath: string;
}

interface FileDeleteOpsContext {
  fs: FileDeleteFsLike;
  path: FileDeletePathLike;
  isRegularFile(value: string): boolean;
  check(value: string): boolean;
  toAbsolutePath(value: string): string;
  illegalAccess(): void;
  deletePlatform(): string;
  openDirectoryForList(targetPath: string): Promise<FileDeleteOpenedDirectoryLike>;
  removeStableEntryNoFollow(parent: { fd: number; stableDirectoryPath: string }, name: string): Promise<void>;
  safeRemove(target: string): Promise<void>;
}

import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  class FileDeleteOps {
    ctx: FileDeleteOpsContext;
    constructor(ctx: FileDeleteOpsContext) {
      this.ctx = ctx;
    }
    async deleteStableTarget(value: string): Promise<void> {
      if (this.ctx.deletePlatform() !== "linux") {
        throw new AppError(
          "FILE_DELETE_OPS_ERROR",
          "DMN-07: managed file deletion requires Linux stable directory handles"
        );
      }
      const openedDirectory = await this.ctx.openDirectoryForList(this.ctx.path.dirname(value));
      try {
        await this.ctx.removeStableEntryNoFollow(
          {
            fd: openedDirectory.handle.fd,
            stableDirectoryPath: openedDirectory.stableDirectoryPath,
          },
          this.ctx.path.basename(value)
        );
      } finally {
        await openedDirectory.handle.close();
      }
    }
    async deleteLegacyTarget(targetPath: string, flag: boolean): Promise<void> {
      if (flag) {
        await this.ctx.fs.unlink(targetPath);
      } else {
        await this.ctx.safeRemove(targetPath);
      }
    }
    async deleteRegularFileWithPolicy(value: string, flag: boolean): Promise<boolean> {
      if (!this.ctx.isRegularFile(value)) {
        this.ctx.illegalAccess();
      }
      const absolutePath = this.ctx.toAbsolutePath(value);
      if (this.ctx.deletePlatform() === "linux") {
        await this.deleteStableTarget(absolutePath);
      } else {
        // 非 Linux：flag=false（普通 delete）用 safeRemove；flag=true（停止实例租约）允许 unlink。
        await this.deleteLegacyTarget(absolutePath, flag);
      }
      return true;
    }
    async deleteRegularFile(value: string): Promise<boolean> {
      return await this.deleteRegularFileWithPolicy(value, false);
    }
    async deleteWithPolicy(value: string, flag: boolean): Promise<boolean> {
      if (this.ctx.isRegularFile(value)) {
        return await this.deleteRegularFileWithPolicy(value, flag);
      }
      if (!this.ctx.check(value)) {
        this.ctx.illegalAccess();
      }
      const absolutePath = this.ctx.toAbsolutePath(value);
      if (this.ctx.deletePlatform() === "linux") {
        await this.deleteStableTarget(absolutePath);
      } else {
        // 目录在非 Linux 始终 safeRemove：unlink 不能删除目录；flag 仅对普通文件生效。
        await this.deleteLegacyTarget(absolutePath, false);
      }
      return true;
    }
    async delete(value: string): Promise<boolean> {
      return await this.deleteWithPolicy(value, false);
    }
    async deleteWithStoppedInstanceLease(value: string): Promise<boolean> {
      return await this.deleteWithPolicy(value, true);
    }
  }
  __fly_exp_0 = FileDeleteOps;
}
const __fly_api = {
  FileDeleteOps: __fly_exp_0,
};
export default __fly_api;
