# dsh-opendesign-netfix

> **DeepSeek Harness (DSH) 插件** · Host + Web 设置页 · 支持 Windows 10/11 与 Linux · MIT

DeepSeek Harness (DSH) 插件：自动探测 `amr-link.open-design.ai` 的 Cloudflare 边缘节点，在设置页展示每个节点的可用性与耗时，让你选择首选节点；插件负责把域名固定到该节点，减少 OpenDesign 模型请求的 `TIMEOUT` / `ECONNRESET` 重试。

## 在线安装（GitHub）

在 DSH 打开 **Plugins → Add plugin**，输入下面任一地址后点“安装”：

- HTTPS（首选）：`https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH（HTTPS 超时或失败时使用）：`git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- 固定到 v1.3.0：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.3.0`

说明：
- “安装源”下拉框（如“中国大陆镜像源”）只作用于 npm 包名；GitHub 地址直接走 GitHub 下载。若安装报网络错误或超时，可重试，或改用 SSH 地址（必须以 `git+ssh://` 开头；pnpm 不接受 `git@github.com:...` 的 scp 简写，且需先把该电脑的 SSH 公钥添加到 GitHub 账号）。也可以使用 GitHub 简写 `github:dikt-dev/dsh-opendesign-netfix`。
- 也可以下载本仓库或 Releases 里的 tgz 后在 **Plugins → Add plugin** 选择本地插件/压缩包。安装后重载页面，让新的设置页生效。

