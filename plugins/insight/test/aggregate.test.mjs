import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDashboard,
  bucketTotal,
  createSessionFold,
  deserializeHours,
  heatSlot,
  scanSession,
  serializeHours,
  usageBuckets,
} from '../lib/aggregate.js'
import { createPricing } from '../lib/pricing.js'

const T0 = new Date(2026, 11, 16, 9, 15, 0, 0).getTime()

function ev(type, seq, time, data) {
  return { type, seq, time, data }
}

function sample() {
  return [
    ev('turn/start', 1, T0, { turn: 1 }),
    ev('step/start', 2, T0 + 100, { turn: 1, step: 1 }),
    ev('assistant/attempt', 3, T0 + 200, {
      turn: 1, step: 1, stream: [{ type: 'chunk', time: T0 + 150, chunk: { type: 'usage', usage: { inputTokens: 100, outputTokens: 5 } } }],
    }),
    ev('assistant/message', 4, T0 + 400, {
      turn: 1, step: 1,
      message: { source: { provider: 'p', model: 'm' } },
      usage: { inputTokens: 100, outputTokens: 5 },
    }),
    ev('tool/call', 5, T0 + 500, { turn: 1, step: 2, callId: 'c1', name: 'tool-a', arguments: '{}' }),
    ev('tool/result', 6, T0 + 1200, {
      turn: 1, step: 2,
      message: { isError: false, source: { callId: 'c1' } },
    }),
    ev('tool/call', 7, T0 + 1300, { turn: 1, step: 2, callId: 'c2', name: 'skill', arguments: '{"name":"demo"}' }),
    ev('tool/result', 8, T0 + 1400, {
      turn: 1, step: 2,
      message: { isError: false, source: { callId: 'c2' } },
    }),
    ev('step/end', 9, T0 + 1500, { turn: 1, step: 2 }),
    ev('turn/end', 10, T0 + 2000, { turn: 1, reason: { kind: 'completed' } }),
    ev('turn/start', 11, T0 + 5000, { turn: 2 }),
    ev('step/start', 12, T0 + 5000, { turn: 2, step: 1 }),
    ev('assistant/message', 13, T0 + 5500, {
      turn: 2, step: 1,
      message: { source: { provider: 'p', model: 'm' } },
      usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 30 },
    }),
    ev('turn/end', 14, T0 + 6000, { turn: 2, reason: { kind: 'completed' } }),
  ]
}

test('usage buckets and totals are additive and treat missing as absent', () => {
  assert.deepEqual(usageBuckets({ inputTokens: 2, outputTokens: 3, cacheReadTokens: 5, cacheWriteTokens: 7 }), [2, 3, 5, 7])
  assert.equal(usageBuckets(null), null)
  assert.equal(bucketTotal([2, 3, 5, 7]), 17)
})

test('scanSession follows one usage sample per step and counts retry attempt usage', () => {
  const events = sample()
  const hours = scanSession(events)
  assert.equal(hours.size, 1)
  const hour = [...hours.values()][0]
  assert.equal(hour.turns, 2)
  assert.equal(hour.measuredTurns, 2)
  // attempt and message report the same usage for step 1: counted once.
  assert.deepEqual(hour.tokens, [110, 7, 30, 0])
  assert.equal(hour.durationMs, 2000 + 1000)
  assert.equal(hour.llmMs, 300 + 500)
  assert.equal(hour.toolMs, 700 + 100)
  assert.equal(hour.toolCalls, 2)
  assert.deepEqual(hour.tools, { 'tool-a': 1, skill: 1 })
  assert.deepEqual(hour.skills, { demo: 1 })
  assert.equal(hour.models['p / m'].tokens, 105 + 42)
  assert.equal(hour.heat[String(heatSlot(T0))], 2)

  // Retry closes the replacement slot: a fresh attempt adds to the total.
  const retried = [
    ev('turn/start', 1, T0, { turn: 1 }),
    ev('assistant/attempt', 2, T0 + 10, { turn: 1, step: 1, stream: [{ type: 'chunk', time: T0, chunk: { type: 'usage', usage: { inputTokens: 8, outputTokens: 1 } } }] }),
    ev('llm/retry-started', 3, T0 + 20, { turn: 1, step: 1 }),
    ev('assistant/message', 4, T0 + 30, {
      turn: 1, step: 1,
      message: { source: { provider: 'p', model: 'm' } },
      usage: { inputTokens: 8, outputTokens: 2 },
    }),
  ]
  const h2 = [...scanSession(retried).values()][0]
  assert.deepEqual(h2.tokens, [16, 3, 0, 0])
})

