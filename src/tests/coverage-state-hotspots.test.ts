/**
 * 覆盖率补充：上传会话/日志格式化/上传请求校验/Cpu 统计等状态型热点。
 */
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Readable } from "node:stream";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

/* -------------------------------------------------------------------------- *
 * files/upload/upload-session-manager
 * -------------------------------------------------------------------------- */

interface FakeStream {
  destroyed: boolean;
  destroyCalls: number;
  destroy(): void;
}
interface UploadSession {
  sessionId: string;
  instanceUuid: string;
  accessGrantUuid?: string | undefined;
  source?: FakeStream | undefined;
  destination?: FakeStream | undefined;
}
interface UploadSessionManagerLike {
  sessions: Map<string, UploadSession>;
  begin(value: { instanceUuid?: unknown; accessGrantUuid?: unknown }, expiresAt: unknown): UploadSession;
  attach(
    value: { sessionId: string; instanceUuid?: string | undefined; accessGrantUuid?: string | undefined },
    source: FakeStream | undefined,
    destination: FakeStream | undefined
  ): () => void;
  assertActive(value: {
    sessionId: string;
    instanceUuid?: string | undefined;
    accessGrantUuid?: string | undefined;
  }): void;
  cancel(value: { sessionId: string }): boolean;
  revoke(value: { instanceUuid?: unknown; accessGrantUuid?: unknown }): number;
  revokeByAccessGrantUuid(value: unknown): number;
  count(filter?: { instanceUuid?: string; accessGrantUuid?: string }): number;
}

function makeStream(destroyed = false): FakeStream {
  return {
    destroyed,
    destroyCalls: 0,
    destroy() {
      this.destroyCalls += 1;
      this.destroyed = true;
    },
  };
}

function futureExpiry(): number {
  return Date.now() + 60_000;
}

