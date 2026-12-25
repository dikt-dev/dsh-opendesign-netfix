# OpenDesign 网关网络修复（dsh-opendesign-netfix）

> **DeepSeek Harness (DSH) 插件**，支持 Windows 与 Linux。

## 它解决什么
`amr-link.open-design.ai` 目前解析到两个 Cloudflare 边缘 IP：`104.21.45.58` 与 `172.67.210.105`。从部分网络访问时，后者会出现高丢包（实测 ICMP 46% 丢包、TLS 握手 12 次超时 5 次），导致 OpenDesign 模型请求反复触发 DSH 的自动重试。本插件自动选出当前网络下响应最快的健康边缘 IP，并通过系统 hosts（Windows 的 `C:\Windows\System32\drivers\etc\hosts` 或 Linux 的 `/etc/hosts`）把域名固定到它。

## 在线安装（GitHub）
在 DSH 的 **Plugins → Add plugin** 输入下面任一地址并点“安装”：
- HTTPS（首选）：`https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH（HTTPS 超时或失败时）：`git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- 固定版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.1.1`
- 兼容 DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`）。

“安装源”下拉框只影响 npm 包名，GitHub 地址直接走 GitHub 下载。若安装报网络错误或超时，可重试或改用 SSH 地址（必须以 `git+ssh://` 开头；pnpm 不接受 `git@github.com:...` 的 scp 简写，且需先把该电脑的 SSH 公钥添加到 GitHub 账号）。GitHub 简写 `github:dikt-dev/dsh-opendesign-netfix` 也已验证可用。也可以下载本仓库后在添加插件对话框里选择本地插件目录。

## 工作方式
1. 启动时（以及之后每 `refreshMinutes` 分钟）用 DNS 查询该域名的全部 A 记录，并合并 `preferredIp`。
2. 并发对每个候选 IP 发起 `HTTPS GET https://amr-link.open-design.ai/v1/models`（强制走到候选 IP、校验证书与 SNI、不带 API Key；返回任意 HTTP 状态码如 401 即说明边缘可达）。
3. 若 `preferredIp` 健康则优先它，否则选耗时最短的健康候选；全部不可达时保留现有映射并告警。
4. 仅当结果变化时改写 hosts 中的托管块：

   ```text
   # >>> dsh-opendesign-netfix >>>
   104.21.45.58 amr-link.open-design.ai
   # <<< dsh-opendesign-netfix <<<
   ```

   Windows 写后执行 `ipconfig /flushdns`；Linux 不需要刷新（Node/glibc 通过 nsswitch 的 `files` 直接读取 `/etc/hosts`）。首次写入前备份原 hosts 到 `$DSH_HOME/opendesign-netfix/hosts-original.backup`（未设置 `DSH_HOME` 时为 `~/.dsh/opendesign-netfix/hosts-original.backup`）。
5. 插件被禁用/卸载时（`restoreOnDisable: true`）移除托管块（Windows 同时刷新 DNS）。

## 平台与权限
- **支持平台**：Windows（`win32`）与 Linux。其它平台（含 macOS）不写入任何文件，仅在日志中提示不支持。
- **Windows**：写 hosts 需要管理员权限。无权限时插件不会崩溃，会在日志中提示以管理员身份运行 DSH，或手动把建议的 `IP 主机名` 行加入 hosts。
- **Linux**：写 `/etc/hosts` 需要 root 或等效权限。
  - 若 DSH 以 root 运行或拥有写权限，插件全自动完成探测、写入、周期复测与卸载清理。
  - 若 DSH 是普通用户，插件只告警并在日志中给出随插件提供的提权助手绝对路径：`sudo node "<插件目录>/lib/cli.js" apply`；也支持 `remove`、`status`、`probe`，以及 `--preferred <ip>`、`--timeout <ms>`、`--dry-run`、`--ip <ipv4>`。助手不会自行提权。
  - 手动方式：`echo '<ip> amr-link.open-design.ai' | sudo tee -a /etc/hosts`，或删除托管块三行。
  - 验证：`getent hosts amr-link.open-design.ai` 应只返回固定 IP。WSL 下修改的是该 WSL 发行版的 `/etc/hosts`，重启后可能需重新 `apply`。
- hosts 中该域名原有的手写映射行（非本插件标记）会被替换并记录在被替换日志里，不会动其它域名条目。
- 若卸载时 DSH 未运行，托管块不会自动移除；请手动删除上述三行（Windows 再执行 `ipconfig /flushdns`）。

## 配置项
| 字段 | 默认值 | 取值范围/说明 |
| --- | --- | --- |
| `preferredIp` | `""` | 空或合法 IPv4。探测不健康时自动回退到其它健康候选。 |
| `refreshMinutes` | `30` | `>= 0` 的数字；0 表示只在启动时探测。 |
| `probeTimeoutMs` | `5000` | 1000–30000 的整数毫秒。 |
| `dryRun` | `false` | true 时只探测和写日志，不改 hosts、不清理。 |
| `restoreOnDisable` | `true` | 释放时移除托管块。 |

## 排查
- 查看 hosts 备份是否存在（路径见上）以确认写盘成功。
- hosts 出现托管块后：Windows 用 `node -e "require('node:dns').lookup('amr-link.open-design.ai',{all:true},console.log)"`，Linux 用 `getent hosts amr-link.open-design.ai`，应只返回固定 IP。
- 普通用户可随时运行 `node "<插件目录>/lib/cli.js" probe` 查看各候选 IP 的探测结果与选择；`status` 查看当前托管块。
- 若需要临时排查，可把 `dryRun` 设为 `true` 只观察日志，或配置 `preferredIp` 强制指定某个探测健康的 IP。
