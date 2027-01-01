import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "events";
import __fly_ext_1 from "../../platform/file-system.js";
import __fly_ext_2 from "os";
import __fly_ext_3 from "path";
import type { ClockPort, InstanceConfig, InstanceLike, RandomPort } from "@flymanager/contracts/types";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { HttpClientPort, RconClientFactoryPort } from "@flymanager/contracts/types";
import type { FsExtraModule } from "../../module-shapes.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

/** `instances/output/max-stream-listener` 的 InstanceStreamListener 最小面。 */
interface InstanceStreamListener {
  requestForward(socket: unknown, instanceUuid: unknown): void;
  cannelForward(socket: { id: string }, instanceUuid: string): boolean;
  cancelAllForwards(socket: { id: string }): void;
  forwardViaCallback(instanceUuid: unknown, callback: (socket: unknown) => void): void;
}

/** `getQueryMapWrapper()` 的公开结构（与 platform/my-sql QueryMapWrapper 的形状一致）。 */
export interface InstanceQueryMapWrapperLike {
  select(predicate: (item: InstanceLike) => boolean): InstanceLike[];
  page(
    items: InstanceLike[],
    page?: number,
    pageSize?: number
  ): { page: number; pageSize: number; maxPage: number; total?: number; data: InstanceLike[] };
}

