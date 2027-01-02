import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { AccessGrantUuid, SessionId } from "@flymanager/contracts/brand-types";
import type { ClockPort, RandomPort } from "@flymanager/contracts/types";
/**
 * 上传会话管理（租约/取消/撤销）（files 模块）。
 */

/** 可销毁的流（Readable/Writable/Transform 的共用面）。 */
interface DestroyableStream {
  destroyed: boolean;
  destroy(): void;
}

interface UploadSession {
  sessionId: SessionId;
  instanceUuid: string;
  accessGrantUuid?: AccessGrantUuid | undefined;
  expiryTimer?: ReturnType<typeof setTimeout> | undefined;
  source?: DestroyableStream | undefined;
  destination?: DestroyableStream | undefined;
}

/** 会话身份入参（字段宽松，内部用 String() 归一化）。 */
interface SessionIdentityInput {
  instanceUuid?: unknown;
  accessGrantUuid?: unknown;
}

/** 已建立会话的定位入参。 */
interface SessionIdInput {
  sessionId: string;
  instanceUuid?: string | undefined;
  accessGrantUuid?: string | undefined;
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../shared/access-grant-uuid.js";
import __fly_dep_2 from "../../shared/session-id.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  function destroyStreams(source: DestroyableStream | undefined, destination: DestroyableStream | undefined): void {
    if (destination && !destination.destroyed) {
      destination.destroy();
    }
    if (source && !source.destroyed) {
      source.destroy();
    }
  }

  class UploadSessionManager {
    sessions = new Map<string, UploadSession>();
    clock: ClockPort;
    random: RandomPort;

    constructor(clock: ClockPort = __fly_clock_0, random: RandomPort = __fly_random_0) {
      this.clock = clock;
      this.random = random;
    }

    begin(value: SessionIdentityInput, expiresAtValue: unknown): UploadSession {
      const instanceUuid = String(value.instanceUuid || "").trim();
      const normalizedAccessGrantUuid = String(value.accessGrantUuid || "").trim();
      const accessGrantUuid = normalizedAccessGrantUuid
        ? __fly_dep_1.asAccessGrantUuid(normalizedAccessGrantUuid)
        : undefined;
      if (!instanceUuid) {
        throw new AppError("UPLOAD_SESSION_MANAGER_ERROR", "Upload session instance identity is incomplete");
      }
      const expiresAt = Number(expiresAtValue);
      const now = this.clock.now();
      if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) {
        throw new AppError("UPLOAD_SESSION_MANAGER_ERROR", "Access denied: Upload session lease expired");
      }
      const session: UploadSession = {
        instanceUuid,
        accessGrantUuid,
        sessionId: __fly_dep_2.asSessionId(this.random.uuid()),
      };
      const timer = setTimeout(() => this.cancel(session), Math.min(expiresAt - now, 2147483647));
      timer.unref?.();
      this.sessions.set(session.sessionId, { ...session, expiryTimer: timer });
      return session;
    }

    attach(
      value: SessionIdInput,
      source: DestroyableStream | undefined,
      destination: DestroyableStream | undefined
    ): () => void {
      const session = this.sessions.get(value.sessionId);
      if (
        !session ||
        session.instanceUuid !== value.instanceUuid ||
        session.accessGrantUuid !== value.accessGrantUuid
      ) {
        destroyStreams(source, destination);
        throw new AppError("UPLOAD_SESSION_MANAGER_ERROR", "Upload access grant has been revoked");
      }
      session.source = source;
      session.destination = destination;
      return () => {
        if (session.source === source) {
          session.source = undefined;
        }
        if (session.destination === destination) {
          session.destination = undefined;
        }
      };
    }

    assertActive(value: SessionIdInput): void {
      const session = this.sessions.get(value.sessionId);
      if (
        !session ||
        session.instanceUuid !== value.instanceUuid ||
        session.accessGrantUuid !== value.accessGrantUuid
      ) {
        throw new AppError("UPLOAD_SESSION_MANAGER_ERROR", "Upload access grant has been revoked");
      }
    }

    cancel(value: SessionIdInput): boolean {
      const session = this.sessions.get(value.sessionId);
      if (!session) {
        return false;
      }
      if (session.expiryTimer) {
        clearTimeout(session.expiryTimer);
      }
      this.sessions.delete(value.sessionId);
      destroyStreams(session.source, session.destination);
      return true;
    }

    revoke(value: SessionIdentityInput): number {
      const instanceUuid = String(value.instanceUuid || "").trim();
      const accessGrantUuid = String(value.accessGrantUuid || "").trim();
      if (!instanceUuid || !accessGrantUuid) {
        throw new AppError("UPLOAD_SESSION_MANAGER_ERROR", "Upload access grant identity is incomplete");
      }
      const matched = Array.from(this.sessions.values()).filter(
        (item) => item.instanceUuid === instanceUuid && item.accessGrantUuid === accessGrantUuid
      );
      for (const item of matched) {
        this.cancel(item);
      }
      return matched.length;
    }

    revokeByAccessGrantUuid(value: unknown): number {
      const accessGrantUuid = String(value || "").trim();
      if (!accessGrantUuid) {
        throw new AppError("UPLOAD_SESSION_MANAGER_ERROR", "Upload access grant identity is incomplete");
      }
      const matched = Array.from(this.sessions.values()).filter((item) => item.accessGrantUuid === accessGrantUuid);
      for (const item of matched) {
        this.cancel(item);
      }
      return matched.length;
    }

    count(filter?: { instanceUuid?: string; accessGrantUuid?: string }): number {
      if (!filter) {
        return this.sessions.size;
      }
      return Array.from(this.sessions.values()).filter(
        (item) =>
          (!filter.instanceUuid || item.instanceUuid === filter.instanceUuid) &&
          (!filter.accessGrantUuid || item.accessGrantUuid === filter.accessGrantUuid)
      ).length;
    }
  }

  __fly_exp_0 = UploadSessionManager;
}
const __fly_api = {
  UploadSessionManager: __fly_exp_0,
};
export default __fly_api;
