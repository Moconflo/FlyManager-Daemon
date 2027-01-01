/**
 * 协议/边界确定性模糊测试（离线、可重复）。
 * 覆盖：socket 协议包 parse/stringify、上传大小/分片/续传校验、URL/DNS 格式与私网判定、压缩包扩展名判断。
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick<T>(random: () => number, values: readonly T[]): T {
  return values[Math.floor(random() * values.length)]!;
}
function randomString(random: () => number, length: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-/: \\\"'{}\\\\[]\\n\\t";
  let out = "";
  for (let i = 0; i < length; i += 1) out += alphabet[Math.floor(random() * alphabet.length)]!;
  return out;
}
function randomJson(random: () => number, depth = 0): unknown {
  const kind = Math.floor(random() * (depth > 2 ? 4 : 6));
  if (kind === 0) return randomString(random, Math.floor(random() * 32));
  if (kind === 1) return Math.floor(random() * 1_000_000) - 500_000;
  if (kind === 2) return random() < 0.5;
  if (kind === 3) return null;
  if (kind === 4) return Array.from({ length: Math.floor(random() * 4) }, () => randomJson(random, depth + 1));
  return { k: randomString(random, 6), v: randomJson(random, depth + 1) };
}

interface PacketModule {
  Packet: new (
    uuid?: string | null,
    status?: number,
    event?: string | null,
    data?: unknown,
    code?: string
  ) => { status: number; event: string | null; data: unknown; code?: string };
  parse(input: unknown): { status: number; event: string | null; data: unknown; code?: string };
  stringify(value: unknown): string;
}

describe("协议包模糊测试", () => {
  it("随机协议包 stringify/parse 往返保持字段；随机畸形字符串只会抛错或返回对象", () => {
    const packets = api<PacketModule>("shared/socket-packet-response");
    const random = mulberry32(0x5eed1);
    for (let i = 0; i < 300; i += 1) {
      const code = random() < 0.5 ? undefined : "UPLOAD_" + randomString(random, 6).replace(/[^A-Z0-9_]/g, "A");
      const input = {
        uuid: random() < 0.3 ? null : randomString(random, 8),
        status: 200 + Math.floor(random() * 400),
        event: random() < 0.3 ? null : randomString(random, 10),
        data: randomJson(random),
        ...(code ? { code } : {}),
      };
      const parsed = packets.parse(packets.stringify(input));
      expect(parsed.status).toBe(input.status);
      expect(parsed.event).toBe(input.event);
      expect(parsed.data).toEqual(input.data);
      expect(parsed.code).toBe(code);
    }
    for (let i = 0; i < 300; i += 1) {
      const raw = randomString(random, 1 + Math.floor(random() * 24));
      try {
        const parsed = packets.parse(raw);
        expect(typeof parsed).toBe("object");
        expect(parsed).not.toBeNull();
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
      }
    }
    for (let i = 0; i < 100; i += 1) {
      const parsed = packets.parse({ status: randomJson(random) });
      expect(typeof parsed).toBe("object");
    }
  });
});

interface UploadModule {
  assertValidUploadSize(value: unknown): number;
  assertValidUploadChunk(
    sizeValue: unknown,
    offsetValue: unknown,
    lengthValue: unknown
  ): { offset: number; length: number };
  assertUploadResumeAuthorized(
    value: { instanceUuid?: unknown; resumeToken?: unknown },
    instanceUuid: string,
    resumeToken: unknown
  ): void;
  MAX_UPLOAD_FILE_BYTES: number;
  MAX_UPLOAD_PIECE_BYTES: number;
}

describe("上传边界模糊测试", () => {
  it("随机大小的校验结果始终在界内或拒绝；随机分片不会越界", () => {
    const upload = api<UploadModule>("files/upload/max-upload-bytes");
    const random = mulberry32(0x5eed2);
    const inputs: unknown[] = [
      undefined,
      null,
      "",
      "abc",
      -1,
      0,
      1,
      "10",
      Number.NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ];
    for (let i = 0; i < 200; i += 1) inputs.push(randomString(random, Math.floor(random() * 12)));
    for (let i = 0; i < 100; i += 1) inputs.push(Math.floor(random() * 1_000_000_000));
    for (const value of inputs) {
      try {
        const size = upload.assertValidUploadSize(value);
        expect(Number.isSafeInteger(size)).toBe(true);
        expect(size).toBeGreaterThanOrEqual(0);
        expect(size).toBeLessThanOrEqual(upload.MAX_UPLOAD_FILE_BYTES);
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
      }
    }
    for (let i = 0; i < 500; i += 1) {
      const size = random() < 0.2 ? randomString(random, 4) : Math.floor(random() * 5_000_000);
      const offset = random() < 0.2 ? randomString(random, 4) : Math.floor(random() * 5_000_000);
      const length = random() < 0.2 ? randomString(random, 4) : Math.floor(random() * 5_000_000);
      try {
        const chunk = upload.assertValidUploadChunk(size, offset, length);
        expect(Number.isSafeInteger(chunk.offset)).toBe(true);
        expect(Number.isSafeInteger(chunk.length)).toBe(true);
        expect(chunk.offset).toBeGreaterThanOrEqual(0);
        expect(chunk.length).toBeGreaterThan(0);
        expect(chunk.length).toBeLessThanOrEqual(upload.MAX_UPLOAD_PIECE_BYTES);
        expect(chunk.offset + chunk.length).toBeLessThanOrEqual(Number(size));
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
      }
    }
    for (let i = 0; i < 200; i += 1) {
      const uuid = randomString(random, 4);
      const token = randomString(random, 4);
      expect(() =>
        upload.assertUploadResumeAuthorized({ instanceUuid: uuid, resumeToken: token }, uuid, token)
      ).not.toThrow();
      if (token.length > 0) {
        expect(() =>
          upload.assertUploadResumeAuthorized({ instanceUuid: uuid, resumeToken: token }, uuid, "x")
        ).toThrow();
      }
    }
  });
});

interface UrlDnsModule {
  assertSafeRemoteUrlFormat(url: string): URL;
  isPublicIpAddress(address: string): boolean;
  isUnsafeUrlError(error: unknown): boolean;
}

describe("URL/DNS 边界模糊测试", () => {
  it("随机 URL 只会返回允许协议的 URL 或抛出 UnsafeUrlError；随机私网 IP 一律拒绝", () => {
    const dns = api<UrlDnsModule>("security/url-dns");
    const random = mulberry32(0x5eed3);
    const protocols = ["http", "https", "ftp", "file", "javascript", "data", ""];
    const hosts = [
      "example.com",
      "localhost",
      "127.0.0.1",
      "10.0.0.1",
      "192.168.1.1",
      "169.254.1.1",
      "::1",
      "[::1]",
      "0.0.0.0",
      "not a host",
      "",
    ];
    for (let i = 0; i < 400; i += 1) {
      const protocol = pick(random, protocols);
      const host = pick(random, hosts);
      const raw =
        random() < 0.2
          ? randomString(random, 1 + Math.floor(random() * 24))
          : `${protocol}://${host}/${randomString(random, 4)}`;
      try {
        const url = dns.assertSafeRemoteUrlFormat(raw);
        expect(url).toBeInstanceOf(URL);
        expect(["http:", "https:"]).toContain(url.protocol);
        if (url.hostname.startsWith("[")) {
          // IPv6 字面量必须通过公网判定
          expect(dns.isPublicIpAddress(url.hostname)).toBe(true);
        }
      } catch (err) {
        expect(dns.isUnsafeUrlError(err)).toBe(true);
      }
    }
    for (const privateIp of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "169.254.10.10", "0.0.0.0", "::1", "fe80::1"]) {
      expect(dns.isPublicIpAddress(privateIp)).toBe(false);
    }
    for (let i = 0; i < 100; i += 1) {
      const octet = () => Math.floor(random() * 256);
      const address = `10.${octet()}.${octet()}.${octet()}`;
      expect(dns.isPublicIpAddress(address)).toBe(false);
    }
  });
});

interface ZipFormatModule {
  isZipFormat(filePath: string): boolean;
  getFileExtension(filePath: string): string;
}

describe("压缩包格式模糊测试", () => {
  it("随机文件名的扩展名/zip 判断保持自洽", () => {
    const zip = api<ZipFormatModule>("files/archive/is-zip-format");
    const random = mulberry32(0x5eed4);
    for (let i = 0; i < 300; i += 1) {
      const name = randomString(random, Math.floor(random() * 40));
      const lower = name.toLowerCase();
      expect(zip.isZipFormat(name)).toBe(lower.endsWith(".zip"));
      const extension = zip.getFileExtension(name);
      expect(typeof extension).toBe("string");
      expect(extension.length).toBeGreaterThan(0);
      expect(extension.startsWith(".")).toBe(false);
    }
  });
});
