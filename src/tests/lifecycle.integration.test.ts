/**
 * daemon 核心生命周期 socket 集成测试（P0-1）。
 *
 * 使用真实 daemon 进程（dist/ts/runtime.js）+ 真实 socket.io 协议（socket.io-client），
 * 不依赖任何外部网络：daemon 监听 127.0.0.1 的随机空闲端口，data/ 与实例工作目录都在
 * 本次测试的临时目录内，afterAll 用 SIGKILL 杀进程组并清理临时目录。
 *
 * 覆盖：
 *   ① 认证：错误 key / 错误 adminCapability / 未认证事件被拒绝；正确认证后请求可用。
 *   ② instance/new：返回 uuid，且 data/InstanceConfig/<uuid>.json 真实落盘、overview 可见。
 *   ③ file/list + 工作目录写入：file/touch + file/edit 写入 marker.txt，file/list 可见且磁盘内容正确。
 *   ④ instance/open + instance/stop：
 *      - 普通（非 root）主机：daemon 的启动隔离策略（instances/lifecycle/instance-isolation）硬性拒绝，断言
 *        500 + err 含 isolation、实例保持 stopped；并在同一测试里 delete 验证清理。
 *      - 特权主机（FM_IT_FULL_START=1 且 root、/proc hidepid=2、专用 runAs 用户可用）：
 *        真实拉起进程，断言 running、startCommand 写出的 marker.txt 可被 file/list 看到、stop 后回到 stopped。
 *   ⑤ instance/delete：实例从 overview 消失、InstanceConfig json 删除、工作目录删除。
 *
 * 环境限制（本机 Android/Termux 非 root 必然走“拒绝分支”）：
 * general 实例启动要求 daemon uid=0、专用非 root runAs、/proc hidepid=2 且无 gid= 监控、
 * workspace 及父目录 daemon-owned 且 workspace owner=runAs 且 mode 0700。远程 root 主机验证方式：
 *   mount -o remount,hidepid=2 /proc
 *   useradd -m -s /bin/bash fmgtest
 *   FM_IT_FULL_START=1 FM_IT_RUN_AS=fmgtest npm test
 * 若 FM_IT_FULL_START=1 但 getuid!=0 / /proc 不满足 / 用户不存在，本测试会 skip 并输出原因。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

import {
  DaemonHarness,
  resolveFullStartPlan,
  seededInstanceUuid,
  waitFor,
  type LifecycleSocket,
  type SeedInstance,
} from "./helpers/lifecycle.js";

/** overview 列表项（instance/overview 返回元素的最小面）。 */
interface OverviewItem {
  instanceUuid: string;
  status: number;
  [key: string]: unknown;
}

/** instance/detail 等返回的实例快照。 */
interface InstanceDetailData {
  instanceUuid: string;
  status: number;
  [key: string]: unknown;
}

/** instance/new 返回值。 */
interface CreatedInstanceData {
  instanceUuid: string;
  [key: string]: unknown;
}

/** instance/delete 返回值。 */
interface DeleteData {
  instanceUuids: string[];
  results: Array<{ instanceUuid: string; status: string; reason?: string }>;
  [key: string]: unknown;
}

/** file/list 列表项与返回值。 */
interface FileListItem {
  name: string;
  type: number;
  size: number;
  [key: string]: unknown;
}

interface FileListData {
  absolutePath?: string;
  items?: FileListItem[];
  [key: string]: unknown;
}

/** instance/open、instance/stop 失败包数据（含结构化错误）。 */
interface OpenFailureData {
  instanceUuid: string;
  err?: unknown;
  [key: string]: unknown;
}

const KEY = "it-key-4f9a2c7e5b1d";
const ADMIN_KEY = "it-admin-8d3e6a1b9c2f";

const FILE_UUID = seededInstanceUuid("itfile");
const LIFE_UUID = seededInstanceUuid("itlife");
const DELETE_UUID = seededInstanceUuid("itdel");

const fullStart = resolveFullStartPlan();

const seeds: SeedInstance[] = [
  { uuid: FILE_UUID, allowStart: false },
  { uuid: LIFE_UUID, allowStart: true },
  { uuid: DELETE_UUID, allowStart: false },
];

let harness: DaemonHarness | undefined;

afterEach((context) => {
  if (context.task.result?.state === "fail" && harness) {
    // 失败时把 daemon stdout/stderr 尾部与 /proc mount 行打印出来，方便远程诊断。
    console.error(harness.diagnostics());
  }
});

