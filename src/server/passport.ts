/**
 * passport 路由（任务/下载/上传/授权码）（security 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { ClockPort } from "@flymanager/contracts/types";
import type MaxActiveMissionsModule from "../security/max-active-missions.js";

/** passport 任务的 parameter（面板下发；字段随任务类型不同）。 */
interface MissionParameter {
  instanceUuid?: string;
  accessGrantUuid?: string;
  leaseExpiresAt?: number;
  [key: string]: unknown;
}

/** 按实例/授权码撤销下载、上传任务时的目标。 */
interface RevokeOptions {
  instanceUuid: string;
  accessGrantUuid: string;
}

/** 可被撤销的上传 writer（见 files/upload/upload-manager）。 */
interface RevocableUploadWriter {
  instanceUuid: string;
  getAffectedPaths(): string[];
  stop(): Promise<void>;
}

/** `security/max-active-missions` 真实导出的任务通行证实例类型。 */
type MissionPassport = InstanceType<typeof MaxActiveMissionsModule.MissionPassport>;

interface DownloadSessionManager {
  revoke(options: RevokeOptions): unknown;
  revokeByAccessGrantUuid(accessGrantUuid: string): unknown;
}

interface UploadSessionManager {
  revoke(options: RevokeOptions): unknown;
  revokeByAccessGrantUuid(accessGrantUuid: string): unknown;
}

interface UploadWriterManager {
  revokeGrantBoundUploads(
    options: RevokeOptions,
    onWriter: (writer: RevocableUploadWriter) => Promise<void>
  ): Promise<unknown>;
  revokeUploadsByAccessGrantUuid(
    accessGrantUuid: string,
    onWriter: (writer: RevocableUploadWriter) => Promise<void>
  ): Promise<unknown>;
}

interface PathLockCoordinator {
  withFilePathLock(instanceUuid: string, paths: string[], action: () => Promise<void>): Promise<unknown>;
}

interface DownloadTicketMonitor {
  register(info: { password: unknown; instanceUuid: unknown; expiresAt: number; maxAttempts: unknown }): void;
  getStatus(info: { password: string; instanceUuid: string }): unknown;
}

/** passport 路由请求体（字段按需归一化，故各字段保持宽松）。 */
interface PassportRequest {
  name?: unknown;
  password?: unknown;
  count?: unknown;
  parameter?: MissionParameter;
  instanceUuid?: unknown;
  accessGrantUuid?: unknown;
}

interface NavigationRouter {
  routerApp: {
    on(event: string, handler: (payload: unknown, ack: PassportRequest) => unknown): void;
  };
}

