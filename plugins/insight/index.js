/**
 * Host half of the Insight bundle.
 *
 * Reads the authoritative Session logs through sessionPersistence and keeps one
 * resumable fold per session plus a compact disk cache (~/.dsh/cache/dsh-insight-v5.json):
 * cold starts and reloads answer immediately from disk cache, and subsequent opens
 * only scan sessions whose revision changed. Nothing here writes a Session or
 * mutates the profile.
 */
import fs from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  buildDashboard,
  createSessionFold,
  DIRECTORY_WORKSPACE_PREFIX,
  deserializeHours,
  resolveWorkspaceOwnership,
  serializeHours,
} from './lib/aggregate.js'
import { createPricing } from './lib/pricing.js'

export const name = 'dsh-insight'
export const inject = ['webServer', 'sessionPersistence', 'workspaceRegistry']

export const ROUTE = '/api/dsh-insight/summary'
export const ROUTE_PRICING = '/api/dsh-insight/pricing'
const CACHE_VERSION = 5
const CACHE_FILE = path.join(os.homedir(), '.dsh', 'cache', `dsh-insight-v${CACHE_VERSION}.json`)
const SCAN_CONCURRENCY = 4
/** Model list prices live in an editable JSON file bundled with the plugin. */
const priceBook = createPricing(JSON.parse(readFileSync(new URL('./pricing.json', import.meta.url), 'utf8')))

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

/** Registry workspaces plus the read-only directory groups inferred for unowned Sessions. */
function dashboardWorkspaces(workspaces, directoryWorkspaces) {
  return [
    ...workspaces.map((workspace) => ({ id: workspace.id, title: workspace.title, kind: 'workspace' })),
    ...directoryWorkspaces,
  ]
}

