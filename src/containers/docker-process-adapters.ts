import __fly_ext_0 from "../platform/file-system.js";
import __fly_ext_1 from "i18next";
import __fly_ext_2 from "path";
import __fly_ext_3 from "stream";
/**
 * Docker 容器启动配置与进程适配（containers 模块）。
 */
import type { DockerOptions, NodeStreamModule } from "@flymanager/contracts/types";
import type { InstanceDockerAttachTarget, InstanceDockerSetupTarget } from "@flymanager/contracts/instance-targets";
import type { FsExtraModule, I18nextModule } from "../module-shapes.js";

/** docker DeviceRequests 项（GPU）。 */
interface GpuDeviceRequest {
  Driver: string;
  Capabilities: string[][];
  Options: Record<string, unknown>;
  DeviceIDs?: string[];
  Count?: number;
}

/** docker 绑定挂载项。 */
interface BindMount {
  Type: "bind";
  Source: string;
  Target: string;
}

/** docker inspect 的 State 中健康快照需要的字段（与 `readDockerHealthSnapshot` 的结构一致）。 */
interface DockerContainerState {
  Status?: unknown;
  Running?: unknown;
  Restarting?: unknown;
  Paused?: unknown;
  Dead?: unknown;
  Health?: {
    Status?: unknown;
    Log?: Array<{ Output?: unknown; ExitCode?: unknown; Start?: unknown; End?: unknown }>;
    FailingStreak?: unknown;
  };
}

