import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_1 from "events";
import __fly_ext_2 from "i18next";
import __fly_ext_3 from "path";
import type {
  ClockPort,
  DockerOptions,
  InstanceConfig,
  InstanceLike,
  InstanceInfo,
  InstanceLifeCycleTaskManager,
  RandomPort,
  RestartProtectionConfig,
  RestartProtectionOverrides,
} from "@flymanager/contracts/types";
import type { I18nextModule } from "../../module-shapes.js";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { HttpClientPort, RconClientFactoryPort } from "@flymanager/contracts/types";
import type { InstanceUuid } from "@flymanager/contracts/brand-types";

/** 简单 options 参数（静默等）。 */
export interface SilentOptions {
  silent?: boolean;
}

/** `shared/circular-buffer` 的 CircularBuffer 最小面。 */
export interface CircularBufferLike {
  pushLog(items: string): void;
  getCache(): { items: (string | undefined)[]; wasDeleted: boolean };
}

/** `instances/lifecycle/preset-command-manager` 中本模块用到的导出。 */
export interface PresetCommandManagerLike {
  execPreset(action: string, value?: unknown): Promise<unknown>;
  setPreset(name: unknown, executor: unknown): void;
  getPreset(name: unknown): unknown;
  clearPreset(): void;
}

/** 实例工作进程/容器适配器的最小面。 */
export interface InstanceProcess {
  on(event: string, listener: (...args: unknown[]) => void): void;
  destroy(): void;
  kill(signal?: string): void;
  write(data: string | Buffer): void;
  resize?(w: number, h: number): void;
  detach?(reason: string): Promise<void> | void;
  pid?: number;
}

/** 终端观察者（resize 协同）。 */
export interface InstanceWatcher {
  terminalSize: { w: number; h: number };
}

/** `instances/lifecycle/instance-text-ops` 对外方法面。 */
export interface InstanceTextOpsLike {
  parseTextParams(value: string): string;
  getCrlfValue(): string;
  buildKeywordTriggerOutput(value: string): string;
}

/** 重启保护模块运行上下文（由 Instance 注入）。 */
export interface RestartProtectionContext {
  instanceUuid: string;
  config: InstanceConfig;
  println(level: string, message: string): void;
  storeConfig(): void;
  maxHistoryEntries: number;
  maxRestartWindowMinutes: number;
  globalRestartProtectionConfig?: { enabled?: boolean; timeWindowMinutes?: number; maxRestarts?: number } | undefined;
  restartStopMessage?: string | undefined;
  now?: (() => number) | undefined;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../../shared/is-empty-to.js";
import __fly_dep_3 from "../../shared/circular-buffer.js";
import __fly_dep_4 from "../../platform/pty-path-frpc.js";
import __fly_dep_5 from "../../platform/i18next-translate.js";
import __fly_dep_6 from "../../platform/log4js-max-log.js";
import __fly_dep_7 from "../../platform/iconv-lite.js";
import __fly_dep_8 from "./instance-status.js";
import __fly_dep_9 from "../../containers/flymanager-container-label.js";
import __fly_dep_10 from "./create-safe-environment.js";
import __fly_dep_11 from "./dispatcher.js";
import __fly_dep_12 from "./restart-protection.js";
import __fly_dep_13 from "../../platform/global-config.js";
import __fly_dep_14 from "./instance-module.js";
import __fly_dep_15 from "./life-cycle-task.js";
import __fly_dep_16 from "./preset-command-manager.js";
import __fly_dep_17 from "../pty/csi-osc.js";
import __fly_dep_18 from "./instance-text-ops.js";
import __fly_dep_19 from "./instance-secrets.js";
import __fly_dep_20 from "../../shared/instance-uuid.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  const cloneJson = __fly_dep_0.cloneJson;

