/** Pure, replay-based statistics for the Insight dashboard.
 *
 * The Host hands in complete Session logs. This module never talks to the
 * network and never writes a Session: it folds just enough of the event stream
 * (turns, token samples, tool pairs, model usage) to build a per-local-hour
 * cache that can answer any of the 1/7/30-day questions cheaply.
 */

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const HEAT_SLOTS = 168
export const TOKEN_FIELDS = ['uncachedInput', 'output', 'cacheRead', 'cacheWrite']

export const ZERO_BUCKETS = () => [0, 0, 0, 0]

export function usageBuckets(usage) {
  if (usage === null || usage === undefined || typeof usage !== 'object') return null
  const number = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)
  return [
    number(usage.inputTokens),
    number(usage.outputTokens),
    number(usage.cacheReadTokens),
    number(usage.cacheWriteTokens),
  ]
}

export function bucketTotal(buckets) {
  return buckets.reduce((sum, value) => sum + value, 0)
}

/** The last `usage` chunk of an Assistant settlement stream, or null. */
export function lastStreamUsage(stream) {
  if (!Array.isArray(stream)) return null
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record && record.type === 'chunk' && record.chunk && record.chunk.type === 'usage') {
      return record.chunk.usage ?? null
    }
  }
  return null
}

/** The usage sample an assistant event contributes, preferring the durable settlement field. */
export function usageSampleOf(event) {
  const data = event && event.data
  if (!data) return null
  if (event.type === 'assistant/message') {
    if (data.usage !== undefined && data.usage !== null) return data.usage
    return lastStreamUsage(data.stream)
  }
  if (event.type === 'assistant/attempt') return lastStreamUsage(data.stream)
  return null
}

/** Local-time hour start used as the cache's time key. */
export function hourStart(time) {
  const date = new Date(time)
  date.setMinutes(0, 0, 0)
  return date.getTime()
}

/** Monday-first weekday index, 0..6, plus local hour → 0..167. */
export function heatSlot(time) {
  const date = new Date(time)
  return ((date.getDay() + 6) % 7) * 24 + date.getHours()
}

function emptyTurn(time) {
  return {
    start: time,
    end: null,
    tokens: ZERO_BUCKETS(),
    measured: false,
    llmMs: 0,
    toolMs: 0,
    toolCalls: 0,
    tools: {},
    skills: {},
    heat: {},
    models: {},
  }
}

function bump(object, key, delta = 1) {
  object[key] = (object[key] ?? 0) + delta
}

function addTokens(target, source) {
  for (let index = 0; index < 4; index += 1) target[index] += source[index]
}

function mergeMap(target, source, add = true) {
  for (const [key, value] of Object.entries(source)) {
    if (add && typeof value === 'number') target[key] = (target[key] ?? 0) + value
    else if (add && value && typeof value === 'object') {
      const current = target[key] ?? (target[key] = {})
      for (const [innerKey, innerValue] of Object.entries(value)) {
        current[innerKey] = (current[innerKey] ?? 0) + innerValue
      }
    } else target[key] = value
  }
}

function emptyModelStats() {
  return {
    tokens: 0,
    calls: 0,
    outputTokens: 0,
    llmMs: 0,
    cacheReadTokens: 0,
    cachePromptTokens: 0,
    // Complete four-bucket usage for cost estimation; `outputTokens` above is
    // intentionally only the timed subset used by the throughput metric.
    costTokens: ZERO_BUCKETS(),
  }
}

function mergeModels(target, source) {
  for (const [name, stats] of Object.entries(source)) {
    let model = target[name]
    if (!model) model = target[name] = emptyModelStats()
    model.tokens += stats.tokens
    model.calls += stats.calls
    model.outputTokens += stats.outputTokens ?? 0
    model.llmMs += stats.llmMs ?? 0
    model.cacheReadTokens += stats.cacheReadTokens ?? 0
    model.cachePromptTokens += stats.cachePromptTokens ?? 0
    addTokens(model.costTokens, stats.costTokens ?? ZERO_BUCKETS())
  }
}

