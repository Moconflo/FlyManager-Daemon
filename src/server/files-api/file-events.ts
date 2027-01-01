import __fly_ext_0 from "i18next";
import __fly_ext_1 from "os";
import type { I18nextModule } from "../../module-shapes.js";
import type { InstanceTasksInstance } from "../../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { UploadManagerInstance } from "../../files/upload/upload-manager.js";
import type { PublicDownloadServiceInstance } from "../../files/download/max-concurrent-public.js";

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_3 from "../../instances/lifecycle/instance-base.js";
import __fly_dep_4 from "../../platform/i18next-translate.js";
import __fly_dep_5 from "../../files/download/max-concurrent-public.js";
import __fly_dep_6 from "../../files/manager/new.js";
import __fly_dep_7 from "../../files/manager/windows-get-manager.js";
import __fly_dep_8 from "../../shared/socket-packet-response.js";
import __fly_dep_10 from "../../files/upload/upload-manager.js";
import __fly_dep_11 from "../../security/url-dns.js";
import __fly_dep_12 from "../../files/manager/file-manager.js";

/** socket ack 载荷（协议层契约；处理器按需校验字段）。 */
interface FileAck {
  instanceUuid: string;
  page?: number;
  pageSize?: number;
  target?: string;
  fileName?: string;
  chmod?: number;
  deep?: boolean;
  url?: unknown;
  targets?: string[] | Array<[string, string]>;
  text?: unknown;
  source?: string;
  type?: number;
  code?: string;
  [key: string]: unknown;
}

/** `server/router-navigation` 的导出面（只列本模块用到的装配方法）。 */
interface NavigationExports {
  routerApp: {
    use(
      middleware: (event: string, session: unknown, data: { instanceUuid?: unknown }, next: () => void) => unknown
    ): void;
    on(event: string, listener: (payload: unknown, ack: FileAck) => unknown): void;
  };
}

/** `files/manager/new` 默认导出的路径/文件锁协调器（本模块内部使用）。 */
interface FileLockCoordinator {
  withFilePathLock<T>(instanceUuid: string, files: string | string[], callback: () => Promise<T>): Promise<T>;
  withPathLock(key: string, callback: () => Promise<unknown>): Promise<unknown>;
}

