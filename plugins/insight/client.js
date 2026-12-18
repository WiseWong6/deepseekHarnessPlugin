window.__ModuleLoader__.load({
  id: 'dsh-plugin-insight',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const e = React.createElement
    const NS = 'dsh-insight'

    let ui = null
    try {
      ui = require('@deepseek-ai/dsh-client-ui-primitives/client')
    } catch (error) {
      console.warn('[dsh-insight] DSH UI primitives unavailable, using custom controls', error)
    }

    // Module-level cache so navigating back to the dashboard renders instantaneously.
    const DASHBOARD_CACHE = new Map()
    // Price book served by the host; shared by the dashboard and every trajectory view.
    let PRICE_BOOK = null
    let PRICE_BOOK_PROMISE = null

    const ZH = {
      'nav.title': '数据看板',
      'view.tab': '轨迹洞察',
      'view.overview': '轨迹总览',
      'view.original': '原始轨迹',
      'common.loading': '正在读取看板…',
      'common.loadingHint': '正在汇总本机会话数据',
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
      'dash.scanErrors': '有 {count} 个会话读取失败，未计入',
      'kpi.sessions': '活跃会话',
      'kpi.turns': '对话轮次',
      'kpi.tokens': '总 Token',
      'kpi.tokensComposition': 'Token 构成',
      'kpi.cost': '估算费用',
      'kpi.costTip': '按调用站点对应的原厂标准价估算（{date}，{currency}）：覆盖 {priced}/{total} 个模型、{coverage}% Token；未定价：{unpriced}。仅为估算，不等同实际账单。',
      'kpi.costTipEmpty': '暂无已定价模型的用量',
      'kpi.costSub': '按原厂价 · 覆盖 {coverage}% Token',
      'kpi.tools': '工具调用',
      'kpi.duration': '累计耗时',
      'kpi.cacheHitLabel': '缓存命中率',
      'kpi.avgOutputLabel': '平均输出',
      'kpi.cacheTip': '按 {measured} 轮加权：缓存读 {read} / 总输入 {prompt}（有效 {valid}/{total} 轮）',
      'kpi.cacheTipEmpty': '暂无缓存读数样本',
      'kpi.throughputTip': '按 {measured} 轮加权：输出 {output} Token ÷ 净模型耗时 {model}',
      'kpi.throughputTipEmpty': '暂无可计算的输出速率样本',
      'kpi.sessionsTip': '统计范围包含全部来源会话（含子代理与侧会话）',
      'kpi.durationTip': '累计已结束轮次的起止耗时之和',
      'token.uncached': '无缓存输入',
      'token.output': '输出',
      'token.cacheRead': '缓存读',
      'token.cacheWrite': '缓存写',
      'trend.daily': '每日用量',
      'trend.hourly': '分时用量',
      'trend.token': 'Token',
      'trend.duration': '耗时',
      'trend.noData': '暂无有效用量',
      'trend.noTiming': '暂无有效计时',
      'heat.title': '活跃时段',
      'heat.noData': '暂无调用',
      'heat.low': '少',
      'heat.high': '多',
      'heat.tip': '周{day} {hour}:00 · {count} 次',
      'heat.tipWithTokens': '周{day} {hour}:00 · {count} 次 · {tokens} Token',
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
      'dur.total': '累计耗时',
      'dur.hint': '模型与工具区间可能存在并行重叠，其他为累计耗时的剩余部分',
      'dur.noTiming': '暂无有效计时',
      'projects.title': '工作区分布',
      'projects.turns': '轮次',
      'projects.cost': '费用',
      'projects.unassigned': '未归属工作区',
      'rank.models': '模型用量',
      'models.speed': '速率',
      'models.cache': '缓存',
      'models.cost': '费用',
      'models.unpriced': '未定价',
      'pricing.estimate': '估算',
      'rank.skills': '技能加载',
      'rank.tools': '工具调用',
      'rank.turnSuffix': '轮',
      'rank.empty': '暂无记录',
      'traj.turns': '对话轮次',
      'traj.duration': '累计耗时',
      'traj.tokens': 'Token',
      'traj.tools': '工具调用',
      'traj.cache': '缓存命中率',
      'traj.speed': '输出速率',
      'traj.cost': '估算费用',
      'traj.metricCost': '费用',
      'traj.costTip': '按调用站点对应的原厂标准价估算（{currency}）；未定价模型不显示费用。仅为估算，不等同实际账单。',
      'traj.metricCache': '缓存',
      'traj.metricSpeed': '速率',
      'traj.overview': '分轮图表',
      'traj.chooseMetric': '切换图表指标',
      'traj.collapseChart': '收起分轮图表',
      'traj.expandChart': '展开分轮图表',
      'traj.turn': '第 {n} 轮',
      'traj.turnMeta': '{tools} 次工具 · {tokens} Token',
      'traj.nodeDirectory': '节点目录',
      'traj.noNodes': '本轮暂无过程节点',
      'traj.noTrajectory': '暂无执行轨迹',
      'traj.originalHint': '切到 DSH 原生事件账本',
      'traj.type.turn': '对话轮次',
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
      'traj.field.turn': '轮次',
      'traj.field.step': '步骤',
      'traj.field.callId': '调用 ID',
      'traj.field.tool': '工具',
      'traj.field.usage': '用量',
      'traj.field.cache': '缓存命中',
      'traj.field.speed': '输出速率',
      'traj.field.cost': '估算费用',
      'traj.field.compacted': '被压缩项',
      'traj.field.tokensSaved': '压缩前 Token',
      'traj.input': '输入',
      'traj.output': '输出',
      'traj.raw': '原文',
      'traj.structured': '结构',
      'traj.noDetail': '在左侧选择一条节点查看详情',
    }

    const EN = {
      'nav.title': 'Data dashboard',
      'view.tab': 'Trajectory insight',
      'view.overview': 'Trajectory overview',
      'view.original': 'Original trajectory',
      'common.loading': 'Reading dashboard…',
      'common.loadingHint': 'Aggregating local session logs',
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
      'dash.scanErrors': '{count} sessions could not be read and were omitted',
      'kpi.sessions': 'Active sessions',
      'kpi.turns': 'Turns',
      'kpi.tokens': 'Total tokens',
      'kpi.tokensComposition': 'Token composition',
      'kpi.cost': 'Est. cost',
      'kpi.costTip': 'Estimated at the vendor list price of the calling endpoint ({date}, {currency}): covers {priced}/{total} models and {coverage}% of tokens. Unpriced: {unpriced}. Estimate only, not an actual bill.',
      'kpi.costTipEmpty': 'No usage for priced models yet',
      'kpi.costSub': 'List prices · {coverage}% of tokens',
      'kpi.tools': 'Tool calls',
      'kpi.duration': 'Total time',
      'kpi.cacheHitLabel': 'Cache hit',
      'kpi.avgOutputLabel': 'Avg output',
      'kpi.cacheTip': 'Weighted across {measured} turns: cache read {read} / prompt {prompt} ({valid}/{total} measured)',
      'kpi.cacheTipEmpty': 'No cache-hit samples yet',
      'kpi.throughputTip': 'Weighted across {measured} turns: {output} output tokens ÷ {model} model time',
      'kpi.throughputTipEmpty': 'No throughput samples yet',
      'kpi.sessionsTip': 'Includes all session origins (main, subagents and side sessions)',
      'kpi.durationTip': 'Sum of completed turn durations',
      'token.uncached': 'Uncached input',
      'token.output': 'Output',
      'token.cacheRead': 'Cache read',
      'token.cacheWrite': 'Cache write',
      'trend.daily': 'Daily usage',
      'trend.hourly': 'Hourly usage',
      'trend.token': 'Tokens',
      'trend.duration': 'Time',
      'trend.noData': 'No valid usage',
      'trend.noTiming': 'No valid timing',
      'heat.title': 'Active hours',
      'heat.noData': 'No calls',
      'heat.low': 'Less',
      'heat.high': 'More',
      'heat.tip': '{day} {hour}:00 · {count} calls',
      'heat.tipWithTokens': '{day} {hour}:00 · {count} calls · {tokens} tokens',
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
      'dur.total': 'Total time',
      'dur.hint': 'Model and tool intervals can overlap; Other is the remaining wall time',
      'dur.noTiming': 'No timing recorded',
      'projects.title': 'Workspace distribution',
      'projects.turns': 'Turns',
      'projects.cost': 'Cost',
      'projects.unassigned': 'Unassigned workspace',
      'rank.models': 'Model usage',
      'models.speed': 'Rate',
      'models.cache': 'Cache',
      'models.cost': 'Cost',
      'models.unpriced': 'unpriced',
      'pricing.estimate': 'estimate',
      'rank.skills': 'Skills loaded',
      'rank.tools': 'Tool calls',
      'rank.turnSuffix': 'turns',
      'rank.empty': 'No records',
      'traj.turns': 'Turns',
      'traj.duration': 'Total time',
      'traj.tokens': 'Tokens',
      'traj.tools': 'Tool calls',
      'traj.cache': 'Cache hit',
      'traj.speed': 'Output rate',
      'traj.cost': 'Est. cost',
      'traj.metricCost': 'Cost',
      'traj.costTip': 'Estimated at the vendor list price of the calling endpoint ({currency}); unpriced models show no cost. Estimate only, not an actual bill.',
      'traj.metricCache': 'Cache',
      'traj.metricSpeed': 'Rate',
      'traj.overview': 'Per-turn chart',
      'traj.chooseMetric': 'Switch chart metric',
      'traj.collapseChart': 'Collapse chart',
      'traj.expandChart': 'Expand chart',
      'traj.turn': 'Turn {n}',
      'traj.turnMeta': '{tools} tool calls · {tokens} tokens',
      'traj.nodeDirectory': 'Node directory',
      'traj.noNodes': 'No nodes in this turn',
      'traj.noTrajectory': 'No trajectory yet',
      'traj.originalHint': 'Open the native DSH event ledger',
      'traj.type.turn': 'Turn',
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
      'traj.field.turn': 'Turn',
      'traj.field.step': 'Step',
      'traj.field.callId': 'Call ID',
      'traj.field.tool': 'Tool',
      'traj.field.usage': 'Usage',
      'traj.field.cache': 'Cache hit',
      'traj.field.speed': 'Output rate',
      'traj.field.cost': 'Est. cost',
      'traj.field.compacted': 'Shadowed items',
      'traj.field.tokensSaved': 'Shadowed tokens',
      'traj.input': 'Input',
      'traj.output': 'Output',
      'traj.raw': 'Raw',
      'traj.structured': 'Tree',
      'traj.noDetail': 'Select a node on the left to inspect it',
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

    // ── numeric & formatting helpers ────────────────────────────────────────
    function trimZero(text) { return text.replace(/\.0$/, '') }
    function exact(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—'
      return Math.round(value).toLocaleString('en-US')
    }
    function count(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—'
      if (Math.abs(value) < 1000) return String(Math.round(value))
      if (Math.abs(value) >= 999_500_000) return trimZero((value / 1e9).toFixed(1)) + 'B'
      if (Math.abs(value) >= 999_500) return trimZero((value / 1e6).toFixed(1)) + 'M'
      return trimZero((value / 1e3).toFixed(1)) + 'K'
    }
    function elapsed(ms) {
      if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
      if (ms === 0) return '0s'
      if (ms < 1000) return Math.max(0, Math.round(ms)) + 'ms'
      if (ms < 60_000) return trimZero((ms / 1000).toFixed(1)) + 's'
      const minutes = Math.floor(ms / 60_000)
      if (minutes < 60) return minutes + '分' + Math.floor((ms % 60_000) / 1000) + '秒'
      return Math.floor(minutes / 60) + '时' + String(minutes % 60).padStart(2, '0') + '分'
    }
    function axisDuration(ms) {
      if (ms >= 3_600_000) return Number((ms / 3_600_000).toFixed(1)) + '时'
      if (ms >= 60_000) return Number((ms / 60_000).toFixed(1)) + '分'
      return elapsed(ms)
    }
    function percent(value, digits = 1) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—'
      const clamped = Math.min(1, Math.max(0, value)) * 100
      const rounded = Number(clamped.toFixed(digits))
      // Never round a non-perfect ratio up to 100%; only an exact 1 is a perfect hit rate.
      if (rounded >= 100 && clamped < 100) return '>' + Number((100 - 10 ** -digits).toFixed(digits)) + '%'
      return rounded + '%'
    }
    function formatSpeed(rate) {
      if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—'
      return (rate >= 10 ? Math.round(rate) : Number(rate.toFixed(1))) + ' tok/s'
    }
    function withClock(time) {
      if (typeof time !== 'number' || !Number.isFinite(time)) return '—'
      const d = new Date(time)
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0')
    }
    function clipboardCopy(text) {
      try { void navigator.clipboard?.writeText(text) } catch {}
    }
    function usageParts(usage) {
      if (!usage || typeof usage !== 'object') return null
      const n = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0
      const u = n(usage.inputTokens), o = n(usage.outputTokens), r = n(usage.cacheReadTokens), w = n(usage.cacheWriteTokens)
      if (u + o + r + w === 0) return null
      return { input: u, output: o, cacheRead: r, cacheWrite: w, total: u + o + r + w }
    }

    const CURRENCY_SYMBOLS = { USD: '$', CNY: '¥', EUR: '€', GBP: '£', JPY: '¥', HKD: 'HK$' }
    function formatCost(value, currency = 'CNY') {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—'
      const code = String(currency || 'CNY').toUpperCase()
      const symbol = CURRENCY_SYMBOLS[code] || (code + ' ')
      const abs = Math.abs(value)
      if (abs > 0 && abs < 0.0001) return symbol + '<0.0001'
      const digits = abs < 0.01 ? 4 : abs < 1 ? 3 : 2
      const text = abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
      return (value < 0 ? '-' : '') + symbol + text
    }
    function loadPriceBook() {
      if (PRICE_BOOK) return Promise.resolve(PRICE_BOOK)
      if (!PRICE_BOOK_PROMISE) {
        PRICE_BOOK_PROMISE = fetch('/api/dsh-insight/pricing', {
          method: 'GET',
          headers: { accept: 'application/json' },
          credentials: 'same-origin',
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((body) => {
            PRICE_BOOK = body && Array.isArray(body.entries) ? body : null
            return PRICE_BOOK
          })
          .catch(() => null)
          .finally(() => { PRICE_BOOK_PROMISE = null })
      }
      return PRICE_BOOK_PROMISE
    }
    /** Lower-cased lookup forms of a reported model id; mirrors modelKeys() in lib/pricing.js. */
    function modelKeyForms(name) {
      if (typeof name !== 'string') return []
      const trimmed = name.trim().toLowerCase()
      if (trimmed === '') return []
      const forms = new Set([trimmed])
      const sep = trimmed.indexOf(' / ')
      if (sep >= 0) forms.add(trimmed.slice(sep + 3).trim())
      for (const form of [...forms]) {
        if (form.startsWith('models/')) forms.add(form.slice('models/'.length))
        if (form.includes('/')) forms.add(form.slice(form.lastIndexOf('/') + 1))
      }
      forms.delete('')
      return [...forms]
    }

    // ── time-of-day schedules; mirrors lib/pricing.js ─────────────────────────
    const WALL_FORMATTERS = new Map()
    function wallFormatter(timeZone) {
      let formatter = WALL_FORMATTERS.get(timeZone)
      if (formatter === undefined) {
        try {
          formatter = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        } catch {
          formatter = null
        }
        WALL_FORMATTERS.set(timeZone, formatter)
      }
      return formatter
    }
    /** Wall-clock time at `instant` in `timeZone`, expressed as a UTC timestamp. */
    function wallTime(timeZone, instant) {
      const formatter = wallFormatter(timeZone)
      if (!formatter) return null
      let year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0
      for (const part of formatter.formatToParts(new Date(instant))) {
        switch (part.type) {
          case 'year': year = Number(part.value); break
          case 'month': month = Number(part.value); break
          case 'day': day = Number(part.value); break
          case 'hour': hour = Number(part.value); break
          case 'minute': minute = Number(part.value); break
          case 'second': second = Number(part.value); break
          default: break
        }
      }
      return Date.UTC(year, month - 1, day, hour, minute, second)
    }
    function zoneOffset(timeZone, instant) {
      return wallTime(timeZone, instant) - Math.floor(instant / 1000) * 1000
    }
    function instantOfWall(timeZone, year, month, day, minutes) {
      const guess = Date.UTC(year, month - 1, day) + minutes * 60_000
      const first = guess - zoneOffset(timeZone, guess)
      return guess - zoneOffset(timeZone, first)
    }
    function isoDate(year, month, day) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
    const SHARE_CACHE = new WeakMap()
    /** Fraction (0..1) of [start, end) inside a schedule's windows; mirrors scheduleShare() in lib/pricing.js. */
    function scheduleShare(schedule, start, end) {
      if (!schedule || !(end > start)) return 0
      let cache = SHARE_CACHE.get(schedule)
      if (!cache) SHARE_CACHE.set(schedule, (cache = new Map()))
      const key = `${start}:${end}`
      const cached = cache.get(key)
      if (cached !== undefined) return cached
      const timeZone = schedule.timeZone
      const weekdays = Array.isArray(schedule.weekdays) ? schedule.weekdays : []
      const hours = Array.isArray(schedule.hours) ? schedule.hours : []
      const holidays = Array.isArray(schedule.holidays) ? schedule.holidays : []
      const firstWall = wallTime(timeZone, start)
      let share = 0
      if (firstWall !== null) {
        const dayStart = Math.floor(firstWall / 86_400_000) * 86_400_000
        let covered = 0
        for (let shift = -1; shift <= 1; shift += 1) {
          const date = new Date(dayStart + shift * 86_400_000)
          const year = date.getUTCFullYear()
          const month = date.getUTCMonth() + 1
          const day = date.getUTCDate()
          const weekday = ((date.getUTCDay() + 6) % 7) + 1
          if (!weekdays.includes(weekday)) continue
          if (holidays.includes(isoDate(year, month, day))) continue
          for (const window of hours) {
            if (!Array.isArray(window) || window.length !== 2) continue
            const open = Math.max(start, instantOfWall(timeZone, year, month, day, window[0] * 60))
            const close = Math.min(end, instantOfWall(timeZone, year, month, day, window[1] * 60))
            if (close > open) covered += close - open
          }
        }
        share = Math.min(1, covered / (end - start))
      }
      if (cache.size > 8192) cache.clear()
      cache.set(key, share)
      return share
    }

    /** Resolve (provider, model) to a regional price; mirrors resolve() in lib/pricing.js. */
    function buildPriceLookup(book) {
      if (!book || !Array.isArray(book.entries)) return null
      const byKey = new Map()
      for (const entry of book.entries) {
        if (!entry || !entry.prices) continue
        for (const key of entry.aliases || [entry.model]) {
          if (typeof key === 'string' && key.trim()) byKey.set(key.trim().toLowerCase(), entry)
        }
      }
      if (byKey.size === 0) return null
      const providerRegions = book.providerRegions && typeof book.providerRegions === 'object' ? book.providerRegions : {}
      return (provider, model) => {
        if (typeof model !== 'string') return null
        const raw = model.trim()
        if (!raw) return null
        let entry = null
        for (const key of modelKeyForms(raw)) {
          const found = byKey.get(key)
          if (found) {
            entry = found
            break
          }
        }
        if (!entry) return null
        let id = ''
        if (typeof provider === 'string' && provider.trim()) id = provider.trim().toLowerCase()
        else {
          const sep = raw.indexOf(' / ')
          if (sep >= 0) id = raw.slice(0, sep).trim().toLowerCase()
        }
        const region = providerRegions[id]
        const price = (region !== undefined && entry.prices[region]) || entry.prices[entry.defaultRegion]
        return price && price.base ? price : null
      }
    }
    /** Same four-bucket formula and time-of-day schedules as lib/pricing.js, using the public book's base rates. */
    function costFromParts(parts, price, time) {
      if (!parts || !price || !price.base) return null
      const rates = (r) => (
        parts.input * (r.input ?? 0)
        + parts.output * (r.output ?? 0)
        + parts.cacheRead * (r.cacheRead ?? 0)
        + parts.cacheWrite * (r.cacheWrite ?? 0)
      ) / 1_000_000
      const schedules = Array.isArray(price.schedules) ? price.schedules : []
      if (schedules.length === 0 || typeof time !== 'number' || !Number.isFinite(time)) return rates(price.base)
      // A message is a point in time: price a one-millisecond interval at its timestamp.
      const start = time
      const end = time + 1
      let total = 0
      let used = 0
      for (const schedule of schedules) {
        const share = scheduleShare(schedule, start, end)
        if (share <= 0) continue
        total += share * rates(schedule.base || schedule)
        used += share
        if (used >= 1) break
      }
      if (used < 1) total += (1 - used) * rates(price.base)
      return total
    }

    // ── icons ───────────────────────────────────────────────────────────────
    function IconInsight({ size = 16 }) {
      return e('svg', { width: size, height: size, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true },
        e('path', { d: 'M2.4 10c2.2-4 5-6 7.6-6s5.4 2 7.6 6c-2.2 4-5 6-7.6 6s-5.4-2-7.6-6Z', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' }),
        e('path', { d: 'M7 12.7V9.3M10 12.7V7.1M13 12.7V8.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
      )
    }
    function IconChevron({ size = 14, dir = 'down', className = '' }) {
      const deg = dir === 'up' ? 180 : dir === 'right' ? -90 : 0
      return e('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        className,
        style: { transform: `rotate(${deg}deg)`, transition: 'transform 150ms ease' },
      },
        e('path', { d: 'M4 6.25L8 10.25L12 6.25', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }
    function IconRefresh({ size = 15, className = '' }) {
      return e('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, className },
        e('path', { d: 'M13.2 8a5.2 5.2 0 1 1-1.3-3.45M13.2 2.8v2.7h-2.7', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }
    function IconCheck({ size = 13 }) {
      return e('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        e('path', { d: 'M3.5 8.5L6.5 11.5L12.5 4.8', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    // ── global data dashboard ───────────────────────────────────────────────
    const WEEK_KEYS = ['week.mon', 'week.tue', 'week.wed', 'week.thu', 'week.fri', 'week.sat', 'week.sun']
    const ALL_WORKSPACES = '__all__'
    const RANGE_OPTIONS = [['1', 'dash.today'], ['7', 'dash.7days'], ['30', 'dash.30days']]

    /** Custom dropdown menu fallback (never uses ugly native <select>). */
    function CustomWorkspaceDropdown({ tr, value, onChange, workspaces }) {
      const [open, setOpen] = useState(false)
      const wrapRef = useRef(null)
      const items = useMemo(() => [
        { id: ALL_WORKSPACES, label: tr('dash.allWorkspaces') },
        ...(workspaces ?? []).map((w) => ({ id: w.id, label: w.title })),
      ], [workspaces, tr])
      const selectedId = value === '' ? ALL_WORKSPACES : value
      const current = items.find((item) => item.id === selectedId) ?? items[0]

      useEffect(() => {
        if (!open) return
        const onDocClick = (ev) => {
          if (wrapRef.current && !wrapRef.current.contains(ev.target)) setOpen(false)
        }
        const onKey = (ev) => { if (ev.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDocClick)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDocClick)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      return e('div', { className: 'hi-dd', ref: wrapRef },
        e('button', {
          type: 'button',
          className: 'hi-dd-trigger',
          'aria-haspopup': 'listbox',
          'aria-expanded': open,
          'aria-label': tr('dash.workspaceCurrent', { name: current.label }),
          title: current.label,
          onClick: () => setOpen((v) => !v),
        },
          e('span', { className: 'hi-ws-label' }, current.label),
          e(IconChevron, { size: 13, className: 'hi-ws-chevron' + (open ? ' hi-ws-chevron-open' : '') }),
        ),
        open && e('div', { className: 'hi-dd-menu', role: 'listbox', 'aria-label': tr('dash.workspace') },
          items.map((item) => e('button', {
            key: item.id,
            type: 'button',
            role: 'option',
            className: 'hi-dd-item',
            'aria-selected': item.id === selectedId,
            onClick: () => {
              setOpen(false)
              onChange(item.id === ALL_WORKSPACES ? '' : item.id)
            },
          },
            e('span', { className: 'hi-dd-item-label' }, item.label),
            item.id === selectedId && e('span', { className: 'hi-dd-check' }, e(IconCheck, { size: 13 })),
          )),
        ),
      )
    }

    /** Workspace filter using DSH's own Menu + Button when available. */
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

      if (!ui || !ui.Menu || !ui.Button) {
        return e(CustomWorkspaceDropdown, { tr, value, onChange, workspaces })
      }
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
            ui.IconChevronDownOutlineRegular
              ? e(ui.IconChevronDownOutlineRegular, { size: 14, className: 'hi-ws-chevron' + (open ? ' hi-ws-chevron-open' : '') })
              : e(IconChevron, { size: 14, className: 'hi-ws-chevron' + (open ? ' hi-ws-chevron-open' : '') }),
          ),
        }),
      )
    }

    function DashboardHeader({ tr, days, setDays, workspaceId, setWorkspaceId, workspaces, loading, onRefresh }) {
      return e('header', { className: 'hi-head' },
        e('div', { className: 'hi-head-title' },
          e('h1', null, tr('nav.title')),
        ),
        e('div', { className: 'hi-head-actions' },
          e(WorkspaceMenu, { tr, value: workspaceId, onChange: setWorkspaceId, workspaces }),
          ui && ui.SegmentedControl
            ? e('span', { className: 'hi-native' },
              e(ui.SegmentedControl, {
                id: 'hi-range', value: String(days), label: tr('dash.range'),
                options: RANGE_OPTIONS.map(([value, key]) => ({ value, label: tr(key) })),
                onChange: (next) => setDays(Number(next)),
              }),
            )
            : e('div', { className: 'hi-range', role: 'group', 'aria-label': tr('dash.range') },
              RANGE_OPTIONS.map(([value, key]) =>
                e('button', { key: value, type: 'button', 'aria-pressed': String(days) === value, onClick: () => setDays(Number(value)) }, tr(key)),
              ),
            ),
          ui && ui.Button
            ? e('span', { className: 'hi-native' },
              e(ui.Button, {
                variant: 'outline', size: 'md', onClick: onRefresh, disabled: loading,
                icon: ui.IconRefreshOutlineRegular
                  ? e(ui.IconRefreshOutlineRegular, { size: 16, className: loading ? 'hi-spin-icon' : undefined })
                  : e(IconRefresh, { size: 15, className: loading ? 'hi-spin-icon' : undefined }),
              }, tr('common.refresh')),
            )
            : e('button', { type: 'button', className: 'hi-button', onClick: onRefresh, disabled: loading },
              e(IconRefresh, { size: 14, className: loading ? 'hi-spin-icon' : undefined }),
              e('span', null, tr('common.refresh')),
            ),
        ),
      )
    }

    function MetricSwitch({ label, options, value, onChange }) {
      return e('div', { className: 'hi-metric-switch', role: 'group', 'aria-label': label },
        options.map(([optValue, optLabel], idx) => e(React.Fragment, { key: optValue },
          idx > 0 && e('span', { 'aria-hidden': true, className: 'hi-slash' }, '/'),
          e('button', { type: 'button', 'aria-pressed': value === optValue, onClick: () => onChange(optValue) }, optLabel),
        )),
      )
    }

    function TokenComposition({ tr, tokens }) {
      if (!tokens || !tokens.total) return null
      const parts = [
        ['token.uncached', tokens.uncachedInput, 'hi-token-0'],
        ['token.output', tokens.output, 'hi-token-1'],
        ['token.cacheRead', tokens.cacheRead, 'hi-token-2'],
        ['token.cacheWrite', tokens.cacheWrite, 'hi-token-3'],
      ]
      return e('section', { className: 'hi-section hi-token-section', 'aria-label': tr('kpi.tokensComposition') },
        e('div', { className: 'hi-heading' },
          e('h2', null, tr('kpi.tokensComposition')),
        ),
        e('div', { className: 'hi-tokenbar' },
          e('div', { className: 'hi-tokenbar-track', 'aria-hidden': true },
            parts.map(([, value, cls]) => value > 0 ? e('i', { key: cls, className: cls, style: { width: (value / tokens.total * 100) + '%' } }) : null),
          ),
          e('div', { className: 'hi-tokenbar-legend' },
            parts.map(([key, value, cls]) => e('span', { key, title: exact(value) },
              e('i', { className: 'hi-legend-dot ' + cls }),
              tr(key) + ' ' + count(value),
            )),
          ),
        ),
      )
    }

    /** Clean even Y-axis ceiling >= peak so top (100%) and mid (50%) gridlines are exact, readable numbers. */
    function niceAxisTop(peak, mode) {
      if (!Number.isFinite(peak) || peak <= 0) return 0
      if (mode === 'duration') {
        let step
        if (peak >= 36_000_000) {
          const hours = peak / 3_600_000
          step = (10 ** Math.max(0, Math.floor(Math.log10(hours)) - 1)) * 3_600_000
        } else if (peak >= 7_200_000) {
          step = 1_800_000
        } else if (peak >= 3_600_000) {
          step = 900_000
        } else if (peak >= 600_000) {
          step = 300_000
        } else if (peak >= 60_000) {
          step = 30_000
        } else if (peak >= 10_000) {
          step = 5_000
        } else if (peak >= 1_000) {
          step = 1_000
        } else {
          step = 10 ** Math.max(0, Math.floor(Math.log10(peak)) - 1)
        }
        return Math.ceil(peak / (2 * step)) * 2 * step
      }
      const step = 10 ** Math.max(0, Math.floor(Math.log10(peak)) - 1)
      return Math.ceil(peak / (2 * step)) * 2 * step
    }

    /** Bar chart aligned with remote-multi-agent: shared baseline, Y-axis gridlines, non-overlapping X ticks. */
    function TrendSection({ tr, data }) {
      const [metric, setMetric] = useState('tokens')
      const [hover, setHover] = useState(null)
      const [selected, setSelected] = useState(null)
      const buckets = data.buckets ?? []
      const hourly = data.days === 1 || buckets.length === 24
      const useTokens = metric === 'tokens'
      const title = hourly ? tr('trend.hourly') : tr('trend.daily')
      const values = buckets.map((bucket) => useTokens ? bucket.tokens : bucket.durationMs)
      const peak = Math.max(0, ...values.map((v) => v ?? 0))
      const axisTop = niceAxisTop(peak, useTokens ? 'tokens' : 'duration')
      const pick = selected !== null && selected < buckets.length ? selected : Math.max(0, values.findLastIndex((v) => v !== null))
      const read = hover !== null && hover < buckets.length ? hover : pick
      const stride = hourly ? 6 : values.length <= 7 ? 1 : 7
      const fmtVal = (v) => useTokens ? count(v) : elapsed(v)
      const fmtAxis = (v) => useTokens ? count(v) : axisDuration(v)
      const hasAny = values.some((v) => v !== null)
      const readBucket = buckets[read]
      const readVal = values[read] ?? null

      return e('div', { className: 'hi-trend' },
        e('div', { className: 'hi-heading' },
          e('h2', null, title),
          e('span', { className: 'hi-heading-sub hi-mono' }, readBucket ? readBucket.label + ' · ' + fmtVal(readVal) : '—'),
          e(MetricSwitch, {
            label: title,
            value: metric,
            onChange: setMetric,
            options: [['tokens', tr('trend.token')], ['duration', tr('trend.duration')]],
          }),
        ),
        e('div', {
          className: 'hi-plot',
          role: 'group',
          'aria-label': title,
          onMouseLeave: () => setHover(null),
          onBlur: () => setHover(null),
        },
          axisTop > 0 && [[0, axisTop], [50, axisTop / 2]].map(([topPct, labelVal]) => e('span', {
            key: topPct,
            className: 'hi-gridline',
            style: { top: topPct + '%' },
          }, e('span', null, fmtAxis(labelVal)))),
          !hasAny && e('span', { className: 'hi-plot-empty' }, useTokens ? tr('trend.noData') : tr('trend.noTiming')),
          buckets.map((bucket, i) => {
            const v = values[i] ?? null
            const isFirst = i === 0
            const isLast = i === buckets.length - 1
            const showTick = isLast || (i % stride === 0 && (stride === 1 || i < buckets.length - 2))
            const barPct = v !== null && v > 0 && axisTop > 0 ? Math.min(100, (v / axisTop) * 100) : 0
            const tip = bucket.label + ' · ' + (useTokens ? exact(v) + ' Token' : elapsed(v))
            const tickText = hourly ? bucket.label.slice(0, 2) + '时' : bucket.label
            return e('button', {
              key: i,
              type: 'button',
              className: 'hi-plot-col' + (isFirst ? ' is-first' : '') + (isLast ? ' is-last' : ''),
              title: tip,
              'aria-label': tip,
              'aria-pressed': i === pick,
              tabIndex: i === pick ? 0 : -1,
              onClick: () => setSelected(i),
              onMouseEnter: () => setHover(i),
              onFocus: () => setHover(i),
            },
              v !== null && v > 0 && e('i', { className: 'hi-plot-bar', style: { height: barPct + '%' } }),
              showTick && e('span', { className: 'hi-plot-tick', 'aria-hidden': true }, tickText),
            )
          }),
        ),
      )
    }

    /** 7x24 heatmap aligned with remote-multi-agent: legend in heading, hour ticks anchored directly under cells. */
    function HeatSection({ tr, data }) {
      const heat = data.heat ?? new Array(168).fill(0)
      const heatTokens = data.heatTokens ?? null
      const [hover, setHover] = useState(null)
      const max = Math.max(0, ...heat)
      const peak = heat.indexOf(max)
      const tip = (index) => {
        const day = tr(WEEK_KEYS[Math.floor(index / 24)])
        const hour = String(index % 24).padStart(2, '0')
        const calls = exact(heat[index] ?? 0)
        const tok = heatTokens ? heatTokens[index] : null
        if (tok !== null && tok !== undefined) {
          return tr('heat.tipWithTokens', { day, hour, count: calls, tokens: count(tok) })
        }
        return tr('heat.tip', { day, hour, count: calls })
      }
      const level = (value) => !value ? 0 : value <= max * 0.18 ? 1 : value <= max * 0.42 ? 2 : value <= max * 0.7 ? 3 : 4
      const read = hover !== null ? hover : (max > 0 ? peak : null)

      return e('div', { className: 'hi-heat-wrap' },
        e('div', { className: 'hi-heading' },
          e('h2', null, tr('heat.title')),
          e('span', { className: 'hi-heading-sub hi-mono' }, read === null || max === 0 ? tr('heat.noData') : tip(read)),
          e('div', { className: 'hi-heat-scale' },
            tr('heat.low'),
            [0, 1, 2, 3, 4].map((l) => e('i', { key: l, 'data-level': l })),
            tr('heat.high'),
          ),
        ),
        e('div', { className: 'hi-heat-grid', role: 'group', 'aria-label': tr('heat.aria') },
          heat.map((value, index) => e('button', {
            key: index,
            type: 'button',
            className: 'hi-heat-cell',
            'data-level': level(value),
            'aria-label': tip(index),
            title: tip(index),
            tabIndex: index === (max > 0 ? peak : 0) ? 0 : -1,
            onMouseEnter: () => setHover(index),
            onMouseLeave: () => setHover(null),
            onFocus: () => setHover(index),
            onBlur: () => setHover(null),
            onClick: () => setHover(index),
          },
            index % 24 === 0 && e('span', { className: 'hi-heat-day', 'aria-hidden': true }, tr(WEEK_KEYS[index / 24])),
            index >= 144 && (index % 6 === 0 || index === 167) && e('small', { className: 'hi-heat-hour', 'aria-hidden': true }, String(index % 24).padStart(2, '0')),
          )),
        ),
      )
    }

    /** True geometric SVG donut ring with center label and zero filler footnotes. */
    function DurationSection({ tr, data }) {
      const { llmMs, toolMs, otherMs, wallMs } = data.duration ?? { llmMs: 0, toolMs: 0, otherMs: 0, wallMs: 0 }
      const parts = [
        { key: 'dur.model', value: llmMs, color: 'var(--dsw-alias-state-business-primary, #2563eb)', cls: 'hi-dur-0' },
        { key: 'dur.tool', value: toolMs, color: '#d97706', cls: 'hi-dur-1' },
        { key: 'dur.other', value: otherMs, color: '#cbd5e1', cls: 'hi-dur-2' },
      ]
      const partsSum = parts.reduce((sum, part) => sum + part.value, 0)
      const centerMs = wallMs > 0 ? wallMs : partsSum
      const nonZeroCount = parts.filter((part) => part.value > 0).length
      let offset = 0

      return e('div', { className: 'hi-dur-section' },
        e('div', { className: 'hi-heading' },
          e('h2', { title: tr('dur.hint') }, tr('dur.title')),
        ),
        partsSum === 0
          ? e('div', { className: 'hi-empty-box' }, tr('dur.noTiming'))
          : e('div', { className: 'hi-duration' },
            e('div', { className: 'hi-ring', role: 'img', 'aria-label': tr('dur.title'), title: tr('dur.hint') },
              e('svg', { viewBox: '0 0 120 120', width: 120, height: 120, className: 'hi-ring-svg', 'aria-hidden': true },
                e('circle', { cx: 60, cy: 60, r: 50, fill: 'none', stroke: 'var(--dsw-alias-bg-layer-2, #f1f5f9)', strokeWidth: 12 }),
                parts.map((part) => {
                  const share = partsSum > 0 ? (part.value / partsSum) * 100 : 0
                  const start = offset
                  offset += share
                  if (share <= 0) return null
                  const gap = nonZeroCount > 1 ? Math.min(0.45, share * 0.25) : 0
                  const dash = Math.max(0.2, share - gap)
                  return e('circle', {
                    key: part.key,
                    cx: 60,
                    cy: 60,
                    r: 50,
                    fill: 'none',
                    stroke: part.color,
                    strokeWidth: 12,
                    strokeLinecap: 'butt',
                    pathLength: 100,
                    strokeDasharray: `${dash} 100`,
                    strokeDashoffset: -start,
                    transform: 'rotate(-90 60 60)',
                  })
                }),
              ),
              e('b', null, elapsed(centerMs)),
              e('span', null, tr('dur.total')),
            ),
            e('div', { className: 'hi-dur-legend' },
              parts.map((part) => e('div', { key: part.key, className: 'hi-dur-row' },
                e('i', { className: 'hi-legend-dot ' + part.cls }),
                e('span', { className: 'hi-dur-name' }, tr(part.key)),
                e('span', { className: 'hi-mono' }, elapsed(part.value)),
                e('span', { className: 'hi-dur-pct hi-mono' }, partsSum > 0 ? (part.value / partsSum * 100).toFixed(1) + '%' : '—'),
              )),
            ),
          ),
      )
    }

    function RankList({ items, formatValue, maxItems = 12, sub = null, maxScale = null }) {
      const shown = items.slice(0, maxItems)
      if (!shown.length) return e('div', { className: 'hi-letter-empty' }, '—')
      const scale = maxScale ?? Math.max(...shown.map((item) => item.value ?? 0), 0)
      return e('div', { className: 'hi-ranks' },
        shown.map((item, index) => e('div', { key: index + ':' + item.name, className: 'hi-rank-row', title: sub ? sub(item) : item.name },
          e('span', { className: 'hi-rank-name' }, item.name),
          e('i', { className: 'hi-rank-track', 'aria-hidden': true }, e('i', { style: { width: (scale > 0 && item.value !== null && item.value > 0 ? Math.min(100, item.value / scale * 100) : 0) + '%' } })),
          e('span', { className: 'hi-rank-value hi-mono' }, formatValue(item.value)),
        )),
      )
    }

    function ModelSection({ tr, data }) {
      const [metric, setMetric] = useState('tokens')
      const currency = data.pricing?.baseCurrency ?? data.totals?.estimatedCost?.currency ?? 'CNY'
      const raw = data.models ?? []
      const items = raw
        .map((m) => ({
          ...m,
          value: metric === 'tokens'
            ? m.tokens
            : metric === 'speed'
              ? (m.outputTokensPerSec ?? null)
              : metric === 'cost'
                ? (m.cost ?? null)
                : (m.cacheHitRate ?? null),
        }))
        .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || b.tokens - a.tokens)
      const formatValue = metric === 'tokens'
        ? count
        : metric === 'speed'
          ? formatSpeed
          : metric === 'cost'
            ? (value) => formatCost(value, currency)
            : percent
      const tip = (m) => {
        const parts = [m.name, exact(m.tokens) + ' Token']
        if (m.outputTokensPerSec !== null && m.outputTokensPerSec !== undefined) parts.push(formatSpeed(m.outputTokensPerSec))
        if (m.cacheHitRate !== null && m.cacheHitRate !== undefined) parts.push(tr('models.cache') + ' ' + percent(m.cacheHitRate))
        if (m.cost !== null && m.cost !== undefined) parts.push(tr('models.cost') + ' ' + formatCost(m.cost, currency) + ' (' + tr('pricing.estimate') + ')')
        else if (metric === 'cost') parts.push(tr('models.unpriced'))
        return parts.join(' · ')
      }
      return e('div', { className: 'hi-ranking hi-ranking-wide' },
        e('div', { className: 'hi-heading' },
          e('h2', null, tr('rank.models')),
          e(MetricSwitch, {
            label: tr('rank.models'),
            value: metric,
            onChange: setMetric,
            options: [
              ['tokens', tr('trend.token')],
              ['speed', tr('models.speed')],
              ['cache', tr('models.cache')],
              ['cost', tr('models.cost')],
            ],
          }),
        ),
        items.length === 0
          ? e('div', { className: 'hi-empty-box hi-empty-box-small' }, tr('rank.empty'))
          : e(RankList, {
            items,
            formatValue,
            maxScale: metric === 'cache' ? 1 : null,
            sub: tip,
          }),
      )
    }

    function ProjectSection({ tr, data }) {
      const [metric, setMetric] = useState('tokens')
      const currency = data.pricing?.baseCurrency ?? data.totals?.estimatedCost?.currency ?? 'CNY'
      const projects = (data.projects ?? []).map((p) => ({
        ...p,
        value: metric === 'tokens' ? p.tokens : metric === 'cost' ? (p.cost ?? null) : p.turns,
      })).sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || b.tokens - a.tokens)
      return e('div', { className: 'hi-projects' },
        e('div', { className: 'hi-heading' },
          e('h2', null, tr('projects.title')),
          e(MetricSwitch, {
            label: tr('projects.title'),
            value: metric,
            onChange: setMetric,
            options: [['tokens', tr('trend.token')], ['cost', tr('projects.cost')]],
          }),
        ),
        e(RankList, {
          items: projects.map((p) => ({ name: p.name, value: p.value })),
          formatValue: metric === 'tokens' ? count : (v) => formatCost(v, currency),
          maxItems: 10,
        }),
      )
    }

    function Ranking({ tr, title, items, formatValue, maxItems, sub, className = '' }) {
      return e('div', { className: 'hi-ranking' + (className ? ' ' + className : '') },
        e('div', { className: 'hi-heading' }, e('h2', null, title)),
        items.length === 0
          ? e('div', { className: 'hi-empty-box hi-empty-box-small' }, tr('rank.empty'))
          : e(RankList, { items, formatValue, maxItems, sub }),
      )
    }

    function DashboardBody({ tr, data, days }) {
      const tokens = data.totals.tokens
      const coverage = data.coverage ?? { turns: 0, measuredTurns: 0, timedTurns: 0, scanErrors: 0 }
      const cache = data.totals.cache ?? {
        hitRate: data.totals.cacheHitRate ?? null,
        cacheReadTokens: tokens?.cacheRead ?? 0,
        promptTokens: (tokens?.uncachedInput ?? 0) + (tokens?.cacheRead ?? 0) + (tokens?.cacheWrite ?? 0),
        measured: coverage.measuredTurns,
      }
      const throughput = data.totals.throughput ?? null
      const cacheTip = cache.measured > 0
        ? tr('kpi.cacheTip', {
          measured: cache.measured,
          read: exact(cache.cacheReadTokens),
          prompt: exact(cache.promptTokens),
          valid: coverage.measuredTurns,
          total: coverage.turns,
        })
        : tr('kpi.cacheTipEmpty')
      const throughputTip = throughput && throughput.measured > 0
        ? tr('kpi.throughputTip', {
          measured: throughput.measured,
          output: exact(throughput.outputTokens),
          model: elapsed(throughput.modelMs),
        })
        : tr('kpi.throughputTipEmpty')
      const estimatedCost = data.totals.estimatedCost ?? null
      const hasCost = Boolean(estimatedCost && estimatedCost.pricedModels > 0)
      const costCurrency = estimatedCost?.currency ?? data.pricing?.baseCurrency ?? 'CNY'
      const costTokenTotal = estimatedCost ? estimatedCost.pricedTokens + estimatedCost.unpricedTokens : 0
      const costCoverage = costTokenTotal > 0 ? ((estimatedCost.pricedTokens / costTokenTotal) * 100).toFixed(1) : '0.0'
      const costTip = hasCost
        ? tr('kpi.costTip', {
          date: data.pricing?.updatedAt || '—',
          currency: costCurrency,
          priced: estimatedCost.pricedModels,
          total: estimatedCost.totalModels,
          coverage: costCoverage,
          unpriced: estimatedCost.unpricedModels && estimatedCost.unpricedModels.length
            ? estimatedCost.unpricedModels.join(', ')
            : '—',
        })
        : tr('kpi.costTipEmpty')
      const hasRecord = coverage.turns > 0 || (data.totals.toolCalls ?? 0) > 0

      return e('main', {
        className: 'hi-body',
        ...(ui ? { id: 'hi-range-' + days + '-panel', role: 'tabpanel', 'aria-labelledby': 'hi-range-' + days } : {}),
      },
        e('section', { className: 'hi-kpis', 'aria-label': '核心指标' },
          e('div', { className: 'hi-kpi', title: tr('kpi.sessionsTip') },
            e('div', { className: 'hi-kpi-label' }, tr('kpi.sessions')),
            e('div', { className: 'hi-kpi-value' }, exact(data.totals.sessions)),
          ),
          e('div', { className: 'hi-kpi' },
            e('div', { className: 'hi-kpi-label' }, tr('kpi.turns')),
            e('div', { className: 'hi-kpi-value' }, exact(data.totals.turns)),
          ),
          e('div', { className: 'hi-kpi' },
            e('div', { className: 'hi-kpi-label' },
              tr('kpi.tokens'),
              coverage.measuredTurns < coverage.turns && e('span', { className: 'hi-kpi-cov' }, ` · ${coverage.measuredTurns}/${coverage.turns}`),
            ),
            e('div', { className: 'hi-kpi-value', title: tokens ? exact(tokens.total) : undefined }, count(tokens?.total ?? null)),
            e('small', { className: 'hi-kpi-sub', title: cacheTip },
              tr('kpi.cacheHitLabel') + ' ',
              e('span', { className: 'hi-mono' }, percent(cache.hitRate)),
            ),
          ),
          e('div', { className: 'hi-kpi' },
            e('div', { className: 'hi-kpi-label' }, tr('kpi.cost')),
            e('div', { className: 'hi-kpi-value', title: costTip }, hasCost ? formatCost(estimatedCost.amount, costCurrency) : '—'),
            hasCost && e('small', { className: 'hi-kpi-sub', title: costTip }, tr('kpi.costSub', { coverage: costCoverage })),
          ),
          e('div', { className: 'hi-kpi' },
            e('div', { className: 'hi-kpi-label' }, tr('kpi.tools')),
            e('div', { className: 'hi-kpi-value', title: exact(data.totals.toolCalls) }, count(data.totals.toolCalls)),
          ),
          e('div', { className: 'hi-kpi', title: tr('kpi.durationTip') },
            e('div', { className: 'hi-kpi-label' },
              tr('kpi.duration'),
              coverage.timedTurns < coverage.turns && e('span', { className: 'hi-kpi-cov' }, ` · ${coverage.timedTurns}/${coverage.turns}`),
            ),
            e('div', { className: 'hi-kpi-value' }, elapsed(data.totals.durationMs)),
            e('small', { className: 'hi-kpi-sub', title: throughputTip },
              tr('kpi.avgOutputLabel') + ' ',
              e('span', { className: 'hi-mono' }, throughput ? formatSpeed(throughput.outputTokensPerSec) : '—'),
            ),
          ),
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
          e(ModelSection, { tr, data }),
          e(Ranking, { tr, title: tr('rank.skills'), items: (data.skills ?? []).map((s) => ({ name: s.name, value: s.value })), formatValue: exact }),
          e(Ranking, { tr, title: tr('rank.tools'), items: (data.tools ?? []).map((s) => ({ name: s.name, value: s.value })), formatValue: exact }),
        ),
        !hasRecord && e('p', { className: 'hi-empty-range', role: 'status' }, tr('common.emptyRange')),
        coverage.scanErrors > 0 && e('p', { className: 'hi-scan-errors', role: 'status' }, tr('dash.scanErrors', { count: coverage.scanErrors })),
      )
    }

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
      const cacheKey = `${days}:${workspaceId}`
      const [data, setData] = useState(() => DASHBOARD_CACHE.get('30:') ?? null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(() => !DASHBOARD_CACHE.has('30:'))
      const [version, setVersion] = useState(0)
      const [forceRefresh, setForceRefresh] = useState(false)
      const rootRef = useResetScrollOnMount()
      const swrRetries = useRef(0)
      const swrTimer = useRef(null)

      useEffect(() => {
        const cached = DASHBOARD_CACHE.get(cacheKey)
        if (cached) setData(cached)
      }, [cacheKey])

      useEffect(() => {
        const controller = new AbortController()
        setLoading(true)
        setError('')
        const query = new URLSearchParams({ days: String(days) })
        if (workspaceId) query.set('workspaceId', workspaceId)
        if (forceRefresh) query.set('refresh', '1')
        query.set('_', String(version))
        fetch('/api/dsh-insight/summary?' + query.toString(), {
          method: 'GET',
          headers: { accept: 'application/json' },
          credentials: 'same-origin',
          signal: controller.signal,
        })
          .then(async (res) => {
            let body = null
            try { body = await res.json() } catch {}
            if (!res.ok) throw new Error(body && body.error ? body.error : 'HTTP ' + res.status)
            if (!body || typeof body !== 'object' || !body.totals) throw new Error('invalid response')
            DASHBOARD_CACHE.set(cacheKey, body)
            setData(body)
            setLoading(false)
            setForceRefresh(false)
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
            setForceRefresh(false)
          })
        return () => {
          controller.abort()
          if (swrTimer.current !== null) { clearTimeout(swrTimer.current); swrTimer.current = null }
        }
      }, [days, workspaceId, version, cacheKey])

      const onRefresh = useCallback(() => {
        setForceRefresh(true)
        setVersion((value) => value + 1)
      }, [])

      const workspaces = data?.workspaces ?? []
      const header = e(DashboardHeader, {
        tr, days, setDays, workspaceId, setWorkspaceId, workspaces, loading, onRefresh,
      })

      if (!data && loading) {
        return e('div', { className: 'hi-root hi-dash-root', ref: rootRef },
          e('style', null, CSS),
          e('div', { className: 'hi-page' },
            header,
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
          error && e('div', { className: 'hi-error', role: 'alert' },
            e('span', null, tr('dash.error')),
            e('span', { className: 'hi-error-detail' }, error),
            e('button', { type: 'button', className: 'hi-button', onClick: onRefresh }, tr('common.retry')),
          ),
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
      turn: 'traj.type.turn',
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
    function shorten(text, max = 64) {
      const flat = String(text || '').replace(/\s+/g, ' ').trim()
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
        case 'turn': return node.title || tr('traj.turn', { n: node.turn })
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
      if (node.kind === 'turn') return node.durationMs ?? null
      if (node.kind === 'tool-result' && typeof node.callTime === 'number') return Math.max(0, node.time - node.callTime)
      if (node.kind === 'assistant' && node.timing && typeof node.timing.stepStartTime === 'number') {
        return Math.max(0, node.time - node.timing.stepStartTime)
      }
      return null
    }
    function nodeIO(node) {
      switch (node.kind) {
        case 'turn':
          return { input: clip(node.input ?? ''), output: clip(node.output ?? '') }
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
        case 'model-retry':
          return { input: '', output: '' }
        default:
          return { input: '', output: clip(jsonText(node.data ?? node.type ?? '')) }
      }
    }
    function nodeFields(node, tr, priceLookup = null, currency = 'CNY') {
      const fields = []
      const add = (label, value) => { if (value !== undefined && value !== null && value !== '') fields.push([label, String(value)]) }
      if (typeof node.turn === 'number') add(tr('traj.field.turn'), node.turn)
      if (typeof node.step === 'number') add(tr('traj.field.step'), node.step)
      if (node.kind === 'turn') {
        if (node.tokens !== null) add(tr('traj.field.usage'), `${count(node.tokens)} Token`)
        if (node.cacheHitRate !== null) add(tr('traj.field.cache'), percent(node.cacheHitRate, 1))
        if (node.outputTokensPerSec !== null) add(tr('traj.field.speed'), formatSpeed(node.outputTokensPerSec))
        if (node.cost !== null && node.cost !== undefined) add(tr('traj.field.cost'), formatCost(node.cost, node.costCurrency || currency))
      }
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
        if (parts) {
          add(tr('traj.field.usage'), [
            count(parts.input) + ' in',
            count(parts.output) + ' out',
            count(parts.cacheRead) + ' cache read',
            count(parts.cacheWrite) + ' cache write',
          ].join(' · '))
          if (priceLookup) {
            const cost = costFromParts(parts, priceLookup(node.providerMetadata?.provider, node.providerMetadata?.model), node.time)
            add(tr('traj.field.cost'), cost === null ? tr('models.unpriced') : formatCost(cost, currency))
          }
        }
      }
      return fields
    }

    function buildTurnModel(snapshot, tr, priceLookup = null, currency = 'CNY') {
      const rounds = new Map()
      const ensure = (turn) => {
        let round = rounds.get(turn)
        if (!round) {
          round = {
            turn, nodes: [], requests: [], start: Infinity, end: -Infinity,
            durationMs: null, tokens: null, measured: false, toolCalls: 0,
            inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
            llmMs: 0, cacheHitRate: null, outputTokensPerSec: null, cost: null, costCurrency: currency,
            running: false, failed: false, aborted: false, reason: null,
            rootNode: null,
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
        let firstUserText = ''
        let lastAssistantText = ''
        let costSum = 0, costUsageNodes = 0, costPricedNodes = 0, costIncomplete = false
        for (const node of round.nodes) {
          if (typeof node.time === 'number') {
            round.start = Math.min(round.start, node.time)
            round.end = Math.max(round.end, node.time)
          }
          if (node.kind === 'user' && !firstUserText) {
            firstUserText = contentText(node.content)
          }
          if (node.kind === 'assistant') {
            const text = contentText(node.blocks)
            if (text) lastAssistantText = text
            const dur = nodeDuration(node)
            if (dur !== null) round.llmMs += dur
            const parts = usageParts(node.usage)
            if (parts) {
              round.inputTokens += parts.input
              round.outputTokens += parts.output
              round.cacheReadTokens += parts.cacheRead
              round.cacheWriteTokens += parts.cacheWrite
              round.measured = true
              costUsageNodes += 1
              const nodeCost = costFromParts(parts, priceLookup ? priceLookup(node.providerMetadata?.provider, node.providerMetadata?.model) : null, node.time)
              if (nodeCost === null) costIncomplete = true
              else { costSum += nodeCost; costPricedNodes += 1 }
            }
            for (const block of node.blocks ?? []) if (block && block.kind === 'tool-call') round.toolCalls += 1
          }
        }
        let reqInput = 0, reqOutput = 0, reqCacheRead = 0, reqCacheWrite = 0, reqLlmMs = 0
        let requestMeasured = false
        for (const request of round.requests) {
          if (typeof request.startedAt === 'number') round.start = Math.min(round.start, request.startedAt)
          if (typeof request.completedAt === 'number') round.end = Math.max(round.end, request.completedAt)
          if (typeof request.startedAt === 'number' && typeof request.completedAt === 'number' && request.completedAt >= request.startedAt) {
            reqLlmMs += request.completedAt - request.startedAt
          }
          const parts = usageParts(request.usage)
          if (parts) {
            reqInput += parts.input
            reqOutput += parts.output
            reqCacheRead += parts.cacheRead
            reqCacheWrite += parts.cacheWrite
            requestMeasured = true
          }
        }
        if (!round.measured && requestMeasured) {
          round.inputTokens = reqInput
          round.outputTokens = reqOutput
          round.cacheReadTokens = reqCacheRead
          round.cacheWriteTokens = reqCacheWrite
          round.measured = true
        }
        if (round.llmMs === 0 && reqLlmMs > 0) round.llmMs = reqLlmMs
        if (round.measured) {
          round.tokens = round.inputTokens + round.outputTokens + round.cacheReadTokens + round.cacheWriteTokens
          const promptTokens = round.inputTokens + round.cacheReadTokens + round.cacheWriteTokens
          if (promptTokens > 0) round.cacheHitRate = Math.min(1, round.cacheReadTokens / promptTokens)
          if (round.outputTokens > 0 && round.llmMs > 0) {
            round.outputTokensPerSec = round.outputTokens / (round.llmMs / 1000)
          }
          if (costUsageNodes > 0 && !costIncomplete && costPricedNodes === costUsageNodes) round.cost = costSum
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
        round.title = shorten(firstUserText, 48) || tr('traj.turn', { n: round.turn })
        round.rootId = 'turn:' + round.turn
        round.rootNode = {
          id: round.rootId,
          kind: 'turn',
          turn: round.turn,
          title: round.title,
          time: Number.isFinite(round.start) ? round.start : null,
          durationMs: round.durationMs,
          tokens: round.tokens,
          cacheHitRate: round.cacheHitRate,
          outputTokensPerSec: round.outputTokensPerSec,
          cost: round.cost,
          costCurrency: currency,
          input: firstUserText,
          output: lastAssistantText,
          isError: round.failed,
        }
        out.push(round)
      }
      return out
    }

    function tryParseJson(text) {
      if (typeof text !== 'string') return null
      const trimmed = text.trim()
      if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return null
      if (trimmed.length > 60000) return null
      try {
        const value = JSON.parse(trimmed)
        if (value !== null && typeof value === 'object') return value
      } catch {}
      return null
    }

    function JsonNode({ value, depth = 0 }) {
      if (value === null) return e('span', { className: 'hi-j-null' }, 'null')
      if (typeof value === 'boolean') return e('span', { className: 'hi-j-bool' }, String(value))
      if (typeof value === 'number') return e('span', { className: 'hi-j-num' }, String(value))
      if (typeof value === 'string') return e('span', { className: 'hi-j-str' }, value)
      if (depth >= 4) return e('pre', { className: 'hi-j-pre' }, jsonText(value))
      const isArr = Array.isArray(value)
      const entries = isArr ? value.map((v, i) => ['#' + i, v]) : Object.entries(value)
      if (!entries.length) return e('span', { className: 'hi-j-null' }, isArr ? '[]' : '{}')
      return e('div', { className: 'hi-j-grid' },
        entries.slice(0, 40).map(([k, v]) => e(React.Fragment, { key: k },
          e('div', { className: 'hi-j-key', title: k }, k),
          e('div', { className: 'hi-j-val' }, e(JsonNode, { value: v, depth: depth + 1 })),
        )),
        entries.length > 40 && e('div', { className: 'hi-j-more' }, `… 其余 ${entries.length - 40} 项`),
      )
    }

    function DetailBlock({ tr, label, text }) {
      const parsed = useMemo(() => tryParseJson(text), [text])
      const [rawMode, setRawMode] = useState(false)
      if (!text) return null
      const showTree = parsed !== null && !rawMode
      return e('section', { className: 'hi-detail-section' },
        e('div', { className: 'hi-detail-section-head' },
          e('span', { className: 'hi-detail-label' }, label),
          parsed !== null && e('button', {
            type: 'button',
            className: 'hi-inline-btn',
            onClick: () => setRawMode((v) => !v),
          }, rawMode ? tr('traj.structured') : tr('traj.raw')),
        ),
        showTree
          ? e('div', { className: 'hi-code hi-json-box' }, e(JsonNode, { value: parsed }))
          : e('pre', { className: 'hi-code' }, text),
      )
    }

    function trajChartScale(metric, rounds, currency = 'CNY') {
      if (metric === 'cacheHitRate') {
        return { top: 1, label: (v) => percent(v, 0) }
      }
      if (metric === 'cost') {
        const peak = rounds.reduce((m, r) => Math.max(m, r.cost ?? 0), 0)
        return { top: peak > 0 ? peak : 0, label: (v) => formatCost(v, currency) }
      }
      const peak = rounds.reduce((m, r) => Math.max(m, r[metric] ?? 0), 0)
      if (metric === 'outputTokensPerSec') {
        const step = peak >= 100 ? 25 : peak >= 20 ? 5 : 2
        const top = peak > 0 ? Math.ceil(peak / (2 * step)) * 2 * step : 0
        return { top, label: formatSpeed }
      }
      if (metric === 'durationMs') {
        let step = 10 ** Math.max(0, Math.floor(Math.log10(peak || 1)) - 1)
        if (peak >= 60_000) step = peak >= 3_600_000 ? 900_000 : peak >= 300_000 ? 60_000 : 15_000
        const top = peak > 0 ? Math.ceil(peak / (2 * step)) * 2 * step : 0
        return { top, label: elapsed }
      }
      const step = 10 ** Math.max(0, Math.floor(Math.log10(peak || 1)) - 1)
      const top = peak > 0 ? Math.ceil(peak / (2 * step)) * 2 * step : 0
      return { top, label: count }
    }

    function TrajectoryBars({ tr, rounds, metric, selectedTurn, onHover, onSelect, currency = 'CNY' }) {
      const scale = useMemo(() => trajChartScale(metric, rounds, currency), [metric, rounds, currency])
      return e('div', { className: 'hi-tchart', role: 'group', 'aria-label': tr('traj.overview') },
        e('div', { className: 'hi-tchart-axis', 'aria-hidden': true },
          scale.top > 0 && e(React.Fragment, null,
            e('span', null, scale.label(scale.top)),
            e('span', null, scale.label(scale.top / 2)),
          ),
        ),
        e('div', { className: 'hi-tchart-scroll', onMouseLeave: () => onHover(null), onBlur: () => onHover(null) },
          e('div', { className: 'hi-tchart-bars' },
            rounds.map((round) => {
              const value = round[metric]
              const picked = round.turn === selectedTurn
              const pct = value !== null && scale.top > 0 ? Math.min(100, Math.max(0, (value / scale.top) * 100)) : 0
              const anomaly = round.aborted ? 'aborted' : round.failed ? 'failed' : null
              const desc = `${tr('traj.turn', { n: round.turn })} · ${scale.label(value)} · ${tr('traj.turnMeta', { tools: round.toolCalls, tokens: count(round.tokens) })}`
              return e('button', {
                key: round.turn,
                type: 'button',
                className: 'hi-tchart-col',
                title: desc,
                'aria-label': desc,
                'aria-current': picked || undefined,
                onMouseEnter: () => onHover(round.turn),
                onFocus: () => onHover(round.turn),
                onClick: () => onSelect(round.turn),
              },
                e('span', { className: 'hi-tchart-plot' },
                  e('span', {
                    className: 'hi-tchart-bar',
                    'data-missing': value === null ? 'true' : undefined,
                    style: { height: pct + '%' },
                  },
                    anomaly && e('i', { className: 'hi-tchart-dot', 'data-anomaly': anomaly }),
                    value === null && e('span', { className: 'hi-tchart-missing' }, round.running ? '···' : '—'),
                  ),
                ),
                e('span', { className: 'hi-tchart-idx' }, String(round.turn)),
              )
            }),
          ),
        ),
      )
    }

    function TrajectoryDetail({ tr, node, priceLookup = null, currency = 'CNY' }) {
      const [copied, setCopied] = useState(false)
      const io = useMemo(() => node ? nodeIO(node) : { input: '', output: '' }, [node])
      const fields = useMemo(() => node ? nodeFields(node, tr, priceLookup, currency) : [], [node, tr, priceLookup, currency])
      if (!node) return e('div', { className: 'hi-detail hi-detail-empty' }, tr('traj.noDetail'))
      const kindLabel = nodeKindLabel(node, tr)
      const duration = nodeDuration(node)
      const status = node.kind === 'tool-result'
        ? (node.isError ? 'failed' : 'ok')
        : (node.kind === 'turn-error' || (node.kind === 'turn' && node.isError))
          ? 'failed'
          : null
      const copyText = [
        nodeTitle(node, tr),
        kindLabel + ' · ' + withClock(node.time) + (duration !== null ? ' · ' + elapsed(duration) : ''),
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
              duration !== null && e('span', { className: 'hi-mono' }, elapsed(duration)),
              status && e('span', { className: 'hi-status', 'data-status': status }, status === 'failed' ? tr('traj.status.failed') : tr('traj.status.ok')),
            ),
          ),
          ui && ui.Button
            ? e(ui.Button, { variant: 'outline', size: 'sm', className: 'hi-copy-button', onClick: copy }, copyLabel)
            : e('button', { type: 'button', className: 'hi-button hi-copy-button', onClick: copy }, copyLabel),
        ),
        fields.length > 0 && e('dl', { className: 'hi-detail-fields' },
          fields.map(([label, value]) => e(React.Fragment, { key: label },
            e('dt', null, label),
            e('dd', null, value),
          )),
        ),
        e(DetailBlock, { tr, label: tr('traj.input'), text: io.input }),
        e(DetailBlock, { tr, label: tr('traj.output'), text: io.output }),
        !io.input && !io.output && fields.length === 0 && e('p', { className: 'hi-muted' }, tr('traj.noDetail')),
      )
    }

    function TrajectoryInsightView({ tr, sessionId, useTrajectory }) {
      const snapshot = useTrajectory((value) => value) ?? EMPTY_TRAJECTORY
      const [priceBook, setPriceBook] = useState(() => PRICE_BOOK)
      useEffect(() => {
        let cancelled = false
        if (!PRICE_BOOK) {
          loadPriceBook().then((book) => { if (!cancelled && book) setPriceBook(book) })
        }
        return () => { cancelled = true }
      }, [])
      const priceLookup = useMemo(() => buildPriceLookup(priceBook), [priceBook])
      const currency = priceBook?.baseCurrency || 'CNY'
      const rounds = useMemo(() => buildTurnModel(snapshot, tr, priceLookup, currency), [snapshot, tr, priceLookup, currency])
      const [metric, setMetric] = useState('durationMs')
      const [hoveredTurn, setHoveredTurn] = useState(null)
      const [chartOpen, setChartOpen] = useState(true)
      const [expanded, setExpanded] = useState(() => new Set())
      const [selectedId, setSelectedId] = useState(null)
      const rootRef = useResetScrollOnMount()
      const topRef = useRef(null)
      const detailRef = useRef(null)

      // Publish frozen top height so the two-column workspace below sizes cleanly without hiding the header.
      useEffect(() => {
        const top = topRef.current
        const root = rootRef.current
        if (!top || !root || typeof ResizeObserver === 'undefined') return
        const publish = () => root.style.setProperty('--hi-traj-top-h', top.offsetHeight + 'px')
        publish()
        const observer = new ResizeObserver(publish)
        observer.observe(top)
        return () => observer.disconnect()
      }, [rootRef, chartOpen])

      const lastTurn = rounds.length ? rounds[rounds.length - 1].turn : null
      const lastTurnRef = useRef(null)
      useEffect(() => {
        lastTurnRef.current = lastTurn
        setExpanded(lastTurn === null ? new Set() : new Set([lastTurn]))
        setSelectedId(lastTurn === null ? null : 'turn:' + lastTurn)
      }, [sessionId])

      useEffect(() => {
        if (lastTurn === null || lastTurn === lastTurnRef.current) return
        lastTurnRef.current = lastTurn
        setExpanded(new Set([lastTurn]))
      }, [lastTurn])

      const nodeById = useMemo(() => {
        const map = new Map()
        for (const round of rounds) {
          map.set(round.rootId, { node: round.rootNode, turn: round.turn })
          for (const node of round.nodes) {
            map.set('seq:' + node.seq, { node, turn: round.turn })
          }
        }
        return map
      }, [rounds])

      const fallbackId = rounds.length ? rounds[rounds.length - 1].rootId : null
      const activeEntry = (selectedId && nodeById.get(selectedId)) || (fallbackId && nodeById.get(fallbackId)) || null
      const selected = activeEntry?.node ?? null
      const selectedKey = selected ? (selected.kind === 'turn' ? selected.id : 'seq:' + selected.seq) : null
      const selectedTurn = activeEntry?.turn ?? lastTurn

      useEffect(() => {
        if (detailRef.current) detailRef.current.scrollTop = 0
      }, [selectedKey])

      const selectRound = useCallback((turn) => {
        const round = rounds.find((item) => item.turn === turn)
        if (!round) return
        setExpanded(new Set([turn]))
        setSelectedId(round.rootId)
      }, [rounds])

      const toggleTurn = useCallback((turn) => {
        setExpanded((previous) => {
          const next = new Set(previous)
          if (next.has(turn)) next.delete(turn)
          else next.add(turn)
          return next
        })
      }, [])

      // Session-level totals for the compact KPIs.
      const summary = useMemo(() => {
        let durationMs = 0, timed = 0, tokens = 0, measured = 0, tools = 0
        let cacheRead = 0, cachePrompt = 0, cacheMeasured = 0
        let outTok = 0, llmMs = 0, speedMeasured = 0
        let cost = 0, costMeasured = 0
        for (const r of rounds) {
          tools += r.toolCalls
          if (r.durationMs !== null) { durationMs += r.durationMs; timed += 1 }
          if (r.tokens !== null) { tokens += r.tokens; measured += 1 }
          const prompt = r.inputTokens + r.cacheReadTokens + r.cacheWriteTokens
          if (r.measured && prompt > 0) { cacheRead += r.cacheReadTokens; cachePrompt += prompt; cacheMeasured += 1 }
          if (r.measured && r.outputTokens > 0 && r.llmMs > 0) { outTok += r.outputTokens; llmMs += r.llmMs; speedMeasured += 1 }
          if (r.cost !== null && r.cost !== undefined) { cost += r.cost; costMeasured += 1 }
        }
        return {
          turns: rounds.length,
          durationMs: timed > 0 ? durationMs : null,
          timed,
          tokens: measured > 0 ? tokens : null,
          measured,
          tools,
          cacheHitRate: cachePrompt > 0 ? Math.min(1, cacheRead / cachePrompt) : null,
          cacheMeasured,
          outputTokensPerSec: llmMs > 0 ? outTok / (llmMs / 1000) : null,
          speedMeasured,
          cost: costMeasured > 0 ? cost : null,
          costMeasured,
          currency,
        }
      }, [rounds])

      const readoutTurn = rounds.find((r) => r.turn === (hoveredTurn ?? selectedTurn)) ?? rounds[rounds.length - 1] ?? null
      const readoutText = readoutTurn
        ? [
          tr('traj.turn', { n: readoutTurn.turn }),
          readoutTurn.durationMs !== null ? elapsed(readoutTurn.durationMs) : (readoutTurn.running ? tr('traj.status.running') : ''),
          readoutTurn.tokens !== null ? count(readoutTurn.tokens) + ' Token' : '',
          readoutTurn.cacheHitRate !== null ? tr('traj.metricCache') + ' ' + percent(readoutTurn.cacheHitRate, 0) : '',
          readoutTurn.outputTokensPerSec !== null ? formatSpeed(readoutTurn.outputTokensPerSec) : '',
          readoutTurn.cost !== null && readoutTurn.cost !== undefined ? tr('traj.metricCost') + ' ' + formatCost(readoutTurn.cost, currency) : '',
        ].filter(Boolean).join(' · ')
        : tr('traj.overview')

      const cov = (n) => n < summary.turns ? e('span', { className: 'hi-kpi-cov' }, ` · ${n}/${summary.turns}`) : null

      return e('div', { className: 'hi-root hi-traj-root', ref: rootRef },
        e('style', null, CSS),
        e('div', { className: 'hi-traj-page' },
          e('div', { className: 'hi-traj-top', ref: topRef },
            e('dl', { className: 'hi-traj-kpis' },
              e('div', null,
                e('dt', null, tr('traj.turns')),
                e('dd', null, exact(summary.turns)),
              ),
              e('div', null,
                e('dt', null, tr('traj.duration'), cov(summary.timed)),
                e('dd', null, elapsed(summary.durationMs)),
              ),
              e('div', null,
                e('dt', null, tr('traj.tokens'), cov(summary.measured)),
                e('dd', null, count(summary.tokens)),
              ),
              e('div', null,
                e('dt', { title: tr('traj.costTip', { currency }) }, tr('traj.cost'), cov(summary.costMeasured)),
                e('dd', { title: tr('traj.costTip', { currency }) }, formatCost(summary.cost, currency)),
              ),
              e('div', null,
                e('dt', null, tr('traj.tools')),
                e('dd', null, exact(summary.tools)),
              ),
              e('div', null,
                e('dt', null, tr('traj.cache'), cov(summary.cacheMeasured)),
                e('dd', null, percent(summary.cacheHitRate, 1)),
              ),
              e('div', null,
                e('dt', null, tr('traj.speed'), cov(summary.speedMeasured)),
                e('dd', null, formatSpeed(summary.outputTokensPerSec)),
              ),
            ),
            rounds.length > 0 && e('div', { className: 'hi-traj-controls' },
              e('div', { className: 'hi-traj-controls-lead' },
                e('button', {
                  type: 'button',
                  className: 'hi-traj-toggle',
                  'aria-expanded': chartOpen,
                  'aria-label': chartOpen ? tr('traj.collapseChart') : tr('traj.expandChart'),
                  title: chartOpen ? tr('traj.collapseChart') : tr('traj.expandChart'),
                  onClick: () => setChartOpen((v) => !v),
                }, e(IconChevron, { size: 13, dir: chartOpen ? 'up' : 'down' })),
                e('span', { className: 'hi-traj-readout hi-mono' }, readoutText),
              ),
              chartOpen && e(MetricSwitch, {
                label: tr('traj.chooseMetric'),
                value: metric,
                onChange: setMetric,
                options: [
                  ['durationMs', tr('trend.duration')],
                  ['tokens', tr('trend.token')],
                  ['cost', tr('traj.metricCost')],
                  ['cacheHitRate', tr('traj.metricCache')],
                  ['outputTokensPerSec', tr('traj.metricSpeed')],
                ],
              }),
            ),
            rounds.length > 0 && chartOpen && e(TrajectoryBars, {
              tr, rounds, metric, selectedTurn, currency, onHover: setHoveredTurn, onSelect: selectRound,
            }),
          ),
          rounds.length === 0
            ? e('div', { className: 'hi-loading' }, e('span', { 'aria-hidden': true, className: 'hi-empty-mark' }, '∅'), tr('traj.noTrajectory'))
            : e('div', { className: 'hi-traj-body' },
              e('nav', { className: 'hi-traj-nav', 'aria-label': tr('traj.nodeDirectory') },
                rounds.map((round) => {
                  const isExpanded = expanded.has(round.turn)
                  const isRoundSelected = selectedKey === round.rootId || (!isExpanded && selectedTurn === round.turn)
                  return e('section', { key: round.turn, className: 'hi-round' },
                    e('div', { className: 'hi-round-head', 'data-selected': isRoundSelected },
                      e('button', {
                        type: 'button',
                        className: 'hi-round-toggle',
                        'aria-expanded': isExpanded,
                        title: isExpanded ? '收起本轮' : '展开本轮',
                        onClick: (ev) => { ev.stopPropagation(); toggleTurn(round.turn) },
                      }, e(IconChevron, { size: 12, dir: isExpanded ? 'down' : 'right' })),
                      e('button', {
                        type: 'button',
                        className: 'hi-round-main',
                        title: round.title,
                        onClick: () => setSelectedId(round.rootId),
                      },
                        (round.failed || round.aborted) && e('span', { className: 'hi-node-dot', 'data-kind': round.failed ? 'turn-error' : 'tool-result' }),
                        e('span', { className: 'hi-round-title' }, round.title),
                        e('span', { className: 'hi-round-meta' },
                          round.running ? tr('traj.status.running') : elapsed(round.durationMs),
                        ),
                      ),
                    ),
                    isExpanded && e('ul', { className: 'hi-node-list' },
                      round.nodes.length === 0
                        ? e('li', { className: 'hi-muted hi-node-empty' }, tr('traj.noNodes'))
                        : round.nodes.map((node) => {
                          const key = 'seq:' + node.seq
                          return e('li', { key: node.seq + ':' + node.kind },
                            e('button', {
                              type: 'button',
                              className: 'hi-node-row',
                              'data-selected': selectedKey === key,
                              onClick: () => setSelectedId(key),
                              title: nodeKindLabel(node, tr) + ' · ' + nodeTitle(node, tr),
                            },
                              e('span', { className: 'hi-node-dot', 'data-kind': node.kind, 'aria-hidden': true }),
                              e('span', { className: 'hi-node-title' }, nodeTitle(node, tr)),
                            ),
                          )
                        }),
                    ),
                  )
                }),
              ),
              e('div', { className: 'hi-detail-pane', ref: detailRef }, e(TrajectoryDetail, { tr, node: selected, priceLookup, currency })),
            ),
        ),
      )
    }

    const CSS = `
.hi-root, .hi-root *, .hi-root *::before, .hi-root *::after { box-sizing: border-box; }
.hi-root {
  --hi-mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  --hi-blue: var(--dsw-alias-state-business-primary, #2563eb);
  --hi-muted: var(--dsw-alias-label-secondary, #71717a);
  --hi-line: var(--dsw-alias-border-l1, #e4e4e7);
  --hi-line-2: var(--dsw-alias-border-l2, #d4d4d8);
  height: auto; min-height: 100%; overflow: visible; container-type: inline-size;
  color: var(--dsw-alias-label-primary, #18181b);
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  font-family: var(--font-body, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 13px; line-height: 18px; font-variant-numeric: tabular-nums;
}
:where(.hi-root) button { font: inherit; color: inherit; }
.hi-root :focus-visible:not(.hi-native *) { outline: 2px solid var(--hi-blue); outline-offset: 2px; border-radius: 4px; }
.hi-native { display: inline-flex; align-items: center; min-width: 0; }
.hi-ws-trigger { max-width: 240px; }
.hi-ws-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hi-ws-chevron { flex: none; color: var(--hi-muted); transition: transform 120ms ease; }
.hi-ws-chevron-open { transform: rotate(180deg); }

/* custom dropdown fallback */
.hi-dd { position: relative; display: inline-flex; }
.hi-dd-trigger {
  display: inline-flex; align-items: center; justify-content: space-between; gap: 8px;
  height: 32px; min-width: 148px; max-width: 240px; padding: 0 10px;
  border: 1px solid var(--hi-line-2); border-radius: 7px;
  background: var(--dsw-alias-bg-base, #fff); font-size: 12.5px; cursor: pointer;
}
.hi-dd-trigger:hover { background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-dd-menu {
  position: absolute; top: calc(100% + 5px); right: 0; z-index: 30;
  min-width: 210px; max-width: 280px; max-height: 300px; overflow-y: auto;
  padding: 4px; border: 1px solid var(--hi-line-2); border-radius: 9px;
  background: var(--dsw-alias-bg-base, #fff); box-shadow: 0 8px 24px rgba(0,0,0,0.1);
}
.hi-dd-item {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%;
  padding: 6px 8px; border: 0; border-radius: 6px; background: transparent;
  font-size: 12.5px; text-align: left; cursor: pointer;
}
.hi-dd-item:hover { background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-dd-item[aria-selected="true"] { font-weight: 600; color: var(--hi-blue); }
.hi-dd-item-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hi-dd-check { flex: none; display: inline-flex; color: var(--hi-blue); }

/* dashboard layout */
.hi-dash-root { height: 100%; min-height: 0; overflow: auto; }
.hi-page { max-width: 1480px; margin: 0 auto; padding: 0 28px 36px; }
.hi-head {
  position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px;
  padding: 15px 0 13px; background: var(--dsw-alias-bg-layer-1, #fff);
  border-bottom: 1px solid var(--hi-line);
}
.hi-head-title { display: flex; align-items: center; gap: 10px; min-width: 0; margin-right: auto; }
.hi-head-title h1 { margin: 0; font-size: 18px; line-height: 24px; font-weight: 650; letter-spacing: -.2px; }
.hi-head-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.hi-range { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-range button {
  border: 0; border-radius: 5px; background: transparent; padding: 4px 10px; color: var(--hi-muted);
  font-size: 12px; cursor: pointer; white-space: nowrap;
}
.hi-range button[aria-pressed="true"] {
  color: var(--dsw-alias-label-primary, #18181b); background: var(--dsw-alias-bg-base, #fff); font-weight: 600;
  box-shadow: 0 0 0 1px var(--hi-line);
}
.hi-range button:hover, .hi-metric-switch button:hover { color: var(--dsw-alias-label-primary, #18181b); }
.hi-button {
  display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px;
  border: 1px solid var(--hi-line-2); border-radius: 7px;
  background: var(--dsw-alias-bg-base, #fff); cursor: pointer; font-size: 12.5px; white-space: nowrap;
}
.hi-button:hover { background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-button:disabled { opacity: .55; cursor: default; }
.hi-spin-icon { animation: hi-spin .8s linear infinite; }
@keyframes hi-spin { to { transform: rotate(360deg); } }

.hi-loading {
  min-height: 46vh; display: flex; align-items: center; justify-content: center; gap: 10px;
  color: var(--hi-muted); font-size: 13px;
}
.hi-loading-hint { margin-top: 3px; color: var(--hi-muted); font-size: 11px; }
.hi-spinner {
  width: 14px; height: 14px; display: inline-block; border-radius: 50%;
  border: 2px solid var(--hi-line-2); border-top-color: var(--hi-blue);
  animation: hi-spin .8s linear infinite;
}
.hi-empty-mark { font-size: 20px; color: var(--hi-line-2); }
.hi-error {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin: 18px 0;
  padding: 12px 16px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 38%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 7%, transparent);
  font-size: 12px;
}
.hi-error-detail { flex: 1 1 160px; min-width: 0; color: var(--hi-muted); font-size: 11px; overflow-wrap: anywhere; }

/* KPIs */
.hi-body { padding-bottom: 16px; }
.hi-kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 18px 24px; padding: 18px 0 16px; }
.hi-kpi { min-width: 0; }
.hi-kpi-label { color: var(--hi-muted); font-size: 12px; line-height: 17px; white-space: nowrap; }
.hi-kpi-cov { font-family: var(--hi-mono); color: var(--hi-muted); opacity: .75; font-size: 11px; }
.hi-kpi-value {
  margin-top: 2px; font-family: var(--hi-mono); font-size: 28px; line-height: 34px;
  font-weight: 500; letter-spacing: -.8px; white-space: nowrap;
}
.hi-kpi-sub {
  display: block; margin-top: 3px; font-size: 11.5px; line-height: 16px; color: var(--hi-muted);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.hi-kpi-sub .hi-mono { color: var(--dsw-alias-label-secondary, #52525b); }

/* Token composition */
.hi-section { padding: 20px 0; border-top: 1px solid var(--hi-line); }
.hi-token-section { padding: 14px 0 18px; }
.hi-tokenbar { margin-top: 4px; }
.hi-tokenbar-track { display: flex; height: 6px; overflow: hidden; border-radius: 4px; background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-tokenbar-track > i { display: block; height: 100%; }
.hi-token-0 { background: var(--hi-blue); }
.hi-token-1 { background: #10b981; }
.hi-token-2 { background: #8b5cf6; }
.hi-token-3 { background: #f59e0b; }
.hi-tokenbar-legend { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 8px; color: var(--hi-muted); font-size: 11.5px; }
.hi-legend-dot { display: inline-block; width: 9px; height: 9px; margin-right: 5px; border-radius: 50%; vertical-align: 0; }

/* Sections & headings */
.hi-grid-2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px 40px; padding: 20px 0; border-top: 1px solid var(--hi-line); }
.hi-rank-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 24px 28px; }
.hi-ranking { min-width: 0; }
.hi-ranking-wide { grid-column: span 2; }
.hi-heading { display: flex; align-items: center; gap: 10px; min-height: 22px; margin-bottom: 8px; white-space: nowrap; }
.hi-heading h2 { margin: 0; font-size: 14px; line-height: 21px; font-weight: 600; letter-spacing: -.1px; }
.hi-heading-sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--hi-muted); font-size: 11.5px; }
.hi-metric-switch { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; flex-shrink: 0; color: var(--hi-muted); font-size: 12px; }
.hi-metric-switch button { border: 0; background: transparent; padding: 0 2px; color: inherit; cursor: pointer; font-size: inherit; }
.hi-metric-switch button[aria-pressed="true"] { color: var(--dsw-alias-label-primary, #18181b); font-weight: 600; }
.hi-slash { color: var(--hi-line-2); }

/* Trend bar chart (RMA-aligned: unified baseline, left Y-axis, bottom-anchored X ticks) */
.hi-trend, .hi-heat-wrap { display: flex; flex-direction: column; min-width: 0; }
.hi-plot {
  display: flex; align-items: stretch; position: relative;
  flex: 1 0 118px;
  margin: 6px 0 24px 46px; width: calc(100% - 46px);
  border-bottom: 1px solid var(--hi-line-2);
  font: 10.5px var(--hi-mono); color: var(--hi-muted);
}
.hi-plot-empty { position: absolute; inset: 0; display: grid; place-items: center; font: 12px var(--font-body, sans-serif); color: var(--hi-muted); pointer-events: none; }
.hi-gridline { position: absolute; left: 0; right: 0; height: 0; border-top: 1px dashed var(--hi-line); pointer-events: none; }
.hi-gridline span {
  position: absolute; right: calc(100% + 7px); top: -0.5px; transform: translateY(-50%);
  font-size: 10px; color: var(--hi-muted); white-space: nowrap;
}
.hi-plot-col {
  position: relative; display: flex; flex: 1 1 0; min-width: 0;
  align-items: flex-end; justify-content: center;
  padding: 0; border: 0; background: transparent; cursor: pointer;
}
.hi-plot-bar {
  position: absolute; bottom: 0; left: 50%; transform: translateX(-50%);
  display: block; width: 56%; max-width: 26px; min-height: 2px;
  background: #94a3b8; border-radius: 2px 2px 0 0; transition: background-color 100ms ease;
}
.hi-plot-col:is([aria-pressed="true"], :hover, :focus-visible) .hi-plot-bar { background: var(--hi-blue); }
.hi-plot-tick {
  position: absolute; top: calc(100% + 5px); left: 50%; transform: translateX(-50%);
  color: var(--hi-muted); font-weight: 400; line-height: 14px; white-space: nowrap; pointer-events: none;
}
.hi-plot-col.is-first .hi-plot-tick { left: 0; transform: none; }
.hi-plot-col.is-last .hi-plot-tick { left: auto; right: 0; transform: none; }

/* 7x24 Activity Heatmap (RMA-aligned: legend in heading, ticks anchored to cells) */
.hi-heat-scale {
  display: inline-flex; align-items: center; gap: 3px; margin-left: auto; flex-shrink: 0;
  color: var(--hi-muted); font-size: 11px; white-space: nowrap;
}
.hi-heat-scale i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: var(--dsw-alias-bg-layer-2, #f1f5f9); }
.hi-heat-grid {
  display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); gap: 4px;
  margin: 6px 0 24px; padding-left: 22px; width: 100%; position: relative;
  font-size: 10.5px; color: var(--hi-muted);
}
.hi-heat-cell {
  position: relative; aspect-ratio: 1; min-width: 0; padding: 0; border: 0; border-radius: 3px;
  background: var(--dsw-alias-bg-layer-2, #f1f5f9); cursor: pointer;
}
.hi-heat-cell:hover { outline: 2px solid var(--hi-blue); outline-offset: 1px; z-index: 2; }
.hi-heat-cell[data-level="1"], .hi-heat-scale i[data-level="1"] { background: #cce6ff; }
.hi-heat-cell[data-level="2"], .hi-heat-scale i[data-level="2"] { background: #66b5ff; }
.hi-heat-cell[data-level="3"], .hi-heat-scale i[data-level="3"] { background: #2563eb; }
.hi-heat-cell[data-level="4"], .hi-heat-scale i[data-level="4"] { background: #1d4ed8; }
.hi-heat-day {
  position: absolute; right: calc(100% + 7px); top: 50%; transform: translateY(-50%);
  line-height: 1; white-space: nowrap; pointer-events: none;
}
.hi-heat-hour {
  position: absolute; top: calc(100% + 6px); left: 50%; transform: translateX(-50%);
  font: 10px/12px var(--hi-mono); white-space: nowrap; pointer-events: none;
}

/* Duration SVG Donut Ring (perfect circle, visible center text, zero footnotes) */
.hi-duration { display: flex; align-items: center; gap: 28px; min-height: 126px; padding-top: 4px; }
.hi-ring {
  position: relative; flex: 0 0 120px; width: 120px; height: 120px; aspect-ratio: 1 / 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-size: 11px; color: var(--hi-muted);
}
.hi-ring b { position: relative; z-index: 1; font: 500 13.5px/18px var(--hi-mono); color: var(--dsw-alias-label-primary, #18181b); }
.hi-ring span { position: relative; z-index: 1; font-size: 10.5px; line-height: 15px; }
.hi-ring-svg { position: absolute; inset: 0; width: 120px; height: 120px; display: block; }
.hi-dur-legend { flex: 1; display: grid; gap: 12px; min-width: 0; }
.hi-dur-row { display: grid; grid-template-columns: 10px minmax(42px, 1fr) auto 46px; gap: 10px; align-items: center; font-size: 12.5px; }
.hi-dur-row .hi-legend-dot { margin-right: 0; }
.hi-dur-row .hi-dur-pct { color: var(--hi-muted); text-align: right; }
.hi-dur-0 { background: var(--hi-blue); }
.hi-dur-1 { background: #d97706; }
.hi-dur-2 { background: #cbd5e1; }

/* Rankings */
.hi-ranks { display: grid; gap: 8px; max-height: 154px; overflow-y: auto; padding-right: 4px; }
.hi-rank-row { display: grid; grid-template-columns: minmax(64px, 42%) minmax(16px, 1fr) auto; gap: 10px; align-items: center; min-width: 0; font-size: 12.5px; line-height: 18px; }
.hi-rank-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hi-rank-track { display: block; height: 4px; overflow: hidden; border-radius: 4px; background: var(--dsw-alias-bg-layer-2, #eeeef0); }
.hi-rank-track > i { display: block; height: 100%; border-radius: 4px; background: #94a3b8; }
.hi-rank-row:first-child .hi-rank-track > i { background: var(--hi-blue); }
.hi-rank-value { color: var(--hi-muted); font-size: 12px; text-align: right; white-space: nowrap; }
.hi-empty-box { display: grid; place-items: center; min-height: 120px; color: var(--hi-muted); font-size: 12px; }
.hi-empty-box-small { min-height: 70px; }
.hi-letter-empty { display: grid; place-items: center; min-height: 110px; color: var(--hi-muted); }
.hi-empty-range { margin: 2px 0 0; padding: 14px 0; color: var(--hi-muted); font-size: 12px; }
.hi-scan-errors { margin: 8px 0 0; color: var(--dsw-alias-state-error-primary, #dc2626); font-size: 11px; line-height: 18px; }
.hi-mono { font-family: var(--hi-mono); }
.hi-muted { color: var(--hi-muted); }

/* Trajectory Insight (frozen compact overview + two-column workspace) */
.hi-traj-root { container-type: inline-size; }
.hi-traj-page { max-width: 1480px; margin: 0 auto; padding: 0 24px 12px; }
.hi-traj-top {
  position: sticky; top: 0; z-index: 6;
  padding: 12px 0 10px;
  background: var(--dsw-alias-bg-layer-1, #fff);
  border-bottom: 1px solid var(--hi-line);
}
.hi-traj-kpis {
  width: 100%; min-width: 0; margin: 0;
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px 16px;
}
.hi-traj-kpis > div { min-width: 0; }
.hi-traj-kpis dt { color: var(--hi-muted); font-size: 11.5px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hi-traj-kpis dd {
  margin: 2px 0 0; font: 500 21px/26px var(--hi-mono); letter-spacing: -.4px;
  color: var(--dsw-alias-label-primary, #18181b); white-space: nowrap;
}

.hi-traj-controls {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-top: 8px; min-height: 22px; white-space: nowrap;
}
.hi-traj-controls-lead { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; }
.hi-traj-toggle {
  flex: none; display: grid; place-items: center; width: 22px; height: 22px; margin-left: -4px;
  border: 0; border-radius: 4px; background: transparent; color: var(--hi-muted); cursor: pointer;
}
.hi-traj-toggle:hover { background: var(--dsw-alias-bg-layer-2, #f4f4f5); color: var(--dsw-alias-label-primary, #18181b); }
.hi-traj-readout { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 11.5px; color: var(--hi-muted); }

/* Per-turn chart (RMA-aligned) */
.hi-tchart { --hi-tplot: 64px; display: flex; margin-top: 4px; font: 400 10.5px/15px var(--hi-mono); color: var(--hi-muted); }
.hi-tchart-axis { flex: none; position: relative; width: 48px; height: var(--hi-tplot); margin-top: 12px; }
.hi-tchart-axis span { position: absolute; right: 8px; top: 0; transform: translateY(-50%); white-space: nowrap; }
.hi-tchart-axis span + span { top: 50%; }
.hi-tchart-scroll { flex: 1; min-width: 0; overflow-x: auto; position: relative; }
.hi-tchart-bars { display: flex; width: max-content; min-width: 100%; }
.hi-tchart-col {
  flex: 1 0 34px; min-width: 34px; padding: 12px 0 0; border: 0; background: transparent; cursor: pointer;
  display: flex; flex-direction: column; align-items: stretch;
}
.hi-tchart-plot {
  position: relative; display: flex; align-items: flex-end; justify-content: center;
  height: var(--hi-tplot); border-top: 1px dashed var(--hi-line); border-bottom: 1px solid var(--hi-line-2);
}
.hi-tchart-plot::before { content: ''; position: absolute; top: 50%; left: 0; right: 0; border-top: 1px dashed var(--hi-line); }
.hi-tchart-bar {
  position: relative; width: min(54%, 22px); min-height: 2px; border-radius: 2px 2px 0 0;
  background: #cbd5e1;
}
.hi-tchart-bar[data-missing="true"] { background: transparent; }
.hi-tchart-col:hover .hi-tchart-bar { background: #94a3b8; }
.hi-tchart-col[aria-current="true"] .hi-tchart-bar { background: var(--hi-blue); }
.hi-tchart-dot {
  position: absolute; top: -9px; left: calc(50% - 3px); width: 6px; height: 6px; border-radius: 50%;
  background: var(--dsw-alias-state-error-primary, #dc2626);
}
.hi-tchart-dot[data-anomaly="aborted"] { background: #d97706; }
.hi-tchart-missing { position: absolute; left: 50%; bottom: 2px; transform: translateX(-50%); color: var(--hi-muted); font-size: 11px; }
.hi-tchart-idx { display: block; padding-top: 3px; text-align: center; color: var(--hi-muted); }
.hi-tchart-col[aria-current="true"] .hi-tchart-idx { color: var(--hi-blue); font-weight: 600; }

/* Trajectory two-column body */
.hi-traj-body {
  display: grid; grid-template-columns: minmax(220px, 290px) minmax(0, 1fr); gap: 20px;
  align-items: stretch; padding-top: 14px; min-height: 0;
  height: max(300px, calc(100dvh - var(--hi-traj-top-h, 210px) - var(--dsh-composer-height, 148px) - 72px));
}
.hi-traj-nav {
  min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden;
  padding-right: 12px; padding-bottom: 32px; border-right: 1px solid var(--hi-line);
}
.hi-round { margin-bottom: 4px; min-width: 0; }
.hi-round-head { display: flex; align-items: center; gap: 2px; border-radius: 6px; min-width: 0; }
.hi-round-head:hover { background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-round-head[data-selected="true"] { background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-round-toggle {
  display: grid; place-items: center; flex: none; width: 24px; height: 30px; padding: 0;
  border: 0; border-radius: 5px; background: transparent; color: var(--hi-muted); cursor: pointer;
}
.hi-round-toggle:hover { color: var(--dsw-alias-label-primary, #18181b); }
.hi-round-main {
  display: flex; flex: 1; align-items: center; gap: 6px; min-width: 0; height: 30px;
  padding: 0 6px 0 0; border: 0; background: transparent; text-align: left; cursor: pointer;
}
.hi-round-title {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 12.5px; font-weight: 500;
}
.hi-round-meta { flex: none; color: var(--hi-muted); font: 11px var(--hi-mono); white-space: nowrap; }
.hi-node-list {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px;
  margin: 3px 0 8px 10px; padding: 0 0 0 10px; list-style: none; border-left: 1px solid var(--hi-line);
}
.hi-node-list > li { min-width: 0; }
.hi-node-row {
  display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; height: 30px;
  padding: 0 8px; border: 0; border-radius: 6px; background: transparent;
  color: var(--hi-muted); text-align: left; cursor: pointer;
}
.hi-node-row:hover { color: var(--dsw-alias-label-primary, #18181b); background: var(--dsw-alias-bg-layer-2, #f4f4f5); }
.hi-node-row[data-selected="true"] { color: var(--dsw-alias-label-primary, #18181b); background: var(--dsw-alias-bg-layer-2, #f4f4f5); font-weight: 500; }
.hi-node-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; }
.hi-node-dot[data-kind="assistant"] { background: var(--hi-blue); }
.hi-node-dot[data-kind="tool-result"] { border-radius: 2px; background: #d97706; }
.hi-node-dot[data-kind="user"], .hi-node-dot[data-kind="steering"] { background: #10b981; }
.hi-node-dot[data-kind="turn-error"], .hi-node-dot[data-kind="unknown"] { background: var(--dsw-alias-state-error-primary, #dc2626); }
.hi-node-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; line-height: 18px; }
.hi-node-empty { padding: 5px 8px; font-size: 11.5px; }

/* Trajectory detail pane */
.hi-detail-pane { min-width: 0; min-height: 0; overflow-y: auto; padding-bottom: 36px; }
.hi-detail { min-width: 0; padding: 18px 20px; border: 1px solid var(--hi-line); border-radius: 10px; background: var(--dsw-alias-bg-base, #fff); }
.hi-detail-empty { display: grid; min-height: 140px; place-items: center; color: var(--hi-muted); }
.hi-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.hi-detail-heading { min-width: 0; }
.hi-detail-title { margin: 0; font-size: 15.5px; line-height: 22px; font-weight: 600; overflow-wrap: anywhere; }
.hi-detail-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 7px; margin: 4px 0 0; color: var(--hi-muted); font-size: 12px; line-height: 18px; }
.hi-status { display: inline-block; padding: 1px 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, #f4f4f5); color: var(--hi-muted); font-size: 10.5px; line-height: 16px; font-weight: 600; }
.hi-status[data-status="failed"] { color: var(--dsw-alias-state-error-primary, #dc2626); }
.hi-status[data-status="ok"] { color: var(--dsw-alias-state-success-primary, #16a34a); }
.hi-copy-button { flex: none; }
.hi-detail-fields { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 5px 14px; margin: 14px 0 0; font-size: 12px; }
.hi-detail-fields dt { color: var(--hi-muted); }
.hi-detail-fields dd { margin: 0; min-width: 0; overflow-wrap: anywhere; font-family: var(--hi-mono); }
.hi-detail-section { margin-top: 14px; }
.hi-detail-section-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.hi-detail-label { font-size: 12.5px; font-weight: 600; }
.hi-inline-btn {
  border: 0; border-radius: 4px; background: transparent; padding: 2px 6px;
  color: var(--hi-muted); font-size: 11px; cursor: pointer;
}
.hi-inline-btn:hover { background: var(--dsw-alias-bg-layer-2, #f4f4f5); color: var(--dsw-alias-label-primary, #18181b); }
.hi-code {
  margin: 0; max-height: 360px; overflow: auto; padding: 10px 12px; border-radius: 7px;
  background: var(--dsw-alias-bg-layer-2, #f7f7f8); font: 12px/19px var(--hi-mono);
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.hi-json-box { font-family: var(--font-body, sans-serif); white-space: normal; }
.hi-j-grid { display: grid; grid-template-columns: minmax(60px, max-content) minmax(0, 1fr); gap: 4px 12px; align-items: start; }
.hi-j-key { max-width: 170px; font: 12px/19px var(--hi-mono); color: #0369a1; word-break: break-all; }
.hi-j-val { min-width: 0; font-size: 12px; line-height: 19px; overflow-wrap: anywhere; }
.hi-j-str { white-space: pre-wrap; color: #15803d; }
.hi-j-num { font-family: var(--hi-mono); color: #b45309; }
.hi-j-bool { font-family: var(--hi-mono); color: #166534; font-weight: 500; }
.hi-j-null { font-family: var(--hi-mono); color: var(--hi-muted); font-style: italic; }
.hi-j-pre { margin: 0; font: 11.5px/18px var(--hi-mono); white-space: pre-wrap; color: var(--hi-muted); }
.hi-j-more { grid-column: 1 / -1; color: var(--hi-muted); font-size: 11px; }

/* Responsive container breakpoints */
@container (max-width: 1080px) {
  .hi-page, .hi-traj-page { padding-left: 18px; padding-right: 18px; }
  .hi-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .hi-rank-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hi-grid-2 { gap: 24px; }
  .hi-traj-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (max-width: 860px) {
  .hi-grid-2 { grid-template-columns: 1fr; }
  .hi-plot { flex-basis: 132px; }
  .hi-traj-body { grid-template-columns: 1fr; height: auto; }
  .hi-traj-nav { padding-right: 0; border-right: 0; overflow: visible; }
  .hi-detail-pane { overflow: visible; }
  .hi-kpi-value { font-size: 24px; }
}
@container (max-width: 600px) {
  .hi-page, .hi-traj-page { padding-left: 12px; padding-right: 12px; }
  .hi-head { gap: 8px; padding-top: 12px; }
  .hi-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 16px; }
  .hi-rank-grid { grid-template-columns: 1fr; }
  .hi-ranking-wide { grid-column: auto; }
  .hi-duration { gap: 16px; }
  .hi-ring { flex: 0 0 104px; width: 104px; height: 104px; }
  .hi-ring-svg { width: 104px; height: 104px; }
  .hi-ring b { font-size: 12px; }
  .hi-detail { padding: 14px; }
  .hi-heat-grid { gap: 2px; padding-left: 18px; }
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