/** Merge a finalized turn into the per-hour bucket map. */
function finalizeTurns(turns) {
  const hours = new Map()
  for (const turn of turns.values()) {
    const key = hourStart(turn.start)
    let hour = hours.get(key)
    if (!hour) {
      hour = {
        turns: 0,
        tokens: ZERO_BUCKETS(),
        measuredTurns: 0,
        cacheReadTokens: 0,
        cachePromptTokens: 0,
        cacheMeasuredTurns: 0,
        throughputOutputTokens: 0,
        throughputLlmMs: 0,
        throughputMeasuredTurns: 0,
        durationMs: 0,
        timedTurns: 0,
        llmMs: 0,
        toolMs: 0,
        toolCalls: 0,
        tools: {},
        skills: {},
        heat: {},
        heatTokens: {},
        models: {},
      }
      hours.set(key, hour)
    }
    hour.turns += 1
    addTokens(hour.tokens, turn.tokens)
    if (turn.measured) {
      hour.measuredTurns += 1
      // Prompt tokens = uncached input + cache read + cache write; the three buckets are disjoint.
      const promptTokens = turn.tokens[0] + turn.tokens[2] + turn.tokens[3]
      if (promptTokens > 0) {
        hour.cacheReadTokens += turn.tokens[2]
        hour.cachePromptTokens += promptTokens
        hour.cacheMeasuredTurns += 1
      }
      if (turn.tokens[1] > 0 && turn.llmMs > 0) {
        hour.throughputOutputTokens += turn.tokens[1]
        hour.throughputLlmMs += turn.llmMs
        hour.throughputMeasuredTurns += 1
      }
      const turnTotal = bucketTotal(turn.tokens)
      if (turnTotal > 0) bump(hour.heatTokens, String(heatSlot(turn.start)), turnTotal)
    }
    if (turn.end !== null && turn.end >= turn.start) {
      hour.durationMs += turn.end - turn.start
      hour.timedTurns += 1
    }
    hour.llmMs += turn.llmMs
    hour.toolMs += turn.toolMs
    hour.toolCalls += turn.toolCalls
    mergeMap(hour.tools, turn.tools)
    mergeMap(hour.skills, turn.skills)
    mergeMap(hour.heat, turn.heat)
    mergeModels(hour.models, turn.models)
  }
  return hours
}

/** Serialize per-hour buckets into a compact JSON-friendly array. */
export function serializeHours(hours) {
  const entries = hours instanceof Map ? [...hours.entries()] : Array.isArray(hours) ? hours : []
  return entries.map(([hourTime, hour]) => [hourTime, hour])
}

/** Restore serialized per-hour buckets; returns null if schema is outdated/corrupt. */
export function deserializeHours(raw) {
  if (!Array.isArray(raw)) return null
  const map = new Map()
  for (const pair of raw) {
    if (!Array.isArray(pair) || pair.length !== 2) return null
    const [hourTime, hour] = pair
    if (typeof hourTime !== 'number' || !hour || typeof hour !== 'object') return null
    if (typeof hour.throughputLlmMs !== 'number' || typeof hour.cachePromptTokens !== 'number') return null
    if (!hour.models || typeof hour.models !== 'object') return null
    for (const stats of Object.values(hour.models)) {
      if (
        !stats || typeof stats !== 'object'
        || typeof stats.outputTokens !== 'number'
        || typeof stats.llmMs !== 'number'
        || typeof stats.cacheReadTokens !== 'number'
        || typeof stats.cachePromptTokens !== 'number'
        || !Array.isArray(stats.costTokens)
        || stats.costTokens.length !== 4
        || !stats.costTokens.every((value) => typeof value === 'number' && Number.isFinite(value))
      ) return null
    }
    map.set(hourTime, hour)
  }
  return map
}

