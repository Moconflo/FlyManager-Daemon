/**
 * 补充单元测试：覆盖纯逻辑/定时器类的分支，稳定覆盖率门禁（不依赖真实进程/网络）。
 *
 * 覆盖模块：
 * - shared/completed-task-retention：AsyncTask 生命周期（start/stop/error/wait）与 TaskCenter 容量/清理
 * - instances/lifecycle/instance-module-alt：实例到期检查定时器（到期 kill、失败重试、代际守卫）
 * - instances/lifecycle/get-player-refresh：玩家列表刷新定时器（成功/失败/防重入/停止）
 * - instances/pty/tty-resize-container：容器 TTY resize 的早退分支
 * - server/files-api/is-upload-request：上传请求识别、鉴权失败与限速中间件
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";
import { Readable } from "node:stream";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

const req = runtime.createIsolatedTestLoader();

function api<T>(spec: string): T {
  return req(spec) as T;
}

interface AsyncTaskLike {
  taskId: string;
  type: string;
  errorInfo: unknown;
  start(): Promise<void>;
  exec(a: unknown, b: unknown): Promise<void>;
  stop(): Promise<void>;
  error(value: unknown): Promise<void>;
  wait(): Promise<void>;
  status(): number;
  setStatus(value: number): void;
  isStopped(): boolean;
  hasFailed(): boolean;
  onStart(): Promise<void>;
  onStop(): Promise<void>;
  onError(value: unknown): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

interface AsyncTaskCtor {
  new (): AsyncTaskLike;
  STATUS_STOP: number;
  STATUS_RUNNING: number;
  STATUS_ERROR: number;
}

interface TaskCenterLike {
  tasks: AsyncTaskLike[];
  addTask(task: AsyncTaskLike): void;
  getTask(taskId: string, type?: string): AsyncTaskLike | undefined;
  getTasks(type?: string): AsyncTaskLike[];
  assertCapacity(): void;
  deleteAllStoppedTask(): void;
  pruneCompletedTasks(now?: number): void;
  markCompleted(task: AsyncTaskLike): void;
  onTaskStopped(task: AsyncTaskLike): void;
  onTaskError(task: AsyncTaskLike): void;
}

interface ExpirationValue {
  config: { endTime?: number; processType?: string };
  println(level: string, message: string): void;
  execPreset(action: string): Promise<unknown>;
}

interface ExpirationTimerLike {
  name: string;
  active: boolean;
  task: unknown;
  fallbackTask: unknown;
  generation: number;
  expiringGeneration: number | null;
  completedGeneration: number | null;
  start(value: ExpirationValue): Promise<void>;
  stop(value: ExpirationValue): Promise<void>;
  clearTimers(): void;
  scheduleNextCheck(value: ExpirationValue, delay?: number, generation?: number): void;
  checkExpiration(value: ExpirationValue, expiringGeneration: number): Promise<void>;
}

interface PlayerRefreshValue {
  execPreset(action: string): Promise<unknown>;
}

interface PlayerRefreshTaskLike {
  name: string;
  task: unknown;
  refreshing: boolean;
  generation: number;
  start(value: PlayerRefreshValue): Promise<void>;
  stop(value: { resetPingInfo(): void }): Promise<void>;
}

interface UploadContextLike {
  url: string;
  origin: string;
  request?: { headers?: Record<string, string | string[] | undefined> };
  req: Readable;
}

describe("AsyncTask / TaskCenter 分支", () => {
  const mod = api<{ AsyncTask: AsyncTaskCtor; TaskCenter: TaskCenterLike }>("shared/completed-task-retention");

  beforeEach(() => {
    mod.TaskCenter.tasks = [];
  });

  it("start 成功 → exec 复用 start → stop 幂等", async () => {
    const task = new mod.AsyncTask();
    task.taskId = "ok-1";
    task.type = "unit";
    await task.start();
    expect(task.hasFailed()).toBe(false);
    expect(task.status()).toBe(mod.AsyncTask.STATUS_RUNNING);
    await task.exec(undefined, undefined);
    await task.stop();
    expect(task.isStopped()).toBe(true);
    await task.stop();
    expect(task.status()).toBe(mod.AsyncTask.STATUS_STOP);
  });

  it("start 抛错 → error/wait 拒绝", async () => {
    const task = new mod.AsyncTask();
    task.taskId = "err-1";
    task.onStart = async () => {
      throw new Error("boom");
    };
    await expect(task.start()).rejects.toThrow("boom");
    expect(task.hasFailed()).toBe(true);
    expect(task.isStopped()).toBe(false);
    expect(task.errorInfo).toBeInstanceOf(Error);
    await expect(task.wait()).rejects.toThrow("boom");
  });

  it("error 直接调用：状态置 ERROR 并广播", async () => {
    const task = new mod.AsyncTask();
    task.taskId = "err-2";
    task.onStop = async () => {
      await Promise.resolve();
    };
    const errors: unknown[] = [];
    task.on("error", (value) => errors.push(value));
    await task.error("bad");
    expect(task.errorInfo).toBe("bad");
    expect(task.hasFailed()).toBe(true);
    expect(task.isStopped()).toBe(false);
    expect(errors).toEqual(["bad"]);
  });

  it("wait：运行中 pending，error 后拒绝", async () => {
    const task = new mod.AsyncTask();
    task.taskId = "err-3";
    task.setStatus(mod.AsyncTask.STATUS_RUNNING);
    const pending = task.wait();
    let rejected = false;
    pending.catch(() => {
      rejected = true;
    });
    await task.error("failed");
    await Promise.resolve();
    expect(rejected).toBe(true);
  });

  it("TaskCenter：add/get/delete/prune/容量", async () => {
    const center = mod.TaskCenter;
    const task = new mod.AsyncTask();
    task.taskId = "center-1";
    task.type = "unit";
    task.onStart = () => new Promise<void>(() => {});
    center.addTask(task);
    expect(center.getTask("center-1")?.taskId).toBe("center-1");
    expect(center.getTask("center-1", "other")).toBeUndefined();
    expect(center.getTasks("unit")).toHaveLength(1);
    expect(center.getTasks()).toHaveLength(1);
    center.deleteAllStoppedTask();
    expect(center.getTasks().length).toBe(1);

    for (let i = 0; i < 31; i += 1) {
      const running = new mod.AsyncTask();
      running.taskId = "run-" + i;
      running.onStart = () => new Promise<void>(() => {});
      center.addTask(running);
    }
    expect(center.tasks).toHaveLength(32);
    const overflow = new mod.AsyncTask();
    overflow.taskId = "overflow";
    overflow.onStart = () => new Promise<void>(() => {});
    expect(() => center.addTask(overflow)).toThrow(/Too many running async tasks/);

    for (const item of center.tasks) {
      await item.stop();
    }
    center.deleteAllStoppedTask();
    expect(center.tasks).toHaveLength(0);
  });

  it("TaskCenter：completed 保留上限与过期清理", async () => {
    const center = mod.TaskCenter;
    for (let i = 0; i < 101; i += 1) {
      const task = new mod.AsyncTask();
      task.taskId = "done-" + i;
      await task.start();
      center.addTask(task);
      await task.stop();
    }
    center.pruneCompletedTasks();
    expect(center.tasks.length).toBe(100);
    center.pruneCompletedTasks(Date.now() + 900001);
    expect(center.tasks).toHaveLength(0);
  });

  it("TaskCenter：onTaskStopped/onTaskError/markCompleted 幂等", () => {
    const task = new mod.AsyncTask();
    task.taskId = "hook-1";
    mod.TaskCenter.onTaskStopped(task);
    mod.TaskCenter.onTaskError(task);
    mod.TaskCenter.markCompleted(task);
    mod.TaskCenter.markCompleted(task);
    expect(mod.TaskCenter.tasks).not.toContain(task);
  });
});

describe("InstanceExpirationTimer 分支", () => {
  type TimerCtor = new () => ExpirationTimerLike;
  const mod = api<{ default: TimerCtor }>("instances/lifecycle/instance-module-alt");

  afterEach(() => {
    vi.useRealTimers();
  });

  function value(
    endTime: number,
    processType = "general"
  ): ExpirationValue & {
    println: ReturnType<typeof vi.fn>;
    execPreset: ReturnType<typeof vi.fn>;
  } {
    return {
      config: { endTime, processType },
      println: vi.fn(),
      execPreset: vi.fn(async () => undefined),
    };
  }

  it("start：endTime=0 不设定时器，fallback 定时器 60s 检查", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const timer = new mod.default();
    const v = value(0);
    await timer.start(v);
    expect(timer.active).toBe(true);
    expect(timer.task).toBeNull();
    await vi.advanceTimersByTimeAsync(60000);
    expect(v.execPreset).not.toHaveBeenCalled();
    expect(timer.task).toBeNull();
    await timer.stop(v);
    expect(timer.active).toBe(false);
  });

  it("未来到期：到期后 kill，docker 文案分支", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const timer = new mod.default();
    const v = value(Date.now() + 5000, "docker");
    await timer.start(v);
    expect(timer.task).not.toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(v.execPreset).toHaveBeenCalledWith("kill");
    expect(timer.completedGeneration).toBe(timer.generation);
    expect(v.println).toHaveBeenCalledWith("INFO", expect.stringContaining("docker kill"));
    await timer.checkExpiration(v, timer.generation);
    expect(v.execPreset).toHaveBeenCalledTimes(1);
  });

  it("已到期：普通进程文案；stop 清理 timer", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const timer = new mod.default();
    const v = value(Date.now() - 1000);
    await timer.start(v);
    await vi.advanceTimersByTimeAsync(1);
    expect(v.execPreset).toHaveBeenCalledWith("kill");
    expect(v.println).toHaveBeenCalledWith("INFO", expect.stringContaining("强制终止进程"));
    await timer.stop(v);
    expect(timer.task).toBeNull();
    expect(timer.fallbackTask).toBeNull();
    timer.clearTimers();
  });

  it("kill 失败：ERROR 文案并 60s 后重试", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const timer = new mod.default();
    const v = value(Date.now() - 1000);
    v.execPreset = vi.fn(async () => {
      throw new Error("kill-failed");
    });
    await timer.start(v);
    await vi.advanceTimersByTimeAsync(1);
    expect(v.println).toHaveBeenCalledWith("ERROR", expect.stringContaining("kill-failed"));
    await vi.advanceTimersByTimeAsync(60000);
    expect(v.execPreset).toHaveBeenCalledTimes(2);
    await timer.stop(v);
  });

  it("代际/活动状态守卫：scheduleNextCheck 与 checkExpiration 早退", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const timer = new mod.default();
    const v = value(Date.now() + 10000);
    await timer.start(v);
    const generation = timer.generation;
    timer.scheduleNextCheck(v, undefined, generation + 1);
    timer.scheduleNextCheck(v);
    await timer.checkExpiration(v, generation + 1);
    timer.expiringGeneration = generation;
    await timer.checkExpiration(v, generation);
    timer.expiringGeneration = null;
    timer.active = false;
    await timer.checkExpiration(v, generation);
    timer.scheduleNextCheck(v, 0);
    await timer.stop(v);
  });
});

describe("PlayerRefresh TimeCheck 分支", () => {
  type RefreshCtor = new () => PlayerRefreshTaskLike;
  const mod = api<{ getPlayerRefreshIntervalMs(): number; default: RefreshCtor }>(
    "instances/lifecycle/get-player-refresh"
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  it("start：60s 后刷新；stop 清理并 resetPingInfo", async () => {
    vi.useFakeTimers();
    const execPreset = vi.fn(async () => undefined);
    const task = new mod.default();
    expect(mod.getPlayerRefreshIntervalMs()).toBe(60000);
    await task.start({ execPreset });
    expect(task.task).toBeDefined();
    await vi.advanceTimersByTimeAsync(60000);
    expect(execPreset).toHaveBeenCalledWith("refreshPlayers");
    const resetPingInfo = vi.fn();
    await task.stop({ resetPingInfo });
    expect(resetPingInfo).toHaveBeenCalledTimes(1);
    expect(task.task).toBeUndefined();
    await vi.advanceTimersByTimeAsync(120000);
    expect(execPreset).toHaveBeenCalledTimes(1);
  });

  it("刷新失败被吞掉；重复 start 清除旧定时器", async () => {
    vi.useFakeTimers();
    const execPreset = vi.fn(async () => {
      throw new Error("refresh-failed");
    });
    const task = new mod.default();
    await task.start({ execPreset });
    await task.start({ execPreset });
    await vi.advanceTimersByTimeAsync(60000);
    expect(execPreset).toHaveBeenCalledTimes(1);
    expect(task.refreshing).toBe(false);
    await task.stop({ resetPingInfo: vi.fn() });
  });
});

describe("TTY resize 早退分支", () => {
  type TtyCtor = new () => {
    exec(value: unknown): Promise<void>;
  };
  const mod = api<{ default: TtyCtor }>("instances/pty/tty-resize-container");

  it("无 container.resize 时直接返回", async () => {
    const command = new mod.default();
    await command.exec({ process: {}, computeTerminalSize: () => ({ h: 1, w: 1 }) });
    await command.exec({ computeTerminalSize: () => ({ h: 1, w: 1 }) });
  });
});

describe("上传请求中间件分支", () => {
  const mod = api<{
    isUploadRequest(ctx: UploadContextLike): boolean;
    uploadFileCheckMiddleware(ctx: UploadContextLike, next: () => Promise<unknown>): Promise<unknown>;
    uploadSpeedLimitMiddleware(ctx: UploadContextLike, next: () => Promise<unknown>): Promise<unknown>;
    configureTransferServices(services?: { globalConfiguration?: unknown; uploadManager?: unknown }): void;
  }>("server/files-api/is-upload-request");
  const configMod = api<{ createGlobalConfiguration(): { config: Record<string, unknown> } }>("platform/global-config");
  const globalConfiguration = configMod.createGlobalConfiguration();
  mod.configureTransferServices({ globalConfiguration, uploadManager: { get: () => undefined } });

  function ctx(
    headers?: Record<string, string | string[] | undefined>,
    url = "/api/upload/token-x"
  ): UploadContextLike {
    return {
      url,
      origin: "http://127.0.0.1:11522",
      request: headers === undefined ? {} : { headers },
      req: Readable.from([]),
    };
  }

  it("isUploadRequest：字符串/数组/缺失 content-type", () => {
    expect(mod.isUploadRequest(ctx({ "content-type": "multipart/form-data; boundary=x" }))).toBe(true);
    expect(mod.isUploadRequest(ctx({ "content-type": ["multipart/form-data", "boundary=x"] }))).toBe(true);
    expect(mod.isUploadRequest(ctx({ "content-type": "application/json" }))).toBe(false);
    expect(mod.isUploadRequest(ctx())).toBe(false);
  });

  it("非 multipart 直接放行", async () => {
    const next = vi.fn(async () => "ok");
    await expect(mod.uploadFileCheckMiddleware(ctx({ "content-type": "application/json" }), next)).resolves.toBe("ok");
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("multipart 但 token 非法 → 拒绝并记录", async () => {
    const next = vi.fn(async () => "ok");
    await expect(
      mod.uploadFileCheckMiddleware(ctx({ "content-type": "multipart/form-data" }, "/api/upload/not-a-token"), next)
    ).rejects.toThrow(/Invalid multipart request/);
    expect(next).not.toHaveBeenCalled();
  });

  it("限速：非 multipart 与 rate=0 不包装流", async () => {
    const next = vi.fn(async () => "ok");
    const plain = ctx({ "content-type": "application/json" });
    await expect(mod.uploadSpeedLimitMiddleware(plain, next)).resolves.toBe("ok");
    const upload = ctx({ "content-type": "multipart/form-data" });
    const original = upload.req;
    await expect(mod.uploadSpeedLimitMiddleware(upload, next)).resolves.toBe("ok");
    expect(upload.req).toBe(original);
  });

  it("限速：rate>0 时包装 request 流", async () => {
    const previous = globalConfiguration.config.uploadSpeedRate;
    globalConfiguration.config.uploadSpeedRate = 1024;
    try {
      const next = vi.fn(async () => "ok");
      const upload = ctx({ "content-type": "multipart/form-data" });
      const original = upload.req;
      await expect(mod.uploadSpeedLimitMiddleware(upload, next)).resolves.toBe("ok");
      expect(upload.req).not.toBe(original);
    } finally {
      globalConfiguration.config.uploadSpeedRate = previous;
    }
  });
});
