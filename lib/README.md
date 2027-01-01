# Native helpers

本目录包含原发行版中的预编译原生工具，以便仓库可直接构建、测试与运行。工具列表：

- `7z_linux_x64` / `7z_linux_arm64` / `7z_android_arm64`
- `file_zip_linux_x64` / `file_zip_linux_arm64` / `file_zip_android_arm64`
- `pty_linux_x64` / `pty_linux_arm64` / `pty_android_arm64`

这些二进制是平台相关的运行时资产，保留其各自来源的许可证；本仓库的 Apache-2.0 许可覆盖 Node/TypeScript 源码，不对这些原生工具作额外授权。再次分发前请确认其来源与许可要求。
