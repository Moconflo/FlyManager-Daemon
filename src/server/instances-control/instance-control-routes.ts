import __fly_ext_0 from "path";
import type { ClockPort, ProcessUsagePort, RestartProtectionOverrides } from "@flymanager/contracts/types";

import type { InstanceTasksInstance } from "../../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../../instances/lifecycle/instance-base.js";
import __fly_dep_4 from "../../platform/i18next-translate.js";
import __fly_dep_5 from "../../platform/log4js-max-log.js";
import __fly_dep_6 from "../../shared/socket-packet-response.js";
import __fly_dep_7 from "./instance-control-ops-routes.js";
import __fly_dep_8 from "./instance-control-query-routes.js";
import __fly_dep_10 from "../../instances/output/output-log-store.js";
import __fly_dep_11 from "../../shared/is-empty-to.js";
import __fly_dep_12 from "../../shared/array-unique.js";
import __fly_dep_13 from "../../instances/lifecycle/pidusage-process-info.js";
import __fly_dep_14 from "../../platform/json-yml-toml.js";
import __fly_dep_15 from "../../shared/completed-task-retention.js";
import __fly_dep_16 from "../../scheduling/max-quick-install.js";
import __fly_dep_17 from "../../security/control-target-fields.js";
import __fly_dep_18 from "../../security/daemon-admin-capability.js";
import __fly_dep_19 from "../../files/manager/windows-get-manager.js";
import __fly_dep_20 from "../../platform/summarize-for-log.js";
import __fly_dep_21 from "../../security/url-dns.js";
import __fly_dep_22 from "../../containers/max-builder-progress.js";
import __fly_dep_23 from "../../containers/inspect-image-update.js";
import __fly_dep_24 from "../../platform/process-usage.js";

/** 转发事件的 payload 为不可信输入：仅当 socket 引用带字符串 id 时才透传。 */
function isForwardSocket(value: unknown): value is { id: string } {
  return typeof value === "object" && value !== null && "id" in value && typeof value.id === "string";
}

/** 路由事件 ack 载荷（协议层契约；处理器按需读取字段）。 */
export interface RouteAck {
  instanceUuid: string;
  instanceUuids?: string[];
  config?: Record<string, unknown>;
  nickname?: string;
  disableResponse?: boolean;
  deleteFile?: boolean;
  adminCapability?: unknown;
  allowSensitiveFields?: unknown;
  page?: unknown;
  pageSize?: unknown;
  condition?: Record<string, unknown>;
  files?: unknown;
  fileName: string;
  type: string;
  taskName?: string;
  parameter?: unknown;
  forward?: unknown;
  suspendReason?: string;
  suspendedBy?: string;
  globalConfig?: RestartProtectionOverrides;
  [key: string]: unknown;
}

/** `server/router-navigation` 的 routerApp 装配面。 */
export interface RouterAppLike {
  /** 与 server/router-navigation 的泛型 on 一致：ack 由监听器按事件自行收窄。 */
  on<P = unknown, A = RouteAck>(event: string, listener: (payload: P, ack: A) => unknown): void;
  use(middleware: (event: string, session: unknown, data: RouteAck, next: () => void) => unknown): void;
}

