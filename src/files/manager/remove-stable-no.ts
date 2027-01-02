import __fly_ext_0 from "@flymanager/runtime-ports/fs";
import __fly_ext_1 from "@flymanager/runtime-ports/fs-promises";
import __fly_ext_2 from "node:path";
/**
 * 稳定目录句柄删除（防符号链接/竞态）（files 模块）。
 */
import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";

/** 以 stableDirectoryPath（/proc/self/fd/N）标识的目录句柄。 */
interface StableDirectoryHandle {
  fd: number;
  stableDirectoryPath: string;
}

/** 可注入的文件系统/时钟环境（默认值为 options）。 */
interface RemoveEnv {
  platform: string;
  constants: { O_RDONLY: number; O_NOFOLLOW: number; O_DIRECTORY: number };
  open(path: string, flags: number): Promise<FileHandle>;
  lstat(path: string): Promise<Stats>;
  readdir(path: string): Promise<string[]>;
  unlink(path: string): Promise<void>;
  rmdir(path: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}

import __fly_dep_0 from "../../shared/error-shape.js";
import __fly_dep_1 from "../../shared/sleep.js";

let __fly_exp_0;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;
  const fs = __fly_ext_0;
  const fsPromises = __fly_ext_1;
  const path = __fly_ext_2;
  const sleep = __fly_dep_1;
  const retryCodes = new Set(["ENOTEMPTY", "EBUSY"]);
  const options: RemoveEnv = {
    platform: process.platform,
    constants: {
      O_RDONLY: fs.constants.O_RDONLY,
      O_NOFOLLOW: Number(fs.constants.O_NOFOLLOW || 0),
      O_DIRECTORY: Number(fs.constants.O_DIRECTORY || 0),
    },
    open: (value: string, flags: number) => fsPromises.open(value, flags),
    lstat: fsPromises.lstat,
    readdir: (query: string) => fsPromises.readdir(query),
    unlink: fsPromises.unlink,
    rmdir: fsPromises.rmdir,
    sleep: sleep.sleep,
  };

  function unsafe(message: string): Error {
    return new Error("DMN-07: unsafe managed tree delete: " + message);
  }

  function sameIdentity(first: Stats, second: Stats): boolean {
    return first.dev === second.dev && first.ino === second.ino;
  }

  function assertStableHandle(handle: StableDirectoryHandle, env: RemoveEnv): void {
    if (env.platform !== "linux") {
      throw unsafe("Linux stable directory handles are required on this platform");
    }
    if (!env.constants.O_NOFOLLOW || !env.constants.O_DIRECTORY) {
      throw unsafe("O_NOFOLLOW and O_DIRECTORY are required");
    }
    if (handle.stableDirectoryPath !== "/proc/self/fd/" + handle.fd) {
      throw unsafe("the parent directory is not addressed by its stable handle");
    }
  }

  function assertDirectoryIdentity(first: Stats, second: Stats, third: Stats): void {
    if (
      first.isSymbolicLink() ||
      second.isSymbolicLink() ||
      third.isSymbolicLink() ||
      !first.isDirectory() ||
      !second.isDirectory() ||
      !third.isDirectory() ||
      !sameIdentity(first, second) ||
      !sameIdentity(second, third)
    ) {
      throw unsafe("directory changed while it was being opened");
    }
  }

  async function removeEntry(handle: StableDirectoryHandle, name: string, env: RemoveEnv): Promise<void> {
    assertStableHandle(handle, env);
    if (!name || name === "." || name === ".." || path.basename(name) !== name) {
      throw unsafe("invalid directory entry name");
    }
    const fullPath = path.posix.join(handle.stableDirectoryPath, name);
    let stat: Stats;
    try {
      stat = await env.lstat(fullPath);
    } catch (err) {
      if (rawErrorCode(err) === "ENOENT") {
        return;
      }
      throw err;
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      await env.unlink(fullPath);
      return;
    }
    const flags = env.constants.O_RDONLY | env.constants.O_NOFOLLOW | env.constants.O_DIRECTORY;
    const childHandle = await env.open(fullPath, flags);
    try {
      const opened = await childHandle.stat();
      assertDirectoryIdentity(stat, opened, await env.lstat(fullPath));
      const child: StableDirectoryHandle = {
        fd: childHandle.fd,
        stableDirectoryPath: "/proc/self/fd/" + childHandle.fd,
      };
      for (let attempt = 0; attempt <= 8; attempt += 1) {
        const entries = await env.readdir(child.stableDirectoryPath);
        for (const entry of entries) {
          await removeEntry(child, entry, env);
        }
        assertDirectoryIdentity(stat, opened, await env.lstat(fullPath));
        try {
          await env.rmdir(fullPath);
          return;
        } catch (err) {
          if (!retryCodes.has(String(rawErrorCode(err))) || attempt >= 8) {
            throw err;
          }
          await (env.sleep || sleep.sleep)(Math.min(1000, (attempt + 1) * 100));
        }
      }
    } finally {
      await childHandle.close();
    }
  }

  __fly_exp_0 = async function removeStableEntryNoFollow(
    parentHandle: StableDirectoryHandle,
    name: string,
    env: RemoveEnv = options
  ): Promise<void> {
    assertStableHandle(parentHandle, env);
    await removeEntry(parentHandle, name, env);
  };
}
const __fly_api = {
  removeStableEntryNoFollow: __fly_exp_0,
};
export default __fly_api;
