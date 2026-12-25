# dsh-opendesign-netfix v1.1.1 · DeepSeek Harness (DSH) 插件

> **这是一个 DeepSeek Harness (DSH) 插件**（Host-only bundle），不是独立应用。它自动为 OpenDesign 模型网关 `amr-link.open-design.ai` 选择并固定最健康的 Cloudflare 边缘 IP，减少 DSH 调用 OpenDesign 模型时反复出现的 `TIMEOUT` / `ECONNRESET` 重试。

## 本版本（v1.1.1）更新
- **修复与 DSH `0.3.0-rc.4` 的兼容性声明**：`engines.dsh` 由 `^0.3.0-rc.5` 放宽为 `^0.3.0-rc.4`，现在可在 DSH `0.3.0-rc.4` 上安装（插件代码只使用 `ctx.effect`、`ctx.logger` 与 Node 内置模块，不依赖 rc.5 专属 API）。
- 同步更新 README 与插件详情页中的版本固定提示（v1.1.1）。
- 功能与 v1.1.0 相同：Windows + Linux 双平台支持、提权助手 CLI、28 项单测。

## 支持平台与版本
- Windows 10/11（需管理员权限写 hosts，写后自动 `ipconfig /flushdns`）
- Linux（需能写 `/etc/hosts`，root 或使用 `sudo node "<插件>/lib/cli.js" apply`）
- DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`，覆盖 `0.3.0-rc.4`、`0.3.0-rc.5`、`0.3.0` 与 0.3.x；不包含 0.4.x 及以上）

## 安装
在 DeepSeek Harness (DSH) 的 **Plugins → Add plugin** 输入：

- `https://github.com/dikt-dev/dsh-opendesign-netfix`（自动取最新 Release 对应代码）
- 固定本版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.1.1`
- 或下载本页面附件 `dsh-opendesign-netfix-1.1.1.tgz`（解压后可在 Add plugin 中选择解压出的 `package` 目录安装，DSH 也支持直接选择 `.tgz` 压缩包）。

## 历史版本
- v1.1.0：新增 Linux 支持与提权助手 CLI（`engines.dsh: ^0.3.0-rc.5`，仅适配 DSH 0.3.0-rc.5 及以上）。
- v1.0.0：初版，仅支持 Windows。

## 许可证
MIT