/**
 * A resumable fold over one Session log.
 *
 * The Host keeps one fold per cached session and pushes only the events appended
 * since the last scan, so reopening the dashboard never re-reads whole logs.
 * Pairing state (open tool calls, open step, last usage sample) survives across
 * pushes; `hours()` re-derives the per-hour buckets from the accumulated turns.
 */
export function createSessionFold() {
  const turns = new Map()
  let lastSample = null
  let openStep = null
  const pendingCalls = new Map()
  const pendingSkills = new Map()
  let cachedHours = null

  const ensureTurn = (number, time) => {
    if (number === undefined || number === null) return null
    let turn = turns.get(number)
    if (!turn) {
      turn = emptyTurn(time)
      turns.set(number, turn)
    }
    return turn
  }

  const applyUsage = (event, usage) => {
    if (!usage) return
    const data = event.data
    const buckets = usageBuckets(usage)
    if (!buckets) return
    const previous = lastSample !== null && lastSample.turn === data.turn && lastSample.step === data.step
      ? lastSample.buckets
      : null
    if (previous && previous.every((value, index) => value === buckets[index])) return
    const turn = ensureTurn(data.turn, event.time)
    if (!turn) return
    for (let index = 0; index < 4; index += 1) {
      turn.tokens[index] += buckets[index] - (previous ? previous[index] : 0)
    }
    turn.measured = true
    lastSample = { turn: data.turn, step: data.step, buckets }
  }

  const push = (events) => {
    let consumed = 0
    for (const event of events) {
      consumed += 1
      if (!event || typeof event !== 'object') continue
      const data = event.data
      if (!data) continue
      switch (event.type) {
        case 'turn/start': {
          const turn = ensureTurn(data.turn, event.time)
          if (turn) turn.start = event.time
          break
        }
        case 'turn/end': {
          const turn = ensureTurn(data.turn, event.time)
          if (turn) turn.end = event.time
          // Unresolved calls belong to a cancelled/failed turn; do not carry them forever.
          pendingCalls.clear()
          pendingSkills.clear()
          break
        }
        case 'step/start': {
          openStep = { turn: data.turn, step: data.step, start: event.time }
          break
        }
        case 'step/end': {
          openStep = null
          break
        }
        case 'assistant/attempt': {
          applyUsage(event, usageSampleOf(event))
          break
        }
        case 'assistant/message': {
          const turn = ensureTurn(data.turn, event.time)
          let stepMs = 0
          if (turn && openStep !== null && openStep.turn === data.turn && openStep.step === data.step) {
            stepMs = Math.max(0, event.time - openStep.start)
            turn.llmMs += stepMs
            openStep = null
          }
          const sample = usageSampleOf(event)
          applyUsage(event, sample)
          if (turn && sample) {
            const source = data.message && data.message.source
            const name = source && source.provider && source.model ? `${source.provider} / ${source.model}` : null
            if (name) {
              const buckets = usageBuckets(sample) ?? ZERO_BUCKETS()
              let model = turn.models[name]
              if (!model) model = turn.models[name] = emptyModelStats()
              model.tokens += bucketTotal(buckets)
              model.calls += 1
              // Every prompt bucket counts in the denominator: cache writes are misses, not hits.
              const promptTokens = buckets[0] + buckets[2] + buckets[3]
              if (promptTokens > 0) {
                model.cacheReadTokens += buckets[2]
                model.cachePromptTokens += promptTokens
              }
              addTokens(model.costTokens, buckets)
              if (buckets[1] > 0 && stepMs > 0) {
                model.outputTokens += buckets[1]
                model.llmMs += stepMs
              }
            }
          }
          break
        }
        case 'llm/retry-started': {
          if (lastSample !== null && lastSample.turn === data.turn && lastSample.step === data.step) lastSample = null
          break
        }
        case 'tool/call': {
          const turn = ensureTurn(data.turn, event.time)
          if (turn) {
            turn.toolCalls += 1
            bump(turn.tools, data.name || 'unknown')
            bump(turn.heat, String(heatSlot(event.time)))
          }
          pendingCalls.set(data.callId, event.time)
          if (data.name === 'skill') {
            let skillName = 'skill'
            try {
              const parsed = JSON.parse(data.arguments || '{}')
              if (parsed && typeof parsed.name === 'string' && parsed.name) skillName = parsed.name
            } catch {}
            pendingSkills.set(data.callId, { name: skillName, turn: data.turn })
          }
          break
        }
        case 'tool/result': {
          const message = data.message || {}
          const callId = message.source?.callId ?? message.toolCallId
          const turn = ensureTurn(data.turn, event.time)
          if (callId !== undefined && pendingCalls.has(callId)) {
            if (turn) turn.toolMs += Math.max(0, event.time - pendingCalls.get(callId))
            pendingCalls.delete(callId)
          }
          if (callId !== undefined && pendingSkills.has(callId)) {
            const skill = pendingSkills.get(callId)
            pendingSkills.delete(callId)
            if (!message.isError) {
              const owner = turns.get(skill.turn)
              if (owner) bump(owner.skills, skill.name)
            }
          }
          break
        }
        default:
          break
        }
      }
    cachedHours = null
    return consumed
  }

  const hours = () => {
    if (cachedHours === null) cachedHours = finalizeTurns(turns)
    return cachedHours
  }

  return { push, hours }
}

