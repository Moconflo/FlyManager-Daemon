import __fly_ext_0 from "@flymanager/runtime-ports/fs";
/**
 * 有界文件读取（fd / 常规文件），防符号链接与并发替换（shared 模块）。
 */

import __fly_dep_0 from "./app-error.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const AppError = __fly_dep_0.AppError;

  const fs = __fly_ext_0;

  function readBoundedFileDescriptorSync(handle: number, count: number, maxBytes: number, label: string): Buffer {
    if (
      !Number.isSafeInteger(count) ||
      count < 0 ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 0 ||
      count > maxBytes
    ) {
      throw new AppError("READ_BOUNDED_DESCRIPTOR_ERROR", label + " exceeds its read limit.");
    }
    const buffer = Buffer.allocUnsafe(count);
    let read = 0;
    while (read < count) {
      const bytes = fs.readSync(handle, buffer, read, count - read, read);
      if (bytes <= 0) {
        throw new AppError("READ_BOUNDED_DESCRIPTOR_ERROR", label + " ended while being read.");
      }
      read += bytes;
    }
    const probe = Buffer.allocUnsafe(1);
    if (fs.readSync(handle, probe, 0, 1, count) !== 0) {
      throw new AppError("READ_BOUNDED_DESCRIPTOR_ERROR", label + " grew while being read.");
    }
    return buffer;
  }

  function readBoundedRegularFileSync(targetPath: string, maxBytes: number, label: string): Buffer {
    const before = fs.lstatSync(targetPath);
    if (
      before.isSymbolicLink() ||
      !before.isFile() ||
      (typeof before.nlink === "number" && before.nlink > 1) ||
      before.size > maxBytes
    ) {
      throw new AppError("READ_BOUNDED_DESCRIPTOR_ERROR", label + " must be a bounded regular file.");
    }
    const noFollow = Number(fs.constants.O_NOFOLLOW || 0);
    const handle = fs.openSync(targetPath, fs.constants.O_RDONLY | noFollow);
    try {
      const opened = fs.fstatSync(handle);
      if (
        !opened.isFile() ||
        (typeof opened.nlink === "number" && opened.nlink > 1) ||
        opened.size !== before.size ||
        opened.size > maxBytes ||
        (before.dev !== 0 && opened.dev !== before.dev) ||
        (before.ino !== 0 && opened.ino !== before.ino)
      ) {
        throw new AppError("READ_BOUNDED_DESCRIPTOR_ERROR", label + " changed while being opened.");
      }
      const content = readBoundedFileDescriptorSync(handle, opened.size, maxBytes, label);
      const after = fs.fstatSync(handle);
      if (
        !after.isFile() ||
        (typeof after.nlink === "number" && after.nlink > 1) ||
        after.size !== opened.size ||
        after.mtimeMs !== opened.mtimeMs ||
        (opened.dev !== 0 && after.dev !== opened.dev) ||
        (opened.ino !== 0 && after.ino !== opened.ino)
      ) {
        throw new AppError("READ_BOUNDED_DESCRIPTOR_ERROR", label + " changed while being read.");
      }
      return content;
    } finally {
      fs.closeSync(handle);
    }
  }

  __fly_exp_0 = readBoundedFileDescriptorSync;
  __fly_exp_1 = readBoundedRegularFileSync;
}
const __fly_api = {
  readBoundedFileDescriptorSync: __fly_exp_0,
  readBoundedRegularFileSync: __fly_exp_1,
};
export default __fly_api;