beforeAll(async () => {
  harness = await DaemonHarness.start({ key: KEY, adminKey: ADMIN_KEY, seeds, fullStart });
}, 90_000);

afterAll(async () => {
  await harness?.dispose();
  harness = undefined;
}, 30_000);

function h(): DaemonHarness {
  if (!harness) throw new Error("harness 尚未初始化");
  return harness;
}

async function client(): Promise<LifecycleSocket> {
  return h().client();
}

async function overview(socket: LifecycleSocket): Promise<OverviewItem[]> {
  const packet = await socket.request("instance/overview", {}, 15_000);
  expect(packet.status).toBe(200);
  expect(packet.receivedEvent).toBe("instance/overview");
  expect(Array.isArray(packet.data)).toBe(true);
  return packet.data as OverviewItem[];
}

function findInOverview(items: OverviewItem[], uuid: string): OverviewItem | undefined {
  return items.find((item) => String(item.instanceUuid) === uuid);
}

describe("daemon 核心生命周期（真实进程 + socket.io 协议）", () => {
  it("① 认证：错误 key/错误 capability 被拒绝，未认证事件收到 500 error 包", async () => {
    const socket = await h().connect();
    try {
      // 未认证的普通事件：auth 中间件拒绝，服务端回 event="error" 的 500 包（不是请求同名事件）。
      const unauthenticated = await socket.request("instance/overview", {}, 15_000);
      expect(unauthenticated.receivedEvent).toBe("error");
      expect(unauthenticated.event).toBe("error");
      expect(unauthenticated.status).toBe(500);

      // 错误 key：auth 包 status 200，但 data=false。
      const wrongKey = await socket.request("auth", { key: KEY + "-wrong", adminCapability: ADMIN_KEY }, 10_000);
      expect(wrongKey.status).toBe(200);
      expect(wrongKey.data).toBe(false);

      // 错误 adminCapability：同样拒绝。
      const wrongCapability = await socket.request("auth", { key: KEY, adminCapability: "not-the-admin-key" }, 10_000);
      expect(wrongCapability.status).toBe(200);
      expect(wrongCapability.data).toBe(false);

      // 错误尝试之后仍未登录，普通事件继续被拒绝。
      const stillRejected = await socket.request("instance/overview", {}, 15_000);
      expect(stillRejected.receivedEvent).toBe("error");
      expect(stillRejected.status).toBe(500);

      // 正确认证：auth data=true，随后请求可用。
      const auth = await socket.authenticate();
      expect(auth.data).toBe(true);
      const items = await overview(socket);
      expect(Array.isArray(items)).toBe(true);
    } finally {
      socket.close();
    }
  }, 40_000);

  it("② instance/new：返回 uuid 且真实落盘 data/InstanceConfig/<uuid>.json", async () => {
    const socket = await client();
    const created = await socket.request(
      "instance/new",
      {
        nickname: "it-created-instance",
        startCommand: 'sh -c "echo created > created.txt"',
        stopCommand: "^C",
        type: "universal",
        processType: "general",
        cwd: ".",
        ie: "utf8",
        oe: "utf8",
        terminalOption: { haveColor: false, pty: false, ptyWindowCol: 80, ptyWindowRow: 24 },
        adminCapability: ADMIN_KEY,
        allowSensitiveFields: ["type", "processType", "cwd", "startCommand"],
      },
      30_000
    );
    expect(created.status).toBe(200);
    expect(created.receivedEvent).toBe("instance/new");
    const data = created.data as CreatedInstanceData;
    const uuid = String(data.instanceUuid);
    expect(uuid).toMatch(/^[0-9a-f]{32}$/);

    // 真实落盘 + 可解析。
    expect(h().instanceConfigExists(uuid)).toBe(true);
    const savedConfig = h().readInstanceConfig(uuid);
    expect(typeof savedConfig).toBe("object");
    expect(savedConfig.cwd).toBeDefined();
    // r54 回归：instance/new 的请求字段必须覆盖默认值（曾经被 configureEntityParams target 优先吞掉）。
    expect(savedConfig.nickname).toBe("it-created-instance");
    expect(savedConfig.startCommand).toContain("created.txt");
    expect(savedConfig.type).toBe("universal");
    expect(Number(savedConfig.terminalOption?.pty)).toBe(0);

    // overview 里能看到，且初始状态为 stopped(0)。
    const listed = findInOverview(await overview(socket), uuid);
    expect(listed).toBeTruthy();
    expect(Number(listed!.status)).toBe(0);

    // detail 也能查到。
    const detail = await socket.request("instance/detail", { instanceUuid: uuid }, 15_000);
    expect(detail.status).toBe(200);
    expect(String((detail.data as InstanceDetailData).instanceUuid)).toBe(uuid);

    // 清理：deleteFile=false 避免删除 daemon 自身 cwd；断言配置文件与 overview 均已清理。
    const deleted = await socket.request("instance/delete", { instanceUuids: [uuid], deleteFile: false }, 30_000);
    expect(deleted.status).toBe(200);
    const results = (deleted.data as DeleteData).results;
    expect(results[0]!.status).toBe("success");
    expect(h().instanceConfigExists(uuid)).toBe(false);
    expect(findInOverview(await overview(socket), uuid)).toBeUndefined();
  }, 60_000);

  it("③ file/list：工作目录写入 marker.txt 后可通过文件协议读取与列出", async () => {
    const socket = await client();
    const seed = h().seed(FILE_UUID);
    const markerPath = path.join(seed.workDir, "marker.txt");

    // file/edit 只能编辑已存在文件，先 file/touch 创建。
    const touched = await socket.request("file/touch", { instanceUuid: FILE_UUID, target: "marker.txt" }, 15_000);
    expect(touched.status).toBe(200);
    expect(touched.data).toBe(true);
    expect(fs.existsSync(markerPath)).toBe(true);

    // 写入真实内容。
    const written = await socket.request(
      "file/edit",
      { instanceUuid: FILE_UUID, target: "marker.txt", text: "integration-ok-from-file-api\n" },
      15_000
    );
    expect(written.status).toBe(200);
    expect(fs.readFileSync(markerPath, "utf8")).toBe("integration-ok-from-file-api\n");

    // 读回内容。
    const read = await socket.request("file/edit", { instanceUuid: FILE_UUID, target: "marker.txt" }, 15_000);
    expect(read.status).toBe(200);
    expect(String(read.data)).toBe("integration-ok-from-file-api\n");

    // file/list 能看到 marker.txt，且 absolutePath 指向实例工作目录。
    const listed = await socket.request(
      "file/list",
      { instanceUuid: FILE_UUID, target: "", page: 0, pageSize: 40 },
      15_000
    );
    expect(listed.status).toBe(200);
    const listData = listed.data as FileListData;
    expect(path.resolve(String(listData.absolutePath))).toBe(path.resolve(seed.workDir));
    const items = listData.items ?? [];
    const marker = items.find((item) => item.name === "marker.txt");
    expect(marker, "file/list 结果中应包含 marker.txt，实际: " + JSON.stringify(items.map((i) => i.name))).toBeTruthy();
    expect(Number(marker!.type)).toBe(1); // 1=文件
    expect(Number(marker!.size)).toBe(Buffer.byteLength("integration-ok-from-file-api\n"));
  }, 60_000);

  it("④ instance/open + instance/stop：真实启动或按主机隔离策略拒绝", async (ctx) => {
    const socket = await client();
    const seed = h().seed(LIFE_UUID);

    if (fullStart.requested && !fullStart.enabled) {
      console.warn("[lifecycle.integration] skip 真实启动分支：" + String(fullStart.skipReason));
      ctx.skip();
      return;
    }

    if (fullStart.enabled) {
      // ---- 特权主机：真实拉起 general 实例 ----
      const opened = await socket.request("instance/open", { instanceUuids: [LIFE_UUID] }, 45_000);
      expect(opened.status, "instance/open 应成功，实际: " + JSON.stringify(opened)).toBe(200);
      expect(String((opened.data as InstanceDetailData).instanceUuid)).toBe(LIFE_UUID);

      // 实例进入 running(3)。
      const running = await waitFor(async () => {
        const detail = await socket.request("instance/detail", { instanceUuid: LIFE_UUID }, 15_000);
        return detail.status === 200 && Number((detail.data as InstanceDetailData).status) === 3
          ? detail.data
          : undefined;
      }, 20_000);
      expect(running, "实例应进入 running 状态").toBeTruthy();

      // startCommand 真实写出 marker.txt，file/list 能看到，磁盘内容正确。
      const markerInList = await waitFor(async () => {
        const listed = await socket.request(
          "file/list",
          { instanceUuid: LIFE_UUID, target: "", page: 0, pageSize: 40 },
          15_000
        );
        if (listed.status !== 200) return undefined;
        const items = (listed.data as FileListData).items ?? [];
        const marker = items.find((item) => item.name === "marker.txt");
        return marker ? marker : undefined;
      }, 25_000);
      expect(markerInList, "file/list 应能看到 startCommand 写出的 marker.txt").toBeTruthy();
      const markerPath = path.join(seed.workDir, "marker.txt");
      expect(fs.existsSync(markerPath)).toBe(true);
      expect(fs.readFileSync(markerPath, "utf8")).toContain("integration-ok");

      // 停止：stop 后回到 stopped(0)。
      const stopped = await socket.request("instance/stop", { instanceUuids: [LIFE_UUID] }, 30_000);
      expect(stopped.status).toBe(200);
      const backToStopped = await waitFor(async () => {
        const detail = await socket.request("instance/detail", { instanceUuid: LIFE_UUID }, 15_000);
        return detail.status === 200 && Number((detail.data as InstanceDetailData).status) === 0 ? true : undefined;
      }, 20_000);
      expect(backToStopped, "instance/stop 后应回到 stopped").toBe(true);
      expect(fs.existsSync(markerPath)).toBe(true);
    } else {
      // ---- 普通主机（本机 Termux）：启动隔离硬性拒绝，实例保持 stopped ----
      const opened = await socket.request("instance/open", { instanceUuids: [LIFE_UUID] }, 30_000);
      expect(opened.status).toBe(500);
      expect(opened.receivedEvent).toBe("instance/open");
      const openData = opened.data as OpenFailureData;
      expect(String(openData.instanceUuid)).toBe(LIFE_UUID);
      expect(String(openData.err ?? "")).toMatch(/isolation/i);

      const detail = await socket.request("instance/detail", { instanceUuid: LIFE_UUID }, 15_000);
      expect(detail.status).toBe(200);
      expect(Number((detail.data as InstanceDetailData).status)).toBe(0);
      const listed = findInOverview(await overview(socket), LIFE_UUID);
      expect(listed).toBeTruthy();
      expect(Number(listed!.status)).toBe(0);

      // 未运行实例的 stop：结构化 500 失败（不是静默成功）。
      const refusedStop = await socket.request("instance/stop", { instanceUuids: [LIFE_UUID] }, 15_000);
      expect(refusedStop.status).toBe(500);
      const stopData = refusedStop.data as OpenFailureData;
      expect(String(stopData.instanceUuid)).toBe(LIFE_UUID);
      expect(typeof stopData.err).toBe("string");
      expect(String(stopData.err).length).toBeGreaterThan(0);
    }

    // ---- deleteFile=true：overview/json/工作目录全部清理（两种分支共用） ----
    const deleted = await socket.request("instance/delete", { instanceUuids: [LIFE_UUID], deleteFile: true }, 30_000);
    expect(deleted.status).toBe(200);
    expect((deleted.data as DeleteData).results[0]!.status).toBe("success");
    expect(findInOverview(await overview(socket), LIFE_UUID)).toBeUndefined();
    expect(h().instanceConfigExists(LIFE_UUID)).toBe(false);
    expect(fs.existsSync(seed.workDir)).toBe(false);
  }, 90_000);

  it("⑤ instance/delete：实例从 overview 消失、配置文件与工作目录清理", async () => {
    const socket = await client();
    const seed = h().seed(DELETE_UUID);
    // 先确认实例存在且工作目录存在（预置配置在 daemon 启动时被真实加载）。
    expect(findInOverview(await overview(socket), DELETE_UUID)).toBeTruthy();
    expect(fs.existsSync(seed.workDir)).toBe(true);

    const deleted = await socket.request("instance/delete", { instanceUuids: [DELETE_UUID], deleteFile: true }, 30_000);
    expect(deleted.status).toBe(200);
    const data = deleted.data as DeleteData;
    expect(data.instanceUuids).toContain(DELETE_UUID);
    expect(data.results[0]!.status).toBe("success");

    expect(findInOverview(await overview(socket), DELETE_UUID)).toBeUndefined();
    expect(h().instanceConfigExists(DELETE_UUID)).toBe(false);
    expect(fs.existsSync(seed.workDir)).toBe(false);
  }, 60_000);
});