/**
 * Fold one complete Session log into per-hour statistics.
 * `events` is a plain SessionEvent array from sessionPersistence read().
 */
export function scanSession(events) {
  const fold = createSessionFold()
  fold.push(events)
  return fold.hours()
}

/** True when a time falls in the local calendar window. */
function bucketIndexes(now, days) {
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const start = new Date(today)
  start.setDate(start.getDate() - (days - 1))
  const labels = []
  const indexByKey = new Map()
  if (days === 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      labels.push(String(hour).padStart(2, '0') + ':00')
      indexByKey.set(String(hour), hour)
    }
  } else {
    for (let i = 0; i < days; i += 1) {
      const date = new Date(start)
      date.setDate(start.getDate() + i)
      labels.push((date.getMonth() + 1) + '/' + date.getDate())
      indexByKey.set(date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate(), i)
    }
  }
  const startMs = start.getTime()
  return {
    from: startMs,
    labels,
    indexOf(time) {
      if (time < startMs || time > now) return -1
      const date = new Date(time)
      if (days === 1) return date.getHours()
      return indexByKey.get(date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate()) ?? -1
    },
  }
}

function emptyTotals() {
  return {
    sessionsSet: new Set(),
    turns: 0,
    tokens: ZERO_BUCKETS(),
    measuredTurns: 0,
    cacheReadTokens: 0,
    cachePromptTokens: 0,
    cacheMeasuredTurns: 0,
    throughputOutputTokens: 0,
    throughputLlmMs: 0,
    throughputMeasuredTurns: 0,
    durationMs: 0,
    timedTurns: 0,
    llmMs: 0,
    toolMs: 0,
    toolCalls: 0,
    tools: {},
    skills: {},
    heat: new Array(HEAT_SLOTS).fill(0),
    heatTokens: new Array(HEAT_SLOTS).fill(0),
    heatHasTokens: new Array(HEAT_SLOTS).fill(false),
  }
}

function addMap(target, source, factor = 1) {
  for (const [key, value] of Object.entries(source)) target[key] = (target[key] ?? 0) + value * factor
}

/** Synthetic dashboard workspace ids for sessions grouped by their recorded cwd. */
export const DIRECTORY_WORKSPACE_PREFIX = 'dir:'
export const UNASSIGNED_WORKSPACE_ID = 'unassigned'

/** Normalize a recorded directory path for grouping, without touching the filesystem. */
export function normalizeDirectoryPath(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed === '') return null
  let normalized = trimmed.replace(/\\/g, '/').replace(/\/+$/, '')
  if (normalized === '') return '/'
  if (/^[A-Za-z]:$/.test(normalized)) normalized += '/'
  return normalized
}