describe("覆盖率补充：files/upload/upload-session-manager", () => {
  const mod = api<{ UploadSessionManager: new () => UploadSessionManagerLike }>("files/upload/upload-session-manager");

  it("begin 归一化身份、拒绝缺失身份与过期租约", () => {
    const manager = new mod.UploadSessionManager();
    expect(() => manager.begin({}, futureExpiry())).toThrow("Upload session instance identity is incomplete");
    expect(() => manager.begin({ instanceUuid: "   ", accessGrantUuid: "g" }, futureExpiry())).toThrow(
      "Upload session instance identity is incomplete"
    );
    expect(() => manager.begin({ instanceUuid: "i" }, NaN)).toThrow("Access denied: Upload session lease expired");
    expect(() => manager.begin({ instanceUuid: "i" }, Date.now() - 1)).toThrow(
      "Access denied: Upload session lease expired"
    );
    expect(() => manager.begin({ instanceUuid: "i" }, "not-a-number")).toThrow(
      "Access denied: Upload session lease expired"
    );

    const session = manager.begin({ instanceUuid: "  i  ", accessGrantUuid: "  g  " }, futureExpiry());
    expect(session.instanceUuid).toBe("i");
    expect(session.accessGrantUuid).toBe("g");
    expect(typeof session.sessionId).toBe("string");
    expect(manager.count()).toBe(1);
    expect(manager.cancel(session)).toBe(true);

    const withoutGrant = manager.begin({ instanceUuid: 123, accessGrantUuid: "  " }, futureExpiry());
    expect(withoutGrant.instanceUuid).toBe("123");
    expect(withoutGrant.accessGrantUuid).toBeUndefined();
    expect(manager.cancel(withoutGrant)).toBe(true);
  });

  it("attach 对不存在/实例不符/授权码不符的会话销毁流并拒绝", () => {
    const manager = new mod.UploadSessionManager();
    const missingSource = makeStream();
    const missingDestination = makeStream();
    expect(() =>
      manager.attach(
        { sessionId: "missing", instanceUuid: "i", accessGrantUuid: "g" },
        missingSource,
        missingDestination
      )
    ).toThrow("Upload access grant has been revoked");
    expect(missingSource.destroyed).toBe(true);
    expect(missingDestination.destroyed).toBe(true);

    const session = manager.begin({ instanceUuid: "i", accessGrantUuid: "g" }, futureExpiry());
    const cases: Array<{
      locator: { sessionId: string; instanceUuid?: string | undefined; accessGrantUuid?: string | undefined };
      source?: FakeStream | undefined;
      destination?: FakeStream | undefined;
      expectSource: boolean;
      expectDestination: boolean;
      expectSourceCalls: number;
      expectDestinationCalls: number;
    }> = [
      {
        locator: { sessionId: session.sessionId, instanceUuid: "other", accessGrantUuid: "g" },
        source: makeStream(),
        destination: makeStream(),
        expectSource: true,
        expectDestination: true,
        expectSourceCalls: 1,
        expectDestinationCalls: 1,
      },
      {
        locator: { sessionId: session.sessionId, instanceUuid: "i", accessGrantUuid: "other" },
        source: undefined,
        destination: makeStream(),
        expectSource: false,
        expectDestination: true,
        expectSourceCalls: 0,
        expectDestinationCalls: 1,
      },
      {
        locator: { sessionId: session.sessionId, instanceUuid: "i" },
        source: makeStream(),
        destination: undefined,
        expectSource: true,
        expectDestination: false,
        expectSourceCalls: 1,
        expectDestinationCalls: 0,
      },
      {
        locator: { sessionId: session.sessionId, instanceUuid: "i", accessGrantUuid: "g2" },
        source: makeStream(),
        destination: makeStream(true),
        expectSource: true,
        expectDestination: true,
        expectSourceCalls: 1,
        expectDestinationCalls: 0,
      },
    ];
    for (const testCase of cases) {
      expect(() => manager.attach(testCase.locator, testCase.source, testCase.destination)).toThrow(
        "Upload access grant has been revoked"
      );
      if (testCase.source) {
        expect(testCase.source.destroyed).toBe(testCase.expectSource);
        expect(testCase.source.destroyCalls).toBe(testCase.expectSourceCalls);
      }
      if (testCase.destination) {
        expect(testCase.destination.destroyed).toBe(testCase.expectDestination);
        expect(testCase.destination.destroyCalls).toBe(testCase.expectDestinationCalls);
      }
    }
    manager.cancel(session);
  });

  it("attach 成功可反复 detach 清理且不影响后续状态", () => {
    const manager = new mod.UploadSessionManager();
    const session = manager.begin({ instanceUuid: "i", accessGrantUuid: "g" }, futureExpiry());
    const source = makeStream();
    const destination = makeStream();
    const detach = manager.attach(session, source, destination);
    const stored = manager.sessions.get(session.sessionId);
    expect(stored?.source).toBe(source);
    expect(stored?.destination).toBe(destination);
    detach();
    expect(stored?.source).toBeUndefined();
    expect(stored?.destination).toBeUndefined();
    detach();
    expect(stored?.source).toBeUndefined();
    expect(stored?.destination).toBeUndefined();
    manager.cancel(session);
  });

  it("assertActive 校验会话存在与实例/授权码身份", () => {
    const manager = new mod.UploadSessionManager();
    expect(() => manager.assertActive({ sessionId: "missing", instanceUuid: "i", accessGrantUuid: "g" })).toThrow(
      "Upload access grant has been revoked"
    );
    const session = manager.begin({ instanceUuid: "i", accessGrantUuid: "g" }, futureExpiry());
    expect(() => manager.assertActive(session)).not.toThrow();
    expect(() =>
      manager.assertActive({ sessionId: session.sessionId, instanceUuid: "other", accessGrantUuid: "g" })
    ).toThrow("Upload access grant has been revoked");
    expect(() =>
      manager.assertActive({ sessionId: session.sessionId, instanceUuid: "i", accessGrantUuid: "other" })
    ).toThrow("Upload access grant has been revoked");

    const noGrant = manager.begin({ instanceUuid: "i" }, futureExpiry());
    expect(() => manager.assertActive(noGrant)).not.toThrow();
    expect(() =>
      manager.assertActive({ sessionId: noGrant.sessionId, instanceUuid: "i", accessGrantUuid: "g" })
    ).toThrow("Upload access grant has been revoked");
    manager.cancel(session);
    manager.cancel(noGrant);
  });

  it("cancel 对未知会话返回 false，对带流/无流/已销毁流幂等清理", () => {
    const manager = new mod.UploadSessionManager();
    expect(manager.cancel({ sessionId: "missing" })).toBe(false);

    const withStreams = manager.begin({ instanceUuid: "i" }, futureExpiry());
    const source = makeStream();
    const destination = makeStream();
    manager.attach(withStreams, source, destination);
    expect(manager.cancel(withStreams)).toBe(true);
    expect(source.destroyed).toBe(true);
    expect(destination.destroyed).toBe(true);
    expect(manager.cancel(withStreams)).toBe(false);

    const noStreams = manager.begin({ instanceUuid: "i" }, futureExpiry());
    expect(manager.cancel(noStreams)).toBe(true);

    const destroyedStreams = manager.begin({ instanceUuid: "i" }, futureExpiry());
    const destroyedSource = makeStream(true);
    const destroyedDestination = makeStream(true);
    manager.attach(destroyedStreams, destroyedSource, destroyedDestination);
    expect(manager.cancel(destroyedStreams)).toBe(true);
    expect(destroyedSource.destroyed).toBe(true);
    expect(destroyedDestination.destroyed).toBe(true);
  });

  it("revoke 按实例与授权码匹配并校验身份完整性", () => {
    const manager = new mod.UploadSessionManager();
    expect(() => manager.revoke({})).toThrow("Upload access grant identity is incomplete");
    expect(() => manager.revoke({ instanceUuid: "i" })).toThrow("Upload access grant identity is incomplete");
    expect(() => manager.revoke({ instanceUuid: " ", accessGrantUuid: "g" })).toThrow(
      "Upload access grant identity is incomplete"
    );
    expect(() => manager.revoke({ instanceUuid: "i", accessGrantUuid: " " })).toThrow(
      "Upload access grant identity is incomplete"
    );

    const a = manager.begin({ instanceUuid: " i ", accessGrantUuid: " g " }, futureExpiry());
    const b = manager.begin({ instanceUuid: "i", accessGrantUuid: "g" }, futureExpiry());
    const c = manager.begin({ instanceUuid: "i", accessGrantUuid: "h" }, futureExpiry());
    const d = manager.begin({ instanceUuid: "j", accessGrantUuid: "g" }, futureExpiry());
    expect(manager.revoke({ instanceUuid: " i ", accessGrantUuid: " g " })).toBe(2);
    expect(manager.count()).toBe(2);
    expect(() => manager.assertActive(a)).toThrow();
    expect(() => manager.assertActive(b)).toThrow();
    expect(manager.revoke({ instanceUuid: " i ", accessGrantUuid: " g " })).toBe(0);
    expect(manager.revoke({ instanceUuid: "j", accessGrantUuid: "g" })).toBe(1);
    expect(manager.count()).toBe(1);
    manager.cancel(c);
    manager.cancel(d);
  });

  it("revokeByAccessGrantUuid 校验授权码并删除全部匹配会话", () => {
    const manager = new mod.UploadSessionManager();
    expect(() => manager.revokeByAccessGrantUuid(undefined)).toThrow("Upload access grant identity is incomplete");
    expect(() => manager.revokeByAccessGrantUuid("   ")).toThrow("Upload access grant identity is incomplete");

    const a = manager.begin({ instanceUuid: "i", accessGrantUuid: " g " }, futureExpiry());
    const b = manager.begin({ instanceUuid: "j", accessGrantUuid: "g" }, futureExpiry());
    const c = manager.begin({ instanceUuid: "i", accessGrantUuid: "h" }, futureExpiry());
    const d = manager.begin({ instanceUuid: "j" }, futureExpiry());
    expect(manager.revokeByAccessGrantUuid(" g ")).toBe(2);
    expect(manager.count()).toBe(2);
    expect(manager.revokeByAccessGrantUuid("g")).toBe(0);
    manager.cancel(c);
    manager.cancel(d);
    void a;
    void b;
  });

  it("count 支持无过滤、单条件与双条件过滤", () => {
    const manager = new mod.UploadSessionManager();
    const sessions = [
      manager.begin({ instanceUuid: "i", accessGrantUuid: "g" }, futureExpiry()),
      manager.begin({ instanceUuid: "i", accessGrantUuid: "h" }, futureExpiry()),
      manager.begin({ instanceUuid: "j", accessGrantUuid: "g" }, futureExpiry()),
      manager.begin({ instanceUuid: "j" }, futureExpiry()),
    ];
    expect(manager.count()).toBe(4);
    expect(manager.count({})).toBe(4);
    expect(manager.count({ instanceUuid: "i" })).toBe(2);
    expect(manager.count({ instanceUuid: "i", accessGrantUuid: "" })).toBe(2);
    expect(manager.count({ accessGrantUuid: "g" })).toBe(2);
    expect(manager.count({ instanceUuid: "i", accessGrantUuid: "g" })).toBe(1);
    expect(manager.count({ instanceUuid: "j", accessGrantUuid: "g" })).toBe(1);
    expect(manager.count({ instanceUuid: "missing" })).toBe(0);
    expect(manager.count({ accessGrantUuid: "missing" })).toBe(0);
    for (const session of sessions) manager.cancel(session);
  });
});

