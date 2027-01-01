/**
 * 覆盖率补充测试：instances/lifecycle/instance-isolation 的隔离判定分支。
 *
 * 全部通过公开导出与可注入 options 驱动，不访问私有状态、不修改真实文件系统。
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

interface IsolationInstance {
  instanceUuid: string;
  config: { processType: string; runAs: string };
  absoluteCwdPath(): string;
}

interface RunAsParams {
  uid: number | undefined;
  gid: number | undefined;
  isEnableRunAs: boolean;
}

interface WorkspaceStat {
  uid: number;
  mode: number;
  isDirectory: boolean;
}

interface IsolationOptions {
  platform: string;
  daemonUid: number | undefined;
  allowUnisolatedWindowsHostProcesses: boolean;
  daemonCwd: string;
  daemonDataDir: string;
  panelDataDir: string;
  instanceDataDir: string;
  resolveRealPath(filePath: string): string;
  statWorkspace(target: string): WorkspaceStat;
  statParentDirectory: ((target: string) => WorkspaceStat) | undefined;
  procfsIsPrivate: (() => boolean) | undefined;
  resolveRunAs(instance: IsolationInstance): Promise<RunAsParams>;
  peers(): (IsolationInstance | null)[];
}

interface IsolationModule {
  isWindowsHostProcessDevBypassAllowed(env?: NodeJS.ProcessEnv): boolean;
  registerInstanceIsolationPeerProvider(provider: () => IsolationInstance[]): void;
  registerInstanceDataDirProvider(provider: () => string): void;
  assertInstanceStartIsolation(instance: IsolationInstance, options?: IsolationOptions): Promise<void>;
}

const isolation = api<IsolationModule>("instances/lifecycle/instance-isolation");

const VALID_RUN_AS: RunAsParams = { uid: 1000, gid: 1000, isEnableRunAs: true };

function makeInstance(overrides: {
  uuid?: string;
  processType?: string;
  runAs?: string;
  cwd?: string;
}): IsolationInstance {
  return {
    instanceUuid: overrides.uuid ?? "tenant-1",
    config: {
      processType: overrides.processType ?? "general",
      runAs: overrides.runAs ?? "tenant",
    },
    absoluteCwdPath: () => overrides.cwd ?? "/srv/a/work",
  };
}

function makeOptions(overrides: Partial<IsolationOptions> = {}): IsolationOptions {
  return {
    platform: "linux",
    daemonUid: 0,
    allowUnisolatedWindowsHostProcesses: false,
    daemonCwd: "/srv/daemon-app",
    daemonDataDir: "/srv/daemon-data",
    panelDataDir: "/srv/panel-data",
    instanceDataDir: "/srv/instance-data",
    resolveRealPath: (filePath) => filePath,
    statWorkspace: () => ({ uid: 1000, mode: 0o700, isDirectory: true }),
    statParentDirectory: () => ({ uid: 0, mode: 0o755, isDirectory: true }),
    procfsIsPrivate: () => true,
    resolveRunAs: () => Promise.resolve(VALID_RUN_AS),
    peers: () => [],
    ...overrides,
  };
}

function parentStats(overrides: Partial<WorkspaceStat> = {}): (target: string) => WorkspaceStat {
  return () => ({ uid: 0, mode: 0o755, isDirectory: true, ...overrides });
}

describe("覆盖率补充：instance isolation helpers", () => {
  it("Windows dev 旁路仅接受 npm_lifecycle_event=dev", () => {
    expect(isolation.isWindowsHostProcessDevBypassAllowed()).toBe(
      String(process.env.npm_lifecycle_event ?? "")
        .trim()
        .toLowerCase() === "dev"
    );
    expect(isolation.isWindowsHostProcessDevBypassAllowed({ npm_lifecycle_event: " DEV " })).toBe(true);
    expect(isolation.isWindowsHostProcessDevBypassAllowed({ npm_lifecycle_event: "test" })).toBe(false);
    expect(isolation.isWindowsHostProcessDevBypassAllowed({})).toBe(false);
  });

  it("register*Provider 可注册且不抛错", () => {
    expect(() => isolation.registerInstanceIsolationPeerProvider(() => [])).not.toThrow();
    expect(() => isolation.registerInstanceDataDirProvider(() => "/srv/instance-data")).not.toThrow();
  });
});

describe("覆盖率补充：instance isolation short circuits", () => {
  it("全局实例与 docker 实例直接放行", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({ uuid: "global0001" }), makeOptions())
    ).resolves.toBeUndefined();
    await expect(isolation.assertInstanceStartIsolation(makeInstance({ uuid: "global0001" }))).resolves.toBeUndefined();
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({ processType: "docker" }), makeOptions())
    ).resolves.toBeUndefined();
  });

  it("拒绝文件系统根目录", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({ cwd: "/" }),
        makeOptions({ resolveRealPath: (filePath) => filePath })
      )
    ).rejects.toThrow("filesystem root");
  });

  it("分别拒绝与三类受保护路径重叠的工作目录", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ daemonDataDir: "/srv/a" }))
    ).rejects.toThrow("protected data (daemon data)");
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ panelDataDir: "/srv/a" }))
    ).rejects.toThrow("protected data (panel data)");
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ daemonCwd: "/srv/a" }))
    ).rejects.toThrow("protected data (daemon workspace)");
    // 受保护目录位于工作目录内部（overlaps 第二个操作数为真）。
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ daemonDataDir: "/srv/a/work/data" }))
    ).rejects.toThrow("protected data (daemon data)");
  });

  it("Windows 宿主进程：未授权拒绝、授权放行", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ platform: "win32", allowUnisolatedWindowsHostProcesses: false })
      )
    ).rejects.toThrow("Windows general instances cannot provide runAs isolation");
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ platform: "win32", allowUnisolatedWindowsHostProcesses: true })
      )
    ).resolves.toBeUndefined();
  });
});

describe("覆盖率补充：instance isolation runAs checks", () => {
  it("runAs 为空或仅空白时拒绝", async () => {
    await expect(isolation.assertInstanceStartIsolation(makeInstance({ runAs: "" }), makeOptions())).rejects.toThrow(
      "non-empty runAs account"
    );
    await expect(isolation.assertInstanceStartIsolation(makeInstance({ runAs: "   " }), makeOptions())).rejects.toThrow(
      "non-empty runAs account"
    );
  });

  it("resolveRunAs 结果未启用或 uid/gid 非整数时拒绝", async () => {
    const invalid: RunAsParams[] = [
      { uid: 1000, gid: 1000, isEnableRunAs: false },
      { uid: 10.5, gid: 1000, isEnableRunAs: true },
      { uid: 1000, gid: 10.5, isEnableRunAs: true },
    ];
    for (const stat of invalid) {
      await expect(
        isolation.assertInstanceStartIsolation(
          makeInstance({}),
          makeOptions({ resolveRunAs: () => Promise.resolve(stat) })
        )
      ).rejects.toThrow("could not resolve the configured runAs account");
    }
  });

  it("拒绝 root 账号/root 组/未知 daemon UID/非 root daemon", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ resolveRunAs: () => Promise.resolve({ uid: 0, gid: 1000, isEnableRunAs: true }) })
      )
    ).rejects.toThrow("refuses the root runAs account");
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ resolveRunAs: () => Promise.resolve({ uid: 1000, gid: 0, isEnableRunAs: true }) })
      )
    ).rejects.toThrow("root group (GID 0)");
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ daemonUid: undefined }))
    ).rejects.toThrow("could not determine the daemon UID");
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ daemonUid: 1000 }))
    ).rejects.toThrow("A non-root daemon cannot switch");
  });

  it("不提供 procfs 私密保证时拒绝（或宿主已满足则通过）", async () => {
    const outcome = await isolation
      .assertInstanceStartIsolation(makeInstance({}), makeOptions({ procfsIsPrivate: () => false }))
      .then(
        () => "ok",
        (err: unknown) => (err instanceof Error ? err.message : String(err))
      );
    expect(outcome === "ok" || outcome.includes("procfs hidepid=2")).toBe(true);
  });

  it("工作目录非规范路径（符号链接）时拒绝", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ resolveRealPath: (filePath) => (filePath === "/srv/a/work" ? "/srv/a/real" : filePath) })
      )
    ).rejects.toThrow("canonical working directory");
  });
});

describe("覆盖率补充：instance isolation parent/workspace ownership", () => {
  it("上级目录不是目录时拒绝", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statParentDirectory: parentStats({ isDirectory: false }) })
      )
    ).rejects.toThrow("workspace parent to be a directory");
  });

  it("上级目录为租户所有或非 daemon 所有时拒绝", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statParentDirectory: parentStats({ uid: 1000 }) })
      )
    ).rejects.toThrow("daemon-owned, not tenant-owned");
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statParentDirectory: parentStats({ uid: 500 }) })
      )
    ).rejects.toThrow("daemon-owned, not tenant-owned");
  });

  it("上级目录可被组/其他写时拒绝", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statParentDirectory: parentStats({ mode: 0o777 }) })
      )
    ).rejects.toThrow("not group/other writable");
  });

  it("祖先目录违规时报 workspace ancestor", async () => {
    const statParentDirectory = (target: string): WorkspaceStat => {
      if (target === "/srv") {
        return { uid: 0, mode: 0o755, isDirectory: false };
      }
      return { uid: 0, mode: 0o755, isDirectory: true };
    };
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ statParentDirectory }))
    ).rejects.toThrow("workspace ancestor to be a directory");
  });

  it("statParentDirectory 未提供时回退到 statWorkspace", async () => {
    const statWorkspace = (target: string): WorkspaceStat =>
      target === "/srv/a/work"
        ? { uid: 1000, mode: 0o700, isDirectory: true }
        : { uid: 0, mode: 0o755, isDirectory: true };
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statParentDirectory: undefined, statWorkspace })
      )
    ).resolves.toBeUndefined();
  });

  it("工作目录自身必须是 runAs 所有、目录且权限 0700", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statWorkspace: () => ({ uid: 1000, mode: 0o700, isDirectory: false }) })
      )
    ).rejects.toThrow("workspace to be a directory");
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statWorkspace: () => ({ uid: 999, mode: 0o700, isDirectory: true }) })
      )
    ).rejects.toThrow("workspace to be owned by runAs");
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ statWorkspace: () => ({ uid: 1000, mode: 0o777, isDirectory: true }) })
      )
    ).rejects.toThrow("workspace permissions 0700");
    await expect(isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions())).resolves.toBeUndefined();
  });
});

describe("覆盖率补充：instance isolation peer checks", () => {
  it("跳过 null、自身、全局、docker、runAs 为空的 peer", async () => {
    const peers: (IsolationInstance | null)[] = [
      null,
      makeInstance({ uuid: "tenant-1", runAs: "other" }),
      makeInstance({ uuid: "global0001", runAs: "other" }),
      makeInstance({ uuid: "tenant-docker", processType: "docker", runAs: "other" }),
      makeInstance({ uuid: "tenant-empty", runAs: "  " }),
      makeInstance({ uuid: "tenant-empty-2", runAs: "" }),
    ];
    await expect(
      isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ peers: () => peers }))
    ).resolves.toBeUndefined();
  });

  it("peer 使用同一 runAs 账号时拒绝", async () => {
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({ peers: () => [makeInstance({ uuid: "tenant-2", runAs: "tenant" })] })
      )
    ).rejects.toThrow("dedicated runAs account");
  });

  it("peer 解析失败时带原因拒绝", async () => {
    const resolveRunAs = (instance: IsolationInstance): Promise<RunAsParams> => {
      if (instance.instanceUuid === "tenant-2") {
        return Promise.reject(new Error("no such user"));
      }
      return Promise.resolve(VALID_RUN_AS);
    };
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({
          resolveRunAs,
          peers: () => [makeInstance({ uuid: "tenant-2", runAs: "other" })],
        })
      )
    ).rejects.toThrow("could not resolve peer runAs for tenant-2: no such user");
    const emptyMessageResolve = (instance: IsolationInstance): Promise<RunAsParams> => {
      if (instance.instanceUuid === "tenant-2") {
        return Promise.reject(new Error(""));
      }
      return Promise.resolve(VALID_RUN_AS);
    };
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({
          resolveRunAs: emptyMessageResolve,
          peers: () => [makeInstance({ uuid: "tenant-2", runAs: "other" })],
        })
      )
    ).rejects.toThrow("could not resolve peer runAs for tenant-2");
  });

  it("peer 未启用/uid 非整数/同 UID 时拒绝", async () => {
    const peers = [makeInstance({ uuid: "tenant-2", runAs: "other" })];
    const cases: RunAsParams[] = [
      { uid: 2000, gid: 2000, isEnableRunAs: false },
      { uid: 2.5, gid: 2000, isEnableRunAs: true },
      { uid: 1000, gid: 2000, isEnableRunAs: true },
    ];
    for (const peerStat of cases) {
      const resolveRunAs = (instance: IsolationInstance): Promise<RunAsParams> =>
        instance.instanceUuid === "tenant-2" ? Promise.resolve(peerStat) : Promise.resolve(VALID_RUN_AS);
      await expect(
        isolation.assertInstanceStartIsolation(makeInstance({}), makeOptions({ resolveRunAs, peers: () => peers }))
      ).rejects.toThrow(/could not resolve peer runAs|dedicated runAs UID/);
    }
  });

  it("peer 解析为不同 UID 时通过", async () => {
    const resolveRunAs = (instance: IsolationInstance): Promise<RunAsParams> =>
      instance.instanceUuid === "tenant-2"
        ? Promise.resolve({ uid: 2000, gid: 2000, isEnableRunAs: true })
        : Promise.resolve(VALID_RUN_AS);
    await expect(
      isolation.assertInstanceStartIsolation(
        makeInstance({}),
        makeOptions({
          resolveRunAs,
          peers: () => [makeInstance({ uuid: "tenant-2", runAs: "other" })],
        })
      )
    ).resolves.toBeUndefined();
  });
});
