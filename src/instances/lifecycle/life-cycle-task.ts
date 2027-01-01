/**
 * 生命周期任务管理器（instances 模块）。
 */

export interface LifeCycleTask {
  status: number;
  start(self: unknown): void;
  stop(self: unknown): void;
}

export interface LifeCycleTaskManagerLike {
  registerLifeCycleTask(task: LifeCycleTask): void;
  execLifeCycleTask(mode: number): void;
  clearLifeCycleTask(): void;
}

class LifeCycleTaskManager {
  private readonly self: unknown;
  private readonly lifeCycleTask: LifeCycleTask[] = [];

  constructor(self: unknown) {
    this.self = self;
  }

  registerLifeCycleTask(task: LifeCycleTask): void {
    this.lifeCycleTask.push(task);
  }

  execLifeCycleTask(mode: number): void {
    const starting = mode === 1;
    for (const task of this.lifeCycleTask) {
      this.runTask(task, starting);
    }
  }

  clearLifeCycleTask(): void {
    this.execLifeCycleTask(0);
    this.lifeCycleTask.splice(0, this.lifeCycleTask.length);
  }

  private runTask(task: LifeCycleTask, starting: boolean): void {
    if (starting) {
      if (task.status === 0) {
        task.start(this.self);
      }
      task.status = 1;
      return;
    }
    if (task.status === 1) {
      task.stop(this.self);
    }
    task.status = 0;
  }
}

let __fly_exp_0: new (self: unknown) => LifeCycleTaskManagerLike;
{
  __fly_exp_0 = LifeCycleTaskManager;
}
const __fly_api = {
  LifeCycleTaskManager: __fly_exp_0,
};
export default __fly_api;