let __fly_exp_0;
{
  const asStringTupleArray = __fly_dep_0.asStringTupleArray;
  const asStringArray = __fly_dep_0.asStringArray;
  const asString = __fly_dep_0.asString;

  const AppError = __fly_dep_1.AppError;
  /**
   * 事件协议面向的 FileManager 视图：真实实现类型上只放宽协议历史已透传的两个面
   * （chmod 数字模式、unzip 的数组 targets），其余方法保持真实类型。
   */
  type FileManagerInstance = ReturnType<typeof file2.getFileManager>;
  type FileEventManager = Omit<FileManagerInstance, "chmod" | "unzip"> & {
    chmod(target: string, mode: string | number, deep: boolean): Promise<boolean>;
    unzip(source: string, targets: string | string[], code?: string): Promise<unknown>;
  };
  const i18next = __fly_ext_0 as unknown as I18nextModule;
  const os = __fly_ext_1;
  const instanceBaseModule = __fly_dep_3;
  const i18n = __fly_dep_4;
  const file = __fly_dep_5;
  const fileLockModule = __fly_dep_6;
  const file2 = __fly_dep_7;
  const socketBase = __fly_dep_8;
  function register(
    routerApp: NavigationExports["routerApp"],
    services?: {
      pathLocks?: {
        withFilePathLock<T>(instanceUuid: string, files: string | string[], callback: () => Promise<T>): Promise<T>;
        withPathLock(key: string, callback: () => Promise<unknown>): Promise<unknown>;
      };
      fileTaskCounter?: { get(): number; increment(): void; decrement(): void };
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
      uploadManager?: UploadManagerInstance;
      publicDownloadService?: PublicDownloadServiceInstance;
    }
  ): void {
    const navigation = { routerApp };
    let localFileTaskCount = 0;
    const fileTaskCounter = services?.fileTaskCounter ?? {
      get: () => localFileTaskCount,
      increment: () => {
        localFileTaskCount += 1;
      },
      decrement: () => {
        localFileTaskCount -= 1;
      },
    };
    let localPathLocks: FileLockCoordinator | null = null;
    function getPathLocks(): FileLockCoordinator {
      const injected = services?.pathLocks;
      if (injected) return injected;
      localPathLocks ||= new fileLockModule.FileLockCoordinator();
      return localPathLocks;
    }
    const instanceTasks = services?.instanceTasks;
    if (!instanceTasks)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/files-api/file-events] instanceTasks service is required");
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/file-events] globalConfiguration service is required"
      );
    const uploadManager = services?.uploadManager;
    if (!uploadManager)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/files-api/file-events] uploadManager service is required");
    const publicDownloadService = services?.publicDownloadService;
    if (!publicDownloadService)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/file-events] publicDownloadService service is required"
      );
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };
    const network = __fly_dep_11;
    function callback(count2: string, item82: string): string {
      return count2 + "|" + item82;
    }
    /** ack 来自 socket 不可信输入：按协议校验后再交给文件管理器。 */
    function readFileString(value: unknown, field: string): string {
      const text = asString(value);
      if (text === undefined) {
        throw new AppError("FILE_EVENTS_ERROR", "Invalid file request: " + field);
      }
      return text;
    }
    function readOptionalFileString(value: unknown): string | undefined {
      return asString(value);
    }
    function readOptionalFileText(value: unknown): string | undefined {
      if (value === undefined || value === null) {
        return undefined;
      }
      const text = asString(value);
      if (text === undefined) {
        throw new AppError("FILE_EVENTS_ERROR", "Invalid file request: text");
      }
      return text;
    }
    function readChmodMode(value: unknown): string | number {
      if (typeof value === "string" || typeof value === "number") {
        return value;
      }
      throw new AppError("FILE_EVENTS_ERROR", "Invalid file request: chmod");
    }
    function readPage(value: unknown): number {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
        throw new AppError("FILE_EVENTS_ERROR", "Invalid file request: page");
      }
      return value;
    }
    function readOptionalPageSize(value: unknown): number | undefined {
      if (value === undefined || value === null) {
        return undefined;
      }
      if (typeof value !== "number" || !Number.isSafeInteger(value)) {
        throw new AppError("FILE_EVENTS_ERROR", "Invalid file request: pageSize");
      }
      return value;
    }
    navigation.routerApp.use((ctx: string, next2: unknown, value6: { instanceUuid?: unknown }, next: () => void) => {
      if (ctx.startsWith("file/")) {
        const instanceUuid = String(value6.instanceUuid ?? "");
        const flag = instanceTasks.getInstance(instanceUuid);
        if (!flag) {
          return socket.error(next2, ctx, {
            instanceUuid: instanceUuid,
            err: (0, i18n.$t)("TXT_CODE_file_router.instanceNotExist", {
              instanceUuid: instanceUuid,
            }),
          });
        }
        if (
          [instanceBaseModule.default.STATUS_BUSY, instanceBaseModule.default.STATUS_STARTING].includes(
            flag.status()
          ) &&
          !["file/list", "file/status"].includes(ctx)
        ) {
          return socket.error(next2, ctx, {
            instanceUuid: instanceUuid,
            err: (0, i18n.$t)("TXT_CODE_bbedcf29"),
          });
        }
      }
      next();
    });
    navigation.routerApp.on("file/list", async (payload: unknown, ack: FileAck) => {
      try {
        const getFileManager: FileEventManager = (0, file2.getFileManager)(
          ack.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        const target5 = readFileString(ack.target, "target");
        const page = readPage(ack.page);
        const pageSize = readOptionalPageSize(ack.pageSize);
        const fileName = readOptionalFileString(ack.fileName);
        getFileManager.cd(target5);
        const list = await getFileManager.list(page, pageSize, fileName);
        socket.response(payload, list);
      } catch (err) {
        socket.responseError(payload, err);
      }
    });
    navigation.routerApp.on("file/chmod", async (payload2: unknown, ack2: FileAck) => {
      try {
        const getFileManager2: FileEventManager = (0, file2.getFileManager)(
          ack2.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        const target6 = readFileString(ack2.target, "target");
        const chmod = readChmodMode(ack2.chmod);
        const deep = Boolean(ack2.deep);
        const toAbsolutePath = getFileManager2.toAbsolutePath(target6);
        await getPathLocks().withFilePathLock(ack2.instanceUuid, toAbsolutePath, async () => {
          await getFileManager2.chmod(target6, chmod, deep);
        });
        socket.response(payload2, true);
      } catch (err2) {
        socket.responseError(payload2, err2);
      }
    });
    navigation.routerApp.on("file/status", async (payload3: unknown, ack3: FileAck) => {
      try {
        const flag2 = instanceTasks.getInstance(ack3.instanceUuid);
        if (!flag2) {
          throw new AppError("FILE_EVENTS_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        socket.response(payload3, {
          instanceFileTask: flag2.info.fileLock ?? 0,
          globalFileTask: fileTaskCounter.get(),
          downloadFileFromURLTask: publicDownloadService.downloadingCount,
          platform: os.platform(),
          isGlobalInstance: ack3.instanceUuid === instanceTasks.GLOBAL_INSTANCE_UUID,
          disks: (0, file2.getWindowsDisks)(),
        });
      } catch (err3) {
        socket.responseError(payload3, err3);
      }
    });
    navigation.routerApp.on("file/touch", async (payload4: unknown, ack4: FileAck) => {
      try {
        const target7 = readFileString(ack4.target, "target");
        const writableFileManager: FileEventManager = await (0, file2.getWritableFileManager)(
          ack4.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        const toAbsolutePath2 = writableFileManager.toAbsolutePath(target7);
        await getPathLocks().withFilePathLock(ack4.instanceUuid, toAbsolutePath2, async () => {
          await writableFileManager.newFile(target7);
        });
        socket.response(payload4, true);
      } catch (err4) {
        socket.responseError(payload4, err4);
      }
    });
    navigation.routerApp.on("file/mkdir", async (payload5: unknown, ack5: FileAck) => {
      try {
        const dirPath = readFileString(ack5.target, "target");
        const writableFileManager2: FileEventManager = await (0, file2.getWritableFileManager)(
          ack5.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        const toAbsolutePath3 = writableFileManager2.toAbsolutePath(dirPath);
        await getPathLocks().withFilePathLock(ack5.instanceUuid, toAbsolutePath3, async () => {
          await writableFileManager2.mkdir(dirPath);
        });
        socket.response(payload5, true);
      } catch (err5) {
        socket.responseError(payload5, err5);
      }
    });
    navigation.routerApp.on("file/download_from_url", async (payload6: unknown, ack6: FileAck) => {
      try {
        const url = asString(ack6.url) ?? "";
        if (!url || !(await (0, network.checkSafeUrl)(url))) {
          socket.responseError(payload6, (0, i18next.t)("TXT_CODE_3fe1b194"), {
            disablePrint: true,
          });
          return;
        }
        const fileName2 = readFileString(ack6.fileName, "fileName");
        const writableFileManager3: FileEventManager = await (0, file2.getWritableFileManager)(
          ack6.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        const toAbsolutePath4 = writableFileManager3.toAbsolutePath(fileName2);
        const count = (0, file.resolvePublicDownloadConcurrencyLimit)(
          globalConfiguration.config.maxDownloadFromUrlFileCount
        );
        if (publicDownloadService.downloadingCount >= count) {
          socket.responseError(
            payload6,
            (0, i18next.t)("TXT_CODE_821a742e", {
              count: count,
            }),
            {
              disablePrint: true,
            }
          );
          return;
        }
        await getPathLocks().withFilePathLock(ack6.instanceUuid, toAbsolutePath4, async () => {
          await publicDownloadService.downloadFromUrl(
            url,
            () => writableFileManager3.createWriteStream(fileName2),
            globalConfiguration
          );
        });
        socket.response(payload6, {});
      } catch (err6) {
        if ((0, network.isUnsafeUrlError)(err6)) {
          socket.responseError(payload6, (0, i18next.t)("TXT_CODE_3fe1b194"), {
            disablePrint: true,
          });
          return;
        }
        socket.responseError(payload6, err6);
      }
    });
    navigation.routerApp.on("file/copy", async (payload7: unknown, ack7: FileAck) => {
      try {
        const targets = asStringTupleArray(ack7.targets);
        const writableFileManager4: FileEventManager = await (0, file2.getWritableFileManager)(
          ack7.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        for (const item of targets) {
          const item2 = writableFileManager4.toAbsolutePath(item[0]);
          const item3 = writableFileManager4.toAbsolutePath(item[1]);
          await getPathLocks().withFilePathLock(ack7.instanceUuid, [item2, item3], async () => {
            await writableFileManager4.copyForPaste(item[0], item[1]);
          });
        }
        socket.response(payload7, true);
      } catch (err7) {
        socket.responseError(payload7, err7);
      }
    });
    navigation.routerApp.on("file/move", async (payload8: unknown, ack8: FileAck) => {
      try {
        const targets2 = asStringTupleArray(ack8.targets);
        const getFileManager3: FileEventManager = (0, file2.getFileManager)(
          ack8.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        for (const item4 of targets2) {
          const item5 = getFileManager3.toAbsolutePath(item4[0]);
          const item6 = getFileManager3.toAbsolutePath(item4[1]);
          await getPathLocks().withFilePathLock(ack8.instanceUuid, [item5, item6], async () => {
            await getFileManager3.move(item4[0], item4[1]);
          });
        }
        socket.response(payload8, true);
      } catch (err8) {
        socket.responseError(payload8, err8);
      }
    });
    navigation.routerApp.on("file/delete", async (payload9: unknown, ack9: FileAck) => {
      try {
        const targets3 = asStringArray(ack9.targets);
        const getFileManager4: FileEventManager = (0, file2.getFileManager)(
          ack9.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        for (const item7 of targets3) {
          const item8 = getFileManager4.toAbsolutePath(item7);
          await getPathLocks().withFilePathLock(ack9.instanceUuid, item8, async () => {
            const byPathInside = uploadManager.getByPathInside(item8);
            for (const item9 of byPathInside) {
              await item9.writer.stop();
            }
            await getPathLocks().withPathLock(callback(ack9.instanceUuid, item8), async () => {
              await getFileManager4.delete(item7);
            });
          });
        }
        socket.response(payload9, true);
      } catch (err9) {
        socket.responseError(payload9, err9);
      }
    });
    navigation.routerApp.on("file/edit", async (payload10: unknown, ack10: FileAck) => {
      try {
        const target8 = readFileString(ack10.target, "target");
        const value21 = readOptionalFileText(ack10.text);
        const writableFileManager5: FileEventManager =
          value21 !== undefined
            ? await (0, file2.getWritableFileManager)(ack10.instanceUuid, instanceTasks, globalConfiguration)
            : (0, file2.getFileManager)(ack10.instanceUuid, instanceTasks, globalConfiguration);
        const toAbsolutePath5 = writableFileManager5.toAbsolutePath(target8);
        const derivedItem = toAbsolutePath5.split(/[/\\]/).pop() || "";
        if (
          __fly_dep_12.default.isFileForbidden(
            derivedItem,
            toAbsolutePath5,
            writableFileManager5.forbiddenDownloadFiles || []
          )
        ) {
          throw new AppError("FILE_EVENTS_ERROR", "此文件禁止编辑");
        }
        const withFilePathLock = await getPathLocks().withFilePathLock(
          ack10.instanceUuid,
          toAbsolutePath5,
          async () => await writableFileManager5.edit(target8, value21)
        );
        socket.response(payload10, withFilePathLock || true);
      } catch (err10) {
        socket.responseError(payload10, err10);
      }
    });
    navigation.routerApp.on("file/compress", async (payload11: unknown, ack11: FileAck) => {
      const maxFileTask = globalConfiguration.config.maxFileTask;
      try {
        const source3 = readFileString(ack11.source, "source");
        const targets4: string[] | string = Array.isArray(ack11.targets)
          ? asStringArray(ack11.targets)
          : (asString(ack11.targets) ?? "");
        const count3 = ack11.type;
        const code = ack11.code;
        const flag3 = instanceTasks.getInstance(ack11.instanceUuid);
        if (!flag3) {
          throw new AppError("FILE_EVENTS_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        const writableFileManager6: FileEventManager = await (0, file2.getWritableFileManager)(
          ack11.instanceUuid,
          instanceTasks,
          globalConfiguration
        );
        if (flag3.info.fileLock >= maxFileTask) {
          throw new AppError(
            "FILE_EVENTS_ERROR",
            (0, i18n.$t)("TXT_CODE_file_router.unzipLimit", {
              maxFileTask: maxFileTask,
              fileLock: flag3.info.fileLock,
            })
          );
        }
        flag3.info.fileLock++;
        fileTaskCounter.increment();
        try {
          const toAbsolutePath6 = writableFileManager6.toAbsolutePath(source3);
          const targetAbsolutePaths = Array.isArray(targets4)
            ? targets4.map((item10: string) => writableFileManager6.toAbsolutePath(item10))
            : [writableFileManager6.toAbsolutePath(targets4)];
          const value31 =
            count3 === 1
              ? [toAbsolutePath6, ...(Array.isArray(targets4) ? targetAbsolutePaths : [])]
              : [toAbsolutePath6, ...targetAbsolutePaths];
          await getPathLocks().withFilePathLock(ack11.instanceUuid, value31, async () => {
            await getPathLocks().withPathLock(callback(ack11.instanceUuid, toAbsolutePath6), async () => {
              if (count3 === 1) {
                const zipTargets = Array.isArray(targets4) ? targets4 : [targets4];
                await writableFileManager6.zip(source3, zipTargets, code);
              } else {
                await writableFileManager6.unzip(source3, targets4, code);
              }
            });
          });
        } finally {
          flag3.info.fileLock--;
          fileTaskCounter.decrement();
        }
        socket.response(payload11, true);
      } catch (err11) {
        socket.responseError(payload11, err11);
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
