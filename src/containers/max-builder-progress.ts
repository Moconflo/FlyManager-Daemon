import __fly_ext_1 from "node:stream";
import __fly_ext_2 from "os";
/**
 * Docker 客户端封装与构建进度（containers 模块）。
 */
import type * as NodeStreamType from "node:stream";

const MAX_BUILDER_PROGRESS_ENTRIES = 256;

import type { DockerClientLike } from "../platform/docker-client.js";
import dockerClientModule from "../platform/docker-client.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const DockerClient = dockerClientModule.DockerClient;
  const stream = __fly_ext_1 as unknown as typeof NodeStreamType;
  const os = __fly_ext_2;

  __fly_exp_0 = MAX_BUILDER_PROGRESS_ENTRIES;

  class DefaultDocker extends DockerClient {
    static defaultConfig = (() => {
      const dockerHost = process.env.DOCKER_HOST?.trim();
      if (!dockerHost) {
        return {
          socketPath: os.platform() === "win32" ? "//./pipe/docker_engine" : "/var/run/docker.sock",
        };
      }
      const unixMatch = dockerHost.match(/^unix:\/\/(.+)$/i);
      if (unixMatch) {
        return { socketPath: unixMatch[1] };
      }
      const npipeMatch = dockerHost.match(/^npipe:\/\/(.+)$/i);
      if (npipeMatch) {
        return { socketPath: npipeMatch[1] };
      }
      const tcpMatch = dockerHost.match(/^(tcp|http|https):\/\/([^:/]+)(?::(\d+))?\/?$/i);
      if (tcpMatch) {
        const protocol = tcpMatch[1]!.toLowerCase();
        return {
          host: tcpMatch[2]!,
          port: tcpMatch[3] ? Number(tcpMatch[3]) : protocol === "https" ? 2376 : 2375,
          protocol: protocol === "tcp" ? "http" : protocol,
        };
      }
      return { socketPath: dockerHost };
    })();

    constructor(value?: object) {
      super(Object.assign({}, DefaultDocker.defaultConfig, value ?? {}));
    }
  }

  __fly_exp_1 = DefaultDocker;

  class DockerManager {
    static builderProgress = new Map<string, number>();
    docker: DockerClientLike;

    constructor(value?: object) {
      this.docker = new DefaultDocker(value);
    }

    getDocker(): DockerClientLike {
      return this.docker;
    }

    static setBuilderProgress(tag: string, state: number): void {
      if (DockerManager.builderProgress.has(tag)) {
        DockerManager.builderProgress.delete(tag);
      }
      while (DockerManager.builderProgress.size >= MAX_BUILDER_PROGRESS_ENTRIES) {
        const candidate = Array.from(DockerManager.builderProgress.entries()).find(
          ([, progress]) => progress !== 1
        )?.[0];
        // size >= MAX（256）保证 map 非空：找不到非 1 项时淘汰最旧项，key 必然存在。
        DockerManager.builderProgress.delete((candidate ?? DockerManager.builderProgress.keys().next().value)!);
      }
      DockerManager.builderProgress.set(tag, state);
    }

    static getBuilderProgress(tag: string): number | undefined {
      return DockerManager.builderProgress.get(tag);
    }

    async startBuildImage(context: unknown, tag: string): Promise<void> {
      try {
        DockerManager.setBuilderProgress(tag, 1);
        const image = await this.docker.buildImage({ context, src: ["Dockerfile"] }, { t: tag });
        await new Promise<void>((resolve, reject) => {
          this.docker.modem.followProgress(stream.Readable.from(image), (err: Error | null) =>
            err ? reject(err) : resolve()
          );
        });
        DockerManager.setBuilderProgress(tag, 2);
      } catch (err) {
        DockerManager.setBuilderProgress(tag, -1);
        throw err;
      }
    }
  }

  __fly_exp_2 = DockerManager;
}
const __fly_api = {
  MAX_BUILDER_PROGRESS_ENTRIES: __fly_exp_0,
  DefaultDocker: __fly_exp_1,
  DockerManager: __fly_exp_2,
};
export default __fly_api;