import type { UploadManagerInstance } from "../files/upload/upload-manager.js";
import __fly_dep_0 from "../platform/i18next-translate.js";
import __fly_dep_1 from "../shared/socket-packet-response.js";
import __fly_dep_2 from "../security/max-active-missions.js";
import __fly_dep_3 from "../security/max-stream-lease.js";
import __fly_dep_4 from "../files/upload/upload-manager.js";
import __fly_dep_5 from "../security/register-stream-access.js";
import __fly_dep_6 from "../files/download/download-session-manager.js";
import __fly_dep_7 from "../files/upload/upload-session-manager.js";
import __fly_dep_8 from "../files/manager/new.js";
import __fly_dep_9 from "../files/download/download-ticket-monitor.js";
import __fly_dep_10 from "../shared/app-error.js";
let __fly_exp_0;
{
  const i18n = __fly_dep_0;
  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: {
      ticketMonitor?: DownloadTicketMonitor;
      downloadSessions?: DownloadSessionManager;
      uploadSessions?: UploadSessionManager;
      pathLocks?: PathLockCoordinator;
      missionPassport?: MissionPassport;
      uploadManager?: UploadManagerInstance;
      clock?: ClockPort;
    }
  ): void {
    const navigation = { routerApp };
    const clock = services?.clock ?? __fly_clock_0;
    const socket = __fly_dep_1;
    let localMissionPassport: MissionPassport | null = null;
    function getMissionPassport(): MissionPassport {
      const injected = services?.missionPassport;
      if (injected) return injected;
      localMissionPassport ||= new __fly_dep_2.MissionPassport();
      return localMissionPassport;
    }
    const instance2 = __fly_dep_3;
    const streamGrants = __fly_dep_5;
    const downloadSessionManager: DownloadSessionManager =
      services?.downloadSessions ?? new __fly_dep_6.DownloadSessionManager();
    const uploadSessionManager: UploadSessionManager =
      services?.uploadSessions ?? new __fly_dep_7.UploadSessionManager();
    const uploadWriterManager: UploadWriterManager = services?.uploadManager as UploadWriterManager;
    if (!uploadWriterManager)
      throw new __fly_dep_10.AppError("SERVICE_NOT_CONFIGURED", "[server/passport] uploadManager service is required");
    let localPathLocks: PathLockCoordinator | null = null;
    function getPathLocks(): PathLockCoordinator {
      const injected = services?.pathLocks;
      if (injected) return injected;
      localPathLocks ||= new __fly_dep_8.FileLockCoordinator();
      return localPathLocks;
    }
    const downloadTicketMonitor: DownloadTicketMonitor =
      services?.ticketMonitor ?? new __fly_dep_9.DownloadTicketMonitor();

    const registerError = () => new Error(i18n.$t("TXT_CODE_passport_router.registerErr"));

    navigation.routerApp.on("passport/register", (payload: unknown, ack: PassportRequest) => {
      if (typeof ack.name !== "string" || typeof ack.password !== "string" || !ack.name || !ack.password) {
        throw registerError();
      }
      const name = ack.name;
      const password = ack.password;
      let parameter = ack.parameter;
      if (name === "download" || name === "upload") {
        const instanceUuid = String(parameter?.instanceUuid || "").trim();
        if (!instanceUuid) {
          throw registerError();
        }
        if (parameter?.accessGrantUuid === undefined) {
          parameter = { ...parameter, instanceUuid };
        } else {
          const accessGrantUuid = String(parameter?.accessGrantUuid || "").trim();
          if (!accessGrantUuid) {
            throw registerError();
          }
          parameter = { ...parameter, instanceUuid, accessGrantUuid };
        }
      } else if (name === "stream_channel") {
        const instanceUuid = String(parameter?.instanceUuid || "").trim();
        if (!instanceUuid) {
          throw registerError();
        }
        const accessGrantUuid = String(parameter?.accessGrantUuid || "").trim() || undefined;
        // 先移除原始 accessGrantUuid（空白值可能来自 ...parameter），再按归一化结果回填/省略。
        const normalizedParameter: Record<string, unknown> = { ...(parameter ?? {}) };
        delete normalizedParameter.accessGrantUuid;
        parameter = {
          ...normalizedParameter,
          instanceUuid,
          ...(accessGrantUuid ? { accessGrantUuid } : {}),
          leaseExpiresAt: instance2.normalizeStreamLeaseExpiresAt(parameter?.leaseExpiresAt, clock.now()),
        };
      }
      const now = clock.now();
      const start = now;
      const end = Math.min(
        now + 300000,
        (name === "stream_channel" ? parameter?.leaseExpiresAt : Number.POSITIVE_INFINITY) ?? Number.NaN
      );
      getMissionPassport().registerMission(password, {
        name,
        count: ack.count === undefined ? 1 : Number(ack.count),
        start,
        end,
        ...(parameter === undefined ? {} : { parameter }),
      });
      if (name === "download") {
        downloadTicketMonitor.register({
          password,
          instanceUuid: parameter?.instanceUuid,
          expiresAt: end,
          maxAttempts: ack.count,
        });
      }
      socket.response(payload, true);
    });

    navigation.routerApp.on("passport/download-status", (payload: unknown, ack: PassportRequest) => {
      const password = String(ack?.password || "").trim();
      const instanceUuid = String(ack?.instanceUuid || "").trim();
      if (!password || password.length > 256 || !instanceUuid) {
        throw registerError();
      }
      socket.response(payload, downloadTicketMonitor.getStatus({ password, instanceUuid }));
    });

    navigation.routerApp.on("passport/revoke-download", (payload: unknown, ack: PassportRequest) => {
      const instanceUuid = String(ack?.instanceUuid || "").trim();
      const accessGrantUuid = String(ack?.accessGrantUuid || "").trim();
      if (!instanceUuid || !accessGrantUuid) {
        throw registerError();
      }
      const options = { instanceUuid, accessGrantUuid };
      socket.response(payload, {
        pendingMissions: getMissionPassport().revokeDownloadMissions(options),
        activeSessions: downloadSessionManager.revoke(options),
      });
    });

    navigation.routerApp.on("passport/revoke-upload", async (payload: unknown, ack: PassportRequest) => {
      const instanceUuid = String(ack?.instanceUuid || "").trim();
      const accessGrantUuid = String(ack?.accessGrantUuid || "").trim();
      if (!instanceUuid || !accessGrantUuid) {
        throw registerError();
      }
      const options = { instanceUuid, accessGrantUuid };
      const pendingMissions = getMissionPassport().revokeUploadMissions(options);
      const activeSessions = uploadSessionManager.revoke(options);
      const activeWriters = await uploadWriterManager.revokeGrantBoundUploads(
        options,
        async (writer: RevocableUploadWriter) => {
          await getPathLocks().withFilePathLock(writer.instanceUuid, writer.getAffectedPaths(), async () => {
            await writer.stop();
          });
        }
      );
      socket.response(payload, { pendingMissions, activeSessions, activeWriters });
    });

    navigation.routerApp.on("passport/revoke-access-grant", async (payload: unknown, ack: PassportRequest) => {
      const accessGrantUuid = String(ack?.accessGrantUuid || "").trim();
      if (!accessGrantUuid) {
        throw registerError();
      }
      const pendingMissions = getMissionPassport().revokeAccessGrantMissions(accessGrantUuid);
      const streamRevocation = streamGrants.revokeStreamAccessGrant(accessGrantUuid);
      const activeDownloads = downloadSessionManager.revokeByAccessGrantUuid(accessGrantUuid);
      const activeUploads = uploadSessionManager.revokeByAccessGrantUuid(accessGrantUuid);
      const activeWriters = await uploadWriterManager.revokeUploadsByAccessGrantUuid(
        accessGrantUuid,
        async (writer: RevocableUploadWriter) => {
          await getPathLocks().withFilePathLock(writer.instanceUuid, writer.getAffectedPaths(), async () => {
            await writer.stop();
          });
        }
      );
      socket.response(payload, {
        pendingMissions,
        ...streamRevocation,
        activeDownloads,
        activeUploads,
        activeWriters,
      });
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