/* -------------------------------------------------------------------------- *
 * platform/format-bounded-log
 * -------------------------------------------------------------------------- */

interface FormatBoundedLogModule {
  formatBoundedLogData(value: unknown, options: { maxChars: number; maxBytes: number }): string;
}

describe("覆盖率补充：platform/format-bounded-log", () => {
  const mod = api<FormatBoundedLogModule>("platform/format-bounded-log");
  const wide = { maxChars: 1_000_000, maxBytes: 1_000_000 };
  const format = (value: unknown): string => mod.formatBoundedLogData(value, wide);

  it("基础类型、符号描述与函数", () => {
    const output = format(["plain", true, 0, 1n, undefined, null]);
    expect(output).toContain("plain");
    expect(output).toContain("true");
    expect(output).toContain("0");
    expect(format([Symbol("sym")])).toContain("[Symbol sym]");
    expect(format([Symbol()])).toContain("[Symbol ]");
    expect(format([() => 1])).toContain("[Function]");
    expect(format([])).toBe("");
    expect(format("not-an-array")).toBe("");
  });

  it("Error 输出 name/message/stack/code，并处理异常 getter 与缺失名称", () => {
    const withNumberCode = Object.assign(new Error("boom"), { code: 42 });
    expect(format([withNumberCode])).toContain("boom");
    expect(format([withNumberCode])).toContain("42");

    const withStringCode = Object.assign(new Error("string-code"), { code: "E_CODE" });
    expect(format([withStringCode])).toContain("E_CODE");

    const unnamed = new Error("no-name");
    Object.defineProperty(unnamed, "name", { value: "", configurable: true });
    Object.defineProperty(unnamed, "stack", { value: "", configurable: true });
    const unnamedOutput = format([unnamed]);
    expect(unnamedOutput).toContain("no-name");
    expect(unnamedOutput).toContain("Error");

    const unreadable = new Error("unreadable");
    Object.defineProperty(unreadable, "name", {
      configurable: true,
      get() {
        throw new Error("name getter");
      },
    });
    expect(format([unreadable])).toContain("unreadable");

    const noCodeDescriptor = new Error("plain-code");
    expect(format([noCodeDescriptor])).not.toContain("code:");
  });

  it("Buffer/Date/BinaryView/不可检查对象", () => {
    const shortBuffer = Buffer.from("abcd");
    expect(format([shortBuffer])).toContain("[Buffer bytes=4 preview=61626364]");
    const longBuffer = Buffer.alloc(40, 1);
    const longOutput = format([longBuffer]);
    expect(longOutput).toContain("bytes=40");
    expect(longOutput).toContain("...[truncated]");

    const date = new Date("2024-01-02T03:04:05.000Z");
    expect(format([date])).toContain("2024-01-02T03:04:05.000Z");
    expect(format([new Date(NaN)])).toContain("Invalid Date");
    expect(format([new Uint8Array([1, 2, 3])])).toContain("[BinaryView bytes=3]");

    const throwingPrototype = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error("prototype unavailable");
        },
      }
    );
    expect(format([throwingPrototype])).toContain("[Uninspectable object]");
  });

  it("深度限制与循环引用", () => {
    const deep: Record<string, unknown> = {};
    let cursor = deep;
    for (let index = 0; index < 5; index += 1) {
      const next: Record<string, unknown> = {};
      cursor.next = next;
      cursor = next;
    }
    expect(format([deep])).toContain("[Object depth limit]");

    const cyclic: Record<string, unknown> = { value: 1 };
    cyclic.self = cyclic;
    expect(format([cyclic])).toContain("[Circular]");
  });

  it("数组、Map、Set 超过 50 项时追加计数", () => {
    const bigArray = Array.from({ length: 52 }, (_, index) => index);
    expect(format([bigArray])).toContain("more item");
    expect(
      format([
        new Map([
          [1, "a"],
          [2, "b"],
        ]),
      ])
    ).toContain("mapEntries");
    expect(format([new Set([1, 2, 3])])).toContain("setEntries");
    const bigMap = new Map(Array.from({ length: 52 }, (_, index) => [index, index]));
    expect(format([bigMap])).toContain("more entries");
    const bigSet = new Set(Array.from({ length: 52 }, (_, index) => index));
    expect(format([bigSet])).toContain("more entries");
    const bigOverflowArray = Array.from({ length: 52 }, (_, index) => index);
    expect(format([bigOverflowArray])).toContain("more items");
  });

  it("对象跳过继承属性、保留 getter 标记并限制键数量", () => {
    const inherited = Object.create({ inherited: "skip-me" }) as Record<string, unknown>;
    inherited.own = "own-value";
    const inheritedOutput = format([inherited]);
    expect(inheritedOutput).toContain("own-value");
    expect(inheritedOutput).not.toContain("skip-me");

    const withGetter: Record<string, unknown> = {};
    Object.defineProperty(withGetter, "lazy", {
      enumerable: true,
      get() {
        return 1;
      },
    });
    expect(format([withGetter])).toContain("[Getter]");

    const manyKeys: Record<string, unknown> = {};
    for (let index = 0; index < 52; index += 1) manyKeys["key" + index] = index;
    const manyOutput = format([manyKeys]);
    expect(manyOutput).toContain("more than 50 keys");
  });

  it("超过 16 个参数时用计数替代第 16 项", () => {
    const args = Array.from({ length: 21 }, (_, index) => index);
    const output = mod.formatBoundedLogData(args, wide);
    expect(output).toContain("more arguments");
  });

  it("util.formatWithOptions 抛错时回退固定文本", () => {
    const utilCjs = requireCjs("node:util") as { formatWithOptions: unknown };
    const original = utilCjs.formatWithOptions;
    utilCjs.formatWithOptions = () => {
      throw new Error("format failed");
    };
    try {
      expect(format(["x"])).toContain("[unformattable log message]");
    } finally {
      utilCjs.formatWithOptions = original;
    }
  });

  it("truncateBytes 按字符/字节上限裁剪并转义控制字符", () => {
    const longText = mod.formatBoundedLogData(["x".repeat(5000)], { maxChars: 100, maxBytes: 100 });
    expect(longText.length).toBeLessThanOrEqual(100);
    expect(longText.endsWith("...[truncated]")).toBe(true);

    const multibyte = mod.formatBoundedLogData(["😀".repeat(20)], { maxChars: 1000, maxBytes: 30 });
    expect(Buffer.byteLength(multibyte, "utf8")).toBeLessThanOrEqual(30);
    expect(multibyte.endsWith("...[truncated]")).toBe(true);

    const charLimited = mod.formatBoundedLogData(["a".repeat(50)], { maxChars: 20, maxBytes: 100 });
    expect(charLimited.length).toBe(20);
    expect(charLimited.endsWith("...[truncated]")).toBe(true);

    const escaped = mod.formatBoundedLogData(["a\u0000b\rc\nd"], wide);
    expect(escaped).toContain("\\0");
    expect(escaped).toContain("\\r");
    expect(escaped).toContain("\\n");
  });
});

