import __fly_process_0 from "@flymanager/runtime-ports/process";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_1 from "events";
import __fly_ext_2 from "../../platform/file-system.js";
import __fly_ext_3 from "os";
/**
 * 普通实例启动命令（instances 模块）。
 */
import type { ChildProcess } from "node:child_process";
import type { InstanceStartTarget } from "@flymanager/contracts/instance-targets";
import type { ClockPort, ProcessPort } from "@flymanager/contracts/types";
import type { FsExtraModule } from "../../module-shapes.js";
import type { SpawnOptions } from "node:child_process";

/** EventEmitter 的最小只读面（用于清理监听器）。 */
interface EmitterLike {
  eventNames(): Array<string | symbol>;
  removeAllListeners(name?: string | symbol): unknown;
}

import __fly_dep_0 from "../lifecycle/start-error-process.js";
import __fly_dep_1 from "../../platform/i18next-translate.js";
import __fly_dep_2 from "../../platform/log4js-max-log.js";
import __fly_dep_3 from "../../shared/command-string-to.js";
import __fly_dep_4 from "../lifecycle/startup-error-assert.js";
import __fly_dep_5 from "../../shared/get-linux-system.js";
import __fly_dep_6 from "../../platform/summarize-for-log.js";

/** `getRunAsUserParams` 的实际返回类型（见 shared/get-linux-system）。 */
type RunAsParams = Awaited<ReturnType<typeof __fly_dep_5.getRunAsUserParams>>;