## 安装前提
- **Windows 10/11** 或 **Linux**；DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`）。
- 写入系统 hosts 需要权限：Windows 上需以管理员身份运行 DSH；Linux 上需能写入 `/etc/hosts`（root 或等效权限）。无权限时插件不崩溃：设置页会展示节点与耗时，并显示**插件目录**和可一键复制的 `sudo` 命令。
- 纯 JavaScript Host + Client 插件，无第三方依赖、无需构建。

## 节点选择页面：设置 → OpenDesign 网络

安装/更新插件后刷新 DSH 页面，打开 **Settings（设置）→ OpenDesign 网络**：

- 页面自动展示候选节点：同时从本机系统 DNS、多个公共 UDP DNS（默认 `223.5.5.5`、`119.29.29.29`、`8.8.8.8`、`1.1.1.1`）和多个 DoH JSON 来源（默认阿里 `dns.alidns.com`、`doh.pub`、`cloudflare-dns.com`、`dns.google`）查询该域名的 A 记录并去重合并；任一来源失败/超时只记入诊断，不影响其它来源。DNS 合计仍不足两个时继续用系统 `dns.lookup` 与两个已知历史 Cloudflare IP（`104.21.45.58`、`172.67.210.105`）兜底。每行显示：可用/不可用、HTTPS 探测耗时（ms）、HTTP 状态、来源标签（手动/首选/DNS）；并标出“最快”“首选”“当前固定”。
- 点击任一可用节点的单选框即把它保存为首选，并立即尝试写入 hosts；点击“清除我的选择”回到自动模式（或配置文件里的 `preferredIp`）。
- 首选节点健康时始终优先使用它（即使不是最快）；它不可用时临时回退到最快的健康节点，页面给出提示，恢复后自动切回你的选择。
- **手动添加节点**：页面提供输入框，填入公网 IPv4（例如某个 Cloudflare 边缘地址）后点「测试并添加」，Host 会立即用 HTTPS 钉 IP 探测该地址（校验证书/SNI、不带 Key）；只有测试通过才保存为自定义候选（最多 10 个），随后可在列表中设为首选。私网/回环/保留地址会被拒绝；每个手动候选行有「移除」按钮，移除当前首选时会同时清除选择。
- **候选来源诊断**：节点区下方可展开「候选来源诊断」，列出每个来源的成功/失败、耗时、返回 IP 或错误码；`scripts/live-probe.mjs` 与 CLI `probe` 也能打印同样信息。
- 若 DSH 没有写 hosts 权限，页面顶部显示提示卡：**插件目录**、`cli.js` 路径、`hosts` 路径、选择状态文件路径，以及可直接复制的 `apply` / `remove` 命令（Linux 带 `sudo`）。本次选择仍会保存，执行命令后点“刷新状态”即可看到生效结果。
- 有写权限时，页面底部“插件目录与命令行”折叠区也能查看并复制这些路径与命令。

用户选择保存在 `$DSH_HOME/opendesign-netfix/selection.json`，手动添加的候选保存在 `$DSH_HOME/opendesign-netfix/custom-candidates.json`（未设置 `DSH_HOME` 时为 `~/.dsh/opendesign-netfix/`）。优先级：**页面选择 > 配置 `preferredIp` > 自动最快**；手动候选始终参与探测，直到被移除。

## Linux 使用说明

- 若 DSH 有权限写 `/etc/hosts`（例如以 root 运行），插件全自动完成探测、写入、周期复测与卸载清理。
- 若 DSH 以普通用户运行：在设置页选好节点后，复制页面提示卡里的命令到终端执行（只需一次 sudo），例如：

  ```bash
  sudo node '<插件目录>/lib/cli.js' apply --selection-file '<选择状态文件路径>'
  # 只查看当前固定与保存的选择
  node '<插件目录>/lib/cli.js' status --selection-file '<选择状态文件路径>'
  # 只探测各候选 IP，不改 hosts
  node '<插件目录>/lib/cli.js' probe --selection-file '<选择状态文件路径>'
  # 移除托管块（需要 root）
  sudo node '<插件目录>/lib/cli.js' remove
  ```

  页面上的“复制”按钮会给出带真实绝对路径的完整命令；`--selection-file` 可省略（默认取 `$DSH_HOME/opendesign-netfix/selection.json` 或 `~/.dsh/...`），sudo 环境下由页面显式传入更可靠。`apply` 在未显式传 `--ip` 或 `--preferred` 时会读取页面保存的选择。助手不会自行提权，也不保存凭据。
- **无需刷新 DNS**：Linux 下 Node/glibc 通过 nsswitch 的 `files` 直接读取 `/etc/hosts`。验证：`getent hosts amr-link.open-design.ai`。
- 若 DSH 运行在 **WSL** 中，修改的是该 WSL 发行版自己的 `/etc/hosts`（重启可能重新生成，重新执行 `apply` 即可）。

## 配置（`cordis.patch.yml` 的 `opendesign-netfix` 行）

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `preferredIp` | `""` | 配置文件里的首选 IPv4；页面未保存用户选择时生效，不健康时回退最快节点。 |
| `refreshMinutes` | `30` | 周期复测间隔（分钟）；`0` 表示只在启动时探测一次。 |
| `probeTimeoutMs` | `5000` | 单个候选 IP 的探测超时（1000–30000 ms）。 |
| `dnsServers` | `["223.5.5.5", "119.29.29.29", "8.8.8.8", "1.1.1.1"]` | 直接 UDP 查询的公共 DNS 列表（合法 IP 字符串数组；`[]` 禁用）。 |
| `dohEndpoints` | 阿里 / DNSPod / Cloudflare / Google 四个 URL | DoH JSON 端点列表（`https://` URL 数组；`[]` 禁用）。 |
| `dnsTimeoutMs` | `2500` | 单个 DNS/DoH 来源的超时（500–10000 ms），各来源并发执行。 |
| `dryRun` | `false` | 只探测并写日志，不改 hosts。 |
| `restoreOnDisable` | `true` | 插件被禁用/卸载时移除自己写入的 hosts 托管块。 |

## 卸载与回滚
- 在 DSH 中禁用或卸载插件（且有写 hosts 权限）：托管块自动移除；Windows 会刷新 DNS，Linux 不需要。
- 无权限时手动执行：`sudo node '<插件目录>/lib/cli.js' remove`。
- 手工回滚：删除 hosts（Windows：`C:\Windows\System32\drivers\etc\hosts`；Linux：`/etc/hosts`）中 `# >>> dsh-opendesign-netfix >>>` 到 `# <<< dsh-opendesign-netfix <<<` 的三行；Windows 再执行 `ipconfig /flushdns`。
- 原始 hosts 备份在 `$DSH_HOME/opendesign-netfix/hosts-original.backup`（未设置 DSH_HOME 时为 `~/.dsh/opendesign-netfix/hosts-original.backup`）。

更多细节见 [docs/DETAIL.md](docs/DETAIL.md)；English notes in [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 许可证

MIT
