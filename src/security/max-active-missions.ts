/**
 * 任务通行证与登录会话（security 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { SocketSession } from "@flymanager/contracts/types";
import type MaxStreamLeaseModule from "./max-stream-lease.js";

/** 流租约会话的真实实现类型（`security/max-stream-lease` 的 `StreamLeaseSession`）。 */
type StreamLeaseSession = ReturnType<typeof MaxStreamLeaseModule.ensureStreamLeaseSession>;

/** 面板下发的任务参数；各任务类型只填充自己需要的字段。 */
interface MissionParameter {
  instanceUuid?: string;
  accessGrantUuid?: string;
  leaseExpiresAt?: number;
  fileName?: string;
  uploadDir?: string;
  accessLeaseExpiresAt?: unknown;
  allowBackupReadonlyAfterInstanceEnd?: unknown;
  [key: string]: unknown;
}
interface Mission {
  name: string;
  count: number;
  end: number;
  isDeleted?: boolean;
  parameter?: MissionParameter;
  [key: string]: unknown;
}
/**
 * 任务登录事件：真实 socket 会话（`Session` 来自 types.ts 的 `SocketSession`），
 * session 可能缺失，由本模块在入口做运行时校验。
 */
type MissionEvent = Pick<SocketSession, "session"> & { socket: { id: string } };
type AccessGrantLike = { instanceUuid?: unknown; accessGrantUuid?: unknown };