test('buildDashboard filters by local range and workspace, never uses null for measured zero', () => {
  const events = sample()
  const hours = scanSession(events)
  const header = { id: 's1', createdAt: T0, agentPreset: 'standard', origin: 'main' }
  const result = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(),
    days: 1,
    workspaces: [{ id: 'w1', title: 'Workspace' }],
    workspaceOf: new Map([['s1', 'w1']]),
    sessionEntries: [{ header, hours, workspaceId: 'w1' }],
    scannedSessions: 1,
  })
  assert.equal(result.totals.sessions, 1)
  assert.equal(result.totals.turns, 2)
  assert.deepEqual(result.totals.tokens, { uncachedInput: 110, output: 7, cacheRead: 30, cacheWrite: 0, total: 147 })
  assert.equal(result.totals.toolCalls, 2)
  assert.equal(result.totals.durationMs, 3000)
  assert.equal(result.buckets.length, 24)
  assert.equal(result.buckets[9].tokens, 147)
  assert.equal(result.buckets[10].tokens, null)
  assert.equal(result.duration.llmMs, 800)
  assert.equal(result.duration.toolMs, 800)
  assert.equal(result.duration.otherMs, 1400)
  assert.equal(result.totals.throughput.outputTokens, 7)
  assert.equal(result.totals.throughput.modelMs, 800)
  assert.equal(result.totals.throughput.measured, 2)
  assert.ok(Math.abs(result.totals.throughput.outputTokensPerSec - 8.75) < 1e-6)
  assert.equal(result.totals.cache.cacheReadTokens, 30)
  assert.equal(result.totals.cache.promptTokens, 140)
  assert.equal(result.totals.cache.measured, 2)
  assert.equal(result.heatTokens[heatSlot(T0)], 147)
  assert.deepEqual(result.projects[0], { id: 'w1', name: 'Workspace', tokens: 147, turns: 2, cost: null })
  assert.equal(result.models.length, 1)
  assert.equal(result.models[0].name, 'p / m')
  assert.equal(result.models[0].tokens, 147)
  assert.equal(result.models[0].calls, 2)
  assert.equal(result.models[0].outputTokens, 7)
  assert.equal(result.models[0].llmMs, 800)
  assert.ok(Math.abs(result.models[0].outputTokensPerSec - 8.75) < 1e-6)
  assert.equal(result.models[0].cacheReadTokens, 30)
  assert.equal(result.models[0].cachePromptTokens, 140)
  assert.ok(Math.abs(result.models[0].cacheHitRate - 30 / 140) < 1e-6)
  assert.deepEqual([...hours.values()][0].models['p / m'].costTokens, [110, 7, 30, 0])
  assert.equal(result.totals.estimatedCost, null)
  assert.equal(result.models[0].cost, null)
  assert.equal(result.presets[0].name, 'standard')
  assert.deepEqual(result.skills, [{ name: 'demo', value: 1 }])

  // Filtering to the other workspace yields no data, not zero-looking history.
  const selected = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(), days: 7, workspaceId: 'w2',
    workspaces: [{ id: 'w1', title: 'Workspace' }, { id: 'w2', title: 'Other' }],
    sessionEntries: [{ header, hours, workspaceId: 'w1' }],
  })
  assert.equal(selected.totals.sessions, 0)
  assert.equal(selected.totals.tokens, null)
  assert.equal(selected.totals.durationMs, null)
})

