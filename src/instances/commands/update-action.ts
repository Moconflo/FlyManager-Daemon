import __fly_process_0 from "@flymanager/runtime-ports/process";
import __fly_ext_1 from "iconv-lite";
/**
 * 实例更新动作（本地/docker）（instances 模块）。
 */
import type { ChildProcess, SpawnOptions } from "node:child_process";

import type { InstanceUpdateTarget } from "@flymanager/contracts/instance-targets";
import type { ProcessPort } from "@flymanager/contracts/types";

interface IconvLike {
  decode(buffer: Buffer, encoding: string): string;
}

interface DockerContainerSetup {
  start(): Promise<unknown>;
  attach(instance: InstanceUpdateTarget): Promise<unknown>;
  wait(): Promise<unknown>;
  stop(): Promise<unknown>;
}

/** `spawn(..., { stdio: "pipe" })` 的子进程：stdout/stderr 一定存在（历史代码直接 .on）。 */
type ChildProcessWithPipes = ChildProcess & {
  stdout: NonNullable<ChildProcess["stdout"]>;
  stderr: NonNullable<ChildProcess["stderr"]>;
};

function hasPipes(child: ChildProcess): child is ChildProcessWithPipes {
  return child.stdout !== null && child.stderr !== null;
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_2 from "../lifecycle/start-error-process.js";
import __fly_dep_3 from "../../shared/command-string-to.js";
import __fly_dep_4 from "../../platform/i18next-translate.js";
import __fly_dep_5 from "../../shared/completed-task-retention.js";
import __fly_dep_6 from "../../platform/log4js-max-log.js";
import __fly_dep_7 from "../../containers/docker-process-adapters.js";
import __fly_dep_8 from "../lifecycle/instance-isolation.js";
import __fly_dep_9 from "../../shared/get-linux-system.js";
import __fly_dep_10 from "../../platform/summarize-for-log.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  const iconv = __fly_ext_1 as unknown as IconvLike;
  const utils = __fly_dep_2;
  const commandModule = __fly_dep_3;
  const i18n = __fly_dep_4;
  const taskModule = __fly_dep_5;
  const AsyncTask = taskModule.AsyncTask;
  const logModule = __fly_dep_6;
  const log = logModule;
  const instance = __fly_dep_7;
  const instance2 = __fly_dep_8;
  const utils3 = __fly_dep_9;
  const logSanitize = __fly_dep_10;

  class InstanceUpdateAction extends AsyncTask {
    instance: InstanceUpdateTarget;
    containerWrapper: DockerContainerSetup | undefined;
    pid: number | undefined;
    process: ChildProcessWithPipes | undefined;
    processPort: ProcessPort;

    constructor(value: InstanceUpdateTarget, processPort: ProcessPort = __fly_process_0) {
      super();
      this.instance = value;
      this.processPort = processPort;
    }

    override async onStart(): Promise<void> {
      if (this.instance.instanceUuid === "global0001") {
        throw new AppError("UPDATE_ACTION_ERROR", "Global instance update commands are disabled");
      }
      await instance2.assertInstanceStartIsolation(this.instance);
      const textParams = this.instance.parseTextParams(this.instance.config.updateCommand);
      this.announceUpdate(textParams);
      if (this.shouldRunDockerUpdate()) {
        await this.runDockerUpdate(textParams);
      } else {
        await this.runLocalUpdate(textParams);
      }
    }

    announceUpdate(count: unknown): void {
      const t = i18n.$t("TXT_CODE_general_update.readyUpdate", {
        instanceUuid: this.instance.instanceUuid,
      });
      const t2 = i18n.$t("TXT_CODE_general_update.update");
      log.default.info(t);
      log.default.info(i18n.$t("TXT_CODE_general_update.updateCmd", { instanceUuid: this.instance.instanceUuid }));
      log.default.info(logSanitize.summarizeCommandForLog(count));
      this.instance.print("\n");
      this.instance.println(t2, t);
      this.instance.println(t2, "" + count);
    }

    shouldRunDockerUpdate(): string | false | undefined {
      return this.instance.config.processType === "docker" && this.instance.config.docker?.image;
    }

    async runDockerUpdate(value: string): Promise<void> {
      const containerWrapper: DockerContainerSetup = new instance.SetupDockerContainer(
        this.instance,
        value,
        this.instance.config.docker?.updateCommandImage
      );
      this.containerWrapper = containerWrapper;
      await containerWrapper.start();
      await containerWrapper.attach(this.instance);
      await containerWrapper.wait();
      await this.stop();
    }

    async runLocalUpdate(value: string): Promise<void> {
      const argv = commandModule.commandStringToArray(value);
      if (argv.length === 0) {
        throw new AppError("UPDATE_ACTION_ERROR", i18n.$t("TXT_CODE_general_update.cmdFormatErr"));
      }
      const command = argv[0]!;
      const args = argv.slice(1);
      const runAsUserParams = await utils3.getRunAsUserParams(this.instance, this.processPort);
      const spawnOptions: SpawnOptions = {
        ...runAsUserParams,
        cwd: this.instance.absoluteCwdPath(),
        stdio: "pipe",
        windowsHide: true,
        env: this.instance.generateEnv(),
      };
      const child = this.processPort.spawn(command, args, spawnOptions);
      if (!child || !child.pid || !hasPipes(child)) {
        throw new AppError("UPDATE_ACTION_ERROR", i18n.$t("TXT_CODE_general_update.updateFailed"));
      }
      this.pid = child.pid;
      this.process = child;
      this.bindProcessOutput(child);
      this.bindProcessExit(child);
    }

    bindProcessOutput(child: ChildProcessWithPipes): void {
      child.stdout.on("data", (chunk: Buffer) => {
        this.instance.print(iconv.decode(chunk, this.instance.config.oe));
      });
      child.stderr.on("data", (chunk: Buffer) => {
        this.instance.print(iconv.decode(chunk, this.instance.config.oe));
      });
    }

    bindProcessExit(child: ChildProcessWithPipes): void {
      child.on("exit", (code) => {
        if (code === 0) {
          void this.stop();
        } else {
          void this.error(new Error(i18n.$t("TXT_CODE_general_update.updateErr")));
        }
      });
    }

    override async onStop(): Promise<void> {
      if (this.containerWrapper) {
        await this.containerWrapper.stop();
      }
      if (this.pid && this.process) {
        utils.killProcess(this.pid, this.process);
      }
    }

    override async onError(_value: unknown): Promise<void> {}

    override toObject(): never {
      throw new AppError("UPDATE_ACTION_ERROR", "Method not implemented.");
    }
  }

  __fly_exp_0 = InstanceUpdateAction;
}
const __fly_api = {
  InstanceUpdateAction: __fly_exp_0,
};
export default __fly_api;
