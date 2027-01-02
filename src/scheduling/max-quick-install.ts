import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "../platform/file-system.js";
import __fly_ext_1 from "i18next";
import __fly_ext_2 from "path";
import __fly_ext_3 from "stream";
/**
 * 快速安装任务（下载/解压/应用配置/更新）（scheduling 模块）。
 */
import type { Readable, Writable } from "node:stream";
import type { InstanceBaseStatic, InstanceConfig, LoggerLike, RandomPort } from "@flymanager/contracts/types";
import type { InstanceQuickInstallTarget } from "@flymanager/contracts/instance-targets";
import type { FsExtraModule, I18nextModule } from "../module-shapes.js";

import type * as NodeStreamType from "node:stream";

/** 面板下发的快速安装参数。 */
type QuickInstallBuildParams = Record<string, unknown>;

/** 下载进度计量器（files/download/download-progress-meter）。 */
interface DownloadProgressSnapshot {
  speed: number;
  percentage: number;
}

interface DownloadProgressMeterLike {
  snapshot: DownloadProgressSnapshot;
  setTotalBytes(total: unknown): void;
  addChunk(size: number): void;
  shouldReport(): boolean;
  finish(): void;
}

/** 实例更新任务（instances/commands/update-action）。 */
interface InstanceUpdateTaskLike {
  start(): Promise<unknown>;
  wait(): Promise<unknown>;
  stop(): Promise<unknown>;
}

/** 文件管理器在快速安装中用到的最小面。 */
interface QuickInstallFileManager {
  toAbsolutePath(target: string): string;
  createWriteStream(target: string): Promise<Writable>;
  unzip(archive: string, target: string, code: string): Promise<unknown>;
  readFile(target: string): Promise<string>;
}

/** 公网下载流响应（files/download/dns-max-public.openPublicDownloadStream）。 */
interface QuickInstallDownloadResponse {
  headers: Record<string, unknown>;
  data: Readable;
}

/** `instances/lifecycle/instance-module` 默认导出（实例配置类）的构造器面。 */
interface InstanceConfigCtor {
  new (): InstanceConfig;
}

