# dsh-opendesign-netfix

> **DeepSeek Harness (DSH) 插件** · Host-only · 支持 Windows 10/11 与 Linux · MIT

DeepSeek Harness (DSH) Host 插件：自动探测 `amr-link.open-design.ai` 的 Cloudflare 边缘 IP，把域名固定到当前网络下最健康的节点，减少 OpenDesign 模型请求的 `TIMEOUT` / `ECONNRESET` 重试。

## 在线安装（GitHub）

在 DSH 打开 **Plugins → Add plugin**，输入下面任一地址后点“安装”：

- HTTPS（首选）：`https://github.com/dikt-dev/dsh-opendesign-netfix`
- SSH（HTTPS 超时或失败时使用）：`git+ssh://git@github.com/dikt-dev/dsh-opendesign-netfix.git`
- 固定到 v1.1.1：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.1.1`

说明：
- “安装源”下拉框（如“中国大陆镜像源”）只作用于 npm 包名；GitHub 地址直接走 GitHub 下载。若安装报网络错误或超时，可重试，或改用 SSH 地址（必须以 `git+ssh://` 开头；pnpm 不接受 `git@github.com:...` 的 scp 简写，且需先把该电脑的 SSH 公钥添加到 GitHub 账号）。也可以使用 GitHub 简写 `github:dikt-dev/dsh-opendesign-netfix`。
- 也可以下载本仓库（或 Releases 里的 tgz 解压后的目录）后在 **Plugins → Add plugin** 选择本地插件目录。

## 安装前提
- **Windows 10/11** 或 **Linux**；DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`，覆盖 `0.3.0-rc.4`、`0.3.0-rc.5`、`0.3.0` 与 0.3.x；其它大版本若被拒绝，请按实际版本调整）。
- 写入系统 hosts 需要权限：Windows 上需以管理员身份运行 DSH；Linux 上需能写入 `/etc/hosts`（root 或等效权限）。无权限时插件只告警不崩溃，并给出可执行的手动/提权命令。
- 插件是 Host-only，纯 JavaScript、无第三方依赖、无需构建。

## Linux 使用说明

- 若 DSH 进程有权限写 `/etc/hosts`（例如以 root 运行），插件会自动完成探测、写入托管块、周期复测与卸载清理，和 Windows 上一样。
- 若 DSH 以普通用户运行，插件会在日志里给出告警与提权助手路径。复制日志里的命令执行即可（只需一次 sudo）：

  ```bash
  # 探测并写入 /etc/hosts 托管块（需要 root）
  sudo node "<插件目录>/lib/cli.js" apply
  # 只查看当前托管块
  node "<插件目录>/lib/cli.js" status
  # 只探测各候选 IP，不改 hosts
  node "<插件目录>/lib/cli.js" probe
  # 移除托管块（需要 root）
  sudo node "<插件目录>/lib/cli.js" remove
  ```

  `<插件目录>` 即插件安装后的实际目录（告警日志里是完整路径）。`apply` 支持 `--preferred <ip>`、`--timeout <ms>`、`--dry-run`，以及离线直接指定地址的 `--ip <ipv4>`。助手不会自行提权，也不会保存任何凭据。
- **无需刷新 DNS**：Linux 下 Node/glibc 通过 nsswitch 的 `files` 直接读取 `/etc/hosts`，插件不会执行 `ipconfig` 或 `resolvectl`。
- 验证：`getent hosts amr-link.open-design.ai` 应只返回固定的那个 IP。
- 注意：若 DSH 运行在 **WSL** 中，宿主 Windows 的 hosts 不受影响，这里修改的是 WSL 发行版自己的 `/etc/hosts`（WSL 重启时可能重新生成，重新 `apply` 即可）。部分启用 SELinux 的发行版如限制写入，请按审计日志放行或手动添加。

## 配置（`cordis.patch.yml` 的 `opendesign-netfix` 行）

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `preferredIp` | `""` | 优先使用的 IPv4；探测不健康时自动回退到其它健康候选。 |
| `refreshMinutes` | `30` | 周期复测间隔（分钟）；`0` 表示只在启动时探测一次。 |
| `probeTimeoutMs` | `5000` | 单个候选 IP 的探测超时（1000–30000 ms）。 |
| `dryRun` | `false` | 只探测并写日志，不改 hosts。 |
| `restoreOnDisable` | `true` | 插件被禁用/卸载时移除自己写入的 hosts 托管块。 |

## 卸载与回滚
- 在 DSH 中禁用或卸载插件（且有写 hosts 权限）：托管块自动移除；Windows 会刷新 DNS，Linux 不需要。
- 无权限时手动执行：`sudo node "<插件目录>/lib/cli.js" remove`。
- 手工回滚：删除 hosts（Windows：`C:\Windows\System32\drivers\etc\hosts`；Linux：`/etc/hosts`）中 `# >>> dsh-opendesign-netfix >>>` 到 `# <<< dsh-opendesign-netfix <<<` 的三行；Windows 再执行 `ipconfig /flushdns`。
- 首次写入前的原始 hosts 备份在 `$DSH_HOME/opendesign-netfix/hosts-original.backup`（未设置 `DSH_HOME` 时为 `~/.dsh/opendesign-netfix/hosts-original.backup`；Windows 上即 `%DSH_HOME%\opendesign-netfix\hosts-original.backup`）。

更多细节见 [docs/DETAIL.md](docs/DETAIL.md)；English notes in [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 许可证

MIT