let __fly_exp_0;
let __fly_exp_1;
{
  const asRecord = __fly_dep_0.asRecord;

  const MAX_INSTANCE_SELECT_PAGE_SIZE = 200;
  __fly_exp_0 = MAX_INSTANCE_SELECT_PAGE_SIZE;
  const errorMessageModule = __fly_dep_1;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  /** 批量操作回执里的实例简表。 */
  interface InstanceBrief {
    instanceUuid: string;
    nickname: string | undefined;
  }
  /** instance/delete 结果项。 */
  interface DeleteResultItem {
    instanceUuid: string;
    status: string;
    reason: string;
    cleanupWarnings?: unknown[];
  }
  /** 异步任务查询结果项。 */
  /** 进程配置文件检查项。 */
  const path = __fly_ext_0;
  const instanceBase = __fly_dep_2;
  const i18n = __fly_dep_4;
  const log = __fly_dep_5;
  const socketBase = __fly_dep_6;
  const opsRoutes = __fly_dep_7;
  const queryRoutes = __fly_dep_8;
  const statusBase = instanceBase.default;
  function register(
    routerApp: RouterAppLike,
    services?: {
      outputLogStore?: { read(name: string): Promise<string | undefined> };
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
      processUsage?: ProcessUsagePort;
      clock?: ClockPort;
    }
  ): void {
    const navigation = { routerApp };
    const instanceTasks = services?.instanceTasks;
    if (!instanceTasks)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/instances-control/instance-control-routes] instanceTasks service is required"
      );
    const injectedGlobalConfiguration = services?.globalConfiguration;
    if (!injectedGlobalConfiguration)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/instances-control/instance-control-routes] globalConfiguration service is required"
      );
    const globalConfiguration: GlobalConfigurationInstance = injectedGlobalConfiguration;
    const processUsage = services?.processUsage ?? __fly_dep_24.createProcessUsage();
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };
    const outputLogStoreModule = __fly_dep_10;
    let localOutputLogStore: { read(name: string): Promise<string | undefined> } | null = null;
    function getOutputLogStore(): { read(name: string): Promise<string | undefined> } {
      const injected = services?.outputLogStore;
      if (injected) return injected;
      localOutputLogStore ||= new outputLogStoreModule.InstanceLogStore(
        outputLogStoreModule.INSTANCE_OUTPUT_LOG_DIRECTORY,
        undefined,
        globalConfiguration
      );
      return localOutputLogStore;
    }
    const utils = __fly_dep_11;
    const arrayUtils = __fly_dep_12;
    const mod656 = __fly_dep_13;
    const utils2 = __fly_dep_14;
    const utils3 = __fly_dep_15;
    const file = __fly_dep_16;
    const docker = __fly_dep_17;
    const security = __fly_dep_18;
    const file2 = __fly_dep_19;
    const logSanitize = __fly_dep_20;
    const network = __fly_dep_21;
    const docker2 = __fly_dep_22;
    const docker3 = __fly_dep_23;
    queryRoutes.register(routerApp, {
      instanceTasks: instanceTasks,
      socket,
      errorMessage: errorMessage,
      translate: (key: string, options?: Record<string, unknown>) => (0, i18n.$t)(key, options),
      toNumber: (value: unknown) => (0, utils.toNumber)(value),
      arrayUnique: <T>(value: readonly T[]) => (0, arrayUtils.arrayUnique)(value),
      ProcessInfo: mod656.default,
      processUsage,
      DefaultDocker: docker2.DefaultDocker,
      inspectInstanceImageUpdate: docker3.inspectInstanceImageUpdate,
      statusRunning: statusBase.STATUS_RUNNING,
      maxSelectPageSize: MAX_INSTANCE_SELECT_PAGE_SIZE,
    });
    navigation.routerApp.use((ctx: string, next2: unknown, value10: RouteAck, next: () => void) => {
      if (ctx === "instance/new" && value10) {
        return next();
      }
      if (ctx === "instance/overview") {
        return next();
      }
      if (ctx === "instance/select") {
        return next();
      }
      if (ctx === "instance/asynchronous") {
        return next();
      }
      if (ctx === "instance/query_asynchronous") {
        return next();
      }
      if (ctx === "instance/stop_asynchronous") {
        return next();
      }
      if (ctx.startsWith("instance")) {
        if (value10.instanceUuids) {
          return next();
        }
        const instanceUuid = value10.instanceUuid;
        if (!instanceTasks.exists(instanceUuid)) {
          return socket.error(next2, ctx, {
            instanceUuid: instanceUuid,
            err: "The operation failed, the instance " + instanceUuid + " does not exist.",
          });
        }
      }
      next();
    });
    navigation.routerApp.on("instance/new", (payload7: unknown, ack6: RouteAck) => {
      try {
        const requireSensitiveFieldCapability = (0, security.requireSensitiveFieldCapability)(
          ack6,
          globalConfiguration.config.adminKey
        );
        const filterSensitiveConfig = (0, docker.filterSensitiveConfig)(
          (0, security.stripAdminCapabilityFields)(ack6 || {}),
          requireSensitiveFieldCapability
        );
        const trimmed3 = String(asRecord(filterSensitiveConfig?._packageDNA).referralRewardKey || "").trim();
        if (trimmed3) {
          const found = instanceTasks.getInstances().find((item5) => {
            return String(item5.config?._packageDNA?.referralRewardKey || "").trim() === trimmed3;
          });
          if (found) {
            socket.msg(payload7, "instance/new", {
              instanceUuid: found.instanceUuid,
              config: found.config,
              nickname: found.config.nickname,
              idempotent: true,
            });
            return;
          }
        }
        const value25 = instanceTasks.createInstance(filterSensitiveConfig);
        socket.msg(payload7, "instance/new", {
          instanceUuid: value25.instanceUuid,
          config: value25.config,
          nickname: value25.config.nickname,
          idempotent: false,
        });
      } catch (err3) {
        socket.error(payload7, "instance/new", {
          instanceUuid: null,
          err: errorMessage(err3),
        });
      }
    });
    navigation.routerApp.on("instance/update", (payload8: unknown, ack7: RouteAck) => {
      let value26;
      const instanceUuid2 = ack7.instanceUuid;
      const value27 = ack7.config;
      try {
        const requireSensitiveFieldCapability2 = (0, security.requireSensitiveFieldCapability)(
          ack7,
          globalConfiguration.config.adminKey
        );
        const filterSensitiveConfig2 = (0, docker.filterSensitiveConfig)(value27, requireSensitiveFieldCapability2);
        if ((value26 = instanceTasks.getInstance(instanceUuid2)) !== null && value26 !== undefined) {
          // 缺失/为 null 的 config 保持原来的失败行为（parameters 会因非法入参抛错）。
          if (filterSensitiveConfig2 == null) {
            throw new TypeError("Instance update configuration must be an object");
          }
          value26.parameters(asRecord(filterSensitiveConfig2));
        }
        socket.msg(payload8, "instance/update", {
          instanceUuid: instanceUuid2,
        });
      } catch (err4) {
        socket.error(payload8, "instance/update", {
          instanceUuid: instanceUuid2,
          err: errorMessage(err4),
        });
      }
    });
    navigation.routerApp.on("instance/forward", (payload9: unknown, ack8: RouteAck) => {
      const targetInstanceUuid = String(ack8.instanceUuid ?? "");
      const forward = ack8.forward;
      const session = asRecord(payload9);
      const forwardSocket = isForwardSocket(session.socket) ? session.socket : { id: "" };
      void session;
      try {
        if (forward) {
          log.default.info(
            (0, i18n.$t)("TXT_CODE_Instance_router.requestIO", {
              id: asRecord(session.socket).id,
              targetInstanceUuid: targetInstanceUuid,
            })
          );
          instanceTasks.forward(targetInstanceUuid, session.socket);
        } else {
          log.default.info(
            (0, i18n.$t)("TXT_CODE_Instance_router.cancelIO", {
              id: asRecord(session.socket).id,
              targetInstanceUuid: targetInstanceUuid,
            })
          );
          instanceTasks.stopForward(targetInstanceUuid, forwardSocket);
        }
        socket.msg(payload9, "instance/forward", {
          instanceUuid: targetInstanceUuid,
        });
      } catch (err5) {
        socket.error(payload9, "instance/forward", {
          instanceUuid: targetInstanceUuid,
          err: errorMessage(err5),
        });
      }
    });
    navigation.routerApp.on("instance/open", async (payload10: unknown, ack9: RouteAck) => {
      const disableResponse = ack9.disableResponse;
      const instances: InstanceBrief[] = [];
      for (const instanceUuid3 of ack9.instanceUuids ?? []) {
        const item6 = instanceTasks.getInstance(instanceUuid3);
        instances.push({
          instanceUuid: instanceUuid3,
          nickname: item6 == null ? undefined : item6.config.nickname,
        });
        try {
          if (!item6) {
            throw new AppError("INSTANCE_CONTROL_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
          }
          await item6.execPreset("start");
          item6.autoRestartCount = 0;
          if (!disableResponse) {
            socket.msg(payload10, "instance/open", {
              instanceUuid: instanceUuid3,
              instances: instances,
            });
          }
        } catch (item7) {
          if (!disableResponse) {
            log.default.error(
              (0, i18n.$t)("TXT_CODE_Instance_router.openInstanceErr", {
                instanceUuid: instanceUuid3,
              }),
              item7
            );
            socket.error(payload10, "instance/open", {
              instanceUuid: instanceUuid3,
              nickname: item6 == null ? undefined : item6.config.nickname,
              err: errorMessage(item7),
            });
          }
        }
      }
    });
    navigation.routerApp.on("instance/stop", async (payload11: unknown, ack10: RouteAck) => {
      const disableResponse2 = ack10.disableResponse;
      const instances2: InstanceBrief[] = [];
      for (const instanceUuid4 of ack10.instanceUuids ?? []) {
        const item8 = instanceTasks.getInstance(instanceUuid4);
        instances2.push({
          instanceUuid: instanceUuid4,
          nickname: item8 == null ? undefined : item8.config.nickname,
        });
        try {
          if (!item8) {
            throw new AppError("INSTANCE_CONTROL_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
          }
          await item8.execPreset("stop");
          if (!disableResponse2) {
            socket.msg(payload11, "instance/stop", {
              instanceUuid: instanceUuid4,
              instances: instances2,
            });
          }
        } catch (item9) {
          if (!disableResponse2) {
            socket.error(payload11, "instance/stop", {
              instanceUuid: instanceUuid4,
              nickname: item8 == null ? undefined : item8.config.nickname,
              err: errorMessage(item9),
            });
          }
        }
      }
    });
    navigation.routerApp.on("instance/restart", async (payload12: unknown, ack11: RouteAck) => {
      const disableResponse3 = ack11.disableResponse;
      const instances3: InstanceBrief[] = [];
      for (const instanceUuid5 of ack11.instanceUuids ?? []) {
        const item10 = instanceTasks.getInstance(instanceUuid5);
        instances3.push({
          instanceUuid: instanceUuid5,
          nickname: item10 == null ? undefined : item10.config.nickname,
        });
        try {
          if (!item10) {
            throw new AppError("INSTANCE_CONTROL_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
          }
          await item10.execPreset("restart");
          if (!disableResponse3) {
            socket.msg(payload12, "instance/restart", {
              instanceUuid: instanceUuid5,
              instances: instances3,
            });
          }
        } catch (item11) {
          if (!disableResponse3) {
            socket.error(payload12, "instance/restart", {
              instanceUuid: instanceUuid5,
              nickname: item10 == null ? undefined : item10.config.nickname,
              err: errorMessage(item11),
            });
          }
        }
      }
    });
    navigation.routerApp.on("instance/kill", async (payload13: unknown, ack12: RouteAck) => {
      const disableResponse4 = ack12.disableResponse;
      const instances4: InstanceBrief[] = [];
      for (const instanceUuid6 of ack12.instanceUuids ?? []) {
        const item12 = instanceTasks.getInstance(instanceUuid6);
        instances4.push({
          instanceUuid: instanceUuid6,
          nickname: item12 == null ? undefined : item12.config.nickname,
        });
        if (item12) {
          try {
            await item12.execPreset("kill");
            if (!disableResponse4) {
              socket.msg(payload13, "instance/kill", {
                instanceUuid: instanceUuid6,
                instances: instances4,
              });
            }
          } catch (item13) {
            if (!disableResponse4) {
              socket.error(payload13, "instance/kill", {
                instanceUuid: instanceUuid6,
                nickname: item12 == null ? undefined : item12.config.nickname,
                err: errorMessage(item13),
              });
            }
          }
        }
      }
    });
    navigation.routerApp.on("instance/command", async (payload14: unknown, ack13: RouteAck) => {
      const disableResponse5 = ack13.disableResponse;
      const instanceUuid7 = ack13.instanceUuid;
      const command = ack13.command || "";
      const flag5 = instanceTasks.getInstance(instanceUuid7);
      try {
        if (!flag5) {
          throw new AppError("INSTANCE_CONTROL_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        await flag5.execPreset("command", command);
        if (!disableResponse5) {
          socket.msg(payload14, "instance/command", {
            instanceUuid: instanceUuid7,
          });
        }
      } catch (err6) {
        if (!disableResponse5) {
          socket.error(payload14, "instance/command", {
            instanceUuid: instanceUuid7,
            err: errorMessage(err6),
          });
        }
      }
    });
    navigation.routerApp.on("instance/delete", async (payload15: unknown, ack14: RouteAck) => {
      const filtered2 = Array.isArray(ack14.instanceUuids)
        ? Array.from(new Set(ack14.instanceUuids.map((item14) => String(item14 || "").trim()))).filter(
            (item15) => item15.length > 0
          )
        : [];
      const deleteFile = Boolean(ack14.deleteFile);
      const instances5: InstanceBrief[] = [];
      const results: DeleteResultItem[] = [];
      for (const instanceUuid8 of filtered2) {
        try {
          const item16 = instanceTasks.getInstance(instanceUuid8);
          if (!item16) {
            throw new AppError("INSTANCE_CONTROL_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
          }
          const item17 = {
            instanceUuid: item16.instanceUuid,
            nickname: item16.config.nickname,
          };
          const item18 = await instanceTasks.removeInstance(instanceUuid8, deleteFile);
          instances5.push(item17);
          const cleanupWarnings = Array.isArray(item18.cleanupWarnings) ? item18.cleanupWarnings : [];
          results.push({
            instanceUuid: instanceUuid8,
            status: "success",
            reason:
              cleanupWarnings.length > 0 ? "instance deletion committed with cleanup warnings" : "instance deleted",
            ...(cleanupWarnings.length > 0
              ? {
                  cleanupWarnings: cleanupWarnings,
                }
              : {}),
          });
        } catch (item19) {
          results.push({
            instanceUuid: instanceUuid8,
            status: "failed",
            reason: String((item19 == null ? undefined : errorMessage(item19)) || item19 || "instance deletion failed"),
          });
        }
      }
      socket.msg(payload15, "instance/delete", {
        instanceUuids: results.filter((item20) => item20.status === "success").map((item21) => item21.instanceUuid),
        instances: instances5,
        results: results,
      });
    });
    navigation.routerApp.on("instance/asynchronous", async (payload16: unknown, ack15: RouteAck) => {
      const session16 = asRecord(asRecord(payload16).socket);
      const instanceUuid9 = ack15.instanceUuid;
      const taskName = ack15.taskName;
      const parameter = ack15.parameter;
      let requireSensitiveFieldCapability3;
      try {
        requireSensitiveFieldCapability3 = (0, security.requireSensitiveFieldCapability)(
          ack15,
          globalConfiguration.config.adminKey
        );
      } catch (err7) {
        return socket.error(payload16, "instance/asynchronous", {
          instanceUuid: instanceUuid9,
          err: errorMessage(err7),
        });
      }
      let parameter2 = asRecord(parameter);
      if (parameter && typeof parameter == "object") {
        if (taskName === "install_instance" || taskName === "update") {
          parameter2 = asRecord((0, docker.filterSensitiveConfig)(parameter, requireSensitiveFieldCapability3));
        } else if (taskName === "quick_install") {
          parameter2 = {
            ...parameter,
            setupInfo: (0, docker.filterSensitiveConfig)(
              asRecord(parameter).setupInfo,
              requireSensitiveFieldCapability3
            ),
          };
        }
      }
      const value41 = instanceTasks.getInstance(instanceUuid9);
      log.default.info(
        (0, i18n.$t)("TXT_CODE_Instance_router.performTasks", {
          id: session16.id,
          uuid: instanceUuid9,
          taskName: taskName,
        })
      );
      if (taskName === "install_instance" && value41) {
        value41
          .execPreset("install", parameter2)
          .then(() => {})
          .catch((err8: unknown) => {
            log.default.error(
              (0, i18n.$t)("TXT_CODE_Instance_router.performTasksErr", {
                uuid: value41.instanceUuid,
                taskName: taskName,
                nickname: value41.config.nickname,
                err: err8,
              })
            );
          });
      }
      if (taskName === "update" && value41) {
        value41
          .execPreset("update", parameter2)
          .then(() => {})
          .catch((err9: unknown) => {
            log.default.error(
              (0, i18n.$t)("TXT_CODE_Instance_router.performTasksErr", {
                uuid: value41.instanceUuid,
                taskName: taskName,
                nickname: value41.config.nickname,
                err: err9,
              })
            );
          });
      }
      if (taskName === "quick_install") {
        const count = String(parameter2.newInstanceName);
        const value43 = String(parameter2.targetLink);
        if (value43 && !(await (0, network.checkSafeUrl)(value43))) {
          return socket.responseError(payload16, (0, i18n.$t)("TXT_CODE_3fe1b194"), {
            disablePrint: true,
          });
        }
        log.default.info(
          "Quick install: Name: " + count + " | Download: " + (0, logSanitize.summarizeExternalUrlForLog)(value43)
        );
        const createQuickInstallTask = (0, file.createQuickInstallTask)(
          value43,
          count,
          asRecord(parameter2.setupInfo),
          requireSensitiveFieldCapability3,
          instanceTasks
        );
        return socket.response(payload16, createQuickInstallTask.toObject());
      }
      socket.response(payload16, true);
    });
    navigation.routerApp.on("instance/stop_asynchronous", (payload17: unknown, ack16: RouteAck) => {
      const instanceUuid15 = ack16.instanceUuid;
      const parameter = asRecord(ack16.parameter);
      const taskId = parameter.taskId;
      const value45 = instanceTasks.getInstance(instanceUuid15);
      if (taskId && typeof taskId == "string") {
        const task = utils3.TaskCenter.getTask(taskId);
        if (!task) {
          throw new AppError("INSTANCE_CONTROL_ROUTES_ERROR", "Async Task ID: " + taskId + " does not exist");
        }
        void task.stop();
        return socket.response(payload17, true);
      }
      const asynchronousTask = value45 == null ? undefined : value45.asynchronousTask;
      if (!value45 || !asynchronousTask || !asynchronousTask.stop) {
        return socket.error(
          payload17,
          "instance/stop_asynchronous",
          (0, i18n.$t)("TXT_CODE_Instance_router.taskEmpty")
        );
      }
      asynchronousTask
        .stop(value45)
        .then(() => {})
        .catch((err10: unknown) => {
          void err10;
        });
      socket.response(payload17, true);
    });

    opsRoutes.register(routerApp, {
      clock: services?.clock,
      socket,
      getInstance: (uuid: string) => instanceTasks.getInstance(uuid),
      quickInstallTaskType: file.QuickInstallTask.TYPE,
      taskCenter: utils3.TaskCenter,
      getFileManager: (uuid: string) => file2.getFileManager(uuid, instanceTasks, globalConfiguration),
      getWritableFileManager: (uuid: string) => file2.getWritableFileManager(uuid, instanceTasks, globalConfiguration),
      hasProcessConfigWritePayload: (ack: unknown) => utils2.hasProcessConfigWritePayload(ack),
      ProcessConfig: utils2.ProcessConfig,
      path: {
        normalize: (value: string) => path.normalize(value),
        join: (...parts: string[]) => path.join(...parts),
      },
      i18n: { $t: (key: string) => i18n.$t(key) },
      log: { info: (...args: unknown[]) => log.default.info(...args) },
      getOutputLogStore,
      statusStop: statusBase.STATUS_STOP,
    });
  }
  __fly_exp_1 = register;
}
const __fly_api = {
  MAX_INSTANCE_SELECT_PAGE_SIZE: __fly_exp_0,
  register: __fly_exp_1,
};
export default __fly_api;