export function directoryWorkspaceId(directory) {
  return DIRECTORY_WORKSPACE_PREFIX + directory
}

/**
 * Shortest unique display titles for inferred directory workspaces.
 *
 * Prefer the basename; when two directories share one (or it collides with a
 * registered workspace title) add parent segments until unique. The full path
 * is the last resort, so no two directory groups ever display the same title.
 */
export function directoryWorkspaceTitles(directories, reserved = []) {
  const used = new Set(reserved)
  const entries = [...new Set(directories)].map((directory) => {
    const normalized = normalizeDirectoryPath(directory) ?? directory
    const segments = normalized.split('/').filter(Boolean)
    const candidates = []
    for (let take = 1; take <= segments.length; take += 1) candidates.push(segments.slice(-take).join('/'))
    if (!candidates.includes(normalized)) candidates.push(normalized)
    return { directory, candidates: [...new Set(candidates)], index: 0 }
  })
  const titles = new Map()
  let pending = entries
  while (pending.length > 0) {
    const groups = new Map()
    for (const entry of pending) {
      const candidate = entry.candidates[Math.min(entry.index, entry.candidates.length - 1)]
      const group = groups.get(candidate)
      if (group === undefined) groups.set(candidate, [entry])
      else group.push(entry)
    }
    const next = []
    for (const [candidate, group] of groups) {
      if (group.length === 1 && !used.has(candidate)) {
        titles.set(group[0].directory, candidate)
        used.add(candidate)
        continue
      }
      for (const entry of group) {
        if (entry.index < entry.candidates.length - 1) {
          entry.index += 1
          next.push(entry)
          continue
        }
        let unique = candidate
        let suffix = 2
        while (used.has(unique)) {
          unique = `${candidate} (${suffix})`
          suffix += 1
        }
        titles.set(entry.directory, unique)
        used.add(unique)
      }
    }
    pending = next
  }
  return titles
}

/**
 * Resolve every Session to a dashboard workspace.
 *
 * A Session first follows DSH's own workspace accounting (recorded sessionIds,
 * then its canonical cwd, then its parent chain). Sessions the registry does
 * not account for — headless/CLI runs never call attachSession, and Sessions
 * in subdirectories are not members of a parent Workspace — fall back to a
 * read-only directory group keyed by their recorded cwd. Only Sessions with no
 * recorded cwd anywhere in their chain stay unattributed (null).
 *
 * @param workspaces ctx.workspaceRegistry.list() entities.
 * @param records [{ header }] Session snapshots.
 * @returns {{ ownerOf: Map<string, string | null>, directoryWorkspaces: object[] }}
 */
