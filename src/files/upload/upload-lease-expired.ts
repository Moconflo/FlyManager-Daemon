import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
import __fly_ext_1 from "../../platform/file-system.js";
import __fly_ext_2 from "path";
/**
 * 浏览器上传写入器（租约/分片/解压）（files 模块）。
 */

const UPLOAD_LEASE_EXPIRED_MESSAGE = "Access denied: Upload mission lease expired";
const UPLOAD_ACCESS_REVOKED_MESSAGE = "Access denied: Upload access grant has been revoked";

/** 上传写入用的文件句柄（fs.promises FileHandle 子集）。 */
interface UploadFileHandle {
  truncate(length: number): Promise<unknown>;
  write(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesWritten: number }>;
  close(): Promise<unknown>;
}

interface FileManagerInstance {
  toAbsolutePath(path?: string): string;
  checkPath(path: string): boolean;
  openFileForWrite(target: string): Promise<{ handle: UploadFileHandle }>;
  unzip(filePath: string, target: string, code: string): Promise<unknown>;
}

interface FileManagerCtor {
  new (
    topPath: string,
    fileCode?: string,
    isGlobalInstance?: boolean,
    trustedOwner?: unknown,
    globalConfiguration?: GlobalConfigurationInstance
  ): FileManagerInstance;
  checkFileName(name: string): boolean;
}

/** 上传写入器注册表（files/upload/upload-manager）。 */

import type { ClockPort, UploadWriterHandle } from "@flymanager/contracts/types";
import type { AccessGrantUuid, UploadResumeToken, UploadStopToken } from "@flymanager/contracts/brand-types";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { UploadManagerInstance } from "./upload-manager.js";

