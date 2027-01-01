/**
 * 真实 Docker E2E：FlyManager Docker 实例进程的完整生命周期。
 *
 * 真实部分（全部运行在真实 Docker 引擎上，使用 FlyManager 自己的 Docker 代码路径）：
 *  - 客户端：`containers/max-builder-progress` 的 `DefaultDocker`（dockerode，读取 DOCKER_HOST 或
 *    /var/run/docker.sock）。
 *  - 创建/启动：`containers/docker-process-adapters` 的 `SetupDockerContainer`。它真实执行镜像检查
 *    （真实 `DockerPullCommand`）、端口/额外卷/工作目录/资源限制/环境变量/标签/健康检查规划、
 *    `createContainer()`、`start()`、`wait()`，容器名由 FlyManager 默认命名规则生成
 *    （`FM-<instanceUuid 前 6 位>`）。
 *  - 运行期：`DockerProcessAdapter` 通过真实 Docker attach 流收发 TTY 数据、轮询健康状态；
 *    detach 后按 FlyManager 标签重新发现容器，并用 `start(options, existingContainer)`
 *    （与 `containers/takeover.ts` 接管路径相同）重新 attach。
 *  - 结束：`kill()`（实例 `destroy()` 的停止路径）、`exit` 事件、`destroy()`、`detach()`，
 *    以及 `SetupDockerContainer.stop()` 对第二个容器验证“停止”路径；结束后用真实 Docker
 *    inspect/list 断言容器被删除、按 FlyManager 标签与容器名均查不到残留。
 *
 * 仅被替换的部分（其余全部真实）：
 *  - 实例对象：`createStubInstance()` 提供一个最小 `InstanceLike` 适配器，只提供
 *    `SetupDockerContainer` 读取的 `instanceUuid`/`config`/`info`、工作目录、日志与 `forceExec`；
 *    不启动 Daemon HTTP，不加载 `instances/lifecycle/instance-base` 与面板。`forceExec` 会把
 *    FlyManager 真实的 `DockerPullCommand` 交给实例执行，因此镜像存在性检查/拉取仍是真实逻辑
 *    （镜像已存在时只做一次 Docker 镜像 inspect，不重复拉取）。
 *  - 没有伪造 Docker 客户端、容器、attach 流或健康状态：这些全部来自真实 Docker daemon。
 *
 * 不依赖 Daemon HTTP、`FLYMANAGER_E2E_BASE_URL` 或 11520/11522 端口。镜像取
 * `FLYMANAGER_E2E_DOCKER_IMAGE`，默认 `alpine:latest`（E2E workflow 已预先 `docker pull`）。
 * 工作区/额外卷位于系统临时目录；无论成功失败，`finally` 都会按本测试的 FlyManager 标签
 * 强制清理容器并删除临时目录（不会触碰其他容器）。
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import type { InstanceLike } from "@flymanager/contracts/types";
import { api } from "./helpers.js";

interface DockerPortBinding {
  HostIp?: string;
  HostPort?: string;
}

interface DockerMountInfo {
  Type?: string;
  Source?: string;
  Destination?: string;
}

/** 本测试用到的 `docker inspect` 字段（与 Docker Engine API 一致）。 */
interface DockerInspect {
  Id: string;
  Name: string;
  Config?: {
    Hostname?: string;
    Image?: string;
    Labels?: Record<string, string>;
    Env?: string[];
    Cmd?: string[];
    Entrypoint?: string | string[] | null;
    ExposedPorts?: Record<string, unknown>;
    Tty?: boolean;
    OpenStdin?: boolean;
    AttachStdin?: boolean;
    AttachStdout?: boolean;
    AttachStderr?: boolean;
    WorkingDir?: string;
    Healthcheck?: { Test?: string[] };
  };
  HostConfig?: {
    AutoRemove?: boolean;
    NetworkMode?: string;
    Privileged?: boolean;
    Memory?: number;
    MemorySwap?: number;
    CpuQuota?: number;
    CpuPeriod?: number;
    PortBindings?: Record<string, DockerPortBinding[]>;
    Mounts?: Array<{ Type?: string; Source?: string; Target?: string }>;
  };
  State?: {
    Status?: string;
    Running?: boolean;
    Health?: { Status?: string };
  };
  Mounts?: DockerMountInfo[];
  NetworkSettings?: {
    Ports?: Record<string, DockerPortBinding[] | null>;
  };
}