  const AppError = __fly_dep_1.AppError;
  const EventEmitter = __fly_ext_1;
  const i18next = __fly_ext_2 as unknown as I18nextModule;
  const utils = __fly_dep_2;
  const asRecord = __fly_dep_0.asRecord;
  const path = __fly_ext_3;
  const storage = __fly_dep_3;
  const paths = __fly_dep_4;
  const i18n = __fly_dep_5;
  const log = __fly_dep_6;
  const decodeProcessOutput = __fly_dep_7;
  const instanceStatus = __fly_dep_8;
  const docker = __fly_dep_9;
  const instance = __fly_dep_10;
  const mod6808 = __fly_dep_11;
  const restartProtection = __fly_dep_12;
  const config = __fly_dep_13;
  const docker2 = __fly_dep_14;
  const utils2 = __fly_dep_15;
  const presetCommandManager = __fly_dep_16;
  const socket = __fly_dep_17;
  const instanceTextOpsModule = __fly_dep_18;
  const v0331m = "[0;33;1m";
  const v033m = "[0;33m";
  const v0m = "[0m";
  const filePath = ["\n\n", v033m, "[FLYMANAGER] ", v0m, v0331m, (0, i18next.t)("TXT_CODE_c5ed896f"), v0m, "\n\n"].join(
    ""
  );
  const MAX_RESTART_HISTORY_ENTRIES = 1000;
  __fly_exp_0 = MAX_RESTART_HISTORY_ENTRIES;
  const instanceSecrets = __fly_dep_19;
  __fly_exp_1 = function (config: InstanceConfig, instanceUuid: string): InstanceConfig {
    return instanceSecrets.sealInstanceConfigSecrets(config, instanceUuid);
  };
  __fly_exp_2 = function (config: InstanceConfig, instanceUuid: string): InstanceConfig {
    return instanceSecrets.openInstanceConfigSecrets(config, instanceUuid);
  };
  const storeInstanceConfig = function (instanceUuid: string, config: InstanceConfig): void {
    instanceSecrets.storeInstanceConfig(instanceUuid, config);
  };
  __fly_exp_3 = storeInstanceConfig;
  class Instance extends EventEmitter {
    static STATUS_BUSY: number;
    static STATUS_STOP: number;
    static STATUS_STOPPING: number;
    static STATUS_STARTING: number;
    static STATUS_RUNNING: number;
    static TYPE_UNIVERSAL: string;
    static TYPE_MINECRAFT_JAVA: string;
    static TYPE_MINECRAFT_BEDROCK: string;

    /** 实例配置（默认值见 instances/lifecycle/instance-module）。 */
    config: InstanceConfig;
    instanceStatus: number;
    instanceUuid: InstanceUuid;
    lock: boolean;
    startCount: number;
    autoRestartCount: number;
    startTimestamp: number;
    lifeCycleTaskManager: InstanceLifeCycleTaskManager;
    presetCommandManager: PresetCommandManagerLike;
    info: InstanceInfo;
    watchers: Map<string, InstanceWatcher>;
    outputBuffer: CircularBufferLike;
    keywordTriggerLastHit: Map<string, number>;
    isTerminalLineStart: boolean;
    process: InstanceProcess | undefined;
    outputLoopTask: ReturnType<typeof setInterval> | undefined;
    textOps: InstanceTextOpsLike;
    globalConfiguration: GlobalConfigurationInstance;
    dockerProxyService?: InstanceLike["dockerProxyService"];
    httpClient: HttpClientPort | undefined;
    rconClientFactory: RconClientFactoryPort | undefined;
    clock: ClockPort;
    random: RandomPort;

