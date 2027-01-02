/**
 * 实例文件下载路由（HEAD / GET `/download/:key/:fileName`）。
 *
 * 从 `server/files-api/instance-file-router` 抽出的下载路由注册；通过 deps 显式注入
 * 任务通行证、票据监视器、下载会话、文件管理器、错误回调等依赖，保持原有路由路径、
 * 注册顺序、错误码与响应行为不变。
 */
import * as zod from "zod";
import type { AppErrorCode } from "@flymanager/contracts/error-codes";
import type { InstanceDownloadTarget } from "@flymanager/contracts/instance-targets";
import * as resultModule from "@flymanager/contracts/result";
import type { Result } from "@flymanager/contracts/types";
import type maxActiveMissionsModule from "../../security/max-active-missions.js";
import type downloadTicketMonitorModule from "../../files/download/download-ticket-monitor.js";
import type downloadSessionManagerModule from "../../files/download/download-session-manager.js";
import type fileManagerModule from "../../files/manager/file-manager.js";
import type throttleProxyModule from "../../files/download/throttle-transform-proxy.js";
import __fly_dep_0 from "../../shared/type-guards.js";

/** 下载路由用到的 Koa 上下文面。 */
interface DownloadKoaContext {
  body: unknown;
  status: number;
  params: Record<string, string>;
  res: {
    headersSent: boolean;
    once(event: string, listener: () => void): unknown;
    removeListener(event: string, listener: () => void): unknown;
  };
  set(field: string, value: string): void;
  request?: { headers?: Record<string, string | string[] | undefined> };
}

/** 下载路由用到的 @koa/router 注册面。 */
interface DownloadRouterLike {
  head(path: string, handler: (ctx: DownloadKoaContext) => Promise<unknown>): unknown;
  get(path: string, handler: (ctx: DownloadKoaContext) => Promise<unknown>): unknown;
}

/** 真实任务通行证/会话/监视器/文件管理器实现类型。 */
type DownloadMissionPassportInstance = InstanceType<typeof maxActiveMissionsModule.MissionPassport>;
type DownloadMissionRecord = NonNullable<ReturnType<DownloadMissionPassportInstance["getMission"]>>;
type DownloadTicketMonitorInstance = InstanceType<typeof downloadTicketMonitorModule.DownloadTicketMonitor>;
type DownloadSessionManagerInstance = InstanceType<typeof downloadSessionManagerModule.DownloadSessionManager>;
type DownloadSessionRecord = ReturnType<DownloadSessionManagerInstance["begin"]>;
type DownloadFileManagerConstructor = typeof fileManagerModule.default;

/** 任务参数经运行时校验后的下载面。 */
interface DownloadMissionParameter {
  instanceUuid: string;
  fileName: string;
  accessGrantUuid?: string | undefined;
  accessLeaseExpiresAt?: unknown;
  allowBackupReadonlyAfterInstanceEnd?: unknown;
}

interface DownloadMission {
  parameter: DownloadMissionParameter;
}

/** 下载路由依赖（由 `server/files-api/instance-file-router` 注入）。 */
interface DownloadRoutesDeps {
  callback(ctx: DownloadKoaContext, event: unknown, status?: number, event2?: unknown, code?: string): void;
  downloadParamsSchema: { safeParse(input: unknown): { success: boolean } };
  getMissionPassport(): DownloadMissionPassportInstance;
  getTicketMonitor(): DownloadTicketMonitorInstance;
  getDownloadSessions(): DownloadSessionManagerInstance;
  getInstance(instanceUuid: string): InstanceDownloadTarget | undefined;
  fileManager(): DownloadFileManagerConstructor;
  translate(key: string, options?: Record<string, unknown>): string;
  AppError: new (code: AppErrorCode, message: string) => Error & { code: string };
  errorMessage(value: unknown): string | undefined;
  errorCodeOf(value: unknown): string | undefined;
  resolveDownloadAccessLeaseExpiresAt(value: {
    accessLeaseExpiresAt: unknown;
    instanceEndAt?: unknown;
    allowBackupReadonlyAfterInstanceEnd?: unknown;
  }): number;
  sendFile: typeof throttleProxyModule.sendFile;
  basename(fileName: string): string;
  forbiddenDownloadFiles():
    | {
        global?: string[];
        dockerImages?: Record<string, string[]>;
      }
    | undefined;
}

