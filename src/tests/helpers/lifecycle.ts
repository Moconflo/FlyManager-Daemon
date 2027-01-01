/**
 * 真实 daemon 进程 + socket.io 协议集成测试脚手架。
 *
 * 设计要点（详见 lifecycle.integration.test.ts 顶部说明）：
 * - 在临时目录构造 `<base>/app/daemon` 发布布局，node_modules / lib 用符号链接指回工程，
 *   用真实 `dist/ts/runtime.js` 拉起独立进程组；测试结束 SIGKILL 进程组并清理临时目录。
 * - socket 协议：emit(event, {uuid, data})，按 uuid 匹配任意事件回包（有的事件失败会回
 *   event="error" 的 500 包，而不是请求同名事件）。
 * - 实例配置通过“启动前预置 data/InstanceConfig/<uuid>.json”注入：这是 daemon 真实的加载
 *   路径（InstanceTasks.loadInstances -> storage.load -> Instance 构造参数），可以稳定得到
 *   非默认的 cwd / startCommand / terminalOption / runAs。
 *   （注意：r54 的 instance/new -> parameters() -> configureEntityParams 是 target 优先，
 *   默认值非 null 的字段不会被请求里的值覆盖，故无法通过 instance/new 注入这些字段。）
 * - 真实启动分支（FM_IT_FULL_START=1 且 root + /proc hidepid=2 + 专用 runAs 用户可用）：
 *   预置实例带 runAs，测试进程 chown 工作目录后 instance/open 真实拉起进程。
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as net from "node:net";
import * as path from "node:path";
import { createRequire } from "node:module";

const MAX_LOG_CHARS = 256 * 1024;
const DAEMON_READY_TIMEOUT_MS = 30_000;
const SOCKET_CONNECT_TIMEOUT_MS = 10_000;
const PROCESS_EXIT_TIMEOUT_MS = 5_000;

export interface SeedInstance {
  uuid: string;
  /** 工作目录，默认 `<base>/workspaces/<uuid>` */
  workDir?: string;
  /** 覆盖预置配置字段（nickname/startCommand/cwd/runAs/terminalOption 等） */
  config?: Record<string, unknown>;
  /**
   * 允许该实例参与真实启动分支（FM_IT_FULL_START=1）：
   * 写入 runAs，并把工作目录 chown 给 runAs 用户。只给“要启动”的实例设置，
   * 否则 instance-isolation 的 peer 检查会因多个实例共用同一 runAs 而拒绝启动。
   */
  allowStart?: boolean;
}

export interface FullStartPlan {
  /** 是否显式要求真实启动（FM_IT_FULL_START=1） */
  requested: boolean;
  /** 是否满足真实启动前置条件 */
  enabled: boolean;
  /** 不满足前置条件时的原因（用于 skip 输出） */
  skipReason?: string;
  runAs: string;
  runAsUid?: number;
  runAsGid?: number;
  /** /proc/mounts 中 /proc 的那一行（诊断用） */
  procLine: string;
}

export interface HarnessOptions {
  key: string;
  adminKey: string;
  seeds: SeedInstance[];
  fullStart: FullStartPlan;
  /** 附加的 daemon 环境变量 */
  env?: Record<string, string>;
}

export interface SocketPacket {
  uuid: string | null;
  status: number;
  event: string | null;
  data: unknown;
  /** 客户端实际收到该包的事件名；未认证时是 "error" */
  receivedEvent: string;
}

/** socket.io-client 连接在本 helper 用到的面。 */
interface IoClientSocket {
  id?: string;
  close(): void;
  once(event: "connect", listener: () => void): unknown;
  once(event: "connect_error", listener: (err: Error) => void): unknown;
  onAny(listener: (event: string, packet: SocketPacket) => void): void;
  offAny(listener?: (event: string, packet: SocketPacket) => void): void;
  emit(event: string, data: unknown): void;
}

/** 落盘实例配置快照（测试断言用到的字段）。 */
export interface InstanceConfigSnapshot {
  cwd?: string;
  nickname?: string;
  startCommand?: string;
  stopCommand?: string;
  type?: string;
  processType?: string;
  ie?: string;
  oe?: string;
  terminalOption?: { pty?: boolean | number; [key: string]: unknown };
  [key: string]: unknown;
}

export interface LifecycleSocket {
  request(event: string, data?: unknown, timeoutMs?: number): Promise<SocketPacket>;
  authenticate(): Promise<SocketPacket>;
  close(): void;
  get id(): string;
}