export function resolveWorkspaceOwnership(workspaces, records) {
  const direct = new Map()
  const byPath = new Map()
  for (const workspace of workspaces) {
    const directory = normalizeDirectoryPath(workspace.path)
    if (directory !== null) byPath.set(directory, workspace.id)
    for (const sessionId of workspace.sessionIds ?? []) direct.set(sessionId, workspace.id)
  }
  const headerById = new Map(records.map((record) => [record.header.id, record.header]))
  const registryOwners = new Map()
  const registryOwner = (id) => {
    if (registryOwners.has(id)) return registryOwners.get(id)
    const seen = new Set()
    let current = id
    let owner = null
    while (current !== undefined && !seen.has(current)) {
      seen.add(current)
      if (direct.has(current)) {
        owner = direct.get(current)
        break
      }
      const header = headerById.get(current)
      if (!header) break
      const cwd = normalizeDirectoryPath(header.cwd)
      if (cwd !== null && byPath.has(cwd)) {
        owner = byPath.get(cwd)
        break
      }
      current = header.parentSession
    }
    registryOwners.set(id, owner)
    return owner
  }
  const recordedDirectory = (id) => {
    const seen = new Set()
    let current = id
    while (current !== undefined && !seen.has(current)) {
      seen.add(current)
      const header = headerById.get(current)
      if (!header) return null
      const cwd = normalizeDirectoryPath(header.cwd)
      if (cwd !== null) return cwd
      current = header.parentSession
    }
    return null
  }

  const ownerOf = new Map()
  const directories = new Set()
  for (const record of records) {
    const id = record.header.id
    let owner = registryOwner(id)
    if (owner === null) {
      const directory = recordedDirectory(id)
      if (directory !== null) {
        directories.add(directory)
        owner = directoryWorkspaceId(directory)
      }
    }
    ownerOf.set(id, owner)
  }

  const sortedDirectories = [...directories].sort()
  const reserved = new Set(workspaces
    .map((workspace) => workspace.title)
    .filter((title) => typeof title === 'string'))
  const titles = directoryWorkspaceTitles(sortedDirectories, reserved)
  const directoryWorkspaces = sortedDirectories.map((directory) => ({
    id: directoryWorkspaceId(directory),
    title: titles.get(directory) ?? directory,
    kind: 'directory',
    path: directory,
  }))
  directoryWorkspaces.sort((left, right) => left.title.localeCompare(right.title) || left.path.localeCompare(right.path))
  return { ownerOf, directoryWorkspaces }
}

/**
 * Assemble the JSON payload for one dashboard query.
 *
 * @param options.sessionEntries [{ header, hours }] — hours is the Map returned
 *   from scanSession (or an array of [hourStart, stats] entries after serialization).
 * @param options.workspaceOf Map<sessionId, workspaceId | null>.
 */
