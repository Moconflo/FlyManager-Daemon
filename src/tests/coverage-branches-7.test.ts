/**
 * 覆盖率补充测试：纯函数/边界/本地文件为主，覆盖各模块分支。
 *
 * 加载方式与 coverage-branches-1 相同（dist/ts 运行时）；只调用公开导出，
 * 不触碰私有状态、不发起真实网络/真实 docker/真实子进程。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { Readable } from "node:stream";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-branches-7-"));
const savedMasterKeyEnv = process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
const savedTlsGroupsEnv = process.env.FLYMANAGER_PQC_TLS_GROUPS;

beforeAll(() => {
  process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = path.join(tmpRoot, "master.key");
  delete process.env.FLYMANAGER_PQC_TLS_GROUPS;
});

afterAll(() => {
  if (savedMasterKeyEnv === undefined) delete process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  else process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = savedMasterKeyEnv;
  if (savedTlsGroupsEnv === undefined) delete process.env.FLYMANAGER_PQC_TLS_GROUPS;
  else process.env.FLYMANAGER_PQC_TLS_GROUPS = savedTlsGroupsEnv;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("覆盖率补充：platform/my-sql 分页/过滤", () => {
  interface PageResult<T> {
    page: number;
    pageSize: number;
    maxPage: number;
    total?: number;
    data: T[];
  }
  interface QueryMap<T> {
    map: Map<unknown, T>;
    select(callback: (item: T) => boolean): T[];
    page(value: T[], page?: number, pageSize?: number): PageResult<T>;
  }
  interface Source<T> {
    data: T[] | Map<unknown, T>;
    selectPage(query: Record<string, string>, page?: number, pageSize?: number): PageResult<T>;
    page(value: T[], page?: number, pageSize?: number): PageResult<T>;
    select(query: unknown): unknown[];
    update(query: unknown, value: unknown): void;
    delete(query: unknown): void;
    insert(value: unknown): void;
  }
  interface PageSource<T> {
    selectPage(query: unknown, page?: number, pageSize?: number): PageResult<T>;
  }
  interface QueryWrapper<T> {
    dataSource: PageSource<T>;
    selectPage(query: unknown, page?: number, pageSize?: number): PageResult<T>;
  }
  interface MySqlModule {
    QueryMapWrapper: new <T>(mapped: Map<unknown, T>) => QueryMap<T>;
    MySqlSource: new <T>(data: T) => Source<T>;
    LocalFileSource: new <T>(data: T[] | Map<unknown, T>) => Source<T>;
    QueryWrapper: new <T>(dataSource: PageSource<T>) => QueryWrapper<T>;
  }
  const mod = api<MySqlModule>("platform/my-sql");

  it("QueryMapWrapper.select 过滤与 page 默认参数", () => {
    const wrapper = new mod.QueryMapWrapper(
      new Map<string, number>([
        ["a", 1],
        ["b", 2],
      ])
    );
    expect(wrapper.select((item) => item % 2 === 0)).toEqual([2]);
    expect(wrapper.select(() => false)).toEqual([]);
    expect(wrapper.page([1, 2, 3])).toEqual({ page: 1, pageSize: 10, maxPage: 1, data: [1, 2, 3] });
    expect(wrapper.page([1, 2, 3], 2, 2)).toEqual({ page: 2, pageSize: 2, maxPage: 2, data: [3] });
    expect(wrapper.page([1, 2], 1, 0)).toEqual({ page: 1, pageSize: 0, maxPage: 0, data: [] });
  });

  it("LocalFileSource 支持数组/Map 与精确/通配查询", () => {
    const rows = [
      { name: "alpha", kind: "a" },
      { name: "beta", kind: "b" },
    ];
    const local = new mod.LocalFileSource(rows);
    expect(local.selectPage({})).toEqual({ page: 1, pageSize: 10, maxPage: 1, total: 2, data: rows });
    expect(local.selectPage({ name: "%lp%" }).data).toEqual([rows[0]]);
    expect(local.selectPage({ name: "%zzz%" }).data).toEqual([]);
    expect(local.selectPage({ name: "beta" }).data).toEqual([rows[1]]);
    expect(local.selectPage({ name: "beta", kind: "a" }).data).toEqual([]);
    const numeric = new mod.LocalFileSource([1, 2, 3]);
    expect(numeric.page([1, 2, 3], 2, 1)).toEqual({ page: 2, pageSize: 1, maxPage: 3, total: 3, data: [2] });
    const mapped = new mod.LocalFileSource(new Map<string, { name: string }>([["k", { name: "mapped" }]]));
    expect(mapped.selectPage({}).data).toEqual([{ name: "mapped" }]);
    expect(local.select({})).toEqual([]);
    local.update({}, {});
    local.delete({});
    local.insert({});
  });

  it("MySqlSource 与 QueryWrapper 委托", () => {
    const mysql = new mod.MySqlSource("data");
    expect(mysql.data).toBe("data");
    expect(mysql.selectPage({}, 2, 3)).toEqual({ page: 2, pageSize: 3, maxPage: 0, total: 0, data: [] });
    expect(mysql.select({})).toEqual([]);
    mysql.update({}, {});
    mysql.delete({});
    mysql.insert({});
    const local = new mod.LocalFileSource([{ name: "x" }]);
    const wrapped = new mod.QueryWrapper(local);
    expect(wrapped.selectPage({}, 1, 5).data).toEqual([{ name: "x" }]);
    expect(wrapped.selectPage({})).toEqual({ page: 1, pageSize: 10, maxPage: 1, total: 1, data: [{ name: "x" }] });
  });
});

describe("覆盖率补充：security/url-dns 安全 URL/DNS 解析", () => {
  interface DnsAddress {
    address: string;
    family: number;
  }
  type DnsResolver = (hostname: string, family?: number) => Promise<DnsAddress[]>;
  interface UrlDnsModule {
    UnsafeUrlError: new (message?: string) => Error & { code: string };
    isPublicIpAddress(address: string): boolean;
    assertSafeRemoteUrlFormat(value: string): URL;
    createSafeDnsResolver(
      lookup?: (hostname: string, options: Record<string, unknown>) => Promise<DnsAddress[]>,
      options?: { ttlMs?: unknown; maxEntries?: unknown; now?: () => number }
    ): DnsResolver;
    assertSafeRemoteUrl(url: string, resolver?: DnsResolver): Promise<URL>;
    createSafeLookup(
      resolver?: DnsResolver
    ): (
      hostname: string,
      options: { family?: unknown; all?: boolean },
      callback: (err: Error | null, address?: string | DnsAddress[], family?: number) => void
    ) => void;
    getUnsafeUrlError(error: unknown): (Error & { code: string }) | null;
    isUnsafeUrlError(error: unknown): boolean;
    checkSafeUrl(url: string, resolver?: DnsResolver): Promise<boolean>;
    SAFE_DNS_CACHE_TTL_MS: number;
    MAX_SAFE_DNS_CACHE_ENTRIES: number;
  }
  const mod = api<UrlDnsModule>("security/url-dns");

  it("isPublicIpAddress 公网/私网/映射地址分支", () => {
    for (const address of ["8.8.8.8", "8.8.8.8.", "[8.8.8.8]", "2001:4860:4860::8888", "2606:4700:4700::1111"]) {
      expect(mod.isPublicIpAddress(address)).toBe(true);
    }
    for (const address of [
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.1.1",
      "172.16.0.1",
      "192.0.2.1",
      "192.88.99.1",
      "192.168.1.1",
      "198.18.0.1",
      "198.51.100.1",
      "203.0.113.1",
      "224.0.0.1",
      "240.0.0.1",
      "::1",
      "::ffff:8.8.8.8",
      "64:ff9b::1",
      "fc00::1",
      "fe80::1",
      "fec0::1",
      "ff00::1",
      "not-an-ip",
      "",
    ]) {
      expect(mod.isPublicIpAddress(address)).toBe(false);
    }
  });

  it("assertSafeRemoteUrlFormat 协议/主机名/URL 分支", () => {
    const ok = mod.assertSafeRemoteUrlFormat("https://example.com/a?b=1");
    expect(ok.hostname).toBe("example.com");
    expect(mod.assertSafeRemoteUrlFormat("http://example.com.").hostname).toBe("example.com.");
    expect(mod.assertSafeRemoteUrlFormat("http://[2001:4860:4860::8888]/").hostname).toBe("[2001:4860:4860::8888]");
    for (const bad of [
      "not a url",
      "ftp://example.com",
      "http://localhost",
      "http://foo.localhost",
      "http://foo.local",
      "http://foo",
      "http://.",
      "http://127.0.0.1",
      "http://[::1]",
      "http://[::ffff:8.8.8.8]",
    ]) {
      expect(() => mod.assertSafeRemoteUrlFormat(bad)).toThrow();
    }
    try {
      mod.assertSafeRemoteUrlFormat("ftp://example.com");
      throw new Error("expected unsafe url error");
    } catch (err) {
      expect(err).toBeInstanceOf(mod.UnsafeUrlError);
      expect((err as { code?: string }).code).toBe("ERR_UNSAFE_REMOTE_URL");
    }
  });

  it("createSafeDnsResolver 字面量地址/缓存/过期/淘汰/解析失败", async () => {
    let calls = 0;
    let now = 1000;
    const lookup = async (hostname: string, options: Record<string, unknown>): Promise<DnsAddress[]> => {
      calls += 1;
      expect(options).toMatchObject({ all: true, family: 0, order: "verbatim" });
      if (hostname === "empty.example") return [];
      if (hostname === "private.example") return [{ address: "10.0.0.1", family: 4 }];
      if (hostname === "mixed.example") {
        return [
          { address: "8.8.8.8", family: 4 },
          { address: "2606:4700:4700::1111", family: 6 },
        ];
      }
      if (hostname === "v6only.example") return [{ address: "2606:4700:4700::1111", family: 6 }];
      return [{ address: "8.8.8.8", family: 4 }];
    };
    const resolver = mod.createSafeDnsResolver(lookup, { ttlMs: 1000, maxEntries: 2, now: () => now });
    await expect(resolver("8.8.8.8")).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    await expect(resolver("10.0.0.1")).rejects.toThrow('IP address "10.0.0.1" is not allowed');
    await expect(resolver("")).rejects.toThrow("URL hostname is empty");
    await expect(resolver("localhost")).rejects.toThrow("is not allowed");
    await expect(resolver("example.com")).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    const before = calls;
    await expect(resolver("example.com")).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    expect(calls).toBe(before);
    now = 2001;
    await expect(resolver("example.com")).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    expect(calls).toBe(before + 1);
    now += 1000;
    await expect(resolver("example.com")).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    expect(calls).toBe(before + 2);
    await expect(resolver("empty.example")).rejects.toThrow("did not resolve to any address");
    await expect(resolver("private.example")).rejects.toThrow("resolved to non-public address");
    await expect(resolver("mixed.example", 4)).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    await expect(resolver("mixed.example", 4)).resolves.toEqual([{ address: "8.8.8.8", family: 4 }]);
    await expect(resolver("mixed.example", 6)).resolves.toEqual([{ address: "2606:4700:4700::1111", family: 6 }]);
    await expect(resolver("v6only.example", 4)).rejects.toThrow("did not resolve for IPv4");
    await expect(resolver("v6only.example", "IPv4" as unknown as number)).rejects.toThrow("did not resolve for IPv4");
    await expect(resolver("v6only.example", "IPv6" as unknown as number)).resolves.toHaveLength(1);
    await expect(resolver("v6only.example", 5)).resolves.toHaveLength(1);
    await expect(resolver("v6only.example", "bogus" as unknown as number)).resolves.toHaveLength(1);
    // maxEntries=2 时第三个主机名会淘汰最旧缓存。
    now += 1000;
    await resolver("one.example");
    now += 1000;
    await resolver("two.example");
    const beforeEvict = calls;
    await resolver("one.example");
    expect(calls).toBe(beforeEvict + 1);
    // ttlMs/maxEntries 非法时走默认值。
    const defaults = mod.createSafeDnsResolver(lookup, { ttlMs: "bad", maxEntries: -1 });
    await expect(defaults("defaults.example")).resolves.toHaveLength(1);
  });

  it("createSafeDnsResolver 并发请求共享 Promise 与失败后清理", async () => {
    let release: ((value: DnsAddress[]) => void) | undefined;
    let calls = 0;
    const lookup = (): Promise<DnsAddress[]> => {
      calls += 1;
      return new Promise<DnsAddress[]>((resolve) => {
        release = resolve;
      });
    };
    const resolver = mod.createSafeDnsResolver(lookup, { ttlMs: 10000 });
    const first = resolver("slow.example");
    const second = resolver("slow.example");
    expect(calls).toBe(1);
    release?.([{ address: "8.8.8.8", family: 4 }]);
    await expect(first).resolves.toHaveLength(1);
    await expect(second).resolves.toHaveLength(1);

    let failing = true;
    const flaky = mod.createSafeDnsResolver(
      async () => {
        if (failing) throw new Error("lookup failed");
        return [{ address: "8.8.8.8", family: 4 }];
      },
      { ttlMs: 10000 }
    );
    await expect(flaky("flaky.example")).rejects.toThrow("lookup failed");
    failing = false;
    await expect(flaky("flaky.example")).resolves.toHaveLength(1);
  });

  it("assertSafeRemoteUrl / checkSafeUrl 与 createSafeLookup 回调", async () => {
    const seen: string[] = [];
    const resolver: DnsResolver = async (hostname) => {
      seen.push(hostname);
      return [{ address: "8.8.8.8", family: 4 }];
    };
    await expect(mod.assertSafeRemoteUrl("https://example.com/x", resolver)).resolves.toBeInstanceOf(URL);
    expect(seen[0]).toBe("example.com");
    await expect(mod.checkSafeUrl("https://example.com", resolver)).resolves.toBe(true);
    await expect(mod.checkSafeUrl("ftp://example.com", resolver)).resolves.toBe(false);
    await expect(
      mod.checkSafeUrl("https://example.com", async () => {
        throw new Error("resolve failed");
      })
    ).resolves.toBe(false);

    const lookup = mod.createSafeLookup(resolver);
    const allResult = await new Promise<{
      err: Error | null;
      address: string | DnsAddress[] | undefined;
      family: number | undefined;
    }>((resolve) => {
      lookup("example.com", { all: true, family: "IPv6" }, (err, address, family) => resolve({ err, address, family }));
    });
    expect(allResult.err).toBeNull();
    expect(allResult.address).toEqual([{ address: "8.8.8.8", family: 4 }]);
    expect(allResult.family).toBeUndefined();
    const oneResult = await new Promise<{
      err: Error | null;
      address: string | DnsAddress[] | undefined;
      family: number | undefined;
    }>((resolve) => {
      lookup("example.com", { all: false, family: "IPv4" }, (err, address, family) =>
        resolve({ err, address, family })
      );
    });
    expect(oneResult.address).toBe("8.8.8.8");
    expect(oneResult.family).toBe(4);
    const defaultResult = await new Promise<{
      err: Error | null;
      address: string | DnsAddress[] | undefined;
      family: number | undefined;
    }>((resolve) => {
      lookup("example.com", {}, (err, address, family) => resolve({ err, address, family }));
    });
    expect(defaultResult.address).toBe("8.8.8.8");
    const undefinedOptions = await new Promise<{
      err: Error | null;
      address: string | DnsAddress[] | undefined;
      family: number | undefined;
    }>((resolve) => {
      lookup("example.com", undefined as unknown as { family?: unknown; all?: boolean }, (err, address, family) =>
        resolve({ err, address, family })
      );
    });
    expect(undefinedOptions.address).toBe("8.8.8.8");

    const failingLookup = mod.createSafeLookup(async () => {
      throw new Error("boom");
    });
    const failed = await new Promise<{
      err: Error | null;
      address: string | DnsAddress[] | undefined;
      family: number | undefined;
    }>((resolve) => {
      failingLookup("example.com", { all: true }, (err, address, family) => resolve({ err, address, family }));
    });
    expect(failed.err?.message).toBe("boom");
    expect(failed.address).toBeUndefined();
  });

  it("getUnsafeUrlError 原因链与 isUnsafeUrlError", () => {
    const direct = new mod.UnsafeUrlError("bad");
    expect(mod.getUnsafeUrlError(direct)).toBe(direct);
    expect(mod.isUnsafeUrlError(direct)).toBe(true);
    const wrapped = new Error("outer", { cause: new Error("mid", { cause: direct }) });
    expect(mod.getUnsafeUrlError(wrapped)).toBe(direct);
    expect(mod.isUnsafeUrlError(wrapped)).toBe(true);
    let deep: Error = direct;
    for (let index = 0; index < 9; index += 1) deep = new Error("layer", { cause: deep });
    expect(mod.getUnsafeUrlError(deep)).toBeNull();
    expect(mod.isUnsafeUrlError("plain")).toBe(false);
    expect(mod.isUnsafeUrlError({ cause: direct })).toBe(true);
    expect(mod.isUnsafeUrlError(null)).toBe(false);
    expect(mod.isUnsafeUrlError({})).toBe(false);
    expect(mod.isUnsafeUrlError(undefined)).toBe(false);
  });
});

describe("覆盖率补充：security/pqc-crypto 本地密钥/封装", () => {
  interface PqcStatus {
    node: string;
    openssl: string;
    mlKem: boolean;
    mlDsa: boolean;
    slhDsa: boolean;
    hybridTls: boolean;
    tlsGroups: string;
    fallback: boolean;
  }
  interface HybridKeyPair {
    publicKey: { x25519: string; mlkem: string };
    privateKey: { x25519: string; mlkem: string };
  }
  interface SigningKeyPair {
    algorithm: string;
    publicKey: string;
    privateKey: string;
  }
  interface PqcModule {
    PQ_TLS_GROUPS: string;
    CLASSIC_TLS_GROUPS: string;
    SEALED_PREFIX: string;
    getPqcStatus(): PqcStatus;
    getTlsEcdhCurve(): string;
    applyTlsGroups(options: Record<string, unknown>): Record<string, unknown>;
    applyTlsGroupsToGlobalAgent(
      httpsModule: { globalAgent?: { options?: Record<string, unknown> } } | null | undefined
    ): void;
    getMasterKeyPath(): string;
    getMasterKey(keyPath?: string, createIfMissing?: boolean): Buffer;
    seal(value: string | null | undefined, aad?: unknown): string | null | undefined;
    open(value: string | null | undefined, aad?: unknown): string | null | undefined;
    sealWithKeyFile(keyFile: string, value: string, aad?: unknown): string;
    openWithKeyFile(keyFile: string, value: string | null | undefined, aad?: unknown): string | null | undefined;
    isSealed(value: unknown): boolean;
    sealField(value: string | null | undefined, aad?: unknown): string | null | undefined;
    openField(value: string | null | undefined, aad?: unknown): string | null | undefined;
    generateHybridKeyPair(): HybridKeyPair;
    exportHybridPublicKey(keyPair: { publicKey: { x25519: string; mlkem: string } }): string;
    exportHybridPrivateKey(keyPair: { privateKey: { x25519: string; mlkem: string } }): string;
    hybridEncapsulate(value: unknown): { ciphertext: string; sharedKey: Buffer };
    hybridDecapsulate(privateKey: unknown, ciphertext: unknown): Buffer;
    getSigningAlgorithm(): string;
    generateSigningKeyPair(): SigningKeyPair;
    sign(data: string | Buffer, privateKey: unknown): string;
    verify(data: string | Buffer, publicKey: unknown, signature: unknown): boolean;
  }
  const mod = api<PqcModule>("security/pqc-crypto");

  it("能力探测与 TLS 组策略分支", () => {
    const status = mod.getPqcStatus();
    expect(typeof status.node).toBe("string");
    expect(typeof status.openssl).toBe("string");
    expect(status.hybridTls).toBe(!status.fallback);
    expect(status.tlsGroups).toBe(mod.getTlsEcdhCurve());
    expect(status.mlKem).toBe(true);
    expect(status.mlDsa).toBe(true);
    expect(status.slhDsa).toBe(true);
    expect(mod.getTlsEcdhCurve()).toBe(mod.PQ_TLS_GROUPS + ":" + mod.CLASSIC_TLS_GROUPS);
    process.env.FLYMANAGER_PQC_TLS_GROUPS = "off";
    expect(mod.getTlsEcdhCurve()).toBe(mod.CLASSIC_TLS_GROUPS);
    process.env.FLYMANAGER_PQC_TLS_GROUPS = "CLASSIC";
    expect(mod.getTlsEcdhCurve()).toBe(mod.CLASSIC_TLS_GROUPS);
    process.env.FLYMANAGER_PQC_TLS_GROUPS = "X25519:secp256r1";
    expect(mod.getTlsEcdhCurve()).toBe("X25519:secp256r1");
    expect(mod.getPqcStatus().tlsGroups).toBe("X25519:secp256r1");
    process.env.FLYMANAGER_PQC_TLS_GROUPS = "  ";
    expect(mod.getTlsEcdhCurve()).toBe(mod.PQ_TLS_GROUPS + ":" + mod.CLASSIC_TLS_GROUPS);
    delete process.env.FLYMANAGER_PQC_TLS_GROUPS;

    expect(mod.applyTlsGroups({})).toMatchObject({ ecdhCurve: mod.getTlsEcdhCurve() });
    expect(mod.applyTlsGroups({ ecdhCurve: "X25519" }).ecdhCurve).toBe("X25519");
    expect(mod.applyTlsGroups({ ecdhCurve: "" }).ecdhCurve).toBe(mod.getTlsEcdhCurve());
    expect(mod.applyTlsGroups(undefined as unknown as Record<string, unknown>).ecdhCurve).toBe(mod.getTlsEcdhCurve());
    const agent: { globalAgent?: { options?: Record<string, unknown> } } = { globalAgent: { options: {} } };
    mod.applyTlsGroupsToGlobalAgent(agent);
    expect(agent.globalAgent?.options?.ecdhCurve).toBe(mod.getTlsEcdhCurve());
    mod.applyTlsGroupsToGlobalAgent({ globalAgent: {} });
    mod.applyTlsGroupsToGlobalAgent({});
    mod.applyTlsGroupsToGlobalAgent(null);
    mod.applyTlsGroupsToGlobalAgent(undefined);
    const throwing: { globalAgent?: { options?: Record<string, unknown> } } = { globalAgent: {} };
    Object.defineProperty(throwing.globalAgent!, "options", {
      get() {
        throw new Error("boom");
      },
    });
    expect(() => mod.applyTlsGroupsToGlobalAgent(throwing)).not.toThrow();
  });

  it("密钥路径/主密钥读取与缺失 fail-closed", () => {
    expect(mod.getMasterKeyPath()).toBe(process.env.FLYMANAGER_PQC_MASTER_KEY_FILE);
    const saved = process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
    delete process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
    try {
      expect(mod.getMasterKeyPath()).toBe(path.resolve(process.cwd(), "data", ".pqc", "master.key"));
    } finally {
      process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = saved;
    }
    const explicitPath = path.join(tmpRoot, "explicit", "nested", "master.key");
    const created = mod.getMasterKey(explicitPath);
    expect(created).toHaveLength(32);
    expect(mod.getMasterKey(explicitPath)).toEqual(created);

    const missingPath = path.join(tmpRoot, "missing", "master.key");
    expect(() => mod.getMasterKey(missingPath, false)).toThrow("PQC master key not found");
    expect(() => mod.getMasterKey(missingPath, false)).toThrow("refusing to create a new one");

    const shortPath = path.join(tmpRoot, "short.key");
    fs.writeFileSync(shortPath, Buffer.from([1, 2, 3]));
    expect(() => mod.getMasterKey(shortPath, false)).toThrow("PQC master key not found");

    const keySealed = mod.sealWithKeyFile(explicitPath, "secret");
    expect(mod.openWithKeyFile(explicitPath, keySealed)).toBe("secret");
  });

  it("seal/open/field 往返与边界分支", () => {
    const sealed = mod.seal("hello", "aad");
    expect(typeof sealed).toBe("string");
    expect(mod.isSealed(sealed)).toBe(true);
    expect(mod.open(sealed, "aad")).toBe("hello");
    expect(() => mod.open(sealed, "wrong-aad")).toThrow();
    expect(() => mod.open(sealed)).toThrow();
    expect(mod.seal(undefined)).toBeUndefined();
    expect(mod.seal(null)).toBeNull();
    expect(mod.seal("")).toBe("");
    expect(mod.open(undefined)).toBeUndefined();
    expect(mod.open(null)).toBeNull();
    expect(mod.open("")).toBe("");
    expect(mod.open("plain")).toBe("plain");
    expect(() => mod.open(mod.SEALED_PREFIX + "a:b")).toThrow("PQC sealed value is malformed");
    expect(() => mod.open(mod.SEALED_PREFIX + "a:b:c:d")).toThrow("PQC sealed value is malformed");
    expect(mod.openWithKeyFile(path.join(tmpRoot, "master.key"), undefined)).toBeUndefined();
    expect(mod.openWithKeyFile(path.join(tmpRoot, "master.key"), null)).toBeNull();
    expect(mod.openWithKeyFile(path.join(tmpRoot, "master.key"), "")).toBe("");
    expect(mod.openWithKeyFile(path.join(tmpRoot, "master.key"), "plain")).toBe("plain");
    expect(mod.isSealed("plain")).toBe(false);
    expect(mod.isSealed(123)).toBe(false);
    expect(mod.isSealed(null)).toBe(false);
    expect(mod.sealField(undefined)).toBeUndefined();
    expect(mod.sealField(null)).toBeNull();
    expect(mod.sealField("")).toBe("");
    const field = mod.sealField("field-secret");
    expect(typeof field).toBe("string");
    expect(mod.openField(field)).toBe("field-secret");
    expect(mod.openField(undefined)).toBeUndefined();
    expect(mod.openField(null)).toBeNull();
    expect(mod.openField("")).toBe("");
    expect(mod.openField("plain")).toBe("plain");
    const missingKeyPath = path.join(tmpRoot, "another-missing.key");
    expect(() => mod.openWithKeyFile(missingKeyPath, sealed)).toThrow("PQC master key not found");
  });

  it("混合 KEM 密钥生成/封装/解封装与格式校验", () => {
    const keyPair = mod.generateHybridKeyPair();
    const publicText = mod.exportHybridPublicKey(keyPair);
    const privateText = mod.exportHybridPrivateKey(keyPair);
    expect(publicText.startsWith("pqc-hybrid-kem-pub-v1:")).toBe(true);
    expect(privateText.startsWith("pqc-hybrid-kem-priv-v1:")).toBe(true);
    const encapsulated = mod.hybridEncapsulate(publicText);
    expect(encapsulated.ciphertext.startsWith("pqc-hybrid-ct-v1:")).toBe(true);
    expect(encapsulated.sharedKey).toHaveLength(32);
    expect(mod.hybridDecapsulate(privateText, encapsulated.ciphertext)).toEqual(encapsulated.sharedKey);

    expect(() => mod.hybridEncapsulate(null)).toThrow("unexpected format");
    expect(() => mod.hybridEncapsulate("bad")).toThrow("unexpected format");
    const encode = (value: unknown): string => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
    expect(() => mod.hybridEncapsulate("pqc-hybrid-kem-pub-v1:" + encode({ v: 2, x25519: "x", mlkem: "m" }))).toThrow(
      "payload is invalid"
    );
    expect(() => mod.hybridEncapsulate("pqc-hybrid-kem-pub-v1:" + encode({ v: 1, x25519: 1, mlkem: "m" }))).toThrow(
      "payload is invalid"
    );
    expect(() => mod.hybridEncapsulate("pqc-hybrid-kem-pub-v1:" + encode({ v: 1, x25519: "x", mlkem: 1 }))).toThrow(
      "payload is invalid"
    );
    expect(() => mod.hybridDecapsulate(publicText, encapsulated.ciphertext)).toThrow("unexpected format");
    expect(() => mod.hybridDecapsulate(privateText, null)).toThrow("unexpected format");
    expect(() => mod.hybridDecapsulate(privateText, "bad")).toThrow("unexpected format");
    expect(() => mod.hybridDecapsulate(privateText, "pqc-hybrid-ct-v1:" + encode({ v: 2 }))).toThrow(
      "ciphertext payload is invalid"
    );
    expect(() =>
      mod.hybridDecapsulate(privateText, "pqc-hybrid-ct-v1:" + encode({ v: 1, x25519: 1, mlkem: "m" }))
    ).toThrow("ciphertext payload is invalid");
    expect(() =>
      mod.hybridDecapsulate(privateText, "pqc-hybrid-ct-v1:" + encode({ v: 1, x25519: "x", mlkem: 1 }))
    ).toThrow("ciphertext payload is invalid");
  });

  it("ML-DSA/Ed25519 签名与校验分支", () => {
    const algorithm = mod.getSigningAlgorithm();
    expect(["ml-dsa-65", "ed25519"]).toContain(algorithm);
    const keyPair = mod.generateSigningKeyPair();
    expect(keyPair.algorithm).toBe(algorithm);
    const signature = mod.sign("message", keyPair.privateKey);
    expect(mod.verify("message", keyPair.publicKey, signature)).toBe(true);
    expect(mod.verify("tampered", keyPair.publicKey, signature)).toBe(false);
    expect(mod.verify("message", keyPair.publicKey, "")).toBe(false);
    expect(mod.verify("message", "not-a-public-key", signature)).toBe(false);
    expect(mod.sign(Buffer.from("buffer"), keyPair.privateKey)).toBeTruthy();
  });
});

describe("覆盖率补充：files/download/dns-max-public 纯函数", () => {
  interface PublicDownloadModule {
    MAX_PUBLIC_DOWNLOAD_RESPONSE_BYTES: number;
    DEFAULT_PUBLIC_DOWNLOAD_TIMEOUT_MS: number;
    isDownloadRedirect(status: number): boolean;
    headersAfterRedirect(headers: Record<string, unknown>, from: URL, to: URL): Record<string, unknown>;
    openPublicDownloadStream(
      url: string,
      options?: {
        maxBytes?: number;
        timeoutMs?: number;
        headers?: Record<string, unknown>;
        [key: string]: unknown;
      }
    ): Promise<unknown>;
  }
  const mod = api<PublicDownloadModule>("files/download/dns-max-public");

  it("重定向状态码与跨源请求头剥离", () => {
    for (const status of [301, 302, 303, 307, 308]) expect(mod.isDownloadRedirect(status)).toBe(true);
    for (const status of [200, 204, 300, 304, 400, 500]) expect(mod.isDownloadRedirect(status)).toBe(false);
    const from = new URL("https://a.example.com/x");
    const same = mod.headersAfterRedirect(
      { authorization: "Bearer a", cookie: "c=1", "x-test": "1" },
      from,
      new URL("https://a.example.com/y")
    );
    expect(same.authorization).toBe("Bearer a");
    const cross = mod.headersAfterRedirect(
      { Authorization: "Bearer a", Cookie: "c=1", "Proxy-Authorization": "p", "X-Test": "1" },
      from,
      new URL("https://b.example.com/y")
    );
    expect(cross).toEqual({ "X-Test": "1" });
  });

  it("下载选项校验在联网前失败", async () => {
    await expect(mod.openPublicDownloadStream("https://example.com", { maxBytes: 0 })).rejects.toThrow(
      "Invalid public download response byte limit"
    );
    await expect(mod.openPublicDownloadStream("https://example.com", { maxBytes: 1.5 })).rejects.toThrow(
      "Invalid public download response byte limit"
    );
    await expect(mod.openPublicDownloadStream("https://example.com", { maxBytes: -1 })).rejects.toThrow(
      "Invalid public download response byte limit"
    );
    await expect(mod.openPublicDownloadStream("https://example.com", { timeoutMs: 999 })).rejects.toThrow(
      "Invalid public download timeout"
    );
    await expect(mod.openPublicDownloadStream("https://example.com", { timeoutMs: 600001 })).rejects.toThrow(
      "Invalid public download timeout"
    );
    await expect(mod.openPublicDownloadStream("https://example.com", { timeoutMs: 1.5 })).rejects.toThrow(
      "Invalid public download timeout"
    );
    await expect(mod.openPublicDownloadStream("not a url")).rejects.toThrow();
    await expect(mod.openPublicDownloadStream("ftp://example.com")).rejects.toThrow();
  });
});

describe("覆盖率补充：files/download/throttle-transform-proxy 范围/代理/发送", () => {
  interface DownloadRange {
    start: number;
    end: number;
  }
  type RangeResult = DownloadRange | { invalid: true };
  interface DownloadContext {
    request?: { headers?: Record<string, string | string[] | undefined> } | undefined;
    status: number;
    set(key: string, value: string): void;
    body?: unknown;
    res?: unknown;
  }
  interface FileHandle {
    close(): Promise<void>;
    createReadStream(options?: { start?: number; end?: number; autoClose?: boolean }): Readable;
  }
  interface ThrottleProxyModule {
    proxyIncomingMessage(stream: Readable, rate: number): Readable;
    resolveDownloadRange(value: unknown, size: number): RangeResult | undefined;
    sendFile(
      ctx: DownloadContext,
      fileName: string,
      fileHandle: FileHandle,
      stat: { size: number },
      lease: unknown,
      onStream?: (source: Readable, piped: Readable) => void,
      onFinish?: (complete: boolean) => void,
      globalConfiguration?: unknown
    ): Promise<void>;
  }
  const mod = api<ThrottleProxyModule>("files/download/throttle-transform-proxy");
  const globalConfig = api<{
    createGlobalConfiguration(): { config: { downloadSpeedRate: number } };
  }>("platform/global-config");
  const globalConfiguration = globalConfig.createGlobalConfiguration();
  const rawSendFile = mod.sendFile;
  mod.sendFile = (ctx, fileName, fileHandle, stat, lease, onStream, onFinish) =>
    rawSendFile(ctx, fileName, fileHandle, stat, lease, onStream, onFinish, globalConfiguration);

  it("resolveDownloadRange 全部边界", () => {
    expect(mod.resolveDownloadRange(null, 10)).toBeUndefined();
    expect(mod.resolveDownloadRange(undefined, 10)).toBeUndefined();
    expect(mod.resolveDownloadRange("", 10)).toBeUndefined();
    expect(mod.resolveDownloadRange("bytes=0-1", Number.NaN)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=0-1", -1)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=0-1", 0)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=abc", 10)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=-", 10)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=-0", 10)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=5-3", 10)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange("bytes=10-", 10)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange(["bytes=0-1", "bytes=2-3"], 10)).toEqual({ start: 0, end: 1 });
    expect(mod.resolveDownloadRange("bytes=0-1", 10)).toEqual({ start: 0, end: 1 });
    expect(mod.resolveDownloadRange("bytes=2-", 10)).toEqual({ start: 2, end: 9 });
    expect(mod.resolveDownloadRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(mod.resolveDownloadRange("bytes=-30", 10)).toEqual({ start: 0, end: 9 });
    expect(mod.resolveDownloadRange("bytes=0-99", 10)).toEqual({ start: 0, end: 9 });
  });

  it("proxyIncomingMessage 限速关闭/代理事件/pipe/unpipe", async () => {
    const source = new PassThrough();
    expect(mod.proxyIncomingMessage(source, 0)).toBe(source);
    expect(mod.proxyIncomingMessage(source, -1)).toBe(source);
    expect(mod.proxyIncomingMessage(source, Number.NaN)).toBe(source);
    const proxy = mod.proxyIncomingMessage(source, 1_000_000);
    expect(proxy).not.toBe(source);
    const chunks: Buffer[] = [];
    expect(proxy.on("data", (chunk: Buffer) => chunks.push(chunk))).toBe(proxy);
    expect(proxy.addListener("close", () => undefined)).toBe(proxy);
    expect(proxy.once("drain", () => undefined)).toBe(proxy);
    expect(proxy.on("drain", () => undefined)).toBe(proxy);
    expect(proxy.on("custom-event", () => undefined)).toBe(proxy);
    expect(typeof proxy.read).toBe("function");
    expect(typeof proxy.readable).toBe("boolean");
    const marked = proxy as unknown as { marker?: number };
    marked.marker = 7;
    expect(marked.marker).toBe(7);
    const dest = new PassThrough();
    expect(proxy.pipe(dest)).toBe(dest);
    source.end("hello");
    await new Promise<void>((resolve) => {
      proxy.once("end", () => resolve());
    });
    expect(Buffer.concat(chunks).toString("utf8")).toBe("hello");
    proxy.unpipe(dest);
  });

  it("sendFile 416/200/206 与响应事件完成回调", async () => {
    const sets: Array<[string, string]> = [];
    const makeCtx = (range?: string, res?: unknown): DownloadContext => ({
      request: range === undefined ? undefined : { headers: { range } },
      status: 0,
      set(key, value) {
        sets.push([key, value]);
      },
      res,
    });
    const closed: number[] = [];
    const streamOptions: Array<{ start?: number; end?: number; autoClose?: boolean } | undefined> = [];
    const source = new PassThrough();
    const handle: FileHandle = {
      async close() {
        closed.push(1);
      },
      createReadStream(options) {
        streamOptions.push(options);
        return source;
      },
    };
    const finished: boolean[] = [];
    const notify = (done: boolean): void => {
      finished.push(done);
    };
    const ctx = makeCtx("bytes=100-200", new EventEmitter());
    await mod.sendFile(ctx, "file name.txt", handle, { size: 5 }, Date.now() + 60000, undefined, notify);
    expect(ctx.status).toBe(416);
    expect(ctx.body).toBe("");
    expect(closed).toHaveLength(1);

    const badCloseCtx = makeCtx("bytes=100-200", new EventEmitter());
    await mod.sendFile(
      badCloseCtx,
      "a.txt",
      {
        async close() {
          throw new Error("close failed");
        },
        createReadStream() {
          return new PassThrough();
        },
      },
      { size: 5 },
      Date.now() + 60000
    );
    expect(badCloseCtx.status).toBe(416);

    sets.length = 0;
    const emitter = new EventEmitter();
    const okCtx = makeCtx(undefined, emitter);
    const seenStreams: Array<[Readable, Readable]> = [];
    await mod.sendFile(
      okCtx,
      "dir/a b.txt",
      handle,
      { size: 5 },
      Date.now() + 60000,
      (read, piped) => seenStreams.push([read, piped]),
      notify
    );
    expect(okCtx.status).toBe(200);
    expect(seenStreams).toHaveLength(1);
    expect(streamOptions.at(-1)?.autoClose).toBe(true);
    emitter.emit("finish");
    emitter.emit("finish");
    expect(finished).toEqual([true]);
    emitter.emit("close");

    sets.length = 0;
    const rangeEmitter = new EventEmitter();
    const rangeCtx = makeCtx("bytes=0-2", rangeEmitter);
    await mod.sendFile(rangeCtx, "b.txt", handle, { size: 5 }, Date.now() + 60000, undefined, notify);
    expect(rangeCtx.status).toBe(206);
    expect(sets).toContainEqual(["Content-Range", "bytes 0-2/5"]);
    expect(sets).toContainEqual(["Content-Length", "3"]);
    rangeEmitter.emit("finish");
    expect(finished.at(-1)).toBe(false);

    sets.length = 0;
    const emptyCtx = makeCtx(undefined, new EventEmitter());
    await mod.sendFile(emptyCtx, "empty.txt", handle, { size: 0 }, Date.now() + 60000);
    expect(emptyCtx.status).toBe(200);
    expect(sets).toContainEqual(["Content-Length", "0"]);
    expect(streamOptions.at(-1)).toEqual({ autoClose: true });

    const noEventsSource = new PassThrough();
    const noEventsCtx = makeCtx(undefined, { once: () => undefined });
    const noEventsFinished: boolean[] = [];
    await mod.sendFile(
      noEventsCtx,
      "c.txt",
      {
        async close() {
          throw new Error("close failed");
        },
        createReadStream() {
          return noEventsSource;
        },
      },
      { size: 5 },
      Date.now() + 60000,
      undefined,
      (complete) => noEventsFinished.push(complete)
    );
    noEventsSource.emit("end");
    noEventsSource.emit("end");
    noEventsSource.emit("close");
    expect(noEventsFinished).toEqual([true]);

    const closeSource = new PassThrough();
    const closeCtx = makeCtx(undefined, undefined);
    const closeFinished: boolean[] = [];
    await mod.sendFile(
      closeCtx,
      "d.txt",
      {
        async close() {
          throw new Error("close failed");
        },
        createReadStream() {
          return closeSource;
        },
      },
      { size: 5 },
      Date.now() + 60000,
      undefined,
      (complete) => closeFinished.push(complete)
    );
    closeSource.emit("close");
    closeSource.emit("end");
    expect(closeFinished).toEqual([]);

    const stringSizeCtx = makeCtx(undefined, new EventEmitter());
    await mod.sendFile(
      stringSizeCtx,
      "e.txt",
      {
        async close() {
          throw new Error("close failed");
        },
        createReadStream() {
          return new PassThrough();
        },
      },
      { size: "5" as unknown as number },
      Date.now() + 60000
    );
    expect(stringSizeCtx.status).toBe(200);
  });

  it("sendFile 限速开启时经 ThrottleTransform 输出", async () => {
    const previousRate = globalConfiguration.config.downloadSpeedRate;
    globalConfiguration.config.downloadSpeedRate = 1024;
    try {
      const emitter = new EventEmitter();
      const ctx: DownloadContext = {
        request: undefined,
        status: 0,
        set() {},
        res: emitter,
      };
      const seen: Array<[Readable, Readable]> = [];
      const source = new PassThrough();
      await mod.sendFile(
        ctx,
        "throttled.txt",
        {
          async close() {},
          createReadStream() {
            return source;
          },
        },
        { size: 5 },
        Date.now() + 60000,
        (read, piped) => seen.push([read, piped])
      );
      expect(ctx.status).toBe(200);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.[0]).toBe(source);
      expect(seen[0]?.[1]).not.toBe(source);
      emitter.emit("finish");
      source.destroy();
    } finally {
      globalConfiguration.config.downloadSpeedRate = previousRate;
    }
  });
});

describe("覆盖率补充：containers/check-name-image 与 build-missing-dependency", () => {
  interface CheckNameImageModule {
    checkDockerName(name: string): boolean;
    checkImage(name: string): Promise<boolean>;
  }
  const mod = api<CheckNameImageModule>("containers/check-name-image");

  it("镜像名 ASCII 校验与无效镜像快速失败", async () => {
    expect(mod.checkDockerName("nginx:latest")).toBe(true);
    expect(mod.checkDockerName("")).toBe(false);
    expect(mod.checkDockerName("镜像")).toBe(false);
    expect(mod.checkDockerName("na\u00efve")).toBe(false);
    await expect(mod.checkImage("镜像")).resolves.toBe(false);
  });

  it("buildMissingDependencyMessage 与运行时工具存在性检查", () => {
    const missing = api<{
      buildMissingDependencyMessage(targetPath: string): string;
      checkDependencies(): void;
    }>("platform/build-missing-dependency");
    expect(missing.buildMissingDependencyMessage("/x/y/lib/pty_linux_x64")).toBe(
      "Required runtime tool is missing: pty_linux_x64"
    );
    expect(missing.buildMissingDependencyMessage("relative/tool")).toBe("Required runtime tool is missing: tool");
    expect(() => missing.checkDependencies()).not.toThrow();
  });
});

describe("覆盖率补充：instances/lifecycle/pidusage-process-info", () => {
  interface ProcessInfoCommand {
    exec(value: unknown): Promise<unknown>;
  }
  const mod = api<{ default: new () => ProcessInfoCommand }>("instances/lifecycle/pidusage-process-info");

  it("无进程 pid 时返回全零信息", async () => {
    const command = new mod.default();
    await expect(command.exec({})).resolves.toEqual({
      cpu: 0,
      memory: 0,
      ppid: 0,
      pid: 0,
      ctime: 0,
      elapsed: 0,
      timestamp: 0,
    });
    await expect(command.exec({ process: {} })).resolves.toEqual({
      cpu: 0,
      memory: 0,
      ppid: 0,
      pid: 0,
      ctime: 0,
      elapsed: 0,
      timestamp: 0,
    });
  });
});

describe("覆盖率补充：shared/safe-remove", () => {
  interface SafeRemoveModule {
    safeRemove(target: string, retries?: number): Promise<void>;
  }
  const mod = api<SafeRemoveModule>("shared/safe-remove");

  it("成功删除/不存在路径/不可重试错误", async () => {
    const target = path.join(tmpRoot, "safe-remove", "file.txt");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, "x");
    await expect(mod.safeRemove(target)).resolves.toBeUndefined();
    expect(fs.existsSync(target)).toBe(false);
    await expect(mod.safeRemove(path.join(tmpRoot, "does-not-exist"))).resolves.toBeUndefined();
    await expect(mod.safeRemove("bad\u0000path", 0)).rejects.toThrow();
    await expect(mod.safeRemove(undefined as unknown as string, 0)).rejects.toThrow();
    await expect(mod.safeRemove(target, -1)).rejects.toBeUndefined();
  });
});