/** 创建实例时：请求值覆盖默认值；嵌套对象递归合并，数组整体替换。 */
function isObjectLike(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function mergeCreationConfig<T extends object>(base: T, override: unknown): T {
  if (override === undefined) {
    return base;
  }
  if (!isObjectLike(override)) {
    throw new TypeError("Invalid instance config override");
  }
  const target = asRecord(base);
  for (const key of Object.keys(override)) {
    const value = override[key];
    if (value === undefined) continue;
    const current = target[key];
    if (
      value !== null &&
      typeof value == "object" &&
      !Array.isArray(value) &&
      current !== null &&
      typeof current == "object" &&
      !Array.isArray(current)
    ) {
      mergeCreationConfig(asRecord(current), value);
    } else {
      target[key] = value;
    }
  }
  return base;
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/my-sql.js";
import __fly_dep_2 from "../output/max-stream-listener.js";
import __fly_dep_3 from "../../platform/subsystem-new.js";
import __fly_dep_4 from "./dispatcher.js";
import __fly_dep_6 from "./instance-base.js";
import __fly_dep_7 from "./instance-module.js";
import __fly_dep_8 from "../../platform/i18next-translate.js";
import __fly_dep_9 from "../../shared/sleep.js";
import __fly_dep_10 from "../../platform/log4js-max-log.js";
import __fly_dep_11 from "../../containers/async.js";
import __fly_dep_12 from "../../shared/safe-remove.js";
import __fly_dep_13 from "../../containers/flymanager-container-label.js";
import __fly_dep_14 from "./instance-isolation.js";
import __fly_dep_15 from "../../shared/uuid-global-is.js";
import __fly_dep_16 from "../output/output-log-store.js";
import __fly_dep_17 from "./autostart-skip-marker.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const appErrorModule = __fly_dep_0;
  const AppError = appErrorModule.AppError;
  const errorMessage = appErrorModule.errorMessage;
  const EventEmitter = __fly_ext_0;
  const fsExtra = __fly_ext_1 as unknown as FsExtraModule;
  const utils = __fly_dep_1;
  const streamListenerModule = __fly_dep_2;
  const os = __fly_ext_2;
  const path = __fly_ext_3;
  const mod6701 = __fly_dep_3;
  const mod6808 = __fly_dep_4;
  const instanceBase = __fly_dep_6;
  const docker = __fly_dep_7;
  const i18n = __fly_dep_8;
  const sleep = __fly_dep_9;
  const log = __fly_dep_10;
  const security = __fly_dep_11;
  const safeRemove = __fly_dep_12;
  const docker2 = __fly_dep_13;
  const instance2 = __fly_dep_14;
  const instance3 = __fly_dep_15;
  const instance4 = __fly_dep_16;
  const instance5 = __fly_dep_17;
  class InstanceTasks extends EventEmitter {
    GLOBAL_INSTANCE: string;
    GLOBAL_INSTANCE_UUID: string;
    LOG_DIR: string;
    instances: Map<string, InstanceLike>;
    instanceStream: InstanceStreamListener;
    instanceDataDir: string;
    instanceCleanupHooks: Array<(uuid: string) => void> = [];

    globalConfiguration: GlobalConfigurationInstance;
    dockerProxyService?: InstanceLike["dockerProxyService"];
    httpClient: HttpClientPort | undefined;
    rconClientFactory: RconClientFactoryPort | undefined;
    clock: ClockPort;
    random: RandomPort;

    constructor(
      globalConfiguration: GlobalConfigurationInstance,
      dockerProxyService?: InstanceLike["dockerProxyService"],
      httpClient?: HttpClientPort,
      rconClientFactory?: RconClientFactoryPort,
      clock: ClockPort = __fly_clock_0,
      random: RandomPort = __fly_random_0
    ) {
      super();
      this.globalConfiguration = globalConfiguration;
      this.dockerProxyService = dockerProxyService;
      this.httpClient = httpClient;
      this.rconClientFactory = rconClientFactory;
      this.clock = clock;
      this.random = random;
      this.GLOBAL_INSTANCE = "__MCSM_GLOBAL_INSTANCE__";
      this.GLOBAL_INSTANCE_UUID = "global0001";
      this.LOG_DIR = instance4.INSTANCE_OUTPUT_LOG_DIRECTORY;
      this.instances = new Map();
      this.instanceStream = new streamListenerModule.default();
      this.instanceDataDir = "";
      (0, instance2.registerInstanceIsolationPeerProvider)(() => Array.from(this.instances.values()));
      this.globalConfiguration.load();
      let dataInstanceData = path.join(process.cwd(), "data/InstanceData");
      if (this.globalConfiguration.config.defaultInstancePath) {
        dataInstanceData = path.normalize(this.globalConfiguration.config.defaultInstancePath);
      }
      if (!fsExtra.existsSync(dataInstanceData)) {
        fsExtra.mkdirSync(dataInstanceData, {
          recursive: true,
          mode: 493,
        });
      }
      this.instanceDataDir = path.normalize(dataInstanceData);
      (0, instance2.registerInstanceDataDirProvider)(() => this.instanceDataDir);
    }
    getInstanceDataDir() {
      return this.instanceDataDir;
    }
    async autoStart(value: Set<string> = new Set()): Promise<void> {
      await (0, sleep.sleep)(5000);
      for (const item of this.instances.values()) {
        if (item.config.processType === "docker" && value.has(item.instanceUuid)) {
          log.default.info(
            "Skip auto-start for Docker instance " +
              item.config.nickname +
              " (" +
              item.instanceUuid +
              ") because its container is already running."
          );
        } else if (item.config.eventTask.autoStart && item.status() === instanceBase.default.STATUS_STOP) {
          item
            .execPreset("start")
            .then(() => {
              log.default.info(
                (0, i18n.$t)("TXT_CODE_system_instance.autoStart", {
                  name: item.config.nickname,
                  uuid: item.instanceUuid,
                })
              );
            })
            .catch((err: unknown) => {
              log.default.error(
                (0, i18n.$t)("TXT_CODE_system_instance.autoStartErr", {
                  name: item.config.nickname,
                  uuid: item.instanceUuid,
                  reason: err,
                })
              );
            });
          await (0, sleep.sleep)(5000);
        }
      }
    }
    loadInstances() {
      const consumeInstanceAutostartSkipMarker = (0, instance5.consumeInstanceAutostartSkipMarker)();
      let load: InstanceConfig;
      if (consumeInstanceAutostartSkipMarker.warning) {
        log.default.warn(consumeInstanceAutostartSkipMarker.warning);
      }
      mod6701.default.list("InstanceConfig").forEach((item2: string) => {
        if (item2 !== this.GLOBAL_INSTANCE_UUID) {
          try {
            const load2 = mod6701.default.load("InstanceConfig", docker.default, item2);
            if (!load2) return;
            instanceBase.openInstanceConfigSecrets(load2, item2);
            const instance6 = new instanceBase.default(
              item2,
              load2,
              this.globalConfiguration,
              this.dockerProxyService,
              this.httpClient,
              this.rconClientFactory,
              this.clock,
              this.random
            );
            load2.eventTask.ignore = false;
            if (
              load2.processType === "docker" &&
              (!load2.docker?.containerName || !load2.docker.containerName.trim())
            ) {
              load2.docker ||= {};
              load2.docker.containerName = (0, docker2.formatDefaultContainerName)(item2);
              try {
                instanceBase.storeInstanceConfig(item2, load2);
              } catch (err2) {
                /* best-effort: 清理钩子/转发失败不阻断主流程 */
              }
            }
            instance6
              .forceExec(new mod6808.default())
              .then((result: unknown) => {
                void result;
              })
              .catch((err3: unknown) => {
                void err3;
              });
            this.addInstance(instance6);
          } catch (err4) {
            log.default.error(
              (0, i18n.$t)("TXT_CODE_system_instance.readInstanceFailed", {
                uuid: item2,
                error: errorMessage(err4),
              })
            );
            log.default.error(
              (0, i18n.$t)("TXT_CODE_system_instance.checkConf", {
                uuid: item2,
              })
            );
          }
        }
      });
      try {
        const loadedGlobal = mod6701.default.load("InstanceConfig", docker.default, this.GLOBAL_INSTANCE_UUID);
        if (!loadedGlobal) {
          throw new AppError("INSTANCE_GLOBAL_CONFIG_INVALID", "Global instance config is missing");
        }
        load = instanceBase.openInstanceConfigSecrets(loadedGlobal, this.GLOBAL_INSTANCE_UUID);
        if ((load == null ? undefined : load.nickname) !== this.GLOBAL_INSTANCE) {
          throw new AppError("INSTANCE_GLOBAL_CONFIG_INVALID", "Global instance config is not valid");
        }
      } catch (err5) {
        load = new docker.default();
        load.nickname = this.GLOBAL_INSTANCE;
        load.cwd = "/";
        load.startCommand = os.platform() === "win32" ? "cmd.exe" : "bash";
        load.stopCommand = "^c";
        load.ie = "utf-8";
        load.oe = "utf-8";
        load.type = instanceBase.default.TYPE_UNIVERSAL;
        load.processType = "general";
        instanceBase.storeInstanceConfig(this.GLOBAL_INSTANCE_UUID, load);
      }
      this.createInstance(
        {
          nickname: load.nickname,
          cwd: load.cwd,
          startCommand: load.startCommand,
          stopCommand: load.stopCommand,
          ie: load.ie,
          oe: load.oe,
          type: load.type,
          processType: load.processType,
        },
        true,
        this.GLOBAL_INSTANCE_UUID
      );
      (0, security.default)(() => this.getInstances())
        .catch((err6: unknown) => {
          const err62 = errorMessage(err6) || err6;
          if (typeof err62 != "string" || !err62.includes("connect ENOENT")) {
            log.default.error((0, i18n.$t)("TXT_CODE_8d4c8f7e") + ": " + String(err62));
          }
          return new Set<string>();
        })
        .then((result2: Set<string>) => {
          if (!consumeInstanceAutostartSkipMarker.skip) {
            return this.autoStart(result2);
          }
          log.default.info(
            "Deployment handoff guard consumed; preserving the current instance runtime state and skipping configured auto-start once."
          );
          return undefined;
        })
        .catch((err7: unknown) => {
          log.default.error("Instance takeover or auto-start failed: " + String(errorMessage(err7) || err7));
          if (!consumeInstanceAutostartSkipMarker.skip) {
            return this.autoStart();
          }
          return undefined;
        });
    }
    createInstance(value5: Partial<InstanceConfig> | Record<string, unknown>, value6: boolean = true, value7?: string) {
      const replaced = value7 || this.random.uuid().replace(/-/gim, "");
      // 创建时请求值必须覆盖默认配置（parameters 的 configureEntityParams 是 target 优先）。
      const mergedConfig = mergeCreationConfig(new docker.default(), value5);
      const instance7 = new instanceBase.default(
        replaced,
        mergedConfig,
        this.globalConfiguration,
        this.dockerProxyService,
        this.httpClient,
        this.rconClientFactory,
        this.clock,
        this.random
      );
      if (!mergedConfig.cwd || mergedConfig.cwd === ".") {
        mergedConfig.cwd = path.normalize(this.instanceDataDir + "/" + instance7.instanceUuid);
      }
      if (!fsExtra.existsSync(mergedConfig.cwd)) {
        fsExtra.mkdirSync(mergedConfig.cwd, {
          recursive: true,
          mode: mergedConfig.processType === "docker" ? 493 : 448,
        });
      }
      mergedConfig.ie = mergedConfig.oe = mergedConfig.fileCode = "utf8";
      instance7.parameters(mergedConfig, value6);
      void instance7.forceExec(new mod6808.default());
      this.addInstance(instance7);
      return instance7;
    }
    addInstance(emitter: InstanceLike & { on(event: string, listener: (...args: unknown[]) => void): void }) {
      if (emitter.instanceUuid == null) {
        throw new AppError("INSTANCE_UUID_EMPTY", (0, i18n.$t)("TXT_CODE_system_instance.uuidEmpty"));
      }
      if (this.instances.has(emitter.instanceUuid)) {
        throw new AppError(
          "INSTANCE_ALREADY_EXISTS",
          "The application instance " + emitter.instanceUuid + " already exists."
        );
      }
      this.instances.set(emitter.instanceUuid, emitter);
      emitter.on("data", (...payload: unknown[]) => {
        this.emit("data", emitter.instanceUuid, ...payload);
      });
      emitter.on("exit", (...payload2: unknown[]) => {
        this.emit(
          "exit",
          {
            instanceUuid: emitter.instanceUuid,
            instanceName: emitter.config.nickname,
          },
          ...payload2
        );
      });
      emitter.on("open", (...payload3: unknown[]) => {
        this.emit(
          "open",
          {
            instanceUuid: emitter.instanceUuid,
            instanceName: emitter.config.nickname,
          },
          ...payload3
        );
      });
      emitter.on("failure", (...payload4: unknown[]) => {
        this.emit(
          "failure",
          {
            instanceUuid: emitter.instanceUuid,
            instanceName: emitter.config.nickname,
          },
          ...payload4
        );
      });
    }
    registerInstanceCleanupHook(hook: (uuid: string) => void): void {
      this.instanceCleanupHooks.push(hook);
    }
    async removeInstance(count2: string, flag: boolean) {
      const flag2 = this.getInstance(count2);
      if (flag2) {
        if (flag2.status() !== instanceBase.default.STATUS_STOP) {
          throw new AppError("INSTANCE_NOT_STOPPED", (0, i18n.$t)("TXT_CODE_fb547313"));
        }
        mod6701.default.delete("InstanceConfig", count2);
        const cleanupWarnings: string[] = [];
        const handler = async (count3: string, next: () => unknown) => {
          try {
            await next();
          } catch (err8) {
            const count4 = String(errorMessage(err8) || err8 || "unknown cleanup error");
            cleanupWarnings.push(count3 + ": " + count4);
            log.default.error("Instance " + count2 + " deletion cleanup failed (" + count3 + "):", err8);
          }
        };
        await handler("runtime", () => flag2.destroy());
        await handler("memory", () => {
          if (!this.instances.delete(count2)) {
            throw new AppError("INSTANCE_NOT_IN_MEMORY", "instance was not in memory");
          }
        });
        await handler("scheduled_tasks", () => {
          for (const hook of this.instanceCleanupHooks) hook(count2);
        });
        await handler("remove_event", () => {
          this.emit("remove", count2);
        });
        if (flag) {
          await handler("instance_files", async () => (0, safeRemove.safeRemove)(flag2.absoluteCwdPath()));
        }
        return {
          committed: true,
          cleanupWarnings: cleanupWarnings,
        };
      }
      throw new AppError("INSTANCE_NOT_FOUND", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
    }
    forward(value18: unknown, value19: unknown) {
      try {
        this.instanceStream.requestForward(value19, value18);
      } catch (err9) {
        /* best-effort: 清理钩子/转发失败不阻断主流程 */
      }
    }
    stopForward(value20: string, value21: { id: string }) {
      try {
        const flag3 = this.getInstance(value20);
        if (!flag3) {
          throw new AppError("INSTANCE_NOT_FOUND", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        flag3.watchers.delete(value21.id);
        this.instanceStream.cannelForward(value21, value20);
      } catch (err10) {
        /* best-effort: 清理钩子/转发失败不阻断主流程 */
      }
    }
    stopAllForwards(value23: { id: string }) {
      this.instanceStream.cancelAllForwards(value23);
      for (const item3 of this.instances.values()) {
        item3.watchers.delete(value23.id);
      }
    }
    forEachForward(value24: unknown, callback: (value: unknown) => void) {
      this.instanceStream.forwardViaCallback(value24, (value25: unknown) => {
        callback(value25);
      });
    }
    getInstance(value26: string): InstanceLike | undefined {
      return this.instances.get(value26);
    }
    getQueryMapWrapper(): InstanceQueryMapWrapperLike {
      return new utils.QueryMapWrapper(this.instances);
    }
    exists(value27: string): boolean {
      return this.instances.has(value27);
    }
    async exitInstance(
      ctx: InstanceLike,
      force: boolean | { force?: boolean; preserveDocker?: boolean; reason?: string } = true
    ) {
      const force3 =
        typeof force == "boolean"
          ? {
              force: force,
            }
          : force;
      const force4 = force3.force !== false;
      if (!this.isGlobalInstance(ctx)) {
        instanceBase.storeInstanceConfig(ctx.instanceUuid, ctx.config);
      }
      if (force3.preserveDocker && ctx.config.processType === "docker") {
        log.default.info(
          "Detaching Docker instance " +
            ctx.config.nickname +
            " (" +
            ctx.instanceUuid +
            ") without stopping its container..."
        );
        ctx.ignoreEventTaskOnce();
        await ctx.detachProcess(force3.reason || "daemon shutdown");
        ctx.status(instanceBase.default.STATUS_STOP);
        ctx.startTimestamp = 0;
        ctx.config.eventTask.ignore = false;
        if (!this.isGlobalInstance(ctx)) {
          instanceBase.storeInstanceConfig(ctx.instanceUuid, ctx.config);
        }
        return;
      }
      if (ctx.status() === instanceBase.default.STATUS_BUSY) {
        log.default.info("Killing " + ctx.config.nickname + " (" + ctx.instanceUuid + ")...");
        await ctx.execPreset("kill");
      } else if (ctx.status() !== instanceBase.default.STATUS_STOP) {
        if (force4) {
          log.default.info("Force stopping " + ctx.config.nickname + " (" + ctx.instanceUuid + ")...");
          await ctx.execPreset("kill");
        } else {
          log.default.info("Stopping " + ctx.config.nickname + " (" + ctx.instanceUuid + ")...");
          await ctx.execPreset("stop");
        }
      }
    }
    exit(force2: boolean | { force?: boolean; preserveDocker?: boolean; reason?: string } = false) {
      const force22 =
        typeof force2 == "boolean"
          ? {
              force: force2,
            }
          : force2;
      const items: Promise<void>[] = [];
      for (const item4 of this.instances) {
        const item5 = item4[1];
        if (item5.status() !== instanceBase.default.STATUS_STOP) {
          items.push(this.exitInstance(item5, force22));
        }
      }
      void Promise.all(items);
      return new Promise<void>((callback2) => {
        let num = 0;
        const setInterval2 = setInterval(() => {
          let count = 0;
          num++;
          for (const [_item6, item7] of this.instances) {
            if (item7.status() !== instanceBase.default.STATUS_STOP) {
              count++;
              if (num > 10) {
                log.default.info(
                  (0, i18n.$t)("TXT_CODE_eadac3c2", {
                    instance: item7.config.nickname,
                  })
                );
                void this.exitInstance(item7, !force22.preserveDocker || force22);
              }
            }
          }
          if (count === 0) {
            log.default.info((0, i18n.$t)("TXT_CODE_187bb567"));
            clearInterval(setInterval2);
            callback2();
          } else {
            log.default.info(
              (0, i18n.$t)("TXT_CODE_6f23ce93", {
                count: count,
              })
            );
          }
        }, 1000);
      });
    }
    getInstances() {
      let array: InstanceLike[] = [];
      this.instances.forEach((item8: InstanceLike) => {
        if (!this.isGlobalInstance(item8)) {
          array.push(item8);
        }
      });
      array = array.sort((a: InstanceLike, b: InstanceLike) => {
        const nickname = a.config.nickname ?? "";
        const nickname2 = b.config.nickname ?? "";
        if (nickname === nickname2) {
          return 0;
        } else if (nickname > nickname2) {
          return 1;
        } else {
          return -1;
        }
      });
      return array;
    }
    isGlobalInstance(value34: InstanceLike): boolean {
      return (0, instance3.isGlobalInstanceUuid)(value34.instanceUuid);
    }
  }
  __fly_exp_0 = InstanceTasks;
  __fly_exp_1 = (
    globalConfiguration: GlobalConfigurationInstance,
    dockerProxyService?: InstanceLike["dockerProxyService"],
    httpClient?: HttpClientPort,
    rconClientFactory?: RconClientFactoryPort
  ): InstanceTasks => new InstanceTasks(globalConfiguration, dockerProxyService, httpClient, rconClientFactory);
}
const __fly_api = {
  InstanceTasks: __fly_exp_0,
  createInstanceTasks: __fly_exp_1,
};
export type InstanceTasksInstance = InstanceType<typeof __fly_api.InstanceTasks>;
export default __fly_api;
