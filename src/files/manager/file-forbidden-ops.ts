/**
 * 文件禁止规则与可编辑/可传输校验（从 `files/manager/file-manager` 抽出）。
 *
 * 通过上下文注入 path / fs 与禁止列表读取方法，保持原错误消息、匹配顺序与公开方法行为不变。
 */

interface FileForbiddenFsLike {
  lstatSync(target: string): { isDirectory(): boolean };
  readdirSync(target: string): string[];
}

interface FileForbiddenPathLike {
  basename(target: string): string;
  join(...parts: string[]): string;
}

interface FileForbiddenOpsContext {
  fs: FileForbiddenFsLike;
  path: FileForbiddenPathLike;
  getForbiddenFiles(): string[];
}

import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  class FileForbiddenOps {
    ctx: FileForbiddenOpsContext;
    constructor(ctx: FileForbiddenOpsContext) {
      this.ctx = ctx;
    }
    static isFileForbidden(pattern: string, value: string, items: string[]): boolean {
      if (items.length === 0) {
        return false;
      }
      const valueReplaced = value.replace(/\\/g, "/");
      for (const item of items) {
        const rule = String(item).replace(/\\/g, "/");
        if (rule === pattern) {
          return true;
        }
        if (rule === valueReplaced) {
          return true;
        }
        if (rule.includes("*")) {
          const escaped = rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
          const regExp = new RegExp("^" + escaped + "$");
          if (regExp.test(pattern) || regExp.test(valueReplaced)) {
            return true;
          }
        }
        if (rule.startsWith("/") && !rule.includes("*") && valueReplaced.endsWith(rule)) {
          return true;
        }
        if (rule.endsWith("/") && valueReplaced.startsWith(rule)) {
          return true;
        }
        if (!rule.endsWith("/") && !rule.includes("*") && rule.startsWith("/")) {
          const rulePrefix = rule + "/";
          if (valueReplaced.startsWith(rulePrefix) || valueReplaced === rule) {
            return true;
          }
        }
      }
      return false;
    }
    isAbsolutePathForbidden(value: string): boolean {
      const basename = this.ctx.path.basename(value);
      return FileForbiddenOps.isFileForbidden(basename, value, this.ctx.getForbiddenFiles());
    }
    assertEditablePath(value: string): void {
      if (this.isAbsolutePathForbidden(value)) {
        throw new AppError("FILE_FORBIDDEN_OPS_ERROR", "Access denied: File is forbidden to edit");
      }
    }
    assertTransferablePath(value: string): void {
      if (this.isAbsolutePathForbidden(value)) {
        throw new AppError("FILE_FORBIDDEN_OPS_ERROR", "Access denied: File is forbidden to copy or move");
      }
    }
    assertTransferableTree(targetPath: string): void {
      this.assertTransferablePath(targetPath);
      if (this.ctx.fs.lstatSync(targetPath).isDirectory()) {
        for (const item of this.ctx.fs.readdirSync(targetPath)) {
          this.assertTransferableTree(this.ctx.path.join(targetPath, item));
        }
      }
    }
  }
  __fly_exp_0 = FileForbiddenOps;
}
const __fly_api = {
  FileForbiddenOps: __fly_exp_0,
};
export default __fly_api;
