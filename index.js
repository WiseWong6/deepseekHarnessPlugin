/**
 * Host half of the Insight bundle.
 *
 * Reads the authoritative Session logs through sessionPersistence and keeps one
 * resumable fold per session: reopening the dashboard only reads the events
 * appended since the last scan, never whole logs again. Exposes one authenticated
 * GET resource to the browser half. Nothing here writes a Session or mutates the
 * profile.
 */
import { buildDashboard, createSessionFold } from './lib/aggregate.js'

export const name = 'dsh-insight'
export const inject = ['webServer', 'sessionPersistence', 'workspaceRegistry']

export const ROUTE = '/api/dsh-insight/summary'

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function workspaceIndex(workspaces, records) {
  const direct = new Map()
  const byPath = new Map()
  for (const workspace of workspaces) {
    byPath.set(workspace.path, workspace.id)
    for (const sessionId of workspace.sessionIds ?? []) direct.set(sessionId, workspace.id)
  }
  const headerById = new Map(records.map((record) => [record.header.id, record.header]))
  const resolved = new Map()
  const resolve = (id) => {
    if (resolved.has(id)) return resolved.get(id)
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
      if (header.cwd !== undefined && byPath.has(header.cwd)) {
        owner = byPath.get(header.cwd)
        break
      }
      current = header.parentSession
    }
    resolved.set(id, owner)
    return owner
  }
  for (const record of records) resolved.set(record.header.id, resolve(record.header.id))
  return resolved
}

export function apply(ctx) {
  /** @type {Map<string, {header: object, revision: string, eventCount: number, fold: object, hours: Map, workspaceId: string|null}>} */
  const sessions = new Map()
  let queue = Promise.resolve()
  let lastScan = { scannedNow: 0, cached: 0, elapsedMs: 0, errors: [], at: 0 }
  let pendingScans = 0
  let lastKick = 0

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

  const collect = async (signal, refresh, providedWorkspaces) => {
    if (refresh) sessions.clear()
    const startedAt = Date.now()
    const workspaces = providedWorkspaces ?? await ctx.workspaceRegistry.list()
    const snapshots = await ctx.sessionPersistence.list({ signal })
    const records = snapshots.map((snapshot) => ({
      header: snapshot.header,
      revision: snapshot.revision,
      eventCount: snapshot.eventCount,
    }))
    const ownerOf = workspaceIndex(workspaces, records)
    const scanErrors = []
    let scanned = 0

    for (let index = 0; index < records.length; index += 1) {
      signal?.throwIfAborted()
      const record = records[index]
      const id = record.header.id
      const known = sessions.get(id)
      if (known !== undefined && known.revision === record.revision) continue

      try {
        const canTail = known !== undefined
          && typeof record.eventCount === 'number'
          && record.eventCount >= known.eventCount
        const { events, full } = await readEvents(id, canTail ? known.eventCount : 0, signal)
        const lastSeq = events.length ? events[events.length - 1].seq + 1 : null
        if (known === undefined || full) {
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
      // Let the Host's own RPC/event loop make progress on a cold scan.
      if (index % 8 === 7) await new Promise((resolve) => setImmediate(resolve))
    }

    const entries = []
    for (const record of records) {
      const entry = sessions.get(record.header.id)
      if (entry !== undefined) {
        entry.workspaceId = ownerOf.get(record.header.id) ?? null
        entries.push(entry)
      }
    }
    lastScan = {
      scannedNow: scanned,
      cached: entries.length - scanned,
      elapsedMs: Date.now() - startedAt,
      errors: scanErrors.slice(0, 3),
      at: Date.now(),
    }
    return { workspaces, records, entries, scanErrors, scanned, startedAt }
  }

  /** One scan at a time; a request arriving mid-scan waits for it instead of doubling the work. */
  const collectQueued = (signal, refresh, workspaces) => {
    pendingScans += 1
    const run = queue.then(() => collect(signal, refresh, workspaces))
    queue = run.then(() => { pendingScans -= 1 }, () => { pendingScans -= 1 })
    return run
  }

  /** Assemble a payload from whatever is cached, without touching storage. */
  const payloadFromCache = (days, requested, workspaces, pending) => {
    const data = buildDashboard({
      now: Date.now(),
      days,
      workspaceId: requested,
      workspaces: workspaces.map((workspace) => ({ id: workspace.id, title: workspace.title })),
      sessionEntries: [...sessions.values()],
      scannedSessions: sessions.size,
      scanErrors: lastScan.errors.length,
    })
    data.scan = { ...lastScan, pending }
    return data
  }

  const summaryResource = async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ error: 'method not allowed' }, 405)
    }
    try {
      const url = new URL(request.url)
      const rawDays = Number(url.searchParams.get('days') ?? '30')
      const days = rawDays === 1 || rawDays === 7 || rawDays === 30 ? rawDays : null
      if (days === null) return json({ error: 'days must be 1, 7, or 30' }, 400)
      const refresh = url.searchParams.get('refresh') === '1'

      const workspaces = await ctx.workspaceRegistry.list()
      const allowedWorkspaces = new Set(workspaces.map((workspace) => workspace.id))
      const requested = url.searchParams.get('workspaceId') || null
      if (requested !== null && !allowedWorkspaces.has(requested)) {
        return json({ error: 'unknown workspace' }, 404)
      }

      // Stale-while-revalidate: a warm cache answers at once while the tail scan
      // runs in the background; the browser refetches once it lands.
      if (!refresh && sessions.size > 0) {
        const kick = Date.now() - lastKick > 2500
        if (kick) {
          lastKick = Date.now()
          collectQueued(undefined, false, workspaces).catch(() => {})
        }
        return json(payloadFromCache(days, requested, workspaces, kick || pendingScans > 0))
      }

      const { records, entries, scanErrors, scanned, startedAt } = await collectQueued(request.signal, refresh, workspaces)
      const data = buildDashboard({
        now: Date.now(),
        days,
        workspaceId: requested,
        workspaces: workspaces.map((workspace) => ({ id: workspace.id, title: workspace.title })),
        sessionEntries: entries,
        scannedSessions: records.length,
        scanErrors: scanErrors.length,
      })
      data.scan = {
        scannedNow: scanned,
        cached: entries.length - scanned,
        elapsedMs: Date.now() - startedAt,
        errors: scanErrors.slice(0, 3),
      }
      return json(data)
    } catch (error) {
      if (request.signal.aborted) return json({ error: 'aborted' }, 499)
      ctx.logger?.warn?.('dsh-insight summary failed: %s', error)
      return json({ error: error instanceof Error ? error.message : String(error) }, 500)
    }
  }

  const disposeRoute = ctx.webServer.register({ kind: 'exact', path: ROUTE, resource: summaryResource })

  // Warm the cache shortly after load so the first open does not pay the cold scan.
  const warmTimer = setTimeout(() => {
    collectQueued(undefined, false).catch(() => {})
  }, 1500)

  ctx.effect(() => {
    return () => {
      clearTimeout(warmTimer)
      disposeRoute()
    }
  })
}
