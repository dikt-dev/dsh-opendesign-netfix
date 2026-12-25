# dsh-opendesign-netfix v1.1.0 · DeepSeek Harness (DSH) 插件

> **这是一个 DeepSeek Harness (DSH) 插件**（Host-only bundle），不是独立应用。它自动为 OpenDesign 模型网关 `amr-link.open-design.ai` 选择并固定最健康的 Cloudflare 边缘 IP，减少 DSH 调用 OpenDesign 模型时反复出现的 `TIMEOUT` / `ECONNRESET` 重试。

## 本版本（v1.1.0）更新
- **新增 Linux 支持**：插件自动识别 Linux 并管理 `/etc/hosts`；Linux 下无需刷新 DNS。
- **新增提权助手 CLI**：普通用户运行 DSH 时，可用 `sudo node "<插件目录>/lib/cli.js" apply|remove` 手动写入/移除托管块；`status` / `probe` 可只读查看状态与探测结果。
- Windows 行为保持不变：管理员权限写 hosts，写后 `ipconfig /flushdns`。
- 单测从 17 项增加到 28 项（平台路径、CLI 增删改查、模拟 Linux 生命周期）。

## 支持平台
- Windows 10/11（需管理员权限）
- Linux（需能写 `/etc/hosts`，root 或使用 sudo 助手）
- DSH `0.3.0-rc.5` 及以上同系列（`engines.dsh: ^0.3.0-rc.5`）

## 安装
在 DeepSeek Harness (DSH) 的 **Plugins → Add plugin** 输入：

- `https://github.com/dikt-dev/dsh-opendesign-netfix`（或固定本版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.1.0`）
- 本页面附件 `dsh-opendesign-netfix-1.1.0.tgz` 为同版本打包产物，解压后可在 Add plugin 中选择解压出的 `package` 目录安装。

## 许可证
MIT
