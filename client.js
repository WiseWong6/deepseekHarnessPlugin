window.__ModuleLoader__.load({
  id: '@local/dsh-insight',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const e = React.createElement
    const NS = 'dsh-insight'
    // DSH's own UI kit supplies the dropdown, buttons and segmented control, so
    // the header reads like the rest of the app instead of native form controls.
    // A missing kit falls back to plain markup rather than blanking the page.
    let ui = null
    try {
      ui = require('@deepseek-ai/dsh-client-ui-primitives/client')
    } catch (error) {
      console.warn('[dsh-insight] DSH UI primitives unavailable, using native controls', error)
    }

    const ZH = {
      'nav.title': '数据看板',
      'view.tab': '轨迹洞察',
      'view.overview': '轨迹总览',
      'view.original': '原始轨迹',
      'common.loading': '正在读取看板…',
      'common.loadingHint': '首次读取会扫描本机会话日志，可能需要十余秒',
      'common.retry': '重试',
      'common.refresh': '刷新',
      'common.noData': '暂无数据',
      'common.emptyRange': '所选范围内暂无记录',
      'common.copy': '复制',
      'common.copied': '已复制',
      'dash.workspace': '工作区筛选',
      'dash.workspaceCurrent': '工作区筛选：{name}',
      'dash.allWorkspaces': '全部工作区',
      'dash.today': '今天',
      'dash.7days': '近7天',
      'dash.30days': '近30天',
      'dash.range': '统计时段',
      'dash.error': '看板数据读取失败，请重试。',
      'dash.scopeAll': '全部会话（含子代理与侧会话）',
      'dash.scopeWorkspace': '工作区「{name}」及其子代理',
      'dash.scanErrors': '有 {count} 个会话读取失败，未计入',
      'dash.byTurnStart': '按轮次开始时间归集',
      'kpi.sessions': '活跃会话',
      'kpi.turns': '对话轮次',
      'kpi.tokens': '总 Token',
      'kpi.tokensComposition': '总 Token 构成',
      'kpi.tools': '工具调用',
      'kpi.duration': '累计耗时',
      'kpi.cacheHit': '缓存命中 {pct}',
      'kpi.coverage': '有效 {valid}/{total} 轮',
      'kpi.noTokens': '暂无用量记录',
      'kpi.durationHint': '已结束轮次的开始到结束时间之和',
      'token.uncached': '无缓存输入',
      'token.output': '输出',
      'token.cacheRead': '缓存读',
      'token.cacheWrite': '缓存写',
      'trend.daily': '每日用量',
      'trend.hourly': '分时用量',
      'trend.token': 'Token',
      'trend.duration': '耗时',
      'trend.noData': '暂无有效用量',
      'heat.title': '活跃时段',
      'heat.noData': '暂无调用',
      'heat.low': '少',
      'heat.high': '多',
      'heat.tip': '周{day} {hour}:00 · {count} 次',
      'heat.aria': '每周工具调用热力图',
      'week.mon': '一',
      'week.tue': '二',
      'week.wed': '三',
      'week.thu': '四',
      'week.fri': '五',
      'week.sat': '六',
      'week.sun': '日',
      'dur.title': '耗时分布',
      'dur.model': '模型',
      'dur.tool': '工具',
      'dur.other': '其他',
      'dur.sum': '分段合计',
      'dur.hint': '模型与工具区间可能有重叠；其他为累计耗时的剩余部分',
      'dur.noTiming': '暂无有效计时',
      'projects.title': '工作区分布',
      'projects.turns': '轮次',
      'projects.unassigned': '未归属工作区',
      'rank.models': '模型用量',
      'rank.presets': '模式分布',
      'rank.skills': '技能加载',
      'rank.tools': '工具调用',
      'rank.tokenSuffix': 'Token',
      'rank.turnSuffix': '轮',
      'rank.callsSuffix': '次',
      'rank.empty': '暂无记录',
      'traj.badge': '已加载轨迹',
      'traj.turns': '对话轮次',
      'traj.duration': '累计耗时',
      'traj.tokens': 'Token',
      'traj.tools': '工具调用',
      'traj.overview': '轮次总览',
      'traj.chooseMetric': '切换图表指标',
      'traj.turn': '第 {n} 轮',
      'traj.turnMeta': '{tools} 次工具 · {tokens} Token',
      'traj.nodeDirectory': '节点目录',
      'traj.nodes': '节点',
      'traj.noNodes': '本轮没有可显示的节点',
      'traj.noTrajectory': '暂无执行轨迹',
      'traj.loadedNote': '仅统计已加载到当前视图的轨迹；切回「原始轨迹」可查看完整事件账本。',
      'traj.coverageTime': '已计时 {timed}/{total}',
      'traj.coverageTokens': '有效 {measured}/{total}',
      'traj.originalHint': '切到 DSH 原生事件账本',
      'traj.switchOriginal': '切到原始轨迹',
      'traj.type.user': '用户',
      'traj.type.assistant': '模型回复',
      'traj.type.tool': '工具调用',
      'traj.type.steering': '引导',
      'traj.type.context': '上下文',
      'traj.type.retry': '模型重试',
      'traj.type.error': '错误',
      'traj.type.maxtokens': 'Token 上限',
      'traj.type.compaction': '压缩',
      'traj.type.command': '命令',
      'traj.type.unknown': '事件',
      'traj.status.running': '运行中',
      'traj.status.failed': '失败',
      'traj.status.ok': '成功',
      'traj.status.aborted': '已中止',
      'traj.status.error': '失败',
      'traj.field.turn': '轮次',
      'traj.field.step': '步骤',
      'traj.field.callId': '调用 ID',
      'traj.field.tool': '工具',
      'traj.field.status': '状态',
      'traj.field.time': '时间',
      'traj.field.usage': '用量',
      'traj.field.reason': '结束原因',
      'traj.field.compacted': '被压缩项',
      'traj.field.tokensSaved': '压缩前 Token',
      'traj.input': '输入',
      'traj.output': '输出',
      'traj.noInput': '无输入内容',
      'traj.noOutput': '无输出内容',
      'traj.missingTiming': '未记录耗时',
      'traj.turnCollapsed': '收起本轮',
      'traj.turnExpanded': '展开本轮',
      'traj.loadEarlier': '加载更早轨迹',
      'traj.more': '还有 {count} 项未显示',
      'traj.copiedNode': '已复制节点文本',
      'traj.noDetail': '在左侧选择一条节点查看详情',
      'traj.emptyHint': '当前会话没有可展示的轨迹节点',
      'traj.fullStats': '会话投影：{turns} 轮 · 模型 {llm} · 工具 {tool} · Token {tokens}',
    }

    const EN = {
      'nav.title': 'Data dashboard',
      'view.tab': 'Trajectory insight',
      'view.overview': 'Trajectory overview',
      'view.original': 'Original trajectory',
      'common.loading': 'Reading dashboard…',
      'common.loadingHint': 'The first read scans local session logs and can take a few seconds',
      'common.retry': 'Retry',
      'common.refresh': 'Refresh',
      'common.noData': 'No data',
      'common.emptyRange': 'Nothing recorded in this range',
      'common.copy': 'Copy',
      'common.copied': 'Copied',
      'dash.workspace': 'Workspace filter',
      'dash.workspaceCurrent': 'Workspace filter: {name}',
      'dash.allWorkspaces': 'All workspaces',
      'dash.today': 'Today',
      'dash.7days': '7 days',
      'dash.30days': '30 days',
      'dash.range': 'Time range',
      'dash.error': 'Could not read the dashboard. Please retry.',
      'dash.scopeAll': 'All sessions (subagents and side sessions included)',
      'dash.scopeWorkspace': 'Workspace “{name}” and its subagents',
      'dash.scanErrors': '{count} sessions could not be read and were omitted',
      'dash.byTurnStart': 'Attributed by turn start time',
      'kpi.sessions': 'Active sessions',
      'kpi.turns': 'Conversation turns',
      'kpi.tokens': 'Total tokens',
      'kpi.tokensComposition': 'Token composition',
      'kpi.tools': 'Tool calls',
      'kpi.duration': 'Total time',
      'kpi.cacheHit': 'Cache hit {pct}',
      'kpi.coverage': '{valid}/{total} turns measured',
      'kpi.noTokens': 'No usage recorded',
      'kpi.durationHint': 'Sum of start-to-end time for completed turns',
      'token.uncached': 'Uncached input',
      'token.output': 'Output',
      'token.cacheRead': 'Cache read',
      'token.cacheWrite': 'Cache write',
      'trend.daily': 'Daily usage',
      'trend.hourly': 'Hourly usage',
      'trend.token': 'Tokens',
      'trend.duration': 'Time',
      'trend.noData': 'No valid usage',
      'heat.title': 'Active hours',
      'heat.noData': 'No calls',
      'heat.low': 'Less',
      'heat.high': 'More',
      'heat.tip': '{day} {hour}:00 · {count} calls',
      'heat.aria': 'Weekly tool-call activity heatmap',
      'week.mon': 'Mon',
      'week.tue': 'Tue',
      'week.wed': 'Wed',
      'week.thu': 'Thu',
      'week.fri': 'Fri',
      'week.sat': 'Sat',
      'week.sun': 'Sun',
      'dur.title': 'Time breakdown',
      'dur.model': 'Model',
      'dur.tool': 'Tools',
      'dur.other': 'Other',
      'dur.sum': 'Parts total',
      'dur.hint': 'Model and tool intervals can overlap; Other is the remaining wall time',
      'dur.noTiming': 'No timing recorded',
      'projects.title': 'Workspace distribution',
      'projects.turns': 'Turns',
      'projects.unassigned': 'Unassigned workspace',
      'rank.models': 'Model usage',
      'rank.presets': 'Mode distribution',
      'rank.skills': 'Skills loaded',
      'rank.tools': 'Tool calls',
      'rank.tokenSuffix': 'tokens',
      'rank.turnSuffix': 'turns',
      'rank.callsSuffix': 'calls',
      'rank.empty': 'No records',
      'traj.badge': 'Loaded trajectory',
      'traj.turns': 'Conversation turns',
      'traj.duration': 'Total time',
      'traj.tokens': 'Tokens',
      'traj.tools': 'Tool calls',
      'traj.overview': 'Turn overview',
      'traj.chooseMetric': 'Switch chart metric',
      'traj.turn': 'Turn {n}',
      'traj.turnMeta': '{tools} tool calls · {tokens} tokens',
      'traj.nodeDirectory': 'Node directory',
      'traj.nodes': 'nodes',
      'traj.noNodes': 'No nodes in this turn',
      'traj.noTrajectory': 'No trajectory yet',
      'traj.loadedNote': 'Counts cover the trajectory loaded in this view. Switch to Original trajectory for the full event ledger.',
      'traj.coverageTime': '{timed}/{total} timed',
      'traj.coverageTokens': '{measured}/{total} measured',
      'traj.originalHint': 'Open the native DSH event ledger',
      'traj.switchOriginal': 'Open original trajectory',
      'traj.type.user': 'User',
      'traj.type.assistant': 'Model reply',
      'traj.type.tool': 'Tool call',
      'traj.type.steering': 'Steering',
      'traj.type.context': 'Context',
      'traj.type.retry': 'Model retry',
      'traj.type.error': 'Error',
      'traj.type.maxtokens': 'Token limit',
      'traj.type.compaction': 'Compaction',
      'traj.type.command': 'Command',
      'traj.type.unknown': 'Event',
      'traj.status.running': 'Running',
      'traj.status.failed': 'Failed',
      'traj.status.ok': 'OK',
      'traj.status.aborted': 'Aborted',
      'traj.status.error': 'Failed',
      'traj.field.turn': 'Turn',
      'traj.field.step': 'Step',
      'traj.field.callId': 'Call ID',
      'traj.field.tool': 'Tool',
      'traj.field.status': 'Status',
      'traj.field.time': 'Time',
      'traj.field.usage': 'Usage',
      'traj.field.reason': 'End reason',
      'traj.field.compacted': 'Shadowed items',
      'traj.field.tokensSaved': 'Shadowed tokens',
      'traj.input': 'Input',
      'traj.output': 'Output',
      'traj.noInput': 'No input',
      'traj.noOutput': 'No output',
      'traj.missingTiming': 'No timing recorded',
      'traj.turnCollapsed': 'Collapse turn',
      'traj.turnExpanded': 'Expand turn',
      'traj.loadEarlier': 'Load earlier trajectory',
      'traj.more': '{count} more not shown',
      'traj.copiedNode': 'Node text copied',
      'traj.noDetail': 'Select a node on the left to inspect it',
      'traj.emptyHint': 'This session has no trajectory nodes yet',
      'traj.fullStats': 'Session projection: {turns} turns · model {llm} · tools {tool} · tokens {tokens}',
    }

    const DICTS = { zh: ZH, en: EN, ja: EN, de: EN, es: EN, fr: EN, ru: EN, pt: EN }

    function translator(ctx) {
      const bound = ctx.locale.bind(NS)
      return (key, params) => {
        let value = key
        try { value = bound(key) ?? key } catch {}
        if (typeof value !== 'string' || value === key) value = ZH[key] ?? EN[key] ?? key
        if (params) value = value.replace(/\{(\w+)\}/g, (whole, name) => params[name] === undefined ? whole : String(params[name]))
        return value
      }
    }

    // ── tiny numeric helpers ────────────────────────────────────────────────
    function count(value) {
      if (value === null || value === undefined) return '—'
      if (!Number.isFinite(value)) return '—'
      if (Math.abs(value) < 1000) return String(Math.round(value))
      if (Math.abs(value) >= 999_500_000) return trimZero((value / 1e9).toFixed(1)) + 'B'
      if (Math.abs(value) >= 999_500) return trimZero((value / 1e6).toFixed(1)) + 'M'
      return trimZero((value / 1e3).toFixed(1)) + 'K'
    }
    function trimZero(text) { return text.replace(/\.0$/, '') }
    function elapsed(ms) {
      if (ms === null || ms === undefined) return '—'
      if (ms < 1000) return Math.max(0, Math.round(ms)) + 'ms'
      if (ms < 60_000) return trimZero((ms / 1000).toFixed(1)) + 's'
      const minutes = Math.floor(ms / 60_000)
      if (minutes < 60) return minutes + '分' + Math.floor((ms % 60_000) / 1000) + '秒'
      return Math.floor(minutes / 60) + '时' + String(minutes % 60).padStart(2, '0') + '分'
    }
    function percent(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—'
      return (value * 100).toFixed(1) + '%'
    }
    function clockTime(time) {
      const d = new Date(time)
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    }
    function withClock(time) {
      const d = new Date(time)
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0')
    }
    function clipboardCopy(text) {
      try { void navigator.clipboard?.writeText(text) } catch {}
    }
    function totalOfUsage(usage) {
      if (!usage || typeof usage !== 'object') return 0
      const n = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0
      return n(usage.inputTokens) + n(usage.outputTokens) + n(usage.cacheReadTokens) + n(usage.cacheWriteTokens)
    }
    function usageParts(usage) {
      if (!usage || typeof usage !== 'object') return null
      const n = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0
      const u = n(usage.inputTokens), o = n(usage.outputTokens), r = n(usage.cacheReadTokens), w = n(usage.cacheWriteTokens)
      if (u + o + r + w === 0) return null
      return { input: u, output: o, cacheRead: r, cacheWrite: w, total: u + o + r + w }
    }

    // ── global data dashboard ───────────────────────────────────────────────
    const WEEK_KEYS = ['week.mon', 'week.tue', 'week.wed', 'week.thu', 'week.fri', 'week.sat', 'week.sun']

    function IconInsight({ size = 16 }) {
      return e('svg', { width: size, height: size, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true },
        e('path', { d: 'M2.4 10c2.2-4 5-6 7.6-6s5.4 2 7.6 6c-2.2 4-5 6-7.6 6s-5.4-2-7.6-6Z', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' }),
        e('path', { d: 'M7 12.7V9.3M10 12.7V7.1M13 12.7V8.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
      )
    }

    const ALL_WORKSPACES = '__all__'
    const RANGE_OPTIONS = [['1', 'dash.today'], ['7', 'dash.7days'], ['30', 'dash.30days']]

    /** Workspace filter as DSH's own dropdown: a button that opens the shared Menu. */
    function WorkspaceMenu({ tr, value, onChange, workspaces }) {
      const [open, setOpen] = useState(false)
      const items = useMemo(() => [
        { id: ALL_WORKSPACES, label: tr('dash.allWorkspaces') },
        ...(workspaces ?? []).map((workspace) => ({ id: workspace.id, label: workspace.title })),
      ], [workspaces, tr])
      const selectedId = value === '' ? ALL_WORKSPACES : value
      const current = items.find((item) => item.id === selectedId) ?? items[0]
      const close = useCallback(() => setOpen(false), [])
      const choose = useCallback((id) => {
        setOpen(false)
        onChange(id === ALL_WORKSPACES ? '' : id)
      }, [onChange])
      return e('span', { className: 'hi-native' },
        e(ui.Menu, {
          open, items, selectedId, onSelect: choose, onClose: close,
          align: 'end', portal: true, maxVisibleRows: 10,
          anchor: e(ui.Button, {
            variant: 'outline', size: 'md', className: 'hi-ws-trigger',
            'aria-haspopup': 'menu', 'aria-expanded': open,
            'aria-label': tr('dash.workspaceCurrent', { name: current.label }),
            title: current.label,
            onClick: () => setOpen((previous) => !previous),
          },
            e('span', { className: 'hi-ws-label' }, current.label),
            e(ui.IconChevronDownOutlineRegular, { size: 14, className: 'hi-ws-chevron' + (open ? ' hi-ws-chevron-open' : '') }),
          ),
        }),
      )
    }

    function Header({ tr, days, setDays, workspaceId, setWorkspaceId, workspaces, loading, onRefresh }) {
      return e('header', { className: 'hi-head' },
        e('div', { className: 'hi-head-title' },
          e('h1', null, tr('nav.title')),
          e('span', { className: 'hi-chip' }, workspaceId
            ? tr('dash.scopeWorkspace', { name: workspaces.find((w) => w.id === workspaceId)?.title ?? workspaceId })
            : tr('dash.scopeAll')),
        ),
        e('div', { className: 'hi-head-actions' },
          e(WorkspaceMenu, { tr, value: workspaceId, onChange: setWorkspaceId, workspaces }),
          e('span', { className: 'hi-native' },
            e(ui.SegmentedControl, {
              id: 'hi-range', value: String(days), label: tr('dash.range'),
              options: RANGE_OPTIONS.map(([value, key]) => ({ value, label: tr(key) })),
              onChange: (next) => setDays(Number(next)),
            }),
          ),
          e('span', { className: 'hi-native' },
            e(ui.Button, {
              variant: 'outline', size: 'md', onClick: onRefresh, disabled: loading,
              icon: e(ui.IconRefreshOutlineRegular, { size: 16, className: loading ? 'hi-spin-icon' : undefined }),
            }, tr('common.refresh')),
          ),
        ),
      )
    }

    /** Header used only when the DSH UI kit cannot be required. */
    function LegacyHeader({ tr, days, setDays, workspaceId, setWorkspaceId, workspaces, loading, onRefresh }) {
      return e('header', { className: 'hi-head' },
        e('div', { className: 'hi-head-title' },
          e('h1', null, tr('nav.title')),
          e('span', { className: 'hi-chip' }, workspaceId
            ? tr('dash.scopeWorkspace', { name: workspaces.find((w) => w.id === workspaceId)?.title ?? workspaceId })
            : tr('dash.scopeAll')),
        ),
        e('div', { className: 'hi-head-actions' },
          e('label', { className: 'hi-select-wrap' },
            e('span', { className: 'hi-sr' }, tr('dash.workspace')),
            e('select', { className: 'hi-select', 'aria-label': tr('dash.workspace'), value: workspaceId, onChange: (event) => setWorkspaceId(event.target.value) },
              e('option', { value: '' }, tr('dash.allWorkspaces')),
              ...(workspaces ?? []).map((w) => e('option', { key: w.id, value: w.id }, w.title)),
            ),
          ),
          e('div', { className: 'hi-range', role: 'group', 'aria-label': tr('dash.range') },
            RANGE_OPTIONS.map(([value, key]) =>
              e('button', { key: value, type: 'button', 'aria-pressed': String(days) === value, onClick: () => setDays(Number(value)) }, tr(key)),
            ),
          ),
          e('button', { type: 'button', className: 'hi-button', onClick: onRefresh, disabled: loading }, tr('common.refresh')),
        ),
      )
    }

    function MetricSwitch({ tr, value, onChange }) {
      return e('div', { className: 'hi-metric-switch', role: 'group', 'aria-label': tr('traj.chooseMetric') },
        e('button', { type: 'button', 'aria-pressed': value === 'tokens', onClick: () => onChange('tokens') }, tr('trend.token')),
        e('span', { 'aria-hidden': true, className: 'hi-slash' }, '/'),
        e('button', { type: 'button', 'aria-pressed': value === 'duration', onClick: () => onChange('duration') }, tr('trend.duration')),
      )
    }

    function Kpi({ label, value, hint, tip, children }) {
      return e('div', { className: 'hi-kpi', title: tip },
        e('div', { className: 'hi-kpi-label' }, label),
        e('div', { className: 'hi-kpi-value' }, value),
        e('div', { className: 'hi-kpi-hint' }, hint ?? ''),
        children,
      )
    }

    function TokenBar({ tr, tokens }) {
      if (!tokens) return null
      const parts = [
        ['token.uncached', tokens.uncachedInput, 'hi-token-0'],
        ['token.output', tokens.output, 'hi-token-1'],
        ['token.cacheRead', tokens.cacheRead, 'hi-token-2'],
        ['token.cacheWrite', tokens.cacheWrite, 'hi-token-3'],
      ]
      return e('div', { className: 'hi-tokenbar' },
        e('div', { className: 'hi-tokenbar-track', 'aria-hidden': true },
          parts.map(([, value, cls]) => value > 0 ? e('i', { key: cls, className: cls, style: { width: (tokens.total > 0 ? value / tokens.total * 100 : 0) + '%' } }) : null),
        ),
        e('div', { className: 'hi-tokenbar-legend' },
          parts.map(([key, value]) => e('span', { key, title: count(value) + ' ' + tr('trend.token') },
            e('i', { className: 'hi-legend-dot ' + ({ 'token.uncached': 'hi-token-0', 'token.output': 'hi-token-1', 'token.cacheRead': 'hi-token-2', 'token.cacheWrite': 'hi-token-3' })[key] }),
            tr(key) + ' ' + count(value),
          )),
        ),
      )
    }

    function TokenComposition({ tr, tokens }) {
      if (!tokens) return null
      return e('section', { className: 'hi-section hi-token-section', 'aria-label': tr('kpi.tokens') },
        e('div', { className: 'hi-heading' },
          e('h2', null, tr('kpi.tokensComposition')),
          e('span', { className: 'hi-heading-sub' }, tr('kpi.cacheHit', { pct: tokens.total > 0 ? percent(tokens.cacheRead / (tokens.uncachedInput + tokens.cacheRead)) : '—' })),
        ),
        e(TokenBar, { tr, tokens }),
      )
    }

    function TrendPlot({ tr, data, metric, onMetricChange }) {
      const buckets = data.buckets ?? []
      const values = buckets.map((bucket) => metric === 'tokens' ? bucket.tokens : bucket.durationMs)
      const max = Math.max(0, ...values.map((value) => value ?? 0))
      const [hover, setHover] = useState(null)
      const [selected, setSelected] = useState(null)
      const chosen = selected !== null && selected < buckets.length
        ? selected
        : Math.max(0, values.findLastIndex((value) => value !== null))
      const read = hover !== null ? hover : chosen
      const fmt = metric === 'tokens' ? count : elapsed
      const stride = data.days === 1 ? 6 : buckets.length <= 7 ? 1 : 7
      const value = (i) => values[i]
      return e('div', { className: 'hi-trend' },
        e(TrendPlotHead, { tr, data, metric, read, onMetricChange }),
        e('div', { className: 'hi-chart-wrap' },
          max > 0 && e('div', { className: 'hi-chart-max' }, fmt(max)),
          e('div', {
            className: 'hi-chart', role: 'group',
            'aria-label': (data.days === 1 ? tr('trend.hourly') : tr('trend.daily')) + ' · ' + (metric === 'tokens' ? tr('trend.token') : tr('trend.duration')),
            onMouseLeave: () => setHover(null), onBlur: () => setHover(null),
          },
            !values.some((item) => item !== null) && e('div', { className: 'hi-chart-empty' }, tr('trend.noData')),
            buckets.map((bucket, i) => {
              const v = values[i]
              const height = v !== null && max > 0 ? Math.max(2, v / max * 100) : 0
              const label = metric === 'tokens' ? count(v) : elapsed(v)
              return e('button', {
                key: i, type: 'button', className: 'hi-chart-col',
                'aria-label': bucket.label + ' · ' + label,
                title: bucket.label + ' · ' + label,
                'aria-pressed': i === chosen,
                tabIndex: i === chosen ? 0 : -1,
                onMouseEnter: () => setHover(i), onFocus: () => setHover(i),
                onClick: () => setSelected(i),
              },
                e('span', { className: 'hi-chart-bar-track', 'aria-hidden': true },
                  v !== null && e('i', { className: 'hi-chart-bar', style: { height: height + '%' } }),
                ),
                (i === buckets.length - 1 || (i % stride === 0 && (stride === 1 || i < buckets.length - 2))) && e('span', { className: 'hi-chart-tick' }, bucket.label),
              )
            }),
          ),
        ),
      )
    }

    function TrendPlotHead({ tr, data, metric, read, onMetricChange }) {
      const b = data.buckets?.[read]
      const value = metric === 'tokens' ? b?.tokens : b?.durationMs
      return e('div', { className: 'hi-heading hi-heading-with-value' },
        e('h2', null, data.days === 1 ? tr('trend.hourly') : tr('trend.daily')),
        e('span', { className: 'hi-heading-sub hi-mono' }, b ? b.label + ' · ' + (value === null || value === undefined ? '—' : metric === 'tokens' ? count(value) : elapsed(value)) : '—'),
        e(MetricSwitch, { tr, value: metric, onChange: onMetricChange }),
      )
    }

    function TrendSection({ tr, data }) {
      const [metric, setMetric] = useState('tokens')
      return e('div', { className: 'hi-chart-section' }, e(TrendPlot, { tr, data, metric, onMetricChange: setMetric }))
    }

    function HeatSection({ tr, data }) {
      const heat = data.heat ?? []
      const [hover, setHover] = useState(null)
      const max = Math.max(0, ...heat)
      const peak = heat.indexOf(max)
      const tip = (index) => {
        const day = tr(WEEK_KEYS[Math.floor(index / 24)])
        return tr('heat.tip', { day, hour: String(index % 24).padStart(2, '0'), count: heat[index] ?? 0 })
      }
      const level = (value) => !value ? 0 : value <= max * .18 ? 1 : value <= max * .42 ? 2 : value <= max * .7 ? 3 : 4
      const read = hover !== null ? hover : (max > 0 ? peak : null)
      return e('div', { className: 'hi-chart-section' },
        e('div', { className: 'hi-heading hi-heading-end' },
          e('h2', null, tr('heat.title')),
          e('span', { className: 'hi-heading-sub hi-mono' }, read === null || max === 0 ? tr('heat.noData') : tip(read)),
        ),
        e('div', { className: 'hi-heat' },
          e('div', { className: 'hi-heat-week', 'aria-hidden': true }, WEEK_KEYS.map((key) => e('span', { key }, tr(key)))),
          e('div', { className: 'hi-heat-cells', role: 'group', 'aria-label': tr('heat.aria') },
            heat.map((value, index) => e('button', {
              key: index, type: 'button', className: 'hi-heat-cell', 'data-level': level(value),
              'aria-label': tip(index), title: tip(index),
              tabIndex: index === (max > 0 ? peak : 0) ? 0 : -1,
              onMouseEnter: () => setHover(index), onMouseLeave: () => setHover(null),
              onFocus: () => setHover(index), onBlur: () => setHover(null),
            })),
          ),
        ),
        e('div', { className: 'hi-heat-foot' },
          e('span', { className: 'hi-heat-scale' }, tr('heat.low'), [0, 1, 2, 3, 4].map((l) => e('i', { key: l, 'data-level': l })), tr('heat.high')),
          e('span', { className: 'hi-heat-hours hi-mono' }, e('span', null, '00'), e('span', null, '06'), e('span', null, '12'), e('span', null, '18'), e('span', null, '23')),
        ),
      )
    }

    function DurationSection({ tr, data }) {
      const { llmMs, toolMs, otherMs, wallMs } = data.duration
      const parts = [
        { key: 'dur.model', value: llmMs, cls: 'hi-dur-0' },
        { key: 'dur.tool', value: toolMs, cls: 'hi-dur-1' },
        { key: 'dur.other', value: otherMs, cls: 'hi-dur-2' },
      ]
      const total = parts.reduce((sum, part) => sum + part.value, 0)
      // One conic-gradient paint with hard stops: the segments share one layer,
      // so there are no seams between them and the result is a closed ring.
      // The hole is cut by a radial mask, so it shows the real page background.
      const colors = ['var(--dsw-alias-state-business-primary)', '#d97706', '#94a3b8']
      let offset = 0
      const stops = parts.map((part, index) => {
        const from = total > 0 ? offset / total * 100 : 0
        offset += part.value
        const to = total > 0 ? offset / total * 100 : 0
        return `${colors[index]} ${from}% ${to}%`
      })
      return e('div', null,
        e('div', { className: 'hi-heading' }, e('h2', null, tr('dur.title'))),
        total === 0
          ? e('div', { className: 'hi-empty-box' }, tr('dur.noTiming'))
          : e('div', { className: 'hi-duration' },
            e('div', {
              className: 'hi-donut', role: 'img', 'aria-label': tr('dur.title'), title: tr('dur.hint'),
              style: { background: `conic-gradient(${stops.join(', ')})` },
            },
              e('div', { className: 'hi-donut-hole' },
                e('b', null, elapsed(total)),
                e('span', null, tr('dur.sum')),
              ),
            ),
            e('div', { className: 'hi-dur-legend' },
              parts.map((part) => e('div', { key: part.key, className: 'hi-dur-row' },
                e('i', { className: 'hi-legend-dot ' + part.cls }),
                e('span', { className: 'hi-dur-name' }, tr(part.key)),
                e('span', { className: 'hi-mono' }, elapsed(part.value)),
                e('span', { className: 'hi-dur-pct hi-mono' }, total > 0 ? (part.value / total * 100).toFixed(1) + '%' : '—'),
              )),
            ),
          ),
        e('div', { className: 'hi-foot-hint' }, tr('dur.hint')),
      )
    }

    function RankList({ items, formatValue, maxItems = 12, sub = null }) {
      const shown = items.slice(0, maxItems)
      if (!shown.length) return e('div', { className: 'hi-letter-empty' }, '—')
      const peak = Math.max(...shown.map((item) => item.value ?? 0), 0)
      return e('div', { className: 'hi-ranks' },
        shown.map((item, index) => e('div', { key: index + item.name, className: 'hi-rank-row', title: sub ? sub(item) : undefined },
          e('span', { className: 'hi-rank-name' }, item.name),
          e('i', { className: 'hi-rank-track', 'aria-hidden': true }, e('i', { style: { width: (peak > 0 && item.value > 0 ? item.value / peak * 100 : 0) + '%' } })),
          e('span', { className: 'hi-rank-value hi-mono' }, formatValue(item.value)),
        )),
      )
    }

    function ProjectSection({ tr, data }) {
      const [metric, setMetric] = useState('tokens')
      const projects = (data.projects ?? []).map((p) => ({
        ...p,
        value: metric === 'tokens' ? p.tokens : p.turns,
      })).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
      const metricToggle = e('div', { className: 'hi-metric-switch', role: 'group', 'aria-label': tr('projects.title') },
        e('button', { type: 'button', 'aria-pressed': metric === 'tokens', onClick: () => setMetric('tokens') }, tr('trend.token')),
        e('span', { 'aria-hidden': true, className: 'hi-slash' }, '/'),
        e('button', { type: 'button', 'aria-pressed': metric === 'turns', onClick: () => setMetric('turns') }, tr('projects.turns')),
      )
      return e('div', null,
        e('div', { className: 'hi-heading hi-heading-end' },
          e('h2', null, tr('projects.title')),
          metricToggle,
        ),
        e(RankList, { items: projects.map((p) => ({ name: p.name, value: p.value })), formatValue: metric === 'tokens' ? count : (v) => count(v) + ' ' + tr('rank.turnSuffix'), maxItems: 10 }),
      )
    }

    function Ranking({ tr, title, items, formatValue, maxItems, sub }) {
      return e('div', { className: 'hi-ranking' },
        e('div', { className: 'hi-heading' }, e('h2', null, title)),
        items.length === 0 ? e('div', { className: 'hi-empty-box hi-empty-box-small' }, tr('rank.empty'))
          : e(RankList, { items, formatValue, maxItems, sub }),
      )
    }

    function DashboardBody({ tr, data, days }) {
      const tokens = data.totals.tokens
      const coverage = data.coverage
      const hasRecord = coverage.turns > 0 || coverage.toolCalls > 0
      return e('main', {
        className: 'hi-body',
        ...(ui ? { id: 'hi-range-' + days + '-panel', role: 'tabpanel', 'aria-labelledby': 'hi-range-' + days } : {}),
      },
        e('section', { className: 'hi-kpis', 'aria-label': '核心指标' },
          e(Kpi, { label: tr('kpi.sessions'), value: count(data.totals.sessions), hint: tr('dash.scopeAll') }),
          e(Kpi, { label: tr('kpi.turns'), value: count(data.totals.turns) }),
          e(Kpi, {
            label: tr('kpi.tokens'), value: count(tokens?.total ?? null),
            hint: tokens ? tr('kpi.cacheHit', { pct: percent(data.totals.cacheHitRate) }) + ' · ' + tr('kpi.coverage', { valid: coverage.measuredTurns, total: coverage.turns }) : tr('kpi.noTokens'),
          }),
          e(Kpi, { label: tr('kpi.tools'), value: count(data.totals.toolCalls) }),
          e(Kpi, { label: tr('kpi.duration'), value: elapsed(data.totals.durationMs), hint: tr('dash.byTurnStart') }),
        ),
        e(TokenComposition, { tr, tokens }),
        e('section', { className: 'hi-grid-2' },
          e(TrendSection, { tr, data }),
          e(HeatSection, { tr, data }),
        ),
        e('section', { className: 'hi-grid-2 hi-section' },
          e(DurationSection, { tr, data }),
          e(ProjectSection, { tr, data }),
        ),
        e('section', { className: 'hi-rank-grid hi-section' },
          e(Ranking, { tr, title: tr('rank.models'), items: (data.models ?? []).map((m) => ({ name: m.name, value: m.tokens })), formatValue: count, sub: (item) => item.name }),
          e(Ranking, { tr, title: tr('rank.presets'), items: (data.presets ?? []).map((p) => ({ name: p.name, value: p.turns })), formatValue: count }),
          e(Ranking, { tr, title: tr('rank.skills'), items: (data.skills ?? []).map((s) => ({ name: s.name, value: s.value })), formatValue: count }),
          e(Ranking, { tr, title: tr('rank.tools'), items: (data.tools ?? []).map((s) => ({ name: s.name, value: s.value })), formatValue: count }),
        ),
        !hasRecord && e('p', { className: 'hi-empty-range', role: 'status' }, tr('common.emptyRange')),
        coverage.scanErrors > 0 && e('p', { className: 'hi-scan-errors', role: 'status' }, tr('dash.scanErrors', { count: coverage.scanErrors })),
      )
    }

    // A view provided through a slot shares the host page's scroll container.
    // Start a freshly opened Insight view at its header, not at the previous
    // chat's scroll offset.
    function useResetScrollOnMount() {
      const ref = useRef(null)
      useEffect(() => {
        let node = ref.current
        while (node) {
          if (node.scrollHeight > node.clientHeight + 1) {
            const style = window.getComputedStyle(node)
            if (/(auto|scroll)/.test(style.overflowY)) {
              node.scrollTop = 0
              return
            }
          }
          node = node.parentElement
        }
        if (document.scrollingElement) document.scrollingElement.scrollTop = 0
      }, [])
      return ref
    }

    function DashboardPage({ tr }) {
      const [days, setDays] = useState(30)
      const [workspaceId, setWorkspaceId] = useState('')
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [version, setVersion] = useState(0)
      const [forceRefresh, setForceRefresh] = useState(false)
      const rootRef = useResetScrollOnMount()
      const swrRetries = useRef(0)
      const swrTimer = useRef(null)

      useEffect(() => {
        const controller = new AbortController()
        setLoading(true)
        setError('')
        const query = new URLSearchParams({ days: String(days) })
        if (workspaceId) query.set('workspaceId', workspaceId)
        if (forceRefresh) query.set('refresh', '1')
        query.set('_', String(version))
        fetch('/api/dsh-insight/summary?' + query.toString(), { method: 'GET', headers: { accept: 'application/json' }, credentials: 'same-origin', signal: controller.signal })
          .then(async (res) => {
            let body = null
            try { body = await res.json() } catch {}
            if (!res.ok) throw new Error(body && body.error ? body.error : 'HTTP ' + res.status)
            if (!body || typeof body !== 'object' || !body.totals) throw new Error('invalid response')
            setData(body)
            setLoading(false)
            setForceRefresh(false)
            // The Host answered from cache while a tail scan runs: pick up the
            // fresh numbers once it lands, without making the open wait for it.
            if (body.scan && body.scan.pending && swrRetries.current < 3) {
              swrRetries.current += 1
              swrTimer.current = setTimeout(() => setVersion((value) => value + 1), 1200)
            } else if (!body.scan || !body.scan.pending) {
              swrRetries.current = 0
            }
          })
          .catch((err) => {
            if (controller.signal.aborted) return
            setError(err && err.message ? err.message : String(err))
            setLoading(false)
          })
        return () => {
          controller.abort()
          if (swrTimer.current !== null) { clearTimeout(swrTimer.current); swrTimer.current = null }
        }
      }, [days, workspaceId, version])

      const onRefresh = useCallback(() => {
        setForceRefresh(true)
        setVersion((value) => value + 1)
      }, [])

      const workspaces = data?.workspaces ?? []
      const header = e(ui ? Header : LegacyHeader, {
        tr, days, setDays, workspaceId, setWorkspaceId, workspaces,
        loading, onRefresh,
      })

      if (!data && loading) {
        return e('div', { className: 'hi-root hi-dash-root', ref: rootRef },
          e('style', null, CSS),
          e('div', { className: 'hi-page' }, header,
            e('div', { className: 'hi-loading', role: 'status' },
              e('span', { className: 'hi-spinner', 'aria-hidden': true }),
              e('div', null,
                e('div', null, tr('common.loading')),
                e('div', { className: 'hi-loading-hint' }, tr('common.loadingHint')),
              ),
            ),
          ),
        )
      }

      return e('div', { className: 'hi-root hi-dash-root', ref: rootRef },
        e('style', null, CSS),
        e('div', { className: 'hi-page' },
          header,
          error && e('div', { className: 'hi-error', role: 'alert' }, e('span', null, tr('dash.error')), e('span', { className: 'hi-error-detail' }, error), e('button', { type: 'button', className: 'hi-button', onClick: onRefresh }, tr('common.retry'))),
          data && e(DashboardBody, { tr, data, days }),
        ),
      )
    }

    // ── trajectory insight ─────────────────────────────────────────────────
    const EMPTY_TRAJECTORY = Object.freeze({
      eventNodes: [], eventLocations: new Map(), requests: [], callSchemas: new Map(),
      partial: null, runningCalls: [],
    })
    const NODE_KIND_KEY = {
      user: 'traj.type.user', assistant: 'traj.type.assistant', 'tool-result': 'traj.type.tool',
      steering: 'traj.type.steering', context: 'traj.type.context', 'model-retry': 'traj.type.retry',
      'turn-error': 'traj.type.error', 'turn-max-tokens': 'traj.type.maxtokens',
      compaction: 'traj.type.compaction', command: 'traj.type.command', unknown: 'traj.type.unknown',
    }

    function jsonText(value) {
      if (value === null || value === undefined) return ''
      if (typeof value === 'string') return value
      try { return JSON.stringify(value, null, 2) } catch { return String(value) }
    }
    function clip(text, max = 16000) {
      return text.length > max ? text.slice(0, max) + '\n…' : text
    }
    function shorten(text, max = 70) {
      const flat = text.replace(/\s+/g, ' ').trim()
      return flat.length > max ? flat.slice(0, max) + '…' : flat
    }
    function blockText(block) {
      if (block === null || block === undefined) return ''
      if (typeof block === 'string') return block
      if (block.type === 'text' || block.kind === 'text') return block.text ?? ''
      if (block.type === 'reasoning' || block.kind === 'reasoning') return block.text ?? ''
      if (block.type === 'tool-call') return `[tool] ${block.name ?? ''} ${block.arguments ?? ''}`.trim()
      if (block.kind === 'tool-call') return `[tool] ${block.name ?? ''} ${block.argsRaw ?? ''}`.trim()
      if (block.type === 'image' || block.kind === 'image') return '[image]'
      if (block.type === 'file' || block.kind === 'file') return '[file]'
      if (block.kind === 'other') return jsonText(block.block)
      return jsonText(block)
    }
    function contentText(content) {
      if (!Array.isArray(content)) return ''
      return content.map(blockText).filter(Boolean).join('\n')
    }
    function nodeKindLabel(node, tr) {
      return tr(NODE_KIND_KEY[node.kind] ?? 'traj.type.unknown')
    }
    function nodeTitle(node, tr) {
      switch (node.kind) {
        case 'user': return shorten(contentText(node.content)) || tr('traj.type.user')
        case 'steering': return shorten(contentText(node.content)) || tr('traj.type.steering')
        case 'context': return shorten(contentText(node.content)) || tr('traj.type.context')
        case 'assistant': return shorten(contentText(node.blocks)) || tr('traj.type.assistant')
        case 'tool-result': return node.name || node.call?.name || tr('traj.type.tool')
        case 'turn-error': return node.code || tr('traj.type.error')
        case 'turn-max-tokens': return tr('traj.type.maxtokens')
        case 'compaction': return tr('traj.type.compaction')
        case 'command': return node.name || tr('traj.type.command')
        case 'model-retry': return tr('traj.type.retry')
        default: return tr('traj.type.unknown')
      }
    }
    function nodeDuration(node) {
      if (node.kind === 'tool-result' && typeof node.callTime === 'number') return Math.max(0, node.time - node.callTime)
      if (node.kind === 'assistant' && node.timing && typeof node.timing.stepStartTime === 'number') {
        return Math.max(0, node.time - node.timing.stepStartTime)
      }
      return null
    }
    function nodeIO(node) {
      switch (node.kind) {
        case 'user':
        case 'steering':
        case 'context':
          return { input: clip(contentText(node.content)), output: '' }
        case 'assistant':
          return { input: '', output: clip(contentText(node.blocks)) }
        case 'tool-result': {
          const input = node.call?.argsRaw ?? node.argsRaw ?? (node.call?.args ? jsonText(node.call.args) : '')
          const output = contentText(node.content) || (node.isError && node.error ? jsonText(node.error) : '')
          return { input: clip(input ?? ''), output: clip(output) }
        }
        case 'command':
          return { input: clip(node.args ?? ''), output: clip(node.outcome?.text ?? (node.outcome?.kind ?? '')) }
        case 'turn-error':
          return { input: '', output: clip([node.message, node.code].filter(Boolean).join('\n')) }
        case 'compaction':
          return { input: '', output: '' }
        case 'model-retry':
          return { input: '', output: '' }
        default:
          return { input: '', output: clip(jsonText(node.data ?? node.type ?? '')) }
      }
    }
    function nodeFields(node, tr) {
      const fields = []
      const add = (label, value) => { if (value !== undefined && value !== null && value !== '') fields.push([label, String(value)]) }
      if (typeof node.turn === 'number') add(tr('traj.field.turn'), node.turn)
      if (typeof node.step === 'number') add(tr('traj.field.step'), node.step)
      if (node.kind === 'tool-result') {
        add(tr('traj.field.tool'), node.name || node.call?.name)
        add(tr('traj.field.callId'), node.callId)
      }
      if (node.kind === 'turn-error') add('code', node.code)
      if (node.kind === 'compaction') {
        add(tr('traj.field.compacted'), node.shadowedItemCount)
        add(tr('traj.field.tokensSaved'), node.shadowedTokenCount)
      }
      if (node.kind === 'assistant') {
        const parts = usageParts(node.usage)
        if (parts) add(tr('traj.field.usage'), [count(parts.input) + ' in', count(parts.output) + ' out', count(parts.cacheRead) + ' cache read', count(parts.cacheWrite) + ' cache write'].join(' · '))
      }
      return fields
    }
    function buildTurnModel(snapshot) {
      const rounds = new Map()
      const ensure = (turn) => {
        let round = rounds.get(turn)
        if (!round) {
          round = {
            turn, nodes: [], requests: [], start: Infinity, end: -Infinity,
            durationMs: null, tokens: null, measured: false, toolCalls: 0,
            running: false, failed: false, aborted: false, reason: null,
          }
          rounds.set(turn, round)
        }
        return round
      }
      const locations = snapshot.eventLocations
      for (const node of snapshot.eventNodes ?? []) {
        let turn = typeof node.turn === 'number' ? node.turn : null
        let loc
        try { loc = locations && typeof locations.get === 'function' ? locations.get(node.seq) : undefined } catch {}
        if (loc && (loc.kind === 'step' || loc.kind === 'turn')) turn = loc.turn.turn
        if (typeof turn !== 'number') continue
        const round = ensure(turn)
        round.nodes.push(node)
        if (loc && loc.kind !== 'session' && loc.turn && loc.turn.end) {
          const kind = loc.turn.end.data?.reason?.kind
          if (typeof kind === 'string') round.reason = kind
        }
      }
      for (const request of snapshot.requests ?? []) {
        if (request.purpose !== 'assistant' || typeof request.turn !== 'number') continue
        ensure(request.turn).requests.push(request)
      }
      if (snapshot.partial && typeof snapshot.partial.turn === 'number') ensure(snapshot.partial.turn)

      const out = []
      for (const round of [...rounds.values()].sort((a, b) => a.turn - b.turn)) {
        round.nodes.sort((a, b) => a.seq - b.seq)
        for (const node of round.nodes) {
          if (typeof node.time === 'number') {
            round.start = Math.min(round.start, node.time)
            round.end = Math.max(round.end, node.time)
          }
          if (node.kind === 'assistant') {
            const parts = usageParts(node.usage)
            if (parts) {
              round.putTokens = (round.putTokens ?? 0) + parts.total
              round.measured = true
            }
            for (const block of node.blocks ?? []) if (block && block.kind === 'tool-call') round.toolCalls += 1
          }
        }
        let requestTokens = 0
        let requestMeasured = false
        for (const request of round.requests) {
          if (typeof request.startedAt === 'number') round.start = Math.min(round.start, request.startedAt)
          if (typeof request.completedAt === 'number') round.end = Math.max(round.end, request.completedAt)
          const parts = usageParts(request.usage)
          if (parts) { requestTokens += parts.total; requestMeasured = true }
        }
        if (!round.measured && requestMeasured) {
          round.tokens = requestTokens
          round.measured = true
        } else if (round.measured) {
          round.tokens = round.putTokens ?? 0
        }
        round.running = round.requests.some((request) => request.status === 'running')
          || Boolean(snapshot.partial && snapshot.partial.turn === round.turn)
        round.failed = round.reason === 'error' || round.reason === 'blocked'
          || round.requests.some((request) => request.status === 'error')
          || round.nodes.some((node) => node.kind === 'turn-error' || (node.kind === 'tool-result' && node.isError))
        round.aborted = round.reason === 'aborted' || round.reason === 'interrupted' || round.reason === 'forked'
        if (!round.running && Number.isFinite(round.start) && Number.isFinite(round.end)) {
          round.durationMs = Math.max(0, round.end - round.start)
        }
        out.push(round)
      }
      return out
    }

    function TrajectoryBars({ tr, rounds, metric, selectedTurn, onSelect }) {
      const values = rounds.map((round) => metric === 'duration' ? round.durationMs : round.tokens)
      const max = Math.max(0, ...values.map((value) => value ?? 0))
      const fmt = metric === 'duration' ? elapsed : count
      return e('div', { className: 'hi-chart-wrap hi-traj-chart-wrap' },
        max > 0 && e('div', { className: 'hi-chart-max' }, fmt(max)),
        e('div', {
          className: 'hi-chart hi-traj-chart', role: 'group',
          'aria-label': tr('traj.overview') + ' · ' + (metric === 'duration' ? tr('trend.duration') : tr('trend.token')),
        },
          !rounds.length && e('div', { className: 'hi-chart-empty' }, tr('traj.noTrajectory')),
          rounds.map((round, index) => {
            const value = values[index]
            const height = value !== null && max > 0 ? Math.max(2, value / max * 100) : 0
            const label = tr('traj.turn', { n: round.turn }) + ' · ' + fmt(value)
            return e('button', {
              key: round.turn, type: 'button', className: 'hi-chart-col',
              'aria-label': label, title: label + ' · ' + tr('traj.turnMeta', { tools: round.toolCalls, tokens: count(round.tokens) }),
              'aria-pressed': round.turn === selectedTurn,
              onClick: () => onSelect(round.turn),
            },
              e('span', { className: 'hi-chart-bar-track', 'aria-hidden': true },
                value !== null && e('i', { className: 'hi-chart-bar', style: { height: height + '%' } }),
              ),
              e('span', { className: 'hi-chart-tick' }, String(round.turn)),
            )
          }),
        ),
      )
    }

    function TrajectoryDetail({ tr, node }) {
      const [copied, setCopied] = useState(false)
      const io = useMemo(() => node ? nodeIO(node) : { input: '', output: '' }, [node])
      const fields = useMemo(() => node ? nodeFields(node, tr) : [], [node, tr])
      if (!node) return e('div', { className: 'hi-detail hi-detail-empty' }, tr('traj.noDetail'))
      const kindLabel = nodeKindLabel(node, tr)
      const duration = nodeDuration(node)
      const status = node.kind === 'tool-result' ? (node.isError ? 'failed' : 'ok') : node.kind === 'turn-error' ? 'failed' : null
      const copyText = [
        nodeTitle(node, tr), kindLabel + ' · ' + withClock(node.time) + (duration !== null ? ' · ' + elapsed(duration) : ''),
        ...fields.map(([label, value]) => label + ': ' + value),
        io.input ? tr('traj.input') + ':\n' + io.input : '',
        io.output ? tr('traj.output') + ':\n' + io.output : '',
      ].filter(Boolean).join('\n\n')
      const copy = () => { clipboardCopy(copyText); setCopied(true); setTimeout(() => setCopied(false), 1400) }
      const copyLabel = copied ? tr('common.copied') : tr('common.copy')
      return e('article', { className: 'hi-detail', 'aria-label': nodeTitle(node, tr) },
        e('div', { className: 'hi-detail-head' },
          e('div', { className: 'hi-detail-heading' },
            e('h3', { className: 'hi-detail-title' }, nodeTitle(node, tr)),
            e('p', { className: 'hi-detail-meta' },
              e('span', null, kindLabel),
              e('span', { 'aria-hidden': true }, '·'),
              e('span', { className: 'hi-mono' }, withClock(node.time)),
              duration !== null && e('span', { 'aria-hidden': true }, '·'),
              duration !== null && e('span', null, elapsed(duration)),
              status && e('span', { className: 'hi-status', 'data-status': status }, status === 'failed' ? tr('traj.status.failed') : tr('traj.status.ok')),
              node.kind === 'assistant' && typeof node.turn === 'number' && e('span', { className: 'hi-status' }, tr('traj.turn', { n: node.turn })),
            ),
          ),
          ui
            ? e(ui.Button, { variant: 'outline', size: 'sm', className: 'hi-copy-button', onClick: copy }, copyLabel)
            : e('button', { type: 'button', className: 'hi-button hi-copy-button', onClick: copy }, copyLabel),
        ),
        fields.length > 0 && e('dl', { className: 'hi-detail-fields' },
          fields.map(([label, value]) => e(React.Fragment, { key: label },
            e('dt', null, label), e('dd', null, value),
          )),
        ),
        io.input && e('section', { className: 'hi-detail-section' },
          e('div', { className: 'hi-detail-label' }, tr('traj.input')),
          e('pre', { className: 'hi-code' }, io.input),
        ),
        io.output && e('section', { className: 'hi-detail-section' },
          e('div', { className: 'hi-detail-label' }, tr('traj.output')),
          e('pre', { className: 'hi-code' }, io.output),
        ),
        !io.input && !io.output && fields.length === 0 && e('p', { className: 'hi-muted' }, tr('traj.noDetail')),
      )
    }

    function TrajectoryInsightView({ tr, sessionId, useTrajectory, openView }) {
      const snapshot = useTrajectory((value) => value) ?? EMPTY_TRAJECTORY
      const rounds = useMemo(() => buildTurnModel(snapshot), [snapshot])
      const [metric, setMetric] = useState('duration')
      const [expanded, setExpanded] = useState(() => new Set())
      const [selectedId, setSelectedId] = useState(null)
      const navRef = useRef(null)
      const rootRef = useResetScrollOnMount()
      const topRef = useRef(null)

      // Publish the frozen overview's height so the detail pane can pin itself
      // right below it instead of scrolling away with the node directory.
      useEffect(() => {
        const top = topRef.current
        const root = rootRef.current
        if (!top || !root || typeof ResizeObserver === 'undefined') return
        const publish = () => root.style.setProperty('--hi-traj-top-h', top.offsetHeight + 'px')
        publish()
        const observer = new ResizeObserver(publish)
        observer.observe(top)
        return () => observer.disconnect()
      }, [rootRef])

      const lastTurn = rounds.length ? rounds[rounds.length - 1].turn : null
      useEffect(() => {
        if (lastTurn === null) return
        setExpanded((previous) => previous.has(lastTurn) ? previous : new Set(previous).add(lastTurn))
      }, [lastTurn])

      const flatNodes = useMemo(() => rounds.flatMap((round) => round.nodes), [rounds])
      const selected = flatNodes.find((node) => node.seq === selectedId) ?? flatNodes[flatNodes.length - 1] ?? null
      const selectedTurn = selected
        ? rounds.find((round) => round.nodes.some((node) => node.seq === selected.seq))?.turn ?? null
        : (lastTurn ?? null)

      const selectRound = useCallback((turn) => {
        const round = rounds.find((item) => item.turn === turn)
        if (!round) return
        setExpanded(new Set([turn]))
        setSelectedId(round.nodes[0]?.seq ?? null)
      }, [rounds])

      const toggleTurn = useCallback((turn) => {
        setExpanded((previous) => {
          const next = new Set(previous)
          if (next.has(turn)) next.delete(turn)
          else next.add(turn)
          return next
        })
      }, [])

      const openOriginal = useCallback(() => {
        if (typeof openView !== 'function') return
        const request = snapshot.requests?.find((item) => item.purpose === 'assistant' && item.turn === selectedTurn)
          ?? snapshot.requests?.find((item) => item.purpose === 'assistant')
        openView('trajectory', request
          ? { kind: 'request', turn: request.turn, step: request.step }
          : { kind: 'request', turn: rounds[0]?.turn ?? 1, step: 1 })
      }, [openView, snapshot.requests, selectedTurn, rounds])

      const timed = rounds.filter((round) => round.durationMs !== null)
      const measured = rounds.filter((round) => round.tokens !== null)
      const totalDuration = timed.length ? timed.reduce((sum, round) => sum + round.durationMs, 0) : null
      const totalTokens = measured.length ? measured.reduce((sum, round) => sum + round.tokens, 0) : null
      const totalTools = rounds.reduce((sum, round) => sum + round.toolCalls, 0)
      const current = rounds.find((round) => round.turn === selectedTurn) ?? rounds[rounds.length - 1] ?? null

      return e('div', { className: 'hi-root hi-traj-root', ref: rootRef },
        e('style', null, CSS),
        e('div', { className: 'hi-traj-page' },
          e('div', { className: 'hi-traj-top', ref: topRef },
            e('header', { className: 'hi-traj-head' },
              e('div', { className: 'hi-head-title' },
                e('h1', null, tr('view.tab')),
                e('span', { className: 'hi-chip' }, tr('traj.badge')),
              ),
              ui
                ? e('span', { className: 'hi-native' },
                  e(ui.SegmentedControl, {
                    id: 'hi-traj-view', value: 'overview', label: tr('view.overview'),
                    options: [
                      { value: 'overview', label: tr('view.overview') },
                      { value: 'original', label: tr('view.original') + ' ↗', title: tr('traj.originalHint') },
                    ],
                    onChange: (next) => { if (next === 'original') openOriginal() },
                  }),
                )
                : e('div', { className: 'hi-switch', role: 'group', 'aria-label': tr('view.overview') },
                  e('button', { type: 'button', 'aria-pressed': true }, tr('view.overview')),
                  e('button', { type: 'button', 'aria-pressed': false, title: tr('traj.originalHint'), onClick: openOriginal }, tr('view.original') + ' ↗'),
                ),
            ),
            rounds.length === 0
              ? e('div', { className: 'hi-loading' }, e('span', { 'aria-hidden': true, className: 'hi-empty-mark' }, '∅'), tr('traj.noTrajectory'))
              : e('section', { className: 'hi-traj-summary', 'aria-label': tr('traj.overview') },
                e('div', { className: 'hi-traj-kpis' },
                  e(Kpi, { label: tr('traj.turns'), value: count(rounds.length) }),
                  e(Kpi, { label: tr('traj.duration'), value: elapsed(totalDuration), hint: tr('traj.coverageTime', { timed: timed.length, total: rounds.length }) }),
                  e(Kpi, { label: tr('traj.tokens'), value: count(totalTokens), hint: tr('traj.coverageTokens', { measured: measured.length, total: rounds.length }) }),
                  e(Kpi, { label: tr('traj.tools'), value: count(totalTools) }),
                ),
                e('div', { className: 'hi-heading hi-heading-end hi-traj-chart-head' },
                  e('h2', null, tr('traj.overview')),
                  current && e('span', { className: 'hi-heading-sub hi-mono' },
                    tr('traj.turn', { n: current.turn }) + ' · ' + elapsed(current.durationMs) + ' · ' + count(current.tokens) + ' ' + tr('trend.token'),
                  ),
                  e(MetricSwitch, { tr, value: metric, onChange: setMetric }),
                ),
                e(TrajectoryBars, { tr, rounds, metric, selectedTurn, onSelect: selectRound }),
              ),
          ),
          rounds.length > 0 && e('div', {
            className: 'hi-traj-panel',
            ...(ui ? { id: 'hi-traj-view-overview-panel', role: 'tabpanel', 'aria-labelledby': 'hi-traj-view-overview' } : {}),
          },
              e('div', { className: 'hi-traj-body' },
                e('nav', { ref: navRef, className: 'hi-traj-nav', 'aria-label': tr('traj.nodeDirectory') },
                  rounds.map((round) => {
                    const isExpanded = expanded.has(round.turn)
                    const active = selectedTurn === round.turn
                    return e('section', { key: round.turn, className: 'hi-round' },
                      e('div', { className: 'hi-round-head', 'data-selected': active },
                        e('button', {
                          type: 'button', className: 'hi-round-toggle',
                          'aria-expanded': isExpanded, 'aria-label': isExpanded ? tr('traj.turnCollapsed') : tr('traj.turnExpanded'),
                          onClick: () => toggleTurn(round.turn),
                        }, e('span', { className: 'hi-caret', 'data-expanded': isExpanded, 'aria-hidden': true }, '▸')),
                        e('button', {
                          type: 'button', className: 'hi-round-main',
                          onClick: () => selectRound(round.turn),
                          title: tr('traj.turnMeta', { tools: round.toolCalls, tokens: count(round.tokens) }),
                        },
                          e('span', { className: 'hi-round-title' }, tr('traj.turn', { n: round.turn })),
                          e('span', { className: 'hi-round-meta' },
                            round.running ? tr('traj.status.running') : elapsed(round.durationMs),
                          ),
                        ),
                      ),
                      isExpanded && e('ul', { className: 'hi-node-list' },
                        round.nodes.length === 0
                          ? e('li', { className: 'hi-muted hi-node-empty' }, tr('traj.noNodes'))
                          : round.nodes.map((node) => e('li', { key: node.seq + ':' + node.kind },
                            e('button', {
                              type: 'button', className: 'hi-node-row',
                              'data-selected': selected?.seq === node.seq,
                              onClick: () => setSelectedId(node.seq),
                              title: nodeTitle(node, tr),
                            },
                              e('span', { className: 'hi-node-dot', 'data-kind': node.kind, 'aria-hidden': true }),
                              e('span', { className: 'hi-node-copy' },
                                e('span', { className: 'hi-node-kind' }, nodeKindLabel(node, tr)),
                                e('span', { className: 'hi-node-title' }, nodeTitle(node, tr)),
                              ),
                            ),
                          )),
                      ),
                    )
                  }),
                ),
                e('div', { className: 'hi-detail-pane' }, e(TrajectoryDetail, { tr, node: selected })),
              ),
              e('p', { className: 'hi-foot-hint hi-traj-note' }, tr('traj.loadedNote')),
            ),
        ),
      )
    }

    const CSS = `
.hi-root, .hi-root *, .hi-root *::before, .hi-root *::after { box-sizing: border-box; }
.hi-root {
  --hi-mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  /* The host conversation/main wrapper owns the scrollport. If this root also
     declares overflow:auto it becomes a non-scrolling scrollport and every
     sticky header inside it scrolls away with the page. */
  height: auto; min-height: 100%; overflow: visible; container-type: inline-size;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1);
  font-family: var(--font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 13px; line-height: 18px; font-variant-numeric: tabular-nums;
}
:where(.hi-root) button, :where(.hi-root) select { font: inherit; color: inherit; }
/* DSH kit controls keep their own focus ring and typography. */
.hi-root :focus-visible:not(.hi-native *) { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; border-radius: 4px; }
.hi-native { display: inline-flex; align-items: center; min-width: 0; }
.hi-ws-trigger { max-width: 240px; }
.hi-ws-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hi-ws-chevron { flex: none; color: var(--dsw-alias-label-caption); transition: transform 120ms ease; }
.hi-ws-chevron-open { transform: rotate(180deg); }
.hi-page { max-width: 1480px; margin: 0 auto; padding: 0 28px 36px; }
.hi-head {
  position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px;
  padding: 17px 0 13px; margin-bottom: 0; background: var(--dsw-alias-bg-layer-1);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.hi-head-title { display: flex; align-items: center; gap: 10px; min-width: 0; margin-right: auto; }
.hi-head-title h1 { margin: 0; font-size: 19px; line-height: 26px; font-weight: 650; letter-spacing: -.2px; }
.hi-chip {
  display: inline-block; max-width: min(46vw, 430px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; font-weight: 400;
}
.hi-head-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.hi-select {
  height: 30px; max-width: 200px; padding: 3px 24px 3px 8px; appearance: none;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-base);
  font-size: 12px; cursor: pointer; text-overflow: ellipsis;
}
.hi-range { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2); }
.hi-range button {
  border: 0; border-radius: 5px; background: transparent; padding: 3px 9px; color: var(--dsw-alias-label-secondary);
  font-size: 12px; cursor: pointer; white-space: nowrap;
}
.hi-range button[aria-pressed="true"] {
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-weight: 600;
  box-shadow: 0 0 0 1px var(--dsw-alias-border-l1);
}
.hi-range button:hover, .hi-metric-switch button:hover { color: var(--dsw-alias-label-primary); }
.hi-button {
  height: 30px; padding: 3px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px;
  background: var(--dsw-alias-bg-base); cursor: pointer; font-size: 12px; white-space: nowrap;
}
.hi-button:hover { background: var(--dsw-alias-bg-layer-2); }
.hi-button:disabled { opacity: .55; cursor: default; }
.hi-sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); }
.hi-loading {
  min-height: 48vh; display: flex; align-items: center; justify-content: center; gap: 10px;
  color: var(--dsw-alias-label-secondary); font-size: 13px;
}
.hi-loading-hint { margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.hi-spinner {
  width: 14px; height: 14px; display: inline-block; border-radius: 50%;
  border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-state-business-primary);
  animation: hi-spin .8s linear infinite;
}
@keyframes hi-spin { to { transform: rotate(360deg); } }
.hi-empty-mark { font-size: 20px; color: var(--dsw-alias-border-l2); }
.hi-error {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin: 22px 0;
  padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent);
  font-size: 12px;
}
.hi-error-detail { flex: 1 1 160px; min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 11px; overflow-wrap: anywhere; }
/* The dashboard main slot does not scroll for us: this root owns its scrollport. */
.hi-dash-root { height: 100%; min-height: 0; overflow: auto; }
.hi-spin-icon { animation: hi-spin .8s linear infinite; }
.hi-body { padding-bottom: 10px; }
.hi-kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 20px 24px; padding: 22px 0 12px; }
.hi-kpi { min-width: 0; }
.hi-kpi-label { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 16px; }
.hi-kpi-value {
  margin-top: 1px; font-family: var(--hi-mono); font-size: 28px; line-height: 36px;
  font-weight: 500; letter-spacing: -.7px; white-space: nowrap;
}
.hi-kpi-hint { margin-top: 2px; min-height: 16px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.hi-token-section { padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
.hi-tokenbar { margin-top: 2px; }
.hi-tokenbar-track { display: flex; height: 6px; overflow: hidden; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); }
.hi-tokenbar-track > i { display: block; height: 100%; }
.hi-token-0 { background: var(--dsw-alias-state-business-primary); }
.hi-token-1 { background: #10b981; }
.hi-token-2 { background: #8b5cf6; }
.hi-token-3 { background: #f59e0b; }
.hi-tokenbar-legend { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 7px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.hi-legend-dot { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; vertical-align: 0; }
.hi-section { padding: 22px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.hi-grid-2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 30px 44px; padding: 22px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.hi-rank-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 26px 30px; }
.hi-heading { display: flex; align-items: center; gap: 10px; min-height: 28px; margin-bottom: 9px; white-space: nowrap; }
.hi-heading h2 { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; letter-spacing: -.1px; }
.hi-heading-sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.hi-heading-end .hi-metric-switch { margin-left: auto; }
.hi-metric-switch { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.hi-metric-switch button { border: 0; background: transparent; padding: 0 1px; color: inherit; cursor: pointer; font-size: inherit; }
.hi-metric-switch button[aria-pressed="true"] { color: var(--dsw-alias-label-primary); font-weight: 600; }
.hi-slash { color: var(--dsw-alias-border-l2); }
.hi-chart-wrap { position: relative; margin-top: 12px; }
.hi-chart-max { position: absolute; left: 0; top: -2px; color: var(--dsw-alias-label-secondary); font: 10px var(--hi-mono); }
.hi-chart {
  display: flex; align-items: stretch; gap: 4px; height: 140px; padding-top: 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2); position: relative;
}
.hi-chart-empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--dsw-alias-label-secondary); font-size: 12px; pointer-events: none; }
.hi-chart-col {
  display: flex; flex-direction: column; justify-content: flex-end; flex: 1 1 0; min-width: 0; height: 100%;
  padding: 0; border: 0; background: transparent; cursor: pointer;
}
.hi-chart-bar-track { display: flex; align-items: flex-end; justify-content: center; flex: 1; min-height: 0; width: 100%; }
.hi-chart-bar {
  display: block; width: min(56%, 22px); min-height: 2px; border-radius: 2px 2px 0 0;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 42%, transparent);
}
.hi-chart-col:hover .hi-chart-bar, .hi-chart-col[aria-pressed="true"] .hi-chart-bar { background: var(--dsw-alias-state-business-primary); }
.hi-chart-tick { display: block; height: 15px; margin-top: 4px; overflow: visible; color: var(--dsw-alias-label-secondary); font: 10px/14px var(--hi-mono); white-space: nowrap; }
.hi-heat { display: flex; gap: 8px; margin-top: 13px; padding-left: 4px; }
.hi-heat-week { display: grid; grid-template-rows: repeat(7, 1fr); gap: 4px; align-items: center; color: var(--dsw-alias-label-secondary); font: 10px/12px var(--hi-mono); }
.hi-heat-cells { flex: 1; display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); gap: 4px; min-width: 0; }
.hi-heat-cell { aspect-ratio: 1; min-width: 0; padding: 0; border: 0; border-radius: 3px; background: var(--dsw-alias-bg-layer-2); cursor: pointer; }
.hi-heat-cell:hover { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.hi-heat-cell[data-level="1"], .hi-heat-scale i[data-level="1"] { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 18%, var(--dsw-alias-bg-base)); }
.hi-heat-cell[data-level="2"], .hi-heat-scale i[data-level="2"] { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 38%, var(--dsw-alias-bg-base)); }
.hi-heat-cell[data-level="3"], .hi-heat-scale i[data-level="3"] { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 62%, var(--dsw-alias-bg-base)); }
.hi-heat-cell[data-level="4"], .hi-heat-scale i[data-level="4"] { background: var(--dsw-alias-state-business-primary); }
.hi-heat-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; padding-left: 4px; }
.hi-heat-scale { display: inline-flex; align-items: center; gap: 3px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; white-space: nowrap; }
.hi-heat-scale i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; }
.hi-heat-hours { display: flex; flex: 1; justify-content: space-between; max-width: 100%; color: var(--dsw-alias-label-secondary); font-size: 10px; }
.hi-duration { display: flex; align-items: center; gap: 26px; min-height: 134px; }
.hi-donut {
  position: relative; flex: none; width: 126px; height: 126px; border-radius: 50%;
  -webkit-mask: radial-gradient(circle closest-side, transparent 0 60%, #000 60.5%);
  mask: radial-gradient(circle closest-side, transparent 0 60%, #000 60.5%);
}
.hi-donut-hole {
  position: absolute; inset: 0; margin: auto;
  display: flex; flex-direction: column; align-items: center; justify-content: center; width: 94px; height: 94px;
  white-space: nowrap; line-height: 18px;
}
.hi-donut-hole b { font: 500 13px/18px var(--hi-mono); }
.hi-donut-hole span { color: var(--dsw-alias-label-secondary); font-size: 10px; }
.hi-dur-legend { flex: 1; display: grid; gap: 11px; min-width: 0; }
.hi-dur-row { display: grid; grid-template-columns: 10px minmax(40px, 1fr) auto 48px; gap: 9px; align-items: center; font-size: 12px; }
.hi-dur-row .hi-legend-dot { margin-right: 0; }
.hi-dur-row .hi-dur-pct { color: var(--dsw-alias-label-secondary); text-align: right; }
.hi-dur-0 { background: var(--dsw-alias-state-business-primary); }
.hi-dur-1 { background: #d97706; }
.hi-dur-2 { background: #94a3b8; }
.hi-foot-hint { margin-top: 8px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 16px; }
.hi-ranks { display: grid; gap: 8px; max-height: 162px; overflow: auto; padding-right: 2px; }
.hi-rank-row { display: grid; grid-template-columns: minmax(64px, 42%) minmax(16px, 1fr) auto; gap: 9px; align-items: center; min-width: 0; font-size: 12px; }
.hi-rank-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hi-rank-track { display: block; height: 5px; overflow: hidden; border-radius: 3px; background: var(--dsw-alias-bg-layer-2); }
.hi-rank-track > i { display: block; height: 100%; border-radius: 3px; background: color-mix(in srgb, var(--dsw-alias-label-secondary) 45%, transparent); }
.hi-rank-row:first-child .hi-rank-track > i { background: var(--dsw-alias-state-business-primary); }
.hi-rank-value { color: var(--dsw-alias-label-secondary); font-size: 11.5px; text-align: right; white-space: nowrap; }
.hi-empty-box { display: grid; place-items: center; min-height: 120px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.hi-empty-box-small { min-height: 70px; }
.hi-letter-empty { display: grid; place-items: center; min-height: 110px; color: var(--dsw-alias-label-secondary); }
.hi-empty-range { margin: 2px 0 0; padding: 14px 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.hi-scan-errors { margin: 8px 0 0; color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 18px; }
.hi-mono { font-family: var(--hi-mono); }
.hi-muted { color: var(--dsw-alias-label-secondary); }

/* trajectory insight */
.hi-traj-root { container-type: inline-size; }
.hi-traj-page { max-width: 1480px; margin: 0 auto; padding: 0 24px 28px; }
/* Frozen overview: title, KPIs and round chart stay pinned while the node
   directory and detail scroll beneath them. */
.hi-traj-top { position: sticky; top: 0; z-index: 3; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--dsw-alias-border-l1); }
.hi-traj-head { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px; padding: 15px 0 11px; }
.hi-traj-head .hi-head-title h1 { font-size: 18px; }
.hi-switch { display: inline-flex; gap: 2px; margin-left: auto; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2); }
.hi-switch button { border: 0; border-radius: 5px; background: transparent; padding: 4px 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; cursor: pointer; }
.hi-switch button[aria-pressed="true"] { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 0 0 1px var(--dsw-alias-border-l1); }
.hi-traj-summary { padding-top: 3px; }
.hi-traj-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px 24px; padding: 10px 0 16px; }
.hi-traj-chart-head { margin-top: 6px; }
.hi-traj-chart-wrap { margin-top: 8px; }
.hi-traj-chart { height: 122px; overflow-x: auto; overflow-y: hidden; }
.hi-traj-chart .hi-chart-col { flex: 1 0 32px; min-width: 32px; }
/* The overview stays frozen; directory and detail scroll inside their own
   columns so neither can slide under the pinned block. */
.hi-traj-body {
  display: grid; grid-template-columns: minmax(230px, 300px) minmax(0, 1fr); gap: 26px;
  align-items: stretch; margin-top: 20px; padding-top: 18px; min-height: 0;
  height: max(320px, calc(100dvh - var(--hi-traj-top-h, 380px) - var(--dsh-composer-height, 152px) - 76px));
}
.hi-traj-nav { min-width: 0; min-height: 0; overflow: auto; padding-right: 16px; padding-bottom: 56px; border-right: 1px solid var(--dsw-alias-border-l1); }
.hi-round { margin-bottom: 4px; }
.hi-round-head { display: flex; align-items: center; gap: 0; border-radius: 6px; }
.hi-round-head[data-selected="true"] { background: var(--dsw-alias-bg-layer-2); }
.hi-round-toggle { display: grid; place-items: center; flex: none; width: 23px; height: 28px; padding: 0; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.hi-caret { display: inline-block; font-size: 12px; line-height: 1; transition: transform .12s ease; }
.hi-caret[data-expanded="true"] { transform: rotate(90deg); }
.hi-round-main { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; padding: 6px 5px 6px 0; border: 0; background: transparent; text-align: left; cursor: pointer; }
.hi-round-title { flex: none; font-size: 12.5px; font-weight: 600; }
.hi-round-meta { margin-left: auto; overflow: hidden; text-overflow: ellipsis; color: var(--dsw-alias-label-secondary); font: 11px var(--hi-mono); white-space: nowrap; }
.hi-node-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; margin: 3px 0 9px 11px; padding: 0 0 0 11px; list-style: none; border-left: 1px solid var(--dsw-alias-border-l1); }
/* A grid item defaults to min-width:auto, which let long node titles push the
   directory column past its track and run under the detail pane. */
.hi-node-list > li { min-width: 0; }
.hi-node-row {
  display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; padding: 5px 7px;
  border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary); text-align: left; cursor: pointer;
}
.hi-node-row:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.hi-node-row[data-selected="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.hi-node-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.hi-node-dot[data-kind="assistant"] { background: var(--dsw-alias-state-business-primary); }
.hi-node-dot[data-kind="tool-result"] { border-radius: 2px; background: #d97706; }
.hi-node-dot[data-kind="user"], .hi-node-dot[data-kind="steering"] { background: #10b981; }
.hi-node-dot[data-kind="turn-error"], .hi-node-dot[data-kind="unknown"] { background: var(--dsw-alias-state-error-primary); }
.hi-node-copy { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
.hi-node-kind { color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 12px; }
.hi-node-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; }
.hi-node-row[data-selected="true"] .hi-node-title { font-weight: 600; }
.hi-node-empty { padding: 5px 7px; font-size: 11px; }
.hi-detail-pane { min-width: 0; min-height: 0; overflow: auto; padding-bottom: 56px; }
.hi-detail { min-width: 0; padding: 20px 22px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }
.hi-detail-empty { display: grid; min-height: 140px; place-items: center; color: var(--dsw-alias-label-secondary); }
.hi-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.hi-detail-heading { min-width: 0; }
.hi-detail-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 650; overflow-wrap: anywhere; }
.hi-detail-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.hi-status { display: inline-block; padding: 1px 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 16px; font-weight: 600; }
.hi-status[data-status="failed"] { color: var(--dsw-alias-state-error-primary); }
.hi-status[data-status="ok"] { color: var(--dsw-alias-state-success-primary); }
.hi-copy-button { flex: none; }
.hi-detail-fields { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 14px; margin: 17px 0 0; font-size: 12px; }
.hi-detail-fields dt { color: var(--dsw-alias-label-secondary); }
.hi-detail-fields dd { margin: 0; min-width: 0; overflow-wrap: anywhere; font-family: var(--hi-mono); }
.hi-detail-section { margin-top: 16px; }
.hi-detail-label { margin-bottom: 6px; font-size: 12px; font-weight: 600; }
.hi-code {
  margin: 0; max-height: 340px; overflow: auto; padding: 10px 12px; border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2); font: 12px/19px var(--hi-mono);
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.hi-traj-note { margin-top: 22px; }
/* A short window cannot spare the overview's height: let it scroll away there. */
@media (max-height: 640px) { .hi-traj-top { position: static; } }
@container (max-width: 1080px) {
  .hi-page, .hi-traj-page { padding-left: 18px; padding-right: 18px; }
  .hi-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .hi-rank-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hi-grid-2 { gap: 26px; }
}
@container (max-width: 860px) {
  .hi-grid-2 { grid-template-columns: 1fr; }
  .hi-traj-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hi-traj-body { grid-template-columns: 1fr; height: auto; }
  .hi-traj-nav { padding-right: 0; border-right: 0; overflow: visible; }
  .hi-detail-pane { overflow: visible; }
  .hi-kpi-value { font-size: 24px; }
}
@container (max-width: 600px) {
  .hi-page, .hi-traj-page { padding-left: 12px; padding-right: 12px; }
  .hi-head { gap: 8px; padding-top: 12px; }
  .hi-head-title { gap: 6px; }
  .hi-head-title h1 { font-size: 17px; }
  .hi-chip { max-width: 48vw; font-size: 10px; }
  .hi-select { max-width: 132px; }
  .hi-ws-trigger { max-width: 150px; }
  .hi-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 16px; }
  .hi-rank-grid { grid-template-columns: 1fr; }
  .hi-duration { gap: 14px; }
  .hi-donut { width: 104px; height: 104px; }
  .hi-donut-hole { width: 78px; height: 78px; }
  .hi-detail { padding: 16px; }
  .hi-heat { gap: 5px; padding-left: 0; }
  .hi-heat-cells { gap: 3px; }
  .hi-traj-chart .hi-chart-col { flex-basis: 28px; min-width: 28px; }
}
`

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply(ctx) {
        const tr = translator(ctx)
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'dsh-insight: dictionaries')
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'dsh-insight',
          order: 5,
          label: () => tr('nav.title'),
          locale: NS,
        }, IconInsight))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'dsh-insight',
          locale: NS,
          inject: () => ({ tr }),
        }, DashboardPage))
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'insight',
          order: 15,
          locale: NS,
          label: () => tr('view.tab'),
          inject: () => ({ tr }),
        }, TrajectoryInsightView))
      },
    }
  },
})
