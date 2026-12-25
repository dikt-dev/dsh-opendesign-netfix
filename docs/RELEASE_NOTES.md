# dsh-opendesign-netfix v1.2.1 · DeepSeek Harness (DSH) 插件

> **这是一个 DeepSeek Harness (DSH) 插件**（Host + Web 设置页），不是独立应用。它自动探测 OpenDesign 模型网关 `amr-link.open-design.ai` 的可用边缘节点，在 DSH 设置页展示每个节点的可用性与耗时，让你选择首选节点，并固定到系统 hosts，减少 DSH 调用 OpenDesign 模型时反复出现的 `TIMEOUT` / `ECONNRESET` 重试。

## 本版本（v1.2.1）更新
- **修复节点选择页候选只有一个的问题**：此前候选完全依赖 `dns.resolve4`（c-ares 直连 DNS）返回的 A 记录；如果本机/沙箱 DNS 只返回一个 IP、或 c-ares 查询失败而系统解析正常，页面就只剩一个或零个候选。
- 现在候选发现依次合并：
  1. 当前首选（页面保存的选择或配置 `preferredIp`）；
  2. `dns.resolve4` 返回的全部 A 记录；
  3. 当 A 记录少于两个或查询失败时，用系统 `dns.lookup`（getaddrinfo/NSS）重试并合并；
  4. 仍不足两个时，补充两个已知历史 Cloudflare 边缘 IP `104.21.45.58`、`172.67.210.105` 一并参与 HTTPS 探测（不会未经探测直接使用）。
- 设置页在使用了历史候选时显示说明及 DNS/lookup 错误码；状态接口新增 `dnsRecords`、`lookupRecords`、`dnsError`、`lookupError`、`usedKnownFallback` 便于排查。
- 其他功能与 v1.2.0 相同：节点选择设置页、首选/回退语义、无写权限提示卡（插件目录、CLI 路径与可复制 sudo 命令）、选择持久化 `$DSH_HOME/opendesign-netfix/selection.json`、Windows/Linux 支持。
- 单元测试 67 项全部通过（新增候选合并/历史兜底/真实解析路径测试）。

## 支持平台与版本
- Windows 10/11（需管理员权限写 hosts，写后自动 `ipconfig /flushdns`）
- Linux（需能写 `/etc/hosts`，root 或使用页面提供的 sudo 助手）
- DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`）

## 安装/更新
在 DeepSeek Harness (DSH) 的 **Plugins → Add plugin** 输入：

- `https://github.com/dikt-dev/dsh-opendesign-netfix`（最新代码）
- 固定本版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.2.1`
- 或下载本页面附件 `dsh-opendesign-netfix-1.2.1.tgz`（DSH 可直接选择 `.tgz` 压缩包）。
- 更新后刷新 DSH 页面，打开 **Settings → OpenDesign 网络**，点“重新探测”。

## 历史版本
- v1.2.0：新增节点选择设置页与同源 Host 路由。
- v1.1.1：将 `engines.dsh` 放宽到 `^0.3.0-rc.4`，支持 DSH 0.3.0-rc.4。
- v1.1.0：新增 Linux 支持与提权助手 CLI。
- v1.0.0：初版，仅支持 Windows。

## 许可证
MIT