    constructor(
      instanceUuid: string,
      flag: InstanceConfig,
      globalConfiguration: GlobalConfigurationInstance,
      dockerProxyService?: InstanceLike["dockerProxyService"],
      httpClient?: HttpClientPort,
      rconClientFactory?: RconClientFactoryPort,
      clock: ClockPort = __fly_clock_0,
      random: RandomPort = __fly_random_0
    ) {
      super();
      this.globalConfiguration = globalConfiguration;
      this.clock = clock;
      this.random = random;
      this.dockerProxyService = dockerProxyService;
      this.httpClient = httpClient;
      this.rconClientFactory = rconClientFactory;
      this.instanceStatus = Instance.STATUS_STOP;
      this.instanceUuid = __fly_dep_20.asInstanceUuid("");
      this.lock = false;
      this.startCount = 0;
      this.autoRestartCount = 0;
      this.startTimestamp = 0;
      this.lifeCycleTaskManager = new utils2.LifeCycleTaskManager(this);
      this.presetCommandManager = new presetCommandManager.PresetCommandManager(this);
      this.info = {
        mcPingOnline: false,
        currentPlayers: 0,
        maxPlayers: 0,
        version: "",
        fileLock: 0,
        playersChart: [],
        openFrpStatus: false,
        latency: 0,
        allocatedPorts: [],
      };
      this.watchers = new Map<string, InstanceWatcher>();
      this.outputBuffer = new storage.CircularBuffer(64);
      this.keywordTriggerLastHit = new Map<string, number>();
      this.isTerminalLineStart = true;
      if (!instanceUuid || !flag) {
        throw new AppError("INSTANCE_BASE_ERROR", (0, i18n.$t)("TXT_CODE_instanceConf.initInstanceErr"));
      }
      this.instanceStatus = Instance.STATUS_STOP;
      this.instanceUuid = __fly_dep_20.asInstanceUuid(instanceUuid);
      this.lock = false;
      this.config = flag;
      this.config.assignmentLimit = (function (num) {
        const count7 = Number(num);
        if (!Number.isSafeInteger(count7) || count7 < 1 || count7 > 100) {
          return 1;
        } else {
          return count7;
        }
      })(this.config.assignmentLimit);
      this.config.eventTask ||= new docker2.default().eventTask;
      this.initRestartProtection();
      this.config.terminalOption ||= new docker2.default().terminalOption;
      if (this.config.proxy) {
        const proxy = new docker2.default().proxy;
        this.config.proxy = {
          ...proxy,
          ...this.config.proxy,
          customProxy: {
            ...proxy.customProxy,
            ...this.config.proxy.customProxy,
          },
        };
      } else {
        this.config.proxy = new docker2.default().proxy;
      }
      this.process = undefined;
      this.startCount = 0;
      this.textOps = new instanceTextOpsModule.InstanceTextOps({
        absoluteCwdPath: () => this.absoluteCwdPath(),
        randomUuid: () => this.random.uuid(),
        getInstanceUuid: () => this.instanceUuid,
        getConfig: () => this.config,
        getSteamCmdPath: () => paths.STEAM_CMD_PATH,
        getPortAssignInterval: () => this.globalConfiguration.config.portAssignInterval,
        getTerminalKeywordTriggers: () => this.globalConfiguration.config.terminalKeywordTriggers,
        getKeywordTriggerLastHit: () => this.keywordTriggerLastHit,
        now: () => this.clock.now(),
      });
    }
    isStoppedOrBusy() {
      return [Instance.STATUS_STOP, Instance.STATUS_BUSY].includes(this.status());
    }
    parameters(value4: Partial<InstanceConfig> & Record<string, unknown>, flag2: boolean = true) {
      if (
        (value4 == null ? undefined : value4.type) &&
        (value4 == null ? undefined : value4.type) != this.config.type
      ) {
        if (!this.isStoppedOrBusy()) {
          throw new AppError("INSTANCE_BASE_ERROR", (0, i18n.$t)("TXT_CODE_instanceConf.cantModifyInstanceType"));
        }
        (0, utils.configureEntityParams)(this.config, value4, "type", String);
        void this.forceExec(new mod6808.default());
      }
      if (
        (value4 == null ? undefined : value4.enableRcon) != null &&
        (value4 == null ? undefined : value4.enableRcon) !== this.config.enableRcon
      ) {
        if (!this.isStoppedOrBusy()) {
          throw new AppError("INSTANCE_BASE_ERROR", (0, i18n.$t)("TXT_CODE_bdfa3457"));
        }
        (0, utils.configureEntityParams)(this.config, value4, "enableRcon", Boolean);
        void this.forceExec(new mod6808.default());
      }
      if (
        (value4 == null ? undefined : value4.processType) &&
        (value4 == null ? undefined : value4.processType) !== this.config.processType
      ) {
        if (!this.isStoppedOrBusy()) {
          throw new AppError("INSTANCE_BASE_ERROR", (0, i18n.$t)("TXT_CODE_instanceConf.cantModifyProcessType"));
        }
        (0, utils.configureEntityParams)(this.config, value4, "processType", String);
        void this.forceExec(new mod6808.default());
      }
      if (
        (value4 == null ? undefined : value4.terminalOption)?.pty != null &&
        (value4 == null ? undefined : value4.terminalOption)?.pty !== this.config.terminalOption.pty
      ) {
        if (!this.isStoppedOrBusy()) {
          throw new AppError("INSTANCE_BASE_ERROR", (0, i18n.$t)("TXT_CODE_instanceConf.cantModifyPtyModel"));
        }
        (0, utils.configureEntityParams)(this.config.terminalOption, asRecord(value4.terminalOption), "pty", Boolean);
        void this.forceExec(new mod6808.default());
      }
      if (this.isStoppedOrBusy() && value4.terminalOption) {
        (0, utils.configureEntityParams)(this.config.terminalOption, value4.terminalOption, "ptyWindowCol", Number);
        (0, utils.configureEntityParams)(this.config.terminalOption, value4.terminalOption, "ptyWindowRow", Number);
      }
      if (value4.tag instanceof Array) {
        value4.tag = value4.tag.map((item11: unknown) => String(item11).trim());
        this.config.tag = value4.tag;
      }
      if (value4 == null ? undefined : value4.extraServiceConfig) {
        (0, utils.configureEntityParams)(
          this.config.extraServiceConfig,
          asRecord(value4.extraServiceConfig),
          "isOpenFrp",
          Boolean
        );
        (0, utils.configureEntityParams)(
          this.config.extraServiceConfig,
          asRecord(value4.extraServiceConfig),
          "openFrpToken",
          String
        );
        (0, utils.configureEntityParams)(
          this.config.extraServiceConfig,
          asRecord(value4.extraServiceConfig),
          "openFrpTunnelId",
          String
        );
      }
      const proxyInput = value4.proxy;
      if (proxyInput) {
        if (typeof proxyInput.policy == "string") {
          const policy = proxyInput.policy;
          if (["inherit", "enabled", "disabled"].includes(policy)) {
            this.config.proxy.policy = policy;
          }
        }
        if (proxyInput.customProxy) {
          if (proxyInput.customProxy.server != null) {
            this.config.proxy.customProxy.server = String(proxyInput.customProxy.server || "");
          }
          if (
            proxyInput.customProxy.protocol == null ||
            ["http", "https", "socks4", "socks5"].includes(proxyInput.customProxy.protocol)
          ) {
            this.config.proxy.customProxy.protocol = proxyInput.customProxy.protocol || undefined;
          }
          if (proxyInput.customProxy.username != null) {
            this.config.proxy.customProxy.username = String(proxyInput.customProxy.username || "");
          }
          if (proxyInput.customProxy.password != null) {
            this.config.proxy.customProxy.password = String(proxyInput.customProxy.password || "");
          }
        }
        if (proxyInput.noProxy != null) {
          this.config.proxy.noProxy = String(proxyInput.noProxy || "");
        }
      }
      (0, utils.configureEntityParams)(this.config, value4, "nickname", String);
      (0, utils.configureEntityParams)(this.config, value4, "renameUsed", Boolean);
      (0, utils.configureEntityParams)(this.config, value4, "_packageDNA");
      (0, utils.configureEntityParams)(this.config, value4, "commercePaymentHold", Boolean);
      (0, utils.configureEntityParams)(this.config, value4, "polarisReviewHold", Boolean);
      (0, utils.configureEntityParams)(this.config, value4, "commercePaymentHoldReason", String);
      (0, utils.configureEntityParams)(this.config, value4, "commercePaymentHoldAt", Number);
      (0, utils.configureEntityParams)(this.config, value4, "startCommand", String);
      (0, utils.configureEntityParams)(this.config, value4, "stopCommand", String);
      (0, utils.configureEntityParams)(this.config, value4, "updateCommand", String);
      (0, utils.configureEntityParams)(this.config, value4, "runAs", String);
      (0, utils.configureEntityParams)(this.config, value4, "cwd", String);
      (0, utils.configureEntityParams)(this.config, value4, "ie", String);
      (0, utils.configureEntityParams)(this.config, value4, "oe", String);
      (0, utils.configureEntityParams)(this.config, value4, "crlf", Number);
      (0, utils.configureEntityParams)(this.config, value4, "endTime", Number);
      if (Object.prototype.hasOwnProperty.call(value4 || {}, "assignmentLimit")) {
        const count8 = Number(value4.assignmentLimit);
        if (!Number.isSafeInteger(count8) || count8 < 1 || count8 > 100) {
          throw new AppError("INSTANCE_BASE_ERROR", "实例分配人数上限必须是 1 到 100 的整数");
        }
        this.config.assignmentLimit = count8;
      }
      (0, utils.configureEntityParams)(this.config, value4, "fileCode", String);
      (0, utils.configureEntityParams)(this.config, value4, "rconPassword", String);
      (0, utils.configureEntityParams)(this.config, value4, "rconPort", Number);
      (0, utils.configureEntityParams)(this.config, value4, "rconIp", String);
      (0, utils.configureEntityParams)(this.config, value4, "category", Number);
      (0, utils.configureEntityParams)(this.config, value4, "basePort", Number);
      if (value4.docker) {
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "updateCommandImage", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "containerName", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "image", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "memory", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "ports");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "extraVolumes");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "maxSpace", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "io", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "network", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "networkMode", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "networkAliases");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "cpusetCpus", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "cpuUsage", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "env");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "workingDir", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "changeWorkdir", Boolean);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "memorySwappiness", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "memorySwap", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "labels");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "capAdd");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "capDrop");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "devices");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "privileged", Boolean);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "uploadSpeedLimit", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "downloadSpeedLimit", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "gpuEnabled", Boolean);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "gpuCount", Number);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "gpuDeviceIds");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "gpuDriver", String);
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "deviceReadBps");
        (0, utils.configureEntityParams)(this.config.docker, value4.docker, "deviceWriteBps");
      }
      if (value4.pingConfig) {
        (0, utils.configureEntityParams)(this.config.pingConfig, value4.pingConfig, "ip", String);
        (0, utils.configureEntityParams)(this.config.pingConfig, value4.pingConfig, "port", Number);
        (0, utils.configureEntityParams)(this.config.pingConfig, value4.pingConfig, "type", Number);
      }
      if (value4.eventTask) {
        const autoRestart = this.config.eventTask.autoRestart;
        (0, utils.configureEntityParams)(this.config.eventTask, value4.eventTask, "autoStart", Boolean);
        (0, utils.configureEntityParams)(this.config.eventTask, value4.eventTask, "autoRestart", Boolean);
        (0, utils.configureEntityParams)(this.config.eventTask, value4.eventTask, "autoRestartMaxTimes", Number);
        (0, utils.configureEntityParams)(this.config.eventTask, value4.eventTask, "ignore", Boolean);
        if (autoRestart === false && this.config.eventTask.autoRestart) {
          this.resetRestartProtection(undefined, {
            silent: true,
          });
        }
      }
      if (value4.terminalOption) {
        (0, utils.configureEntityParams)(this.config.terminalOption, value4.terminalOption, "haveColor", Boolean);
      }
      if (
        this.config.processType === "docker" &&
        !!this.instanceUuid &&
        (!this.config.docker?.containerName || !this.config.docker.containerName.trim())
      ) {
        this.config.docker ||= {};
        this.config.docker.containerName = (0, docker.formatDefaultContainerName)(this.instanceUuid);
      }
      if (flag2) {
        if (!this.config.basePort) {
          this.allocatePort(this.config);
        }
        storeInstanceConfig(this.instanceUuid, this.config);
      }
    }
    allocatePort(value8: InstanceConfig) {
      const value9 = this.globalConfiguration.config;
      const [allocatablePortRange, allocatablePortRange2] = value9.allocatablePortRange;
      value8.basePort = value9.currentAllocatablePort;
      value9.currentAllocatablePort += value9.portAssignInterval;
      if (value9.currentAllocatablePort > allocatablePortRange2!) {
        value9.currentAllocatablePort = allocatablePortRange!;
      }
      if (value8.basePort <= value9.port && value8.basePort + value9.portAssignInterval >= value9.port) {
        value8.basePort = value9.port + 1;
        value9.currentAllocatablePort = value8.basePort + value9.portAssignInterval;
      }
      this.globalConfiguration.store();
    }
    resetConfigWithoutDocker() {
      const parsed = cloneJson<DockerOptions>(this.config.docker);
      if (!(parsed == null ? undefined : parsed.isResetDockerCfg)) {
        delete parsed.image;
        delete parsed.env;
        delete parsed.ports;
        delete parsed.workingDir;
        delete parsed.changeWorkdir;
        delete parsed.containerName;
        this.config.updateCommand = "";
        this.config.startCommand = "";
        this.config.stopCommand = "^C";
        this.config.type = Instance.TYPE_UNIVERSAL;
      }
      this.config.docker = parsed;
    }
    setLock(lock: boolean) {
      if (this.lock === true && lock === true) {
        throw new AppError("INSTANCE_BASE_ERROR", (0, i18n.$t)("TXT_CODE_ca030197"));
      }
      this.lock = lock;
    }
    async forceExec(value12: { exec(instance: unknown): Promise<unknown> }): Promise<unknown> {
      return await value12.exec(this);
    }
    async forceExecDefault(): Promise<unknown> {
      return await this.forceExec(new mod6808.default());
    }
    status(instanceStatus?: number) {
      if (instanceStatus != null) {
        this.instanceStatus = instanceStatus;
      }
      return this.instanceStatus;
    }
    started(process2: InstanceProcess) {
      this.isTerminalLineStart = true;
      this.config.lastDatetime = this.clock.now();
      const oe = this.config.terminalOption.pty ? "utf-8" : this.config.oe;
      process2.on("data", (payload: unknown) => {
        this.pushOutput((0, decodeProcessOutput.decodeProcessOutput)(payload, oe));
      });
      process2.on("exit", (payload2: unknown) => {
        if (this.process === process2) {
          this.stopped(Number(payload2) || 0);
        }
      });
      process2.on("health", (dockerHealth: unknown) => {
        if (this.process === process2) {
          this.info.dockerHealth = dockerHealth;
          this.emit("dockerHealth", dockerHealth);
        }
      });
      this.process = process2;
      this.instanceStatus = Instance.STATUS_RUNNING;
      this.emit("open", this);
      this.lifeCycleTaskManager.execLifeCycleTask(1);
      this.startOutputLoop();
    }
    failure(text3: Error): never {
      this.emit("failure", text3);
      this.println("ERROR", text3.message ?? String(text3));
      throw text3;
    }
    stopped(value14 = 0) {
      this.println("INFO", (0, i18n.$t)("TXT_CODE_70ce6fbb"));
      this.releaseResources();
      if (this.instanceStatus != Instance.STATUS_STOP) {
        this.instanceStatus = Instance.STATUS_STOP;
        this.startTimestamp = 0;
        this.emit("exit", value14);
        storeInstanceConfig(this.instanceUuid, this.config);
      }
      this.stopOutputLoop();
      this.lifeCycleTaskManager.execLifeCycleTask(0);
      if (!this.config.eventTask.ignore && this.config.eventTask.autoRestart) {
        if (this.shouldTriggerRestartProtection()) {
          this.triggerRestartProtection();
        } else {
          const autoRestartMaxTimes = this.config.eventTask.autoRestartMaxTimes;
          if (autoRestartMaxTimes == -1 || this.autoRestartCount < autoRestartMaxTimes) {
            this.recordRestartAttempt();
            this.execPreset("start")
              .then(() => {
                this.autoRestartCount++;
                this.println(
                  (0, i18n.$t)("TXT_CODE_instanceConf.info"),
                  (0, i18n.$t)("TXT_CODE_instanceConf.autoRestart")
                );
              })
              .catch((err) => {
                this.println(
                  (0, i18n.$t)("TXT_CODE_instanceConf.error"),
                  (0, i18n.$t)("TXT_CODE_instanceConf.autoRestartErr", {
                    err: err,
                  })
                );
              });
          } else {
            this.println((0, i18n.$t)("TXT_CODE_instanceConf.error"), (0, i18n.$t)("TXT_CODE_894b8e52"));
          }
        }
      }
      this.config.eventTask.ignore = false;
      if (new Date().getTime() - this.startTimestamp < 2000) {
        this.println("ERROR", (0, i18n.$t)("TXT_CODE_aae2918f"));
      }
    }
    ignoreEventTaskOnce() {
      if (this.config.eventTask) {
        this.config.eventTask.ignore = true;
      }
    }
    println(value16: string, value17: string) {
      const formatTerminalLine = (0, socket.formatTerminalLine)(value16, value17, this.isTerminalLineStart);
      this.isTerminalLineStart = (0, socket.getTerminalLineStartAfterText)(
        formatTerminalLine,
        this.isTerminalLineStart
      );
      this.emit("data", formatTerminalLine);
    }
    print(value18: unknown) {
      const count = typeof value18 == "string" ? value18 : String(value18 ?? "");
      const text4 = count + this.buildKeywordTriggerOutput(count);
      this.isTerminalLineStart = (0, socket.getTerminalLineStartAfterText)(text4, this.isTerminalLineStart);
      this.emit("data", text4);
    }
    releaseResources() {
      let process3;
      try {
        if ((process3 = this.process) !== null && process3 !== undefined) {
          process3.destroy();
        }
      } catch (err2) {
        log.default.error("Instance " + this.instanceUuid + ", Release resources error: " + err2);
      } finally {
        this.process = undefined;
      }
      this.keywordTriggerLastHit.clear();
      this.resetInstanceRuntimeInfo();
    }
    async detachProcess(value20 = "daemon shutdown") {
      let process4;
      try {
        if (this.process && typeof this.process.detach == "function") {
          await this.process.detach(value20);
        } else if ((process4 = this.process) !== null && process4 !== undefined) {
          process4.destroy();
        }
      } catch (err3) {
        log.default.error("Instance " + this.instanceUuid + ", Detach process error: " + err3);
      } finally {
        this.process = undefined;
      }
      this.keywordTriggerLastHit.clear();
      this.stopOutputLoop();
      this.lifeCycleTaskManager.execLifeCycleTask(0);
      this.resetInstanceRuntimeInfo();
    }
    resetInstanceRuntimeInfo() {
      this.info = {
        mcPingOnline: false,
        currentPlayers: 0,
        maxPlayers: 0,
        version: "",
        fileLock: 0,
        playersChart: [],
        openFrpStatus: false,
        latency: 0,
        allocatedPorts: this.info.allocatedPorts ?? [],
      };
    }
    destroy() {
      if (this.process && this.process.pid) {
        this.process.kill("SIGKILL");
      }
      this.process = undefined;
    }
    fullTime() {
      const date = new Date();
      return date.toLocaleDateString() + " " + date.getHours() + ":" + date.getMinutes();
    }
    hasCwdPath() {
      return !!this.config.cwd;
    }
    absoluteCwdPath() {
      if (!this.config || !this.config.cwd) {
        throw new AppError("INSTANCE_BASE_ERROR", "Instance config error, cwd is Null!");
      }
      if (path.isAbsolute(this.config.cwd)) {
        return path.normalize(this.config.cwd);
      } else {
        return path.normalize(path.join(process.cwd(), this.config.cwd));
      }
    }
    async execPreset(value21: string, value22?: unknown) {
      if (this.presetCommandManager) {
        return await this.presetCommandManager.execPreset(value21, value22);
      }
      throw new AppError("INSTANCE_BASE_ERROR", "Preset Manager does not exist");
    }
    setPreset(value23: unknown, value24: unknown) {
      this.presetCommandManager.setPreset(value23, value24);
    }
    getPreset(value25: unknown) {
      return this.presetCommandManager.getPreset(value25);
    }
    clearPreset() {
      this.presetCommandManager.clearPreset();
    }
    computeTerminalSize() {
      let w = this.config.terminalOption.ptyWindowCol;
      let h = this.config.terminalOption.ptyWindowRow;
      for (const item of this.watchers.values()) {
        const { w: w2, h: h2 } = item.terminalSize;
        if (w2 && h2) {
          if (w2 < w) {
            w = w2;
          }
          if (h2 < h) {
            h = h2;
          }
        }
      }
      return {
        w: w,
        h: h,
      };
    }
    resetPingInfo() {
      this.info.mcPingOnline = false;
      this.info.currentPlayers = 0;
      this.info.maxPlayers = 0;
      this.info.version = "";
      this.info.latency = 0;
    }
    parseTextParams(value: string): string {
      return this.textOps.parseTextParams(value);
    }
    getCrlfValue(): string {
      return this.textOps.getCrlfValue();
    }
    generateEnv() {
      return (0, instance.createSafeInstanceEnvironment)(process.env, this.config.runAs);
    }
    restartProtectionContext(): RestartProtectionContext {
      return {
        instanceUuid: this.instanceUuid,
        config: this.config,
        println: (level: string, message: string): void => this.println(level, message),
        storeConfig: (): void => {
          storeInstanceConfig(this.instanceUuid, this.config);
        },
        maxHistoryEntries: MAX_RESTART_HISTORY_ENTRIES,
        maxRestartWindowMinutes: config.MAX_RESTART_WINDOW_MINUTES,
        globalRestartProtectionConfig: this.globalConfiguration.config.restartProtectionConfig,
        restartStopMessage: this.globalConfiguration.config.restartStopMessage,
        now: () => this.clock.now(),
      };
    }
    initRestartProtection(): void {
      restartProtection.initRestartProtection(this.restartProtectionContext());
    }
    shouldTriggerRestartProtection(): boolean {
      return restartProtection.shouldTriggerRestartProtection(this.restartProtectionContext());
    }
    triggerRestartProtection(): void {
      restartProtection.triggerRestartProtection(this.restartProtectionContext());
    }
    recordRestartAttempt(): void {
      restartProtection.recordRestartAttempt(this.restartProtectionContext());
    }
    getRestartProtectionConfig(value39?: RestartProtectionOverrides): RestartProtectionConfig {
      return restartProtection.getRestartProtectionConfig(this.restartProtectionContext(), value39);
    }
    resetRestartProtection(value44?: RestartProtectionOverrides, value45?: SilentOptions): void {
      restartProtection.resetRestartProtection(this.restartProtectionContext(), value44, value45);
    }
    getRestartProtectionStatus(value48?: RestartProtectionOverrides) {
      return restartProtection.getRestartProtectionStatus(this.restartProtectionContext(), value48);
    }
    getRestartStopMessage(_value?: unknown): string {
      return restartProtection.getRestartStopMessage(this.restartProtectionContext());
    }
    pushOutput(count4: string) {
      const text7 = count4 + this.buildKeywordTriggerOutput(count4);
      this.isTerminalLineStart = (0, socket.getTerminalLineStartAfterText)(text7, this.isTerminalLineStart);
      this.outputBuffer.pushLog(text7);
    }
    buildKeywordTriggerOutput(text: string): string {
      return this.textOps.buildKeywordTriggerOutput(text);
    }
    startOutputLoop() {
      this.stopOutputLoop();
      this.outputLoopTask = setInterval(() => {
        const { items: items3, wasDeleted: wasDeleted } = this.outputBuffer.getCache();
        if (items3.length) {
          if (wasDeleted) {
            items3.unshift(filePath);
          }
          this.emit("data", items3.join(""));
        }
      }, 50);
    }
    stopOutputLoop() {
      if (this.outputLoopTask) {
        clearInterval(this.outputLoopTask);
      }
      this.outputLoopTask = undefined;
    }
  }
  Instance.STATUS_BUSY = instanceStatus.STATUS_BUSY;
  Instance.STATUS_STOP = instanceStatus.STATUS_STOP;
  Instance.STATUS_STOPPING = instanceStatus.STATUS_STOPPING;
  Instance.STATUS_STARTING = instanceStatus.STATUS_STARTING;
  Instance.STATUS_RUNNING = instanceStatus.STATUS_RUNNING;
  Instance.TYPE_UNIVERSAL = docker2.TYPE_UNIVERSAL;
  Instance.TYPE_MINECRAFT_JAVA = docker2.TYPE_MINECRAFT_JAVA;
  Instance.TYPE_MINECRAFT_BEDROCK = docker2.TYPE_MINECRAFT_BEDROCK;
  __fly_exp_4 = Instance;
}
const __fly_api = {
  MAX_RESTART_HISTORY_ENTRIES: __fly_exp_0,
  sealInstanceConfigSecrets: __fly_exp_1,
  openInstanceConfigSecrets: __fly_exp_2,
  storeInstanceConfig: __fly_exp_3,
  default: __fly_exp_4,
};
export default __fly_api;
