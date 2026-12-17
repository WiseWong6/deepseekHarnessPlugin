import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { createPricing, entryCost } from '../lib/pricing.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`)

test('price book resolves provider/org prefixes, converts currencies and prices all four buckets', () => {
  const pricing = createPricing({
    version: 1,
    updatedAt: '2026-12-17',
    baseCurrency: 'USD',
    fx: { USD: 1, CNY: 7.2 },
    models: [
      { vendor: 'V1', model: 'Foo-Model', aliases: ['foo-alias'], currency: 'USD', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
      { vendor: 'V2', model: 'Bar', currency: 'CNY', input: 8, output: 28, cacheRead: 2, cacheWrite: 8 },
    ],
  })
  assert.equal(pricing.resolve('provider / foo-model').model, 'Foo-Model')
  assert.equal(pricing.resolve('openrouter / some-org/foo-alias').model, 'Foo-Model')
  assert.equal(pricing.resolve('unknown-model'), null)

  const oneMillionEach = [1_000_000, 1_000_000, 1_000_000, 1_000_000]
  near(pricing.costOf('cchub / Foo-Model', oneMillionEach), 14.6)
  // CNY 8/M ÷ 7.2 CNY per USD
  near(pricing.costOf('Bar', [1_000_000, 0, 0, 0]), 8 / 7.2)
  near(entryCost(pricing.resolve('Bar'), [1_000_000, 0, 0, 0]), 8 / 7.2)
  assert.equal(pricing.costOf('unknown', oneMillionEach), null)
  assert.equal(pricing.costOf('Foo-Model', [1, 2, 3]), null)

  const pub = pricing.public.entries.find((entry) => entry.model === 'Bar')
  near(pub.input, 8)
  near(pub.base.input, 8 / 7.2)
  assert.ok(pub.aliases.includes('bar'))
})

test('price book rejects invalid or ambiguous configuration', () => {
  const base = { version: 1, baseCurrency: 'USD', fx: { USD: 1 }, models: [
    { vendor: 'V', model: 'm1', currency: 'USD', input: 1, output: 1, cacheRead: 1, cacheWrite: 1 },
  ] }
  assert.throws(() => createPricing({ ...base, models: [{ ...base.models[0], input: -1 }] }), /non-negative/)
  assert.throws(() => createPricing({ ...base, models: [{ ...base.models[0], output: Number.NaN }] }), /non-negative/)
  assert.throws(() => createPricing({ ...base, models: [{ ...base.models[0], currency: 'CNY' }] }), /missing from fx/)
  assert.throws(() => createPricing({ ...base, models: [base.models[0], { ...base.models[0], model: 'M1' }] }), /duplicate price key/)
  assert.throws(() => createPricing({ ...base, models: [] }), /non-empty/)
})

test('bundled price table covers every model observed in local logs and leaves unknown stealth models unpriced', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../pricing.json', import.meta.url), 'utf8'))
  const pricing = createPricing(raw)
  assert.equal(pricing.baseCurrency, 'CNY')
  assert.ok(['OpenAI', 'Anthropic', 'Google', 'MiniMax', 'Zhipu GLM', 'DeepSeek', 'Kimi', 'Alibaba Qwen'].every((vendor) => pricing.public.entries.some((entry) => entry.vendor === vendor)))

  const expected = {
    'cchub / deepseek-v4.1-flash-1017': 'deepseek-flash',
    'deepseek-official / deepseek-flash': 'deepseek-flash',
    'deepseek-official / deepseek-v4-flash-vision-exp': 'deepseek-flash',
    'deepseek-official / deepseek-v4-pro': 'deepseek-v4-pro',
    'dsh-cchub / deepseek-v4.1-flash-1214': 'deepseek-flash',
    'cchub / qwen4-max': 'qwen4-max',
    'agenthub-cchub-xinhulu-com / qwen4-max-preview': 'qwen4-max',
    'cchub / qwen3.8-max': 'qwen3.8-max',
    'zai-coding-cn / glm-5.4': 'GLM-5.4',
    'zai-coding-cn / glm-5.3-flash': 'GLM-5.3-Flash',
    'cchub / glm-5.3': 'GLM-5.3',
    'minimax-cn / Minimax-M4': 'MiniMax-M4',
    'openai / gpt-6-astra': 'gpt-6-astra',
    'openai-codex / gpt-6.1-sol': 'gpt-6.1-sol',
    'openrouter / anthropic/claude-opus-5.5': 'claude-opus-5-5',
  }
  for (const [reported, canonical] of Object.entries(expected)) {
    assert.equal(pricing.resolve(reported)?.model, canonical, reported)
  }
  assert.equal(pricing.resolve('openrouter / stealth/space-bunny-alpha'), null)
  // Real cache-write rates are materially different from input or read rates.
  const astra = pricing.resolve('openai / gpt-6-astra')
  assert.equal(astra.currency, 'USD')
  near(astra.base.input, 10 * 7.2)
  near(astra.base.output, 50 * 7.2)
  near(astra.base.cacheRead, 1 * 7.2)
  near(astra.base.cacheWrite, 12.5 * 7.2)
  // CNY list prices remain visible alongside their CNY-equivalent estimate rates.
  const glm = pricing.resolve('zai-coding-cn / glm-5.4')
  assert.equal(glm.currency, 'CNY')
  assert.equal(glm.input, 8)
  near(glm.base.input, 8)
  const kimi = pricing.resolve('kimi-k3.1-pro')
  assert.equal(kimi.output, 68)
  assert.equal(kimi.cacheWrite, 13)

  // 30-day zai-coding-cn/glm-5.4 usage from local logs, at official CNY list rates:
  // uncached input ¥8/M, output ¥28/M, cache hit ¥2/M, no separate cache write tokens.
  const glmBuckets = [11_899_575, 2_219_301, 612_925_568, 0]
  const expectedCny = (11_899_575 * 8 + 2_219_301 * 28 + 612_925_568 * 2) / 1_000_000
  near(pricing.costOf('zai-coding-cn / glm-5.4', glmBuckets), expectedCny)
  near(expectedCny, 1383.188164)
})