export function buildDashboard({
  now = Date.now(),
  days = 30,
  workspaceId = null,
  workspaces = [],
  sessionEntries = [],
  scannedSessions = 0,
  scanErrors = 0,
  pricing = null,
}) {
  days = days === 1 || days === 7 || days === 30 ? days : 30
  const range = bucketIndexes(now, days)
  const buckets = range.labels.map((label) => ({ label, tokens: 0, measured: 0, durationMs: 0, timed: 0 }))
  const totals = emptyTotals()
  const projects = new Map()
  const models = new Map()
  const presets = new Map()
  const workspaceNames = new Map(workspaces.map((workspace) => [workspace.id, workspace.title]))

  for (const entry of sessionEntries) {
    const { header, hours } = entry
    if (!header) continue
    if (workspaceId && entry.workspaceId !== workspaceId) continue
    let countedSession = false
    const hourEntries = hours instanceof Map ? hours.entries() : hours
    for (const [hourTime, hour] of hourEntries) {
      if (hourTime < range.from || hourTime > now) continue
      if (hour.turns === 0 && hour.toolCalls === 0) continue
      countedSession = true
      totals.turns += hour.turns
      addTokens(totals.tokens, hour.tokens)
      totals.measuredTurns += hour.measuredTurns
      totals.cacheReadTokens += hour.cacheReadTokens ?? 0
      totals.cachePromptTokens += hour.cachePromptTokens ?? 0
      totals.cacheMeasuredTurns += hour.cacheMeasuredTurns ?? 0
      totals.throughputOutputTokens += hour.throughputOutputTokens ?? 0
      totals.throughputLlmMs += hour.throughputLlmMs ?? 0
      totals.throughputMeasuredTurns += hour.throughputMeasuredTurns ?? 0
      totals.durationMs += hour.durationMs
      totals.timedTurns += hour.timedTurns
      totals.llmMs += hour.llmMs
      totals.toolMs += hour.toolMs
      totals.toolCalls += hour.toolCalls
      addMap(totals.tools, hour.tools)
      addMap(totals.skills, hour.skills)
      for (const [slot, count] of Object.entries(hour.heat)) totals.heat[Number(slot)] += count
      if (hour.heatTokens) {
        for (const [slot, count] of Object.entries(hour.heatTokens)) {
          const idx = Number(slot)
          totals.heatTokens[idx] += count
          totals.heatHasTokens[idx] = true
        }
      }
      let hourCost = 0
      let hourHasPricedUsage = false
      for (const [name, stats] of Object.entries(hour.models)) {
        let model = models.get(name)
        if (!model) model = models.set(name, { name, ...emptyModelStats(), cost: 0, priced: false, unpriced: false }).get(name)
        model.tokens += stats.tokens
        model.calls += stats.calls
        model.outputTokens += stats.outputTokens ?? 0
        model.llmMs += stats.llmMs ?? 0
        model.cacheReadTokens += stats.cacheReadTokens ?? 0
        model.cachePromptTokens += stats.cachePromptTokens ?? 0
        addTokens(model.costTokens, stats.costTokens ?? ZERO_BUCKETS())
        if (pricing) {
          // Each hour is priced with its own region and time-of-day rates, so a
          // model row is the sum of its hours rather than one blended lookup.
          const modelCost = pricing.costOf(name, stats.costTokens ?? ZERO_BUCKETS(), hourTime, hourTime + HOUR_MS)
          if (modelCost === null) {
            model.unpriced = true
          } else {
            model.cost += modelCost
            model.priced = true
            hourCost += modelCost
            hourHasPricedUsage = true
          }
        }
      }
      if (header.agentPreset) presets.set(header.agentPreset, (presets.get(header.agentPreset) ?? 0) + hour.turns)

      // Time bucket: turns and token usage follow the turn-start hour, the
      // same attribution rule as the reference dashboard.
      const bucket = buckets[range.indexOf(hourTime)]
      if (bucket) {
        bucket.tokens += bucketTotal(hour.tokens)
        bucket.measured += hour.measuredTurns
        bucket.durationMs += hour.durationMs
        bucket.timed += hour.timedTurns
      }

      const projectId = entry.workspaceId ?? null
      let project = projects.get(projectId)
      if (!project) {
        project = {
          id: projectId ?? UNASSIGNED_WORKSPACE_ID,
          name: workspaceId ? (workspaceNames.get(workspaceId) ?? '未归属工作区') : (workspaceNames.get(projectId) ?? '未归属工作区'),
          tokens: 0,
          turns: 0,
          cost: 0,
          hasPricedUsage: false,
        }
        projects.set(projectId, project)
      }
      project.tokens += bucketTotal(hour.tokens)
      project.turns += hour.turns
      if (hourHasPricedUsage) {
        project.cost += hourCost
        project.hasPricedUsage = true
      }
    }
    if (countedSession) totals.sessionsSet.add(header.id)
  }

  const hasUsage = totals.measuredTurns > 0
  const tokenTotal = bucketTotal(totals.tokens)
  const tokens = hasUsage ? {
    uncachedInput: totals.tokens[0],
    output: totals.tokens[1],
    cacheRead: totals.tokens[2],
    cacheWrite: totals.tokens[3],
    total: tokenTotal,
  } : null
  const cacheDenominator = totals.cachePromptTokens > 0
    ? totals.cachePromptTokens
    : totals.tokens[0] + totals.tokens[2] + totals.tokens[3]
  const cacheReadSum = totals.cachePromptTokens > 0 ? totals.cacheReadTokens : totals.tokens[2]
  const cacheHitRate = cacheDenominator > 0 ? Math.min(1, cacheReadSum / cacheDenominator) : null
  const outputTokensPerSec = totals.throughputLlmMs > 0
    ? totals.throughputOutputTokens / (totals.throughputLlmMs / 1000)
    : null

  const sorted = (object) => Object.entries(object)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))

  const durationTotal = totals.durationMs
  const otherMs = Math.max(0, durationTotal - totals.llmMs - totals.toolMs)
  const modelRows = [...models.values()].map((model) => ({
    name: model.name,
    tokens: model.tokens,
    calls: model.calls,
    outputTokens: model.outputTokens,
    llmMs: model.llmMs,
    outputTokensPerSec: model.llmMs > 0 ? model.outputTokens / (model.llmMs / 1000) : null,
    cacheReadTokens: model.cacheReadTokens,
    cachePromptTokens: model.cachePromptTokens,
    cacheHitRate: model.cachePromptTokens > 0 ? Math.min(1, model.cacheReadTokens / model.cachePromptTokens) : null,
    cost: model.priced && !model.unpriced ? model.cost : null,
  })).sort((a, b) => b.tokens - a.tokens || b.calls - a.calls)

  let estimatedCost = null
  if (pricing) {
    let amount = 0
    let pricedModels = 0
    let pricedTokens = 0
    const unpricedModels = []
    for (const model of modelRows) {
      if (model.cost === null) {
        unpricedModels.push(model.name)
      } else {
        amount += model.cost
        pricedModels += 1
        pricedTokens += model.tokens
      }
    }
    // Coverage is against all usage tokens: besides unpriced models this also
    // leaves out samples that could not be attributed to a model name.
    const unpricedTokens = Math.max(0, tokenTotal - pricedTokens)
    estimatedCost = {
      amount,
      currency: pricing.baseCurrency,
      pricedModels,
      totalModels: modelRows.length,
      pricedTokens,
      unpricedTokens,
      unpricedModels,
    }
  }

  return {
    generatedAt: now,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    days,
    from: range.from,
    to: now,
    workspaceId: workspaceId || null,
    workspaces: workspaces.map((workspace) => ({ ...workspace })),
    coverage: {
      scannedSessions,
      scanErrors,
      sessionsWithActivity: totals.sessionsSet.size,
      measuredTurns: totals.measuredTurns,
      timedTurns: totals.timedTurns,
      turns: totals.turns,
    },
    totals: {
      sessions: totals.sessionsSet.size,
      turns: totals.turns,
      tokens: tokens,
      toolCalls: totals.toolCalls,
      durationMs: totals.timedTurns > 0 ? durationTotal : null,
      cacheHitRate,
      cache: {
        hitRate: cacheHitRate,
        cacheReadTokens: cacheReadSum,
        promptTokens: cacheDenominator,
        measured: totals.cacheMeasuredTurns,
      },
      throughput: {
        outputTokensPerSec,
        outputTokens: totals.throughputOutputTokens,
        modelMs: totals.throughputLlmMs,
        measured: totals.throughputMeasuredTurns,
      },
      estimatedCost,
    },
    buckets: buckets.map((bucket) => ({
      label: bucket.label,
      tokens: bucket.measured > 0 ? bucket.tokens : null,
      durationMs: bucket.timed > 0 ? bucket.durationMs : null,
    })),
    heat: totals.heat,
    heatTokens: totals.heatTokens.map((value, idx) => (totals.heatHasTokens[idx] ? value : null)),
    duration: {
      llmMs: totals.llmMs,
      toolMs: totals.toolMs,
      otherMs,
      wallMs: durationTotal,
      timedTurns: totals.timedTurns,
    },
    projects: [...projects.values()]
      .map(({ hasPricedUsage, ...project }) => ({ ...project, cost: hasPricedUsage ? project.cost : null }))
      .sort((a, b) => b.tokens - a.tokens || b.turns - a.turns),
    tools: sorted(totals.tools),
    skills: sorted(totals.skills),
    models: modelRows,
    presets: [...presets.entries()].map(([name, turns]) => ({ name, turns })).sort((a, b) => b.turns - a.turns),
  }
}

/** A compact label/number helper shared by the client for display formatting. */
export function formatCount(value) {
  if (value === null || value === undefined) return '—'
  if (value < 1000) return String(value)
  if (value >= 999_500_000) return (value / 1e9).toFixed(1).replace(/\.0$/, '') + 'B'
  if (value >= 999_500) return (value / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
  return (value / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'
}
