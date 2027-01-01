/**
 * 容器与实例匹配/恢复计划/终止（containers 模块）。
 */

/** docker 容器列表项（本模块用到的 dockerode ContainerInfo 子集）。 */
interface DockerContainerInfo {
  Id: string;
  Name?: string;
  Names?: string[];
  Labels?: Record<string, string>;
}

/** docker 客户端在本模块用到的面。 */
interface DockerClientLike {
  listContainers(): Promise<DockerContainerInfo[]>;
  getContainer(containerId: string): { kill(): Promise<unknown> };
}

/** docker 实例配置在本模块用到的面。 */
export interface DockerInstanceConfig {
  processType?: string;
  endTime?: number;
  docker?: { containerName?: string | undefined };
  commercePaymentHold?: boolean;
  polarisReviewHold?: boolean;
  isSuspended?: boolean;
}

export interface ManagedInstance {
  instanceUuid: string;
  config: DockerInstanceConfig;
}

/** 恢复计划条目：kill=清理过期/挂起容器，attach=接管运行中容器。 */
interface RecoveryPlanEntry<T extends ManagedInstance = ManagedInstance> {
  instance: T;
  container: DockerContainerInfo;
  action: "kill" | "attach";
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

import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_dep_0 from "../shared/error-shape.js";
import __fly_dep_1 from "../shared/app-error.js";
import __fly_dep_2 from "./max-builder-progress.js";
import __fly_dep_3 from "./flymanager-container-label.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  const rawStatusCode = __fly_dep_0.rawStatusCode;
  const errorMessageModule = __fly_dep_1;
  const errorMessage = errorMessageModule.errorMessage;
  const docker = __fly_dep_2;
  const docker2 = __fly_dep_3;

  function normalizeName(value: unknown): string {
    return String(value || "")
      .replace(/^\/+/, "")
      .trim();
  }

  const isExpiredDockerInstance = function isExpiredDockerInstance(
    value: ManagedInstance,
    now: number = __fly_clock_0.now()
  ): boolean {
    if (value.config?.processType !== "docker") {
      return false;
    }
    const endTime = Number(value.config?.endTime || 0);
    return endTime > 0 && endTime <= now;
  };
  __fly_exp_0 = isExpiredDockerInstance;

  const dockerContainerMatchesInstance = function dockerContainerMatchesInstance(
    container: DockerContainerInfo,
    instance: ManagedInstance
  ): boolean {
    const label = docker2.getFlyManagerContainerLabel(container.Labels || {});
    if (label && label === instance.instanceUuid) {
      return true;
    }
    const expectedName =
      normalizeName(instance.config?.docker?.containerName) ||
      docker2.formatDefaultContainerName(instance.instanceUuid);
    return (
      (Array.isArray(container.Names) ? container.Names : []).some(
        (item: unknown) => normalizeName(item) === expectedName
      ) || normalizeName(container.Name) === expectedName
    );
  };
  __fly_exp_1 = dockerContainerMatchesInstance;

  async function killContainer(dockerClient: DockerClientLike, containerId: string): Promise<KillResult> {
    try {
      await dockerClient.getContainer(containerId).kill();
      return { killed: true, error: "" };
    } catch (err) {
      const statusCode = Number(rawStatusCode(err));
      const message = String(errorMessage(err) || err || "");
      if (statusCode === 404 || (statusCode === 409 && message.includes("is not running"))) {
        return { killed: false, error: "" };
      }
      return { killed: false, error: message };
    }
  }

  __fly_exp_2 = function buildDockerContainerRecoveryPlan<T extends ManagedInstance>(
    instances: T[],
    containers: DockerContainerInfo[],
    now: number = __fly_clock_0.now()
  ): RecoveryPlanEntry<T>[] {
    const byUuid = new Map<string, T>(instances.map((item): [string, T] => [item.instanceUuid, item]));
    const byInstance = new Map<string, DockerContainerInfo>();
    for (const container of containers) {
      const label = docker2.getFlyManagerContainerLabel(container.Labels);
      const instance = label ? byUuid.get(label) : undefined;
      if (instance?.config.processType === "docker" && !byInstance.has(instance.instanceUuid)) {
        byInstance.set(instance.instanceUuid, container);
      }
    }
    for (const instance of instances) {
      if (instance.config.processType !== "docker" || byInstance.has(instance.instanceUuid)) {
        continue;
      }
      const matched = containers.find((container) => dockerContainerMatchesInstance(container, instance));
      if (matched) {
        byInstance.set(instance.instanceUuid, matched);
      }
    }
    return Array.from(byInstance.entries())
      .map(([uuid, container]): RecoveryPlanEntry<T> | null => {
        const instance = byUuid.get(uuid);
        if (!instance) {
          return null;
        }
        const kill =
          isExpiredDockerInstance(instance, now) ||
          Boolean(instance.config?.commercePaymentHold) ||
          Boolean(instance.config?.polarisReviewHold) ||
          Boolean(instance.config?.isSuspended);
        return { instance, container, action: kill ? "kill" : "attach" };
      })
      .filter((entry): entry is RecoveryPlanEntry<T> => entry !== null);
  };

  __fly_exp_3 = async function killDockerContainerInfo(
    dockerClient: DockerClientLike,
    container: DockerContainerInfo
  ): Promise<KillResult> {
    return killContainer(dockerClient, container.Id);
  };

  __fly_exp_4 = async function killDockerContainersForInstance(
    instance: ManagedInstance,
    dockerClient: DockerClientLike = new docker.DefaultDocker()
  ): Promise<KillSummary> {
    const result: KillSummary = { matchedContainerIds: [], killedContainerIds: [], errors: [] };
    if (instance.config?.processType !== "docker") {
      return result;
    }
    let containers: DockerContainerInfo[];
    try {
      containers = await dockerClient.listContainers();
    } catch (err) {
      result.errors.push(String(errorMessage(err) || err || "list containers failed"));
      return result;
    }
    for (const container of containers) {
      if (!dockerContainerMatchesInstance(container, instance)) {
        continue;
      }
      result.matchedContainerIds.push(container.Id);
      const outcome = await killContainer(dockerClient, container.Id);
      if (outcome.killed) {
        result.killedContainerIds.push(container.Id);
      }
      if (outcome.error) {
        result.errors.push(outcome.error);
      }
    }
    return result;
  };
}
const __fly_api = {
  isExpiredDockerInstance: __fly_exp_0,
  dockerContainerMatchesInstance: __fly_exp_1,
  buildDockerContainerRecoveryPlan: __fly_exp_2,
  killDockerContainerInfo: __fly_exp_3,
  killDockerContainersForInstance: __fly_exp_4,
};
export default __fly_api;