export function apply(ctx) {
  /** @type {Map<string, {header: object, revision: string, eventCount: number, fold: object|null, hours: Map, workspaceId: string|null}>} */
  const sessions = new Map()
  let queue = Promise.resolve()
  let lastScan = { scannedNow: 0, cached: 0, elapsedMs: 0, errors: [], at: 0 }
  let pendingScans = 0
  let lastKick = 0
  let hasWarmSnapshot = false
  let saveTimer = null
  let disposed = false

  /** Load persisted per-hour aggregates from disk so cold opens are sub-50ms. */
  const diskLoadPromise = (async () => {
    try {
      const raw = await fs.readFile(CACHE_FILE, 'utf8')
      const parsed = JSON.parse(raw)
      if (!parsed || parsed.version !== CACHE_VERSION || !parsed.sessions || typeof parsed.sessions !== 'object') {
        return
      }
      let loaded = 0
      for (const [id, item] of Object.entries(parsed.sessions)) {
        if (!item || !item.header || typeof item.revision !== 'string') continue
        const hours = deserializeHours(item.hours)
        if (!hours) continue
        sessions.set(id, {
          header: item.header,
          revision: item.revision,
          eventCount: typeof item.eventCount === 'number' ? item.eventCount : 0,
          fold: null,
          hours,
          workspaceId: null,
        })
        loaded += 1
      }
      if (loaded > 0) {
        hasWarmSnapshot = true
        lastScan = { scannedNow: 0, cached: loaded, elapsedMs: 0, errors: [], at: parsed.updatedAt || 0 }
      }
    } catch {
      // Missing or invalid cache file: cold scan will populate it.
    }
  })()

  const scheduleSave = () => {
    if (disposed || saveTimer !== null) return
    saveTimer = setTimeout(() => {
      saveTimer = null
      if (disposed) return
      const payload = {
        version: CACHE_VERSION,
        updatedAt: Date.now(),
        sessions: {},
      }
      for (const [id, entry] of sessions.entries()) {
        payload.sessions[id] = {
          header: entry.header,
          revision: entry.revision,
          eventCount: entry.eventCount,
          hours: serializeHours(entry.hours),
        }
      }
      const dir = path.dirname(CACHE_FILE)
      const tmp = CACHE_FILE + '.' + process.pid + '.tmp'
      fs.mkdir(dir, { recursive: true })
        .then(() => fs.writeFile(tmp, JSON.stringify(payload), 'utf8'))
        .then(() => fs.rename(tmp, CACHE_FILE))
        .catch(() => {})
    }, 600)
  }

  /** Read only the appended tail when the cached prefix still lines up. */
  const readEvents = async (id, offset, signal) => {
    const handle = await ctx.sessionPersistence.open(id, 'read', { signal })
    try {
      if (offset > 0) {
        const tail = await handle.read(offset, undefined, { signal })
        if (tail.events.length === 0 || tail.events[0].seq === offset) {
          return { events: tail.events, full: false }
        }
      }
      const all = await handle.read(undefined, undefined, { signal })
      return { events: all.events, full: true }
    } finally {
      await handle.close?.()
    }
  }

  const collect = async (signal, hardReset, providedWorkspaces) => {
    await diskLoadPromise
    if (hardReset) sessions.clear()
    const startedAt = Date.now()
    const workspaces = providedWorkspaces ?? await ctx.workspaceRegistry.list()
    const snapshots = await ctx.sessionPersistence.list({ signal })
    const records = snapshots.map((snapshot) => ({
      header: snapshot.header,
      revision: snapshot.revision,
      eventCount: snapshot.eventCount,
    }))
    const ownership = resolveWorkspaceOwnership(workspaces, records)
    const ownerOf = ownership.ownerOf
    const allWorkspaces = dashboardWorkspaces(workspaces, ownership.directoryWorkspaces)
    const activeIds = new Set(records.map((record) => record.header.id))
    let removed = 0
    for (const id of [...sessions.keys()]) {
      if (!activeIds.has(id)) {
        sessions.delete(id)
        removed += 1
      }
    }

    const toScan = []
    for (const record of records) {
      const id = record.header.id
      const known = sessions.get(id)
      if (known !== undefined && known.revision === record.revision) {
        known.workspaceId = ownerOf.get(id) ?? null
        continue
      }
      toScan.push(record)
    }

    const scanErrors = []
    let scanned = 0
    let cursor = 0

    const worker = async () => {
      while (cursor < toScan.length) {
        signal?.throwIfAborted()
        const index = cursor
        cursor += 1
        const record = toScan[index]
        const id = record.header.id
        const known = sessions.get(id)
        try {
          const canTail = known !== undefined
            && known.fold !== null
            && typeof record.eventCount === 'number'
            && record.eventCount >= known.eventCount
          const { events, full } = await readEvents(id, canTail ? known.eventCount : 0, signal)
          const lastSeq = events.length ? events[events.length - 1].seq + 1 : null
          if (known === undefined || known.fold === null || full) {
            const fold = createSessionFold()
            fold.push(events)
            sessions.set(id, {
              header: record.header,
              revision: record.revision,
              eventCount: lastSeq ?? 0,
              fold,
              hours: fold.hours(),
              workspaceId: ownerOf.get(id) ?? null,
            })
          } else {
            known.fold.push(events)
            known.hours = known.fold.hours()
            known.header = record.header
            known.revision = record.revision
            known.eventCount = lastSeq ?? known.eventCount
            known.workspaceId = ownerOf.get(id) ?? null
          }
          scanned += 1
        } catch (error) {
          scanErrors.push({ id, message: error instanceof Error ? error.message : String(error) })
        }
        if (index % 8 === 7) await new Promise((resolve) => setImmediate(resolve))
      }
    }

    if (toScan.length > 0) {
      const workerCount = Math.min(SCAN_CONCURRENCY, toScan.length)
      await Promise.all(Array.from({ length: workerCount }, () => worker()))
    }

    const entries = []
    for (const record of records) {
      const entry = sessions.get(record.header.id)
      if (entry !== undefined) {
        entry.workspaceId = ownerOf.get(record.header.id) ?? null
        entries.push(entry)
      }
    }
    hasWarmSnapshot = true
    lastScan = {
      scannedNow: scanned,
      cached: entries.length - scanned,
      elapsedMs: Date.now() - startedAt,
      errors: scanErrors.slice(0, 3),
      at: Date.now(),
    }
    if (scanned > 0 || removed > 0 || hardReset) scheduleSave()
    return { workspaces, allWorkspaces, records, entries, scanErrors, scanned, startedAt }
  }

  /** One scan at a time; a request arriving mid-scan waits for it instead of doubling the work. */
  const collectQueued = (signal, hardReset, workspaces) => {
    pendingScans += 1
    const run = queue.then(() => collect(signal, hardReset, workspaces))
    queue = run.then(() => { pendingScans -= 1 }, () => { pendingScans -= 1 })
    return run
  }

  /** Assemble a payload from whatever is cached, without touching storage. */
  const payloadFromCache = (days, requested, workspaces, pending) => {
    const records = [...sessions.values()].map((entry) => ({ header: entry.header }))
    const ownership = resolveWorkspaceOwnership(workspaces, records)
    const ownerOf = ownership.ownerOf
    for (const entry of sessions.values()) {
      entry.workspaceId = ownerOf.get(entry.header.id) ?? null
    }
    const allWorkspaces = dashboardWorkspaces(workspaces, ownership.directoryWorkspaces)
    const data = buildDashboard({
      now: Date.now(),
      days,
      workspaceId: requested,
      workspaces: allWorkspaces,
      sessionEntries: [...sessions.values()],
      scannedSessions: sessions.size,
      scanErrors: lastScan.errors.length,
      pricing: priceBook,
    })
    data.pricing = priceBook.public
    data.scan = { ...lastScan, pending }
    return data
  }

  const pricingResource = (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ error: 'method not allowed' }, 405)
    }
    return json(priceBook.public)
  }

  const summaryResource = async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ error: 'method not allowed' }, 405)
    }
    try {
      await diskLoadPromise
      const url = new URL(request.url)
      const rawDays = Number(url.searchParams.get('days') ?? '30')
      const days = rawDays === 1 || rawDays === 7 || rawDays === 30 ? rawDays : null
      if (days === null) return json({ error: 'days must be 1, 7, or 30' }, 400)
      const refresh = url.searchParams.get('refresh') === '1'
      const hardReset = url.searchParams.get('hard') === '1'

      const workspaces = await ctx.workspaceRegistry.list()
      const allowedWorkspaces = new Set(workspaces.map((workspace) => workspace.id))
      const requested = url.searchParams.get('workspaceId') || null
      if (requested !== null && !allowedWorkspaces.has(requested) && !requested.startsWith(DIRECTORY_WORKSPACE_PREFIX)) {
        return json({ error: 'unknown workspace' }, 404)
      }

      // Stale-while-revalidate: once disk cache or a full scan is ready, answer
      // immediately and sync only changed sessions in the background.
      if (!refresh && !hardReset && hasWarmSnapshot) {
        const kick = Date.now() - lastKick > 2500
        if (kick) {
          lastKick = Date.now()
          collectQueued(undefined, false, workspaces).catch(() => {})
        }
        const data = payloadFromCache(days, requested, workspaces, kick || pendingScans > 0)
        if (requested !== null && !data.workspaces.some((workspace) => workspace.id === requested)) {
          return json({ error: 'unknown workspace' }, 404)
        }
        return json(data)
      }

      const { allWorkspaces, records, entries, scanErrors, scanned, startedAt } = await collectQueued(
        request.signal,
        hardReset,
        workspaces,
      )
      const data = buildDashboard({
        now: Date.now(),
        days,
        workspaceId: requested,
        workspaces: allWorkspaces,
        sessionEntries: entries,
        scannedSessions: records.length,
        scanErrors: scanErrors.length,
        pricing: priceBook,
      })
      data.pricing = priceBook.public
      data.scan = {
        scannedNow: scanned,
        cached: entries.length - scanned,
        elapsedMs: Date.now() - startedAt,
        errors: scanErrors.slice(0, 3),
        pending: false,
      }
      if (requested !== null && !data.workspaces.some((workspace) => workspace.id === requested)) {
        return json({ error: 'unknown workspace' }, 404)
      }
      return json(data)
    } catch (error) {
      if (request.signal.aborted) return json({ error: 'aborted' }, 499)
      ctx.logger?.warn?.('dsh-insight summary failed: %s', error)
      return json({ error: error instanceof Error ? error.message : String(error) }, 500)
    }
  }

  const disposeRoute = ctx.webServer.register({ kind: 'exact', path: ROUTE, resource: summaryResource })
  const disposePricingRoute = ctx.webServer.register({ kind: 'exact', path: ROUTE_PRICING, resource: pricingResource })

  // Warm / reconcile disk cache right after load so even the very first open is instant.
  const warmTimer = setTimeout(() => {
    collectQueued(undefined, false).catch(() => {})
  }, 400)

  ctx.effect(() => {
    return () => {
      disposed = true
      clearTimeout(warmTimer)
      if (saveTimer !== null) clearTimeout(saveTimer)
      disposeRoute()
      disposePricingRoute()
    }
  })
}