interface SeedRecord {
  uuid: string;
  workDir: string;
  config: Record<string, unknown>;
}

function findProjectRoot(): string {
  let dir = __dirname;
  for (let index = 0; index < 8; index += 1) {
    if (fs.existsSync(path.join(dir, "dist", "ts", "runtime.js"))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

const PROJECT_ROOT = findProjectRoot();

function boundedAppend(chunks: string[], text: string): void {
  chunks.push(text);
  let total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  while (total > MAX_LOG_CHARS && chunks.length > 1) {
    total -= chunks.shift()!.length;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("failed to allocate a free port")));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

export function seededInstanceUuid(prefix: string): string {
  const safe = prefix.toLowerCase().replace(/[^a-z0-9]/g, "");
  return (safe + "0".repeat(32)).slice(0, 32);
}

/** /proc 是否满足 daemon 的 procfsIsPrivate() 判定（与 instances/lifecycle/instance-isolation.ts 一致）。 */
export function readProcMountLine(): string {
  try {
    const lines = fs.readFileSync("/proc/mounts", "utf8").split(/\r?\n/);
    const match = lines
      .map((line) => line.trim().split(/\s+/))
      .find((parts) => parts.length >= 4 && parts[1] === "/proc" && parts[2] === "proc");
    return match ? match.join(" ") : "";
  } catch {
    return "";
  }
}

export function isProcfsPrivate(procLine: string): boolean {
  if (!procLine) return false;
  const options = new Set(procLine.trim().split(/\s+/)[3]?.split(",") ?? []);
  const hidepid = ["hidepid=2", "hidepid=invisible", "hidepid=4", "hidepid=ptraceable"].some((item) =>
    options.has(item)
  );
  const monitoringGid = [...options].some((item) => item.startsWith("gid="));
  return hidepid && !monitoringGid;
}

function resolveRunAs(name: string): { uid: number; gid: number } | undefined {
  try {
    const uid = Number(execFileSync("id", ["-u", "--", name], { encoding: "utf8", timeout: 5000 }).trim());
    const gid = Number(execFileSync("id", ["-g", "--", name], { encoding: "utf8", timeout: 5000 }).trim());
    if (!Number.isInteger(uid) || !Number.isInteger(gid)) return undefined;
    return { uid, gid };
  } catch {
    return undefined;
  }
}

export function resolveFullStartPlan(env: NodeJS.ProcessEnv = process.env): FullStartPlan {
  const requested = String(env.FM_IT_FULL_START ?? "").trim() === "1";
  const runAs = String(env.FM_IT_RUN_AS ?? "").trim() || "fmgtest";
  const procLine = readProcMountLine();
  const plan: FullStartPlan = { requested, enabled: false, runAs, procLine };
  if (!requested) return plan;
  const getuid = typeof process.getuid === "function" ? process.getuid() : undefined;
  if (getuid !== 0) {
    plan.skipReason = `FM_IT_FULL_START=1 需要 root 运行测试进程，当前 getuid=${String(getuid)}`;
    return plan;
  }
  if (!isProcfsPrivate(procLine)) {
    plan.skipReason =
      "FM_IT_FULL_START=1 需要 /proc 以 hidepid=2（或 hidepid=invisible）挂载且不带 gid= 监控参数；当前 /proc 行为: " +
      (procLine || "(未找到 /proc mount 行)");
    return plan;
  }
  const ids = resolveRunAs(runAs);
  if (!ids) {
    plan.skipReason = `FM_IT_FULL_START=1 需要专用 runAs 用户 "${runAs}"（id -u 失败，请先创建该用户）`;
    return plan;
  }
  plan.runAsUid = ids.uid;
  plan.runAsGid = ids.gid;
  plan.enabled = true;
  return plan;
}

/**
 * 真实启动分支要求 runAs 用户可以穿越到工作目录，因此不能放在 /tmp（1777）或 /root（700）下。
 * 默认用 /opt、/srv、/var/lib；可用 FM_IT_BASE_DIR 覆盖（必须是其它用户可穿越的 root 目录）。
 */
function chooseBaseRoot(fullStart: FullStartPlan): string {
  if (!fullStart.enabled) {
    const tmpRoot = path.join(PROJECT_ROOT, "tmp");
    fs.mkdirSync(tmpRoot, { recursive: true });
    return tmpRoot;
  }
  const override = String(process.env.FM_IT_BASE_DIR ?? "").trim();
  const candidates = override ? [override] : ["/opt", "/srv", "/var/lib"];
  for (const candidate of candidates) {
    try {
      const stat = fs.statSync(candidate);
      if (!stat.isDirectory()) continue;
      fs.accessSync(candidate, fs.constants.W_OK);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error(
    "FM_IT_FULL_START=1 找不到可写且 runAs 可穿越的基础目录（尝试过 /opt、/srv、/var/lib）；请设置 FM_IT_BASE_DIR"
  );
}

export class DaemonHarness {
  readonly baseDir: string;
  readonly appDir: string;
  readonly daemonCwd: string;
  readonly dataDir: string;
  readonly workspaceDir: string;
  readonly port: number;
  readonly key: string;
  readonly adminKey: string;
  readonly fullStart: FullStartPlan;
  readonly seeds: SeedRecord[];

  private child: ChildProcess | null = null;
  private socket: LifecycleSocket | null = null;
  private stdout: string[] = [];
  private stderr: string[] = [];
  private disposed = false;
  private readonly requireCjs: NodeRequire;

  private constructor(options: HarnessOptions, baseDir: string, port: number) {
    this.baseDir = baseDir;
    this.appDir = path.join(baseDir, "app");
    this.daemonCwd = path.join(this.appDir, "daemon");
    this.dataDir = path.join(this.daemonCwd, "data");
    this.workspaceDir = path.join(baseDir, "workspaces");
    this.port = port;
    this.key = options.key;
    this.adminKey = options.adminKey;
    this.fullStart = options.fullStart;
    this.requireCjs = createRequire(path.join(PROJECT_ROOT, "package.json"));
    this.seeds = [];
  }

  static async start(options: HarnessOptions): Promise<DaemonHarness> {
    const runtimePath = path.join(PROJECT_ROOT, "dist", "ts", "runtime.js");
    if (!fs.existsSync(runtimePath)) {
      throw new Error("缺少构建产物 " + runtimePath + "，请先执行 npm run build:ts（npm test 会自动构建）");
    }
    const port = await freePort();
    const baseDir = fs.mkdtempSync(path.join(chooseBaseRoot(options.fullStart), "fm-lifecycle-"));
    const harness = new DaemonHarness(options, baseDir, port);
    try {
      harness.prepare(options.seeds);
      await harness.spawnDaemon(options.env);
      return harness;
    } catch (err) {
      await harness.dispose();
      throw err;
    }
  }

  private prepare(seeds: SeedInstance[]): void {
    // 真实启动分支：工作目录必须让 runAs 用户可穿越（base/workspaces 需 other-execute 但不可写）。
    const dirMode = this.fullStart.enabled ? 0o755 : 0o700;
    fs.chmodSync(this.baseDir, dirMode);
    fs.mkdirSync(path.join(this.dataDir, "Config"), { recursive: true });
    fs.mkdirSync(this.workspaceDir, { recursive: true, mode: dirMode });
    fs.chmodSync(this.workspaceDir, dirMode);

    // 依赖解析：runtime 会把 <release-root>/daemon/node_modules 加入 NODE_PATH；
    // lib 下是 PTY/7z/file_zip 等原生工具（bootstrap 的 checkDependencies 会校验）。
    for (const [linkName, target] of [
      ["node_modules", path.join(PROJECT_ROOT, "node_modules")],
      ["lib", path.join(PROJECT_ROOT, "lib")],
    ] as const) {
      const linkPath = path.join(this.daemonCwd, linkName);
      if (!fs.existsSync(target)) {
        throw new Error("工程缺少 " + target + "（npm ci 是否执行？）");
      }
      fs.symlinkSync(target, linkPath, "dir");
    }

    fs.writeFileSync(
      path.join(this.dataDir, "Config", "global.json"),
      JSON.stringify(
        {
          version: 3,
          ip: "127.0.0.1",
          port: this.port,
          prefix: "",
          key: this.key,
          adminKey: this.adminKey,
          language: "en_us",
          whiteListPanelIp: true,
          whiteListPanelIps: ["127.0.0.1", "::1"],
        },
        null,
        4
      )
    );

    fs.mkdirSync(path.join(this.dataDir, "InstanceConfig"), { recursive: true });
    for (const seed of seeds) {
      const uuid = seed.uuid;
      const workDir = seed.workDir ?? path.join(this.workspaceDir, uuid);
      fs.mkdirSync(workDir, { recursive: true, mode: this.fullStart.enabled ? 0o700 : 0o755 });
      const config: Record<string, unknown> = {
        nickname: "it-" + uuid.slice(0, 12),
        startCommand: 'sh -c "echo integration-ok > marker.txt; exec sleep 30"',
        stopCommand: "^C",
        cwd: workDir,
        ie: "utf8",
        oe: "utf8",
        type: "universal",
        processType: "general",
        terminalOption: { haveColor: false, pty: false, ptyWindowCol: 80, ptyWindowRow: 24 },
        ...(this.fullStart.enabled && seed.allowStart ? { runAs: this.fullStart.runAs } : {}),
        ...(seed.config ?? {}),
      };
      fs.writeFileSync(path.join(this.dataDir, "InstanceConfig", uuid + ".json"), JSON.stringify(config, null, 4));
      if (this.fullStart.enabled && seed.allowStart) {
        // 实例启动隔离要求：工作目录 owner=runAs、mode 0700；父目录为 root 所有且不可 group/other 写。
        fs.chmodSync(workDir, 0o700);
        if (this.fullStart.runAsUid == null || this.fullStart.runAsGid == null) {
          throw new Error("内部错误：fullStart 已启用但 runAs uid/gid 缺失");
        }
        fs.chownSync(workDir, this.fullStart.runAsUid, this.fullStart.runAsGid);
      }
      this.seeds.push({ uuid, workDir, config });
    }
  }

  private async spawnDaemon(extraEnv?: Record<string, string>): Promise<void> {
    const child = spawn(
      process.execPath,
      [path.join(PROJECT_ROOT, "dist", "ts", "runtime.js"), "--release-root=" + this.appDir, "--cwd=" + this.daemonCwd],
      {
        cwd: PROJECT_ROOT,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, ...(extraEnv ?? {}) },
      }
    );
    this.child = child;
    child.stdout?.on("data", (chunk: Buffer) => boundedAppend(this.stdout, chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => boundedAppend(this.stderr, chunk.toString()));
    child.on("exit", (code, signal) => {
      boundedAppend(this.stderr, `\n[daemon-exit] code=${String(code)} signal=${String(signal)}\n`);
    });
    await this.waitForReady();
  }

  private async waitForReady(): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < DAEMON_READY_TIMEOUT_MS) {
      if (this.disposed) throw new Error("daemon harness 已释放");
      const child = this.child;
      if (!child || child.exitCode !== null) {
        throw new Error("daemon 进程提前退出：\n" + this.diagnostics());
      }
      const connected = await new Promise<boolean>((resolve) => {
        const socket = net.connect(this.port, "127.0.0.1");
        socket.once("connect", () => {
          socket.destroy();
          resolve(true);
        });
        socket.once("error", () => {
          socket.destroy();
          resolve(false);
        });
      });
      if (connected) return;
      await sleep(100);
    }
    throw new Error("daemon 在超时时间内未监听端口：" + this.port + "\n" + this.diagnostics());
  }

  /**
   * 打开一个新的 socket.io 连接（默认复用主连接）。
   * 注意：每个连接 6s 内必须完成 auth，否则 daemon 会断开。
   */
  connect(): Promise<LifecycleSocket> {
    const { io } = this.requireCjs("socket.io-client") as {
      io: (url: string, options?: Record<string, unknown>) => IoClientSocket;
    };
    const socket = io("ws://127.0.0.1:" + this.port, {
      path: "/socket.io",
      transports: ["websocket"],
      reconnection: false,
      timeout: SOCKET_CONNECT_TIMEOUT_MS,
      forceNew: true,
    });
    const wrapper = this.wrapSocket(socket);
    return new Promise<LifecycleSocket>((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          socket.close();
        } catch {}
        reject(new Error("socket.io 连接超时：" + this.port + "\n" + this.diagnostics()));
      }, SOCKET_CONNECT_TIMEOUT_MS);
      socket.once("connect", () => {
        clearTimeout(timer);
        resolve(wrapper);
      });
      socket.once("connect_error", (err: Error) => {
        clearTimeout(timer);
        reject(new Error("socket.io 连接失败：" + err.message + "\n" + this.diagnostics()));
      });
    });
  }

  private wrapSocket(socket: IoClientSocket): LifecycleSocket {
    const key = this.key;
    const adminKey = this.adminKey;
    let sequence = 0;
    const request = (event: string, data?: unknown, timeoutMs = 20_000): Promise<SocketPacket> => {
      const uuid = "it-req-" + ++sequence + "-" + Date.now();
      return new Promise<SocketPacket>((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.offAny(onPacket);
          reject(new Error("等待 " + event + " 回包超时（uuid=" + uuid + "）\n" + this.diagnostics()));
        }, timeoutMs);
        function onPacket(receivedEvent: string, packet: SocketPacket): void {
          if (!packet || typeof packet !== "object" || packet.uuid !== uuid) return;
          clearTimeout(timer);
          socket.offAny(onPacket);
          resolve({ ...packet, receivedEvent });
        }
        socket.onAny(onPacket);
        socket.emit(event, { uuid, data: data ?? {} });
      });
    };
    const wrapper: LifecycleSocket = {
      request,
      async authenticate(): Promise<SocketPacket> {
        const packet = await request("auth", { key, adminCapability: adminKey }, 10_000);
        if (packet.status !== 200 || packet.data !== true) {
          throw new Error("daemon 认证失败：" + JSON.stringify(packet));
        }
        return packet;
      },
      close(): void {
        try {
          socket.close();
        } catch {}
      },
      get id(): string {
        return String(socket.id ?? "");
      },
    };
    return wrapper;
  }

  /** 主连接（懒创建并认证），供测试复用。 */
  async client(): Promise<LifecycleSocket> {
    if (!this.socket) {
      const socket = await this.connect();
      await socket.authenticate();
      this.socket = socket;
    }
    return this.socket;
  }

  seed(uuid: string): SeedRecord {
    const found = this.seeds.find((item) => item.uuid === uuid);
    if (!found) throw new Error("未知的预置实例：" + uuid);
    return found;
  }

  instanceConfigPath(uuid: string): string {
    return path.join(this.dataDir, "InstanceConfig", uuid + ".json");
  }

  instanceConfigExists(uuid: string): boolean {
    return fs.existsSync(this.instanceConfigPath(uuid));
  }

  readInstanceConfig(uuid: string): InstanceConfigSnapshot {
    return JSON.parse(fs.readFileSync(this.instanceConfigPath(uuid), "utf8")) as InstanceConfigSnapshot;
  }

  diagnostics(): string {
    const procLine = readProcMountLine();
    return [
      "----- daemon diagnostics -----",
      "base=" + this.baseDir,
      "port=" + this.port,
      "fullStart=" + JSON.stringify(this.fullStart),
      "proc=/proc -> " + (procLine || "(not found)"),
      "----- daemon stdout (tail) -----",
      this.stdout.join("").split("\n").slice(-80).join("\n"),
      "----- daemon stderr (tail) -----",
      this.stderr.join("").split("\n").slice(-80).join("\n"),
      "------------------------------",
    ].join("\n");
  }

  private assertSafeRemovalTarget(target: string): void {
    const resolved = path.resolve(target);
    const allowedRoots = [path.join(PROJECT_ROOT, "tmp")];
    if (this.fullStart.enabled) {
      const baseRoot = path.dirname(resolved);
      allowedRoots.push(baseRoot);
    }
    const baseName = path.basename(resolved);
    if (!baseName.startsWith("fm-lifecycle-") && !baseName.startsWith("lifecycle-")) {
      throw new Error("拒绝删除非集成测试临时目录：" + resolved);
    }
    if (resolved === PROJECT_ROOT || resolved === "/" || resolved.length < 8) {
      throw new Error("拒绝删除危险路径：" + resolved);
    }
    if (!allowedRoots.some((root) => resolved.startsWith(path.resolve(root) + path.sep))) {
      throw new Error("拒绝删除不在允许根目录下的路径：" + resolved);
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    if (this.socket) {
      try {
        this.socket.close();
      } catch {}
      this.socket = null;
    }
    const child = this.child;
    if (child && child.exitCode === null) {
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {}
      }
      const exited = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), PROCESS_EXIT_TIMEOUT_MS);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve(true);
        });
      });
      if (!exited) this.stderr.push("\n[harness] daemon 进程在 SIGKILL 后未退出\n");
    }
    this.child = null;
    try {
      this.assertSafeRemovalTarget(this.baseDir);
      fs.rmSync(this.baseDir, { recursive: true, force: true });
    } catch (err) {
      this.stderr.push("\n[harness] 临时目录清理失败：" + String(err) + "\n");
    }
  }
}

/** 轮询直到条件成立（返回 truthy）或超时。 */
export async function waitFor<T>(
  probe: () => Promise<T> | T,
  timeoutMs: number,
  intervalMs = 100
): Promise<T | undefined> {
  const startedAt = Date.now();
  let last: T | undefined;
  while (Date.now() - startedAt < timeoutMs) {
    last = await probe();
    if (last) return last;
    await sleep(intervalMs);
  }
  return last;
}
