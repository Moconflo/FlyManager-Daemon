import __fly_ext_0 from "node-stream-zip";
import __fly_ext_1 from "@flymanager/runtime-ports/fs";
import __fly_ext_2 from "@flymanager/runtime-ports/fs-promises";
import __fly_ext_3 from "node:path";
import type * as NodeFs from "node:fs";

import type { FileOwner } from "@flymanager/contracts/types";

import __fly_dep_0 from "../../shared/error-shape.js";
import __fly_dep_2 from "../manager/resolve-owner-apply.js";
import __fly_dep_3 from "../../platform/global-config.js";

/** 归档安全检查选项（与全局 archiveSecurity 配置结构一致）。 */
interface ArchiveSecurityOptions {
  maxEntries: number;
  maxExpandedBytes: number;
  maxExpansionRatio: number;
  allowLegacyNonZipExtraction?: boolean;
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;
  interface ExtractedEntry {
    relativePath: string;
    absolutePath: string;
    info: NodeFs.Stats;
  }
  interface SnapshotRoot {
    path: string;
    info: NodeFs.Stats;
    realPath: string;
  }
  __fly_exp_0 = __fly_exp_1 = __fly_exp_2 = __fly_exp_3 = __fly_exp_4 = __fly_exp_5 = __fly_exp_6 = undefined;
  const fs = __fly_ext_1;
  const fsPromises = __fly_ext_2;
  const nodeStreamZip = __fly_ext_0;
  const path = __fly_ext_3;
  const instanceOwner = __fly_dep_2;
  function callback(count: string): Error {
    return new Error("DMN-06: " + count);
  }
  function callback2(count4: number, count2: string): void {
    if (!Number.isFinite(count4) || count4 <= 0) {
      throw callback("invalid " + count2);
    }
  }
  function callback3(event: ArchiveSecurityOptions): void {
    if (!Number.isSafeInteger(event.maxEntries) || event.maxEntries <= 0) {
      throw callback("invalid archive entry limit");
    }
    if (!Number.isSafeInteger(event.maxExpandedBytes) || event.maxExpandedBytes <= 0) {
      throw callback("invalid expanded size limit");
    }
    callback2(event.maxExpansionRatio, "expansion ratio limit");
  }
  function callback4(expandedBytes32: number, count3: number, event2: string): number {
    if (!Number.isSafeInteger(count3) || count3 < 0 || expandedBytes32 > Number.MAX_SAFE_INTEGER - count3) {
      throw callback(event2);
    }
    return expandedBytes32 + count3;
  }
  function callback5(relativePath: string, relativePath2: string): boolean {
    const targetPath = path.relative(relativePath, relativePath2);
    return (
      targetPath === "" ||
      (!path.isAbsolute(targetPath) && targetPath !== ".." && !targetPath.startsWith(".." + path.sep))
    );
  }
  function callback6(stat: NodeFs.Stats, stat2: NodeFs.Stats): boolean {
    return stat.dev === stat2.dev && stat.ino === stat2.ino;
  }
  async function callback7(targetPath2: string): Promise<NodeFs.Stats | null> {
    try {
      return await (0, fsPromises.lstat)(targetPath2);
    } catch (err) {
      if (rawErrorCode(err) === "ENOENT") {
        return null;
      }
      throw err;
    }
  }
  async function callback8(filePath: string, event3: boolean): Promise<void> {
    const filePath2 = path.resolve(filePath);
    const parsed = path.parse(filePath2);
    const relative = path.relative(parsed.root, filePath2);
    let filePath3 = parsed.root;
    for (const item of relative.split(path.sep).filter(Boolean)) {
      filePath3 = path.join(filePath3, item);
      const item2 = await callback7(filePath3);
      if (!item2) {
        return;
      }
      if (item2.isSymbolicLink()) {
        throw callback("destination path is not a regular path");
      }
      if (filePath3 !== filePath2 && !item2.isDirectory()) {
        throw callback("destination path is not a regular path");
      }
      if (filePath3 === filePath2 && event3 && !item2.isDirectory()) {
        throw callback("destination path is not a regular path");
      }
    }
  }
  function callback9(item722: { attr: number }): number {
    return (item722.attr >>> 16) & 61440;
  }
  function callback10(item72: { attr: number }): void {
    if (
      (function (value12) {
        return callback9(value12) === 40960;
      })(item72)
    ) {
      throw callback("symbolic links are forbidden");
    }
    const count5 = callback9(item72);
    if (count5 !== 0 && count5 !== 16384 && count5 !== 32768) {
      throw callback("special archive entries are forbidden");
    }
  }
  function callback11(event4: string): string {
    if (!event4 || event4.includes("\0") || /[\u0001-\u001f]/.test(event4)) {
      throw callback("unsafe archive entry path");
    }
    const targetPath3 = event4.replace(/\\/g, "/");
    if (
      targetPath3.startsWith("/") ||
      targetPath3.startsWith("//") ||
      path.win32.isAbsolute(event4) ||
      path.posix.isAbsolute(targetPath3) ||
      /^[a-zA-Z]:/.test(event4)
    ) {
      throw callback("unsafe archive entry path");
    }
    const targetPath3Parts = targetPath3.split("/");
    if (targetPath3Parts.at(-1) === "") {
      targetPath3Parts.pop();
    }
    for (const item3 of targetPath3Parts) {
      if (
        !item3 ||
        item3 === "." ||
        item3 === ".." ||
        item3.includes(":") ||
        item3.endsWith(".") ||
        item3.endsWith(" ")
      ) {
        throw callback("unsafe archive entry path");
      }
      const item4 = item3.split(".")[0]!.toUpperCase();
      if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(item4)) {
        throw callback("unsafe archive entry path");
      }
    }
    return targetPath3Parts.join("/");
  }
  function callback12(event5: string): string {
    if (process.platform === "win32") {
      return event5.toLowerCase();
    } else {
      return event5;
    }
  }
  async function callback13(
    filePath4: string,
    event6?: ArchiveSecurityOptions
  ): Promise<{
    entries: ExtractedEntry[];
    entryCount: number;
    expandedBytes: number;
    realRoot: string;
    rootInfo: NodeFs.Stats;
  }> {
    const filePath5 = path.resolve(filePath4);
    await callback8(filePath5, true);
    const rootInfo = await (0, fsPromises.lstat)(filePath5);
    if (rootInfo.isSymbolicLink()) {
      throw callback("symbolic links are forbidden");
    }
    if (!rootInfo.isDirectory()) {
      throw callback("staging root is not a directory");
    }
    const realRoot = await (0, fsPromises.realpath)(filePath5);
    const entries: ExtractedEntry[] = [];
    let entryCount = 0;
    let expandedBytes = 0;
    const handler = async (filePath6: string, filePath7: string): Promise<void> => {
      const readdir = await (0, fsPromises.readdir)(filePath6, {
        withFileTypes: true,
      });
      for (const item5 of readdir) {
        const relativePath3 = filePath7 ? path.join(filePath7, item5.name) : item5.name;
        const filePath8 = path.join(filePath6, item5.name);
        const info = await (0, fsPromises.lstat)(filePath8);
        entryCount += 1;
        if (event6 && entryCount > event6.maxEntries) {
          throw callback("archive entry limit exceeded");
        }
        if (info.isSymbolicLink()) {
          throw callback("symbolic links are forbidden");
        }
        if (!info.isDirectory() && !info.isFile()) {
          throw callback("special extracted entries are forbidden");
        }
        if (info.isFile() && info.nlink > 1) {
          throw callback("hard links are forbidden");
        }
        const item6 = await (0, fsPromises.realpath)(filePath8);
        if (!callback5(realRoot, item6)) {
          throw callback("extracted path escaped staging root");
        }
        if (
          info.isFile() &&
          ((expandedBytes = callback4(expandedBytes, info.size, "expanded size limit exceeded")),
          event6 && expandedBytes > event6.maxExpandedBytes)
        ) {
          throw callback("expanded size limit exceeded");
        }
        entries.push({
          relativePath: relativePath3,
          absolutePath: filePath8,
          info: info,
        });
        if (info.isDirectory()) {
          await handler(filePath8, relativePath3);
        }
      }
    };
    await handler(filePath5, "");
    return {
      entries: entries,
      entryCount: entryCount,
      expandedBytes: expandedBytes,
      realRoot: realRoot,
      rootInfo: rootInfo,
    };
  }
  async function callback14(filePath162: string, event7: boolean): Promise<void> {
    const stat3 = await callback7(filePath162);
    if (stat3) {
      if (stat3.isSymbolicLink()) {
        throw callback("destination path is not a regular path");
      }
      if (!event7) {
        if (!stat3.isFile()) {
          throw callback("destination path is not a regular path");
        }
        throw callback("destination entry already exists");
      }
      if (!stat3.isDirectory()) {
        throw callback("destination path is not a regular path");
      }
    }
  }
  async function callback15(
    targetPath4: string,
    targetPath5: string,
    flags: number,
    event8: number,
    event9: string,
    event10?: FileOwner
  ): Promise<number> {
    const flags2 = fs.constants.O_NOFOLLOW | 0;
    await callback8(targetPath4, false);
    const open = await (0, fsPromises.open)(targetPath4, fs.constants.O_RDONLY | flags2);
    let open2;
    try {
      const stat4 = await open.stat();
      await callback8(targetPath4, false);
      const stat5 = await (0, fsPromises.lstat)(targetPath4);
      if (!stat4.isFile() || stat4.nlink > 1 || stat5.isSymbolicLink() || !callback6(stat4, stat5)) {
        throw callback("source path changed during merge");
      }
      if (stat4.size > event8) {
        throw callback(event9);
      }
      try {
        open2 = await (0, fsPromises.open)(
          targetPath5,
          fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY | flags2,
          flags & 511
        );
      } catch (err2) {
        if (rawErrorCode(err2) === "EEXIST") {
          throw callback("destination entry already exists");
        }
        throw err2;
      }
      await (0, instanceOwner.applyTrustedFileOwner)(open2, event10);
      const bufferBuffer = Buffer.allocUnsafe(65536);
      let num = 0;
      while (num < stat4.size) {
        const { bytesRead: bytesRead } = await open.read(
          bufferBuffer,
          0,
          Math.min(bufferBuffer.length, stat4.size - num),
          num
        );
        if (bytesRead === 0) {
          throw callback("source path changed during merge");
        }
        let num2 = 0;
        while (num2 < bytesRead) {
          num2 += (await open2.write(bufferBuffer, num2, bytesRead - num2, num + num2)).bytesWritten;
        }
        num += bytesRead;
      }
      await open2.sync();
      const stat6 = await open2.stat();
      const stat7 = await (0, fsPromises.lstat)(targetPath5);
      if (!stat6.isFile() || stat6.nlink > 1 || stat7.isSymbolicLink() || !callback6(stat6, stat7)) {
        throw callback("destination path changed during merge");
      }
      return stat4.size;
    } finally {
      await (open2 == null ? undefined : open2.close());
      await open.close();
    }
  }
  async function callback16(targetPath6: string, event11: FileOwner | undefined): Promise<void> {
    if (!event11) {
      return;
    }
    const flags3 = fs.constants.O_NOFOLLOW | 0;
    const open3 = await (0, fsPromises.open)(targetPath6, fs.constants.O_RDONLY | flags3);
    try {
      const stat8 = await open3.stat();
      const stat9 = await (0, fsPromises.lstat)(targetPath6);
      if (!stat8.isDirectory() || stat9.isSymbolicLink() || !stat9.isDirectory() || !callback6(stat8, stat9)) {
        throw callback("destination path changed before ownership assignment");
      }
      await (0, instanceOwner.applyTrustedFileOwner)(open3, event11);
    } finally {
      await open3.close();
    }
  }
  async function callback17(
    targetPath7: string,
    rootInfo22: NodeFs.Stats,
    realRoot22: string,
    event12: string
  ): Promise<void> {
    const stat10 = await (0, fsPromises.lstat)(targetPath7);
    if (stat10.isSymbolicLink() || !stat10.isDirectory() || !callback6(rootInfo22, stat10)) {
      throw callback(event12);
    }
    const realpath = await (0, fsPromises.realpath)(targetPath7);
    if (!callback5(realRoot22, realpath) || !callback5(realpath, realRoot22)) {
      throw callback(event12);
    }
  }
  async function callback18(
    filePath172: string,
    filePath152: string,
    stat172: NodeFs.Stats,
    realpath32: string
  ): Promise<void> {
    await callback17(filePath152, stat172, realpath32, "destination path changed during merge");
    const targetPath8 = path.dirname(filePath172);
    const stat11 = await (0, fsPromises.lstat)(targetPath8);
    if (stat11.isSymbolicLink() || !stat11.isDirectory()) {
      throw callback("destination path is not a regular path");
    }
    if (!callback5(realpath32, await (0, fsPromises.realpath)(targetPath8))) {
      throw callback("destination path escaped destination root");
    }
  }
  const defaultArchiveSecurity = __fly_dep_3.DEFAULT_ARCHIVE_SECURITY;
  __fly_exp_6 = defaultArchiveSecurity;
  __fly_exp_5 = async function (
    file: string,
    filePath9: string,
    value30: ArchiveSecurityOptions
  ): Promise<{ entryCount: number; expandedBytes: number; compressedBytes: number }> {
    callback3(value30);
    await callback8(filePath9, true);
    const instance = new nodeStreamZip.async({
      file: file,
      skipEntryNameValidation: true,
    });
    try {
      const [all, all2] = await Promise.all([instance.entries(), instance.entriesCount]);
      if (all2 > value30.maxEntries) {
        throw callback("archive entry limit exceeded");
      }
      const objectValues = Object.values(all);
      if (objectValues.length !== all2) {
        throw callback("duplicate archive entry path");
      }
      const items: Array<{ name: string; isDirectory: boolean }> = [];
      let entryCount2 = 0;
      let expandedBytes2 = 0;
      let compressedBytes = 0;
      for (const item7 of objectValues) {
        entryCount2 += 1;
        if (item7.encrypted) {
          throw callback("encrypted archive entries are forbidden");
        }
        callback10(item7);
        const fn112 = callback11(item7.name);
        items.push({
          name: fn112,
          isDirectory: item7.isDirectory,
        });
        expandedBytes2 = callback4(expandedBytes2, item7.size, "expanded size limit exceeded");
        compressedBytes = callback4(compressedBytes, item7.compressedSize, "compressed size is invalid");
        if (expandedBytes2 > value30.maxExpandedBytes) {
          throw callback("expanded size limit exceeded");
        }
        const item8 = compressedBytes === 0 ? Number.POSITIVE_INFINITY : expandedBytes2 / compressedBytes;
        if (expandedBytes2 > 0 && item8 > value30.maxExpansionRatio) {
          throw callback("expansion ratio exceeded");
        }
      }
      (function (value31) {
        const mapped = new Map();
        for (const item9 of value31) {
          const fn122 = callback12(item9.name);
          if (mapped.has(fn122)) {
            throw callback("duplicate archive entry path");
          }
          mapped.set(fn122, item9.isDirectory);
        }
        for (const item10 of value31) {
          const item11 = item10.name.split("/");
          for (let item12 = 1; item12 < item11.length; item12++) {
            if (mapped.get(callback12(item11.slice(0, item12).join("/"))) === false) {
              throw callback("archive path type conflict");
            }
          }
        }
      })(items);
      return {
        entryCount: entryCount2,
        expandedBytes: expandedBytes2,
        compressedBytes: compressedBytes,
      };
    } finally {
      await instance.close();
    }
  };
  __fly_exp_4 = async function (value32: string, value33: string, value34: ArchiveSecurityOptions): Promise<void> {
    callback3(value34);
    await callback8(value33, true);
    await callback13(value32, value34);
  };
  __fly_exp_3 = async function (value35: string, value36: string, value37: number): Promise<void> {
    callback2(value37, "archive source size limit");
    await callback8(path.dirname(value36), true);
    await callback15(value35, value36, 384, value37, "archive source size limit exceeded");
  };
  __fly_exp_2 = async function (
    value38: string[],
    targetPath9: string,
    value39: ArchiveSecurityOptions,
    flag4: boolean
  ): Promise<{ stagedSources: string[]; entryCount: number; expandedBytes: number }> {
    if (!Number.isSafeInteger(value39.maxEntries) || value39.maxEntries <= 0) {
      throw callback("invalid archive entry limit");
    }
    if (!Number.isSafeInteger(value39.maxExpandedBytes) || value39.maxExpandedBytes <= 0) {
      throw callback("invalid expanded size limit");
    }
    await callback8(targetPath9, true);
    const stat12 = await (0, fsPromises.lstat)(targetPath9);
    if (stat12.isSymbolicLink() || !stat12.isDirectory()) {
      throw callback("compression staging root is not a directory");
    }
    const set = new Set<string>();
    const stagedSources: string[] = [];
    let entryCount3 = 0;
    let expandedBytes3 = 0;
    const handler2 = (): void => {
      entryCount3 += 1;
      if (entryCount3 > value39.maxEntries) {
        throw callback("archive entry limit exceeded");
      }
    };
    const handler3 = async (targetPath10: string, dirPath: string, flag5?: SnapshotRoot): Promise<void> => {
      if (flag5) {
        await callback17(
          flag5.path,
          flag5.info,
          flag5.realPath,
          "compression source directory changed during snapshot"
        );
      }
      await callback8(targetPath10, false);
      const info2 = await (0, fsPromises.lstat)(targetPath10);
      if (info2.isSymbolicLink()) {
        throw callback("symbolic links are forbidden");
      }
      if (!info2.isFile() && !info2.isDirectory()) {
        throw callback("special compression sources are forbidden");
      }
      const realPath = await (0, fsPromises.realpath)(targetPath10);
      if (flag5 && !callback5(flag5.realPath, realPath)) {
        throw callback("compression source escaped selected directory");
      }
      if (info2.isFile()) {
        if (info2.nlink > 1) {
          throw callback("hard links are forbidden");
        }
        handler2();
        const result7 = await callback15(
          targetPath10,
          dirPath,
          info2.mode,
          value39.maxExpandedBytes - expandedBytes3,
          "expanded size limit exceeded"
        );
        expandedBytes3 = callback4(expandedBytes3, result7, "expanded size limit exceeded");
        if (flag5) {
          await callback17(
            flag5.path,
            flag5.info,
            flag5.realPath,
            "compression source directory changed during snapshot"
          );
        }
        return;
      }
      handler2();
      await (0, fsPromises.mkdir)(dirPath, {
        mode: info2.mode & 511,
      });
      const value43 = flag5 || {
        path: targetPath10,
        info: info2,
        realPath: realPath,
      };
      const stat13 = await (0, fsPromises.lstat)(targetPath10);
      const realpath2 = await (0, fsPromises.realpath)(targetPath10);
      if (
        stat13.isSymbolicLink() ||
        !stat13.isDirectory() ||
        !callback6(info2, stat13) ||
        !callback5(value43.realPath, realpath2)
      ) {
        throw callback("compression source directory changed during snapshot");
      }
      const readdir2 = await (0, fsPromises.readdir)(targetPath10, {
        withFileTypes: true,
      });
      for (const item13 of readdir2) {
        await handler3(path.join(targetPath10, item13.name), path.join(dirPath, item13.name), value43);
      }
      const stat14 = await (0, fsPromises.lstat)(targetPath10);
      if (stat14.isSymbolicLink() || !stat14.isDirectory() || !callback6(info2, stat14)) {
        throw callback("compression source directory changed during snapshot");
      }
    };
    for (const item14 of value38) {
      await callback8(item14, false);
      if ((await (0, fsPromises.lstat)(item14)).isDirectory() && !flag4) {
        throw callback("directory compression is disabled for untrusted instances");
      }
      const item15 = path.basename(item14);
      const item16 = process.platform === "win32" ? item15.toLowerCase() : item15;
      if (!item15 || set.has(item16)) {
        throw callback("duplicate compression source name");
      }
      set.add(item16);
      const filePath11 = path.join(targetPath9, item15);
      await handler3(item14, filePath11);
      stagedSources.push(filePath11);
    }
    return {
      stagedSources: stagedSources,
      entryCount: entryCount3,
      expandedBytes: expandedBytes3,
    };
  };
  __fly_exp_1 = async function (
    value44: string,
    value45: string,
    value46: number,
    value47: FileOwner | undefined
  ): Promise<void> {
    callback2(value46, "archive output size limit");
    await callback8(path.dirname(value45), true);
    await callback15(value44, value45, 420, value46, "archive output size limit exceeded", value47);
  };
  __fly_exp_0 = async function (
    filePath12: string,
    filePath13: string,
    value48: ArchiveSecurityOptions = defaultArchiveSecurity,
    value49?: FileOwner
  ): Promise<void> {
    callback3(value48);
    const filePath14 = path.resolve(filePath12);
    const filePath15 = path.resolve(filePath13);
    if (callback5(filePath14, filePath15) || callback5(filePath15, filePath14)) {
      throw callback("staging and destination roots overlap");
    }
    await callback8(filePath15, true);
    const { entries: entries2, realRoot: realRoot2, rootInfo: rootInfo2 } = await callback13(filePath14, value48);
    const targetPath11 = path.dirname(filePath15);
    const stat15 = await (0, fsPromises.lstat)(targetPath11);
    if (stat15.isSymbolicLink() || !stat15.isDirectory()) {
      throw callback("destination path is not a regular path");
    }
    for (const item17 of entries2) {
      const filePath16 = path.resolve(filePath15, item17.relativePath);
      await callback14(filePath16, item17.info.isDirectory());
    }
    const stat16 = await callback7(filePath15);
    if (stat16) {
      if (stat16.isSymbolicLink() || !stat16.isDirectory()) {
        throw callback("destination path is not a regular path");
      }
    } else {
      let flag = false;
      try {
        await (0, fsPromises.mkdir)(filePath15, {
          mode: 493,
        });
        flag = true;
      } catch (err3) {
        if (rawErrorCode(err3) !== "EEXIST") {
          throw err3;
        }
        await callback14(filePath15, true);
      }
      if (flag) {
        await (0, fsPromises.chmod)(filePath15, 493).catch(() => {});
        await callback16(filePath15, value49);
      }
    }
    const stat17 = await (0, fsPromises.lstat)(filePath15);
    if (stat17.isSymbolicLink() || !stat17.isDirectory()) {
      throw callback("destination path is not a regular path");
    }
    const realpath3 = await (0, fsPromises.realpath)(filePath15);
    const items2 = entries2.filter((item18) => item18.info.isDirectory());
    items2.sort((a, b) => a.relativePath.length - b.relativePath.length);
    for (const item19 of items2) {
      const filePath17 = path.resolve(filePath15, item19.relativePath);
      await callback17(filePath14, rootInfo2, realRoot2, "staging root changed during merge");
      await callback18(filePath17, filePath15, stat17, realpath3);
      let item20 = false;
      try {
        await (0, fsPromises.mkdir)(filePath17, {
          mode: item19.info.mode & 511,
        });
        item20 = true;
      } catch (item21) {
        if (rawErrorCode(item21) !== "EEXIST") {
          throw item21;
        }
      }
      if (item20) {
        await callback16(filePath17, value49);
      }
      const item22 = await (0, fsPromises.lstat)(filePath17);
      if (item22.isSymbolicLink() || !item22.isDirectory()) {
        throw callback("destination path is not a regular path");
      }
      if (!callback5(realpath3, await (0, fsPromises.realpath)(filePath17))) {
        throw callback("destination path escaped destination root");
      }
    }
    for (const item23 of entries2.filter((item24) => item24.info.isFile())) {
      const filePath18 = path.resolve(filePath15, item23.relativePath);
      await callback17(filePath14, rootInfo2, realRoot2, "staging root changed during merge");
      if (!callback5(realRoot2, await (0, fsPromises.realpath)(item23.absolutePath))) {
        throw callback("source path escaped staging root");
      }
      await callback18(filePath18, filePath15, stat17, realpath3);
      await callback15(
        item23.absolutePath,
        filePath18,
        item23.info.mode,
        Number.MAX_SAFE_INTEGER,
        "source file size limit exceeded",
        value49
      );
      if (!callback5(realpath3, await (0, fsPromises.realpath)(filePath18))) {
        throw callback("destination path escaped destination root");
      }
    }
  };
}
const __fly_api = {
  mergeIsolatedTree: __fly_exp_0,
  installIsolatedArchive: __fly_exp_1,
  freezeCompressionSources: __fly_exp_2,
  copyArchiveSourceToIsolation: __fly_exp_3,
  assertExtractedTreeSafe: __fly_exp_4,
  inspectZipArchive: __fly_exp_5,
  DEFAULT_ARCHIVE_SECURITY: __fly_exp_6,
};
export default __fly_api;
