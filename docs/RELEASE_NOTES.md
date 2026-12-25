# dsh-opendesign-netfix v1.3.0 · DeepSeek Harness (DSH) 插件

> **这是一个 DeepSeek Harness (DSH) 插件**（Host + Web 设置页），不是独立应用。它通过多个 DNS/DoH 来源自动发现 OpenDesign 模型网关 `amr-link.open-design.ai` 的可用边缘节点，在 DSH 设置页展示每个节点的可用性与耗时，支持选择首选节点或手动测试并添加任意公网 IP，然后固定到系统 hosts，减少 DSH 调用 OpenDesign 模型时反复出现的 `TIMEOUT` / `ECONNRESET` 重试。

## 本版本（v1.3.0）更新
- **多 DNS/DoH 候选发现**：新增 `lib/dns-discovery.js`，每次探测并发查询本机系统 DNS 与公共 UDP DNS（默认 `223.5.5.5`、`119.29.29.29`、`8.8.8.8`、`1.1.1.1`）、DoH JSON 端点（默认 `dns.alidns.com/resolve`、`doh.pub/dns-query`、`cloudflare-dns.com/dns-query`、`dns.google/resolve`），去重合并全部 A 记录；每个来源独立超时、失败隔离并记录耗时/错误。
- 新增配置项 `dnsServers`、`dohEndpoints`、`dnsTimeoutMs`（默认 2500 ms，500–10000 ms，可设为 `[]` 禁用公共来源）。系统解析不足两个时仍保留 `dns.lookup` 与两个历史 Cloudflare IP 兜底；候选总数上限 16。
- **手动添加并测试任意 IP**：设置页新增「手动添加节点」表单；输入公网 IPv4 后点「测试并添加」，Host 立即做 HTTPS 钉 IP 探测，通过才保存到 `$DSH_HOME/opendesign-netfix/custom-candidates.json`（最多 10 个）并重新探测。私网、回环、链路本地、CGNAT、组播、保留地址与非法地址会被拒绝；现有 DNS/手动候选重复添加会提示已在列表；不可用节点返回原因且不保存。手动候选行带「手动」徽标与「移除」按钮；移除当前首选时同时清除选择并重新选优/回退。
- **候选来源诊断**：节点区下方新增折叠面板「候选来源诊断」，列出每个来源的类型、地址、成功/失败、耗时、返回 IP 或错误码；`status` API 返回 `sources`、每个候选的 `sources`/`manual`/`removable`。CLI `probe`/`status` 与 `scripts/live-probe.mjs` 同步输出来源、自定义候选和标签。
- 新增同源路由 `POST /api/opendesign-netfix/candidates`（测试并添加）与 `POST /api/opendesign-netfix/candidates/remove`（移除）；原有 status/probe/select 行为不变。
- 单元测试 95 项全部通过（新增多来源解析/DoH 解析/超时隔离、候选合并优先级与上限、公网 IP 校验、自定义候选存储、service 添加/移除/去重/EACCES、路由与客户端加载器测试）。

## 支持平台与版本
- Windows 10/11（需管理员权限写 hosts，写后自动 `ipconfig /flushdns`）
- Linux（需能写 `/etc/hosts`，root 或使用页面提供的 sudo 助手）
- DeepSeek Harness `0.3.0-rc.4` 及以上同系列（`engines.dsh: ^0.3.0-rc.4`）

## 安装/更新
在 DeepSeek Harness (DSH) 的 **Plugins → Add plugin** 输入：

- `https://github.com/dikt-dev/dsh-opendesign-netfix`（最新代码）
- 固定本版本：`https://github.com/dikt-dev/dsh-opendesign-netfix#v1.3.0`
- 或下载本页面附件 `dsh-opendesign-netfix-1.3.0.tgz`（DSH 可直接选择 `.tgz` 压缩包）。
- 更新后刷新 DSH 页面，打开 **Settings → OpenDesign 网络**；节点列表下方可见「手动添加节点」与「候选来源诊断」。

## 历史版本
- v1.2.1：修复候选节点只有一个的问题，新增系统 DNS 回退与历史候选兜底。
- v1.2.0：新增节点选择设置页与同源 Host 路由。
- v1.1.1：将 `engines.dsh` 放宽到 `^0.3.0-rc.4`，支持 DSH 0.3.0-rc.4。
- v1.1.0：新增 Linux 支持与提权助手 CLI。
- v1.0.0：初版，仅支持 Windows。

## 许可证
MIT
