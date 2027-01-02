import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "events";
/**
 * 异步任务与任务中心（shared 模块）。
 */
import type { EventEmitter as NodeEventEmitter } from "node:events";
import type { TaskId } from "@flymanager/contracts/brand-types";

const COMPLETED_TASK_RETENTION_MS = 900000;
const MAX_COMPLETED_TASKS = 100;
const MAX_RUNNING_TASKS = 32;

import __fly_dep_0 from "./app-error.js";
import __fly_dep_1 from "./task-id.js";
import __fly_dep_2 from "../platform/log4js-max-log.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  const AppError = __fly_dep_0.AppError;

  const eventsModule = __fly_ext_0 as unknown as { default?: typeof NodeEventEmitter } & typeof NodeEventEmitter;
  const EventEmitter = eventsModule.default || eventsModule;
  const logModule = __fly_dep_2;
  const taskIdModule = __fly_dep_1;
  const log = logModule;

  const isRunning = (task: AsyncTask): boolean => task.status() === AsyncTask.STATUS_RUNNING;

  __fly_exp_0 = COMPLETED_TASK_RETENTION_MS;
  __fly_exp_1 = MAX_COMPLETED_TASKS;
  __fly_exp_2 = MAX_RUNNING_TASKS;

  class AsyncTask extends EventEmitter {
    static STATUS_STOP = 0;
    static STATUS_RUNNING = 1;
    static STATUS_ERROR = -1;
    taskId: TaskId = taskIdModule.asTaskId("");
    type = "";
    errorInfo: unknown;
    _status = AsyncTask.STATUS_STOP;

    async start(): Promise<void> {
      this.setStatus(AsyncTask.STATUS_RUNNING);
      try {
        await this.onStart();
        this.emit("started");
      } catch (err) {
        await this.error(err);
        throw err;
      }
    }

    async exec(_value: unknown, _value2: unknown): Promise<void> {
      return this.start();
    }

    async stop(): Promise<void> {
      if (this.isStopped()) {
        return;
      }
      try {
        await this.onStop();
      } finally {
        if (!this.hasFailed()) {
          this.setStatus(AsyncTask.STATUS_STOP);
        }
        this.emit("stopped");
      }
    }

    async error(errorInfo: unknown): Promise<void> {
      this.setStatus(AsyncTask.STATUS_ERROR);
      this.errorInfo = errorInfo;
      log.default.error("AsyncTask - ID: " + this.taskId + " TYPE: " + this.type + " Error:", errorInfo);
      await this.onError(errorInfo);
      this.emit("error", errorInfo);
      await this.stop();
    }

    wait(): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        if (this.isStopped()) {
          resolve();
        } else if (this.hasFailed()) {
          reject(this.errorInfo);
        } else {
          this.once("stopped", resolve);
          this.once("error", reject);
        }
      });
    }

    status(): number {
      return this._status;
    }
    setStatus(status: number): void {
      this._status = status;
    }
    isStopped(): boolean {
      return this._status === AsyncTask.STATUS_STOP;
    }
    hasFailed(): boolean {
      return this._status === AsyncTask.STATUS_ERROR;
    }

    async onStart(): Promise<void> {}
    async onStop(): Promise<void> {}
    async onError(_errorInfo: unknown): Promise<void> {}
    toObject(): unknown {
      throw new AppError("COMPLETED_TASK_RETENTION_ERROR", "Method not implemented.");
    }
  }

  __fly_exp_3 = AsyncTask;

  class TaskCenter {
    static tasks: AsyncTask[] = [];
    static completedAt = new WeakMap<object, number>();

    static addTask(task: AsyncTask, now?: (() => number) | undefined): void {
      TaskCenter.pruneCompletedTasks();
      TaskCenter.assertCapacity();
      TaskCenter.tasks.push(task);
      TaskCenter.listenTaskEvents(task, now);
      task.start().catch(() => {});
    }
    static onTaskStopped(task: AsyncTask, now?: (() => number) | undefined): void {
      log.default.info("Async Task:", task.taskId, "Stopped.");
      TaskCenter.markCompleted(task, now);
    }
    static onTaskError(task: AsyncTask, now?: (() => number) | undefined): void {
      log.default.info("Async Task:", task.taskId, "Failed.");
      TaskCenter.markCompleted(task, now);
    }
    static getTask(taskId: string, type?: string): AsyncTask | undefined {
      TaskCenter.pruneCompletedTasks();
      return TaskCenter.tasks.find((item) => item.taskId === taskId && (type == null || item.type === type));
    }
    static getTasks(type?: string): AsyncTask[] {
      TaskCenter.pruneCompletedTasks();
      return TaskCenter.tasks.filter((item) => type == null || item.type === type);
    }
    static assertCapacity(): void {
      if (TaskCenter.tasks.reduce((total, task) => total + (isRunning(task) ? 1 : 0), 0) >= MAX_RUNNING_TASKS) {
        throw new AppError(
          "COMPLETED_TASK_RETENTION_ERROR",
          "Too many running async tasks (limit " + MAX_RUNNING_TASKS + ")"
        );
      }
    }
    static deleteAllStoppedTask(): void {
      for (let index = TaskCenter.tasks.length - 1; index >= 0; index -= 1) {
        if (!isRunning(TaskCenter.tasks[index]!)) {
          TaskCenter.tasks.splice(index, 1);
        }
      }
    }
    static pruneCompletedTasks(now: number = __fly_clock_0.now()): void {
      for (let index = TaskCenter.tasks.length - 1; index >= 0; index -= 1) {
        const task = TaskCenter.tasks[index]!;
        if (isRunning(task)) {
          continue;
        }
        const completedAt = TaskCenter.completedAt.get(task);
        if (completedAt != null && now - completedAt >= COMPLETED_TASK_RETENTION_MS) {
          TaskCenter.tasks.splice(index, 1);
        }
      }
      const completed = TaskCenter.tasks
        .filter((task) => !isRunning(task))
        .sort((a, b) => (TaskCenter.completedAt.get(a) ?? now) - (TaskCenter.completedAt.get(b) ?? now));
      for (const task of completed.slice(0, Math.max(0, completed.length - MAX_COMPLETED_TASKS))) {
        const index = TaskCenter.tasks.indexOf(task);
        if (index !== -1) {
          TaskCenter.tasks.splice(index, 1);
        }
      }
    }
    static markCompleted(task: AsyncTask, now?: (() => number) | undefined): void {
      if (!TaskCenter.completedAt.has(task)) {
        TaskCenter.completedAt.set(task, now?.() ?? __fly_clock_0.now());
      }
      TaskCenter.pruneCompletedTasks();
    }
    static listenTaskEvents(emitter: AsyncTask, now?: (() => number) | undefined): void {
      emitter.on("stopped", () => TaskCenter.onTaskStopped(emitter, now));
      emitter.on("error", () => TaskCenter.onTaskError(emitter, now));
    }
  }

  __fly_exp_4 = TaskCenter;
}
const __fly_api = {
  COMPLETED_TASK_RETENTION_MS: __fly_exp_0,
  MAX_COMPLETED_TASKS: __fly_exp_1,
  MAX_RUNNING_TASKS: __fly_exp_2,
  AsyncTask: __fly_exp_3,
  TaskCenter: __fly_exp_4,
};
export default __fly_api;