/** 真实 Docker 容器（dockerode Container）在本测试用到的面。 */
interface DockerContainerHandle {
  id: string;
  inspect(): Promise<DockerInspect>;
  remove(options?: { force?: boolean }): Promise<unknown>;
}

/** 真实 Docker 客户端（DefaultDocker / dockerode）在本测试用到的面。 */
interface DockerClientHandle {
  info(): Promise<{ ServerVersion?: string }>;
  listContainers(options?: {
    all?: boolean;
    filters?: Record<string, string[]>;
  }): Promise<Array<{ Id: string; Names?: string[]; Labels?: Record<string, string>; State?: string }>>;
  getContainer(id: string): DockerContainerHandle;
}

interface DockerManagerModule {
  DockerManager: new () => { getDocker(): DockerClientHandle };
}

interface ContainerLabelModule {
  FLYMANAGER_CONTAINER_LABEL: string;
  LEGACY_CONTAINER_LABEL: string;
  formatDefaultContainerName(value: string): string;
  getFlyManagerContainerLabel(labels?: Record<string, string>): string | undefined;
}

/** `SetupDockerContainer` 的最小面（真实模块导出）。 */
interface ContainerSetupLike {
  container?: DockerContainerHandle;
  start(): Promise<void>;
  stop(): Promise<void>;
  getContainer(): DockerContainerHandle;
}

/** `DockerProcessAdapter` 的最小面（真实模块导出）。 */
interface DockerProcessAdapterLike {
  container?: DockerContainerHandle;
  detached: boolean;
  pid?: string;
  stream?: unknown;
  healthPollTimer?: unknown;
  dockerHealth?: unknown;
  start(options: { isTty: boolean; h: number; w: number }, container?: DockerContainerHandle): Promise<void>;
  write(value: string | Buffer): void;
  kill(value?: unknown): Promise<boolean>;
  destroy(): Promise<void>;
  detach(reason?: string): Promise<void>;
  refreshHealth(): Promise<void>;
  on(event: string, listener: (value: unknown) => void): unknown;
  once(event: string, listener: (value: unknown) => void): unknown;
}

interface DockerAdaptersModule {
  SetupDockerContainer: new (
    instance: InstanceLike,
    startCommand?: string,
    imageOverride?: string
  ) => ContainerSetupLike;
  DockerProcessAdapter: new (containerWrapper: ContainerSetupLike) => DockerProcessAdapterLike;
}

interface StubDockerConfig {
  image: string;
  ports: string[];
  extraVolumes: string[];
  workingDir: string;
  changeWorkdir: boolean;
  env: string[];
  labels: string[];
  networkMode: string;
  memory: number;
  cpuUsage: number;
}

/** 最小真实形状的实例：只实现 `SetupDockerContainer` 实际会调用的成员。 */
interface StubInstance {
  instanceUuid: string;
  config: {
    nickname: string;
    startCommand: string;
    cwd: string;
    ie: string;
    oe: string;
    runAs: string;
    processType: string;
    terminalOption: { haveColor: boolean; pty: boolean; ptyWindowCol: number; ptyWindowRow: number };
    docker: StubDockerConfig;
  };
  info: { allocatedPorts?: unknown };
  startCount: number;
  asynchronousTask?: unknown;
  absoluteCwdPath(): string;
  hasCwdPath(): boolean;
  parseTextParams(text: string): string;
  forceExec(command: unknown): Promise<unknown>;
  println(level: string, message: string): void;
  print(text: unknown): void;
  setLock(lock: boolean): void;
  releaseResources(): void;
}

interface StubInstanceBundle {
  instance: StubInstance;
  logs: Array<{ level: string; message: string }>;
}

