/**
 * 实例控制路由（运维/异步任务/进程配置/输出日志/暂停/重启保护）。
 *
 * 从 `server/instances-control/instance-control-routes` 抽出的后 8 个事件处理器；通过 deps 显式获取
 * 路由依赖，保持原有注册方式与行为不变。
 */

interface OpsAck {
  instanceUuid: string;
  files: string[];
  fileName: string;
  config?: unknown;
  type?: string;
  parameter: Record<string, unknown>;
  taskId?: string;
  taskName?: string;
  suspendReason?: string;
  suspendedBy?: string;
  globalConfig?: unknown;
}

interface OpsInstance {
  config: {
    nickname?: string;
    isSuspended?: boolean;
    suspendedAt?: number;
    suspendedBy?: string;
    suspendReason?: string;
  };
  status(): number;
  execPreset(action: string): Promise<unknown>;
  /** 真实 Instance.parameters 是同步方法（返回 void）；测试替身可能返回 Promise。 */
  parameters(value: unknown): Promise<unknown> | void;
  absoluteCwdPath(): string;
  getRestartProtectionStatus(value?: unknown): unknown;
  resetRestartProtection(value?: unknown): unknown;
}

interface AsyncTaskSummary {
  taskId: string;
  status: unknown;
  detail: unknown;
}

interface ProcessConfigListItem {
  file: string;
  check: boolean;
}

interface OpsTask {
  taskId: string;
  status(): unknown;
  toObject(): unknown;
}

/** 进程配置读写实际用到的 FileManager 面。 */
interface OpsFileManager {
  check(file: string): boolean;
  readEditableFile(target: string, encoding: string): Promise<string>;
  writeEditableFile(target: string, content: string, encoding: string): Promise<unknown>;
}

/** 传给 ProcessConfig 的描述（真实实现只读取 path/type/fileName，其余字段保持原样透传）。 */
interface OpsProcessConfigInfo {
  fileName: string;
  redirect: string;
  path: string;
  type: string;
  info: null;
  fromLink: null;
}

interface OpsDeps {
  clock?: ClockPort | undefined;
  socket: {
    response(payload: unknown, data: unknown): void;
    responseError(payload: unknown, err: unknown, options?: { disablePrint?: boolean }): void;
    msg(payload: unknown, event: string, data: unknown): void;
    error(payload: unknown, event: string, data: unknown): void;
  };
  getInstance(uuid: string): OpsInstance | undefined;
  quickInstallTaskType: string;
  taskCenter: {
    getTask(id: string): OpsTask | undefined;
    getTasks(type: string): OpsTask[];
  };
  getFileManager(uuid: string): OpsFileManager;
  getWritableFileManager(uuid: string): Promise<OpsFileManager>;
  hasProcessConfigWritePayload(ack: unknown): boolean;
  ProcessConfig: new (
    info: OpsProcessConfigInfo,
    manager: OpsFileManager
  ) => { write(value: unknown): Promise<void>; read(): Promise<unknown> };
  path: { normalize(value: string): string; join(...parts: string[]): string };
  i18n: { $t(key: string): string };
  log: { info(...args: unknown[]): void };
  getOutputLogStore(): { read(name: string): Promise<string | undefined> };
  statusStop: number;
}