test('dashboard cost uses list prices for all four buckets and reports unpriced coverage', () => {
  const hours = scanSession(sample())
  const header = { id: 's1', createdAt: T0, agentPreset: 'standard', origin: 'main' }
  const pricing = createPricing({
    version: 1, updatedAt: '2026-12-17', baseCurrency: 'USD', fx: { USD: 1 },
    models: [{ vendor: 'p', model: 'm', currency: 'USD', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }],
  })
  const result = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(), days: 1,
    sessionEntries: [{ header, hours, workspaceId: 'w1' }],
    pricing,
  })
  // (110 × $2 + 7 × $10 + 30 × $0.10) / 1M
  const expectedModelCost = (110 * 2 + 7 * 10 + 30 * 0.1) / 1e6
  assert.ok(Math.abs(result.models[0].cost - expectedModelCost) < 1e-15)
  assert.equal(result.totals.estimatedCost.currency, 'USD')
  assert.ok(Math.abs(result.totals.estimatedCost.amount - expectedModelCost) < 1e-15)
  assert.equal(result.totals.estimatedCost.pricedModels, 1)
  assert.equal(result.totals.estimatedCost.totalModels, 1)
  assert.equal(result.totals.estimatedCost.pricedTokens, 147)
  assert.equal(result.totals.estimatedCost.unpricedTokens, 0)
  assert.deepEqual(result.totals.estimatedCost.unpricedModels, [])
  assert.ok(Math.abs(result.projects[0].cost - expectedModelCost) < 1e-15)

  // A model missing from the price table gets no fabricated cost and stays visible in coverage.
  const otherPricing = createPricing({
    version: 1, updatedAt: '2026-12-17', baseCurrency: 'USD', fx: { USD: 1 },
    models: [{ vendor: 'other', model: 'other-model', currency: 'USD', input: 1, output: 1, cacheRead: 1, cacheWrite: 1 }],
  })
  const unpriced = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(), days: 1,
    sessionEntries: [{ header, hours, workspaceId: 'w1' }],
    pricing: otherPricing,
  })
  assert.equal(unpriced.models[0].cost, null)
  assert.equal(unpriced.totals.estimatedCost.amount, 0)
  assert.equal(unpriced.totals.estimatedCost.pricedModels, 0)
  assert.equal(unpriced.totals.estimatedCost.unpricedTokens, 147)
  assert.deepEqual(unpriced.totals.estimatedCost.unpricedModels, ['p / m'])
  assert.equal(unpriced.projects[0].cost, null)
})

test('cache hit rate counts cache writes in the prompt denominator', () => {
  const input = 5378
  const cacheRead = 86142201
  const cacheWrite = 5200993
  const prompt = input + cacheRead + cacheWrite
  const hours = scanSession([
    ev('turn/start', 1, T0, { turn: 1 }),
    ev('step/start', 2, T0 + 100, { turn: 1, step: 1 }),
    ev('assistant/message', 3, T0 + 400, {
      turn: 1, step: 1,
      message: { source: { provider: 'cchub', model: 'qwen4-max' } },
      usage: { inputTokens: input, outputTokens: 500, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite },
    }),
    ev('turn/end', 4, T0 + 500, { turn: 1, reason: { kind: 'completed' } }),
  ])
  const hour = [...hours.values()][0]
  assert.equal(hour.cacheReadTokens, cacheRead)
  assert.equal(hour.cachePromptTokens, prompt)

  const result = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(),
    days: 1,
    sessionEntries: [{ header: { id: 'cache-write' }, hours }],
  })
  const expected = cacheRead / prompt
  assert.equal(result.totals.cache.promptTokens, prompt)
  assert.ok(Math.abs(result.totals.cache.hitRate - expected) < 1e-12)
  assert.equal(result.models[0].cachePromptTokens, prompt)
  assert.ok(Math.abs(result.models[0].cacheHitRate - expected) < 1e-12)
  assert.ok(Math.abs(result.models[0].cacheHitRate - 0.9430054473101123) < 1e-12)
})

