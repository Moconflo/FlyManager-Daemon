# Native helpers

本目录不包含预编译原生工具。运行时需要以下兼容二进制（按平台放置到本目录）：

- `7z_linux_x64` / `7z_linux_arm64` / `7z_android_arm64`
- `file_zip_linux_x64` / `file_zip_linux_arm64` / `file_zip_android_arm64`
- `pty_linux_x64` / `pty_linux_arm64` / `pty_android_arm64`

这些二进制的来源与许可证需自行确认；本仓库仅提供 daemon 的 Node/TypeScript 源码与测试。
