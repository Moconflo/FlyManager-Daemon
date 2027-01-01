import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * daemon ESLint 配置（flat config，类型感知）。
 *
 * 编译器视野之外的规则（全部 error，无 bulk suppressions）：
 * - no-explicit-any / no-floating-promises / no-misused-promises / await-thenable
 * - consistent-type-imports（规范类型导入）
 * - no-namespace（统一 ES Modules）
 * - no-unsafe-* 五条：契约 any 在调用点必须收窄（全仓 error）
 * CJS 工具链（webpack 配置 / 构建脚本）按文件类型豁免 no-require-imports。
 */
export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "dist/ts-tests/**",
      "node_modules/**",
      "data/**",
      "logs/**",
      "tmp/**",
      "**/*.map",
      "vitest.config.mjs",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.js", "**/*.cjs", "**/*.mjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: globals.node,
    },
    rules: {
      // CJS 工具链（webpack 配置 / 构建脚本）使用 require 是合法的，不属于 TS 模块代码。
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.eslint.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-undef": "off",
      "no-unused-vars": "off",
      "no-constant-condition": "error",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-control-regex": "off",
      "no-useless-escape": "error",
      "no-cond-assign": "error",
      "no-fallthrough": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-this-alias": "error",
      "@typescript-eslint/no-unused-expressions": "error",
      "@typescript-eslint/no-empty-object-type": "error",
      "@typescript-eslint/no-namespace": "error",
      "@typescript-eslint/no-unsafe-function-type": "error",
      "@typescript-eslint/no-wrapper-object-types": "error",
      "@typescript-eslint/ban-ts-comment": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "AssignmentExpression[left.object.name='module'][left.property.name='exports']",
          message:
            "业务源码禁止 module.exports；请使用 ESM export 或 factory 的 exports 参数（仅 runtime.ts 装载器例外）",
        },
        {
          selector: "CallExpression[callee.name='createRequire']",
          message: "业务源码禁止 createRequire；仅 runtime.ts 与测试可使用",
        },
      ],
    },
  },
  {
    // 测试替身的运行时校验断言由 tsconfig 严格检查兜底，此规则不在测试中强制。
    files: ["src/tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "no-restricted-syntax": "off",
    },
  },
  {
    // 运行时装载器必须调用 Node 的 createRequire 与 module.exports 语义来装载 npm/CJS。
    files: ["src/runtime.ts"],
    rules: {
      "no-restricted-syntax": "off",
    },
  }
);
