import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
import __fly_ext_1 from "@flymanager/runtime-ports/fs";
/**
 * 上传大小/分片/续传令牌校验与临时文件打开（files 模块）。
 */
import type { FileHandle } from "node:fs/promises";

const MAX_UPLOAD_FILE_BYTES = 34359738368;
const MAX_UPLOAD_PIECE_BYTES = 4194304;
const MAX_LEGACY_UPLOAD_BYTES = 104857600;
const MAX_UPLOAD_PIECE_REQUEST_BYTES = MAX_UPLOAD_PIECE_BYTES + 1048576;

import __fly_dep_0 from "../../shared/app-error.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
{
  const AppError = __fly_dep_0.AppError;

  const crypto = __fly_ext_0;
  const fs = __fly_ext_1;

  function assertValidUploadSize(value: unknown): number {
    const size = Number(value);
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_UPLOAD_FILE_BYTES) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Invalid upload size or upload size limit exceeded");
    }
    return size;
  }

  __fly_exp_0 = MAX_UPLOAD_FILE_BYTES;
  __fly_exp_1 = MAX_UPLOAD_PIECE_BYTES;
  __fly_exp_2 = MAX_LEGACY_UPLOAD_BYTES;
  __fly_exp_3 = MAX_UPLOAD_PIECE_REQUEST_BYTES;
  __fly_exp_4 = assertValidUploadSize;

  __fly_exp_5 = function resolveUploadWriterLeaseExpiresAt(
    value: { missionExpiresAt?: unknown; accessLeaseExpiresAt?: unknown; instanceEndAt?: unknown },
    now: number = __fly_clock_0.now()
  ): number {
    const missionExpiresAt = Number(value.missionExpiresAt);
    const accessLeaseExpiresAt = Number(value.accessLeaseExpiresAt);
    if (!Number.isSafeInteger(missionExpiresAt) || missionExpiresAt <= now) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Upload mission lease expired");
    }
    if (!Number.isSafeInteger(accessLeaseExpiresAt) || accessLeaseExpiresAt <= now) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Upload access lease expired or missing");
    }
    const expiryList = [missionExpiresAt, accessLeaseExpiresAt];
    const instanceEndAt = Number(value.instanceEndAt || 0);
    if (instanceEndAt > 0) {
      if (!Number.isSafeInteger(instanceEndAt) || instanceEndAt <= now) {
        throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Instance lease expired");
      }
      expiryList.push(instanceEndAt);
    }
    return Math.min(...expiryList);
  };

  __fly_exp_6 = function assertValidUploadChunk(
    sizeValue: unknown,
    offsetValue: unknown,
    lengthValue: unknown
  ): { offset: number; length: number } {
    const size = assertValidUploadSize(sizeValue);
    const offset = Number(offsetValue);
    const length = Number(lengthValue);
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(length) ||
      length <= 0 ||
      length > MAX_UPLOAD_PIECE_BYTES ||
      offset > size ||
      length > size - offset
    ) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Invalid upload chunk offset or range");
    }
    return { offset, length };
  };

  __fly_exp_7 = function assertUploadResumeAuthorized(
    value: { instanceUuid?: unknown; resumeToken?: unknown },
    instanceUuid: string,
    resumeToken: unknown
  ): void {
    if (value.instanceUuid !== instanceUuid) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Upload path conflicts with another instance");
    }
    const actual = String(value.resumeToken || "");
    const expected = String(resumeToken || "");
    const matched =
      Boolean(actual) &&
      actual.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
    if (!matched) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Original upload resume token is required");
    }
  };

  __fly_exp_8 = async function openVerifiedUploadTempFile(
    targetPath: string,
    maxSize: unknown
  ): Promise<{ handle: FileHandle; size: number }> {
    const limit = Number(maxSize);
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Invalid temporary upload size limit");
    }
    const before = await fs.promises.lstat(targetPath);
    if (before.isSymbolicLink() || !before.isFile() || before.nlink !== 1) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Temporary upload must be a non-linked regular file");
    }
    if (before.size > limit) {
      throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Temporary upload size limit exceeded");
    }
    const flags = fs.constants.O_NOFOLLOW || 0;
    let handle: FileHandle | undefined;
    try {
      handle = await fs.promises.open(targetPath, fs.constants.O_RDONLY | flags);
      const opened = await handle.stat();
      if (
        !opened.isFile() ||
        opened.nlink !== 1 ||
        opened.dev !== before.dev ||
        opened.ino !== before.ino ||
        opened.size !== before.size ||
        opened.size > limit
      ) {
        throw new AppError("MAX_UPLOAD_BYTES_ERROR", "Access denied: Temporary upload changed while being opened");
      }
      return { handle, size: opened.size };
    } catch (err) {
      await handle?.close().catch(() => {});
      throw err;
    }
  };
}
const __fly_api = {
  MAX_UPLOAD_FILE_BYTES: __fly_exp_0,
  MAX_UPLOAD_PIECE_BYTES: __fly_exp_1,
  MAX_LEGACY_UPLOAD_BYTES: __fly_exp_2,
  MAX_UPLOAD_PIECE_REQUEST_BYTES: __fly_exp_3,
  assertValidUploadSize: __fly_exp_4,
  resolveUploadWriterLeaseExpiresAt: __fly_exp_5,
  assertValidUploadChunk: __fly_exp_6,
  assertUploadResumeAuthorized: __fly_exp_7,
  openVerifiedUploadTempFile: __fly_exp_8,
};
export default __fly_api;
