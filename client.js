window.__ModuleLoader__.load({
  id: 'dsh-opendesign-netfix',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const API = {
      status: '/api/opendesign-netfix/status',
      probe: '/api/opendesign-netfix/probe',
      select: '/api/opendesign-netfix/select',
      candidates: '/api/opendesign-netfix/candidates',
      candidatesRemove: '/api/opendesign-netfix/candidates/remove',
    }

    const ZH = {
      sectionLabel: 'OpenDesign 网络',
      title: 'OpenDesign 网络节点',
      subtitle: '自动探测 amr-link.open-design.ai 的可用边缘节点；选择节点后立即生效。',
      refresh: '重新探测',
      refreshing: '探测中…',
      refreshStatus: '刷新状态',
      loading: '正在加载插件状态…',
      loadFailed: '无法读取插件状态：{detail}。',
      retry: '重试',
      errNetwork: '网络请求失败，请检查 DSH 连接后重试。',
      errTimeout: '请求超时，请稍后重试。',
      errHttp: '请求失败（HTTP {status}）。',
      probeFailed: '探测失败：{detail}。',
      probed: '探测完成，结果已更新。',
      rateLimited: '探测过于频繁，请稍候再试。',
      currentPin: '当前 hosts 固定',
      notPinned: '未写入',
      mode: '选择模式',
      modeUser: '用户首选',
      modeConfig: '配置文件首选',
      modeAuto: '自动（最快健康）',
      lastProbe: '上次探测',
      notProbed: '尚未完成',
      autoRecheck: '自动复测',
      everyN: '每 {n} 分钟',
      startupOnly: '仅启动时',
      permTitle: '无法自动写入 hosts',
      permPinActive: '当前固定 IP 已生效（可能由 sudo 助手写入）。更换节点后如需自动生效，仍需写入权限，或继续用下方命令。',
      permDescLinux: 'DSH 当前进程没有写入 {hosts} 的权限{suffix}。你可以先选好节点，然后执行下面的提权命令应用更改；插件不会自行提权。',
      permDescWindows: 'DSH 当前进程不能写入 hosts 文件{suffix}。请以管理员身份运行 DSH，或在管理员终端中执行下面的命令应用更改。',
      deniedSuffix: '（{code}）',
      pluginDir: '插件目录',
      cliPath: 'CLI 助手',
      hostsPath: 'hosts 文件',
      selectionFile: '选择状态文件',
      applyCommand: '写入所选节点（需管理员/root 权限）',
      removeCommand: '移除托管块（需管理员/root 权限）',
      statusCommand: '查看状态（只读）',
      windowsApplyNote: '在管理员终端中运行：',
      copy: '复制',
      copied: '已复制',
      copyFailed: '复制失败，请手动选中文本复制。',
      copiedToast: '已复制到剪贴板。',
      detailsToggle: '插件目录与命令行',
      nodesTitle: '候选节点',
      nodesSource: '候选来自该域名的 DNS A 记录、配置首选、已保存选择和当前固定 IP；探测由本机 DSH Host 执行。',
      autoModeHint: '当前为自动模式：未指定首选，插件会固定到最快的健康节点。点击可用节点即可设为首选。',
      ok: '可用',
      unavailable: '不可用',
      timeout: '超时',
      connectionReset: '连接重置',
      recommended: '最快',
      selectedBadge: '首选',
      pinnedBadge: '当前固定',
      latency: '{ms} ms',
      httpStatus: 'HTTP {status}',
      clearSelection: '清除我的选择',
      clearWithConfig: '清除我的选择（回到配置文件首选）',
      restoringAuto: '恢复中…',
      selecting: '应用中…',
      fallbackSelected: '你首选的 {selected} 当前不可用，已临时回退到 {effective}；恢复后会自动切回。',
      fallbackPreferred: '首选节点 {preferred} 当前不可用，已临时使用 {effective}。',
      allUnhealthy: '所有候选节点当前均不可用；已保留现有 hosts 映射。',
      noCandidates: '无法获得候选节点{dns}。请稍后重试。',
      dnsErrorDetail: '（DNS：{code}）',
      probePending: '还没有探测结果。点击“重新探测”开始。',
      pinMismatch: '当前 hosts 固定的 {pin} 与最新选择 {effective} 不一致；请查看权限提示或点击“重新探测”。',
      fallbackSource: '本机 DNS 返回的可用 A 记录不足两个{dns}，已自动补充已知的历史候选 IP 一并探测（不会直接使用，需探测通过）。',
      dnsErrorPart: '（{codes}）',
      dnsErrorPair: 'dns={dns}，lookup={lookup}',
      selectSaved: '已选择 {ip} 为首选节点。',
      selectionSavedNoPerm: '已保存选择，但当前进程无写权限；请按提示执行命令应用更改。',
      selectionCleared: '已清除我的选择，恢复为 {mode}。',
      selectionUnhealthy: '节点 {ip} 当前不可用，未保存选择。',
      selectFailed: '应用选择失败：{detail}。',
      statusRefreshed: '状态已刷新。',
      radioLabel: '设 {ip} 为首选节点',
      manualTitle: '手动添加节点',
      manualDesc: '输入公网 IPv4，插件会立即通过 HTTPS 测试该地址；测试通过后才会加入候选，可再设为首选。',
      manualPlaceholder: '例如 104.21.45.58',
      manualAdd: '测试并添加',
      manualTesting: '测试中…',
      manualInvalid: '请输入合法的 IPv4 地址。',
      manualAdded: '已添加 {ip}（{ms} ms），可在列表中设为首选。',
      manualAddedNoMs: '已添加 {ip}，可在列表中设为首选。',
      errInvalidIp: '节点地址必须是合法的 IPv4 地址。',
      errNonPublicIp: '只能添加公网 IPv4 地址（私网、回环、保留地址不可添加）。',
      errAlreadyExists: '该地址已在候选列表中，直接选择即可。',
      errTooMany: '自定义候选最多 {n} 个，请先移除不用的节点。',
      errUnhealthy: '节点 {ip} 测试不可用（{reason}），未添加。',
      errAddFailed: '添加失败：{detail}。',
      manualBadge: '手动',
      remove: '移除',
      removing: '移除中…',
      removed: '已移除自定义节点 {ip}。',
      removedAndCleared: '已移除自定义节点 {ip}，并清除了对应首选。',
      errRemoveFailed: '移除失败：{detail}。',
      sourcesTitle: '候选来源诊断',
      sourcesSummary: '共 {total} 个来源，{ok} 个成功',
      sourceKindSystem: '本机 DNS',
      sourceKindLookup: 'OS lookup',
      sourceKindDns: 'UDP DNS',
      sourceKindDoh: 'DoH',
      sourceReturned: '返回：{ips}',
      sourceNoRecords: '无 A 记录',
      sourceErrorLine: '{error} · {ms} ms',
      sourceOkLine: '{ms} ms',
      manualNote: '手动添加的节点会保留在候选中直到你移除它；只有实时 HTTPS 测试通过才会加入。',
    }

    const EN = {
      sectionLabel: 'OpenDesign network',
      title: 'OpenDesign network nodes',
      subtitle: 'Automatically probes healthy edge nodes for amr-link.open-design.ai. Your choice takes effect immediately.',
      refresh: 'Probe again',
      refreshing: 'Probing…',
      refreshStatus: 'Refresh status',
      loading: 'Loading plugin status…',
      loadFailed: 'Could not read plugin status: {detail}.',
      retry: 'Retry',
      errNetwork: 'Network request failed. Check the DSH connection and try again.',
      errTimeout: 'The request timed out. Please try again.',
      errHttp: 'Request failed (HTTP {status}).',
      probeFailed: 'Probe failed: {detail}.',
      probed: 'Probe finished; results updated.',
      rateLimited: 'Probing too frequently; please wait a moment.',
      currentPin: 'Pinned in hosts',
      notPinned: 'Not pinned',
      mode: 'Selection mode',
      modeUser: 'User preferred',
      modeConfig: 'Config preferred',
      modeAuto: 'Automatic (fastest healthy)',
      lastProbe: 'Last probe',
      notProbed: 'Not finished yet',
      autoRecheck: 'Auto re-probe',
      everyN: 'Every {n} min',
      startupOnly: 'Startup only',
      permTitle: 'Cannot update hosts automatically',
      permPinActive: 'The pinned IP is already active (possibly written by the sudo helper). Changing nodes automatically later still needs write permission, or use the commands below again.',
      permDescLinux: 'This DSH process cannot write {hosts}{suffix}. You can still choose a node, then run the command below to apply it. The plugin never escalates privileges itself.',
      permDescWindows: 'This DSH process cannot write the hosts file{suffix}. Run DSH as administrator, or run the command below in an elevated terminal to apply the change.',
      deniedSuffix: ' ({code})',
      pluginDir: 'Plugin directory',
      cliPath: 'CLI helper',
      hostsPath: 'Hosts file',
      selectionFile: 'Selection file',
      applyCommand: 'Apply the selected node (elevated/root)',
      removeCommand: 'Remove the managed block (elevated/root)',
      statusCommand: 'Show status (read-only)',
      windowsApplyNote: 'Run in an elevated terminal:',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Copy failed; select the text and copy it manually.',
      copiedToast: 'Copied to clipboard.',
      detailsToggle: 'Plugin directory and command line',
      nodesTitle: 'Candidate nodes',
      nodesSource: 'Candidates come from the domain’s DNS A records, configured preference, saved selection and current pin. Probing runs on this DSH Host.',
      autoModeHint: 'Automatic mode: no preferred node is saved, so the plugin pins the fastest healthy one. Click any healthy node to make it preferred.',
      ok: 'Healthy',
      unavailable: 'Unavailable',
      timeout: 'Timed out',
      connectionReset: 'Connection reset',
      recommended: 'Fastest',
      selectedBadge: 'Preferred',
      pinnedBadge: 'Pinned',
      latency: '{ms} ms',
      httpStatus: 'HTTP {status}',
      clearSelection: 'Clear my choice',
      clearWithConfig: 'Clear my choice (fall back to config preference)',
      restoringAuto: 'Restoring…',
      selecting: 'Applying…',
      fallbackSelected: 'Your preferred node {selected} is unavailable right now, so {effective} is temporarily used. It will switch back automatically when {selected} recovers.',
      fallbackPreferred: 'The preferred node {preferred} is unavailable right now; {effective} is used temporarily.',
      allUnhealthy: 'All candidate nodes are unavailable right now; the existing hosts mapping is kept.',
      noCandidates: 'No candidate nodes were found{dns}. Please try again later.',
      dnsErrorDetail: ' (DNS: {code})',
      probePending: 'No probe results yet. Click “Probe again” to start.',
      pinMismatch: 'The hosts pin {pin} does not match the latest choice {effective}. Check the permission notice or probe again.',
      fallbackSource: 'The local DNS returned fewer than two usable A records{dns}, so known historical candidate IPs were added to the probe as well (they are probed, never used blindly).',
      dnsErrorPart: ' ({codes})',
      dnsErrorPair: 'dns={dns}, lookup={lookup}',
      selectSaved: 'Selected {ip} as the preferred node.',
      selectionSavedNoPerm: 'Your choice was saved, but this process cannot write hosts. Run the command shown above to apply it.',
      selectionCleared: 'Cleared your choice; now using {mode}.',
      selectionUnhealthy: 'Node {ip} is unavailable; your choice was not saved.',
      selectFailed: 'Could not apply the choice: {detail}.',
      statusRefreshed: 'Status refreshed.',
      radioLabel: 'Make {ip} the preferred node',
      manualTitle: 'Add a node manually',
      manualDesc: 'Enter a public IPv4 address. The plugin tests it over HTTPS immediately and only adds it when reachable; you can then make it preferred.',
      manualPlaceholder: 'e.g. 104.21.45.58',
      manualAdd: 'Test and add',
      manualTesting: 'Testing…',
      manualInvalid: 'Enter a valid IPv4 address.',
      manualAdded: 'Added {ip} ({ms} ms). You can make it preferred in the list.',
      manualAddedNoMs: 'Added {ip}. You can make it preferred in the list.',
      errInvalidIp: 'The node address must be a valid IPv4 address.',
      errNonPublicIp: 'Only public IPv4 addresses can be added (private, loopback and reserved ranges are rejected).',
      errAlreadyExists: 'This address is already a candidate; select it directly.',
      errTooMany: 'At most {n} custom candidates are allowed. Remove an unused node first.',
      errUnhealthy: 'Node {ip} failed the test ({reason}) and was not added.',
      errAddFailed: 'Could not add the node: {detail}.',
      manualBadge: 'Manual',
      remove: 'Remove',
      removing: 'Removing…',
      removed: 'Removed custom node {ip}.',
      removedAndCleared: 'Removed custom node {ip} and cleared its preference.',
      errRemoveFailed: 'Could not remove the node: {detail}.',
      sourcesTitle: 'Candidate discovery diagnostics',
      sourcesSummary: '{ok} of {total} sources succeeded',
      sourceKindSystem: 'System DNS',
      sourceKindLookup: 'OS lookup',
      sourceKindDns: 'UDP DNS',
      sourceKindDoh: 'DoH',
      sourceReturned: 'Returned: {ips}',
      sourceNoRecords: 'No A records',
      sourceErrorLine: '{error} · {ms} ms',
      sourceOkLine: '{ms} ms',
      manualNote: 'A manually added node stays in the candidates until you remove it; it is added only after passing a live HTTPS test.',
    }

    function tt(lang, key, vars) {
      const dict = lang === 'zh' ? ZH : EN
      let s = dict[key] !== undefined ? dict[key] : (ZH[key] !== undefined ? ZH[key] : key)
      if (vars) {
        for (const name of Object.keys(vars)) s = s.split('{' + name + '}').join(String(vars[name]))
      }
      return s
    }

    function detectLang() {
      try {
        const lang = document.documentElement.lang || (typeof navigator !== 'undefined' ? navigator.language : '') || 'zh'
        return String(lang).toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch { return 'zh' }
    }

    function useLang() {
      const [lang, setLang] = useState(detectLang)
      useEffect(() => {
        const read = () => setLang(detectLang())
        let observer = null
        try {
          observer = new MutationObserver(read)
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
        } catch {}
        try { window.addEventListener('languagechange', read) } catch {}
        read()
        return () => {
          try { if (observer) observer.disconnect() } catch {}
          try { window.removeEventListener('languagechange', read) } catch {}
        }
      }, [])
      return lang
    }

    async function apiFetch(path, init, timeoutMs) {
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      let timer = null
      if (controller) timer = setTimeout(() => { try { controller.abort() } catch {} }, timeoutMs || 30000)
      try {
        const options = Object.assign({ credentials: 'same-origin' }, init || {})
        if (controller) options.signal = controller.signal
        const response = await fetch(path, options)
        let body = null
        try { body = await response.json() } catch {}
        return { ok: response.ok, status: response.status, body, networkError: null }
      } catch (error) {
        return { ok: false, status: 0, body: null, networkError: error && error.name === 'AbortError' ? 'timeout' : 'network' }
      } finally {
        if (timer) clearTimeout(timer)
      }
    }

    function formatClock(ms, lang) {
      try {
        return new Date(ms).toLocaleTimeString(lang === 'zh' ? 'zh-CN' : 'en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
      } catch { return '' }
    }

    function reasonText(lang, candidate) {
      if (candidate.ok) return ''
      if (candidate.error === 'TIMEOUT') return tt(lang, 'timeout')
      if (candidate.error === 'ECONNRESET') return tt(lang, 'connectionReset')
      return candidate.error || tt(lang, 'unavailable')
    }

    function errorText(lang, code) {
      if (code === 'TIMEOUT') return tt(lang, 'timeout')
      if (code === 'ECONNRESET') return tt(lang, 'connectionReset')
      return code || tt(lang, 'unavailable')
    }

    function networkDetail(lang, result) {
      if (result.networkError === 'timeout') return tt(lang, 'errTimeout')
      if (result.networkError) return tt(lang, 'errNetwork')
      if (result.body && result.body.message) return String(result.body.message)
      return tt(lang, 'errHttp', { status: result.status })
    }

    const CSS = [
      '.onf-root{display:flex;flex-direction:column;gap:16px;min-width:0;padding:4px 0 28px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55}',
      '.onf-root *{box-sizing:border-box}',
      '.onf-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}',
      '.onf-head-text{min-width:0;flex:1 1 260px}',
      '.onf-title{margin:0;font-size:20px;font-weight:650;line-height:1.3;letter-spacing:-.01em}',
      '.onf-sub{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.55}',
      '.onf-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.onf-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease}',
      '.onf-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
      '.onf-btn:focus-visible,.onf-copy:focus-visible,.onf-linkbtn:focus-visible,.onf-radio:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.onf-btn:disabled{opacity:.55;cursor:default}',
      '.onf-btn.onf-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
      '.onf-btn.onf-small{height:28px;padding:0 10px;font-size:12px}',
      '.onf-linkbtn{border:0;background:transparent;padding:0;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12.5px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}',
      '.onf-linkbtn:disabled{opacity:.55;cursor:default}',
      '.onf-spin{width:13px;height:13px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:onf-spin .8s linear infinite;flex:none}',
      '@keyframes onf-spin{to{transform:rotate(360deg)}}',
      '.onf-banner{border-radius:12px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}',
      '.onf-banner.onf-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 48%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 9%,var(--dsw-alias-bg-layer-1))}',
      '.onf-banner.onf-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1))}',
      '.onf-banner-head{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13.5px}',
      '.onf-banner-mark{display:inline-flex;align-items:center;justify-content:center;flex:none;width:18px;height:18px;border-radius:50%;border:1.5px solid currentColor;font-size:11px;font-weight:700;line-height:1}',
      '.onf-banner.onf-warn .onf-banner-head,.onf-banner.onf-warn .onf-banner-mark{color:var(--dsw-alias-state-warn-label)}',
      '.onf-banner.onf-error .onf-banner-head,.onf-banner.onf-error .onf-banner-mark{color:var(--dsw-alias-state-error-primary)}',
      '.onf-banner p{margin:0;color:var(--dsw-alias-label-primary);font-size:12.5px}',
      '.onf-note{color:var(--dsw-alias-label-secondary);font-size:12px;margin:0}',
      '.onf-pathrow{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.onf-pathlabel{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-weight:500}',
      '.onf-code{display:flex;align-items:flex-start;gap:8px;margin:0;padding:8px 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-primary);word-break:break-all;white-space:pre-wrap;min-width:0}',
      '.onf-code-text{flex:1;min-width:0;user-select:text}',
      '.onf-copy{flex:none;height:24px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l3);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1;cursor:pointer;white-space:nowrap}',
      '.onf-copy:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.onf-copy.onf-done{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,transparent)}',
      '.onf-cmds{display:flex;flex-direction:column;gap:8px}',
      '.onf-cmdlabel{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}',
      '.onf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}',
      '.onf-meta{border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:9px 12px;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '.onf-meta-label{font-size:11px;color:var(--dsw-alias-label-secondary);letter-spacing:.01em}',
      '.onf-meta-value{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}',
      '.onf-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace}',
      '.onf-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}',
      '.onf-section-title{margin:0;font-size:13.5px;font-weight:650}',
      '.onf-list{display:flex;flex-direction:column;gap:8px}',
      '.onf-node{display:flex;align-items:center;gap:12px;padding:12px 14px;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);transition:border-color .15s ease,background .15s ease}',
      '.onf-node:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.onf-node.onf-selected{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-layer-1));box-shadow:0 0 0 1px var(--dsw-alias-brand-primary)}',
      '.onf-node.onf-dead{opacity:.72}',
      '.onf-radio{flex:none;width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}',
      '.onf-radio:disabled{cursor:default}',
      '.onf-node-main{flex:1 1 180px;min-width:0;display:flex;flex-direction:column;gap:4px}',
      '.onf-node-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.onf-ip{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:14px;font-weight:650;letter-spacing:-.01em;overflow-wrap:anywhere}',
      '.onf-node-sub{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);font-size:12px;min-height:18px}',
      '.onf-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:600;line-height:1;white-space:nowrap;border:.5px solid transparent}',
      '.onf-badge.onf-ok{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 30%,transparent)}',
      '.onf-badge.onf-bad{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 11%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 28%,transparent)}',
      '.onf-badge.onf-brand{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 11%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,transparent)}',
      '.onf-badge.onf-neutral{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}',
      '.onf-node-side{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:4px;text-align:right}',
      '.onf-latency{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}',
      '.onf-http{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.onf-inline-warn{margin:0;padding:9px 12px;border-radius:9px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 42%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,transparent);color:var(--dsw-alias-state-warn-label);font-size:12.5px}',
      '.onf-inline-err{margin:0;padding:9px 12px;border-radius:9px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 42%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12.5px}',
      '.onf-notice{margin:0;padding:9px 12px;border-radius:9px;font-size:12.5px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '.onf-notice.onf-ok{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 40%,transparent);color:var(--dsw-alias-state-success-primary)}',
      '.onf-notice.onf-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent);color:var(--dsw-alias-state-warn-label)}',
      '.onf-notice.onf-err{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);color:var(--dsw-alias-state-error-primary)}',
      '.onf-details{border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:0 14px}',
      '.onf-details>summary{list-style:none;cursor:pointer;padding:12px 0;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary);display:flex;align-items:center;justify-content:space-between;gap:8px;user-select:none}',
      '.onf-details>summary::-webkit-details-marker{display:none}',
      '.onf-details>summary::after{content:"+";font-weight:500;color:var(--dsw-alias-label-secondary);font-size:15px;line-height:1}',
      '.onf-details[open]>summary::after{content:"−"}',
      '.onf-details-body{display:flex;flex-direction:column;gap:12px;padding:2px 0 14px}',
      '.onf-clear-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
      '.onf-footer{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:1.6}',
      '.onf-skeleton{height:16px;border-radius:6px;background:var(--dsw-alias-bg-skeleton);animation:onf-pulse 1.4s ease-in-out infinite}',
      '.onf-skeleton.onf-row{height:62px;border-radius:12px;width:100%}',
      '.onf-skeleton-wrap{display:flex;flex-direction:column;gap:8px}',
      '.onf-skeleton.onf-w40{width:40%}.onf-skeleton.onf-w65{width:65%}',
      '@keyframes onf-pulse{0%,100%{opacity:.55}50%{opacity:1}}',
      '.onf-manual{border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:8px}',
      '.onf-manual-title{margin:0;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary)}',
      '.onf-manual-form{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.onf-input{flex:1 1 180px;min-width:0;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;outline:none}',
      '.onf-input::placeholder{color:var(--dsw-alias-label-tertiary)}',
      '.onf-input:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.onf-input:disabled{opacity:.55;cursor:default}',
      '.onf-linkbtn.onf-danger{color:var(--dsw-alias-state-error-primary)}',
      '.onf-source{display:flex;flex-direction:column;gap:2px;padding:7px 0;border-top:.5px solid var(--dsw-alias-border-l2);font-size:12px}',
      '.onf-source:first-child{border-top:0;padding-top:0}',
      '.onf-source-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:600}',
      '.onf-source-name{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-weight:500;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}',
      '.onf-source-detail{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px}',
      '.onf-source-detail.onf-ok{color:var(--dsw-alias-state-success-primary)}',
      '.onf-source-detail.onf-bad{color:var(--dsw-alias-state-error-primary)}',
      '.onf-srcline{color:var(--dsw-alias-label-tertiary);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;min-width:0}',
      '@media (max-width:560px){.onf-root{gap:13px}.onf-node{flex-wrap:wrap;padding:12px}.onf-node-side{flex:none;flex-direction:row;align-items:center;text-align:left;gap:8px;width:100%;padding-left:28px}.onf-head{gap:10px}.onf-title{font-size:18px}.onf-manual-form{flex-direction:column;align-items:stretch}.onf-input{flex:1 1 auto;width:100%}.onf-manual-form .onf-btn{width:100%}}',
      '@media (prefers-reduced-motion:reduce){.onf-spin,.onf-skeleton{animation:none}.onf-btn,.onf-node{transition:none}}',
    ].join('\n')

    function CopyButton(props) {
      const { lang, text, label, copiedKey, copyKey, onCopy } = props
      const done = copiedKey === copyKey
      return h('button', {
        type: 'button',
        className: 'onf-copy' + (done ? ' onf-done' : ''),
        onClick: () => onCopy(text, copyKey),
        'aria-label': (done ? tt(lang, 'copied') : tt(lang, 'copy')) + ' ' + label,
        title: done ? tt(lang, 'copied') : tt(lang, 'copy'),
      }, done ? tt(lang, 'copied') : tt(lang, 'copy'))
    }

    function CodeRow(props) {
      const { lang, label, value, copyKey, copiedKey, onCopy, showCopy = true } = props
      return h('div', { className: 'onf-pathrow' },
        h('span', { className: 'onf-pathlabel' }, label),
        h('div', { className: 'onf-code' },
          h('span', { className: 'onf-code-text onf-mono' }, value),
          showCopy ? h(CopyButton, { lang, text: value, label, copiedKey, copyKey, onCopy }) : null,
        ),
      )
    }

    function CommandRow(props) {
      const { lang, label, value, copyKey, copiedKey, onCopy } = props
      return h('div', { className: 'onf-cmds' },
        h('div', { className: 'onf-cmdlabel' }, h('span', null, label)),
        h('div', { className: 'onf-code' },
          h('span', { className: 'onf-code-text onf-mono' }, value),
          h(CopyButton, { lang, text: value, label, copiedKey, copyKey, onCopy }),
        ),
      )
    }

    function StatusMeta(props) {
      const { label, value, mono } = props
      return h('div', { className: 'onf-meta' },
        h('span', { className: 'onf-meta-label' }, label),
        h('span', { className: 'onf-meta-value' + (mono ? ' onf-mono' : '') }, value),
      )
    }

    function PermissionBanner(props) {
      const { lang, status, copiedKey, onCopy } = props
      const isWin = status.platform === 'windows'
      const code = status.lastWrite && status.lastWrite.code ? status.lastWrite.code : ''
      const suffix = code ? tt(lang, 'deniedSuffix', { code }) : ''
      const pinnedActive = !!(status.currentPin && status.effectiveIp && status.currentPin.ip === status.effectiveIp)
      return h('section', { className: 'onf-banner onf-warn', 'aria-label': tt(lang, 'permTitle') },
        h('div', { className: 'onf-banner-head' }, h('span', { className: 'onf-banner-mark', 'aria-hidden': 'true' }, '!'), h('span', null, tt(lang, 'permTitle'))),
        h('p', null, pinnedActive ? tt(lang, 'permPinActive') : (isWin ? tt(lang, 'permDescWindows', { suffix }) : tt(lang, 'permDescLinux', { hosts: status.hostsPath, suffix }))),
        h(CodeRow, { lang, label: tt(lang, 'pluginDir'), value: status.pluginDir, copyKey: 'banner-pluginDir', copiedKey, onCopy }),
        isWin
          ? h('p', { className: 'onf-note' }, tt(lang, 'windowsApplyNote'))
          : h('p', { className: 'onf-note' }, tt(lang, 'applyCommand') + ' / ' + tt(lang, 'removeCommand')),
        h(CommandRow, { lang, label: isWin ? 'apply' : tt(lang, 'applyCommand'), value: status.commands.apply, copyKey: 'banner-apply', copiedKey, onCopy }),
        h(CommandRow, { lang, label: isWin ? 'remove' : tt(lang, 'removeCommand'), value: status.commands.remove, copyKey: 'banner-remove', copiedKey, onCopy }),
      )
    }

    function DetailsSection(props) {
      const { lang, status, copiedKey, onCopy } = props
      return h('details', { className: 'onf-details' },
        h('summary', null, tt(lang, 'detailsToggle')),
        h('div', { className: 'onf-details-body' },
          h(CodeRow, { lang, label: tt(lang, 'pluginDir'), value: status.pluginDir, copyKey: 'details-pluginDir', copiedKey, onCopy }),
          h(CodeRow, { lang, label: tt(lang, 'cliPath'), value: status.cliPath, copyKey: 'details-cliPath', copiedKey, onCopy }),
          h(CodeRow, { lang, label: tt(lang, 'hostsPath'), value: status.hostsPath, copyKey: 'details-hostsPath', copiedKey, onCopy }),
          h(CodeRow, { lang, label: tt(lang, 'selectionFile'), value: status.selectionFile, copyKey: 'details-selectionFile', copiedKey, onCopy }),
          h(CommandRow, { lang, label: tt(lang, 'applyCommand'), value: status.commands.apply, copyKey: 'details-apply', copiedKey, onCopy }),
          h(CommandRow, { lang, label: tt(lang, 'removeCommand'), value: status.commands.remove, copyKey: 'details-remove', copiedKey, onCopy }),
          h(CommandRow, { lang, label: tt(lang, 'statusCommand'), value: status.commands.status, copyKey: 'details-status', copiedKey, onCopy }),
        ),
      )
    }

    function NodeRow(props) {
      const { lang, candidate, status, busyKey, onSelect, onRemove } = props
      const selected = status.selectedIp === candidate.ip
      const pinned = !!(status.currentPin && status.currentPin.ip === candidate.ip)
      const badges = []
      if (selected) badges.push(h('span', { key: 'sel', className: 'onf-badge onf-brand' }, tt(lang, 'selectedBadge')))
      else if (candidate.recommended) badges.push(h('span', { key: 'rec', className: 'onf-badge onf-brand' }, tt(lang, 'recommended')))
      if (pinned) badges.push(h('span', { key: 'pin', className: 'onf-badge onf-neutral' }, tt(lang, 'pinnedBadge')))
      if (candidate.manual) badges.push(h('span', { key: 'manual', className: 'onf-badge onf-neutral' }, tt(lang, 'manualBadge')))
      const busy = busyKey !== null && busyKey !== undefined
      const disabled = !candidate.ok || busy
      const rowClass = 'onf-node' + (selected ? ' onf-selected' : '') + (!candidate.ok ? ' onf-dead' : '')
      const inputId = 'onf-node-' + candidate.ip.replace(/\./g, '-')
      return h('div', { className: rowClass },
        h('input', {
          id: inputId,
          type: 'radio',
          name: 'onf-node',
          className: 'onf-radio',
          checked: selected,
          disabled,
          'aria-label': tt(lang, 'radioLabel', { ip: candidate.ip }),
          onChange: () => { if (candidate.ok && !busy) onSelect(candidate.ip) },
        }),
        h('div', { className: 'onf-node-main' },
          h('div', { className: 'onf-node-top' },
            h('label', { htmlFor: inputId, className: 'onf-ip' }, candidate.ip),
            h('span', { className: 'onf-badge ' + (candidate.ok ? 'onf-ok' : 'onf-bad') }, candidate.ok ? tt(lang, 'ok') : tt(lang, 'unavailable')),
            badges,
          ),
          h('div', { className: 'onf-node-sub' },
            candidate.ok
              ? h('span', null, tt(lang, 'httpStatus', { status: candidate.status !== null && candidate.status !== undefined ? candidate.status : '-' }))
              : h('span', null, reasonText(lang, candidate)),
            busy && busyKey === candidate.ip ? h('span', null, h('span', { className: 'onf-spin', 'aria-hidden': 'true' }), ' ' + tt(lang, 'selecting')) : null,
            candidate.sources && candidate.sources.length > 0 ? h('span', { className: 'onf-srcline', title: candidate.sources.join(', ') }, candidate.sources.slice(0, 4).join(' · ') + (candidate.sources.length > 4 ? ' +' + (candidate.sources.length - 4) : '')) : null,
          ),
        ),
        h('div', { className: 'onf-node-side' },
          candidate.ok && candidate.ms !== null && candidate.ms !== undefined
            ? h('span', { className: 'onf-latency' }, tt(lang, 'latency', { ms: candidate.ms }))
            : h('span', { className: 'onf-latency' }, '—'),
          h('span', { className: 'onf-http' }, selected ? tt(lang, 'selectedBadge') : (candidate.ok ? tt(lang, 'ok') : reasonText(lang, candidate))),
          candidate.manual ? h('button', {
            type: 'button',
            className: 'onf-linkbtn onf-danger',
            disabled: busy || busyKey === 'manual-add',
            'aria-label': tt(lang, 'remove') + ' ' + candidate.ip,
            onClick: () => { if (!busy) onRemove(candidate.ip) },
          }, busyKey === 'remove:' + candidate.ip ? tt(lang, 'removing') : tt(lang, 'remove')) : null,
        ),
      )
    }

    function CandidateSourceDiagnostics(props) {
      const { lang, status } = props
      const sources = status && status.lastProbe && Array.isArray(status.lastProbe.sources) ? status.lastProbe.sources : []
      if (sources.length === 0) return null
      const okCount = sources.filter((s) => s.ok).length
      const kindLabel = (kind) => kind === 'system' ? tt(lang, 'sourceKindSystem') : kind === 'lookup' ? tt(lang, 'sourceKindLookup') : kind === 'dns' ? tt(lang, 'sourceKindDns') : kind === 'doh' ? tt(lang, 'sourceKindDoh') : String(kind)
      return h('details', { className: 'onf-details' },
        h('summary', null, tt(lang, 'sourcesTitle') + ' · ' + tt(lang, 'sourcesSummary', { total: sources.length, ok: okCount })),
        h('div', { className: 'onf-details-body' },
          sources.map((s, index) => h('div', { key: index, className: 'onf-source' },
            h('div', { className: 'onf-source-head' },
              h('span', { className: 'onf-badge ' + (s.ok ? 'onf-ok' : 'onf-bad') }, kindLabel(s.kind)),
              h('span', { className: 'onf-source-name' }, String(s.name || '')),
              h('span', { className: 'onf-source-detail ' + (s.ok ? 'onf-ok' : 'onf-bad') }, s.ok ? tt(lang, 'sourceOkLine', { ms: s.ms }) : tt(lang, 'sourceErrorLine', { error: s.error || 'ERROR', ms: s.ms })),
            ),
            s.ok ? h('div', { className: 'onf-source-detail' }, s.ips && s.ips.length ? tt(lang, 'sourceReturned', { ips: s.ips.join(', ') }) : tt(lang, 'sourceNoRecords')) : null,
          )),
        ),
      )
    }

    function SettingsSection() {
      const lang = useLang()
      const [status, setStatus] = useState(null)
      const [loading, setLoading] = useState(true)
      const [probing, setProbing] = useState(false)
      const [busyKey, setBusyKey] = useState(null)
      const [manualInput, setManualInput] = useState('')
      const [notice, setNotice] = useState(null)
      const [copiedKey, setCopiedKey] = useState(null)
      const [loadError, setLoadError] = useState(null)
      const mounted = useRef(true)
      const probingRef = useRef(false)
      const busyRef = useRef(false)
      const noticeTimer = useRef(null)
      const copyTimer = useRef(null)

      const showNotice = useCallback((kind, key, vars) => {
        if (noticeTimer.current) clearTimeout(noticeTimer.current)
        setNotice({ kind, key, vars: vars || null })
        noticeTimer.current = setTimeout(() => { if (mounted.current) setNotice(null) }, 4500)
      }, [])

      const applyStatus = useCallback((next) => {
        if (mounted.current && next) setStatus(next)
      }, [])

      const refreshStatus = useCallback(async (silent) => {
        const r = await apiFetch(API.status, { method: 'GET' }, 12000)
        if (!mounted.current) return null
        if (r.ok && r.body) {
          setStatus(r.body)
          setLoadError(null)
          if (!silent) showNotice('ok', 'statusRefreshed')
          return r.body
        }
        const detail = networkDetail(lang, r)
        setLoadError(detail)
        if (!silent) showNotice('err', 'loadFailed', { detail })
        return null
      }, [lang, showNotice])

      const runProbe = useCallback(async (silent) => {
        if (probingRef.current) return
        probingRef.current = true
        setProbing(true)
        const r = await apiFetch(API.probe, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, 35000)
        probingRef.current = false
        if (!mounted.current) return
        setProbing(false)
        if (r.ok && r.body && r.body.status) {
          setStatus(r.body.status)
          setLoadError(null)
          if (!silent) showNotice('ok', 'probed')
          return
        }
        if (r.status === 429) {
          if (r.body && r.body.status) setStatus(r.body.status)
          if (!silent) showNotice('warn', 'rateLimited')
          return
        }
        const expected = status && status.lastProbe && status.lastProbe.candidates
        if (!expected || expected.length === 0) {
          // no previous results to show; surface the failure to the user
          if (!silent) showNotice('err', 'probeFailed', { detail: networkDetail(lang, r) })
        } else {
          showNotice('err', 'probeFailed', { detail: networkDetail(lang, r) })
        }
      }, [lang, showNotice, status])

      useEffect(() => {
        mounted.current = true
        let cancelled = false
        const boot = async () => {
          setLoading(true)
          const r = await apiFetch(API.status, { method: 'GET' }, 12000)
          if (cancelled || !mounted.current) return
          if (!r.ok || !r.body) {
            setLoadError(networkDetail(lang, r))
            setLoading(false)
            return
          }
          setStatus(r.body)
          setLoadError(null)
          setLoading(false)
          const lp = r.body.lastProbe
          if (!lp || !lp.at || Date.now() - lp.at > 60000) {
            setProbing(true)
            probingRef.current = true
            const p = await apiFetch(API.probe, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, 35000)
            probingRef.current = false
            if (cancelled || !mounted.current) return
            setProbing(false)
            if (p.ok && p.body && p.body.status) { setStatus(p.body.status); setLoadError(null) }
            else if (p.status === 429 && p.body && p.body.status) setStatus(p.body.status)
            else if (!p.ok) setLoadError(networkDetail(lang, p))
          }
        }
        boot()
        return () => {
          cancelled = true
          mounted.current = false
          if (noticeTimer.current) clearTimeout(noticeTimer.current)
          if (copyTimer.current) clearTimeout(copyTimer.current)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      const onCopy = useCallback(async (text, key) => {
        let ok = false
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text)
            ok = true
          } else {
            const area = document.createElement('textarea')
            area.value = text
            area.setAttribute('readonly', '')
            area.style.position = 'fixed'
            area.style.top = '-1000px'
            area.style.opacity = '0'
            document.body.appendChild(area)
            area.select()
            ok = !!(document.execCommand && document.execCommand('copy'))
            document.body.removeChild(area)
          }
        } catch { ok = false }
        if (!mounted.current) return
        if (ok) {
          setCopiedKey(key)
          if (copyTimer.current) clearTimeout(copyTimer.current)
          copyTimer.current = setTimeout(() => { if (mounted.current) setCopiedKey((prev) => (prev === key ? null : prev)) }, 1600)
          showNotice('ok', 'copiedToast')
        } else {
          showNotice('err', 'copyFailed')
        }
      }, [showNotice])

      const onSelect = useCallback(async (ip) => {
        if (busyRef.current) return
        busyRef.current = true
        const key = ip === null ? 'auto' : ip
        setBusyKey(key)
        const r = await apiFetch(API.select, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ip }) }, 35000)
        busyRef.current = false
        if (!mounted.current) return
        setBusyKey(null)
        if (r.ok && r.body) {
          if (r.body.status) setStatus(r.body.status)
          if (r.body.applied === false) {
            showNotice('warn', 'selectionSavedNoPerm')
          } else if (ip === null) {
            const src = r.body.status ? r.body.status.selectionSource : 'auto'
            const mode = src === 'config' ? tt(lang, 'modeConfig') : tt(lang, 'modeAuto')
            showNotice('ok', 'selectionCleared', { mode })
          } else {
            showNotice('ok', 'selectSaved', { ip })
          }
          return
        }
        if (r.body && r.body.status) setStatus(r.body.status)
        if (r.status === 409 || (r.body && r.body.error === 'UNHEALTHY')) {
          if (ip !== null) showNotice('err', 'selectionUnhealthy', { ip })
          else showNotice('err', 'selectFailed', { detail: networkDetail(lang, r) })
        } else if (r.status === 0) {
          showNotice('err', r.networkError === 'timeout' ? 'errTimeout' : 'errNetwork')
        } else {
          showNotice('err', 'selectFailed', { detail: networkDetail(lang, r) })
        }
      }, [lang, showNotice])

      const addManual = useCallback(async () => {
        if (busyRef.current) return
        const ip = manualInput.trim()
        if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
          showNotice('err', 'manualInvalid')
          return
        }
        busyRef.current = true
        setBusyKey('manual-add')
        const r = await apiFetch(API.candidates, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ip }) }, 35000)
        busyRef.current = false
        if (!mounted.current) return
        setBusyKey(null)
        if (r.ok && r.body) {
          if (r.body.status) setStatus(r.body.status)
          setManualInput('')
          const ms = r.body.probe && typeof r.body.probe.ms === 'number' ? r.body.probe.ms : null
          if (ms === null) showNotice('ok', 'manualAddedNoMs', { ip })
          else showNotice('ok', 'manualAdded', { ip, ms })
          return
        }
        if (r.body && r.body.status) setStatus(r.body.status)
        const code = r.body && r.body.error
        if (code === 'INVALID_IP') showNotice('err', 'errInvalidIp')
        else if (code === 'NON_PUBLIC_IP') showNotice('err', 'errNonPublicIp')
        else if (code === 'ALREADY_EXISTS') showNotice('err', 'errAlreadyExists')
        else if (code === 'TOO_MANY') showNotice('err', 'errTooMany', { n: (r.body.status && r.body.status.maxCustomCandidates) || 10 })
        else if (code === 'UNHEALTHY') showNotice('err', 'errUnhealthy', { ip, reason: errorText(lang, r.body.probe && r.body.probe.error) })
        else if (r.status === 0) showNotice('err', r.networkError === 'timeout' ? 'errTimeout' : 'errNetwork')
        else showNotice('err', 'errAddFailed', { detail: networkDetail(lang, r) })
      }, [manualInput, lang, showNotice])

      const removeManual = useCallback(async (ip) => {
        if (busyRef.current) return
        busyRef.current = true
        setBusyKey('remove:' + ip)
        const r = await apiFetch(API.candidatesRemove, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ip }) }, 35000)
        busyRef.current = false
        if (!mounted.current) return
        setBusyKey(null)
        if (r.ok && r.body) {
          if (r.body.status) setStatus(r.body.status)
          showNotice('ok', r.body.clearedSelection ? 'removedAndCleared' : 'removed', { ip })
          return
        }
        if (r.body && r.body.status) setStatus(r.body.status)
        if (r.status === 0) showNotice('err', r.networkError === 'timeout' ? 'errTimeout' : 'errNetwork')
        else showNotice('err', 'errRemoveFailed', { detail: networkDetail(lang, r) })
      }, [lang, showNotice])

      if (loading) {
        return h('div', { className: 'onf-root', 'aria-busy': 'true' },
          h('style', null, CSS),
          h('div', { className: 'onf-head' }, h('div', { className: 'onf-head-text' }, h('h2', { className: 'onf-title' }, tt(lang, 'title')), h('p', { className: 'onf-sub' }, tt(lang, 'subtitle')))),
          h('div', { className: 'onf-skeleton-wrap', 'aria-label': tt(lang, 'loading') }, h('div', { className: 'onf-skeleton onf-w40' }), h('div', { className: 'onf-skeleton onf-row' }), h('div', { className: 'onf-skeleton onf-row' })),
          h('p', { className: 'onf-note' }, tt(lang, 'loading')),
        )
      }

      if (!status) {
        return h('div', { className: 'onf-root' },
          h('style', null, CSS),
          h('div', { className: 'onf-head' }, h('div', { className: 'onf-head-text' }, h('h2', { className: 'onf-title' }, tt(lang, 'title')), h('p', { className: 'onf-sub' }, tt(lang, 'subtitle')))),
          h('section', { className: 'onf-banner onf-error' },
            h('div', { className: 'onf-banner-head' }, h('span', { className: 'onf-banner-mark', 'aria-hidden': 'true' }, '!'), h('span', null, tt(lang, 'loadFailed', { detail: loadError || tt(lang, 'errNetwork') }))),
            h('div', null, h('button', { type: 'button', className: 'onf-btn', onClick: () => { setLoading(true); refreshStatus(false).then((s) => { if (mounted.current) { if (s) setLoading(false); else setLoading(false) } }) } }, tt(lang, 'retry'))),
          ),
        )
      }

      const st = status
      const candidates = st.lastProbe && st.lastProbe.candidates ? st.lastProbe.candidates : []
      const ready = candidates.filter((c) => c.ok)
      const lastWriteFailed = !!(st.lastWrite && st.lastWrite.ok === false)
      const showPermission = !st.writable || lastWriteFailed
      const pinMatches = !!(st.currentPin && st.effectiveIp && st.currentPin.ip === st.effectiveIp)
      const pinMismatch = !!(st.currentPin && st.effectiveIp && !pinMatches)
      const modeLabel = st.selectionSource === 'user' ? tt(lang, 'modeUser') : st.selectionSource === 'config' ? tt(lang, 'modeConfig') : tt(lang, 'modeAuto')
      const busy = busyKey !== null
      const noCandidates = st.lastProbe && candidates.length === 0
      const noneHealthy = st.lastProbe && candidates.length > 0 && ready.length === 0
      const dnsErrors = []
      if (st.lastProbe && st.lastProbe.dnsError) dnsErrors.push('dns=' + st.lastProbe.dnsError)
      if (st.lastProbe && st.lastProbe.lookupError) dnsErrors.push('lookup=' + st.lastProbe.lookupError)

      return h('div', { className: 'onf-root' },
        h('style', null, CSS),
        h('header', { className: 'onf-head' },
          h('div', { className: 'onf-head-text' },
            h('h2', { className: 'onf-title' }, tt(lang, 'title')),
            h('p', { className: 'onf-sub' }, tt(lang, 'subtitle')),
          ),
          h('div', { className: 'onf-actions' },
            h('button', { type: 'button', className: 'onf-btn', disabled: probing || busy, onClick: () => { void refreshStatus(false) } }, tt(lang, 'refreshStatus')),
            h('button', { type: 'button', className: 'onf-btn onf-primary', disabled: probing || busy, onClick: () => { void runProbe(false) } },
              probing ? h('span', { className: 'onf-spin', 'aria-hidden': 'true' }) : null,
              probing ? tt(lang, 'refreshing') : tt(lang, 'refresh'),
            ),
          ),
        ),

        notice ? h('div', { className: 'onf-notice onf-' + notice.kind, role: 'status', 'aria-live': 'polite' }, h('span', null, tt(lang, notice.key, notice.vars))) : null,

        loadError && st ? h('p', { className: 'onf-inline-err', role: 'alert' }, tt(lang, 'probeFailed', { detail: loadError })) : null,

        showPermission ? h(PermissionBanner, { lang, status: st, copiedKey, onCopy }) : null,

        h('div', { className: 'onf-grid' },
          h(StatusMeta, { label: tt(lang, 'currentPin'), value: st.currentPin ? st.currentPin.ip : tt(lang, 'notPinned'), mono: !!st.currentPin }),
          h(StatusMeta, { label: tt(lang, 'mode'), value: modeLabel }),
          h(StatusMeta, { label: tt(lang, 'lastProbe'), value: st.lastProbe && st.lastProbe.at ? formatClock(st.lastProbe.at, lang) : tt(lang, 'notProbed') }),
          h(StatusMeta, { label: tt(lang, 'autoRecheck'), value: st.refreshMinutes > 0 ? tt(lang, 'everyN', { n: st.refreshMinutes }) : tt(lang, 'startupOnly') }),
        ),

        pinMismatch ? h('p', { className: 'onf-inline-warn' }, tt(lang, 'pinMismatch', { pin: st.currentPin.ip, effective: st.effectiveIp })) : null,

        h('section', { 'aria-label': tt(lang, 'nodesTitle'), style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('div', { className: 'onf-section-head' },
            h('h3', { className: 'onf-section-title' }, tt(lang, 'nodesTitle')),
            st.selectedIp ? h('button', {
              type: 'button',
              className: 'onf-linkbtn',
              disabled: busy || probing,
              onClick: () => { void onSelect(null) },
            }, busyKey === 'auto' ? tt(lang, 'restoringAuto') : (st.configuredPreferredIp ? tt(lang, 'clearWithConfig') : tt(lang, 'clearSelection'))) : null,
          ),
          st.lastProbe && st.lastProbe.at ? null : h('p', { className: 'onf-note' }, tt(lang, 'probePending')),
          probing && candidates.length === 0 ? h('div', { className: 'onf-skeleton-wrap', 'aria-hidden': 'true' }, h('div', { className: 'onf-skeleton onf-row' }), h('div', { className: 'onf-skeleton onf-row' })) : null,
          candidates.length > 0 ? h('div', { className: 'onf-list', role: 'radiogroup', 'aria-label': tt(lang, 'nodesTitle') },
            candidates.map((c) => h(NodeRow, { key: c.ip, lang, candidate: c, status: st, busyKey, onSelect: (ip) => { void onSelect(ip) }, onRemove: (ip) => { void removeManual(ip) } })),
          ) : null,
          noCandidates ? h('p', { className: 'onf-inline-warn' }, tt(lang, 'noCandidates', { dns: st.lastProbe.dnsError ? tt(lang, 'dnsErrorDetail', { code: st.lastProbe.dnsError }) : '' })) : null,
          noneHealthy ? h('p', { className: 'onf-inline-warn' }, tt(lang, 'allUnhealthy')) : null,
          st.lastProbe && st.lastProbe.usedKnownFallback ? h('p', { className: 'onf-note', role: 'status' }, tt(lang, 'fallbackSource', { dns: dnsErrors.length > 0 ? tt(lang, 'dnsErrorPart', { codes: dnsErrors.join(', ') }) : '' })) : null,
          st.lastProbe && candidates.length > 0 ? h('p', { className: 'onf-note' }, tt(lang, 'nodesSource')) : null,
          !st.selectedIp && st.selectionSource === 'auto' && ready.length > 0 ? h('p', { className: 'onf-note' }, tt(lang, 'autoModeHint')) : null,
          st.selectedIp && st.selectionFallback ? h('p', { className: 'onf-inline-warn', role: 'status' }, tt(lang, 'fallbackSelected', { selected: st.selectedIp, effective: st.effectiveIp })) : null,
          !st.selectedIp && st.selectionSource === 'config' && st.preferredFallback ? h('p', { className: 'onf-inline-warn', role: 'status' }, tt(lang, 'fallbackPreferred', { preferred: st.preferredIp, effective: st.effectiveIp })) : null,
          h('div', { className: 'onf-manual' },
            h('h4', { className: 'onf-manual-title' }, tt(lang, 'manualTitle')),
            h('p', { className: 'onf-note' }, tt(lang, 'manualDesc')),
            h('form', { className: 'onf-manual-form', onSubmit: (event) => { event.preventDefault(); void addManual() } },
              h('input', {
                className: 'onf-input',
                type: 'text',
                inputMode: 'decimal',
                autoComplete: 'off',
                spellCheck: false,
                placeholder: tt(lang, 'manualPlaceholder'),
                value: manualInput,
                disabled: busy || probing,
                'aria-label': tt(lang, 'manualTitle'),
                onChange: (event) => setManualInput(event.target.value),
              }),
              h('button', { type: 'submit', className: 'onf-btn', disabled: busy || probing },
                busyKey === 'manual-add' ? h('span', { className: 'onf-spin', 'aria-hidden': 'true' }) : null,
                busyKey === 'manual-add' ? tt(lang, 'manualTesting') : tt(lang, 'manualAdd'),
              ),
            ),
            h('p', { className: 'onf-note' }, tt(lang, 'manualNote')),
          ),
        ),

        h(CandidateSourceDiagnostics, { lang, status: st }),

        h(DetailsSection, { lang, status: st, copiedKey, onCopy }),

        h('p', { className: 'onf-footer' }, 'dsh-opendesign-netfix v' + st.version + ' · ' + tt(lang, 'nodesSource')),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          ctx.inject(['locale'], (scope) => {
            try {
              const loc = scope.locale
              if (!loc || typeof loc.register !== 'function') return
              ctx.effect(() => {
                try {
                  return loc.register('opendesign-netfix', { zh: ZH, en: EN })
                } catch (cause) {
                  console.warn('[opendesign-netfix] locale dictionary could not be registered', cause)
                  return () => {}
                }
              }, 'opendesign-netfix: locale dictionary')
            } catch (cause) {
              console.warn('[opendesign-netfix] locale service unavailable', cause)
            }
          })
        } catch {}
        ctx.effect(() => {
          try {
            return ctx.slots.inject('settings.section', () => ctx.slots.register({
              name: 'settings.section',
              id: 'opendesign-netfix',
              order: 32,
              label: () => tt(detectLang(), 'sectionLabel'),
            }, SettingsSection))
          } catch (cause) {
            console.error('[opendesign-netfix] could not register the settings section', cause)
            return () => {}
          }
        }, 'opendesign-netfix: settings section')
      },
    }
  },
})
