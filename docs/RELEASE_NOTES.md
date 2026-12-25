# dsh-opendesign-netfix v1.2.0 · DeepSeek Harness (DSH) 插件

> **这是一个 DeepSeek Harness (DSH) 插件**（Host + Web 设置页），不是独立应用。它自动探测 OpenDesign 模型网关 `amr-link.open-design.ai` 的可用边缘节点，在 DSH 设置页展示每个节点的可用性与耗时，让你选择首选节点，并固定到系统 hosts，减少 DSH 调用 OpenDesign 模型时反复出现的 `TIMEOUT` / `ECONNRESET` 重试。

## 本版本（v1.2.0）更新
- **新增设置页：设置 → OpenDesign 网络**：自动列出候选节点、可用性、HTTPS 探测耗时（ms）、HTTP 状态与不可用原因，并标出最快 / 首选 / 当前固定；支持“重新探测”“刷新状态”。
- **可选节点**：点击任一可用节点即保存为首选并立即尝试写入 hosts；“清除我的选择”回到配置文件首选或自动最快。首选不健康时临时回退最快节点并在页面提示，恢复后自动切回。
- **无写权限提示卡**：显示平台、hosts 路径、**插件目录**、`cli.js` 路径、选择状态文件路径，以及带一键复制的 `sudo node '<插件目录>/lib/cli.js' apply --selection-file '<状态文件>'` 与 `remove` 命令；有权限时也可在底部折叠区查看并复制。
- **新增 Host 路由**（同源）：`GET /api/opendesign-netfix/status`、`POST /api/opendesign-netfix/probe`、`POST /api/opendesign-netfix/select`，通过 DSH 的 `connection.fetch.register` 注册。
- **选择持久化**：保存在 `$DSH_HOME/opendesign-netfix/selection.json`，优先级为页面选择 > 配置 `preferredIp` > 自动最快；CLI `apply` 支持 `--selection-file` 并读取页面保存的选择。
- **Windows 行为不变**；Linux 权限不足时探测与页面仍可用，选择先保存，执行页面给出的提权命令后生效。
- 插件整理为 `lib/index.js`（插件接线）+ `lib/service.js`（核心服务）+ `lib/routes.js`（HTTP 路由）+ `lib/selection.js` + `lib/paths.js`，并新增 `client.js` 设置页。
- 单元测试 60 项全部通过（新增 selection / service / routes / CLI 选择 / manifest 客户端声明 / client 加载器冒烟测试，原有 31 项回归通过）。

## 支持平台与版本
- Windows 10/11（需管理员权限写 hosts，写后自动 `ipconfig /flushdns`）
- Linux（需能写 `/etc/hosts`，root 或使用页面提供的 sudo 助手）
- DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`，覆盖 `0.3.0-rc.4`、`0.3.0-rc.5`、`0.3.0` 与 0.3.x；不包含 0.4.x 及以上）
- 需要 DSH 支持 Client 插件 `settings.section` slot 与 `connection.fetch.register` 路由（已安装的 `dsh-opendesign-runway` 使用同一模式；开发环境为 DSH 0.3.0-rc.5，Linux rc.4 真机效果需实测反馈）

## 安装
在 DeepSeek Harness (DSH) 的 **Plugins → Add plugin** 输入：

- `https://github.com/dikt-dev/dsh-opendesign-netfix`（最新代码）
- 固定本版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.2.0`
- 或下载本页面附件 `dsh-opendesign-netfix-1.2.0.tgz`（DSH 可直接选择 `.tgz` 压缩包）。
- 安装/更新后请刷新 DSH 页面，然后打开 **Settings → OpenDesign 网络**。若 DSH 正以普通用户运行且提示无写权限：在页面选好节点，复制提示卡里的命令到终端执行一次 sudo，再回到页面点“刷新状态”。

## 历史版本
- v1.1.1：将 `engines.dsh` 放宽到 `^0.3.0-rc.4`，支持 DSH 0.3.0-rc.4。
- v1.1.0：新增 Linux 支持与提权助手 CLI（`engines.dsh: ^0.3.0-rc.5`）。
- v1.0.0：初版，仅支持 Windows。

## 许可证
MIT