/** dockerode 容器（本模块经 dockerode 客户端拿到的实例）最小面。 */
interface DockerContainerLike {
  id: string;
  modem?: {
    dial(
      options: Record<string, unknown>,
      callback: (err: Error | null, stream?: NodeJS.ReadWriteStream) => void
    ): void;
  };
  attach(options: Record<string, unknown>): NodeJS.ReadWriteStream;
  start(): Promise<unknown>;
  wait(callback: (err: Error | null, code?: number | null) => void): void;
  kill(): Promise<unknown>;
  remove(): Promise<unknown>;
  resize(options: { h: number; w: number }): void;
  inspect(): Promise<{ State: DockerContainerState }>;
}

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/error-shape.js";
import __fly_dep_2 from "../shared/app-error.js";
import __fly_dep_3 from "../shared/command-string-to.js";
import __fly_dep_4 from "./check-name-image.js";
import __fly_dep_5 from "./max-builder-progress.js";
import __fly_dep_6 from "../shared/is-empty-to.js";
import __fly_dep_7 from "../platform/i18next-translate.js";
import __fly_dep_8 from "../shared/get-linux-system.js";
import __fly_dep_9 from "../shared/completed-task-retention.js";
import __fly_dep_10 from "../platform/log4js-max-log.js";
import __fly_dep_11 from "../instances/lifecycle/instance-isolation.js";
import __fly_dep_13 from "../platform/iconv-lite.js";
import __fly_dep_14 from "../security/secret-configured-log.js";
import __fly_dep_15 from "./flymanager-container-label.js";
import __fly_dep_16 from "./tenant-proxy-credentials.js";
import __fly_dep_17 from "../platform/summarize-for-log.js";
import __fly_dep_18 from "./should-treat-container.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const rawStatusCode = __fly_dep_1.rawStatusCode;
  const errorMessageModule = __fly_dep_2;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  __fly_exp_0 = __fly_exp_1 = __fly_exp_2 = __fly_exp_3 = undefined;
  const i18next = __fly_ext_1 as unknown as I18nextModule;
  const commandStringToArray = __fly_dep_3;
  const docker = __fly_dep_4;
  const docker2 = __fly_dep_5;
  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const utils = __fly_dep_6;
  const path = __fly_ext_2;
  const stream = __fly_ext_3 as unknown as NodeStreamModule;
  const i18n = __fly_dep_7;
  const utils2 = __fly_dep_8;
  const utils3 = __fly_dep_9;
  const log = __fly_dep_10;
  const instanceIsolation = __fly_dep_11;
  const decodeProcessOutput = __fly_dep_13;
  const utils4 = __fly_dep_14;
  const docker3 = __fly_dep_15;
  const docker4 = __fly_dep_16;
  const logSanitize = __fly_dep_17;
  const docker5 = __fly_dep_18;
  function callback(container72: DockerContainerLike): NodeJS.ReadWriteStream | Promise<NodeJS.ReadWriteStream> {
    const query = {
      stream: true,
      stdout: true,
      stderr: true,
      stdin: true,
    };
    const modem = container72.modem;
    if (modem && modem.dial) {
      return new Promise((callback2, reject) => {
        modem.dial(
          {
            path: "/containers/" + container72.id + "/attach?",
            method: "POST",
            isStream: true,
            hijack: true,
            openStdin: true,
            file: Buffer.alloc(0),
            statusCodes: {
              200: true,
              404: "no such container",
              500: "server error",
            },
            options: {
              ...query,
              hijack: true,
              _query: query,
            },
          },
          (value3: Error | null, filePath2?: NodeJS.ReadWriteStream) =>
            value3
              ? reject(value3)
              : filePath2
                ? void callback2(filePath2)
                : reject(new Error("Docker attach returned no stream"))
        );
      });
    } else {
      return container72.attach({
        ...query,
        hijack: true,
      });
    }
  }
  class StartupDockerProcessError extends Error {
    constructor(value5: string) {
      super(value5);
    }
  }
  function callback3(count: string, event: unknown): void {
    log.default.warn("[DockerLifecycle] " + count, (0, utils4.safeErrorLogMetadata)(event));
  }
  function callback4(event2: string, event3: () => unknown): void {
    Promise.resolve()
      .then(event3)
      .catch((err) => callback3(event2, err));
  }
  __fly_exp_3 = StartupDockerProcessError;
  const PROXY_REQUIRED_STARTUP_ERROR =
    "Proxy is required for this Docker instance but could not be configured; the instance was not started";
  __fly_exp_2 = PROXY_REQUIRED_STARTUP_ERROR;
  let num = 0;
  const items: Array<() => void> = [];
  function callback5(next: () => Promise<unknown>): Promise<void> {
    return new Promise<void>((resolve2) => {
      const handler = () => {
        num += 1;
        next()
          .catch(() => {})
          .finally(() => {
            num -= 1;
            const itemsItem = items.shift();
            if (itemsItem) {
              itemsItem();
            }
            resolve2();
          });
      };
      if (num < 8) {
        handler();
      } else {
        items.push(handler);
      }
    });
  }
  function callback6(event4: unknown): Array<{ Path: string; Rate: number }> {
    if (Array.isArray(event4)) {
      return asUnknownArray(event4)
        .map((item: unknown) => {
          const match = String(item || "")
            .trim()
            .match(/^([^:]+):(\d+)([KMG]?B?)$/i);
          if (!match) {
            return null;
          }
          const upperText = (match[3] || "").charAt(0).toUpperCase();
          const count2 = upperText === "K" ? 1024 : upperText === "M" ? 1048576 : upperText === "G" ? 1073741824 : 1;
          return {
            Path: match[1]!.trim(),
            Rate: Number(match[2]!) * count2,
          };
        })
        .filter((item2: { Path: string; Rate: number } | null) => item2 !== null);
    } else {
      return [];
    }
  }
  class SetupDockerContainer extends utils3.AsyncTask {
    instance: InstanceDockerSetupTarget;
    startCommand: string | undefined;
    imageOverride: string | undefined;
    container!: DockerContainerLike;

    constructor(value14: InstanceDockerSetupTarget, startCommand?: string, imageOverride?: string) {
      super();
      this.instance = value14;
      this.startCommand = startCommand;
      this.imageOverride = imageOverride;
    }
    override async onStart() {
      let text;
      let imageOverride2;
      const value16 = this.instance;
      const startCommand2 = this.startCommand;
      const defaultDocker = new docker2.DefaultDocker();
      const targetPath = value16.absoluteCwdPath();
      if (!fsExtra.existsSync(targetPath)) {
        await fsExtra.mkdirs(targetPath);
      }
      await fsExtra.chmod(targetPath, 511).catch((err2: unknown) => {
        log.default.warn(
          "Failed to chmod Docker workspace to 0777: " + targetPath + ": " + (errorMessage(err2) || err2)
        );
      });
      await value16.forceExec(new docker.default(this.imageOverride));
      let commandStringToArray2: string[];
      if (
        ((text = value16.config?.startCommand) === null || text === undefined ? undefined : text.trim()) ||
        (startCommand2 == null ? undefined : startCommand2.trim())
      ) {
        const startCommand3 = startCommand2 ?? value16.config.startCommand;
        commandStringToArray2 = (0, commandStringToArray.commandStringToArray)(value16.parseTextParams(startCommand3));
      } else {
        commandStringToArray2 = [];
      }
      const docker6 = value16.config.docker;
      if (!docker6) {
        throw new AppError("DOCKER_PROCESS_ADAPTERS_ERROR", "Instance's Docker configuration is not found! ");
      }
      const docker62 = docker6;
      const compilePortPlan = (0, docker4.compilePortPlan)(
        docker6.ports || [],
        (value22: string) => value16.parseTextParams(value22),
        () => new Error((0, i18n.$t)("TXT_CODE_1cf6fc4b")),
        () => new Error((0, i18next.t)("TXT_CODE_2029027e"))
      );
      const portBindings = compilePortPlan.bindings;
      const exposedPorts = compilePortPlan.exposed;
      const published = compilePortPlan.published;
      const compileVolumePlan = (0, docker4.compileVolumePlan)(
        docker6.extraVolumes || [],
        () => new Error((0, i18n.$t)("TXT_CODE_ae441ea3")),
        () => new Error((0, i18n.$t)("TXT_CODE_dca030b8"))
      );
      const calculateResourceLimits = (0, docker4.calculateResourceLimits)(
        docker6,
        (v: string) =>
          new Error(
            (0, i18n.$t)("TXT_CODE_instance.invalidCpu", {
              v: v,
            })
          )
      );
      const {
        memory: memory,
        memorySwap: memorySwap,
        memorySwappiness: memorySwappiness,
        cpuQuota: cpuQuota,
        cpuPeriod: cpuPeriod,
        cpusetCpus: cpusetCpus,
      } = calculateResourceLimits;
      const v2 = docker6.containerName || (0, docker3.formatDefaultContainerName)(value16.instanceUuid);
      if (v2 && (v2.length > 64 || v2.length < 2)) {
        throw new AppError(
          "DOCKER_PROCESS_ADAPTERS_ERROR",
          (0, i18n.$t)("TXT_CODE_instance.invalidContainerName", {
            v: v2,
          })
        );
      }
      const tty = value16.config.terminalOption.pty;
      const workingDir = docker6.workingDir || undefined;
      const capAdd = Array.isArray(docker62.capAdd) ? docker62.capAdd : [];
      const capDrop = Array.isArray(docker62.capDrop) ? docker62.capDrop : [];
      const devices2 = docker62.devices;
      const devices = Array.isArray(devices2)
        ? devices2.map((item3) => {
            const flag = String(item3 || "");
            if (!flag) {
              throw new AppError("DOCKER_PROCESS_ADAPTERS_ERROR", (0, i18n.$t)("TXT_CODE_ae441ea4"));
            }
            const mapped = flag.split("|").map((item4) => item4.trim());
            if (!mapped[0]) {
              throw new AppError("DOCKER_PROCESS_ADAPTERS_ERROR", (0, i18n.$t)("TXT_CODE_ae441ea4"));
            }
            return {
              PathOnHost: mapped[0],
              PathInContainer: mapped[1] || mapped[0],
              CgroupPermissions: mapped[2] || "rwm",
            };
          })
        : [];
      const items3 = callback6(docker62.deviceReadBps);
      const items4 = callback6(docker62.deviceWriteBps);
      const deviceRequests = (function (value27: DockerOptions) {
        if (!(value27 == null ? undefined : value27.gpuEnabled)) {
          return;
        }
        const gpuCount = value27.gpuCount ?? -1;
        const gpuDeviceIds = Array.isArray(value27.gpuDeviceIds) ? value27.gpuDeviceIds : [];
        const driver = String(value27.gpuDriver || "");
        if (!Number.isInteger(gpuCount) || gpuCount < -1 || gpuCount > 128) {
          throw new AppError(
            "DOCKER_PROCESS_ADAPTERS_ERROR",
            (0, i18n.$t)("TXT_CODE_gpu_invalid_count", {
              v: String(gpuCount),
            })
          );
        }
        if (
          gpuDeviceIds.length > 128 ||
          gpuDeviceIds.some((item7: unknown) => !/^[a-zA-Z0-9_-]+$/.test(String(item7)))
        ) {
          throw new AppError(
            "DOCKER_PROCESS_ADAPTERS_ERROR",
            (0, i18n.$t)("TXT_CODE_gpu_invalid_device_id", {
              v: gpuDeviceIds.join(","),
            })
          );
        }
        if (gpuDeviceIds.length > 0 && gpuCount > 0) {
          throw new AppError("DOCKER_PROCESS_ADAPTERS_ERROR", (0, i18n.$t)("TXT_CODE_gpu_conflict_count_and_ids"));
        }
        if (gpuCount === 0 && gpuDeviceIds.length === 0) {
          return;
        }
        const options: GpuDeviceRequest = {
          Driver: driver,
          Capabilities: [["gpu"]],
          Options: {},
        };
        if (gpuDeviceIds.length > 0) {
          options.DeviceIDs = gpuDeviceIds;
          options.Count = 0;
        } else {
          options.Count = gpuCount;
        }
        return [options];
      })(docker62);
      let source = value16.absoluteCwdPath();
      const instanceDataDir = instanceIsolation.getInstanceDataDir();
      const filePath =
        (0, utils.toText)(process.env.FLYMANAGER_DOCKER_WORKSPACE_PATH || process.env.MCSM_DOCKER_WORKSPACE_PATH) || "";
      if (filePath && source.includes(instanceDataDir)) {
        source = path.normalize(path.join(filePath, value16.instanceUuid));
      }
      if (!fsExtra.existsSync(source)) {
        fsExtra.mkdirsSync(source);
      }
      await fsExtra.chmod(source, 511).catch((err4: unknown) => {
        log.default.warn("Failed to chmod Docker workspace to 0777: " + source + ": " + (errorMessage(err4) || err4));
      });
      const mounts: BindMount[] = [];
      for (const item5 of compileVolumePlan) {
        const source2 = value16.parseTextParams(item5.hostPath);
        if (!fsExtra.existsSync(source2)) {
          fsExtra.mkdirsSync(source2);
          await fsExtra.chmod(source2, 493);
        }
        mounts.push({
          Type: "bind",
          Source: source2,
          Target: value16.parseTextParams(item5.containerPath),
        });
      }
      if (workingDir && source) {
        mounts.push({
          Type: "bind",
          Source: source,
          Target: value16.parseTextParams(workingDir),
        });
      }
      log.default.info("----------------");
      log.default.info("[SetupDockerContainer]");
      log.default.info("UUID: [" + value16.instanceUuid + "] [" + value16.config.nickname + "]");
      log.default.info("NAME: [" + v2 + "]");
      log.default.info("COMMAND: " + JSON.stringify((0, logSanitize.summarizeCommandForLog)(commandStringToArray2)));
      log.default.info("CWD: " + source + ", WORKING_DIR: " + workingDir);
      log.default.info("NET_MODE: " + docker6.networkMode);
      log.default.info("OPEN_PORT: " + JSON.stringify(portBindings));
      log.default.info("Volume Mounts: " + JSON.stringify(mounts));
      log.default.info("NET_ALIASES: " + JSON.stringify(docker6.networkAliases));
      log.default.info(
        "MEM_LIMIT: " +
          (memory ? (memory / 1024 / 1024).toFixed(2) : "--") +
          " MB, Swap: " +
          (memorySwap ? (memorySwap / 1024 / 1024).toFixed(2) : "--") +
          " MB"
      );
      log.default.info("TYPE: Docker Container");
      if (workingDir) {
        value16.println("INFO", (0, i18n.$t)("TXT_CODE_e76e49e9") + source + " --> " + workingDir + "\n");
      }
      if (published.length) {
        value16.info.allocatedPorts = published;
        value16.println("INFO", (0, i18n.$t)("TXT_CODE_c1c548fb"));
        published.forEach((item6) => {
          value16.println(
            "INFO",
            (0, i18n.$t)("TXT_CODE_1e03347e", {
              host: item6.host,
              container: item6.container,
              protocol: item6.protocol,
            })
          );
        });
      } else {
        value16.info.allocatedPorts = [];
      }
      const collectEnvironment = (0, docker4.collectEnvironment)(Array.isArray(docker6.env) ? docker6.env : []);
      try {
        const forInstance = await value16.dockerProxyService?.resolveForInstance(value16);
        if (forInstance) {
          (0, docker4.addProxyEnvironment)(
            collectEnvironment.values,
            forInstance.url,
            forInstance.noProxy,
            forInstance.credentials
          );
          value16.println("INFO", "[Proxy] Docker instance will route traffic via proxy service");
        }
      } catch (err5) {
        const count3 = (function (value30) {
          if (value30 instanceof Error && /外部代理连接失败|代理池刷新失败/.test(value30.message)) {
            return value30.message;
          } else {
            return PROXY_REQUIRED_STARTUP_ERROR;
          }
        })(err5);
        log.default.warn(
          "[Proxy] proxy setup failed; Docker instance was not started",
          (0, utils4.safeErrorLogMetadata)(err5)
        );
        value16.println("ERROR", "[Proxy] " + count3);
        throw new StartupDockerProcessError(String(count3));
      }
      const serializeEnvironment = (0, docker4.serializeEnvironment)(
        collectEnvironment.values,
        collectEnvironment.passthrough
      );
      let entrypoint: string | string[] | undefined = commandStringToArray2.length
        ? commandStringToArray2[0]
        : undefined;
      const cmd = commandStringToArray2.length > 1 ? commandStringToArray2.slice(1) : undefined;
      const { Version: version } = await defaultDocker.version();
      const value31 = version.split(".")[0]!;
      if (Number(value31.replace("v", "")) >= 29 && entrypoint !== undefined) {
        entrypoint = [entrypoint];
      }
      log.default.info("Container command configured: " + Boolean(entrypoint));
      log.default.info("Container argument count: " + ((cmd == null ? undefined : cmd.length) ?? 0));
      log.default.info("Docker Version: " + version);
      log.default.info("----------------");
      const count4 = String(value16.config.runAs || "").trim();
      let user = count4 || undefined;
      if (count4 && process.platform === "linux" && !count4.includes(":") && !/^\d+$/.test(count4)) {
        try {
          const { uid: uid, gid: gid } = await (0, utils2.getLinuxSystemId)(count4);
          user = uid + ":" + gid;
        } catch (err6) {
          log.default.warn(
            "Failed to resolve Docker runAs user " +
              count4 +
              "; keeping the configured name: " +
              String(errorMessage(err6) || err6)
          );
        }
      }
      this.container = await defaultDocker.createContainer({
        Entrypoint: entrypoint,
        Cmd: cmd,
        name: v2,
        Hostname: v2,
        Image:
          ((imageOverride2 = this.imageOverride) === null || imageOverride2 === undefined
            ? undefined
            : imageOverride2.trim()) || docker6.image,
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: tty,
        WorkingDir: docker6.changeWorkdir ? workingDir : undefined,
        OpenStdin: true,
        StdinOnce: false,
        ExposedPorts: exposedPorts,
        Env: serializeEnvironment,
        Healthcheck: (0, docker4.getMcsManagerHealthcheck)(),
        User: user,
        Labels: {
          ...(Array.isArray(docker62.labels)
            ? docker62.labels.reduce((acc: Record<string, string>, cur: unknown) => {
                const [parts, ...items5] = String(cur).split("=");
                if (parts) {
                  acc[parts] = items5.join("=");
                }
                return acc;
              }, {})
            : {}),
          [docker3.FLYMANAGER_CONTAINER_LABEL]: value16.instanceUuid,
          [docker3.LEGACY_CONTAINER_LABEL]: value16.instanceUuid,
        },
        HostConfig: {
          BlkioDeviceReadBps: items3.length ? items3 : undefined,
          BlkioDeviceWriteBps: items4.length ? items4 : undefined,
          Memory: memory,
          MemorySwap: memorySwap,
          MemorySwappiness: memorySwappiness,
          AutoRemove: true,
          CpusetCpus: cpusetCpus,
          CpuPeriod: cpuPeriod,
          CpuQuota: cpuQuota,
          PortBindings: portBindings,
          NetworkMode: docker6.networkMode,
          Mounts: mounts,
          CapAdd: capAdd,
          CapDrop: capDrop,
          Devices: devices,
          Privileged: Boolean(docker62.privileged),
          DeviceRequests: deviceRequests,
        },
        ...(docker6.networkMode !== "host" &&
          docker6.networkMode !== "none" && {
            NetworkingConfig: {
              EndpointsConfig: {
                [docker6.networkMode || "bridge"]: {
                  Aliases: docker6.networkAliases,
                },
              },
            },
          }),
      });
      await this.container.start();
      this.container.wait(() => {
        callback4("container " + (this.container?.id || v2) + " exit cleanup failed", () => this.stop());
      });
    }
    override async onStop() {
      let container;
      let container2;
      try {
        await ((container = this.container) === null || container === undefined ? undefined : container.kill());
      } catch (err7) {
        /* best-effort: Docker 清理/关闭失败不阻断主流程 */
      }
      try {
        await ((container2 = this.container) === null || container2 === undefined ? undefined : container2.remove());
      } catch (err8) {
        /* best-effort: Docker 清理/关闭失败不阻断主流程 */
      }
    }
    getContainer() {
      if (!this.container) {
        throw new AppError("DOCKER_PROCESS_ADAPTERS_ERROR", "Function getContainer(): Failed, Container is Null!");
      }
      return this.container;
    }
    async attach(value34: InstanceDockerAttachTarget): Promise<void> {
      const oe = value34.config.terminalOption.pty ? "utf-8" : value34.config.oe;
      const container7 = this.container;
      if (!container7) {
        throw new AppError("DOCKER_PROCESS_ADAPTERS_ERROR", "Attach Failed, Container is Null!");
      }
      try {
        const result2 = await callback(container7);
        result2.on("data", (payload: Buffer) =>
          value34.print((0, decodeProcessOutput.decodeProcessOutput)(payload, oe))
        );
        result2.on("error", (payload2: Error) => {
          value34.print((0, decodeProcessOutput.decodeProcessOutput)(payload2, oe));
        });
      } catch (err9) {
        void this.error(err9);
        throw err9;
      }
    }
    override async onError(value37: unknown): Promise<void> {
      void value37;
    }
    override toObject() {}
  }
  __fly_exp_1 = SetupDockerContainer;
  class DockerProcessAdapter extends stream.EventEmitter {
    containerWrapper: { start(): Promise<unknown>; getContainer(): DockerContainerLike };
    detached: boolean;
    healthPollInFlight: boolean;
    container!: DockerContainerLike;
    stream?: (NodeJS.ReadWriteStream & { destroy?: () => void }) | undefined;
    pid?: string;
    healthPollTimer?: ReturnType<typeof setInterval> | undefined;
    dockerHealth?: unknown;

    constructor(containerWrapper: { start(): Promise<unknown>; getContainer(): DockerContainerLike }) {
      super();
      this.containerWrapper = containerWrapper;
      this.detached = false;
      this.healthPollInFlight = false;
    }
    async start(value38: { isTty: boolean; h: number; w: number }, container3?: DockerContainerLike): Promise<void> {
      const flag2 = !container3;
      try {
        if (container3) {
          this.container = container3;
        } else {
          await this.containerWrapper.start();
          this.container = this.containerWrapper.getContainer();
        }
        const { isTty: isTty, h: h, w: w } = value38;
        if (isTty) {
          this.container.resize({
            h: h,
            w: w,
          });
        }
        this.pid = this.container.id;
        this.stream = await callback(this.container);
        this.stream.on("data", (payload3: Buffer) => this.emit("data", payload3));
        this.stream.on("error", (payload4: Error) => {
          this.emit("data", (0, decodeProcessOutput.decodeProcessOutput)(payload4, "utf-8"));
        });
        this.startHealthMonitoring();
        this.wait();
      } catch (err10) {
        if (flag2) {
          await this.kill();
        } else {
          await this.detach("attach existing docker container failed");
        }
        throw err10;
      }
    }
    write(value40: string | Buffer) {
      if (this.stream && value40) {
        this.stream.write(value40);
      }
    }
    async kill(_value41?: unknown): Promise<boolean> {
      let container4;
      try {
        await ((container4 = this.container) === null || container4 === undefined ? undefined : container4.kill());
      } catch (err11) {
        const count6 = Number(rawStatusCode(err11));
        const value43 = String(errorMessage(err11) ?? "");
        if (count6 === 404 || (count6 === 409 && value43.includes("is not running"))) {
          return true;
        }
        throw err11;
      }
      return true;
    }
    async destroy() {
      let container5;
      if (!this.detached) {
        try {
          await ((container5 = this.container) === null || container5 === undefined ? undefined : container5.remove());
        } catch (err12) {
          /* best-effort: Docker 清理/关闭失败不阻断主流程 */
        }
      }
    }
    async detach(count5: string = "daemon shutdown"): Promise<void> {
      let stream2;
      let stream3;
      let destroy;
      this.detached = true;
      this.stopHealthMonitoring();
      try {
        if ((stream2 = this.stream) !== null && stream2 !== undefined) {
          stream2.removeAllListeners();
        }
        if (
          (destroy = (stream3 = this.stream) === null || stream3 === undefined ? undefined : stream3.destroy) !==
            null &&
          destroy !== undefined
        ) {
          destroy.call(stream3);
        }
      } catch (err13) {
        /* best-effort: Docker 清理/关闭失败不阻断主流程 */
      }
      this.stream = undefined;
      this.removeAllListeners("data");
      log.default.info(
        "[DockerProcessAdapter] Detached container " + (this.container?.id || this.pid || "-") + ": " + count5
      );
    }
    wait() {
      let container6;
      if ((container6 = this.container) !== null && container6 !== undefined) {
        container6.wait((flag3: Error | null, value47?: number | null) => {
          if (flag3) {
            callback3("container " + (this.container?.id || this.pid || "-") + " wait failed", flag3);
          }
          callback4("container " + (this.container?.id || this.pid || "-") + " exit handling failed", async () => {
            if (!this.detached) {
              this.stopHealthMonitoring();
              await this.destroy();
              this.emit("exit", value47);
            }
          });
        });
      }
    }
    startHealthMonitoring() {
      let healthPollTimer: ReturnType<typeof setInterval> | undefined;
      let unref: (() => void) | undefined;
      this.stopHealthMonitoring();
      this.healthPollTimer = setInterval(() => {
        void callback5(() => this.refreshHealth());
      }, 30000);
      if ((unref = (healthPollTimer = this.healthPollTimer).unref) !== null && unref !== undefined) {
        unref.call(healthPollTimer);
      }
      void callback5(() => this.refreshHealth());
    }
    stopHealthMonitoring() {
      if (this.healthPollTimer) {
        clearInterval(this.healthPollTimer);
      }
      this.healthPollTimer = undefined;
    }
    async refreshHealth() {
      if (!this.detached && !this.healthPollInFlight && this.container) {
        this.healthPollInFlight = true;
        try {
          const inspect = await this.container.inspect();
          this.dockerHealth = (0, docker5.readDockerHealthSnapshot)(inspect.State);
          this.emit("health", this.dockerHealth);
        } catch (err14) {
          this.emit("healthError", err14);
        } finally {
          this.healthPollInFlight = false;
        }
      }
    }
  }
  __fly_exp_0 = DockerProcessAdapter;
}
const __fly_api = {
  DockerProcessAdapter: __fly_exp_0,
  SetupDockerContainer: __fly_exp_1,
  PROXY_REQUIRED_STARTUP_ERROR: __fly_exp_2,
  StartupDockerProcessError: __fly_exp_3,
};
export default __fly_api;