let __fly_exp_0;
{
  const asString = __fly_dep_0.asString;
  const downloadMissionParameterSchema = zod.z
    .object({
      instanceUuid: zod.z.string().min(1),
      fileName: zod.z.string().min(1),
      accessGrantUuid: zod.z.unknown().optional(),
      accessLeaseExpiresAt: zod.z.unknown().optional(),
      allowBackupReadonlyAfterInstanceEnd: zod.z.unknown().optional(),
    })
    .passthrough();
  /** 任务登记参数来自客户端；zod 校验必需字段后返回 Result，调用方统一转换为 AppError。 */
  function parseDownloadMission(mission: DownloadMissionRecord): Result<DownloadMission, string> {
    const parsed = downloadMissionParameterSchema.safeParse(mission.parameter);
    if (!parsed.success) {
      return resultModule.err("Access denied: No task found");
    }
    const parameter = parsed.data;
    return resultModule.ok({
      parameter: {
        instanceUuid: parameter.instanceUuid,
        fileName: parameter.fileName,
        accessGrantUuid: asString(parameter.accessGrantUuid),
        accessLeaseExpiresAt: parameter.accessLeaseExpiresAt,
        allowBackupReadonlyAfterInstanceEnd: parameter.allowBackupReadonlyAfterInstanceEnd,
      },
    });
  }
  function readDownloadMission(
    mission: DownloadMissionRecord,
    AppError: DownloadRoutesDeps["AppError"]
  ): DownloadMission {
    const parsed = parseDownloadMission(mission);
    if (!parsed.ok) {
      throw new AppError("FILE_TASK_NOT_FOUND", parsed.error);
    }
    return parsed.value;
  }
  function register(router: DownloadRouterLike, deps: DownloadRoutesDeps): void {
    const {
      callback,
      downloadParamsSchema,
      getMissionPassport,
      getTicketMonitor,
      getDownloadSessions,
      getInstance,
      fileManager,
      translate,
      AppError,
      errorMessage,
      errorCodeOf,
      resolveDownloadAccessLeaseExpiresAt,
      sendFile,
      basename,
      forbiddenDownloadFiles,
    } = deps;
    router.head("/download/:key/:fileName", async (ctx3: DownloadKoaContext) => {
      const value8 = ctx3.params.key;
      try {
        if (!downloadParamsSchema.safeParse(ctx3.params).success) {
          throw new AppError("FILE_INVALID_REQUEST", "Access denied: Invalid download request");
        }
        const missionRecord = getMissionPassport().getMission(value8!, "download");
        if (!missionRecord) {
          throw new AppError("FILE_TASK_NOT_FOUND", "Access denied: No task found");
        }
        const mission = readDownloadMission(missionRecord, AppError);
        const flag5 = getInstance(mission.parameter.instanceUuid);
        if (!flag5) {
          throw new AppError("FILE_INSTANCE_NOT_FOUND", translate("TXT_CODE_http_router.instanceNotExist"));
        }
        const fileName = ctx3.params.fileName!;
        const manager = fileManager();
        if (!manager.checkFileName(fileName)) {
          throw new AppError("FILE_NAME_INVALID", translate("TXT_CODE_http_router.fileNameNotSpec"));
        }
        const instance4 = new manager(flag5.absoluteCwdPath());
        const fileName2 = mission.parameter.fileName;
        if (!instance4.check(fileName2)) {
          throw new AppError("FILE_DESTINATION_INVALID", "Access denied: Invalid destination");
        }
        resolveDownloadAccessLeaseExpiresAt({
          accessLeaseExpiresAt: mission.parameter.accessLeaseExpiresAt,
          instanceEndAt: flag5.config.endTime,
          allowBackupReadonlyAfterInstanceEnd: mission.parameter.allowBackupReadonlyAfterInstanceEnd,
        });
        ctx3.set("Cache-Control", "no-store");
        ctx3.status = 200;
      } catch (err) {
        if (!ctx3.res.headersSent) {
          callback(
            ctx3,
            translate("TXT_CODE_http_router.downloadErr", {
              error: errorMessage(err),
            }),
            500,
            null,
            errorCodeOf(err)
          );
        }
      }
    });
    router.get("/download/:key/:fileName", async (ctx4: DownloadKoaContext) => {
      const value14 = ctx4.params.key;
      const fileName3 = ctx4.params.fileName;
      let begin: DownloadSessionRecord | undefined;
      let flag = false;
      let flag2 = false;
      let flag3 = false;
      try {
        if (!downloadParamsSchema.safeParse(ctx4.params).success) {
          throw new AppError("FILE_INVALID_REQUEST", "Access denied: Invalid download request");
        }
        const consumeMissionRecord = getMissionPassport().consumeMission(value14!, "download");
        if (!consumeMissionRecord) {
          getTicketMonitor().markRejected(value14);
          throw new AppError("FILE_TASK_NOT_FOUND", "Access denied: No task found");
        }
        getTicketMonitor().markAccepted(value14);
        flag3 = true;
        const consumeMission = readDownloadMission(consumeMissionRecord, AppError);
        const accessGrantUuid = String(consumeMission.parameter.accessGrantUuid || "").trim();
        if (accessGrantUuid) {
          begin = getDownloadSessions().begin({
            instanceUuid: consumeMission.parameter.instanceUuid,
            accessGrantUuid: accessGrantUuid,
          });
        }
        const flag6 = getInstance(consumeMission.parameter.instanceUuid);
        if (!flag6) {
          throw new AppError("FILE_INSTANCE_NOT_FOUND", translate("TXT_CODE_http_router.instanceNotExist"));
        }
        const resolveDownloadAccessLeaseExpiresAt2 = resolveDownloadAccessLeaseExpiresAt({
          accessLeaseExpiresAt: consumeMission.parameter.accessLeaseExpiresAt,
          instanceEndAt: flag6.config.endTime,
          allowBackupReadonlyAfterInstanceEnd: consumeMission.parameter.allowBackupReadonlyAfterInstanceEnd,
        });
        const manager = fileManager();
        if (!manager.checkFileName(fileName3!)) {
          throw new AppError("FILE_NAME_INVALID", translate("TXT_CODE_http_router.fileNameNotSpec"));
        }
        const absoluteCwdPath = flag6.absoluteCwdPath();
        const fileName4 = consumeMission.parameter.fileName;
        const instance5 = new manager(absoluteCwdPath);
        if (!instance5.check(fileName4)) {
          throw new AppError("FILE_DESTINATION_INVALID", "Access denied: Invalid destination");
        }
        const openFileForRead = await instance5.openFileForRead(fileName4);
        const absolutePath = openFileForRead.absolutePath;
        const items2: string[] = [];
        const forbiddenConfig = forbiddenDownloadFiles();
        const value22 = forbiddenConfig?.global || [];
        items2.push(...value22);
        if (flag6.config?.docker?.image) {
          const image = flag6.config.docker.image;
          const value24 = forbiddenConfig?.dockerImages?.[image] || [];
          items2.push(...value24);
        }
        const baseName = basename(fileName4);
        if (manager.isFileForbidden(baseName, absolutePath, items2)) {
          await openFileForRead.handle.close();
          throw new AppError("FILE_FORBIDDEN_DOWNLOAD", "此文件禁止下载");
        }
        const downloadSession = begin;
        try {
          await sendFile(
            ctx4,
            absolutePath,
            openFileForRead.handle,
            openFileForRead.stats,
            resolveDownloadAccessLeaseExpiresAt2,
            downloadSession
              ? (value26, value27) => {
                  getDownloadSessions().attach(downloadSession, value26, value27);
                  flag = true;
                  flag2 = true;
                }
              : () => {
                  flag2 = true;
                }
          );
        } catch (err2) {
          await openFileForRead.handle.close();
          throw err2;
        }
      } catch (err3) {
        if (flag3 && !flag2) {
          getTicketMonitor().markFailed(value14);
        }
        if (!ctx4.res.headersSent) {
          callback(
            ctx4,
            translate("TXT_CODE_http_router.downloadErr", {
              error: errorMessage(err3),
            }),
            500,
            null,
            errorCodeOf(err3)
          );
        }
      } finally {
        if (begin && !flag) {
          getDownloadSessions().cancel(begin);
        }
        if (!flag2) {
          getMissionPassport().deleteMission(value14!);
        }
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