/* -------------------------------------------------------------------------- *
 * server/files-api/is-upload-request
 * -------------------------------------------------------------------------- */

interface UploadRequestContext {
  url: string;
  origin: string;
  request?: { headers?: Record<string, string | string[] | undefined> };
  req: Readable;
}
interface UploadRequestModule {
  configureTransferServices(services?: {
    missionPassport?: unknown;
    globalConfiguration?: unknown;
    uploadManager?: unknown;
  }): void;
  isUploadRequest(ctx: UploadRequestContext): boolean;
  uploadFileCheckMiddleware(ctx: UploadRequestContext, next: () => Promise<unknown>): Promise<unknown>;
  uploadSpeedLimitMiddleware(ctx: UploadRequestContext, next: () => Promise<unknown>): Promise<unknown>;
}

interface UploadTokenLike {
  stopToken?: unknown;
}

interface IsUploadRequestHarness {
  mod: UploadRequestModule;
  state: {
    uploadSpeedRate: number;
    token: UploadTokenLike | undefined;
    tokenLookups: string[];
    tokenMatches: Array<{ token: unknown; candidate: unknown }>;
    missionPassportCalls: Array<{ token: string; name: string; result: unknown }>;
    proxyCalls: Array<{ rate: number }>;
    logErrors: string[];
    maxBytes: number;
  };
}

