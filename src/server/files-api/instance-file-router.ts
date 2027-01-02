import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "@koa/router";
import __fly_ext_2 from "../../platform/file-system.js";
import __fly_ext_3 from "path";
import __fly_ext_4 from "stream/promises";
import * as __fly_ext_5 from "zod";
import type { KoaMiddleware } from "../../module-shapes.js";
import type { WriteStream } from "node:fs";

import type { InstanceTasksInstance } from "../../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { UploadManagerInstance } from "../../files/upload/upload-manager.js";
import __fly_dep_0 from "./daemon-index-html.js";
import __fly_dep_1 from "../../files/upload/upload-lease-expired.js";
import __fly_dep_3 from "../../platform/i18next-translate.js";
import __fly_dep_4 from "../../security/max-active-missions.js";
import __fly_dep_5 from "../../files/download/download-ticket-monitor.js";
import __fly_dep_6 from "../../files/manager/new.js";
import __fly_dep_7 from "../../files/manager/file-manager.js";
import __fly_dep_9 from "../../files/upload/upload-manager.js";
import __fly_dep_10 from "../../files/upload/max-upload-bytes.js";
import __fly_dep_11 from "../../files/manager/check-name-clear.js";
import __fly_dep_12 from "../../files/download/throttle-transform-proxy.js";
import __fly_dep_13 from "../../shared/sanitize-client-error.js";
import __fly_dep_14 from "../../shared/app-error.js";
import __fly_dep_15 from "../../files/manager/resolve-owner-apply.js";
import __fly_dep_16 from "../../files/download/resolve-download-access.js";
import __fly_dep_17 from "../../files/download/download-session-manager.js";
import __fly_dep_18 from "../../files/upload/upload-session-manager.js";
import __fly_dep_19 from "./instance-file-download-routes.js";
import __fly_dep_20 from "../../shared/type-guards.js";
import __fly_dep_21 from "../../shared/upload-token.js";
import * as resultModule from "@flymanager/contracts/result";
import type { ClockPort, RandomPort, Result } from "@flymanager/contracts/types";

/** formidable 解析出的上传文件面（本模块实际读取的字段）。 */
interface UploadedFile {
  filepath: string;
  originalFilename?: string;
  size?: number;
}

/** Koa 上下文在本模块用到的面。 */
interface KoaContext {
  body: unknown;
  status: number;
  params: Record<string, string>;
  query: Record<string, unknown>;
  res: {
    headersSent: boolean;
    once(event: string, listener: () => void): unknown;
    removeListener(event: string, listener: () => void): unknown;
  };
  set(field: string, value: string): void;
  request: {
    files?: { file?: UploadedFile | UploadedFile[] };
    headers?: Record<string, string | string[] | undefined>;
  };
  response: { set(field: string, value: string): void; status?: number; body?: unknown };
}

/** @koa/router 实例在本模块用到的注册面。 */
interface KoaRouterLike {
  all(path: string, handler: (ctx: KoaContext) => Promise<unknown>): unknown;
  get(path: string, handler: (ctx: KoaContext) => Promise<unknown>): unknown;
  head(path: string, handler: (ctx: KoaContext) => Promise<unknown>): unknown;
  post(path: string, handler: (ctx: KoaContext) => Promise<unknown>): unknown;
  routes(): KoaMiddleware;
  allowedMethods(): KoaMiddleware;
}
type KoaRouterConstructor = new () => KoaRouterLike;

/** 真实的任务通行证与会话/锁实现类型（来自各自模块的导出类）。 */
type MissionPassportInstance = InstanceType<typeof __fly_dep_4.MissionPassport>;
type MissionRecord = NonNullable<ReturnType<MissionPassportInstance["takeMission"]>>;
type DownloadTicketMonitorInstance = InstanceType<typeof __fly_dep_5.DownloadTicketMonitor>;
type DownloadSessionManagerInstance = InstanceType<typeof __fly_dep_17.DownloadSessionManager>;
type UploadSessionManagerInstance = InstanceType<typeof __fly_dep_18.UploadSessionManager>;
type UploadSessionRecord = ReturnType<UploadSessionManagerInstance["begin"]>;
type FileLockCoordinatorInstance = InstanceType<typeof __fly_dep_6.FileLockCoordinator>;

