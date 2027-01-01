/**
 * E2E：真实 daemon 进程 + 真实 socket.io 协议 + InstanceBase Docker 实例全生命周期。
 * 使用 DaemonHarness 启动独立 daemon（随机端口/临时 data/预置 Docker 实例），
 * 通过 instance/open → running → stop → stopped → delete 验证 daemon 到 Docker 适配器的端到端链路。
 * 需要本机 Docker 与预先拉取的 FLYMANAGER_E2E_DOCKER_IMAGE（默认 alpine:latest，daemon-e2e.yml 已 pull）。
 */
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import {
  DaemonHarness,
  resolveFullStartPlan,
  seededInstanceUuid,
  waitFor,
  type LifecycleSocket,
} from "../helpers/lifecycle.js";

interface DetailData {
  instanceUuid: string;
  status: number;
  [key: string]: unknown;
}

const KEY = "e2e-docker-key-7a1b3c5d";
const ADMIN_KEY = "e2e-docker-admin-9f2e4a6c";
const UUID = seededInstanceUuid("itdocker");
const IMAGE = process.env.FLYMANAGER_E2E_DOCKER_IMAGE || "alpine:latest";
const CONTAINER_NAME = "FM-" + UUID.slice(0, 6);
const fullStart = resolveFullStartPlan();

let harness: DaemonHarness | undefined;

function h(): DaemonHarness {
  if (!harness) throw new Error("harness 尚未初始化");
  return harness;
}

async function detail(socket: LifecycleSocket): Promise<DetailData | undefined> {
  const packet = await socket.request("instance/detail", { instanceUuid: UUID }, 15000);
  if (packet.status !== 200) return undefined;
  return packet.data as DetailData;
}

afterAll(async () => {
  // 失败兜底：确保测试容器不残留（正常路径由 instance/delete 清理）。
  try {
    execFileSync("docker", ["rm", "-f", CONTAINER_NAME], { stdio: "ignore", timeout: 30000 });
  } catch {
    // best-effort: 容器不存在/测试已清理
  }
  await harness?.dispose();
  harness = undefined;
});

describe("E2E: daemon + InstanceBase Docker 实例生命周期", () => {
  it("instance/open → running → stop → stopped → delete，容器由 daemon 完整接管", async () => {
    harness = await DaemonHarness.start({
      key: KEY,
      adminKey: ADMIN_KEY,
      fullStart,
      seeds: [
        {
          uuid: UUID,
          config: {
            processType: "docker",
            // 容器保持运行，供 open/stop 断言；不依赖镜像自带入口命令。
            startCommand: "sleep 60",
            docker: { image: IMAGE },
            terminalOption: { haveColor: false, pty: false, ptyWindowCol: 100, ptyWindowRow: 30 },
          },
        },
      ],
    });
    const socket = await h().client();

    const opened = await socket.request("instance/open", { instanceUuids: [UUID] }, 60000);
    expect(opened.status, "instance/open 应成功，实际: " + JSON.stringify(opened)).toBe(200);

    const running = await waitFor(async () => {
      const value = await detail(socket);
      return value && Number(value.status) === 3 ? value : undefined;
    }, 45000);
    expect(running, "Docker 实例应进入 running(3)").toBeTruthy();

    // 容器确实由 FlyManager 创建（默认命名规则 FM-<uuid 前 6 位>）。
    const ps = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8", timeout: 30000 });
    expect(ps.split(/\r?\n/)).toContain(CONTAINER_NAME);

    const stopped = await socket.request("instance/stop", { instanceUuids: [UUID] }, 60000);
    expect(stopped.status, "instance/stop 应成功，实际: " + JSON.stringify(stopped)).toBe(200);
    const back = await waitFor(async () => {
      const value = await detail(socket);
      return value && Number(value.status) === 0 ? true : undefined;
    }, 30000);
    expect(back, "stop 后实例应回到 stopped(0)").toBe(true);

    const deleted = await socket.request("instance/delete", { instanceUuids: [UUID], deleteFile: true }, 30000);
    expect(deleted.status).toBe(200);
    expect((deleted.data as { results: Array<{ status: string }> }).results[0]!.status).toBe("success");
    expect(h().instanceConfigExists(UUID)).toBe(false);
  }, 180000);
});