function createStubInstance(options: {
  uuid: string;
  workspace: string;
  startCommand: string;
  docker: StubDockerConfig;
  pty: boolean;
}): StubInstanceBundle {
  const logs: Array<{ level: string; message: string }> = [];
  const instance: StubInstance = {
    instanceUuid: options.uuid,
    config: {
      nickname: `fly-e2e-${options.uuid}`,
      startCommand: options.startCommand,
      cwd: options.workspace,
      ie: "utf-8",
      oe: "utf-8",
      runAs: "",
      processType: "docker",
      terminalOption: {
        haveColor: false,
        pty: options.pty,
        ptyWindowCol: 120,
        ptyWindowRow: 40,
      },
      docker: options.docker,
    },
    info: {},
    startCount: 0,
    // 真实 Instance.forceExec 会执行传入的命令；DockerPullCommand 会读取这些字段。
    absoluteCwdPath: () => options.workspace,
    hasCwdPath: () => true,
    parseTextParams: (text) => text,
    forceExec: async (command) =>
      (command as { exec(value: unknown): Promise<unknown> }).exec(instance as unknown as InstanceLike),
    println: (level, message) => {
      logs.push({ level, message });
    },
    print: (text) => {
      logs.push({ level: "PRINT", message: String(text) });
    },
    setLock: () => {},
    releaseResources: () => {},
  };
  return { instance, logs };
}

