/**
 * 文件归档/解压操作（从 `files/manager/file-manager` 抽出的 zip / unzip / 压缩大小检查）。
 *
 * 通过上下文注入 fs / path / archive 与根路径校验方法，保持原错误消息、安全校验顺序与公开方法行为不变。
 */
import type { FileArchiveOpsContext } from "@flymanager/contracts/types";

import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  const illegalAccess = "TXT_CODE_system_file.illegalAccess";
  const unzipLimit = "TXT_CODE_system_file.unzipLimit";
  const bytesPerGiB = 1073741824;
  class FileArchiveOps {
    ctx: FileArchiveOpsContext;
    constructor(ctx: FileArchiveOpsContext) {
      this.ctx = ctx;
    }
    zipFileCheck(targetPath: string): void {
      const stats = this.ctx.fs.statSync(targetPath);
      const max = this.ctx.getMaxZipFileSize();
      if (stats.size > max * bytesPerGiB) {
        throw new AppError("FILE_ARCHIVE_OPS_ERROR", this.ctx.translate(unzipLimit, { max: max }));
      }
    }
    async unzip(value: string, target: string, code?: string): Promise<unknown> {
      const encoding = code || this.ctx.getFileCode() || "utf-8";
      if (!this.ctx.check(value) || !this.ctx.checkPath(target)) {
        throw new AppError("FILE_ARCHIVE_OPS_ERROR", this.ctx.translate(illegalAccess));
      }
      const sourcePath = this.ctx.toAbsolutePath(value);
      const targetPath = this.ctx.toAbsolutePath(target);
      this.ctx.assertSafeTree(sourcePath);
      if (this.ctx.fs.existsSync(targetPath)) {
        this.ctx.assertSafeTree(targetPath);
      }
      this.zipFileCheck(sourcePath);
      return await this.ctx.archive.decompress(sourcePath, targetPath, encoding, this.ctx.getTrustedOwner());
    }
    async zip(value: string, itemsInput: string[], code?: string): Promise<unknown> {
      const encoding = code || this.ctx.getFileCode() || "utf-8";
      if (!this.ctx.checkPath(value)) {
        throw new AppError("FILE_ARCHIVE_OPS_ERROR", this.ctx.translate(illegalAccess));
      }
      const max = this.ctx.getMaxZipFileSize();
      const maxBytes = max * bytesPerGiB;
      const targetPath = this.ctx.toAbsolutePath(value);
      if (this.ctx.fs.existsSync(targetPath)) {
        this.ctx.assertSafeTree(targetPath);
      }
      const items: string[] = [];
      let total = 0;
      const handler = (dirPath: string): boolean => {
        try {
          const entries = this.ctx.fs.readdirSync(dirPath);
          for (const item of entries) {
            const filePath = this.ctx.path.join(dirPath, item);
            const stat = this.ctx.fs.lstatSync(filePath);
            if (stat.isSymbolicLink()) {
              return true;
            }
            if (this.ctx.isAbsolutePathForbidden(filePath)) {
              return true;
            }
            if (stat.isDirectory() && handler(filePath)) {
              return true;
            }
          }
          return false;
        } catch (err) {
          void err;
          return true;
        }
      };
      for (const item of itemsInput) {
        if (!this.ctx.check(item)) {
          throw new AppError("FILE_ARCHIVE_OPS_ERROR", this.ctx.translate(illegalAccess));
        }
        const itemPath = this.ctx.toAbsolutePath(item);
        this.ctx.assertSafeTree(itemPath);
        if (this.ctx.isAbsolutePathForbidden(itemPath)) {
          throw new AppError("FILE_ARCHIVE_OPS_ERROR", '文件 "' + this.ctx.path.basename(itemPath) + '" 被禁止压缩');
        }
        const stat = this.ctx.fs.lstatSync(itemPath);
        if (stat.isDirectory() && handler(itemPath)) {
          throw new AppError(
            "FILE_ARCHIVE_OPS_ERROR",
            '目录 "' + this.ctx.path.basename(itemPath) + '" 包含被禁止压缩的文件'
          );
        }
        items.push(itemPath);
        try {
          total += stat.size;
        } catch (err) {
          void err;
        }
      }
      if (total > maxBytes) {
        throw new AppError("FILE_ARCHIVE_OPS_ERROR", this.ctx.translate(unzipLimit, { max: max }));
      }
      return await this.ctx.archive.compress(targetPath, items, encoding, {
        allowDirectories: true,
        trustedOwner: this.ctx.getTrustedOwner(),
      });
    }
  }
  __fly_exp_0 = FileArchiveOps;
}
const __fly_api = {
  FileArchiveOps: __fly_exp_0,
};
export default __fly_api;
