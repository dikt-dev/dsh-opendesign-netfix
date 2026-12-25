# OpenDesign 网关网络修复（dsh-opendesign-netfix）

> **DeepSeek Harness (DSH) 插件**，Host + Web 设置页，支持 Windows 与 Linux。

## 它解决什么
`amr-link.open-design.ai` 目前解析到两个 Cloudflare 边缘 IP：`104.21.45.58` 与 `172.67.210.105`。从部分网络访问时，后者会出现高丢包，导致 OpenDesign 模型请求反复触发 DSH 的自动重试。本插件自动探测当前可用的边缘节点，在设置页展示每个节点的可用性与耗时，让你选择首选节点，并通过系统 hosts 把域名固定到它。

## 在线安装（GitHub）
在 DSH 的 **Plugins → Add plugin** 输入下面任一地址并点“安装”：
- HTTPS（首选）：`https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH（HTTPS 超时或失败时）：`git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- 固定版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.2.1`
- 兼容 DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`）。

安装/更新后刷新 DSH 页面以加载新的 Client 模块。若安装报网络错误可重试或改用 SSH 地址；也可以下载本仓库或 Release 的 tgz 后在添加插件对话框里选择。

## 节点选择页面（设置 → OpenDesign 网络）
- 入口：DSH **Settings（设置）→ OpenDesign 网络**。
- 页面显示：当前 hosts 固定 IP、选择模式（用户首选 / 配置文件首选 / 自动最快）、上次探测时间、自动复测间隔。
- 候选节点：该域名 DNS A 记录、配置 `preferredIp`、已保存选择、当前固定 IP 去重汇总。为兼容本机 DNS 只返回单个或零个 A 记录的环境（如部分 systemd-resolved/沙箱配置），`dns.resolve4` 不足两个时还会用系统 `dns.lookup` 重试，并补充两个已知历史 Cloudflare 边缘 IP（`104.21.45.58`、`172.67.210.105`）一起探测；使用历史候选时页面会给出说明，且历史候选同样必须探测通过才可用。每行显示 IP、可用/不可用徽标、探测耗时、HTTP 状态、不可用原因（超时/连接重置等）以及“最快 / 首选 / 当前固定”标签。
- 交互：“重新探测”触发一次新的并发探测（3 秒冷却）；“刷新状态”只重新读取状态与当前 hosts 固定；点击可用节点单选即保存为首选并立即尝试写入 hosts；只有当前保存了用户选择时才显示“清除我的选择”。不可用节点禁用、不可选。
- 回退：首选节点健康时优先使用（即使不是最快）；首选不可用时临时改用最快健康节点，页面显示回退提示，选择仍保留，恢复后自动切回。全部不可用或没有候选时保留现有 hosts 映射并提示。
- 权限提示：当 DSH 进程不能写 hosts（`writable=false` 或最近一次写入失败）时，页面顶部显示提示卡，列出插件目录、`cli.js` 路径、hosts 路径与选择状态文件路径，并提供带一键复制的 `apply` / `remove` 命令（Linux 使用 `sudo`，Windows 提示在管理员终端执行）。若 hosts 已由 sudo 助手写入且与当前选择一致，提示会说明“当前固定 IP 已生效”。即使有权限，页面底部折叠区也能查看并复制这些内容。
- 页面只通过同源路由 `/api/opendesign-netfix/status|probe|select` 与 Host 通信；不直接读写文件、不访问外部网络、不执行命令。
- 选择保存位置：`$DSH_HOME/opendesign-netfix/selection.json`（未设置 DSH_HOME 时为 `~/.dsh/opendesign-netfix/selection.json`；Windows 为 `%DSH_HOME%\opendesign-netfix\selection.json`）。优先级：**页面选择 > 配置 `preferredIp` > 自动最快**。文件损坏/缺失时忽略并回退自动。

