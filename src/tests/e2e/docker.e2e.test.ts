/**
 * 真实 Docker 引擎 E2E：使用 FlyManager 自己的 Docker 客户端与标签工具操作真实容器。
 * 需要可用的 Docker（/var/run/docker.sock 或 DOCKER_HOST）；本地默认测试不包含本文件。
 */
import { describe, expect, it } from "vitest";
import { api } from "./helpers.js";

interface DockerContainer {
  id: string;
  start(): Promise<unknown>;
  inspect(): Promise<{ State?: { Running?: boolean }; Config?: { Labels?: Record<string, string> } }>;
  remove(options?: { force?: boolean }): Promise<unknown>;
}

interface DockerClient {
  info(): Promise<{ ServerVersion?: string }>;
  createContainer(options: Record<string, unknown>): Promise<DockerContainer>;
  listContainers(options?: Record<string, unknown>): Promise<Array<{ Id: string; Names?: string[] }>>;
}

describe("E2E: 真实 Docker 引擎", () => {
  it("FlyManager Docker 客户端连接真实引擎，创建/检查/清理带 FlyManager 标签的容器", async () => {
    const dockerManagerModule = api<{ DockerManager: new () => { getDocker(): DockerClient } }>(
      "containers/max-builder-progress"
    );
    const labelModule = api<{
      FLYMANAGER_CONTAINER_LABEL: string;
      getFlyManagerContainerLabel(labels?: Record<string, string>): string | undefined;
    }>("containers/flymanager-container-label");
    const client = new dockerManagerModule.DockerManager().getDocker();
    const info = await client.info();
    expect(info.ServerVersion).toBeTruthy();

    const unique = `flymanager-e2e-${process.pid}-${Date.now()}`;
    const image = process.env.FLYMANAGER_E2E_DOCKER_IMAGE || "alpine:latest";
    const container = await client.createContainer({
      Image: image,
      name: unique,
      Cmd: ["sh", "-c", "sleep 30"],
      Labels: { [labelModule.FLYMANAGER_CONTAINER_LABEL]: unique },
      Tty: false,
    });
    try {
      await container.start();
      const inspected = await container.inspect();
      expect(inspected.State?.Running).toBe(true);
      expect(labelModule.getFlyManagerContainerLabel(inspected.Config?.Labels ?? {})).toBe(unique);
      const listed = await client.listContainers({
        all: true,
        filters: { label: [`${labelModule.FLYMANAGER_CONTAINER_LABEL}=${unique}`] },
      });
      expect(listed.some((item) => item.Id === container.id || (item.Names ?? []).includes("/" + unique))).toBe(true);
    } finally {
      await container.remove({ force: true }).catch(() => {});
    }
    const listedAfter = await client.listContainers({
      all: true,
      filters: { label: [`${labelModule.FLYMANAGER_CONTAINER_LABEL}=${unique}`] },
    });
    expect(listedAfter.length).toBe(0);
  }, 60000);
});
