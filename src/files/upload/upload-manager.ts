import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
import __fly_ext_1 from "path";

import type { ClockPort, RandomPort, UploadWriterHandle } from "@flymanager/contracts/types";

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/log4js-max-log.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
{
  const AppError = __fly_dep_0.AppError;
  type UploadWriter = UploadWriterHandle;
  __fly_exp_0 =
    __fly_exp_1 =
    __fly_exp_2 =
    __fly_exp_3 =
    __fly_exp_4 =
    __fly_exp_5 =
    __fly_exp_6 =
    __fly_exp_7 =
      undefined;
  const crypto = __fly_ext_0;
  const path = __fly_ext_1;
  const log = __fly_dep_1;
  function normalizeUploadPath(filePath: string): string {
    const filePath2 = path.resolve(filePath);
    if (process.platform === "win32") {
      return filePath2.toLowerCase();
    } else {
      return filePath2;
    }
  }
  function isSameOrNestedUploadPath(relativePath: string, relativePath2: string): boolean {
    const targetPath = path.relative(relativePath, relativePath2);
    return targetPath === "" || (!targetPath.startsWith("..") && !path.isAbsolute(targetPath));
  }
  function startUploadJanitor(next: () => Promise<unknown>): ReturnType<typeof setInterval> {
    let unref: (() => void) | undefined;
    let flag = false;
    const setInterval2 = setInterval(() => {
      if (!flag) {
        flag = true;
        next()
          .catch((err4) => {
            log.default.warn("Upload cleanup failed: " + (err4 instanceof Error ? err4.message : String(err4)));
          })
          .finally(() => {
            flag = false;
          });
      }
    }, 300000);
    if ((unref = setInterval2.unref) !== null && unref !== undefined) {
      unref.call(setInterval2);
    }
    return setInterval2;
  }
  const MAX_ACTIVE_UPLOADS_PER_NODE = 64;
  const MAX_ACTIVE_UPLOADS_PER_INSTANCE = 8;
  const MAX_ACTIVE_UPLOAD_RESERVED_BYTES = 68719476736;
  __fly_exp_7 = MAX_ACTIVE_UPLOADS_PER_NODE;
  __fly_exp_6 = MAX_ACTIVE_UPLOADS_PER_INSTANCE;
  __fly_exp_5 = MAX_ACTIVE_UPLOAD_RESERVED_BYTES;
  __fly_exp_4 = function (value: { stopToken?: unknown } | null | undefined, value2: unknown): boolean {
    const items3 = String((value == null ? undefined : value.stopToken) || "");
    const items4 = String(value2 || "");
    return (
      !!items3 &&
      items3.length === items4.length &&
      (0, crypto.timingSafeEqual)(Buffer.from(items3), Buffer.from(items4))
    );
  };
  __fly_exp_3 = normalizeUploadPath;
  __fly_exp_2 = isSameOrNestedUploadPath;
  __fly_exp_1 = startUploadJanitor;
  class UploadManager {
    uploads: Map<string, UploadWriter>;
    cleanupPromise: Promise<void> | null;
    exitPromise: Promise<void> | null;
    janitor: ReturnType<typeof setInterval> | null;
    exiting: boolean;
    static timeout: number;
    clock: ClockPort;
    random: RandomPort;
    constructor(flag2: boolean = true, clock: ClockPort = __fly_clock_0, random: RandomPort = __fly_random_0) {
      this.clock = clock;
      this.random = random;
      this.uploads = new Map();
      this.cleanupPromise = null;
      this.exitPromise = null;
      this.janitor = null;
      this.exiting = false;
      if (flag2) {
        this.janitor = startUploadJanitor(() => this.clearExpired());
      }
    }
    add(stat: UploadWriter): string {
      if (this.exiting) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Access denied: Upload manager is shutting down");
      }
      if (!stat.isLeaseActive()) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Access denied: Upload mission lease expired");
      }
      const count5 = Number(stat.size);
      if (!Number.isSafeInteger(count5) || count5 < 0) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Access denied: Invalid upload reserved size");
      }
      if (this.uploads.size >= MAX_ACTIVE_UPLOADS_PER_NODE) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Access denied: Node active upload task limit exceeded");
      }
      let num = 0;
      let num2 = 0;
      for (const item of this.uploads.values()) {
        if (item.instanceUuid === stat.instanceUuid) {
          num++;
        }
        num2 += item.size;
      }
      if (num >= MAX_ACTIVE_UPLOADS_PER_INSTANCE) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Access denied: Instance active upload task limit exceeded");
      }
      if (count5 > MAX_ACTIVE_UPLOAD_RESERVED_BYTES - num2) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Access denied: Node active upload reserved bytes limit exceeded");
      }
      const v4 = this.random.uuid();
      stat.id = v4;
      this.uploads.set(v4, stat);
      return v4;
    }
    get(value7: string): UploadWriter | undefined {
      return this.uploads.get(value7);
    }
    delete(value8: string): boolean {
      return this.uploads.delete(value8);
    }
    getByPath(value9: string): { id: string; writer: UploadWriter } | undefined {
      const uploadPath = normalizeUploadPath(value9);
      for (const [id, writer] of this.uploads.entries()) {
        if (normalizeUploadPath(writer.path) == uploadPath) {
          return {
            id: id,
            writer: writer,
          };
        }
      }
      return undefined;
    }
    async revokeGrantBoundUploads(
      value10: { instanceUuid?: unknown; accessGrantUuid?: unknown },
      callback: (writer: UploadWriter) => Promise<unknown> = async (value11: UploadWriter) => await value11.stop()
    ): Promise<number> {
      const trimmed = String(value10.instanceUuid || "").trim();
      const trimmed2 = String(value10.accessGrantUuid || "").trim();
      if (!trimmed || !trimmed2) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Upload access grant identity is incomplete");
      }
      const items5 = Array.from(this.uploads.entries()).filter(
        ([, item12]) => item12.instanceUuid === trimmed && item12.accessGrantUuid === trimmed2
      );
      for (const [item2, item3] of items5) {
        item3.markAccessGrantRevoked();
        this.uploads.delete(item2);
      }
      await Promise.all(
        items5.map(async ([count, item13]) => {
          try {
            await callback(item13);
          } catch (err) {
            log.default.warn("Failed to stop revoked upload writer for key " + count + ":", err);
          } finally {
            this.uploads.delete(count);
          }
        })
      );
      return items5.length;
    }
    async revokeUploadsByAccessGrantUuid(
      value16: unknown,
      callback2: (writer: UploadWriter) => Promise<unknown> = async (value17: UploadWriter) => await value17.stop()
    ): Promise<number> {
      const trimmed3 = String(value16 || "").trim();
      if (!trimmed3) {
        throw new AppError("UPLOAD_MANAGER_ERROR", "Upload access grant identity is incomplete");
      }
      const items6 = Array.from(this.uploads.entries()).filter(([, item14]) => item14.accessGrantUuid === trimmed3);
      for (const [item4, item5] of items6) {
        item5.markAccessGrantRevoked();
        this.uploads.delete(item4);
      }
      await Promise.all(
        items6.map(async ([count2, item15]) => {
          try {
            await callback2(item15);
          } catch (err2) {
            log.default.warn("Failed to stop revoked upload writer for key " + count2 + ":", err2);
          } finally {
            this.uploads.delete(count2);
          }
        })
      );
      return items6.length;
    }
    getByPathInside(value22: string): Array<{ id: string; writer: UploadWriter }> {
      const uploadPath2 = normalizeUploadPath(value22);
      const items: Array<{ id: string; writer: UploadWriter }> = [];
      for (const [id2, writer2] of this.uploads.entries()) {
        if (isSameOrNestedUploadPath(uploadPath2, normalizeUploadPath(writer2.path))) {
          items.push({
            id: id2,
            writer: writer2,
          });
        }
      }
      return items;
    }
    collectExpiredUploadKeys(count3: number = this.clock.now()): string[] {
      const items2: string[] = [];
      for (const [item6, item7] of this.uploads.entries()) {
        if (!item7.isLeaseActive(count3) || count3 - item7.lastUpdate > UploadManager.timeout) {
          items2.push(item6);
        }
      }
      return items2;
    }
    async stopAndForget(count4: string, value25: UploadWriter): Promise<void> {
      try {
        await value25.stop();
      } catch (err3) {
        log.default.warn("Failed to stop upload writer for key " + count4 + ":", err3);
      } finally {
        this.uploads.delete(count4);
      }
    }
    async clearExpired() {
      if (!this.exiting) {
        if (this.cleanupPromise) {
          return this.cleanupPromise;
        }
        this.cleanupPromise = (async () => {
          for (const item8 of this.collectExpiredUploadKeys()) {
            const item9 = this.uploads.get(item8);
            if (item9) {
              await this.stopAndForget(item8, item9);
            }
          }
        })();
        try {
          await this.cleanupPromise;
        } finally {
          this.cleanupPromise = null;
        }
      }
    }
    async exit() {
      if (this.exitPromise) {
        return this.exitPromise;
      }
      this.exiting = true;
      if (this.janitor) {
        clearInterval(this.janitor);
        this.janitor = null;
      }
      const cleanupPromise = this.cleanupPromise;
      this.exitPromise = (async () => {
        if (cleanupPromise) {
          await cleanupPromise;
        }
        for (const [item10, item11] of this.uploads.entries()) {
          if (this.uploads.get(item10) === item11) {
            await this.stopAndForget(item10, item11);
          }
        }
      })();
      return this.exitPromise;
    }
  }
  __fly_exp_0 = UploadManager;
  UploadManager.timeout = 3600000;
}
const __fly_api = {
  UploadManager: __fly_exp_0,
  startUploadJanitor: __fly_exp_1,
  isSameOrNestedUploadPath: __fly_exp_2,
  normalizeUploadPath: __fly_exp_3,
  matchesUploadToken: __fly_exp_4,
  MAX_ACTIVE_UPLOAD_RESERVED_BYTES: __fly_exp_5,
  MAX_ACTIVE_UPLOADS_PER_INSTANCE: __fly_exp_6,
  MAX_ACTIVE_UPLOADS_PER_NODE: __fly_exp_7,
};
export type UploadManagerInstance = InstanceType<typeof __fly_api.UploadManager>;
export default __fly_api;
