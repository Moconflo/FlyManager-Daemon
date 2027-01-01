/**
 * 覆盖率补充测试：纯逻辑的 docker 容器识别/健康快照辅助模块。
 * 不依赖真实 Docker 守护进程，所有输入均为内存中的普通对象。
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface DockerContainerInfo {
  Id: string;
  Name?: string;
  Names?: string[];
  Labels?: Record<string, string>;
}

interface ManagedInstance {
  instanceUuid: string;
  config: {
    processType?: string;
    endTime?: number;
    docker?: { containerName?: string };
    commercePaymentHold?: boolean;
    polarisReviewHold?: boolean;
    isSuspended?: boolean;
  };
}

interface KillResult {
  killed: boolean;
  error: string;
}

interface KillSummary {
  matchedContainerIds: string[];
  killedContainerIds: string[];
  errors: string[];
}

interface DockerClientLike {
  listContainers(): Promise<DockerContainerInfo[]>;
  getContainer(containerId: string): { kill(): Promise<unknown> };
}

interface RecoveryPlanEntry {
  instance: ManagedInstance;
  container: DockerContainerInfo;
  action: "kill" | "attach";
}

interface IsExpiredModule {
  isExpiredDockerInstance(value: ManagedInstance, now?: number): boolean;
  dockerContainerMatchesInstance(container: DockerContainerInfo, instance: ManagedInstance): boolean;
  buildDockerContainerRecoveryPlan(
    instances: ManagedInstance[],
    containers: DockerContainerInfo[],
    now?: number
  ): RecoveryPlanEntry[];
  killDockerContainerInfo(dockerClient: DockerClientLike, container: DockerContainerInfo): Promise<KillResult>;
  killDockerContainersForInstance(instance: ManagedInstance, dockerClient?: DockerClientLike): Promise<KillSummary>;
}

function killError(statusCode: unknown, message: string): Error {
  const error = new Error(message) as Error & { statusCode?: unknown };
  error.statusCode = statusCode;
  return error;
}

function makeClient(
  kill: (containerId: string) => Promise<unknown>,
  list?: () => Promise<DockerContainerInfo[]>
): {
  client: DockerClientLike;
  killed: string[];
} {
  const killed: string[] = [];
  const client: DockerClientLike = {
    listContainers: list ?? (async () => []),
    getContainer: (containerId: string) => ({
      kill: async () => {
        killed.push(containerId);
        return kill(containerId);
      },
    }),
  };
  return { client, killed };
}

describe("覆盖率补充：containers/is-expired-container", () => {
  const m = api<IsExpiredModule>("containers/is-expired-container");

  it("isExpiredDockerInstance 仅在 docker 类型且 endTime 到期时为真", () => {
    expect(m.isExpiredDockerInstance({ instanceUuid: "a", config: { processType: "general", endTime: 1 } }, 100)).toBe(
      false
    );
    expect(m.isExpiredDockerInstance({ instanceUuid: "a", config: { processType: "docker" } }, 100)).toBe(false);
    expect(m.isExpiredDockerInstance({ instanceUuid: "a", config: { processType: "docker", endTime: 0 } }, 100)).toBe(
      false
    );
    expect(m.isExpiredDockerInstance({ instanceUuid: "a", config: { processType: "docker", endTime: 101 } }, 100)).toBe(
      false
    );
    expect(m.isExpiredDockerInstance({ instanceUuid: "a", config: { processType: "docker", endTime: 100 } }, 100)).toBe(
      true
    );
    expect(m.isExpiredDockerInstance({ instanceUuid: "a", config: { processType: "docker", endTime: 1 } })).toBe(true);
  });

  it("dockerContainerMatchesInstance 标签优先、名称兜底", () => {
    const labelled: DockerContainerInfo = {
      Id: "c1",
      Labels: { "flymanager.instance.uuid": "uuid-1" },
      Names: ["/ignored"],
    };
    expect(m.dockerContainerMatchesInstance(labelled, { instanceUuid: "uuid-1", config: {} })).toBe(true);
    expect(m.dockerContainerMatchesInstance(labelled, { instanceUuid: "uuid-2", config: {} })).toBe(false);
    const customName: ManagedInstance = {
      instanceUuid: "uuid-x",
      config: { docker: { containerName: "/custom-name" } },
    };
    expect(m.dockerContainerMatchesInstance({ Id: "c2", Name: "/custom-name" }, customName)).toBe(true);
    expect(m.dockerContainerMatchesInstance({ Id: "c3", Names: ["/custom-name"] }, customName)).toBe(true);
    expect(m.dockerContainerMatchesInstance({ Id: "c4", Names: ["/other"], Name: "/custom-name" }, customName)).toBe(
      true
    );
    expect(m.dockerContainerMatchesInstance({ Id: "c5", Names: [], Name: "/other" }, customName)).toBe(false);
    const legacy: DockerContainerInfo = { Id: "c6", Labels: { "mcsmanager.instance.uuid": "uuid-1" } };
    expect(m.dockerContainerMatchesInstance(legacy, { instanceUuid: "uuid-1", config: {} })).toBe(true);
  });

  it("buildDockerContainerRecoveryPlan 聚合、去重、名称兜底与终止策略", () => {
    const instances: ManagedInstance[] = [
      { instanceUuid: "active", config: { processType: "docker" } },
      { instanceUuid: "expired", config: { processType: "docker", endTime: 5 } },
      { instanceUuid: "commerce", config: { processType: "docker", commercePaymentHold: true } },
      { instanceUuid: "polaris", config: { processType: "docker", polarisReviewHold: true } },
      { instanceUuid: "suspended", config: { processType: "docker", isSuspended: true } },
      {
        instanceUuid: "custom",
        config: { processType: "docker", docker: { containerName: "/custom" } },
      },
      { instanceUuid: "names-fallback", config: { processType: "docker" } },
      { instanceUuid: "missing", config: { processType: "docker" } },
      { instanceUuid: "general", config: { processType: "general" } },
    ];
    const containers: DockerContainerInfo[] = [
      { Id: "c-active", Labels: { "flymanager.instance.uuid": "active" } },
      { Id: "c-active-dup", Labels: { "flymanager.instance.uuid": "active" } },
      { Id: "c-expired", Labels: { "flymanager.instance.uuid": "expired" } },
      { Id: "c-commerce", Labels: { "flymanager.instance.uuid": "commerce" } },
      { Id: "c-polaris", Labels: { "flymanager.instance.uuid": "polaris" } },
      { Id: "c-suspended", Labels: { "flymanager.instance.uuid": "suspended" } },
      { Id: "c-custom", Name: "/custom" },
      { Id: "c-names", Names: ["/x", "/FM-names-"] },
      { Id: "c-general", Labels: { "flymanager.instance.uuid": "general" } },
      { Id: "c-unknown", Labels: { "flymanager.instance.uuid": "ghost" } },
    ];
    const plan = m.buildDockerContainerRecoveryPlan(instances, containers, 100);
    const actions = Object.fromEntries(plan.map((entry) => [entry.instance.instanceUuid, entry.action]));
    expect(actions).toEqual({
      active: "attach",
      expired: "kill",
      commerce: "kill",
      polaris: "kill",
      suspended: "kill",
      custom: "attach",
      "names-fallback": "attach",
    });
    expect(plan.find((entry) => entry.instance.instanceUuid === "active")?.container.Id).toBe("c-active");
    expect(m.buildDockerContainerRecoveryPlan([], [])).toEqual([]);
  });

  it("killDockerContainerInfo 处理成功、不存在/已停止与普通错误", async () => {
    const ok = makeClient(async () => undefined);
    await expect(m.killDockerContainerInfo(ok.client, { Id: "c1" })).resolves.toEqual({ killed: true, error: "" });

    const missing = makeClient(async () => {
      throw killError(404, "no such container");
    });
    await expect(m.killDockerContainerInfo(missing.client, { Id: "c2" })).resolves.toEqual({
      killed: false,
      error: "",
    });

    const stopped = makeClient(async () => {
      throw killError(409, "Container c3 is not running");
    });
    await expect(m.killDockerContainerInfo(stopped.client, { Id: "c3" })).resolves.toEqual({
      killed: false,
      error: "",
    });

    const conflict = makeClient(async () => {
      throw killError(409, "conflict");
    });
    await expect(m.killDockerContainerInfo(conflict.client, { Id: "c4" })).resolves.toEqual({
      killed: false,
      error: "conflict",
    });

    const failure = makeClient(async () => {
      throw killError(500, "daemon failure");
    });
    await expect(m.killDockerContainerInfo(failure.client, { Id: "c5" })).resolves.toEqual({
      killed: false,
      error: "daemon failure",
    });

    const nullFailure = makeClient(async () => {
      throw null;
    });
    await expect(m.killDockerContainerInfo(nullFailure.client, { Id: "c6" })).resolves.toEqual({
      killed: false,
      error: "",
    });
  });

  it("killDockerContainersForInstance 过滤、匹配与错误汇总", async () => {
    const nonDocker = makeClient(async () => undefined);
    await expect(
      m.killDockerContainersForInstance({ instanceUuid: "a", config: { processType: "general" } }, nonDocker.client)
    ).resolves.toEqual({ matchedContainerIds: [], killedContainerIds: [], errors: [] });

    const listError = makeClient(
      async () => undefined,
      async () => {
        throw new Error("list failed");
      }
    );
    const listed = await m.killDockerContainersForInstance(
      { instanceUuid: "a", config: { processType: "docker" } },
      listError.client
    );
    expect(listed).toEqual({ matchedContainerIds: [], killedContainerIds: [], errors: ["list failed"] });

    const listStringError = makeClient(
      async () => undefined,
      async () => {
        throw "string failure";
      }
    );
    const listedString = await m.killDockerContainersForInstance(
      { instanceUuid: "a", config: { processType: "docker" } },
      listStringError.client
    );
    expect(listedString.errors).toEqual(["string failure"]);

    const listNullError: DockerClientLike = {
      listContainers: async () => {
        throw null;
      },
      getContainer: () => ({ kill: async () => undefined }),
    };
    const listedNull = await m.killDockerContainersForInstance(
      { instanceUuid: "a", config: { processType: "docker" } },
      listNullError
    );
    expect(listedNull.errors).toEqual(["list containers failed"]);

    const killImpl = async (id: string): Promise<unknown> => {
      if (id === "c-404") throw killError(404, "gone");
      if (id === "c-bad") throw killError(500, "permission denied");
      return undefined;
    };
    const instance: ManagedInstance = { instanceUuid: "uuid-1", config: { processType: "docker" } };
    const containers: DockerContainerInfo[] = [
      { Id: "c-ok", Labels: { "flymanager.instance.uuid": "uuid-1" } },
      { Id: "c-404", Labels: { "mcsmanager.instance.uuid": "uuid-1" } },
      { Id: "c-bad", Names: ["/FM-uuid-1"] },
      { Id: "c-other", Labels: { "flymanager.instance.uuid": "uuid-2" } },
    ];
    const { client, killed } = makeClient(killImpl, async () => containers);
    const summary = await m.killDockerContainersForInstance(instance, client);
    expect(summary.matchedContainerIds).toEqual(["c-ok", "c-404", "c-bad"]);
    expect(summary.killedContainerIds).toEqual(["c-ok"]);
    expect(summary.errors).toEqual(["permission denied"]);
    expect(killed).toEqual(["c-ok", "c-404", "c-bad"]);
  });

  it("killDockerContainersForInstance 未传客户端时使用 DefaultDocker", async () => {
    const freshReq = runtime.createIsolatedTestLoader();
    const builder = freshReq("containers/max-builder-progress") as {
      DefaultDocker: new () => DockerClientLike;
    };
    class FakeDefaultDocker implements DockerClientLike {
      async listContainers(): Promise<DockerContainerInfo[]> {
        return [];
      }
      getContainer(_containerId: string): { kill(): Promise<unknown> } {
        return { kill: async () => undefined };
      }
    }
    builder.DefaultDocker = FakeDefaultDocker;
    const freshModule = freshReq("containers/is-expired-container") as IsExpiredModule;
    const summary = await freshModule.killDockerContainersForInstance({
      instanceUuid: "a",
      config: { processType: "docker" },
    });
    expect(summary).toEqual({ matchedContainerIds: [], killedContainerIds: [], errors: [] });
  });
});

interface HealthSnapshot {
  runtimeStatus: string;
  healthStatus: string;
  message: string;
  failingStreak: number;
  lastCheck?: { exitCode: number; output: string; startedAt: unknown; finishedAt: unknown };
}

interface HealthSource {
  Status?: unknown;
  Running?: unknown;
  Restarting?: unknown;
  Paused?: unknown;
  Dead?: unknown;
  Health?: { Status?: unknown; Log?: Array<Record<string, unknown>>; FailingStreak?: unknown };
}

interface ShouldTreatModule {
  shouldTreatContainerAsRunning(value: { runtimeStatus: string }): boolean;
  describeDockerHealthFailure(value: unknown): string;
  readDockerHealthSnapshot(value: HealthSource): HealthSnapshot;
}

describe("覆盖率补充：containers/should-treat-container", () => {
  const m = api<ShouldTreatModule>("containers/should-treat-container");

  it("shouldTreatContainerAsRunning 仅视 running/healthy/unhealthy 为可运行", () => {
    expect(m.shouldTreatContainerAsRunning({ runtimeStatus: "running" })).toBe(true);
    expect(m.shouldTreatContainerAsRunning({ runtimeStatus: "healthy" })).toBe(true);
    expect(m.shouldTreatContainerAsRunning({ runtimeStatus: "unhealthy" })).toBe(true);
    expect(m.shouldTreatContainerAsRunning({ runtimeStatus: "exited" })).toBe(false);
    expect(m.shouldTreatContainerAsRunning({ runtimeStatus: "" })).toBe(false);
  });

  it("describeDockerHealthFailure 识别常见失败文本与退出码", () => {
    expect(m.describeDockerHealthFailure(undefined)).toBe("健康检查失败");
    expect(m.describeDockerHealthFailure({ Output: "proxy: socks5 unsupported" })).toBe("代理格式不支持");
    expect(m.describeDockerHealthFailure({ Output: "dial tcp: connection refused" })).toBe("连接拒绝");
    expect(m.describeDockerHealthFailure({ Output: "request timeout" })).toBe("请求超时");
    expect(m.describeDockerHealthFailure({ Output: "/bin/sh: command not found" })).toBe("检查命令不存在");
    expect(m.describeDockerHealthFailure({ Output: "custom failure", ExitCode: 3 })).toBe("custom failure");
    expect(m.describeDockerHealthFailure({ ExitCode: 7 })).toBe("健康检查退出码 7");
    expect(m.describeDockerHealthFailure({ Output: "   " })).toBe("健康检查失败");
    expect(m.describeDockerHealthFailure({ ExitCode: 0 })).toBe("健康检查失败");
  });

  it("readDockerHealthSnapshot 覆盖健康/运行/重启/暂停/退出/死亡/未知状态", () => {
    const healthy = m.readDockerHealthSnapshot({
      Status: "running",
      Running: true,
      Health: {
        Status: "healthy",
        FailingStreak: "2",
        Log: [{ ExitCode: 0, Output: "ok", Start: "s", End: "e" }],
      },
    });
    expect(healthy).toMatchObject({
      runtimeStatus: "healthy",
      healthStatus: "healthy",
      message: "健康检查通过",
      failingStreak: 2,
    });
    expect(healthy.lastCheck).toEqual({ exitCode: 0, output: "ok", startedAt: "s", finishedAt: "e" });

    const unhealthy = m.readDockerHealthSnapshot({
      Status: "running",
      Health: { Status: "unhealthy", Log: [{ Output: "connection refused" }, { ExitCode: 2, Output: "bad" }] },
    });
    expect(unhealthy).toMatchObject({
      runtimeStatus: "unhealthy",
      healthStatus: "unhealthy",
      message: "bad",
    });
    expect(unhealthy.lastCheck?.exitCode).toBe(2);

    const starting = m.readDockerHealthSnapshot({
      Status: "running",
      Running: true,
      Health: { Status: "starting" },
    });
    expect(starting).toMatchObject({ runtimeStatus: "running", healthStatus: "starting" });

    const unknownHealth = m.readDockerHealthSnapshot({ Status: "running", Health: { Status: "weird" } });
    expect(unknownHealth).toMatchObject({ runtimeStatus: "running", healthStatus: "unknown" });
    expect(unknownHealth.message).toBe("健康检查尚未返回结果");

    const absentHealth = m.readDockerHealthSnapshot({ Status: "running", Running: true });
    expect(absentHealth).toMatchObject({ runtimeStatus: "running", healthStatus: "none" });
    expect(absentHealth.message).toBe("健康检查尚未返回结果");

    const restarting = m.readDockerHealthSnapshot({ Status: "RUNNING", Restarting: true });
    expect(restarting.runtimeStatus).toBe("restarting");

    const restartingText = m.readDockerHealthSnapshot({ Status: "Restarting" });
    expect(restartingText.runtimeStatus).toBe("restarting");

    const exited = m.readDockerHealthSnapshot({ Status: "exited" });
    expect(exited).toMatchObject({ runtimeStatus: "exited", message: "Docker 状态：exited" });

    const created = m.readDockerHealthSnapshot({ Status: "created" });
    expect(created.runtimeStatus).toBe("created");

    const paused = m.readDockerHealthSnapshot({ Paused: true });
    expect(paused.runtimeStatus).toBe("paused");
    expect(paused.message).toBe("Docker 状态：未知");

    const pausedText = m.readDockerHealthSnapshot({ Status: "paused" });
    expect(pausedText.runtimeStatus).toBe("paused");

    const dead = m.readDockerHealthSnapshot({ Status: "dead" });
    expect(dead.runtimeStatus).toBe("dead");

    const deadFlag = m.readDockerHealthSnapshot({ Dead: true });
    expect(deadFlag.runtimeStatus).toBe("dead");

    const runningFlag = m.readDockerHealthSnapshot({ Running: true });
    expect(runningFlag.runtimeStatus).toBe("running");
    expect(runningFlag.message).toBe("健康检查尚未返回结果");

    const unknown = m.readDockerHealthSnapshot({});
    expect(unknown).toMatchObject({ runtimeStatus: "unknown", healthStatus: "none", failingStreak: 0 });
    expect(unknown.message).toBe("Docker 状态：未知");
  });
});
