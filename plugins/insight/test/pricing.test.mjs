import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { createPricing, entryCost, priceCost, scheduleShare } from '../lib/pricing.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`)
const M = 1_000_000
const HOUR = 3_600_000
const at = (iso) => Date.parse(iso)
const rates = (price) => [price.input, price.output, price.cacheRead, price.cacheWrite]

test('price book picks the region from the provider and converts each list to the base currency', () => {
  const pricing = createPricing({
    version: 2,
    updatedAt: '2026-12-17',
    baseCurrency: 'USD',
    fx: { USD: 1, CNY: 7.2 },
    providerRegions: { 'foo-cn': 'CN', foo: 'overseas' },
    models: [
      {
        vendor: 'V1',
        model: 'Foo-Model',
        aliases: ['foo-alias'],
        defaultRegion: 'CN',
        prices: {
          CN: { currency: 'CNY', input: 8, output: 28, cacheRead: 2, cacheWrite: 8 },
          overseas: { currency: 'USD', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
        },
      },
      // Legacy flat entry: a single, unnamed region.
      { vendor: 'V2', model: 'Bar', currency: 'CNY', input: 8, output: 28, cacheRead: 2, cacheWrite: 8 },
    ],
  })
  assert.equal(pricing.resolve('foo-cn / foo-model').region, 'CN')
  assert.equal(pricing.resolve('foo / foo-model').region, 'overseas')
  // Providers that are not mapped fall back to the entry's default region.
  assert.equal(pricing.resolve('openrouter / some-org/foo-alias').region, 'CN')
  assert.equal(pricing.resolve('openrouter / some-org/foo-alias').model, 'Foo-Model')
  // An explicit provider id wins over the one embedded in the name.
  assert.equal(pricing.resolve('foo-cn / Foo-Model', 'foo').region, 'overseas')
  assert.equal(pricing.resolve('unknown-model'), null)

  const oneMillionEach = [M, M, M, M]
  near(pricing.costOf('foo / Foo-Model', oneMillionEach), 14.6)
  near(pricing.costOf('foo-cn / Foo-Model', oneMillionEach), 46 / 7.2)
  // CNY 8/M ÷ 7.2 CNY per USD
  near(pricing.costOf('Bar', [M, 0, 0, 0]), 8 / 7.2)
  near(entryCost(pricing.resolve('Bar'), [M, 0, 0, 0]), 8 / 7.2)
  assert.equal(pricing.costOf('unknown', oneMillionEach), null)
  assert.equal(pricing.costOf('Foo-Model', [1, 2, 3]), null)

  const pub = pricing.public.entries.find((entry) => entry.model === 'Foo-Model')
  assert.equal(pub.defaultRegion, 'CN')
  assert.ok(pub.aliases.includes('foo-alias'))
  near(pub.prices.CN.input, 8)
  near(pub.prices.CN.base.input, 8 / 7.2)
  near(pub.prices.overseas.base.input, 2)
  assert.equal(pricing.public.providerRegions['foo-cn'], 'CN')
})

test('time-of-day schedules price the share of an interval inside their windows', () => {
  const pricing = createPricing({
    version: 2,
    baseCurrency: 'CNY',
    fx: { USD: 1, CNY: 7.2 },
    models: [{
      vendor: 'V',
      model: 'sched',
      defaultRegion: 'CN',
      prices: {
        CN: {
          currency: 'CNY',
          input: 1,
          output: 4,
          cacheRead: 0.02,
          cacheWrite: 1,
          schedules: [{
            name: 'peak',
            timeZone: 'Asia/Shanghai',
            weekdays: [1, 2, 3, 4, 5],
            hours: [[9, 12], [14, 18]],
            holidays: ['2026-12-25'],
            input: 2,
            output: 8,
            cacheRead: 0.04,
            cacheWrite: 2,
          }],
        },
      },
    }],
  })
  const input = [M, 0, 0, 0]
  const hour = (iso) => pricing.costOf('p / sched', input, at(iso), at(iso) + HOUR)
  // 2026-12-17 is a Thursday; Beijing = UTC+8.
  near(hour('2026-12-17T01:00:00Z'), 2) // 09:00–10:00 Beijing, peak
  near(hour('2026-12-17T03:00:00Z'), 2) // 11:00–12:00, peak
  near(hour('2026-12-17T04:00:00Z'), 1) // 12:00–13:00, off-peak
  near(hour('2026-12-17T06:00:00Z'), 2) // 14:00–15:00, peak
  near(hour('2026-12-17T10:00:00Z'), 1) // 18:00–19:00, off-peak
  near(hour('2026-12-19T01:00:00Z'), 1) // Saturday
  near(hour('2026-12-25T01:00:00Z'), 1) // listed holiday (a Friday)
  // Without an interval the regional base rates apply.
  near(pricing.costOf('p / sched', input), 1)

  const price = pricing.public.entries[0].prices.CN
  // An interval that straddles a window boundary is priced by share.
  near(priceCost(price, input, at('2026-12-17T03:30:00Z'), at('2026-12-17T04:30:00Z')), 1.5)
  near(scheduleShare(price.schedules[0], at('2026-12-17T03:30:00Z'), at('2026-12-17T04:30:00Z')), 0.5)
  // A bare timestamp is a point in time.
  near(priceCost(price, input, at('2026-12-17T03:59:59Z')), 2)
  near(priceCost(price, input, at('2026-12-17T04:00:00Z')), 1)
  assert.equal(scheduleShare(price.schedules[0], at('2026-12-17T04:00:00Z'), at('2026-12-17T04:00:00Z')), 0)
})

test('price book rejects invalid or ambiguous configuration', () => {
  const base = { version: 2, baseCurrency: 'USD', fx: { USD: 1 }, models: [
    { vendor: 'V', model: 'm1', currency: 'USD', input: 1, output: 1, cacheRead: 1, cacheWrite: 1 },
  ] }
  assert.throws(() => createPricing({ ...base, models: [{ ...base.models[0], input: -1 }] }), /non-negative/)
  assert.throws(() => createPricing({ ...base, models: [{ ...base.models[0], output: Number.NaN }] }), /non-negative/)
  assert.throws(() => createPricing({ ...base, models: [{ ...base.models[0], currency: 'CNY' }] }), /missing from fx/)
  assert.throws(() => createPricing({ ...base, models: [base.models[0], { ...base.models[0], model: 'M1' }] }), /duplicate price key/)
  assert.throws(() => createPricing({ ...base, models: [] }), /non-empty/)
  assert.throws(() => createPricing({ ...base, providerRegions: { ' ': 'CN' } }), /providerRegions/)

  const regional = {
    vendor: 'V',
    model: 'm2',
    defaultRegion: 'CN',
    prices: { CN: { currency: 'USD', input: 1, output: 1, cacheRead: 1, cacheWrite: 1 } },
  }
  assert.throws(() => createPricing({ ...base, models: [{ ...regional, defaultRegion: 'overseas' }] }), /has no price/)
  assert.throws(() => createPricing({ ...base, models: [{ ...regional, prices: {} }] }), /must not be empty/)
  assert.throws(() => createPricing({ ...base, models: [{ ...regional, prices: { CN: { currency: 'USD', input: 1, output: 1, cacheRead: 1 } } }] }), /cacheWrite/)

  const ok = { name: 'peak', timeZone: 'Asia/Shanghai', weekdays: [1, 2, 3, 4, 5], hours: [[9, 12]], holidays: [], input: 2, output: 2, cacheRead: 2, cacheWrite: 2 }
  const withSchedule = (schedule) => ({ ...regional, prices: { CN: { ...regional.prices.CN, schedules: [schedule] } } })
  assert.doesNotThrow(() => createPricing({ ...base, models: [withSchedule(ok)] }))
  assert.throws(() => createPricing({ ...base, models: [withSchedule({ ...ok, timeZone: 'Mars/Olympus' })] }), /time zone/)
  assert.throws(() => createPricing({ ...base, models: [withSchedule({ ...ok, weekdays: [0] })] }), /weekdays/)
  assert.throws(() => createPricing({ ...base, models: [withSchedule({ ...ok, hours: [[12, 9]] })] }), /hours/)
  assert.throws(() => createPricing({ ...base, models: [withSchedule({ ...ok, holidays: ['2026/12/25'] })] }), /holidays/)
  assert.throws(() => createPricing({ ...base, models: [withSchedule({ ...ok, output: undefined })] }), /output/)
})

test('bundled price table prices domestic models at the domestic list and foreign models at the overseas list', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../pricing.json', import.meta.url), 'utf8'))
  const pricing = createPricing(raw)
  assert.equal(raw.version, 2)
  assert.equal(pricing.baseCurrency, 'CNY')
  assert.ok(['OpenAI', 'Anthropic', 'Google', 'MiniMax', 'Zhipu GLM', 'DeepSeek', 'Kimi', 'Alibaba Qwen']
    .every((vendor) => pricing.public.entries.some((entry) => entry.vendor === vendor)))

  // Domestic models default to the domestic list; the overseas endpoint gets the overseas list.
  const m4cn = pricing.resolve('minimax-cn / Minimax-M4')
  assert.equal(m4cn.region, 'CN')
  assert.equal(m4cn.currency, 'CNY')
  assert.deepEqual(rates(m4cn), [5, 20, 0.3, 5])
  const m4overseas = pricing.resolve('minimax / MiniMax-M4')
  assert.equal(m4overseas.region, 'overseas')
  assert.equal(m4overseas.currency, 'USD')
  assert.deepEqual(rates(m4overseas), [0.8, 3.1, 0.05, 0.8])
  near(m4overseas.base.input, 0.8 * 7.2)
  near(m4overseas.base.output, 3.1 * 7.2)

  const glmCn = pricing.resolve('zai-coding-cn / glm-5.4')
  assert.equal(glmCn.currency, 'CNY')
  assert.deepEqual(rates(glmCn), [8, 28, 2, 8])
  const glmOverseas = pricing.resolve('zai / glm-5.4')
  assert.equal(glmOverseas.currency, 'USD')
  assert.deepEqual(rates(glmOverseas), [1.4, 4.4, 0.26, 1.4])

  // Unmapped providers (aggregators, gateways) fall back to the entry's default region.
  assert.equal(pricing.resolve('cchub / qwen4-max').region, 'CN')
  assert.deepEqual(rates(pricing.resolve('cchub / qwen4-max')), [10, 30, 0.5, 12.5])
  assert.equal(pricing.resolve('agenthub-cchub-xinhulu-com / qwen4-max-preview').model, 'qwen4-max')
  assert.equal(pricing.resolve('cchub / qwen3.8-max').region, 'CN')
  assert.equal(pricing.resolve('cchub / deepseek-v4.1-flash-1017').model, 'deepseek-flash')
  assert.equal(pricing.resolve('dsh-cchub / deepseek-v4.1-flash-1214').model, 'deepseek-flash')
  assert.equal(pricing.resolve('deepseek-official / deepseek-v4-flash-vision-exp').model, 'deepseek-flash')
  assert.equal(pricing.resolve('deepseek-official / deepseek-v4-pro').model, 'deepseek-v4-pro')
  assert.equal(pricing.resolve('mcode-minimax-minimax.cn / MiniMax-M4').region, 'CN')

  // Foreign models only carry the overseas list, whatever the provider is.
  assert.equal(pricing.resolve('openai / gpt-6-astra').region, 'overseas')
  assert.equal(pricing.resolve('openai-codex / gpt-6.1-sol').model, 'gpt-6.1-sol')
  assert.equal(pricing.resolve('cchub / gpt-6-astra').region, 'overseas')
  const opus = pricing.resolve('openrouter / anthropic/claude-opus-5.5')
  assert.equal(opus.model, 'claude-opus-5-5')
  assert.equal(opus.currency, 'USD')
  assert.deepEqual(rates(opus), [4, 20, 0.2, 5])
  assert.equal(pricing.resolve('openrouter / stealth/space-bunny-alpha'), null)

  // DeepSeek: off-peak by default, peak inside the Beijing work-day windows.
  const flash = pricing.public.entries.find((entry) => entry.model === 'deepseek-flash').prices
  assert.equal(flash.CN.currency, 'CNY')
  assert.equal(flash.overseas.currency, 'USD')
  const million = [M, 0, 0, 0]
  const flashHour = (iso) => pricing.costOf('deepseek-official / deepseek-flash', million, at(iso), at(iso) + HOUR)
  near(flashHour('2026-12-17T01:00:00Z'), 2) // 09:00 Beijing, Thursday
  near(flashHour('2026-12-17T04:00:00Z'), 1) // 12:00 Beijing
  near(flashHour('2026-12-19T01:00:00Z'), 1) // Saturday
  near(priceCost(flash.overseas, million, at('2026-12-17T01:00:00Z'), at('2026-12-17T01:00:00Z') + HOUR), 0.3 * 7.2)
  near(priceCost(flash.overseas, million, at('2026-12-17T04:00:00Z'), at('2026-12-17T04:00:00Z') + HOUR), 0.15 * 7.2)

  // Every entry has a usable default region and finite converted rates.
  for (const entry of pricing.public.entries) {
    assert.ok(entry.prices[entry.defaultRegion], entry.model)
    for (const [region, price] of Object.entries(entry.prices)) {
      for (const field of ['input', 'output', 'cacheRead', 'cacheWrite']) {
        assert.ok(Number.isFinite(price.base[field]) && price.base[field] >= 0, `${entry.model} ${region} ${field}`)
      }
    }
  }

  // 30-day zai-coding-cn/glm-5.4 usage from local logs, at official CNY list rates:
  // uncached input ¥8/M, output ¥28/M, cache hit ¥2/M, no separate cache write tokens.
  const glmBuckets = [11_899_575, 2_219_301, 612_925_568, 0]
  const expectedCny = (11_899_575 * 8 + 2_219_301 * 28 + 612_925_568 * 2) / 1_000_000
  near(pricing.costOf('zai-coding-cn / glm-5.4', glmBuckets), expectedCny)
  near(expectedCny, 1383.188164)
})
