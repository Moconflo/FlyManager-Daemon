import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "os";
/**
 * 实例默认配置（instances 模块）。
 */

import type {
  ClockPort,
  DockerOptions,
  EventTaskConfig,
  ExtraServiceConfig,
  PingConfig,
  ProxyConfig,
  TerminalOption,
  InstanceProcessType,
} from "@flymanager/contracts/types";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const os = __fly_ext_0;

  const TYPE_UNIVERSAL = "universal";
  const TYPE_MINECRAFT_JAVA = "minecraft/java";
  const TYPE_MINECRAFT_BEDROCK = "minecraft/bedrock";
  __fly_exp_0 = TYPE_UNIVERSAL;
  __fly_exp_1 = TYPE_MINECRAFT_JAVA;
  __fly_exp_2 = TYPE_MINECRAFT_BEDROCK;

  __fly_exp_3 = class InstanceConfig {
    [key: string]: unknown;
    constructor(clock: ClockPort = __fly_clock_0) {
      this.createDatetime = clock.now();
      this.lastDatetime = clock.now();
    }
    nickname = "Undefined";
    startCommand = "";
    stopCommand = "^C";
    cwd = ".";
    ie = "utf-8";
    oe = "utf-8";
    createDatetime = 0;
    lastDatetime = 0;
    type: string = TYPE_UNIVERSAL;
    tag: string[] = [];
    endTime = 0;
    assignmentLimit = 1;
    fileCode = "utf-8";
    processType: InstanceProcessType = "general";
    updateCommand = "";
    runAs = "";
    crlf = os.platform() === "win32" ? 2 : 1;
    category = 0;
    basePort = 0;
    enableRcon = false;
    rconPassword = "";
    rconPort = 0;
    rconIp = "";
    actionCommandList: Record<string, unknown>[] = [];
    terminalOption: TerminalOption = { haveColor: false, pty: true, ptyWindowCol: 164, ptyWindowRow: 40 };
    eventTask: EventTaskConfig = {
      autoStart: false,
      autoRestart: false,
      autoRestartMaxTimes: -1,
      ignore: false,
      restartProtection: {
        enabled: true,
        restartHistory: [],
        protectionTriggered: false,
        triggeredAt: undefined,
        totalRestarts: 0,
      },
    };
    docker: DockerOptions = {
      updateCommandImage: "",
      containerName: "",
      image: "",
      ports: [],
      extraVolumes: [],
      memory: 0,
      memorySwap: undefined,
      memorySwappiness: undefined,
      networkMode: "bridge",
      networkAliases: [],
      cpusetCpus: "",
      cpuUsage: 0,
      maxSpace: 0,
      io: 0,
      network: 0,
      workingDir: "/workspace/",
      env: [],
      changeWorkdir: true,
      labels: [],
      capAdd: [],
      capDrop: [],
      devices: [],
      privileged: false,
      uploadSpeedLimit: 0,
      downloadSpeedLimit: 0,
      gpuEnabled: false,
      gpuCount: -1,
      gpuDeviceIds: [],
      gpuDriver: "nvidia",
      deviceReadBps: [],
      deviceWriteBps: [],
    };
    pingConfig: PingConfig = { ip: "", port: 25565, type: 1 };
    extraServiceConfig: ExtraServiceConfig = { openFrpTunnelId: "", openFrpToken: "" };
    proxy: ProxyConfig = {
      policy: "inherit",
      customProxy: { server: "", protocol: undefined, username: "", password: "" },
      noProxy: "",
    };
    isSuspended = false;
    suspendedAt = 0;
    suspendedBy = "";
    suspendReason = "";
    commercePaymentHold = false;
    polarisReviewHold = false;
    commercePaymentHoldReason = "";
    commercePaymentHoldAt = 0;
    renameUsed = false;
    _packageDNA: Record<string, unknown> = {};
  };
}
const __fly_api = {
  TYPE_UNIVERSAL: __fly_exp_0,
  TYPE_MINECRAFT_JAVA: __fly_exp_1,
  TYPE_MINECRAFT_BEDROCK: __fly_exp_2,
  default: __fly_exp_3,
};
export default __fly_api;
