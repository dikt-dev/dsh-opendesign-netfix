# dsh-opendesign-netfix

DeepSeek Harness (DSH) Host 插件：自动探测 `amr-link.open-design.ai` 的 Cloudflare 边缘 IP，把域名固定到当前网络下最健康的节点，减少 OpenDesign 模型请求的 `TIMEOUT` / `ECONNRESET` 重试。

## 在线安装（GitHub）

在 DSH 打开 **Plugins → Add plugin**，输入下面任一地址后点“安装”：

- HTTPS（首选）：`https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH（HTTPS 超时或失败时使用）：`git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- 固定到某个版本（示例）：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.0.0`

说明：
- “安装源”下拉框（如“中国大陆镜像源”）只作用于 npm 包名；GitHub 地址直接走 GitHub 下载。若安装报网络错误或超时，可重试，或改用 SSH 地址（必须以 `git+ssh://` 开头；pnpm 不接受 `git@github.com:...` 的 scp 简写，且需先把该电脑的 SSH 公钥添加到 GitHub 账号）。也可以使用 GitHub 简写 `github:dikt-dev/dsh-opendesign-netfix`。
- 也可以下载本仓库后在 **Plugins → Add plugin** 选择本地插件目录，或把本地目录复制到另一台电脑再选择它。

## 安装前提
- Windows 10/11，DSH Desktop `0.3.0-rc.5`（`engines.dsh: ^0.3.0-rc.5`；其它 0.3.x 版本若被拒绝，请按实际版本调整）。
- 写入系统 hosts 需要 DSH 以管理员权限运行；否则插件日志会给出可直接手动加入 hosts 的一行记录。
- 插件是 Host-only，纯 JavaScript、无第三方依赖、无需构建。

## 配置（`cordis.patch.yml` 的 `opendesign-netfix` 行）

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `preferredIp` | `""` | 优先使用的 IPv4；探测不健康时自动回退到其它健康候选。 |
| `refreshMinutes` | `30` | 周期复测间隔（分钟）；`0` 表示只在启动时探测一次。 |
| `probeTimeoutMs` | `5000` | 单个候选 IP 的探测超时（1000–30000 ms）。 |
| `dryRun` | `false` | 只探测并写日志，不改 hosts。 |
| `restoreOnDisable` | `true` | 插件被禁用/卸载时移除自己写入的 hosts 托管块。 |

## 卸载与回滚
- 在 DSH 中禁用或卸载插件：托管块自动从 hosts 移除并刷新 DNS。
- 手工回滚：删除 hosts 中 `# >>> dsh-opendesign-netfix >>>` 到 `# <<< dsh-opendesign-netfix <<<` 的三行，然后执行 `ipconfig /flushdns`。
- 首次写入前的原始 hosts 备份在 `%DSH_HOME%\opendesign-netfix\hosts-original.backup`。

更多细节见 [docs/DETAIL.md](docs/DETAIL.md)；English notes in [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 许可证

MIT
