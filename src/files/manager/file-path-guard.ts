import __fly_ext_0 from "../../platform/file-system.js";
import __fly_ext_1 from "node:os";
import __fly_ext_2 from "node:path";
/**
 * 文件路径安全守卫（真实路径解析、危险前缀判断、根目录包含检查、绝对路径解析）。
 *
 * 从 `files/manager/file-manager` 抽出的纯路径逻辑；由 FileManager 以方法委托方式复用，
 * 保持对外 API 与行为不变。
 */

interface PathGuardContext {
  topPath: string;
  cwd: string;
  illegalAccess(): never;
  isRootTopRath(): boolean;
  relationEscapesRoot(relativePath: string): boolean;
  pathContainsSymbolicLink(filePath: string): boolean;
}

import __fly_dep_0 from "../../shared/error-shape.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;

  const path = __fly_ext_2;
  const fsExtra = __fly_ext_0;
  const os = __fly_ext_1;

  function safeRealPath(ctx: PathGuardContext, filePath7: string): string {
    let filePath8 = path.resolve(filePath7);
    const items2: string[] = [];
    while (filePath8 && filePath8 !== path.dirname(filePath8)) {
      try {
        const filePath9 = fsExtra.realpathSync.native
          ? fsExtra.realpathSync.native(filePath8)
          : fsExtra.realpathSync(filePath8);
        if (items2.length) {
          return path.join(filePath9, ...items2.reverse());
        } else {
          return filePath9;
        }
      } catch (err10) {
        if (rawErrorCode(err10) !== "ENOENT" && rawErrorCode(err10) !== "ENOTDIR") {
          ctx.illegalAccess();
        }
        items2.push(path.basename(filePath8));
        filePath8 = path.dirname(filePath8);
      }
    }
    return path.resolve(filePath7);
  }
  function isDangerousRealPath(prefixes: string[], value7: string): boolean {
    const value7Replaced = value7.replace(/\\/g, "/");
    for (const item5 of prefixes) {
      if (value7Replaced === item5) {
        return true;
      }
      if (value7Replaced.startsWith(item5 + "/")) {
        return true;
      }
    }
    return false;
  }
  function isPathInsideTopPath(ctx: PathGuardContext, prefixes: string[], filePath10: string): boolean {
    const filePath11 = ctx.topPath;
    const filePath12 = path.resolve(filePath10);
    const filePath13 = path.resolve(filePath11);
    if (!ctx.isRootTopRath()) {
      const relative2 = path.relative(filePath13, filePath12);
      if (ctx.relationEscapesRoot(relative2)) {
        return false;
      }
    }
    if (ctx.pathContainsSymbolicLink(filePath12)) {
      return false;
    }
    const relativePath2 = safeRealPath(ctx, filePath10);
    if (isDangerousRealPath(prefixes, relativePath2)) {
      return false;
    }
    if (filePath11 === "/" || filePath11 === "\\") {
      return true;
    }
    const relativePath3 = safeRealPath(ctx, filePath11);
    const relative3 = path.relative(relativePath3, relativePath2);
    return relative3 === "" || !ctx.relationEscapesRoot(relative3);
  }
  function toAbsolutePath(ctx: PathGuardContext, prefixes: string[], filePath14: string = ""): string {
    const filePath15 = path.normalize(filePath14);
    if (path.isAbsolute(filePath15) && isPathInsideTopPath(ctx, prefixes, filePath15)) {
      return filePath15;
    }
    let targetPath8 = "";
    if (os.platform() === "win32") {
      const regExp = new RegExp("^[A-Za-z]{1}:[\\\\/]{1}");
      if (regExp.test(ctx.cwd)) {
        targetPath8 = path.normalize(path.join(ctx.cwd, filePath14));
      } else if (regExp.test(filePath14)) {
        targetPath8 = path.normalize(filePath14);
      }
    }
    targetPath8 ||= path.normalize(path.join(ctx.topPath, ctx.cwd, filePath14));
    if (!isPathInsideTopPath(ctx, prefixes, targetPath8)) {
      ctx.illegalAccess();
    }
    return targetPath8;
  }

  __fly_exp_0 = safeRealPath;
  __fly_exp_1 = isDangerousRealPath;
  __fly_exp_2 = isPathInsideTopPath;
  __fly_exp_3 = toAbsolutePath;
}
const __fly_api = {
  safeRealPath: __fly_exp_0,
  isDangerousRealPath: __fly_exp_1,
  isPathInsideTopPath: __fly_exp_2,
  toAbsolutePath: __fly_exp_3,
};
export default __fly_api;