## 工作方式
1. 启动时（以及之后每 `refreshMinutes` 分钟或页面点击“重新探测”时）用 DNS 查询该域名的全部 A 记录，并合并配置/页面首选 IP。
2. 并发对每个候选 IP 发起 `HTTPS GET https://amr-link.open-design.ai/v1/models`（强制走到候选 IP、校验证书与 SNI、不带 API Key；返回任意 HTTP 状态码如 401 即说明边缘可达）。
3. 首选节点健康则优先它，否则选耗时最短的健康候选；全部不可达时保留现有映射并告警。
4. 仅当结果变化时改写 hosts 中的托管块：

   ```text
   # >>> dsh-opendesign-netfix >>>
   104.21.45.58 amr-link.open-design.ai
   # <<< dsh-opendesign-netfix <<<
   ```

   Windows 写后执行 `ipconfig /flushdns`；Linux 不需要刷新。首次写入前备份原 hosts 到 `$DSH_HOME/opendesign-netfix/hosts-original.backup`（未设置 DSH_HOME 时为 `~/.dsh/opendesign-netfix/hosts-original.backup`）。
5. 插件被禁用/卸载时（`restoreOnDisable: true`）移除托管块（Windows 同时刷新 DNS）。

## 平台与权限
- **支持平台**：Windows（`win32`）与 Linux。其它平台（含 macOS）不写入任何文件，仅在日志中提示不支持。
- **Windows**：写 hosts 需要管理员权限。无权限时插件不会崩溃，设置页给出提示卡与可复制命令，日志给出管理员运行或手动添加建议。
- **Linux**：写 `/etc/hosts` 需要 root 或等效权限。
  - 若 DSH 以 root 运行或拥有写权限，插件全自动完成探测、写入、周期复测与卸载清理。
  - 若 DSH 是普通用户，插件只告警并在日志中给出随插件提供的提权助手命令：`sudo node '<插件目录>/lib/cli.js' apply --selection-file '<选择状态文件>'`；设置页提示卡给出完整可复制命令。助手支持 `remove`、`status`、`probe`，以及 `--preferred <ip>`、`--timeout <ms>`、`--dry-run`、`--ip <ipv4>`、`--selection-file <path>`。不会自行提权。
  - 手动方式：`echo '<ip> amr-link.open-design.ai' | sudo tee -a /etc/hosts`，或删除托管块三行。验证：`getent hosts amr-link.open-design.ai`。WSL 下修改的是该 WSL 发行版的 `/etc/hosts`，重启后可能需重新 `apply`。
- hosts 中该域名原有的手写映射行（非本插件标记）会被替换并记录在被替换日志里，不会动其它域名条目。
- 若卸载时 DSH 未运行，托管块不会自动移除；请手动删除上述三行（Windows 再执行 `ipconfig /flushdns`）。

## 配置项
| 字段 | 默认值 | 取值范围/说明 |
| --- | --- | --- |
| `preferredIp` | `""` | 空或合法 IPv4。页面未保存用户选择时作为首选；不健康时回退最快节点。 |
| `refreshMinutes` | `30` | `>= 0` 的数字；0 表示只在启动时探测。 |
| `probeTimeoutMs` | `5000` | 1000–30000 的整数毫秒。 |
| `dryRun` | `false` | true 时只探测和写日志，不改 hosts、不清理。 |
| `restoreOnDisable` | `true` | 释放时移除托管块。 |

## 排查
- 查看 hosts 备份是否存在（路径见上）以确认写盘成功。
- hosts 出现托管块后：Windows 用 `nslookup amr-link.open-design.ai`，Linux 用 `getent hosts amr-link.open-design.ai`，应只返回固定 IP。
- 普通用户可运行 `node '<插件目录>/lib/cli.js' status --selection-file '<选择状态文件>'` 查看当前固定与保存的选择；`probe` 查看探测结果；也可在设置页直接查看。
- 若设置页提示无法加载插件状态或请求失败：确认 DSH 版本为 `0.3.x`、插件已启用且页面已刷新；Host 路由不可用时核心 hosts 固定仍会工作，日志会出现降级警告。
- 若需要临时排查，可把 `dryRun` 设为 `true` 只观察日志，或在配置中设置 `preferredIp`（页面未保存选择时生效）。