const uploadHarnessRoots: string[] = [];

function createIsUploadRequestHarness(): IsUploadRequestHarness {
  const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-is-upload-"));
  uploadHarnessRoots.push(moduleRoot);
  const realDist = path.join(process.cwd(), "dist", "ts");
  fs.cpSync(realDist, moduleRoot, { recursive: true });
  const targetSpec = "server/files-api/is-upload-request";
  const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
  fs.rmSync(targetLink);
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);

  const source = String.raw`
const api = {};
var state = {
  uploadSpeedRate: 0,
  token: undefined,
  tokenLookups: [],
  tokenMatches: [],
  missionPassportCalls: [],
  proxyCalls: [],
  logErrors: [],
  maxBytes: 100
};
api.state = state;
api.configureGlobalConfig = function (value) {
  state.uploadSpeedRate = value;
};
export default api;
`;
  const mocks: Record<string, string> = {
    "platform/global-config": String.raw`
import isUpload from "../shared/is-upload-state.js";
const api = {};
api.globalConfiguration = {};
Object.defineProperty(api.globalConfiguration, "config", {
  get: function () { return { uploadSpeedRate: isUpload.state.uploadSpeedRate }; }
});
export default api;
`,
    "platform/log4js-max-log": String.raw`
import isUpload from "../shared/is-upload-state.js";
const api = {};
var logger = {
  info: function () {},
  warn: function () {},
  error: function (message) { isUpload.state.logErrors.push(String(message)); }
};
api.default = logger;
export default api;
`,
    "security/max-active-missions": String.raw`
import isUpload from "../shared/is-upload-state.js";
const api = {};
api.MissionPassport = function () {
  return {
    getMission: function (token, name) {
      var result = false;
      isUpload.state.missionPassportCalls.push({ token: token, name: name, result: result });
      return result;
    }
  };
};
export default api;
`,
    "files/upload/upload-manager": String.raw`
import isUpload from "../../shared/is-upload-state.js";
const api = {};
var tokenMap = {
  get: function (token) {
    isUpload.state.tokenLookups.push(String(token));
    return isUpload.state.token;
  }
};
api.default = tokenMap;
api.matchesUploadToken = function (token, candidate) {
  isUpload.state.tokenMatches.push({ token: token, candidate: candidate });
  return token && token.stopToken !== undefined ? String(token.stopToken) === String(candidate) : false;
};
export default api;
`,
    "files/upload/max-upload-bytes": String.raw`
import isUpload from "../../shared/is-upload-state.js";
const api = {};
Object.defineProperty(api, "MAX_UPLOAD_PIECE_REQUEST_BYTES", {
  enumerable: true,
  get: function () { return isUpload.state.maxBytes; }
});
export default api;
`,
    "files/download/throttle-transform-proxy": String.raw`
import isUpload from "../../shared/is-upload-state.js";
const api = {};
api.proxyIncomingMessage = function (stream, rate) {
  isUpload.state.proxyCalls.push({ rate: rate });
  return stream;
};
export default api;
`,
    "shared/is-upload-state": source,
  };
  for (const [spec, contents] of Object.entries(mocks)) {
    const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents, "utf8");
  }
  const localRequire = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
  const stateAccess = localRequire("shared/is-upload-state") as {
    state: IsUploadRequestHarness["state"] & { configureGlobalConfig?: (value: number) => void };
  };
  const mod = localRequire(targetSpec) as UploadRequestModule;
  return { mod, state: stateAccess.state };
}

