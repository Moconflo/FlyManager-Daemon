/**
 * daemon 运行时配置。
 *
 * 模块组织在业务模块目录下：源码文件名即语义化模块名，模块间用
 * `require("<业务模块>/<模块名>")` 互相引用，运行时按该 specifier 解析
 * `dist/ts/<业务模块>/<模块名>.js`；npm 包 / Node 内置模块直接用包名 require。
 */
export const ENTRY = "platform/daemon-bootstrap";