import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../../platform/log4js-max-log.js";
import __fly_dep_3 from "../manager/file-manager.js";
import __fly_dep_5 from "./max-upload-bytes.js";
import __fly_dep_6 from "./max-tracked-upload.js";
import __fly_dep_7 from "../../shared/access-grant-uuid.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const appErrorModule = __fly_dep_1;
  const AppError = appErrorModule.AppError;
  const fsExtra = __fly_ext_1;
  const crypto = __fly_ext_0;
  const path = __fly_ext_2;
  const logModule = __fly_dep_2;
  const log = logModule;
  const managerModule = __fly_dep_3;
  const FileManager = managerModule.default as FileManagerCtor;
  const file = __fly_dep_5;
  const file2 = __fly_dep_6;

  function normalizeLease(value: unknown, now: number = __fly_clock_0.now()): number {
    const expiry = Number(value);
    if (!Number.isSafeInteger(expiry) || expiry <= 0) {
      throw new AppError("UPLOAD_INVALID_LEASE", "Access denied: Invalid upload mission lease");
    }
    if (now >= expiry) throw new AppError("UPLOAD_LEASE_EXPIRED", UPLOAD_LEASE_EXPIRED_MESSAGE);
    return expiry;
  }

  function copyName(base: string, ext: string, count: number): string {
    if (count <= 0) return "" + base + ext;
    if (count === 1) return base + "-copy" + ext;
    return base + "-copy-" + count + ext;
  }

  class UploadWriter implements UploadWriterHandle {
    instanceUuid: string;
    cwd: string;
    filename: string;
    size: number;
    unzip: boolean;
    zipCode: string;
    path: string;
    trustedOwner: unknown;
    withUnzipTreeOperationLease: ((action: () => Promise<void>) => Promise<unknown>) | undefined;
    accessGrantUuid: AccessGrantUuid | undefined;
    handle: {
      truncate(length: number): Promise<unknown>;
      write(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesWritten: number }>;
      close(): Promise<unknown>;
    } | null = null;
    accessGrantRevoked = false;
    globalConfiguration: GlobalConfigurationInstance;
    uploadManager: UploadManagerInstance;
    clock: ClockPort;
    leaseExpiryCleanup: Promise<void> | null = null;
    received: Array<{ start: number; end: number }> = [];
    lastUpdate = 0;
    missionCapabilityHash: Buffer;
    leaseExpiresAtValue: number;
    id: string | undefined;
    stopToken?: UploadStopToken;
    resumeToken?: UploadResumeToken;

    constructor(
      instanceUuid: string,
      cwd: string,
      filename: string,
      size: number,
      unzip: boolean,
      zipCode: string,
      pathInput: string,
      capability: Buffer | string | undefined,
      leaseValue: unknown,
      trustedOwner: unknown,
      withUnzipTreeOperationLease: ((action: () => Promise<void>) => Promise<unknown>) | undefined,
      accessGrantUuid: string | undefined,
      globalConfiguration: GlobalConfigurationInstance,
      uploadManager: UploadManagerInstance,
      clock: ClockPort = __fly_clock_0
    ) {
      this.instanceUuid = instanceUuid;
      this.cwd = cwd;
      this.filename = filename;
      this.size = size;
      this.unzip = unzip;
      this.zipCode = zipCode;
      this.trustedOwner = trustedOwner;
      this.withUnzipTreeOperationLease = withUnzipTreeOperationLease;
      this.accessGrantUuid = accessGrantUuid ? __fly_dep_7.asAccessGrantUuid(accessGrantUuid) : undefined;
      this.globalConfiguration = globalConfiguration;
      this.uploadManager = uploadManager;
      this.clock = clock;
      this.lastUpdate = this.clock.now();
      file.assertValidUploadSize(size);
      if (!FileManager.checkFileName(path.basename(filename))) {
        throw new AppError("UPLOAD_INVALID_NAME", "Access denied: Malformed file name");
      }
      if (!capability)
        throw new AppError("UPLOAD_MISSING_CAPABILITY", "Access denied: Missing upload mission capability");
      this.path = pathInput;
      this.missionCapabilityHash = crypto.createHash("sha256").update(capability).digest();
      this.leaseExpiresAtValue = normalizeLease(leaseValue, this.clock.now());
    }

    get leaseExpiresAt(): number {
      return this.leaseExpiresAtValue;
    }

    isLeaseActive(now: number = this.clock.now()): boolean {
      return !this.accessGrantRevoked && now < this.leaseExpiresAtValue;
    }

    async assertActiveLease(now: number = this.clock.now()): Promise<void> {
      if (!this.isLeaseActive(now)) {
        this.leaseExpiryCleanup ||= this.stop().catch((err: unknown) => {
          log.default.warn(
            "Failed to stop expired upload writer: " + (err instanceof Error ? err.message : String(err))
          );
        });
        await this.leaseExpiryCleanup;
        throw new AppError(
          this.accessGrantRevoked ? "UPLOAD_ACCESS_REVOKED" : "UPLOAD_LEASE_EXPIRED",
          this.accessGrantRevoked ? UPLOAD_ACCESS_REVOKED_MESSAGE : UPLOAD_LEASE_EXPIRED_MESSAGE
        );
      }
    }

    async renewLease(value: unknown): Promise<void> {
      const now = this.clock.now();
      await this.assertActiveLease(now);
      this.leaseExpiresAtValue = normalizeLease(value, now);
    }

    ownsMission(instanceUuid: string, capability: unknown): boolean {
      if (this.instanceUuid !== instanceUuid || !capability) return false;
      const digest = crypto.createHash("sha256").update(String(capability)).digest();
      return crypto.timingSafeEqual(this.missionCapabilityHash, digest);
    }

    matchesAccessGrant(value: unknown): boolean {
      return String(this.accessGrantUuid || "").trim() === String(value || "").trim();
    }

    markAccessGrantRevoked(): boolean {
      if (!this.accessGrantUuid) return false;
      this.accessGrantRevoked = true;
      return true;
    }

    static async getPath(
      instanceUuid: string,
      filePath: string,
      filename: string,
      overwrite: boolean,
      globalConfiguration: GlobalConfigurationInstance
    ): Promise<string> {
      const manager = new FileManager(instanceUuid, undefined, false, undefined, globalConfiguration);
      const ext = path.extname(filename);
      const base = path.basename(filename, ext);
      let candidate = copyName(base, ext, 0);
      let count = 0;
      const exists = async (name: string): Promise<boolean> => {
        const target = manager.toAbsolutePath(path.normalize(path.join(filePath, name)));
        if (overwrite) return false;
        return fsExtra
          .access(target)
          .then(() => true)
          .catch(() => false);
      };
      while (await exists(candidate)) {
        count += 1;
        candidate = copyName(base, ext, count);
        if (count > 99) throw new AppError("UPLOAD_NAME_EXISTS", "Access denied: File name already exists!");
      }
      const targetPath = path.normalize(path.join(filePath, candidate));
      if (!manager.checkPath(targetPath))
        throw new AppError("UPLOAD_INVALID_DESTINATION", "Access denied: Invalid destination");
      return manager.toAbsolutePath(targetPath);
    }

    async init(): Promise<void> {
      if (this.handle != null) return;
      await this.assertActiveLease();
      try {
        const manager = new FileManager(this.cwd, undefined, false, this.trustedOwner, this.globalConfiguration);
        const opened = await manager.openFileForWrite(this.path);
        this.handle = opened.handle;
        await this.assertActiveLease();
        await this.handle.truncate(this.size);
        await this.assertActiveLease();
      } catch (err) {
        await this.releaseWriterResources();
        throw err;
      }
    }

    async write(offset: number, chunk: Buffer): Promise<void> {
      await this.assertActiveLease();
      file.assertValidUploadChunk(this.size, offset, chunk.length);
      file2.assertUploadRangeCapacity(this.received, offset, offset + chunk.length);
      this.lastUpdate = this.clock.now();
      if (this.handle === null) throw new AppError("UPLOAD_NOT_OPENED", "File is not opened");
      await this.assertActiveLease();
      await this.handle.write(chunk, 0, chunk.length, offset);
      await this.assertActiveLease();
      this.addWrittenRange(offset, offset + chunk.length);
      if (this.isFullyCovered()) await this.done();
    }

    async completeEmptyUpload(): Promise<boolean> {
      if (this.size !== 0) return false;
      await this.done();
      return true;
    }

    getAffectedPaths(): string[] {
      return this.unzip ? [this.path, this.cwd] : [this.path];
    }

    async done(): Promise<void> {
      await this.assertActiveLease();
      await this.releaseWriterResources();
      try {
        log.default.info("Browser Uploaded File:", this.path);
        if (this.unzip) {
          const run = async (): Promise<void> => {
            await this.assertActiveLease();
            const manager = new FileManager(this.cwd, undefined, false, this.trustedOwner, this.globalConfiguration);
            await manager.unzip(this.path, ".", this.zipCode);
          };
          if (this.withUnzipTreeOperationLease) await this.withUnzipTreeOperationLease(run);
          else await run();
          log.default.info("File unzipped:", this.path);
        }
      } finally {
        if (this.id != null) this.uploadManager.delete(this.id);
      }
    }

    async stop(): Promise<void> {
      let failure: unknown;
      try {
        await this.truncateCanceledUpload();
      } catch (err) {
        failure = err;
      }
      await this.releaseWriterResources();
      if (this.id != null) this.uploadManager.delete(this.id);
      if (failure) throw failure;
      log.default.info("Browser Upload Task Stopped:", this.path);
    }

    async truncateCanceledUpload(): Promise<void> {
      if (this.handle != null) await this.handle.truncate(0);
    }

    async releaseWriterResources(): Promise<void> {
      if (this.handle != null) {
        try {
          await this.handle.close();
        } catch {
          /* best-effort: 关闭/清理临时句柄失败不阻断错误路径 */
        }
        this.handle = null;
      }
    }

    async writeFromHandle(
      sourceHandle: {
        read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
      },
      offset: number,
      length: number,
      _unknown?: unknown
    ): Promise<void> {
      await this.assertActiveLease();
      const range = file.assertValidUploadChunk(this.size, offset, length);
      file2.assertUploadRangeCapacity(this.received, range.offset, range.offset + range.length);
      this.lastUpdate = this.clock.now();
      if (this.handle === null) throw new AppError("UPLOAD_NOT_OPENED", "File is not opened");
      const buffer = Buffer.alloc(Math.min(65536, range.length));
      let readTotal = 0;
      while (readTotal < range.length) {
        await this.assertActiveLease();
        const toRead = Math.min(buffer.length, range.length - readTotal);
        const { bytesRead } = await sourceHandle.read(buffer, 0, toRead, readTotal);
        if (bytesRead <= 0) throw new AppError("UPLOAD_SHORT_READ", "Upload chunk ended before its verified size");
        let written = 0;
        while (written < bytesRead) {
          await this.assertActiveLease();
          if (this.handle === null) throw new AppError("UPLOAD_NOT_OPENED", "File is not opened");
          const { bytesWritten } = await this.handle.write(
            buffer,
            written,
            bytesRead - written,
            range.offset + readTotal + written
          );
          if (bytesWritten <= 0) throw new AppError("UPLOAD_WRITE_FAILED", "Failed to write upload chunk");
          written += bytesWritten;
        }
        readTotal += bytesRead;
      }
      await this.assertActiveLease();
      this.addWrittenRange(range.offset, range.offset + range.length);
      if (this.isFullyCovered()) await this.done();
    }

    addWrittenRange(start: number, end: number): void {
      if (start < end) file2.mergeTrackedUploadRange(this.received, start, end);
    }

    isFullyCovered(): boolean {
      return this.received.length === 1 && this.received[0]!.start === 0 && this.received[0]!.end === this.size;
    }
  }

  __fly_exp_0 = UPLOAD_LEASE_EXPIRED_MESSAGE;
  __fly_exp_1 = UPLOAD_ACCESS_REVOKED_MESSAGE;
  __fly_exp_2 = UploadWriter;
}
const __fly_api = {
  UPLOAD_LEASE_EXPIRED_MESSAGE: __fly_exp_0,
  UPLOAD_ACCESS_REVOKED_MESSAGE: __fly_exp_1,
  default: __fly_exp_2,
};
export default __fly_api;
