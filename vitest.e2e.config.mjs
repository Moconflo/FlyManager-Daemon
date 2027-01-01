import { defineConfig } from "vitest/config";

// 真实环境 E2E 配置：需显式运行 `npm run test:e2e`，默认 CI 不包含（见默认 vitest.config.mjs 的 exclude）。
export default defineConfig({
  esbuild: { target: "esnext", tsconfigRaw: { compilerOptions: { target: "esnext" } } },
  test: {
    environment: "node",
    include: ["src/tests/e2e/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 30000,
    // 负载/容器测试串行执行，避免相互干扰测量。
    fileParallelism: false,
    reporters: ["default"],
  },
});
