import __fly_ext_0 from "node-schedule";
/**
 * 定时任务中心（注册/调度/动作序列）（scheduling 模块）。
 */
import type { InstanceBaseStatic, LoggerLike } from "@flymanager/contracts/types";
import type { InstanceScheduleTarget } from "@flymanager/contracts/instance-targets";

/** node-schedule 在本模块用到的面（只用到 scheduleJob）。 */
interface NodeScheduleModule {
  scheduleJob(rule: string, callback: () => void): { cancel(): void };
}

/** `files/manager/file-manager` 的默认导出中用到的静态成员。 */
interface FileManagerStaticLike {
  checkFileName(name: string): boolean;
}

const MAX_SCHEDULED_TASKS = 2048;
const MAX_SCHEDULE_INTERVAL_SECONDS = 31536000;
const MAX_SCHEDULE_DELAY_MS = 86400000;

const ScheduleActionTypeEnum = {
  Delay: "delay",
  Command: "command",
  Stop: "stop",
  Start: "start",
  Restart: "restart",
  Kill: "kill",
} as const;

const ScheduleTypeEnum = { Interval: 1, Cycle: 2, Specify: 3 } as const;

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/app-error.js";
import __fly_dep_2 from "../platform/subsystem-new.js";
import __fly_dep_3 from "../instances/lifecycle/instance-status.js";
import __fly_dep_4 from "../platform/i18next-translate.js";
import __fly_dep_5 from "../shared/sleep.js";
import __fly_dep_6 from "../platform/log4js-max-log.js";
import __fly_dep_7 from "../files/manager/file-manager.js";
import __fly_dep_9 from "../platform/summarize-for-log.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
{
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const asRecord = __fly_dep_0.asRecord;

  const appErrorModule = __fly_dep_1;
  const AppError = appErrorModule.AppError;
  const errorMessage = appErrorModule.errorMessage;
  const nodeSchedule = __fly_ext_0 as NodeScheduleModule;
  const storageModule = __fly_dep_2;
  const storage = storageModule;
  const statusModule = __fly_dep_3;
  const STATUS: InstanceBaseStatic = statusModule.default;
  const i18n = __fly_dep_4;
  const sleep = __fly_dep_5;
  const logModule = __fly_dep_6;
  const log: { default: LoggerLike } = logModule;
  const fileManagerModule = __fly_dep_7;
  const FileManager: FileManagerStaticLike = fileManagerModule.default;
  const logSanitize = __fly_dep_9;

  __fly_exp_0 = ScheduleActionTypeEnum;
  __fly_exp_1 = ScheduleTypeEnum;
  __fly_exp_2 = MAX_SCHEDULED_TASKS;
  __fly_exp_3 = MAX_SCHEDULE_INTERVAL_SECONDS;
  __fly_exp_4 = MAX_SCHEDULE_DELAY_MS;

  class ScheduleConfig {
    instanceUuid = "";
    name = "";
    count = 1;
    time = "";
    action: string | undefined = undefined;
    payload: string | undefined = undefined;
    actions: Array<{ type: string; payload: string }> = [];
    type = 1;
  }

  class IntervalJob {
    callback: () => void;
    time: number;
    job: ReturnType<typeof setInterval>;
    constructor(callback: () => void, time: number) {
      this.callback = callback;
      this.time = time;
      this.job = setInterval(callback, time * 1000);
    }
    cancel(): void {
      clearInterval(this.job);
    }
  }

  async function runScheduleActionSequence(
    actions: Array<{ type: string; payload: string }>,
    instance: InstanceScheduleTarget
  ): Promise<void> {
    for (const action of actions) {
      const runner = scheduleActionRunners[action.type];
      if (runner) await runner(instance, action.payload);
      else await sleep.sleep(100);
    }
  }

  const scheduleActionRunners: Record<string, (instance: InstanceScheduleTarget, payload: string) => Promise<void>> = {
    [ScheduleActionTypeEnum.Delay]: async (_instance: InstanceScheduleTarget, payload: string) => {
      const delay = Number(payload);
      if (!Number.isSafeInteger(delay) || delay < 0 || delay > MAX_SCHEDULE_DELAY_MS) {
        throw new AppError("SCHEDULE_INVALID_DELAY", "Invalid scheduled task delay");
      }
      await sleep.sleep(delay);
    },
    [ScheduleActionTypeEnum.Start]: async (instance: InstanceScheduleTarget) => {
      if (instance.status() === STATUS.STATUS_STOP) await instance.execPreset("start");
    },
    [ScheduleActionTypeEnum.Stop]: async (instance: InstanceScheduleTarget) => {
      if (instance.status() === STATUS.STATUS_RUNNING) await instance.execPreset("stop");
    },
    [ScheduleActionTypeEnum.Restart]: async (instance: InstanceScheduleTarget) => {
      const status = instance.status();
      if (status === STATUS.STATUS_RUNNING || status === STATUS.STATUS_STOP) await instance.execPreset("restart");
    },
    [ScheduleActionTypeEnum.Command]: async (instance: InstanceScheduleTarget, payload: string) => {
      if (instance.status() === STATUS.STATUS_RUNNING) await instance.execPreset("command", payload);
    },
    [ScheduleActionTypeEnum.Kill]: async (instance: InstanceScheduleTarget) => {
      await instance.execPreset("kill");
    },
  };
  __fly_exp_5 = scheduleActionRunners;

  __fly_exp_6 = runScheduleActionSequence;

  class ScheduledTaskEntry {
    config: ScheduleConfig;
    job: { cancel(): void };
    running = false;
    constructor(config: ScheduleConfig, job: { cancel(): void }) {
      this.config = config;
      this.job = job;
    }
  }

  function isScheduleType(value: number): value is (typeof ScheduleTypeEnum)[keyof typeof ScheduleTypeEnum] {
    return (
      value === ScheduleTypeEnum.Interval || value === ScheduleTypeEnum.Cycle || value === ScheduleTypeEnum.Specify
    );
  }

  class ScheduleManager {
    taskMap = new Map<string, ScheduledTaskEntry[]>();
    instanceTasks: InstanceTasksInstance;

    constructor(instanceTasks: InstanceTasksInstance) {
      this.instanceTasks = instanceTasks;
      storage.default.list("TaskConfig").forEach((key: string) => {
        const config = storage.default.load("TaskConfig", ScheduleConfig, key);
        if (!config) return;
        try {
          if (config.action && config.payload) {
            config.actions[config.actions.length] = { type: config.action, payload: config.payload };
            config.action = undefined;
            config.payload = undefined;
            storage.default.store("TaskConfig", key, config);
          }
          this.registerScheduleJob(config, false);
        } catch (err: unknown) {
          log.default.warn("Failed to restore scheduled task " + key + ": " + (errorMessage(err) || String(err)));
        }
      });
    }

    normalizeTask(input: unknown): ScheduleConfig {
      const value = asRecord(input);
      if (!input || typeof input !== "object") throw new AppError("SCHEDULE_INVALID_INPUT", "Invalid scheduled task");
      const instanceUuid = String(value.instanceUuid || "").trim();
      const name = String(value.name || "").trim();
      const time = String(value.time || "").trim();
      const count = String(value.count) === "" ? -1 : Number(value.count);
      if (!instanceUuid || instanceUuid.length > 128)
        throw new AppError("SCHEDULE_INVALID_INSTANCE_UUID", "Invalid scheduled task instance UUID");
      if (!name || !FileManager.checkFileName(name))
        throw new AppError("SCHEDULE_INVALID_NAME", i18n.$t("TXT_CODE_system_instance_control.illegalName"));
      if (!time || time.length > 256) throw new AppError("SCHEDULE_INVALID_TIME", "Invalid scheduled task time");
      const type = Number(value.type);
      if (!isScheduleType(type)) {
        throw new AppError("SCHEDULE_INVALID_TYPE", "Invalid scheduled task type");
      }
      if (!Number.isSafeInteger(count) || (count !== -1 && count < 1))
        throw new AppError("SCHEDULE_INVALID_COUNT", "Invalid scheduled task count");
      if (!Array.isArray(value.actions) || value.actions.length > 10)
        throw new AppError("SCHEDULE_INVALID_ACTIONS", i18n.$t("TXT_CODE_3e107108"));
      const actions = asUnknownArray(value.actions).map((action: unknown) => {
        const actionValue = asRecord(action);
        const actionType = String(actionValue?.type || "").trim();
        const payload = String(actionValue?.payload || "");
        if (!Object.prototype.hasOwnProperty.call(scheduleActionRunners, actionType)) {
          throw new AppError("SCHEDULE_INVALID_ACTION", "Invalid scheduled task action");
        }
        if (payload.length > 4096)
          throw new AppError("SCHEDULE_ACTION_TOO_LARGE", "Scheduled task action payload is too large");
        return { type: actionType, payload };
      });
      return Object.assign(new ScheduleConfig(), { instanceUuid, name, count, time, actions, type });
    }

    scheduledTaskCount(): number {
      let total = 0;
      for (const entries of this.taskMap.values()) total += entries.length;
      return total;
    }

    registerScheduleJob(input: unknown, persist: boolean = true): void {
      const task = this.normalizeTask(input);
      const instanceUuid = task.instanceUuid;
      const entries = this.taskMap.get(instanceUuid);
      if (entries && entries.length >= 8)
        throw new AppError("SCHEDULE_EXEC_LIMIT", i18n.$t("TXT_CODE_system_instance_control.execLimit"));
      if (this.scheduledTaskCount() >= MAX_SCHEDULED_TASKS)
        throw new AppError("SCHEDULE_LIMIT_EXCEEDED", "Node scheduled task limit exceeded");
      if (!this.checkTask(instanceUuid, task.name))
        throw new AppError("SCHEDULE_DUPLICATE", i18n.$t("TXT_CODE_system_instance_control.existRepeatTask"));
      if (persist) {
        log.default.info(
          i18n.$t("TXT_CODE_system_instance_control.crateTask", {
            name: task.name,
            task: JSON.stringify(logSanitize.summarizeScheduleTaskForLog(task)),
          })
        );
      }
      // eslint-disable-next-line prefer-const -- 先被 handler 闭包引用，随后才赋值
      let entry: ScheduledTaskEntry | undefined;
      const handler = (): void => {
        if (entry && !entry.running) void this.runScheduledTask(instanceUuid, entry);
      };
      let job: { cancel(): void } | undefined;
      if (task.type === ScheduleTypeEnum.Interval) {
        const seconds = Number(task.time);
        if (!Number.isSafeInteger(seconds) || seconds < 3 || seconds > MAX_SCHEDULE_INTERVAL_SECONDS) {
          throw new AppError("SCHEDULE_INVALID_INTERVAL", i18n.$t("TXT_CODE_ec96e2bf"));
        }
        job = new IntervalJob(handler, seconds);
      } else {
        const parts = task.time.split(/\s+/);
        if (parts.length === 6 && !/^(?:[0-5]?\d)$/.test(parts[0]!))
          throw new AppError("SCHEDULE_INVALID_TIME_FORMAT", i18n.$t("TXT_CODE_6b77cd52"));
        job = nodeSchedule.scheduleJob(task.time, handler);
        if (!job)
          throw new AppError(
            "SCHEDULE_CREATE_FAILED",
            i18n.$t("TXT_CODE_system_instance_control.crateTaskErr", { name: task.name, timeArray: parts })
          );
      }
      entry = new ScheduledTaskEntry(task, job);
      try {
        if (persist) storage.default.store("TaskConfig", instanceUuid + "_" + entry.config.name, entry.config);
        if (entries) entries.push(entry);
        else this.taskMap.set(instanceUuid, [entry]);
      } catch (err) {
        job.cancel();
        throw err;
      }
      if (persist) log.default.info(i18n.$t("TXT_CODE_system_instance_control.crateSuccess", { name: task.name }));
    }

    async runScheduledTask(instanceUuid: string, entry: ScheduledTaskEntry): Promise<void> {
      if (entry.running) return;
      entry.running = true;
      try {
        await this.action(entry.config);
        const entries = this.taskMap.get(instanceUuid);
        if (entries?.includes(entry) !== true || entry.config.count === -1) return;
        if (entry.config.count <= 1) {
          this.deleteTask(instanceUuid, entry.config.name);
          return;
        }
        this.updateTaskConfig(instanceUuid, entry.config.name, { ...entry.config, count: entry.config.count - 1 });
      } catch (err: unknown) {
        log.default.warn("Scheduled task " + entry.config.name + " failed: " + (errorMessage(err) || String(err)));
      } finally {
        entry.running = false;
      }
    }

    listScheduleJob(instanceUuid: string): ScheduleConfig[] {
      const entries = this.taskMap.get(String(instanceUuid)) || [];
      return entries.map((entry) => entry.config);
    }

    async action(config: ScheduleConfig): Promise<void> {
      const instance = this.instanceTasks.getInstance(config.instanceUuid);
      if (!instance?.config) return this.deleteScheduleTask(config.instanceUuid, config.name);
      await runScheduleActionSequence(config.actions, instance);
    }

    deleteInstanceAllTask(instanceUuid: string): void {
      this.listScheduleJob(instanceUuid).forEach((config: ScheduleConfig) =>
        this.deleteScheduleTask(instanceUuid, config.name)
      );
    }

    deleteScheduleTask(instanceUuid: string, name: string): void {
      this.deleteTask(String(instanceUuid), name);
    }

    deleteTask(instanceUuid: string, name: string): void {
      storage.default.delete("TaskConfig", instanceUuid + "_" + name);
      const entries = this.taskMap.get(instanceUuid);
      if (!entries) return;
      const remaining: ScheduledTaskEntry[] = [];
      for (const entry of entries) {
        if (entry?.config?.name === name) entry.job?.cancel();
        else remaining.push(entry);
      }
      if (remaining.length === 0) this.taskMap.delete(instanceUuid);
      else this.taskMap.set(instanceUuid, remaining);
    }

    checkTask(instanceUuid: string, name: string): boolean {
      let available = true;
      this.taskMap.get(instanceUuid)?.forEach((entry) => {
        if (entry.config.name === name) available = false;
      });
      return available;
    }

    updateTaskConfig(instanceUuid: string, name: string, config: ScheduleConfig): void {
      for (const entry of this.taskMap.get(instanceUuid) || []) {
        if (entry.config.name === name) {
          storage.default.store("TaskConfig", instanceUuid + "_" + name, config);
          entry.config = config;
          break;
        }
      }
    }
  }

  __fly_exp_7 = ScheduleManager;
  __fly_exp_8 = (instanceTasks: InstanceTasksInstance): ScheduleManager => new ScheduleManager(instanceTasks);
}
const __fly_api = {
  ScheduleActionTypeEnum: __fly_exp_0,
  ScheduleTypeEnum: __fly_exp_1,
  MAX_SCHEDULED_TASKS: __fly_exp_2,
  MAX_SCHEDULE_INTERVAL_SECONDS: __fly_exp_3,
  MAX_SCHEDULE_DELAY_MS: __fly_exp_4,
  SCHEDULE_ACTION_RUNNERS: __fly_exp_5,
  runScheduleActionSequence: __fly_exp_6,
  ScheduleManager: __fly_exp_7,
  createScheduleManager: __fly_exp_8,
};
export default __fly_api;