const MAX_QUICK_INSTALL_DOWNLOAD_BYTES = 4294967296;
const QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS = 30000;

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/app-error.js";
import __fly_dep_2 from "../instances/lifecycle/instance-status.js";
import __fly_dep_3 from "../instances/lifecycle/instance-module.js";
import __fly_dep_4 from "../platform/i18next-translate.js";
import __fly_dep_5 from "../files/manager/windows-get-manager.js";
import __fly_dep_6 from "../platform/summarize-for-log.js";
import __fly_dep_7 from "../security/control-target-fields.js";
import __fly_dep_8 from "../instances/commands/update-action.js";
import __fly_dep_9 from "../platform/log4js-max-log.js";
import __fly_dep_11 from "../files/download/dns-max-public.js";
import __fly_dep_12 from "../shared/completed-task-retention.js";
import __fly_dep_13 from "../files/download/download-progress-meter.js";
import __fly_dep_14 from "../instances/commands/install-command.js";
import __fly_dep_15 from "../shared/task-id.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const parseJsonRecord = __fly_dep_0.parseJsonRecord;
  const asRecord = __fly_dep_0.asRecord;

  const errorMessageModule = __fly_dep_1;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const i18next = __fly_ext_1 as unknown as I18nextModule;
  const path = __fly_ext_2;
  const stream = __fly_ext_3 as unknown as typeof NodeStreamType;
  const statusModule = __fly_dep_2;
  const STATUS: InstanceBaseStatic = statusModule.default;
  const dockerModule = __fly_dep_3;
  const DockerConfig: InstanceConfigCtor = dockerModule.default;
  const i18n = __fly_dep_4;
  const file = __fly_dep_5;
  const logSanitize = __fly_dep_6;
  const docker2 = __fly_dep_7;
  const instance2 = __fly_dep_8;
  const logModule = __fly_dep_9;
  const log: { default: LoggerLike } = logModule;
  const file2 = __fly_dep_11;
  const utils = __fly_dep_12;
  const progressModule = __fly_dep_13;
  const { DownloadProgressMeter, resolveDownloadArtifactName } = progressModule;

  __fly_exp_0 = MAX_QUICK_INSTALL_DOWNLOAD_BYTES;
  __fly_exp_1 = QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS;

  class QuickInstallTask extends utils.AsyncTask {
    static TYPE = "QuickInstallTask";
    instanceName: string;
    targetLink: string | undefined;
    buildParams: QuickInstallBuildParams;
    allowedSensitiveFields: string[];
    instance: InstanceQuickInstallTarget;
    random: RandomPort;
    isInitInstance: boolean;
    TMP_ZIP_NAME = "mcsm_install_package.zip";
    ZIP_CONFIG_JSON = "mcsystem-config.json";
    filePath = "";
    extName = "";
    progressMeter: DownloadProgressMeterLike;
    downloadProgress: DownloadProgressSnapshot;
    downloadCompleted = false;
    writeStream: Writable | undefined;
    downloadStream: Writable | undefined;
    abortController: AbortController | undefined;
    updateTask: InstanceUpdateTaskLike | undefined;
    instanceTasks: InstanceTasksInstance | undefined;

    constructor(
      instanceName: string,
      targetLink: string | undefined,
      buildParams: unknown,
      instanceRef?: InstanceQuickInstallTarget,
      allowedSensitiveFields: string[] = [],
      instanceTasks?: InstanceTasksInstance,
      random: RandomPort = __fly_random_0
    ) {
      super();
      this.instanceName = instanceName;
      this.targetLink = targetLink;
      this.buildParams = asRecord(buildParams);
      this.allowedSensitiveFields = allowedSensitiveFields;
      this.instanceTasks = instanceTasks;
      this.random = random;
      this.progressMeter = new DownloadProgressMeter();
      this.downloadProgress = this.progressMeter.snapshot;
      this.isInitInstance = !instanceRef;
      this.instance = instanceRef ?? this.createInstance(instanceName);
      this.taskId = __fly_dep_15.asTaskId(
        QuickInstallTask.TYPE + "-" + this.instance.instanceUuid + "-" + this.random.uuid()
      );
      this.type = QuickInstallTask.TYPE;
      this.extName = path.extname(this.targetLink ?? "") || ".zip";
    }

    createInstance(nickname: string): InstanceQuickInstallTarget {
      const instance = new DockerConfig();
      Object.assign(instance, { nickname, stopCommand: "^c", cwd: "" });
      if (!this.instanceTasks)
        throw new AppError(
          "SERVICE_NOT_CONFIGURED",
          "[scheduling/max-quick-install] instanceTasks is required to create an instance"
        );
      return this.instanceTasks.createInstance(instance);
    }

    async download(fileManager: QuickInstallFileManager): Promise<void> {
      this.abortController = new AbortController();
      if (!this.targetLink) throw new AppError("MAX_QUICK_INSTALL_ERROR", "No targetLink!");
      const name = resolveDownloadArtifactName(this.targetLink, this.extName, this.TMP_ZIP_NAME);
      this.filePath = fileManager.toAbsolutePath(name);
      this.downloadCompleted = false;
      this.writeStream = await fileManager.createWriteStream(name);
      try {
        const response = await this.openDownloadResponse();
        this.progressMeter.setTotalBytes(response.headers["content-length"]);
        response.data.on("data", (chunk: Buffer) => {
          this.progressMeter.addChunk(chunk.length);
          if (this.progressMeter.shouldReport()) this.reportDownloadProgress();
        });
        await new Promise<void>((resolve, reject) => {
          this.downloadStream = stream.pipeline(response.data, this.writeStream!, (err: unknown) =>
            err ? reject(err) : resolve()
          );
        });
        this.downloadCompleted = true;
      } catch (err) {
        this.writeStream?.destroy();
        if (await fsExtra.pathExists(this.filePath)) await fsExtra.remove(this.filePath);
        throw err;
      }
      this.progressMeter.finish();
      this.instance.println(
        "INFO",
        'Download "' + logSanitize.summarizeExternalUrlForLog(this.targetLink) + '" success!!!'
      );
    }

    reportDownloadProgress(): void {
      const speed = (this.downloadProgress.speed / 1024 / 1024).toFixed(2);
      this.instance.println(
        "INFO",
        i18next.t("TXT_CODE_b135e9bd") + " " + this.downloadProgress.percentage + "% " + speed + " MB/s"
      );
    }

    async openDownloadResponse(): Promise<QuickInstallDownloadResponse> {
      if (!this.targetLink || !this.abortController)
        throw new AppError("MAX_QUICK_INSTALL_ERROR", "QuickInstallTask download is not initialized");
      const httpClient = this.instanceTasks?.httpClient ?? this.instance.httpClient;
      if (!httpClient) throw new AppError("MAX_QUICK_INSTALL_ERROR", "HTTP client is unavailable");
      return file2.openPublicDownloadStream(
        this.targetLink,
        {
          maxBytes: MAX_QUICK_INSTALL_DOWNLOAD_BYTES,
          timeoutMs: QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS,
          signal: this.abortController.signal,
        },
        httpClient
      );
    }

    override async onStart(): Promise<void> {
      this.instance.print("\n");
      if (!this.acceptsRequestedProcessType()) {
        this.instance.println("ERROR", i18n.$t("TXT_CODE_f8145844"));
        await this.stop();
        return;
      }
      this.instance.println("INFO", i18n.$t("TXT_CODE_e166bc2f"));
      const manager = await file.getWritableFileManagerForInstance(
        this.instance,
        this.instanceTasks?.globalConfiguration
      );
      try {
        this.instance.status(STATUS.STATUS_BUSY);
        this.claimNewInstanceTask();
        await this.prepareIncomingFiles(manager);
        const config = await this.loadInstallConfig(manager);
        this.applyInstallConfig(config);
        await this.runUpdateCommand();
        await this.stop();
      } catch (err) {
        await this.error(err instanceof Error ? err : new Error(String(err)));
      } finally {
        await this.releaseWorkspace(manager);
      }
    }

    acceptsRequestedProcessType(): boolean {
      return this.instance.config.processType !== "docker" || this.buildParams?.processType === "docker";
    }

    claimNewInstanceTask(): void {
      if (this.isInitInstance) {
        if (this.instance.asynchronousTask) throw new AppError("MAX_QUICK_INSTALL_ERROR", i18n.$t("TXT_CODE_5b0e93b5"));
        this.instance.asynchronousTask = this;
      }
    }

    async prepareIncomingFiles(manager: QuickInstallFileManager): Promise<void> {
      if (this.targetLink) {
        await this.download(manager);
        this.instance.println("INFO", i18n.$t("TXT_CODE_e4a926bf"));
        if (this.extName === ".zip" && !(await manager.unzip(this.TMP_ZIP_NAME, ".", "UTF-8"))) {
          throw new AppError("MAX_QUICK_INSTALL_ERROR", i18n.$t("TXT_CODE_quick_install.unzipError"));
        }
      }
    }

    async loadInstallConfig(manager: QuickInstallFileManager): Promise<Record<string, unknown>> {
      this.instance.println("INFO", i18n.$t("TXT_CODE_9df98e2"));
      const absolutePath = manager.toAbsolutePath(this.ZIP_CONFIG_JSON);
      const useBuildParams = Boolean(this.buildParams?.startCommand) || !(await fsExtra.pathExists(absolutePath));
      const config = useBuildParams
        ? (this.buildParams ?? {})
        : parseJsonRecord(await manager.readFile(this.ZIP_CONFIG_JSON));
      return docker2.filterSensitiveConfig(config, useBuildParams ? this.allowedSensitiveFields : undefined);
    }

    applyInstallConfig(config: Record<string, unknown>): void {
      log.default.info(i18next.t("TXT_CODE_e5ba712d"), {
        nickname: this.instance.config.nickname,
        instanceUuid: this.instance.instanceUuid,
        sourceUrl: logSanitize.summarizeExternalUrlForLog(this.targetLink),
      });
      log.default.info(i18next.t("TXT_CODE_ac225d07"), logSanitize.summarizeInstanceConfigForLog(config));
      this.instance.resetConfigWithoutDocker();
      this.instance.parameters(config, true);
      this.instance.println("INFO", i18n.$t("TXT_CODE_4eccdde8"));
    }

    async runUpdateCommand(): Promise<void> {
      if (!this.instance.config.updateCommand) {
        this.instance.println("INFO", i18n.$t("TXT_CODE_1562f6cf"));
        return;
      }
      try {
        this.instance.println("INFO", i18n.$t("TXT_CODE_e577c77c"));
        const updateTask = new instance2.InstanceUpdateAction(this.instance);
        this.updateTask = updateTask;
        await updateTask.start();
        await updateTask.wait();
        this.instance.println("INFO", i18n.$t("TXT_CODE_9b4985d3"));
        this.instance.println("INFO", i18n.$t("TXT_CODE_1562f6cf"));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.instance.println(
          "ERROR",
          "\n========================================\n" +
            i18n.$t("TXT_CODE_47d56d0d") +
            "\n" +
            message +
            "\n========================================\n"
        );
      }
    }

    async releaseWorkspace(manager: QuickInstallFileManager): Promise<void> {
      this.instance.status(STATUS.STATUS_STOP);
      if (this.isInitInstance && this.instance.asynchronousTask === this) {
        this.instance.asynchronousTask = undefined;
      }
      const absolutePath = manager.toAbsolutePath(this.TMP_ZIP_NAME);
      if (await fsExtra.pathExists(absolutePath)) await fsExtra.remove(absolutePath);
      if (!this.downloadCompleted && this.filePath && (await fsExtra.pathExists(this.filePath))) {
        await fsExtra.remove(this.filePath);
      }
    }

    override async onStop(): Promise<void> {
      const actions = [
        {
          label: "destroy download stream",
          run: async (): Promise<void> => {
            this.abortController?.abort();
            this.writeStream?.destroy();
            this.downloadStream?.destroy();
            this.writeStream = undefined;
            this.downloadStream = undefined;
            this.abortController = undefined;
          },
        },
        {
          label: "updateTask stop",
          run: async (): Promise<void> => {
            await this.updateTask?.stop();
            this.updateTask = undefined;
          },
        },
      ];
      for (const action of actions) {
        try {
          await action.run();
        } catch (err) {
          this.reportCleanupFailure(action.label, err);
        }
      }
      this.instance.print("\n");
    }

    reportCleanupFailure(label: string, err: unknown): void {
      const message =
        "QuickInstallTask -> onStop(): " + label + " error: " + (err instanceof Error ? err.message : String(err));
      this.instance.println("ERROR", message);
      log.default.error(message, err);
    }

    override toObject(): unknown {
      return JSON.parse(
        JSON.stringify({
          taskId: this.taskId,
          status: this.status(),
          instanceUuid: this.instance.instanceUuid,
          instanceStatus: this.instance.status(),
          instanceConfig: this.instance.config,
          downloadProgress: this.downloadProgress,
        })
      );
    }

    override async onError(err: unknown): Promise<void> {
      this.instance.println("ERROR", errorMessage(err) ?? String(err));
    }
  }

  __fly_exp_2 = QuickInstallTask;
  __fly_exp_3 = function createQuickInstallTask(
    targetLink: string,
    instanceName: string,
    buildParams: QuickInstallBuildParams,
    allowedSensitiveFields: string[] = [],
    instanceTasks: InstanceTasksInstance
  ): QuickInstallTask {
    if (!instanceName) throw new AppError("MAX_QUICK_INSTALL_ERROR", "Instance name is empty!");
    utils.TaskCenter.assertCapacity();
    const task = new QuickInstallTask(
      instanceName,
      targetLink,
      buildParams,
      undefined,
      allowedSensitiveFields,
      instanceTasks
    );
    utils.TaskCenter.addTask(task, () => task.instance.clock?.now() ?? __fly_clock_0.now());
    return task;
  };

  // 把 QuickInstallTask 工厂注册给 install-command，避免 install-command 反向依赖本模块（消除循环）。
  __fly_dep_14.setQuickInstallTaskCtor(QuickInstallTask);
}
const __fly_api = {
  MAX_QUICK_INSTALL_DOWNLOAD_BYTES: __fly_exp_0,
  QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS: __fly_exp_1,
  QuickInstallTask: __fly_exp_2,
  createQuickInstallTask: __fly_exp_3,
};
export default __fly_api;
