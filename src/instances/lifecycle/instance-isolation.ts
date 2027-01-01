import __fly_ext_0 from "../../platform/file-system.js";
import __fly_ext_1 from "path";
/**
 * 实例启动隔离校验（instances 模块）。
 */
import type { FsExtraModule } from "../../module-shapes.js";

/** 隔离校验看到的实例（Instance 的最小公共面）。 */
interface IsolationInstanceLike {
  instanceUuid: string;
  config: { processType: string; runAs: string };
  absoluteCwdPath(): string;
}

/** 工作目录 stat 结果（仅本模块用到的字段）。 */
interface WorkspaceStat {
  uid: number;
  mode: number;
  isDirectory: boolean;
}

/** 隔离校验选项（默认值见函数体）。 */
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
  statParentDirectory(target: string): WorkspaceStat;
  procfsIsPrivate(): boolean;
  resolveRunAs(instance: IsolationInstanceLike): Promise<RunAsUserParams>;
  peers(): IsolationInstanceLike[];
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../shared/get-linux-system.js";

/** runAs 账号解析结果（shared/get-linux-system 的实际返回类型）。 */
type RunAsUserParams = Awaited<ReturnType<typeof __fly_dep_1.getRunAsUserParams>>;

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  const errorMessageModule = __fly_dep_0;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const path = __fly_ext_1;
  const utils = __fly_dep_1;

  function isWindowsHostProcessDevBypassAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
    return (
      String(env.npm_lifecycle_event || "")
        .trim()
        .toLowerCase() === "dev"
    );
  }

  let peersProvider: () => IsolationInstanceLike[] = () => [];
  let dataDirProvider: () => string = () => path.resolve(process.cwd(), "data/InstanceData");

  function resolveRealPath(filePath: string): string {
    const resolved = path.resolve(filePath);
    let target = resolved;
    const missing: string[] = [];
    while (!fsExtra.existsSync(target)) {
      const parent = path.dirname(target);
      if (parent === target) {
        return resolved;
      }
      missing.unshift(path.basename(target));
      target = parent;
    }
    const real = fsExtra.realpathSync.native ? fsExtra.realpathSync.native(target) : fsExtra.realpathSync(target);
    return path.resolve(real, ...missing);
  }

  function statWorkspace(target: string): { uid: number; mode: number; isDirectory: boolean } {
    const stats = fsExtra.statSync(target);
    return { uid: Number(stats.uid), mode: Number(stats.mode), isDirectory: stats.isDirectory() };
  }

  function procfsIsPrivate(): boolean {
    try {
      const mount = fsExtra
        .readFileSync("/proc/mounts", "utf8")
        .split(/\r?\n/)
        .map((line: string) => line.trim().split(/\s+/))
        .find((parts: string[]) => parts.length >= 4 && parts[1] === "/proc" && parts[2] === "proc");
      if (!mount) {
        return false;
      }
      const options = new Set<string>(String(mount[3]).split(","));
      const hidepid = ["hidepid=2", "hidepid=invisible", "hidepid=4", "hidepid=ptraceable"].some((item) =>
        options.has(item)
      );
      const monitoringGid = [...options].some((item) => item.startsWith("gid="));
      return hidepid && !monitoringGid;
    } catch {
      return false;
    }
  }

  function normalizePath(filePath: string, platform: string): string {
    const normalized = path.normalize(path.resolve(filePath));
    return platform === "win32" ? normalized.toLowerCase() : normalized;
  }

  function isNested(parent: string, child: string, platform: string): boolean {
    const relative = path.relative(normalizePath(parent, platform), normalizePath(child, platform));
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
  }

  function overlaps(a: string, b: string, platform: string): boolean {
    return isNested(a, b, platform) || isNested(b, a, platform);
  }

  function samePath(a: string, b: string, platform: string): boolean {
    return normalizePath(a, platform) === normalizePath(b, platform);
  }

  function isGlobalInstance(instance: IsolationInstanceLike): boolean {
    return instance.instanceUuid === "global0001";
  }

  __fly_exp_0 = isWindowsHostProcessDevBypassAllowed;
  __fly_exp_1 = (provider: () => IsolationInstanceLike[]): void => {
    peersProvider = provider;
  };
  __fly_exp_2 = (provider: () => string): void => {
    dataDirProvider = provider;
  };
  __fly_exp_3 = (): string => dataDirProvider();

  __fly_exp_4 = async function assertInstanceStartIsolation(
    instance: IsolationInstanceLike,
    options: IsolationOptions = {
      platform: process.platform,
      daemonUid: typeof process.getuid === "function" ? process.getuid() : undefined,
      allowUnisolatedWindowsHostProcesses: isWindowsHostProcessDevBypassAllowed(),
      daemonCwd: process.cwd(),
      daemonDataDir: path.resolve(process.cwd(), "data"),
      panelDataDir: path.resolve(process.cwd(), "../panel/data"),
      instanceDataDir: dataDirProvider(),
      resolveRealPath,
      statWorkspace,
      statParentDirectory: statWorkspace,
      procfsIsPrivate,
      resolveRunAs: utils.getRunAsUserParams,
      peers: peersProvider,
    }
  ): Promise<void> {
    if (isGlobalInstance(instance)) {
      return;
    }
    if (instance.config.processType === "docker") {
      return;
    }
    const realPath = options.resolveRealPath(instance.absoluteCwdPath());
    const root = path.parse(realPath).root;
    if (normalizePath(realPath, options.platform) === normalizePath(root, options.platform)) {
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "Instance isolation refused an unsafe working directory: filesystem root"
      );
    }
    for (const [protectedPath, label] of [
      [options.daemonDataDir, "daemon data"],
      [options.panelDataDir, "panel data"],
      [options.daemonCwd, "daemon workspace"],
    ]) {
      if (overlaps(realPath, options.resolveRealPath(protectedPath!), options.platform)) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation refused a working directory overlapping protected data (" + label + ")"
        );
      }
    }
    if (options.platform === "win32") {
      if (options.allowUnisolatedWindowsHostProcesses) {
        return;
      }
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "Windows general instances cannot provide runAs isolation; migrate the instance to Docker"
      );
    }
    const runAs = String(instance.config.runAs || "").trim();
    if (!runAs) {
      throw new AppError("INSTANCE_ISOLATION_ERROR", "Instance isolation requires a non-empty runAs account");
    }
    const stat = await options.resolveRunAs(instance);
    if (!stat.isEnableRunAs || !Number.isInteger(stat.uid) || !Number.isInteger(stat.gid)) {
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "Instance isolation could not resolve the configured runAs account"
      );
    }
    const { uid, gid } = stat;
    if (uid === 0) {
      throw new AppError("INSTANCE_ISOLATION_ERROR", "Instance isolation refuses the root runAs account");
    }
    if (gid === 0) {
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "Instance isolation refuses a runAs account using the root group (GID 0)"
      );
    }
    if (options.daemonUid == null) {
      throw new AppError("INSTANCE_ISOLATION_ERROR", "Instance isolation could not determine the daemon UID");
    }
    if (options.daemonUid !== 0) {
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "A non-root daemon cannot switch to a dedicated runAs UID; use a rootless container or an external isolation broker"
      );
    }
    if (!(options.procfsIsPrivate || procfsIsPrivate)()) {
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "Linux general instance isolation requires procfs hidepid=2 without a monitoring gid; use rootless Docker otherwise"
      );
    }
    if (!samePath(path.resolve(instance.absoluteCwdPath()), realPath, options.platform)) {
      throw new AppError(
        "INSTANCE_ISOLATION_ERROR",
        "Instance isolation requires a canonical working directory without symbolic links"
      );
    }
    const statParent = options.statParentDirectory || options.statWorkspace;
    let parent = path.dirname(realPath);
    let first = true;
    while (true) {
      const parentStat = statParent(parent);
      const label = first ? "workspace parent" : "workspace ancestor";
      if (!parentStat.isDirectory) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation requires the " + label + " to be a directory"
        );
      }
      if (parentStat.uid === uid || parentStat.uid !== options.daemonUid) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation requires every " + label + " to be daemon-owned, not tenant-owned"
        );
      }
      if (parentStat.mode & 18) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation requires " + label + " permissions that are not group/other writable"
        );
      }
      const next = path.dirname(parent);
      if (samePath(next, parent, options.platform)) {
        break;
      }
      parent = next;
      first = false;
    }
    for (const peer of options.peers()) {
      if (!peer || peer.instanceUuid === instance.instanceUuid || isGlobalInstance(peer)) {
        continue;
      }
      if (peer.config.processType === "docker") {
        continue;
      }
      const peerRunAs = String(peer.config.runAs || "").trim();
      if (!peerRunAs) {
        continue;
      }
      if (peerRunAs === runAs) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation requires a dedicated runAs account; it is also assigned to " + peer.instanceUuid
        );
      }
      let peerStat: RunAsUserParams;
      try {
        peerStat = await options.resolveRunAs(peer);
      } catch (err) {
        const detail = errorMessage(err) || err;
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation could not resolve peer runAs for " + peer.instanceUuid + ": " + String(detail)
        );
      }
      if (!peerStat.isEnableRunAs || !Number.isInteger(peerStat.uid)) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation could not resolve peer runAs for " + peer.instanceUuid
        );
      }
      if (peerStat.uid === uid) {
        throw new AppError(
          "INSTANCE_ISOLATION_ERROR",
          "Instance isolation requires a dedicated runAs UID; " + peer.instanceUuid + " resolves to the same UID"
        );
      }
    }
    const workspaceStat = options.statWorkspace(realPath);
    if (!workspaceStat.isDirectory) {
      throw new AppError("INSTANCE_ISOLATION_ERROR", "Instance isolation requires the workspace to be a directory");
    }
    if (workspaceStat.uid !== uid) {
      throw new AppError("INSTANCE_ISOLATION_ERROR", "Instance isolation requires the workspace to be owned by runAs");
    }
    if (workspaceStat.mode & 63) {
      throw new AppError("INSTANCE_ISOLATION_ERROR", "Instance isolation requires workspace permissions 0700");
    }
  };
}
const __fly_api = {
  isWindowsHostProcessDevBypassAllowed: __fly_exp_0,
  registerInstanceIsolationPeerProvider: __fly_exp_1,
  registerInstanceDataDirProvider: __fly_exp_2,
  getInstanceDataDir: __fly_exp_3,
  assertInstanceStartIsolation: __fly_exp_4,
};
export default __fly_api;
