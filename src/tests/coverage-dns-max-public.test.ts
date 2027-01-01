/**
 * 覆盖率补充：files/download/dns-max-public 的限制、重定向与内容长度分支。
 *
 * axios 通过 require.cache 替换为内存响应队列；DNS 校验模块使用独立模块根目录替身，
 * 不发起任何真实网络请求。流限制使用真实 stream.PassThrough。
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import axiosModule from "axios";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PassThrough } from "node:stream";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const realDist = path.join(process.cwd(), "dist", "ts");
const targetSpec = "files/download/dns-max-public";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-dns-max-public-"));

const targetFile = path.join(root, ...targetSpec.split("/")) + ".js";
fs.mkdirSync(path.dirname(targetFile), { recursive: true });
fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetFile);

function writeModule(spec: string, source: string): void {
  const file = path.join(root, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

writeModule(
  "shared/type-guards",
  String.raw`
export default {
  asString: function (value) { return typeof value === "string" ? value : undefined; },
  asUnknownArray: function (value) { return Array.isArray(value) ? value : []; },
  asAgentOptions: function (lookup) { return { lookup: lookup }; },
  asSignals: function (value) { return value; }
};
`
);
writeModule(
  "shared/app-error",
  String.raw`
class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export default { AppError: AppError };
`
);
writeModule(
  "security/url-dns",
  String.raw`
const state = { urls: [], resolvers: [], lookups: [] };
export default {
  state: state,
  createSafeDnsResolver: function () {
    var resolver = {};
    state.resolvers.push(resolver);
    return resolver;
  },
  createSafeLookup: function (resolver) {
    state.lookups.push(resolver);
    return function () {};
  },
  assertSafeRemoteUrl: async function (urlInput, resolver) {
    state.urls.push({ urlInput: urlInput, resolver: resolver });
    if (String(urlInput).includes("blocked.example")) {
      throw new Error("blocked remote url");
    }
    return new URL(urlInput);
  }
};
`
);

interface FakeAxiosResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  data: PassThrough;
}

type FakeAxiosHandler = (config: Record<string, unknown>) => FakeAxiosResponse | Promise<FakeAxiosResponse>;
interface AxiosState {
  calls: Array<Record<string, unknown>>;
  handler: FakeAxiosHandler | null;
}
const axiosState: AxiosState = { calls: [], handler: null };
const fakeAxios = async (config: Record<string, unknown>): Promise<FakeAxiosResponse> => {
  axiosState.calls.push(config);
  if (!axiosState.handler) throw new Error("no axios handler configured");
  return await axiosState.handler(config);
};

const axiosRequestSpy = vi
  .spyOn(axiosModule, "request")
  .mockImplementation(fakeAxios as unknown as typeof axiosModule.request);

const req = runtime.createIsolatedTestLoader({ entry: targetSpec }, root);

interface DnsModule {
  openPublicDownloadStream(
    url: string,
    options?: {
      maxBytes?: number;
      timeoutMs?: number;
      signal?: AbortSignal;
      headers?: Record<string, unknown>;
    },
    httpClient?: unknown
  ): Promise<FakeAxiosResponse>;
}
interface UrlDnsMock {
  state: {
    urls: Array<{ urlInput: string; resolver: unknown }>;
    resolvers: unknown[];
    lookups: unknown[];
  };
}

const target = req(targetSpec) as DnsModule;
const rawOpenPublicDownloadStream = target.openPublicDownloadStream;
target.openPublicDownloadStream = (url, options) => rawOpenPublicDownloadStream(url, options, axiosModule);
const urlDns = req("security/url-dns") as UrlDnsMock;

afterAll(() => {
  axiosRequestSpy.mockRestore();
  fs.rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
  axiosState.calls.length = 0;
  axiosState.handler = null;
  urlDns.state.urls.length = 0;
  urlDns.state.resolvers.length = 0;
  urlDns.state.lookups.length = 0;
});

function makeResponse(
  status: number,
  headers: Record<string, string | string[] | undefined> = {},
  data: PassThrough = new PassThrough()
): FakeAxiosResponse {
  return { status, headers, data };
}

function queueResponses(...responses: FakeAxiosResponse[]): void {
  axiosState.handler = () => {
    const next = responses.shift();
    if (!next) throw new Error("response queue exhausted");
    return next;
  };
}

describe("覆盖率补充：dns-max-public 选项与响应体限制", () => {
  it("校验 maxBytes 与 timeout 选项边界", async () => {
    await expect(target.openPublicDownloadStream("https://example.test/file", { maxBytes: 0 })).rejects.toThrow(
      /Invalid public download response byte limit/
    );
    await expect(target.openPublicDownloadStream("https://example.test/file", { maxBytes: 1.5 })).rejects.toThrow(
      /Invalid public download response byte limit/
    );
    await expect(target.openPublicDownloadStream("https://example.test/file", { timeoutMs: 999 })).rejects.toThrow(
      /Invalid public download timeout/
    );
    await expect(target.openPublicDownloadStream("https://example.test/file", { timeoutMs: 600001 })).rejects.toThrow(
      /Invalid public download timeout/
    );
    await expect(target.openPublicDownloadStream("https://example.test/file", { timeoutMs: 1000.5 })).rejects.toThrow(
      /Invalid public download timeout/
    );
  });

  it("覆盖 content-length 缺失、数组、非法与非安全整数", async () => {
    const missing = makeResponse(200, {});
    queueResponses(missing);
    const response = await target.openPublicDownloadStream("https://example.test/file");
    expect(response.status).toBe(200);

    const empty = makeResponse(200, { "content-length": "" });
    queueResponses(empty);
    await target.openPublicDownloadStream("https://example.test/file");

    const arrayHeader = makeResponse(200, { "content-length": ["5"] });
    queueResponses(arrayHeader);
    await target.openPublicDownloadStream("https://example.test/file");

    const invalidSource = new PassThrough();
    queueResponses(makeResponse(200, { "content-length": "abc" }, invalidSource));
    await expect(target.openPublicDownloadStream("https://example.test/file")).rejects.toThrow(
      /Invalid public download content length/
    );
    expect(invalidSource.destroyed).toBe(true);

    const oversizedSource = new PassThrough();
    queueResponses(makeResponse(200, { "content-length": "100" }, oversizedSource));
    await expect(target.openPublicDownloadStream("https://example.test/file", { maxBytes: 10 })).rejects.toThrow(
      /Public download response size limit exceeded/
    );
    expect(oversizedSource.destroyed).toBe(true);

    const unsafeSource = new PassThrough();
    queueResponses(makeResponse(200, { "content-length": "999999999999999999999" }, unsafeSource));
    await expect(target.openPublicDownloadStream("https://example.test/file")).rejects.toThrow(
      /Public download response size limit exceeded/
    );
    expect(unsafeSource.destroyed).toBe(true);
  });

  it("BoundedTransform 处理 Buffer/字符串并拒绝超限数据", async () => {
    const source = new PassThrough();
    queueResponses(makeResponse(200, {}, source));
    const response = await target.openPublicDownloadStream("https://example.test/file", {
      maxBytes: 100,
    });
    const chunks: Buffer[] = [];
    const ended = new Promise<void>((resolve, reject) => {
      response.data.on("data", (chunk: Buffer | string) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.data.on("end", () => resolve());
      response.data.on("error", reject);
    });
    source.write(Buffer.from("abc"));
    source.end("def");
    await ended;
    expect(Buffer.concat(chunks).toString("utf8")).toBe("abcdef");

    const transform = response.data as unknown as {
      _transform(
        chunk: string,
        encoding: BufferEncoding,
        callback: (error?: Error | null, data?: Buffer | string) => void
      ): void;
    };
    await new Promise<void>((resolve, reject) => {
      transform._transform("xyz", "utf8", (error, data) => {
        if (error) reject(error);
        else {
          expect(String(data)).toBe("xyz");
          resolve();
        }
      });
    });

    const limitSource = new PassThrough();
    queueResponses(makeResponse(200, {}, limitSource));
    const limited = await target.openPublicDownloadStream("https://example.test/file", {
      maxBytes: 3,
    });
    const error = await new Promise<Error>((resolve) => {
      limited.data.on("error", (err: Error) => resolve(err));
      limitSource.write(Buffer.alloc(4));
    });
    expect(error.message).toContain("Public download response size limit exceeded");
  });

  it("保留请求头并在重定向后继续请求", async () => {
    const firstSource = new PassThrough();
    const secondResponse = makeResponse(200, {});
    queueResponses(makeResponse(302, { location: ["https://example.test/next"] }, firstSource), secondResponse);
    const response = await target.openPublicDownloadStream("https://example.test/file", {
      headers: { Authorization: "Bearer token", Cookie: "a=b", "X-Keep": "yes" },
    });
    expect(response.status).toBe(200);
    expect(firstSource.destroyed).toBe(true);
    expect(axiosState.calls).toHaveLength(2);
    expect(axiosState.calls[1]?.headers).toEqual({
      Authorization: "Bearer token",
      Cookie: "a=b",
      "X-Keep": "yes",
    });
    expect(axiosState.calls[0]?.url).toBe("https://example.test/file");
    expect(urlDns.state.urls.map((item) => item.urlInput)).toEqual([
      "https://example.test/file",
      "https://example.test/next",
    ]);
  });

  it("跨源重定向剥离敏感请求头", async () => {
    const firstSource = new PassThrough();
    queueResponses(makeResponse(301, { location: "https://other.example/next" }, firstSource), makeResponse(200, {}));
    await target.openPublicDownloadStream("https://example.test/file", {
      headers: {
        authorization: "Bearer token",
        cookie: "a=b",
        "proxy-authorization": "Basic x",
        "X-Keep": "yes",
      },
    });
    expect(firstSource.destroyed).toBe(true);
    expect(axiosState.calls[1]?.headers).toEqual({ "X-Keep": "yes" });
  });

  it("缺 location、空数组 location 与非法目标地址", async () => {
    queueResponses(makeResponse(302, {}));
    await expect(target.openPublicDownloadStream("https://example.test/file")).rejects.toThrow(/is missing location/);

    queueResponses(makeResponse(302, { location: [] }));
    await expect(target.openPublicDownloadStream("https://example.test/file")).rejects.toThrow(/is missing location/);

    queueResponses(makeResponse(302, { location: "https://blocked.example/x" }));
    await expect(target.openPublicDownloadStream("https://example.test/file")).rejects.toThrow(/blocked remote url/);
  });

  it("最多跟随五次重定向并销毁中间的响应流", async () => {
    const sources: PassThrough[] = [];
    axiosState.handler = () => {
      const source = new PassThrough();
      sources.push(source);
      return makeResponse(307, { location: "https://example.test/loop" }, source);
    };
    await expect(target.openPublicDownloadStream("https://example.test/start")).rejects.toThrow(/Too many redirects/);
    expect(axiosState.calls).toHaveLength(6);
    expect(sources).toHaveLength(6);
    expect(sources.every((source) => source.destroyed)).toBe(true);
  });
});