const MAX_ACTIVE_MISSIONS = 512;
const MIN_MISSION_COUNT = 1;
const MAX_MISSION_COUNT = 10;
const LOGIN_BY_TOP_LEVEL = "TOP_LEVEL";
const LOGIN_FROM_STREAM = "STREAM";

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "./max-stream-lease.js";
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

  const instance = __fly_dep_1;

  __fly_exp_0 = MAX_ACTIVE_MISSIONS;
  __fly_exp_1 = MIN_MISSION_COUNT;
  __fly_exp_2 = MAX_MISSION_COUNT;

  class MissionPassport {
    missions = new Map<string, Mission>();
    now: () => number;
    maxMissions: number;

    constructor(now: () => number = Date.now, maxMissions: number = MAX_ACTIVE_MISSIONS) {
      this.now = now;
      this.maxMissions = Math.max(1, Math.floor(maxMissions));
      const timer = setInterval(() => this.removeExpired(), 60000);
      timer.unref?.();
    }

    removeExpired(): number {
      let removed = 0;
      for (const [key, mission] of this.missions) {
        if (mission.isDeleted || !(mission.end >= this.now())) {
          this.missions.delete(key);
          removed += 1;
        }
      }
      return removed;
    }

    registerMission(password: string, mission: Mission): void {
      this.removeExpired();
      if (this.missions.has(password)) {
        throw new AppError("MAX_ACTIVE_MISSIONS_ERROR", "Duplicate primary key, failed to create task");
      }
      if (this.missions.size >= this.maxMissions) {
        throw new AppError("MAX_ACTIVE_MISSIONS_ERROR", "Too many active missions");
      }
      const count = mission.count === undefined ? MIN_MISSION_COUNT : Number(mission.count);
      if (!Number.isSafeInteger(count) || count < MIN_MISSION_COUNT || count > MAX_MISSION_COUNT) {
        throw new AppError("MAX_ACTIVE_MISSIONS_ERROR", "DMN-10: invalid mission count");
      }
      mission.count = count;
      this.missions.set(password, mission);
    }

    getMission(password: string, name: string): Mission | null {
      const mission = this.missions.get(password);
      if (!mission) {
        return null;
      }
      if (mission.isDeleted || mission.end < this.now()) {
        this.missions.delete(password);
        return null;
      }
      return mission.name === name ? mission : null;
    }

    peekMission(password: string, name: string): Mission | null {
      return this.getMission(password, name);
    }

    consumeMission(password: string, name: string): Mission | null {
      const mission = this.peekMission(password, name);
      if (!mission) {
        return null;
      }
      const count = Number(mission.count);
      if (!Number.isSafeInteger(count) || count < MIN_MISSION_COUNT || count > MAX_MISSION_COUNT) {
        this.missions.delete(password);
        return null;
      }
      if (count === MIN_MISSION_COUNT) {
        this.missions.delete(password);
      } else {
        mission.count = count - 1;
      }
      return mission;
    }

    takeMission(password: string, name: string): Mission | null {
      const mission = this.getMission(password, name);
      if (mission) {
        this.missions.delete(password);
        return mission;
      }
      return null;
    }

    deleteMission(password: string): boolean {
      return this.missions.delete(password);
    }

    revokeGrantBoundMissions(name: string, grant: AccessGrantLike): number {
      const instanceUuid = String(grant.instanceUuid || "").trim();
      const accessGrantUuid = String(grant.accessGrantUuid || "").trim();
      if (!instanceUuid || !accessGrantUuid) {
        throw new AppError("MAX_ACTIVE_MISSIONS_ERROR", "Download access grant identity is incomplete");
      }
      let removed = 0;
      for (const [key, mission] of this.missions) {
        if (
          mission.name === name &&
          String(mission.parameter?.instanceUuid || "").trim() === instanceUuid &&
          String(mission.parameter?.accessGrantUuid || "").trim() === accessGrantUuid
        ) {
          this.missions.delete(key);
          removed += 1;
        }
      }
      return removed;
    }

    revokeDownloadMissions(grant: AccessGrantLike): number {
      return this.revokeGrantBoundMissions("download", grant);
    }

    revokeUploadMissions(grant: AccessGrantLike): number {
      return this.revokeGrantBoundMissions("upload", grant);
    }

    revokeAccessGrantMissions(accessGrantUuid: unknown): { stream: number; download: number; upload: number } {
      const trimmed = String(accessGrantUuid || "").trim();
      if (!trimmed) {
        throw new AppError("MAX_ACTIVE_MISSIONS_ERROR", "Access grant identity is incomplete");
      }
      const result = { stream: 0, download: 0, upload: 0 };
      for (const [key, mission] of this.missions) {
        if (String(mission.parameter?.accessGrantUuid || "").trim() !== trimmed) {
          continue;
        }
        if (mission.name === "stream_channel") {
          result.stream += 1;
        } else if (mission.name === "download") {
          result.download += 1;
        } else if (mission.name === "upload") {
          result.upload += 1;
        } else {
          continue;
        }
        this.missions.delete(key);
      }
      return result;
    }
  }

  __fly_exp_3 = MissionPassport;
  __fly_exp_4 = LOGIN_BY_TOP_LEVEL;
  __fly_exp_5 = LOGIN_FROM_STREAM;

  /** 校验登录事件确实带有 session；缺失时抛出与缺少会话一致的错误。 */
  function requireSession(
    event: MissionEvent
  ): Record<string, unknown> & { stream?: StreamLeaseSession; key?: string } {
    const session = event.session;
    if (!session) {
      throw new AppError("MAX_ACTIVE_MISSIONS_ERROR", "Session does not exist");
    }
    return session;
  }

  function ensureStreamSession(event: MissionEvent): StreamLeaseSession {
    const session = requireSession(event);
    session.stream ||= {};
    return instance.ensureStreamLeaseSession(session.stream);
  }

  function bindStreamInstance(
    event: MissionEvent,
    instanceUuid: string,
    expiresAt: unknown,
    accessGrantUuid?: string,
    now?: (() => number) | undefined
  ): StreamLeaseSession {
    const stream = ensureStreamSession(event);
    instance.bindStreamLease(stream, instanceUuid, expiresAt, now?.() ?? __fly_clock_0.now(), accessGrantUuid);
    return stream;
  }

  function markLogin(event: MissionEvent, loginType: string): void {
    Object.assign(requireSession(event), { id: event.socket.id, login: true, type: loginType });
  }

  __fly_exp_6 = bindStreamInstance;
  __fly_exp_7 = function loginSuccessful(event: MissionEvent, key: string): Record<string, unknown> {
    markLogin(event, LOGIN_BY_TOP_LEVEL);
    const session = requireSession(event);
    session.key = key;
    ensureStreamSession(event).check = false;
    return session;
  };
  __fly_exp_8 = function streamLoginSuccessful(
    event: MissionEvent,
    instanceUuid: string,
    expiresAt: unknown,
    accessGrantUuid?: string,
    now?: (() => number) | undefined
  ): Record<string, unknown> {
    markLogin(event, LOGIN_FROM_STREAM);
    bindStreamInstance(event, instanceUuid, expiresAt, accessGrantUuid, now);
    return requireSession(event);
  };
}
const __fly_api = {
  MAX_ACTIVE_MISSIONS: __fly_exp_0,
  MIN_MISSION_COUNT: __fly_exp_1,
  MAX_MISSION_COUNT: __fly_exp_2,
  MissionPassport: __fly_exp_3,
  LOGIN_BY_TOP_LEVEL: __fly_exp_4,
  LOGIN_FROM_STREAM: __fly_exp_5,
  bindStreamInstance: __fly_exp_6,
  loginSuccessful: __fly_exp_7,
  streamLoginSuccessful: __fly_exp_8,
};
export default __fly_api;