describe("覆盖率补充：server/files-api/is-upload-request", () => {
  const harness = createIsUploadRequestHarness();
  const mod = harness.mod;
  const state = harness.state;
  const globalConfiguration = {
    config: {
      get uploadSpeedRate(): number {
        return state.uploadSpeedRate;
      },
    },
  };
  const uploadManager = {
    get(token: string): unknown {
      state.tokenLookups.push(String(token));
      return state.token;
    },
  };

  afterEach(() => {
    state.token = undefined;
    state.tokenLookups.length = 0;
    state.tokenMatches.length = 0;
    state.missionPassportCalls.length = 0;
    state.proxyCalls.length = 0;
    state.logErrors.length = 0;
    state.uploadSpeedRate = 0;
    state.maxBytes = 100;
    mod.configureTransferServices({ globalConfiguration, uploadManager });
  });

  function context(
    headers?: Record<string, string | string[] | undefined>,
    url = "/api/upload/token-x"
  ): UploadRequestContext {
    return {
      url,
      origin: "http://127.0.0.1:11522",
      request: headers === undefined ? { headers: {} } : { headers },
      req: Readable.from([]),
    };
  }

  it("识别 multipart 字符串/数组/缺失 content-type", () => {
    expect(mod.isUploadRequest(context({ "content-type": "multipart/form-data; boundary=x" }))).toBe(true);
    expect(mod.isUploadRequest(context({ "content-type": ["multipart/form-data", "boundary=x"] }))).toBe(true);
    expect(mod.isUploadRequest(context({ "content-type": "application/json" }))).toBe(false);
    expect(mod.isUploadRequest(context())).toBe(false);
    expect(mod.isUploadRequest({ url: "/x", origin: "http://localhost", req: Readable.from([]) })).toBe(false);
  });

  it("multipart 未带 token 且 mission 未命中时拒绝并记录错误", async () => {
    const next = async (): Promise<string> => "ok";
    await expect(
      mod.uploadFileCheckMiddleware(context({ "content-type": "multipart/form-data" }, "/api/upload/not-a-token"), next)
    ).rejects.toThrow("Access denied: Invalid multipart request!");
    expect(state.missionPassportCalls).toEqual([{ token: "not-a-token", name: "upload", result: false }]);
    expect(state.logErrors).toHaveLength(1);
    expect(state.logErrors[0]).toContain("Invalid multipart request");
  });

  it("已登记 token 时校验 uploadToken、Content-Length 与大小上限", async () => {
    const token = { stopToken: "secret" };
    state.token = token;
    const next = async (): Promise<string> => "ok";

    await expect(
      mod.uploadFileCheckMiddleware(
        context({ "content-type": "multipart/form-data" }, "/api/upload/token-1?uploadToken=wrong"),
        next
      )
    ).rejects.toThrow("Access denied: Invalid multipart request!");
    expect(state.tokenMatches).toEqual([{ token, candidate: "wrong" }]);

    await expect(
      mod.uploadFileCheckMiddleware(
        context({ "content-type": "multipart/form-data" }, "/api/upload/token-1?uploadToken=secret"),
        next
      )
    ).rejects.toThrow("Access denied: Upload piece Content-Length is required");

    await expect(
      mod.uploadFileCheckMiddleware(
        context(
          { "content-type": "multipart/form-data", "content-length": "abc" },
          "/api/upload/token-1?uploadToken=secret"
        ),
        next
      )
    ).rejects.toThrow("Access denied: Upload piece request size limit exceeded");

    await expect(
      mod.uploadFileCheckMiddleware(
        context(
          { "content-type": "multipart/form-data", "content-length": "-1" },
          "/api/upload/token-1?uploadToken=secret"
        ),
        next
      )
    ).rejects.toThrow("Access denied: Upload piece request size limit exceeded");

    state.maxBytes = 10;
    await expect(
      mod.uploadFileCheckMiddleware(
        context(
          { "content-type": "multipart/form-data", "content-length": "11" },
          "/api/upload/token-1?uploadToken=secret"
        ),
        next
      )
    ).rejects.toThrow("Access denied: Upload piece request size limit exceeded");

    await expect(
      mod.uploadFileCheckMiddleware(
        context(
          { "content-type": "multipart/form-data", "content-length": ["5"] },
          "/api/upload/token-1?uploadToken=secret"
        ),
        next
      )
    ).resolves.toBe("ok");
  });

  it("token 查询命中但 token 记录缺少 stopToken 时拒绝；mission 命中时放行", async () => {
    state.token = {};
    const next = async (): Promise<string> => "ok";
    await expect(
      mod.uploadFileCheckMiddleware(
        context({ "content-type": "multipart/form-data" }, "/api/upload/token-1?uploadToken="),
        next
      )
    ).rejects.toThrow("Access denied: Invalid multipart request!");

    state.token = undefined;
    const calls: Array<{ token: string; name: string; result: unknown }> = [];
    mod.configureTransferServices({
      globalConfiguration,
      uploadManager,
      missionPassport: {
        getMission(token: string, name: string): unknown {
          calls.push({ token, name, result: true });
          return true;
        },
      },
    });
    await expect(
      mod.uploadFileCheckMiddleware(
        context({ "content-type": "multipart/form-data" }, "/api/upload/mission-token"),
        next
      )
    ).resolves.toBe("ok");
    expect(calls).toEqual([{ token: "mission-token", name: "upload", result: true }]);
  });

  it("非 multipart 跳过鉴权，中间件异常记录非对象错误信息", async () => {
    const next = async (): Promise<string> => "ok";
    await expect(mod.uploadFileCheckMiddleware(context({ "content-type": "application/json" }), next)).resolves.toBe(
      "ok"
    );
    await expect(
      mod.uploadFileCheckMiddleware(context({ "content-type": "application/json" }), async () => {
        throw "plain-failure";
      })
    ).rejects.toBe("plain-failure");
    expect(state.logErrors.some((entry) => entry.endsWith("uploadFileCheckMiddleware error: "))).toBe(true);
  });

  it("限速中间件在 rate>0 且 multipart 时包装请求流", async () => {
    const next = async (): Promise<string> => "ok";
    const plain = context({ "content-type": "application/json" });
    const originalPlain = plain.req;
    await expect(mod.uploadSpeedLimitMiddleware(plain, next)).resolves.toBe("ok");
    expect(plain.req).toBe(originalPlain);
    expect(state.proxyCalls).toEqual([]);

    const uploadAtZero = context({ "content-type": "multipart/form-data" });
    const originalAtZero = uploadAtZero.req;
    await expect(mod.uploadSpeedLimitMiddleware(uploadAtZero, next)).resolves.toBe("ok");
    expect(uploadAtZero.req).toBe(originalAtZero);
    expect(state.proxyCalls).toEqual([]);

    state.uploadSpeedRate = 1024;
    const upload = context({ "content-type": "multipart/form-data" });
    const original = upload.req;
    await expect(mod.uploadSpeedLimitMiddleware(upload, next)).resolves.toBe("ok");
    expect(upload.req).toBe(original);
    expect(state.proxyCalls).toEqual([{ rate: 1024 }]);
  });
});

afterAll(() => {
  for (const root of uploadHarnessRoots) fs.rmSync(root, { recursive: true, force: true });
});