function toText(value: unknown): string {
  return Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitFor(description: string, timeoutMs: number, probe: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      if (await probe()) return;
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ${description}` +
      (lastError === undefined ? "" : `: ${String(lastError)}`)
  );
}

describe("E2E: FlyManager Docker 实例生命周期（真实 Docker）", () => {
  it("SetupDockerContainer/DockerProcessAdapter：创建→启动→检查→流式输出→健康→detach/接管→kill/destroy→清理；并验证 stop", async () => {
    const adapters = api<DockerAdaptersModule>("containers/docker-process-adapters");
    const labelModule = api<ContainerLabelModule>("containers/flymanager-container-label");
    const dockerManager = api<DockerManagerModule>("containers/max-builder-progress");
    const client = new dockerManager.DockerManager().getDocker();
    const serverVersion = await client.info();
    expect(serverVersion.ServerVersion).toBeTruthy();

    const labelKey = labelModule.FLYMANAGER_CONTAINER_LABEL;
    const image = process.env.FLYMANAGER_E2E_DOCKER_IMAGE || "alpine:latest";
    const token = randomBytes(4).toString("hex");
    const uuid = `${token}-${process.pid}`;
    // 不显式设置 containerName：由 FlyManager 默认规则 FM-<uuid 前 6 位> 生成。
    const expectedName = labelModule.formatDefaultContainerName(uuid);
    expect(expectedName).toBe(`FM-${token.slice(0, 6)}`);

    const workspace = realpathSync(mkdtempSync(path.join(tmpdir(), "fly-e2e-workspace-")));
    const extraDir = realpathSync(mkdtempSync(path.join(tmpdir(), "fly-e2e-extra-")));
    writeFileSync(path.join(extraDir, "marker"), "extra-volume-marker");

    // 容器命令：等待宿主写入 /workspace/go（真实 bind mount）后输出 env/额外卷/标记，
    // 再循环读取 stdin 并回显。delay 到 attach 建立之后才产生输出，避免 attach 前丢日志。
    const script = [
      "while [ ! -f /workspace/go ]; do sleep 0.1; done",
      "echo FLY_E2E_ENV=$FLY_E2E_ENV",
      "echo FLY_E2E_DATA=$(cat /data/marker)",
      "echo FLY_E2E_STREAM_MARKER",
      "while read line; do echo FLY_E2E_STDIN:$line; done",
    ].join("; ");
    const startCommand = `sh -c "${script}"`;

    const docker: StubDockerConfig = {
      image,
      // host 端口 0：由 Docker 分配随机宿主端口，避免与任何本地服务/11520/11522 冲突。
      ports: ["0:18080/tcp"],
      extraVolumes: [`${extraDir}|/data`],
      workingDir: "/workspace",
      changeWorkdir: true,
      env: ["FLY_E2E_ENV=hello-from-flymanager"],
      labels: ["fly.e2e.owner=flymanager", `fly.e2e.run=${token}`],
      networkMode: "bridge",
      memory: 64,
      cpuUsage: 0.25,
    };

    const stub = createStubInstance({ uuid, workspace, startCommand, docker, pty: true });
    const instance = stub.instance as unknown as InstanceLike;
    const listOurs = () => client.listContainers({ all: true, filters: { label: [`${labelKey}=${uuid}`] } });

    let adapter: DockerProcessAdapterLike | undefined;
    let reattached: DockerProcessAdapterLike | undefined;
    try {
      // ---------- 1. 创建并启动：SetupDockerContainer + DockerProcessAdapter.start() ----------
      adapter = new adapters.DockerProcessAdapter(new adapters.SetupDockerContainer(instance));
      const output: string[] = [];
      const healthEvents: unknown[] = [];
      const exitEvents: unknown[] = [];
      adapter.on("data", (chunk) => output.push(toText(chunk)));
      adapter.on("health", (value) => healthEvents.push(value));
      adapter.on("exit", (value) => exitEvents.push(value));

      await adapter.start({ isTty: true, w: 120, h: 40 });
      const containerId = adapter.pid;
      if (!containerId) throw new Error("DockerProcessAdapter.start() did not expose a container id");
      expect(adapter.container?.id).toBe(containerId);
      // FlyManager 真实 println() 输出：工作目录 bind mount 的 Source --> Target。
      expect(
        stub.logs.some(
          (entry) => entry.level === "INFO" && entry.message.includes(workspace) && entry.message.includes("/workspace")
        )
      ).toBe(true);

      // ---------- 2. 真实 attach 流：stdout（env / 额外卷 / 延迟输出）与 stdin ----------
      writeFileSync(path.join(workspace, "go"), "go");
      await waitFor("attached stdout (env, extra volume, stream marker)", 15000, () => {
        const text = output.join("");
        return (
          text.includes("FLY_E2E_ENV=hello-from-flymanager") &&
          text.includes("FLY_E2E_DATA=extra-volume-marker") &&
          text.includes("FLY_E2E_STREAM_MARKER")
        );
      });
      adapter.write("first-line\n");
      await waitFor("stdin echo through attach stream", 10000, () =>
        output.join("").includes("FLY_E2E_STDIN:first-line")
      );

      // ---------- 3. 健康轮询：真实 inspect -> readDockerHealthSnapshot -> "health" 事件 ----------
      await waitFor("adapter health event", 10000, () => healthEvents.length > 0);
      const health = healthEvents[healthEvents.length - 1] as { runtimeStatus?: string; healthStatus?: string };
      expect(health.runtimeStatus).toBe("running");
      expect(["starting", "healthy", "unhealthy"]).toContain(health.healthStatus);

      // 端口映射由 Docker 异步写入 NetworkSettings，先等待实际宿主端口出现再整体 inspect。
      await waitFor("published host port for 18080/tcp", 10000, async () => {
        const current = await client.getContainer(containerId).inspect();
        return (current.NetworkSettings?.Ports?.["18080/tcp"] ?? []).some((binding) => Boolean(binding.HostPort));
      });

      // ---------- 4. 真实 inspect：名称/标签/端口/卷/环境/资源/健康检查 ----------
      const inspected = await client.getContainer(containerId).inspect();
      expect(inspected.Id).toBe(containerId);
      expect(inspected.Name).toBe(`/${expectedName}`);
      expect(inspected.State?.Running).toBe(true);
      expect(inspected.State?.Status).toBe("running");
      expect(["starting", "healthy", "unhealthy"]).toContain(inspected.State?.Health?.Status);

      const config: NonNullable<DockerInspect["Config"]> = inspected.Config ?? {};
      expect(config.Image).toBe(image);
      expect(config.Hostname).toBe(expectedName);
      expect(labelModule.getFlyManagerContainerLabel(config.Labels ?? {})).toBe(uuid);
      expect(config.Labels?.[labelKey]).toBe(uuid);
      expect(config.Labels?.[labelModule.LEGACY_CONTAINER_LABEL]).toBe(uuid);
      expect(config.Labels?.["fly.e2e.owner"]).toBe("flymanager");
      expect(config.Labels?.["fly.e2e.run"]).toBe(token);
      expect(config.Env ?? []).toContain("FLY_E2E_ENV=hello-from-flymanager");
      expect(config.Tty).toBe(true);
      expect(config.OpenStdin).toBe(true);
      expect(config.AttachStdin).toBe(true);
      expect(config.AttachStdout).toBe(true);
      expect(config.AttachStderr).toBe(true);
      expect(config.WorkingDir).toBe("/workspace");
      expect(config.ExposedPorts?.["18080/tcp"]).toBeDefined();
      expect(config.Healthcheck?.Test).toEqual(["CMD-SHELL", "kill -0 1"]);
      const entrypoint = Array.isArray(config.Entrypoint)
        ? config.Entrypoint
        : config.Entrypoint
          ? [config.Entrypoint]
          : [];
      expect(entrypoint).toEqual(["sh"]);
      const cmd = config.Cmd ?? [];
      expect(cmd[0]).toBe("-c");
      expect(cmd.join(" ")).toContain("FLY_E2E_STREAM_MARKER");

      const hostConfig: NonNullable<DockerInspect["HostConfig"]> = inspected.HostConfig ?? {};
      expect(hostConfig.AutoRemove).toBe(true);
      expect(hostConfig.NetworkMode).toBe("bridge");
      expect(hostConfig.Privileged).toBe(false);
      expect(hostConfig.Memory).toBe(64 * 1024 * 1024);
      expect(hostConfig.CpuPeriod).toBe(1_000_000);
      expect(hostConfig.CpuQuota).toBe(2_500);
      const hostBindings = hostConfig.PortBindings?.["18080/tcp"] ?? [];
      expect(hostBindings).toHaveLength(1);
      expect(hostBindings[0]?.HostPort).toBe("0");
      // 同一个容器端口可能同时有 IPv4(0.0.0.0) 与 IPv6(::) 两条宿主绑定；要求至少一条，
      // 且所有绑定的 HostPort 都是相同的正整数（Docker 为 "0" 分配的随机宿主端口）。
      const publishedPorts = inspected.NetworkSettings?.Ports?.["18080/tcp"] ?? [];
      expect(publishedPorts.length).toBeGreaterThanOrEqual(1);
      const publishedHostPorts = publishedPorts.map((binding) => binding.HostPort ?? "");
      expect(publishedHostPorts.every((value) => /^\d+$/.test(value))).toBe(true);
      const hostPort = publishedHostPorts[0] ?? "";
      expect(Number(hostPort)).toBeGreaterThan(0);
      expect(publishedHostPorts.every((value) => value === hostPort)).toBe(true);
      expect(["11520", "11522"]).not.toContain(hostPort);

      const mounts = inspected.Mounts ?? [];
      const workspaceMount = mounts.find((mount) => mount.Destination === "/workspace");
      expect(workspaceMount?.Type).toBe("bind");
      expect(workspaceMount?.Source).toBe(workspace);
      const dataMount = mounts.find((mount) => mount.Destination === "/data");
      expect(dataMount?.Type).toBe("bind");
      expect(dataMount?.Source).toBe(extraDir);

      // 按 FlyManager 标签从真实 Docker 列表中可发现，且只有这一个。
      const listed = await listOurs();
      expect(listed).toHaveLength(1);
      expect(listed[0]?.Id).toBe(containerId);

      // ---------- 5. detach：流/健康定时器停止，但容器继续运行（daemon shutdown 语义） ----------
      await adapter.detach("e2e detach");
      expect(adapter.detached).toBe(true);
      expect(adapter.stream).toBeUndefined();
      expect(adapter.healthPollTimer).toBeUndefined();
      expect((await client.getContainer(containerId).inspect()).State?.Running).toBe(true);
      const afterDetach = await listOurs();
      expect(afterDetach).toHaveLength(1);
      const discovered = afterDetach[0];
      if (!discovered) throw new Error("container disappeared after detach");

      // ---------- 6. 按标签重新发现并接管（takeover 路径：start(options, existingContainer)） ----------
      const takeoverAdapter = new adapters.DockerProcessAdapter(new adapters.SetupDockerContainer(instance));
      reattached = takeoverAdapter;
      const secondOutput: string[] = [];
      const secondHealth: unknown[] = [];
      const secondExit: unknown[] = [];
      takeoverAdapter.on("data", (chunk) => secondOutput.push(toText(chunk)));
      takeoverAdapter.on("health", (value) => secondHealth.push(value));
      takeoverAdapter.on("exit", (value) => secondExit.push(value));
      await takeoverAdapter.start({ isTty: true, w: 100, h: 30 }, client.getContainer(discovered.Id));
      expect(takeoverAdapter.pid).toBe(containerId);
      expect(takeoverAdapter.container?.id).toBe(containerId);
      takeoverAdapter.write("second-line\n");
      await waitFor("stdin echo after re-attach", 10000, () =>
        secondOutput.join("").includes("FLY_E2E_STDIN:second-line")
      );
      await waitFor("health event after re-attach", 10000, () => secondHealth.length > 0);

      // ---------- 7. kill -> exit -> destroy；AutoRemove 后无 FlyManager 标签残留 ----------
      const exitPayload = new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Timed out waiting for DockerProcessAdapter exit event")),
          15000
        );
        takeoverAdapter.once("exit", (value) => {
          clearTimeout(timer);
          resolve(value);
        });
      });
      expect(await takeoverAdapter.kill()).toBe(true);
      const exitValue = await exitPayload;
      // 真实 dockerode 的 wait 回调给出 { StatusCode }；适配器按值原样发出，这里两者都接受。
      const exitCode =
        typeof exitValue === "number"
          ? exitValue
          : (exitValue as { StatusCode?: number } | null | undefined)?.StatusCode;
      expect(exitCode).toBe(137);

      await waitFor("container removal after kill", 15000, async () => (await listOurs()).length === 0);
      expect(await listOurs()).toHaveLength(0);
      expect(await client.listContainers({ all: true, filters: { name: [expectedName] } })).toHaveLength(0);

      // destroy() 是真实模块的 best-effort 清理；容器已被 AutoRemove 删除时不应抛出。
      await expect(takeoverAdapter.destroy()).resolves.toBeUndefined();
      // kill() 对已删除容器应返回 true（404 被视为已完成），清理可重入。
      await expect(takeoverAdapter.kill()).resolves.toBe(true);

      // 已 detach 的第一个适配器不会收到 exit 事件；重新接管的适配器收到且仅收到一次。
      expect(secondExit).toHaveLength(1);
      expect(exitEvents).toHaveLength(0);

      // ---------- 8. SetupDockerContainer.stop()：真实“停止”路径（kill + remove） ----------
      const setupForStop = new adapters.SetupDockerContainer(instance);
      await setupForStop.start();
      const stopContainer = setupForStop.getContainer();
      expect(stopContainer.id).toBeTruthy();
      expect(stopContainer.id).not.toBe(containerId);
      expect((await stopContainer.inspect()).State?.Running).toBe(true);
      await setupForStop.stop();
      await waitFor(
        "container removal after SetupDockerContainer.stop()",
        15000,
        async () => (await listOurs()).length === 0
      );
      await expect(setupForStop.stop()).resolves.toBeUndefined();
      expect(await listOurs()).toHaveLength(0);
      expect(await client.listContainers({ all: true, filters: { name: [expectedName] } })).toHaveLength(0);
    } finally {
      // 清理只针对本测试的 FlyManager 标签，不会触碰其他容器；即使中途失败也不会泄漏。
      await adapter?.detach("e2e cleanup").catch(() => {});
      await reattached?.detach("e2e cleanup").catch(() => {});
      const leftovers = await listOurs().catch(() => [] as Array<{ Id: string }>);
      for (const leftover of leftovers) {
        await client
          .getContainer(leftover.Id)
          .remove({ force: true })
          .catch(() => {});
      }
      try {
        rmSync(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        rmSync(extraDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // best-effort：临时目录清理失败不应掩盖测试结果。
      }
    }
  }, 60000);
});
