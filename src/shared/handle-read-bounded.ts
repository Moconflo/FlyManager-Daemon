import __fly_ext_0 from "@flymanager/runtime-ports/fs";
/**
 * 有界文件读取（同步 / FileHandle）（shared 模块）。
 */

interface FileHandleLike {
  read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
}

import __fly_dep_0 from "./app-error.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const AppError = __fly_dep_0.AppError;

  const fs = __fly_ext_0;

  function assertWithinLimit(size: number, maxBytes: number, label: string): void {
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(maxBytes) || maxBytes < 0 || size > maxBytes) {
      throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " exceeds its read limit.");
    }
  }

  __fly_exp_0 = async function readBoundedFileHandle(
    handle: FileHandleLike,
    size: number,
    maxBytes: number,
    label: string
  ): Promise<Buffer> {
    assertWithinLimit(size, maxBytes, label);
    const buffer = Buffer.allocUnsafe(size);
    let read = 0;
    while (read < size) {
      const { bytesRead } = await handle.read(buffer, read, size - read, read);
      if (bytesRead <= 0) {
        throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " ended while being read.");
      }
      read += bytesRead;
    }
    const probe = Buffer.allocUnsafe(1);
    const { bytesRead } = await handle.read(probe, 0, 1, size);
    if (bytesRead !== 0) {
      throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " grew while being read.");
    }
    return buffer;
  };

  function readSyncBounded(handle: number, size: number, maxBytes: number, label: string): Buffer {
    assertWithinLimit(size, maxBytes, label);
    const buffer = Buffer.allocUnsafe(size);
    let read = 0;
    while (read < size) {
      const bytes = fs.readSync(handle, buffer, read, size - read, read);
      if (bytes <= 0) {
        throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " ended while being read.");
      }
      read += bytes;
    }
    const probe = Buffer.allocUnsafe(1);
    if (fs.readSync(handle, probe, 0, 1, size) !== 0) {
      throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " grew while being read.");
    }
    return buffer;
  }

  __fly_exp_1 = function readBoundedRegularFileSync(targetPath: string, maxBytes: number, label: string): Buffer {
    const before = fs.lstatSync(targetPath);
    if (before.isSymbolicLink() || !before.isFile() || before.nlink > 1 || before.size > maxBytes) {
      throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " must be a bounded regular file.");
    }
    const flags = Number(fs.constants.O_NOFOLLOW || 0);
    const handle = fs.openSync(targetPath, fs.constants.O_RDONLY | flags);
    try {
      const opened = fs.fstatSync(handle);
      if (
        !opened.isFile() ||
        opened.nlink > 1 ||
        opened.size !== before.size ||
        opened.size > maxBytes ||
        (before.dev !== 0 && opened.dev !== before.dev) ||
        (before.ino !== 0 && opened.ino !== before.ino)
      ) {
        throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " changed while being opened.");
      }
      const content = readSyncBounded(handle, opened.size, maxBytes, label);
      const after = fs.fstatSync(handle);
      if (
        !after.isFile() ||
        after.nlink > 1 ||
        after.size !== opened.size ||
        after.mtimeMs !== opened.mtimeMs ||
        (opened.dev !== 0 && after.dev !== opened.dev) ||
        (opened.ino !== 0 && after.ino !== opened.ino)
      ) {
        throw new AppError("HANDLE_READ_BOUNDED_ERROR", label + " changed while being read.");
      }
      return content;
    } finally {
      fs.closeSync(handle);
    }
  };
}
const __fly_api = {
  readBoundedFileHandle: __fly_exp_0,
  readBoundedRegularFileSync: __fly_exp_1,
};
export default __fly_api;
