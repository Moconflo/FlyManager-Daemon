import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 默认单测也信任仓库内测试 CA（fixtures/proxy-ca.pem），使 proxy-validator 的 HTTPS/TLS 成功路径可离线覆盖；
// 仅影响测试进程，不改变生产运行时。E2E workflow 另通过 NODE_EXTRA_CA_CERTS 设置。
process.env.NODE_EXTRA_CA_CERTS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "src/tests/e2e/fixtures/proxy-ca.pem"
);

// 配置文件用 .mjs（ESM）而非 .ts：Vite 加载 .ts 配置时会用 esbuild 读取 tsconfig，
// 而 tsconfig 的 target 是 ES2026，esbuild 尚不认识会打印一条告警；.mjs 不做 TS 转译，
// 从根上消除该提示。测试本身仍是 TS（vitest 转译时用下面的 esbuild.target=esnext）。
export default defineConfig({
  esbuild: { target: "esnext", tsconfigRaw: { compilerOptions: { target: "esnext" } } },
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.ts"],
    exclude: ["src/tests/e2e/**"],
    reporters: ["default"],
  },
});
