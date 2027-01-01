import __fly_ext_0 from "../../platform/file-system.js";
import __fly_ext_1 from "path";
/**
 * 实例输出日志存取（有界/防符号链接）（instances 模块）。
 */
import type { Stats } from "node:fs";

const INSTANCE_OUTPUT_LOG_MAX_BYTES = 524288;
const INSTANCE_OUTPUT_LOG_DIRECTORY = "data/InstanceLog/";
const NAME_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

interface FsExtraLike {
  mkdirSync(dir: string, options: { recursive?: boolean; mode?: number }): void;
  lstatSync(target: string): Stats;
  lstat(target: string): Promise<Stats>;
  unlink(target: string): Promise<void>;
}

interface OpenedLogFile {
  stat(): Promise<Stats>;
  truncate(length: number): Promise<unknown>;
  read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
  write(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesWritten: number }>;
  close(): Promise<unknown>;
}

interface LogFileManager {
  toAbsolutePath(target: string): string;
  openFileForWrite(target: string, truncate?: boolean): Promise<{ handle: OpenedLogFile }>;
  openFileForRead(target: string): Promise<{ handle: OpenedLogFile; stats: Stats }>;
}

import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_2 from "../../shared/error-shape.js";
import __fly_dep_3 from "../../files/manager/file-manager.js";
import __fly_dep_4 from "../../shared/handle-read-bounded.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  const rawErrorCode = __fly_dep_2.rawErrorCode;
  const fsExtra = __fly_ext_0 as unknown as FsExtraLike;
  const path = __fly_ext_1;
  const fileManagerModule = __fly_dep_3;
  const fileManager = fileManagerModule;
  const boundedFile = __fly_dep_4;

  function deny(): never {
    throw new AppError("OUTPUT_LOG_STORE_ERROR", "DMN-07: illegal instance log path");
  }

  class InstanceLogStore {
    maxBytes: number;
    logDir: string;
    logDirIdentity: { dev: number; ino: number } | undefined;

    globalConfiguration: GlobalConfigurationInstance;

    constructor(
      filePath: string,
      maxBytes: number = INSTANCE_OUTPUT_LOG_MAX_BYTES,
      globalConfiguration: GlobalConfigurationInstance
    ) {
      this.globalConfiguration = globalConfiguration;
      this.maxBytes = maxBytes;
      if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || maxBytes > INSTANCE_OUTPUT_LOG_MAX_BYTES) {
        throw new AppError("OUTPUT_LOG_STORE_ERROR", "DMN-07: invalid instance log size limit");
      }
      this.logDir = path.resolve(filePath);
    }

    fileName(name: string): string {
      if (!NAME_PATTERN.test(name)) {
        deny();
      }
      return name + ".log";
    }

    fileManager(): LogFileManager {
      fsExtra.mkdirSync(this.logDir, { recursive: true, mode: 448 });
      const stat = fsExtra.lstatSync(this.logDir);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        deny();
      }
      if (this.logDirIdentity) {
        if (stat.dev !== this.logDirIdentity.dev || stat.ino !== this.logDirIdentity.ino) {
          deny();
        }
      } else {
        this.logDirIdentity = { dev: stat.dev, ino: stat.ino };
      }
      return new fileManager.default(this.logDir, "utf-8", false, undefined, this.globalConfiguration);
    }

    assertLogDirectoryUnchanged(): void {
      const stat = fsExtra.lstatSync(this.logDir);
      if (
        stat.isSymbolicLink() ||
        !stat.isDirectory() ||
        !this.logDirIdentity ||
        stat.dev !== this.logDirIdentity.dev ||
        stat.ino !== this.logDirIdentity.ino
      ) {
        deny();
      }
    }

    tailBounded(value: string): Buffer {
      const sliced = value.length > this.maxBytes ? value.slice(value.length - this.maxBytes) : value;
      const buffer = Buffer.from(sliced, "utf-8");
      if (buffer.length <= this.maxBytes) {
        return buffer;
      }
      let start = buffer.length - this.maxBytes;
      while (start < buffer.length && (buffer[start]! & 192) === 128) {
        start += 1;
      }
      return buffer.subarray(start);
    }

    async append(name: string, value: string): Promise<void> {
      const fileName = this.fileName(name);
      const opened = await this.fileManager().openFileForWrite(fileName, false);
      try {
        this.assertLogDirectoryUnchanged();
        const data = this.tailBounded(value);
        const stat = await opened.handle.stat();
        let size = stat.size;
        if (stat.size + data.length > this.maxBytes) {
          await opened.handle.truncate(0);
          size = 0;
        }
        await opened.handle.write(data, 0, data.length, size);
      } finally {
        await opened.handle.close();
      }
    }

    async read(name: string): Promise<string | undefined> {
      const fileName = this.fileName(name);
      const manager = this.fileManager();
      const targetPath = manager.toAbsolutePath(fileName);
      try {
        await fsExtra.lstat(targetPath);
      } catch (err) {
        if (rawErrorCode(err) === "ENOENT") {
          return undefined;
        }
        throw err;
      }
      try {
        const opened = await manager.openFileForRead(fileName);
        try {
          this.assertLogDirectoryUnchanged();
          if (opened.stats.size > this.maxBytes) {
            throw new AppError("OUTPUT_LOG_STORE_ERROR", "DMN-07: instance log exceeds its read limit");
          }
          const content = await boundedFile.readBoundedFileHandle(
            opened.handle,
            opened.stats.size,
            this.maxBytes,
            "Instance log"
          );
          const stat = await opened.handle.stat();
          if (
            !stat.isFile() ||
            stat.nlink !== 1 ||
            stat.size !== opened.stats.size ||
            stat.mtimeMs !== opened.stats.mtimeMs ||
            stat.dev !== opened.stats.dev ||
            stat.ino !== opened.stats.ino
          ) {
            deny();
          }
          return content.toString("utf-8");
        } finally {
          await opened.handle.close();
        }
      } catch (err) {
        if (rawErrorCode(err) === "ENOENT") {
          return undefined;
        }
        throw err;
      }
    }

    async remove(name: string): Promise<boolean> {
      const fileName = this.fileName(name);
      const targetPath = this.fileManager().toAbsolutePath(fileName);
      let stat: Stats;
      try {
        stat = await fsExtra.lstat(targetPath);
      } catch (err) {
        if (rawErrorCode(err) === "ENOENT") {
          return false;
        }
        throw err;
      }
      this.assertLogDirectoryUnchanged();
      if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) {
        deny();
      }
      await fsExtra.unlink(targetPath);
      this.assertLogDirectoryUnchanged();
      return true;
    }
  }

  __fly_exp_0 = INSTANCE_OUTPUT_LOG_MAX_BYTES;
  __fly_exp_1 = INSTANCE_OUTPUT_LOG_DIRECTORY;
  __fly_exp_2 = InstanceLogStore;
}
const __fly_api = {
  INSTANCE_OUTPUT_LOG_MAX_BYTES: __fly_exp_0,
  INSTANCE_OUTPUT_LOG_DIRECTORY: __fly_exp_1,
  InstanceLogStore: __fly_exp_2,
};
export default __fly_api;
