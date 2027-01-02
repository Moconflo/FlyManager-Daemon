import __fly_random_0 from "@flymanager/runtime-ports/random";
import type { AccessGrantUuid, SessionId } from "@flymanager/contracts/brand-types";
import type { RandomPort } from "@flymanager/contracts/types";
/**
 * 下载会话管理（授权/取消/撤销）（files 模块）。
 */

interface SessionIdentity {
  instanceUuid: string;
  accessGrantUuid: AccessGrantUuid;
}

/** 下载会话的可销毁流面（Readable/Writable/Transform 共用）。 */
interface SessionStream {
  destroyed: boolean;
  destroy(): void;
  off(event: string, listener: () => void): unknown;
  once(event: string, listener: () => void): unknown;
}

interface DownloadSession extends SessionIdentity {
  sessionId: SessionId;
  source?: SessionStream;
  output?: SessionStream;
  cleanup?: () => void;
}

/** 会话身份入参（字段宽松，内部用 String() 归一化）。 */
interface SessionIdentityInput {
  instanceUuid?: unknown;
  accessGrantUuid?: unknown;
}

/** 已建立会话的定位入参。 */
interface SessionIdInput {
  sessionId: string;
  instanceUuid?: string;
  accessGrantUuid?: string;
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../shared/access-grant-uuid.js";
import __fly_dep_2 from "../../shared/session-id.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  function normalizeIdentity(value: SessionIdentityInput | null | undefined): SessionIdentity {
    const instanceUuid = String(value?.instanceUuid || "").trim();
    const accessGrantUuid = String(value?.accessGrantUuid || "").trim();
    if (!instanceUuid || !accessGrantUuid) {
      throw new AppError("DOWNLOAD_SESSION_MANAGER_ERROR", "Download access grant identity is incomplete");
    }
    return { instanceUuid, accessGrantUuid: __fly_dep_1.asAccessGrantUuid(accessGrantUuid) };
  }

  function destroyStreams(source: SessionStream | undefined, output: SessionStream | undefined): void {
    if (output && !output.destroyed) {
      output.destroy();
    }
    if (source && source !== output && !source.destroyed) {
      source.destroy();
    }
  }

  class DownloadSessionManager {
    sessions = new Map<string, DownloadSession>();
    random: RandomPort;

    constructor(random: RandomPort = __fly_random_0) {
      this.random = random;
    }

    begin(value: SessionIdentityInput | null | undefined): DownloadSession {
      const options: DownloadSession = {
        ...normalizeIdentity(value),
        sessionId: __fly_dep_2.asSessionId(this.random.uuid()),
      };
      this.sessions.set(options.sessionId, options);
      return options;
    }

    attach(value: SessionIdInput, source: SessionStream, output: SessionStream): () => void {
      const session = this.sessions.get(value.sessionId);
      if (
        !session ||
        session.instanceUuid !== value.instanceUuid ||
        session.accessGrantUuid !== value.accessGrantUuid
      ) {
        destroyStreams(source, output);
        throw new AppError("DOWNLOAD_SESSION_MANAGER_ERROR", "Download access grant has been revoked");
      }
      const cleanup = (): void => {
        if (this.sessions.get(value.sessionId) === session) {
          this.sessions.delete(value.sessionId);
        }
        output.off("end", cleanup);
        output.off("close", cleanup);
        output.off("error", cleanup);
        if (source !== output) {
          source.off("close", cleanup);
        }
      };
      session.source = source;
      session.output = output;
      session.cleanup = cleanup;
      output.once("end", cleanup);
      output.once("close", cleanup);
      output.once("error", cleanup);
      if (source !== output) {
        source.once("close", cleanup);
      }
      return cleanup;
    }

    cancel(value: SessionIdInput): boolean {
      const session = this.sessions.get(value.sessionId);
      if (!session) {
        return false;
      }
      session.cleanup?.();
      this.sessions.delete(value.sessionId);
      destroyStreams(session.source, session.output);
      return true;
    }

    revoke(value: SessionIdentityInput | null | undefined): number {
      const identity = normalizeIdentity(value);
      const matched = Array.from(this.sessions.values()).filter(
        (item) => item.instanceUuid === identity.instanceUuid && item.accessGrantUuid === identity.accessGrantUuid
      );
      for (const item of matched) {
        this.cancel(item);
      }
      return matched.length;
    }

    revokeByAccessGrantUuid(value: unknown): number {
      const accessGrantUuid = String(value || "").trim();
      if (!accessGrantUuid) {
        throw new AppError("DOWNLOAD_SESSION_MANAGER_ERROR", "Download access grant identity is incomplete");
      }
      const matched = Array.from(this.sessions.values()).filter((item) => item.accessGrantUuid === accessGrantUuid);
      for (const item of matched) {
        this.cancel(item);
      }
      return matched.length;
    }

    count(filter?: Partial<SessionIdentity>): number {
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

  __fly_exp_0 = DownloadSessionManager;
}
const __fly_api = {
  DownloadSessionManager: __fly_exp_0,
};
export default __fly_api;
