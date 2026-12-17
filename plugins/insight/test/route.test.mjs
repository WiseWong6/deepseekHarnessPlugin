import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

// index.js resolves its cache path from the home directory at import time.
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-insight-route-'))
const previousHome = process.env.HOME
process.env.HOME = home
const { apply, ROUTE, ROUTE_PRICING } = await import('../index.js')
process.env.HOME = previousHome

after(() => fs.rm(home, { recursive: true, force: true }))

const T = Date.now() - 3_600_000

function events(usage) {
  return [
    { type: 'turn/start', seq: 0, time: T, data: { turn: 1 } },
    { type: 'step/start', seq: 1, time: T, data: { turn: 1, step: 1 } },
    {
      type: 'assistant/message', seq: 2, time: T + 100,
      data: {
        turn: 1, step: 1,
        message: { source: { provider: 'p', model: 'm' } },
        usage,
      },
    },
    { type: 'turn/end', seq: 3, time: T + 200, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
}

test('summary route exposes and filters inferred directory workspaces', async () => {
  const headers = {
    's-owned': { version: 4, id: 's-owned', createdAt: T, cwd: '/work/registered', isSeeded: false },
    's-cli': { version: 4, id: 's-cli', createdAt: T, cwd: '/tmp/cli', isSeeded: false },
    's-sub': { version: 4, id: 's-sub', createdAt: T, cwd: '/work/registered/sub', isSeeded: false },
  }
  const usage = {
    's-owned': { inputTokens: 100, outputTokens: 1 },
    's-cli': { inputTokens: 20, outputTokens: 2 },
    's-sub': { inputTokens: 3, outputTokens: 4 },
  }
  const eventsById = new Map(Object.keys(headers).map((id) => [id, events(usage[id])]))
  const snapshots = Object.keys(headers).map((id) => ({
    header: headers[id],
    revision: `rev-${id}`,
    eventCount: 4,
  }))
  const workspaces = [{
    id: 'w1', title: 'Registered', path: '/work/registered', sessionIds: ['s-owned'],
  }]
  const routes = new Map()
  let dispose = null
  const ctx = {
    webServer: {
      register(route) {
        routes.set(route.path, route.resource)
        return () => routes.delete(route.path)
      },
    },
    workspaceRegistry: { list: () => workspaces },
    sessionPersistence: {
      list: async () => snapshots,
      open: async (id) => {
        const source = eventsById.get(id)
        if (source === undefined) throw new Error(`no session ${id}`)
        return {
          read: async (offset) => ({
            events: typeof offset === 'number' ? source.filter((event) => event.seq >= offset) : source,
          }),
          close: async () => {},
        }
      },
    },
    effect(effect) { dispose = effect() },
    logger: { warn() {} },
  }

  apply(ctx)
  const handler = routes.get(ROUTE)
  assert.equal(typeof routes.get(ROUTE_PRICING), 'function')
  const get = async (query) => {
    const response = await handler(new Request('http://local' + ROUTE + '?' + query))
    return { status: response.status, body: await response.json() }
  }

  try {
    const pricingResponse = await routes.get(ROUTE_PRICING)(new Request('http://local' + ROUTE_PRICING))
    assert.equal(pricingResponse.status, 200)
    const priceBook = await pricingResponse.json()
    assert.equal(priceBook.baseCurrency, 'CNY')
    assert.ok(priceBook.entries.some((entry) => entry.model === 'gpt-6-astra'))
    assert.equal((await routes.get(ROUTE_PRICING)(new Request('http://local' + ROUTE_PRICING, { method: 'POST' }))).status, 405)

    await new Promise((resolve) => setTimeout(resolve, 450)) // let the warm scan finish

    const all = await get('days=30')
    assert.equal(all.status, 200)
    assert.equal(all.body.pricing.updatedAt, '2026-12-17')
    assert.equal(all.body.totals.estimatedCost.currency, 'CNY')
    assert.deepEqual(all.body.workspaces.map((workspace) => [workspace.id, workspace.title, workspace.kind]), [
      ['w1', 'Registered', 'workspace'],
      ['dir:/tmp/cli', 'cli', 'directory'],
      ['dir:/work/registered/sub', 'sub', 'directory'],
    ])
    assert.deepEqual(all.body.projects.map((project) => [project.id, project.name]), [
      ['w1', 'Registered'],
      ['dir:/tmp/cli', 'cli'],
      ['dir:/work/registered/sub', 'sub'],
    ])
    assert.equal(all.body.totals.sessions, 3)

    const cli = await get('days=30&workspaceId=' + encodeURIComponent('dir:/tmp/cli'))
    assert.equal(cli.status, 200)
    assert.equal(cli.body.totals.sessions, 1)
    assert.equal(cli.body.totals.tokens.total, 22)
    assert.deepEqual(cli.body.projects.map((project) => project.id), ['dir:/tmp/cli'])

    const registered = await get('days=30&workspaceId=w1')
    assert.equal(registered.status, 200)
    assert.equal(registered.body.totals.sessions, 1)
    assert.equal(registered.body.totals.tokens.total, 101)

    assert.equal((await get('days=30&workspaceId=' + encodeURIComponent('dir:/nowhere'))).status, 404)
    assert.equal((await get('days=30&workspaceId=unknown')).status, 404)

    // The cache-hit branch validates directory ids against the current cache too.
    assert.equal((await get('days=30&workspaceId=' + encodeURIComponent('dir:/tmp/cli'))).status, 200)
    assert.equal((await get('days=30&workspaceId=' + encodeURIComponent('dir:/nowhere'))).status, 404)
    assert.equal((await get('days=30&refresh=1&workspaceId=' + encodeURIComponent('dir:/tmp/cli'))).status, 200)
  } finally {
    dispose?.()
  }
})
