/**
 * Docker 客户端适配器：封装 dockerode，向 containers 暴露稳定的最小客户端/容器接口。
 */
import dockerode from "dockerode";

/** docker 容器列表项（dockerode ContainerInfo 的稳定子集）。 */
export interface DockerContainerInfoLike {
  Id: string;
  Name?: string;
  Names?: string[];
  Labels?: Record<string, string>;
  State?: string;
}

/** docker stats 的稳定子集（容器资源采集用）。 */
export interface DockerContainerStatsLike {
  cpu_stats: {
    cpu_usage: { total_usage: number; percpu_usage?: number[] };
    system_cpu_usage: number;
    online_cpus?: number;
  };
  precpu_stats: {
    cpu_usage: { total_usage: number; percpu_usage?: number[] };
    system_cpu_usage: number;
    online_cpus?: number;
  };
  memory_stats: { usage: number; limit: number; stats: { cache?: number } };
  networks?: Record<string, { rx_bytes?: number; tx_bytes?: number }>;
}

/** dockerode 容器在本项目内用到的面（标准容器实际提供全部方法）。 */
export interface DockerContainerLike {
  id: string;
  modem?: {
    dial(
      options: Record<string, unknown>,
      callback: (err: Error | null, stream?: NodeJS.ReadWriteStream) => void
    ): void;
  };
  attach(options: Record<string, unknown>): NodeJS.ReadWriteStream;
  start(): Promise<unknown>;
  wait(callback: (err: Error | null, code?: number | null) => void): void;
  kill(): Promise<unknown>;
  remove(): Promise<unknown>;
  resize(options: { h: number; w: number }): void;
  inspect(): Promise<{ State: { Running?: boolean; [key: string]: unknown }; Image?: string }>;
  stats(options: { stream: boolean }): Promise<DockerContainerStatsLike>;
  unpause(): Promise<unknown>;
}

/** dockerode 客户端在本项目内用到的面。 */
export interface DockerClientLike {
  buildImage(context: unknown, options: { t: string }): Promise<AsyncIterable<unknown>>;
  modem: {
    followProgress(stream: unknown, callback: (err: Error | null) => void): void;
  };
  listContainers(): Promise<DockerContainerInfoLike[]>;
  listImages(): Promise<unknown>;
  listNetworks(): Promise<unknown>;
  getContainer(containerId: string): DockerContainerLike;
  getImage(name: string): { inspect(): Promise<{ Size: number }>; remove(): Promise<unknown> };
  pull(image: string, options?: Record<string, unknown>): Promise<unknown>;
  version(): Promise<{ Version: string }>;
  createContainer(options: Record<string, unknown>): Promise<DockerContainerLike>;
}

type DockerodeConstructor = new (value?: object) => DockerClientLike;

let __fly_exp_0;
{
  const DockerodeCtor = dockerode as DockerodeConstructor;
  __fly_exp_0 = class DockerClient extends DockerodeCtor {};
}

const __fly_api = {
  DockerClient: __fly_exp_0,
};
export default __fly_api;