test('dashboard cost prices each local hour with its own time-of-day rates', () => {
  const pricing = createPricing({
    version: 2,
    baseCurrency: 'CNY',
    fx: { USD: 1, CNY: 7.2 },
    models: [{
      vendor: 'p',
      model: 'm',
      defaultRegion: 'CN',
      prices: {
        CN: {
          currency: 'CNY',
          input: 1,
          output: 1,
          cacheRead: 1,
          cacheWrite: 1,
          schedules: [{
            name: 'peak',
            timeZone: 'Asia/Shanghai',
            weekdays: [1, 2, 3, 4, 5],
            hours: [[9, 12]],
            holidays: [],
            input: 2,
            output: 2,
            cacheRead: 2,
            cacheWrite: 2,
          }],
        },
      },
    }],
  })
  // 2026-12-17 is a Thursday. 01:30Z is 09:30 Beijing (peak), 04:30Z is 12:30 (off-peak).
  // Both land in their own local hour whatever the machine's time zone is.
  const peakTime = Date.parse('2026-12-17T01:30:00Z')
  const offTime = Date.parse('2026-12-17T04:30:00Z')
  const message = (seq, time, turn) => ev('assistant/message', seq, time, {
    turn,
    step: 1,
    message: { source: { provider: 'p', model: 'm' } },
    usage: { inputTokens: 1_000_000 },
  })
  const hours = scanSession([
    ev('turn/start', 1, peakTime, { turn: 1 }),
    message(2, peakTime + 100, 1),
    ev('turn/end', 3, peakTime + 200, { turn: 1, reason: { kind: 'completed' } }),
    ev('turn/start', 4, offTime, { turn: 2 }),
    message(5, offTime + 100, 2),
    ev('turn/end', 6, offTime + 200, { turn: 2, reason: { kind: 'completed' } }),
  ])
  assert.equal(hours.size, 2)
  const result = buildDashboard({
    now: offTime + 3_600_000,
    days: 1,
    sessionEntries: [{ header: { id: 's1' }, hours }],
    pricing,
  })
  // 1M input at ¥2 (peak hour) + 1M input at ¥1 (off-peak hour).
  assert.ok(Math.abs(result.models[0].cost - 3) < 1e-12)
  assert.ok(Math.abs(result.totals.estimatedCost.amount - 3) < 1e-12)
  assert.ok(Math.abs(result.projects[0].cost - 3) < 1e-12)
  assert.equal(result.totals.estimatedCost.pricedModels, 1)
})

test('incremental fold across chunk boundaries equals a full scan', () => {
  const events = sample()
  const cut = 5 // tool/call c1 lands in the first chunk, its result in the second
  const fold = createSessionFold()
  fold.push(events.slice(0, cut))
  const partial = fold.hours()
  assert.equal([...partial.values()][0].toolCalls, 1)
  assert.equal([...partial.values()][0].toolMs, 0)
  fold.push(events.slice(cut))
  fold.push([])
  const merged = [...fold.hours().entries()]
  const whole = [...scanSession(events).entries()]
  assert.deepEqual(merged, whole)
})

test('serializeHours / deserializeHours round-trip and reject outdated schema', () => {
  const hours = scanSession(sample())
  const raw = JSON.parse(JSON.stringify(serializeHours(hours)))
  const restored = deserializeHours(raw)
  assert.ok(restored instanceof Map)
  assert.deepEqual([...restored.entries()], [...hours.entries()])
  // Outdated entry missing throughputLlmMs / cachePromptTokens or per-model metrics triggers rebuild.
  assert.equal(deserializeHours([[T0, { turns: 1, tokens: [1, 2, 3, 4] }]]), null)
  assert.equal(deserializeHours([[T0, {
    turns: 1,
    tokens: [1, 2, 3, 4],
    throughputLlmMs: 100,
    cachePromptTokens: 4,
    models: { 'p / m': { tokens: 10, calls: 1 } },
  }]]), null)
  // A v4 cache without per-model cost buckets must be rebuilt rather than priced from incomplete data.
  const withoutCostTokens = JSON.parse(JSON.stringify(serializeHours(hours)))
  delete withoutCostTokens[0][1].models['p / m'].costTokens
  assert.equal(deserializeHours(withoutCostTokens), null)
})