/** 文件路由与上传中间件共享的传输服务（由组合根注入）。 */
interface TransferServices {
  clock?: ClockPort;
  random?: RandomPort;
  ticketMonitor?: DownloadTicketMonitorInstance;
  downloadSessions?: DownloadSessionManagerInstance;
  uploadSessions?: UploadSessionManagerInstance;
  pathLocks?: FileLockCoordinatorInstance;
  missionPassport?: MissionPassportInstance;
  instanceTasks?: InstanceTasksInstance;
  globalConfiguration?: GlobalConfigurationInstance;
  uploadManager?: UploadManagerInstance;
}

let __fly_exp_0;
let __fly_exp_1;
{
  const asRecord = __fly_dep_20.asRecord;
  const asString = __fly_dep_20.asString;

  /** 任务参数经运行时校验后的上传面（字段来自客户端登记的任务）。 */
  interface UploadMissionParameter {
    instanceUuid: string;
    uploadDir: string;
    fileName?: string | undefined;
    accessGrantUuid?: string | undefined;
    accessLeaseExpiresAt?: unknown;
    allowBackupReadonlyAfterInstanceEnd?: unknown;
  }
  interface UploadMission {
    parameter: UploadMissionParameter;
    end: number;
  }
  const koaRouter = __fly_ext_0 as KoaRouterConstructor;
  const fsExtra = __fly_ext_2;
  const path = __fly_ext_3;
  const streamPromises = __fly_ext_4;
  const content = __fly_dep_0;
  const file = __fly_dep_1;
  const i18n = __fly_dep_3;
  const missionModule = __fly_dep_4;
  let transferMissionPassport: MissionPassportInstance | null = null;
  function getMissionPassport(): MissionPassportInstance {
    const injected = transferServices?.missionPassport;
    if (injected) return injected;
    transferMissionPassport ||= new missionModule.MissionPassport();
    return transferMissionPassport;
  }
  const ticketMonitorModule = __fly_dep_5;
  let transferTicketMonitor: DownloadTicketMonitorInstance | null = null;
  let transferDownloadSessions: DownloadSessionManagerInstance | null = null;
  let transferUploadSessions: UploadSessionManagerInstance | null = null;
  let transferPathLocks: FileLockCoordinatorInstance | null = null;
  let transferServices: TransferServices | null = null;
  function getClock(): ClockPort {
    return transferServices?.clock ?? __fly_clock_0;
  }
  function getRandom(): RandomPort {
    return transferServices?.random ?? __fly_random_0;
  }
  __fly_exp_0 = (services: TransferServices = {}): void => {
    transferServices = services;
  };
  function getTicketMonitor(): DownloadTicketMonitorInstance {
    const injected = transferServices?.ticketMonitor;
    if (injected) return injected;
    transferTicketMonitor ||= new ticketMonitorModule.DownloadTicketMonitor();
    return transferTicketMonitor;
  }
  function getDownloadSessions(): DownloadSessionManagerInstance {
    const injected = transferServices?.downloadSessions;
    if (injected) return injected;
    transferDownloadSessions ||= new downloadSessionModule.DownloadSessionManager(getRandom());
    return transferDownloadSessions;
  }
  function getUploadSessions(): UploadSessionManagerInstance {
    const injected = transferServices?.uploadSessions;
    if (injected) return injected;
    transferUploadSessions ||= new uploadSessionModule.UploadSessionManager(getClock(), getRandom());
    return transferUploadSessions;
  }
  const fileLockModule = __fly_dep_6;
  function getPathLocks(): FileLockCoordinatorInstance {
    const injected = transferServices?.pathLocks;
    if (injected) return injected;
    transferPathLocks ||= new fileLockModule.FileLockCoordinator();
    return transferPathLocks;
  }
  const fileManager = __fly_dep_7;
  function getInstanceTasks(): InstanceTasksInstance {
    const injected = transferServices?.instanceTasks;
    if (!injected)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/instance-file-router] instanceTasks service is required"
      );
    return injected;
  }
  function getGlobalConfiguration(): GlobalConfigurationInstance {
    const injected = transferServices?.globalConfiguration;
    if (!injected)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/instance-file-router] globalConfiguration service is required"
      );
    return injected;
  }
  function getUploadManager(): UploadManagerInstance {
    const injected = transferServices?.uploadManager;
    if (!injected)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/instance-file-router] uploadManager service is required"
      );
    return injected;
  }
  const uploadManagerModule = __fly_dep_9;
  const file3 = __fly_dep_10;
  const fileNames = __fly_dep_11;
  const proxy = __fly_dep_12;
  const utils = __fly_dep_13;
  const appError = __fly_dep_14;
  const AppError = appError.AppError;
  const errorMessage = appError.errorMessage;
  /** 任务登记参数来自客户端；zod 校验必需字段后返回 Result，调用方统一转换为 AppError。 */
  function parseUploadMission(mission: MissionRecord): Result<UploadMission, string> {
    if (!uploadMissionParameterSchema.safeParse(mission.parameter).success) {
      return resultModule.err("Access denied: No task found");
    }
    const parameter = asRecord(mission.parameter);
    const instanceUuid = asString(parameter.instanceUuid);
    const uploadDir = asString(parameter.uploadDir);
    if (!instanceUuid || !uploadDir) {
      return resultModule.err("Access denied: No task found");
    }
    return resultModule.ok({
      end: mission.end,
      parameter: {
        instanceUuid,
        uploadDir,
        fileName: asString(parameter.fileName),
        accessGrantUuid: asString(parameter.accessGrantUuid),
        accessLeaseExpiresAt: parameter.accessLeaseExpiresAt,
        allowBackupReadonlyAfterInstanceEnd: parameter.allowBackupReadonlyAfterInstanceEnd,
      },
    });
  }
  function readUploadMission(mission: MissionRecord): UploadMission {
    const parsed = parseUploadMission(mission);
    if (!parsed.ok) {
      throw new AppError("FILE_TASK_NOT_FOUND", parsed.error);
    }
    return parsed.value;
  }
  interface ZodStringLike extends ZodSchemaLike {
    min(value: number): ZodStringLike;
    max(value: number): ZodStringLike;
    optional(): ZodSchemaLike;
  }
  interface ZodSchemaLike {
    safeParse(input: unknown): { success: boolean };
  }
  interface ZodObjectLike extends ZodSchemaLike {
    passthrough(): ZodObjectLike;
  }
  const zod = __fly_ext_5 as unknown as {
    z: {
      string(): ZodStringLike;
      object(shape: Record<string, ZodSchemaLike>): ZodObjectLike;
    };
  };
  const optionalQueryString = (maxLength: number): ZodSchemaLike => zod.z.string().max(maxLength).optional();
  const uploadNewQuerySchema = zod.z
    .object({
      filename: optionalQueryString(4096),
      size: optionalQueryString(32),
      overwrite: optionalQueryString(16),
      expectedUploadId: optionalQueryString(256),
      resumeToken: optionalQueryString(4096),
      unzip: optionalQueryString(16),
      code: optionalQueryString(64),
      stop: optionalQueryString(16),
      stopToken: optionalQueryString(4096),
    })
    .passthrough();
  const uploadPieceQuerySchema = zod.z
    .object({
      offset: optionalQueryString(32),
      uploadToken: optionalQueryString(4096),
    })
    .passthrough();
  const uploadMissionParameterSchema = zod.z
    .object({
      instanceUuid: zod.z.string().min(1),
      uploadDir: zod.z.string().min(1),
    })
    .passthrough();
  const downloadParamsSchema = zod.z
    .object({
      key: zod.z.string().min(1).max(256),
      fileName: zod.z.string().min(1).max(1024),
    })
    .passthrough();
  const instanceOwner = __fly_dep_15;
  const file4 = __fly_dep_16;
  const downloadSessionModule = __fly_dep_17;
  const uploadSessionModule = __fly_dep_18;
  const downloadRoutes = __fly_dep_19;
  function callback(
    ctx: KoaContext,
    event: unknown,
    status: number = 500,
    event2: unknown = null,
    code?: string
  ): void {
    const items = [
      getGlobalConfiguration().config.key,
      getGlobalConfiguration().config.adminKey,
      getGlobalConfiguration().config.proxyService?.tunnel?.key,
      getGlobalConfiguration().config.proxyService?.tunnel?.password,
      getGlobalConfiguration().config.proxyService?.pool?.provider?.key,
    ];
    ctx.status = status;
    ctx.body = {
      status: status,
      message: (0, utils.sanitizeClientErrorPayload)(event, items),
      data: (0, utils.sanitizeClientErrorPayload)(event2, items),
      time: getClock().now(),
      ...(code ? { code: code } : {}),
    };
  }
  function createInstanceFileRouter(): KoaRouterLike {
    const instance3 = new koaRouter();
    instance3.all("/", async (ctx2: KoaContext) => {
      ctx2.body = content.DAEMON_INDEX_HTML;
      ctx2.status = 200;
    });
    downloadRoutes.register(instance3, {
      callback,
      downloadParamsSchema,
      getMissionPassport,
      getTicketMonitor,
      getDownloadSessions,
      getInstance: (instanceUuid: string) => getInstanceTasks().getInstance(instanceUuid),
      fileManager: () => fileManager.default,
      translate: (key: string, options?: Record<string, unknown>) => (0, i18n.$t)(key, options),
      AppError,
      errorMessage,
      errorCodeOf: (value: unknown) => appError.errorCodeOf(value),
      resolveDownloadAccessLeaseExpiresAt: (value) => (0, file4.resolveDownloadAccessLeaseExpiresAt)(value),
      sendFile: (ctx, fileName, handle, stat, lease, onStream, onFinish) =>
        (0, proxy.sendFile)(ctx, fileName, handle, stat, lease, onStream, onFinish, getGlobalConfiguration()),
      basename: (fileName: string) => path.basename(fileName),
      forbiddenDownloadFiles: () => getGlobalConfiguration().config.forbiddenDownloadFiles,
    });
    instance3.post("/upload/:key", async (db: KoaContext) => {
      const value28 = String(db.params.key);
      const flag7 = Boolean(db.query.unzip);
      const value30 = String(db.query.code);
      let flag8: UploadedFile | UploadedFile[] | undefined;
      let begin2: UploadSessionRecord | undefined;
      try {
        const takeMission = getMissionPassport().takeMission(value28, "upload");
        if (!takeMission) {
          throw new AppError("FILE_TASK_NOT_FOUND", "Access denied: No task found");
        }
        const uploadMission = readUploadMission(takeMission);
        const flag9 = getInstanceTasks().getInstance(uploadMission.parameter.instanceUuid);
        if (!flag9) {
          throw new AppError("FILE_INSTANCE_NOT_FOUND", "Access denied: No instance found");
        }
        const resolveUploadWriterLeaseExpiresAt = (0, file3.resolveUploadWriterLeaseExpiresAt)({
          missionExpiresAt: uploadMission.end,
          accessLeaseExpiresAt: uploadMission.parameter.accessLeaseExpiresAt,
          instanceEndAt: flag9.config.endTime,
        });
        const uploadSession = getUploadSessions().begin(
          {
            instanceUuid: uploadMission.parameter.instanceUuid,
            accessGrantUuid: uploadMission.parameter.accessGrantUuid,
          },
          resolveUploadWriterLeaseExpiresAt
        );
        begin2 = uploadSession;
        const filePath = uploadMission.parameter.uploadDir;
        const absoluteCwdPath2 = flag9.absoluteCwdPath();
        const instanceFileOwner = await (0, instanceOwner.resolveInstanceFileOwner)(flag9);
        flag8 = db.request.files?.file;
        if (flag8) {
          let value36: UploadedFile;
          if (flag8 instanceof Array) {
            value36 = flag8[0]!;
          } else {
            if (!flag8) {
              throw new AppError("FILE_EMPTY_UPLOAD", "Empty File!");
            }
            value36 = flag8;
          }
          const originalFilename = value36.originalFilename || "";
          if (!fileManager.default.checkFileName(path.basename(originalFilename))) {
            throw new AppError("FILE_NAME_INVALID", "Access denied: Malformed file name");
          }
          const instance6 = new fileManager.default(
            absoluteCwdPath2,
            flag9.config.fileCode,
            flag9.instanceUuid === getInstanceTasks().GLOBAL_INSTANCE_UUID,
            instanceFileOwner,
            getGlobalConfiguration()
          );
          const extname = path.extname(originalFilename);
          const basename2 = path.basename(originalFilename, extname);
          let filePath2 = basename2 + extname;
          let num = 1;
          while (
            fsExtra.existsSync(instance6.toAbsolutePath(path.normalize(path.join(filePath, filePath2)))) &&
            db.query.overwrite === "false"
          ) {
            filePath2 = num === 1 ? basename2 + "-copy" + extname : basename2 + "-copy-" + num + extname;
            num++;
          }
          const filePath3 = path.normalize(path.join(filePath, filePath2));
          if (!instance6.checkPath(filePath3)) {
            throw new AppError("FILE_DESTINATION_INVALID", "Access denied: Invalid destination");
          }
          const toAbsolutePath = instance6.toAbsolutePath(filePath3);
          await getPathLocks().withFilePathLock(
            flag9.instanceUuid,
            flag7 ? [toAbsolutePath, absoluteCwdPath2] : toAbsolutePath,
            async () => {
              const openVerifiedUploadTempFile = await (0, file3.openVerifiedUploadTempFile)(
                value36.filepath,
                file3.MAX_LEGACY_UPLOAD_BYTES
              );
              try {
                const readStream = openVerifiedUploadTempFile.handle.createReadStream({
                  autoClose: false,
                });
                const openFileForWrite = await instance6.openFileForWrite(filePath3);
                let writeStream: WriteStream | undefined;
                let attach: (() => void) | undefined;
                let flag4 = false;
                try {
                  writeStream = openFileForWrite.handle.createWriteStream({
                    autoClose: false,
                  });
                  attach = getUploadSessions().attach(uploadSession, readStream, writeStream);
                  await (0, streamPromises.pipeline)(readStream, writeStream);
                  getUploadSessions().assertActive(uploadSession);
                  flag4 = true;
                } finally {
                  if (attach != null) {
                    attach();
                  }
                  if (writeStream != null) {
                    writeStream.destroy();
                  }
                  readStream.destroy();
                  if (!flag4) {
                    await openFileForWrite.handle.truncate(0).catch(() => {});
                  }
                  await openFileForWrite.handle.close().catch(() => {});
                }
              } finally {
                await openVerifiedUploadTempFile.handle.close().catch(() => {});
              }
              if (flag7) {
                getUploadSessions().assertActive(uploadSession);
                const instance7 = new fileManager.default(
                  flag9.absoluteCwdPath(),
                  flag9.config.fileCode,
                  flag9.instanceUuid === getInstanceTasks().GLOBAL_INSTANCE_UUID,
                  instanceFileOwner,
                  getGlobalConfiguration()
                );
                await instance7.unzip(toAbsolutePath, ".", value30);
              }
            }
          );
          db.body = "OK";
          return;
        }
        callback(db, "Access denied: No file found", 500, null, "FILE_NO_FILE");
      } catch (err4) {
        callback(db, errorMessage(err4), 500, null, appError.errorCodeOf(err4));
      } finally {
        if (begin2) {
          getUploadSessions().cancel(begin2);
        }
        getMissionPassport().deleteMission(value28);
        if (flag8) {
          (0, fileNames.clearUploadFiles)(flag8);
        }
      }
    });
    instance3.post("/upload-new/:key", async (db2: KoaContext) => {
      if (!uploadNewQuerySchema.safeParse(db2.query).success) {
        callback(db2, "Access denied: Invalid upload request", 500, null, "FILE_INVALID_REQUEST");
        return;
      }
      const value42 = String(db2.params.key);
      const value43 = Boolean(db2.query.unzip);
      const value44 = String(db2.query.code);
      const decodeURIComponent2 = decodeURIComponent(String(db2.query.filename));
      let begin3: UploadSessionRecord | undefined;
      try {
        if (db2.query.stop) {
          const flag10 = getUploadManager().get(value42);
          if (!flag10) {
            throw new AppError("FILE_TASK_NOT_FOUND", "Access denied: No task found");
          }
          if (!(0, uploadManagerModule.matchesUploadToken)(flag10, db2.query.stopToken)) {
            throw new AppError("FILE_STOP_TOKEN_INVALID", "Access denied: Invalid upload stop token");
          }
          if (
            !new fileManager.default(flag10.cwd, undefined, false, undefined, getGlobalConfiguration()).checkPath(
              flag10.path
            )
          ) {
            throw new AppError("FILE_DESTINATION_INVALID", "Access denied: Invalid destination");
          }
          await getPathLocks().withFilePathLock(flag10.instanceUuid, flag10.path, async () => {
            await flag10.stop();
            getUploadManager().delete(value42);
          });
          db2.body = "OK";
          return;
        }
        const takeMission2 = getMissionPassport().takeMission(value42, "upload");
        if (!takeMission2) {
          throw new AppError("FILE_TASK_NOT_FOUND", "Access denied: No task found");
        }
        const uploadMission2 = readUploadMission(takeMission2);
        const flag11 = getInstanceTasks().getInstance(uploadMission2.parameter.instanceUuid);
        if (!flag11) {
          throw new AppError("FILE_INSTANCE_NOT_FOUND", "Access denied: No instance found");
        }
        const assertValidUploadSize = (0, file3.assertValidUploadSize)(db2.query.size);
        const id = String(db2.query.expectedUploadId || "").trim();
        const resolveUploadWriterLeaseExpiresAt2 = (0, file3.resolveUploadWriterLeaseExpiresAt)({
          missionExpiresAt: uploadMission2.end,
          accessLeaseExpiresAt: uploadMission2.parameter.accessLeaseExpiresAt,
          instanceEndAt: flag11.config.endTime,
        });
        const uploadSession2 = getUploadSessions().begin(
          {
            instanceUuid: uploadMission2.parameter.instanceUuid,
            accessGrantUuid: uploadMission2.parameter.accessGrantUuid,
          },
          resolveUploadWriterLeaseExpiresAt2
        );
        begin3 = uploadSession2;
        const uploadDir = uploadMission2.parameter.uploadDir;
        const absoluteCwdPath3 = flag11.absoluteCwdPath();
        const instanceFileOwner2 = await (0, instanceOwner.resolveInstanceFileOwner)(flag11);
        const overwrite = db2.query.overwrite !== "false";
        const writer = id ? getUploadManager().get(id) : undefined;
        if (id && !writer) {
          throw new AppError("FILE_WRITER_RENEWAL_REJECTED", "Access denied: Upload writer can no longer be renewed");
        }
        const path2 = writer
          ? writer.path
          : await file.default.getPath(
              absoluteCwdPath3,
              uploadDir,
              decodeURIComponent2,
              overwrite,
              getGlobalConfiguration()
            );
        const withFilePathLock = await getPathLocks().withFilePathLock(flag11.instanceUuid, path2, async () => {
          getUploadSessions().assertActive(uploadSession2);
          if (writer && getUploadManager().get(id) !== writer) {
            throw new AppError("FILE_WRITER_RENEWAL_REJECTED", "Access denied: Upload writer can no longer be renewed");
          }
          let byPath = writer
            ? {
                id: id,
                writer: writer,
              }
            : getUploadManager().getByPath(path2);
          if (id && (!byPath || byPath.id !== id)) {
            throw new AppError("FILE_WRITER_RENEWAL_REJECTED", "Access denied: Upload writer can no longer be renewed");
          }
          if (byPath) {
            if (!byPath.writer.matchesAccessGrant(uploadMission2.parameter.accessGrantUuid)) {
              throw new AppError(
                "FILE_ACCESS_GRANT_MISMATCH",
                "Access denied: Upload writer belongs to a different access grant"
              );
            }
            (0, file3.assertUploadResumeAuthorized)(byPath.writer, flag11.instanceUuid, db2.query.resumeToken);
            await byPath.writer.assertActiveLease();
            if (assertValidUploadSize !== byPath.writer.size) {
              if (id) {
                throw new AppError(
                  "FILE_WRITER_RENEWAL_REJECTED",
                  "Access denied: Upload writer can no longer be renewed"
                );
              }
              await byPath.writer.stop();
              byPath = undefined;
            } else {
              await byPath.writer.renewLease(resolveUploadWriterLeaseExpiresAt2);
            }
          }
          if (!byPath) {
            const writer2 = new file.default(
              flag11.instanceUuid,
              absoluteCwdPath3,
              decodeURIComponent2,
              assertValidUploadSize,
              value43,
              value44,
              path2,
              value42,
              resolveUploadWriterLeaseExpiresAt2,
              instanceFileOwner2,
              undefined,
              String(uploadMission2.parameter.accessGrantUuid || "").trim() || undefined,
              getGlobalConfiguration(),
              getUploadManager(),
              getClock()
            );
            writer2.stopToken = __fly_dep_21.asUploadStopToken(getRandom().uuid());
            writer2.resumeToken = __fly_dep_21.asUploadResumeToken(getRandom().uuid());
            getUploadSessions().assertActive(uploadSession2);
            const id2 = getUploadManager().add(writer2);
            try {
              await writer2.init();
              await writer2.completeEmptyUpload();
            } catch (err5) {
              await writer2.stop().catch(() => {});
              getUploadManager().delete(id2);
              throw err5;
            }
            byPath = {
              id: id2,
              writer: writer2,
            };
          }
          return byPath;
        });
        getUploadSessions().cancel(uploadSession2);
        begin3 = undefined;
        await withFilePathLock.writer.assertActiveLease();
        db2.body = {
          data: {
            id: withFilePathLock.id,
            stopToken: withFilePathLock.writer.stopToken,
            resumeToken: withFilePathLock.writer.resumeToken,
            leaseExpiresAt: withFilePathLock.writer.leaseExpiresAt,
            received: withFilePathLock.writer.received,
          },
          status: 200,
        };
        return;
      } catch (err6) {
        db2.response.set("Access-Control-Allow-Origin", "*");
        db2.response.set("Access-Control-Allow-Methods", "POST, GET, PUT, DELETE, OPTIONS");
        db2.response.set(
          "Access-Control-Allow-Headers",
          "Content-Type, Cookie, Accept-Encoding, User-Agent, Host, Referer, X-Requested-With, Accept, Accept-Language, Cache-Control, Connection, X-Request-Token"
        );
        callback(db2, errorMessage(err6), 500, null, appError.errorCodeOf(err6));
      } finally {
        if (begin3) {
          getUploadSessions().cancel(begin3);
        }
        getMissionPassport().deleteMission(value42);
      }
    });
    instance3.post("/upload-piece/:id", async (db3: KoaContext) => {
      if (!uploadPieceQuerySchema.safeParse(db3.query).success) {
        callback(db3, "Access denied: Invalid upload request", 500, null, "FILE_INVALID_REQUEST");
        return;
      }
      const value54 = String(db3.params.id);
      const value55 = Number(db3.query.offset);
      const flag12 = db3.request.files?.file;
      try {
        if (!flag12) {
          callback(db3, "Access denied: No file found", 500, null, "FILE_NO_FILE");
          return;
        }
        let value57: UploadedFile;
        if (flag12 instanceof Array) {
          value57 = flag12[0]!;
        } else {
          if (!flag12) {
            throw new AppError("FILE_EMPTY_UPLOAD", "Empty File!");
          }
          value57 = flag12;
        }
        const flag13 = getUploadManager().get(value54);
        if (!flag13) {
          throw new AppError("FILE_TASK_NOT_FOUND", "Access denied: No task found");
        }
        if (!(0, uploadManagerModule.matchesUploadToken)(flag13, db3.query.uploadToken)) {
          throw new AppError("FILE_UPLOAD_TOKEN_INVALID", "Access denied: Invalid upload token");
        }
        await flag13.assertActiveLease();
        const stat = await (0, file3.openVerifiedUploadTempFile)(value57.filepath, file3.MAX_UPLOAD_PIECE_BYTES);
        try {
          await getPathLocks().withFilePathLock(flag13.instanceUuid, flag13.getAffectedPaths(), async () => {
            await flag13.assertActiveLease();
            await flag13.writeFromHandle(stat.handle, value55, stat.size);
          });
        } finally {
          await stat.handle.close().catch(() => {});
        }
        db3.body = "OK";
        return;
      } catch (err7) {
        callback(db3, errorMessage(err7), 500, null, appError.errorCodeOf(err7));
      } finally {
        if (flag12) {
          (0, fileNames.clearUploadFiles)(flag12);
        }
      }
    });
    return instance3;
  }
  __fly_exp_1 = createInstanceFileRouter;
}
const __fly_api = {
  configureTransferServices: __fly_exp_0,
  createInstanceFileRouter: __fly_exp_1,
};
export default __fly_api;