let __fly_exp_0;
{
  const EventEmitter = __fly_ext_1;
  const fsExtra = __fly_ext_2 as unknown as FsExtraModule;
  const utils = __fly_dep_0;
  const os = __fly_ext_3;
  const i18n = __fly_dep_1;
  const log = __fly_dep_2;
  const commandModule = __fly_dep_3;
  const baseModule = __fly_dep_4;
  const Base = baseModule.default as new (clock?: ClockPort) => object;
  const utils2 = __fly_dep_5;
  const logSanitize = __fly_dep_6;

  class StartError extends Error {}

  class ProcessWrapper extends EventEmitter {
    process: ChildProcess | undefined;
    expectedUid: number | undefined;
    pid: number | undefined;

    processPort: ProcessPort;

    constructor(process: ChildProcess, expectedUid?: number, processPort: ProcessPort = __fly_process_0) {
      super();
      this.process = process;
      this.expectedUid = expectedUid;
      this.processPort = processPort;
      this.pid = process.pid;
      process.stdout?.on("data", (payload: Buffer) => this.emit("data", payload));
      process.stderr?.on("data", (payload: Buffer) => this.emit("data", payload));
      process.on("exit", (code: number) => this.emit("exit", code));
    }

    write(value: string | Uint8Array): boolean | undefined {
      return this.process?.stdin?.write(value);
    }

    kill(signal?: string): boolean | undefined {
      if (!this.pid || !this.process) {
        return undefined;
      }
      if (!this.reportedProcessBelongsToInstance()) {
        return false;
      }
      return utils.killProcess(this.pid, this.process, signal, this.processPort);
    }

    reportedProcessBelongsToInstance(): boolean {
      if (os.platform() !== "linux" || !Number.isInteger(this.expectedUid)) {
        return true;
      }
      try {
        const status = fsExtra.readFileSync("/proc/" + this.pid + "/status", "utf8");
        const match = String(status).match(/^Uid:\s+(\d+)/m);
        return Boolean(match && Number(match[1]) === this.expectedUid);
      } catch {
        return false;
      }
    }

    async destroy(): Promise<void> {
      this.clearEmitter(this);
      this.clearEmitter(this.process?.stdout);
      this.clearEmitter(this.process?.stderr);
      this.clearEmitter(this.process);
      this.process?.stdout?.destroy();
      this.process?.stderr?.destroy();
      if (this.process?.exitCode === null) {
        this.process.kill("SIGTERM");
        this.process.kill("SIGKILL");
      }
    }

    clearEmitter(emitter?: EmitterLike | null): void {
      if (emitter) {
        for (const name of emitter.eventNames()) {
          emitter.removeAllListeners(name);
        }
      }
    }
  }

  class StartCommand extends Base {
    processPort: ProcessPort;

    constructor(processPort: ProcessPort = __fly_process_0, clock: ClockPort = __fly_clock_0) {
      super(clock);
      this.processPort = processPort;
    }
    async createProcess(value: InstanceStartTarget, source = ""): Promise<void> {
      this.assertStartable(value);
      this.ensureWorkingDirectory(value);
      const argv = this.parseStartCommand(value);
      const runAs = await utils2.getRunAsUserParams(value, this.processPort);
      this.writeStartLog(value, source, argv, runAs);
      this.printRunAsHint(value, runAs);
      const child = this.spawnProcess(value, argv, runAs);
      if (!child || !child.pid) {
        const [command, ...rest] = argv;
        value.println(
          "ERROR",
          i18n.$t("TXT_CODE_general_start.pidErr", {
            startCommand: value.config.startCommand,
            commandExeFile: command,
            commandParameters: JSON.stringify(rest),
          })
        );
        throw new StartError(i18n.$t("TXT_CODE_general_start.startErr"));
      }
      const wrapper = new ProcessWrapper(child, runAs.uid, this.processPort);
      value.started(wrapper);
      log.default.info(
        i18n.$t("TXT_CODE_general_start.startSuccess", {
          instanceUuid: value.instanceUuid,
          pid: child.pid,
        })
      );
      value.println("INFO", i18n.$t("TXT_CODE_general_start.startOrdinaryTerminal"));
      value.println("INFO", i18n.$t("TXT_CODE_b50ffba8"));
    }

    assertStartable(value: InstanceStartTarget): void {
      if (
        (!value.config.startCommand && value.config.processType === "general") ||
        !value.hasCwdPath() ||
        !value.config.ie ||
        !value.config.oe
      ) {
        throw new StartError(i18n.$t("TXT_CODE_general_start.instanceConfigErr"));
      }
    }

    ensureWorkingDirectory(value: InstanceStartTarget): void {
      const cwd = value.absoluteCwdPath();
      if (!fsExtra.existsSync(cwd)) {
        fsExtra.mkdirpSync(cwd);
      }
    }

    parseStartCommand(value: InstanceStartTarget): string[] {
      const text = value.parseTextParams(value.config.startCommand);
      const argv = commandModule.commandStringToArray(text);
      if (argv.length === 0) {
        throw new StartError(i18n.$t("TXT_CODE_general_start.cmdEmpty"));
      }
      return argv;
    }

    writeStartLog(value: InstanceStartTarget, source: string, argv: string[], runAs: RunAsParams): void {
      log.default.info("----------------");
      log.default.info(i18n.$t("TXT_CODE_general_start.startInstance", { source }));
      log.default.info(i18n.$t("TXT_CODE_general_start.instanceUuid", { uuid: value.instanceUuid }));
      log.default.info(
        i18n.$t("TXT_CODE_general_start.startCmd", {
          cmdList: JSON.stringify(logSanitize.summarizeCommandForLog(argv)),
        })
      );
      log.default.info(i18n.$t("TXT_CODE_general_start.cwd", { cwd: value.absoluteCwdPath() }));
      log.default.info(i18n.$t("TXT_CODE_general_start.runAs", { user: runAs.runAsName }));
      log.default.info("----------------");
    }

    printRunAsHint(value: InstanceStartTarget, runAs: RunAsParams): void {
      if (runAs.isEnableRunAs) {
        value.println("INFO", i18n.$t("TXT_CODE_ba09da46", { name: runAs.runAsName }));
      }
    }

    spawnProcess(value: InstanceStartTarget, argv: string[], runAs: RunAsParams): ChildProcess {
      const [command, ...args] = argv;
      const spawnOptions: SpawnOptions = {
        ...runAs,
        cwd: value.absoluteCwdPath(),
        stdio: "pipe",
        windowsHide: true,
        env: value.generateEnv(),
        detached: false,
      };
      return this.processPort.spawn(command!, args, spawnOptions);
    }
  }

  __fly_exp_0 = StartCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