import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { ClockPort } from "@flymanager/contracts/types";
import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
{
  const errorMessageModule = __fly_dep_0;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  function register(
    routerApp: { on(event: string, handler: (payload: unknown, ack: OpsAck) => unknown): void },
    rawDeps: OpsDeps
  ): void {
    const deps = rawDeps;
    const clock = deps.clock ?? __fly_clock_0;
    const navigation = { routerApp };
    navigation.routerApp.on("instance/query_asynchronous", (payload18: unknown, ack17: OpsAck) => {
      const parameter2 = ack17.parameter;
      const taskId2 = parameter2.taskId;
      const taskName2 = String(ack17.taskName ?? "");
      const options2: Record<string, unknown> = {
        quick_install: deps.quickInstallTaskType,
      };
      const value49 = String(options2[taskName2] || deps.quickInstallTaskType);
      if (taskId2) {
        const task2 = deps.taskCenter.getTask(String(taskId2));
        if (task2) {
          deps.socket.response(payload18, {
            taskId: task2.taskId,
            status: task2.status(),
            detail: task2.toObject(),
          });
        }
      } else {
        const items7: AsyncTaskSummary[] = [];
        for (const item22 of deps.taskCenter.getTasks(value49)) {
          items7.push({
            taskId: item22.taskId,
            status: item22.status(),
            detail: item22.toObject(),
          });
        }
        deps.socket.response(payload18, items7);
      }
    });
    navigation.routerApp.on("instance/process_config/list", (payload19: unknown, ack18: OpsAck) => {
      const instanceUuid16 = ack18.instanceUuid;
      const files = ack18.files;
      const items8: ProcessConfigListItem[] = [];
      try {
        if (!deps.getInstance(instanceUuid16)) {
          throw new AppError("INSTANCE_CONTROL_OPS_ROUTES_ERROR", (0, deps.i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        const getFileManager = (0, deps.getFileManager)(instanceUuid16);
        for (const file3 of files) {
          if (getFileManager.check(file3)) {
            items8.push({
              file: file3,
              check: true,
            });
          }
        }
        deps.socket.response(payload19, items8);
      } catch (err11) {
        deps.socket.responseError(payload19, err11);
      }
    });
    navigation.routerApp.on("instance/process_config/file", async (payload20: unknown, ack19: OpsAck) => {
      const instanceUuid17 = ack19.instanceUuid;
      const fileName = ack19.fileName;
      const hasProcessConfigWritePayload = (0, deps.hasProcessConfigWritePayload)(ack19);
      const value54 = ack19.config;
      // 不可信 ack：缺失 type 时归一化为空串（与 undefined 在解析/序列化上的既有行为一致）。
      const value55 = String(ack19.type ?? "");
      try {
        const flag6 = deps.getInstance(instanceUuid17);
        if (!flag6) {
          throw new AppError("INSTANCE_CONTROL_OPS_ROUTES_ERROR", (0, deps.i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        const writableFileManager = hasProcessConfigWritePayload
          ? await (0, deps.getWritableFileManager)(instanceUuid17)
          : (0, deps.getFileManager)(instanceUuid17);
        if (!writableFileManager.check(fileName)) {
          throw new AppError(
            "INSTANCE_CONTROL_OPS_ROUTES_ERROR",
            (0, deps.i18n.$t)("TXT_CODE_Instance_router.accessFileErr")
          );
        }
        const filePath = deps.path.normalize(deps.path.join(flag6.absoluteCwdPath(), fileName));
        const processConfig = new deps.ProcessConfig(
          {
            fileName: fileName,
            redirect: fileName,
            path: filePath,
            type: value55,
            info: null,
            fromLink: null,
          },
          writableFileManager
        );
        if (hasProcessConfigWritePayload) {
          await processConfig.write(value54);
          return deps.socket.response(payload20, true);
        }
        {
          const processConfigData = await processConfig.read();
          return deps.socket.response(payload20, processConfigData);
        }
      } catch (err12) {
        deps.socket.responseError(payload20, err12);
      }
    });
    navigation.routerApp.on("instance/outputlog", async (payload21: unknown, ack20: OpsAck) => {
      const instanceUuid18 = ack20.instanceUuid;
      try {
        const instanceOutputLogStoreData = await deps.getOutputLogStore().read(instanceUuid18);
        if (instanceOutputLogStoreData !== undefined) {
          return deps.socket.response(payload21, instanceOutputLogStoreData);
        }
        deps.socket.responseError(
          payload21,
          new Error((0, deps.i18n.$t)("TXT_CODE_Instance_router.terminalLogNotExist")),
          {
            disablePrint: true,
          }
        );
      } catch (err13) {
        deps.socket.responseError(payload21, err13);
      }
    });
    navigation.routerApp.on("instance/suspend", async (payload22: unknown, ack21: OpsAck) => {
      const instanceUuid10 = ack21.instanceUuid;
      const suspendReason = ack21.suspendReason || "未提供原因";
      const suspendedBy = ack21.suspendedBy || "admin";
      try {
        const flag7 = deps.getInstance(instanceUuid10);
        if (!flag7) {
          throw new AppError("INSTANCE_CONTROL_OPS_ROUTES_ERROR", (0, deps.i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        if (flag7.status() !== deps.statusStop) {
          await flag7.execPreset("stop");
        }
        flag7.config.isSuspended = true;
        flag7.config.suspendedAt = clock.now();
        flag7.config.suspendedBy = suspendedBy;
        flag7.config.suspendReason = suspendReason;
        await flag7.parameters(flag7.config);
        deps.log.info(
          "Instance " +
            instanceUuid10 +
            " (" +
            flag7.config.nickname +
            ") has been suspended by " +
            suspendedBy +
            ". Reason: " +
            suspendReason
        );
        deps.socket.msg(payload22, "instance/suspend", {
          instanceUuid: instanceUuid10,
          message: "实例已成功暂停",
        });
      } catch (err14) {
        deps.socket.error(payload22, "instance/suspend", {
          instanceUuid: instanceUuid10,
          err: errorMessage(err14),
        });
      }
    });
    navigation.routerApp.on("instance/unsuspend", async (payload23: unknown, ack22: OpsAck) => {
      const instanceUuid11 = ack22.instanceUuid;
      try {
        const flag8 = deps.getInstance(instanceUuid11);
        if (!flag8) {
          throw new AppError("INSTANCE_CONTROL_OPS_ROUTES_ERROR", (0, deps.i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        flag8.config.isSuspended = false;
        flag8.config.suspendedAt = 0;
        flag8.config.suspendedBy = "";
        flag8.config.suspendReason = "";
        await flag8.parameters(flag8.config);
        deps.log.info(
          "Instance " + instanceUuid11 + " (" + flag8.config.nickname + ") has been unsuspended and is now available."
        );
        deps.socket.msg(payload23, "instance/unsuspend", {
          instanceUuid: instanceUuid11,
          message: "实例已恢复，可以正常启动",
        });
      } catch (err15) {
        deps.socket.error(payload23, "instance/unsuspend", {
          instanceUuid: instanceUuid11,
          err: errorMessage(err15),
        });
      }
    });
    navigation.routerApp.on("instance/restart_protection/status", async (payload24: unknown, ack23: OpsAck) => {
      const instanceUuid12 = ack23.instanceUuid;
      const globalConfig = ack23.globalConfig;
      try {
        const flag9 = deps.getInstance(instanceUuid12);
        if (!flag9) {
          throw new AppError("INSTANCE_CONTROL_OPS_ROUTES_ERROR", (0, deps.i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        const restartProtectionStatus = flag9.getRestartProtectionStatus(globalConfig);
        deps.socket.msg(payload24, "instance/restart_protection/status", restartProtectionStatus);
      } catch (err16) {
        deps.socket.error(payload24, "instance/restart_protection/status", {
          instanceUuid: instanceUuid12,
          err: errorMessage(err16),
        });
      }
    });
    navigation.routerApp.on("instance/restart_protection/reset", async (payload25: unknown, ack24: OpsAck) => {
      const instanceUuid13 = ack24.instanceUuid;
      const globalConfig2 = ack24.globalConfig;
      try {
        const flag10 = deps.getInstance(instanceUuid13);
        if (!flag10) {
          throw new AppError("INSTANCE_CONTROL_OPS_ROUTES_ERROR", (0, deps.i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        flag10.resetRestartProtection(globalConfig2);
        deps.log.info(
          "Instance " + instanceUuid13 + " (" + flag10.config.nickname + ") restart protection has been reset by admin."
        );
        deps.socket.msg(payload25, "instance/restart_protection/reset", {
          instanceUuid: instanceUuid13,
          message: "重启保护已重置，自动重启功能已恢复",
        });
      } catch (err17) {
        deps.socket.error(payload25, "instance/restart_protection/reset", {
          instanceUuid: instanceUuid13,
          err: errorMessage(err17),
        });
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
