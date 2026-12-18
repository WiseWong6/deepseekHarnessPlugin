/** Pure model price book and cost estimator.
 *
 * Prices are edited in `../pricing.json`. A model's price depends on where it
 * is sold, so every entry carries one price list per region (`CN`, `overseas`)
 * and a `defaultRegion`. The region comes from the reporting provider id via
 * `providerRegions`; providers that are not listed use the entry's
 * `defaultRegion`. Each regional price prices the four disjoint token buckets
 * recorded by the session fold:
 *   [uncachedInput, output, cacheRead, cacheWrite] / 1,000,000 tokens.
 *
 * A regional price may add `schedules`: time-of-day overrides (weekday and
 * hour windows in an IANA time zone, minus listed holidays). The share of a
 * usage interval that falls inside a schedule is priced at the schedule's
 * rates, the rest at the regional base rates. This is how DeepSeek's
 * peak/off-peak pricing is applied from the session's own timestamps.
 *
 * Amounts are estimates at the configured list prices. They are not provider
 * invoices: discounts, service tiers, context-length tiers, cache-storage fees
 * and channel markups are not known to the local session log.
 */

export const PRICE_FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite']
const DAY_MS = 86_400_000

function requirePrice(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${label} must be a finite non-negative number`)
  }
  return value
}

function requireName(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${label} must be a non-empty string`)
  }
  return value.trim()
}

function isBucket(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** Every lower-cased name form a reported model can be looked up by. */
export function modelKeys(name) {
  if (typeof name !== 'string') return []
  const trimmed = name.trim().toLowerCase()
  if (trimmed === '') return []
  const forms = new Set([trimmed])
  // The dashboard fold stores "provider / model"; the model can itself carry
  // an OpenRouter-style organisation prefix ("anthropic/claude-opus-5.5").
  const sep = trimmed.indexOf(' / ')
  if (sep >= 0) forms.add(trimmed.slice(sep + 3).trim())
  for (const form of [...forms]) {
    if (form.startsWith('models/')) forms.add(form.slice('models/'.length))
    if (form.includes('/')) forms.add(form.slice(form.lastIndexOf('/') + 1))
  }
  forms.delete('')
  return [...forms]
}

/** Split a fold key ("provider / model") into its provider id and model name. */
export function splitReportedName(name) {
  if (typeof name !== 'string') return { provider: null, model: null }
  const trimmed = name.trim()
  if (trimmed === '') return { provider: null, model: null }
  const sep = trimmed.indexOf(' / ')
  if (sep < 0) return { provider: null, model: trimmed }
  return {
    provider: trimmed.slice(0, sep).trim() || null,
    model: trimmed.slice(sep + 3).trim() || null,
  }
}

// ── wall-clock helpers for time-of-day schedules ────────────────────────────

const WALL_FORMATTERS = new Map()

function wallFormatter(timeZone) {
  let formatter = WALL_FORMATTERS.get(timeZone)
  if (!formatter) {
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
      throw new TypeError(`timeZone ${timeZone} is not a valid IANA time zone`)
    }
    WALL_FORMATTERS.set(timeZone, formatter)
  }
  return formatter
}

/** Wall-clock time at `instant` in `timeZone`, expressed as a UTC timestamp. */
function wallTime(timeZone, instant) {
  let year = 0
  let month = 0
  let day = 0
  let hour = 0
  let minute = 0
  let second = 0
  for (const part of wallFormatter(timeZone).formatToParts(new Date(instant))) {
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

/** Milliseconds `timeZone` is ahead of UTC at `instant`. */
function zoneOffset(timeZone, instant) {
  return wallTime(timeZone, instant) - Math.floor(instant / 1000) * 1000
}

/** The instant at which `timeZone` reads `minutes` past midnight on y-m-d. */
function instantOfWall(timeZone, year, month, day, minutes) {
  const guess = Date.UTC(year, month - 1, day) + minutes * 60_000
  const first = guess - zoneOffset(timeZone, guess)
  return guess - zoneOffset(timeZone, first)
}

function isoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const SHARE_CACHE = new WeakMap()

/**
 * Fraction (0..1) of the interval [start, end) that falls inside a schedule's
 * windows. `schedule` needs `timeZone`, `weekdays` (ISO, Monday = 1), `hours`
 * ([[from, to], ...]) and `holidays` (YYYY-MM-DD dates that never match).
 */
export function scheduleShare(schedule, start, end) {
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
  // Wall-clock midnight of the interval's first day in the schedule's zone,
  // as a UTC timestamp; neighbouring days cover intervals that cross midnight.
  const dayStart = Math.floor(wallTime(timeZone, start) / DAY_MS) * DAY_MS
  let covered = 0
  for (let shift = -1; shift <= 1; shift += 1) {
    const date = new Date(dayStart + shift * DAY_MS)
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
  const share = Math.min(1, covered / (end - start))
  if (cache.size > 8192) cache.clear()
  cache.set(key, share)
  return share
}

// ── cost ────────────────────────────────────────────────────────────────────

function ratesCost(rates, buckets) {
  return (
    buckets[0] * (rates.input ?? 0)
    + buckets[1] * (rates.output ?? 0)
    + buckets[2] * (rates.cacheRead ?? 0)
    + buckets[3] * (rates.cacheWrite ?? 0)
  ) / 1_000_000
}

/**
 * Estimate one regional price's cost for the usage interval [start, end).
 * Without a usable interval the regional base rates apply; a bare `start` is
 * treated as a point in time.
 */
export function priceCost(price, buckets, start, end) {
  if (!price || !Array.isArray(buckets) || buckets.length !== 4 || !buckets.every(isBucket)) return null
  const rates = price.base ?? price
  const schedules = Array.isArray(price.schedules) ? price.schedules : []
  if (schedules.length === 0 || typeof start !== 'number' || !Number.isFinite(start)) {
    return ratesCost(rates, buckets)
  }
  const stop = typeof end === 'number' && Number.isFinite(end) && end > start ? end : start + 1
  let total = 0
  let used = 0
  for (const schedule of schedules) {
    const share = scheduleShare(schedule, start, stop)
    if (share <= 0) continue
    total += share * ratesCost(schedule.base ?? schedule, buckets)
    used += share
    if (used >= 1) break
  }
  if (used < 1) total += (1 - used) * ratesCost(rates, buckets)
  return total
}

/** Estimate the cost of what `resolve()` returns. */
export function entryCost(price, buckets, start, end) {
  return priceCost(price, buckets, start, end)
}

// ── price book ──────────────────────────────────────────────────────────────

function toBase(native, factor) {
  const base = {}
  for (const field of PRICE_FIELDS) base[field] = native[field] * factor
  return base
}

function normalizeSchedule(raw, label, factor) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`${label} must be an object`)
  const name = requireName(raw.name, `${label}.name`)
  const timeZone = requireName(raw.timeZone, `${label}.timeZone`)
  wallFormatter(timeZone) // rejects an unknown zone with a TypeError

  if (!Array.isArray(raw.weekdays) || raw.weekdays.length === 0) {
    throw new TypeError(`${label}.weekdays must be a non-empty array`)
  }
  const weekdays = [...new Set(raw.weekdays.map((value, index) => {
    if (!Number.isInteger(value) || value < 1 || value > 7) {
      throw new TypeError(`${label}.weekdays[${index}] must be an integer 1..7 (Monday = 1)`)
    }
    return value
  }))].sort((left, right) => left - right)

  if (!Array.isArray(raw.hours) || raw.hours.length === 0) {
    throw new TypeError(`${label}.hours must be a non-empty array`)
  }
  const hours = raw.hours.map((window, index) => {
    if (!Array.isArray(window) || window.length !== 2) {
      throw new TypeError(`${label}.hours[${index}] must be a [from, to] pair`)
    }
    const [from, to] = window
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > 24 || from >= to) {
      throw new TypeError(`${label}.hours[${index}] must satisfy 0 <= from < to <= 24`)
    }
    return [from, to]
  })

  const holidays = raw.holidays === undefined ? [] : raw.holidays
  if (!Array.isArray(holidays)) throw new TypeError(`${label}.holidays must be an array`)
  holidays.forEach((value, index) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new TypeError(`${label}.holidays[${index}] must be a YYYY-MM-DD date`)
    }
  })

  const native = {}
  for (const field of PRICE_FIELDS) native[field] = requirePrice(raw[field], `${label}.${field}`)
  return { name, timeZone, weekdays, hours, holidays: [...holidays], ...native, base: toBase(native, factor) }
}

function normalizePrice(raw, label, fx, baseCurrency) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`${label} must be an object`)
  const currency = requireName(raw.currency, `${label}.currency`).toUpperCase()
  const rate = fx[currency]
  if (!(typeof rate === 'number' && rate > 0)) throw new TypeError(`${label}.currency ${currency} is missing from fx`)
  // fx[currency] = units of that currency per 1 USD; baseAmount = nativeAmount * fx[base] / fx[native]
  const factor = fx[baseCurrency] / rate
  const native = {}
  for (const field of PRICE_FIELDS) native[field] = requirePrice(raw[field], `${label}.${field}`)

  const rawSchedules = raw.schedules === undefined ? [] : raw.schedules
  if (!Array.isArray(rawSchedules)) throw new TypeError(`${label}.schedules must be an array`)
  const schedules = rawSchedules.map((item, index) => normalizeSchedule(item, `${label}.schedules[${index}]`, factor))

  const price = {
    currency,
    ...native,
    base: toBase(native, factor),
    schedules,
    note: typeof raw.note === 'string' ? raw.note : '',
    source: typeof raw.source === 'string' ? raw.source : '',
  }
  if (typeof raw.effectiveUntil === 'string') price.effectiveUntil = raw.effectiveUntil
  return price
}

/**
 * Validate a raw pricing JSON object and build a price book.
 *
 * `fx` holds currency units per 1 USD (USD is the pivot), e.g. `{ USD: 1, CNY: 7.2 }`.
 * Entries keep both their native-currency unit prices and `base` unit prices in
 * `baseCurrency`, so the host and the browser compute the same estimate.
 */
export function createPricing(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('pricing config must be an object')
  if (!Array.isArray(raw.models) || raw.models.length === 0) throw new TypeError('pricing config must have a non-empty models array')
  const baseCurrency = requireName(raw.baseCurrency, 'baseCurrency').toUpperCase()
  if (!raw.fx || typeof raw.fx !== 'object') throw new TypeError('pricing config must have an fx table')
  const fx = {}
  for (const [currency, rate] of Object.entries(raw.fx)) {
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) throw new TypeError(`fx.${currency} must be a positive number`)
    fx[currency.toUpperCase()] = rate
  }
  if (!(baseCurrency in fx)) throw new TypeError(`fx must include baseCurrency ${baseCurrency}`)
  if (!('USD' in fx)) throw new TypeError('fx must include USD as the conversion pivot')

  const providerRegions = {}
  if (raw.providerRegions !== undefined) {
    if (!raw.providerRegions || typeof raw.providerRegions !== 'object' || Array.isArray(raw.providerRegions)) {
      throw new TypeError('providerRegions must be an object')
    }
    for (const [provider, region] of Object.entries(raw.providerRegions)) {
      providerRegions[requireName(provider, 'providerRegions key').toLowerCase()] = requireName(region, `providerRegions.${provider}`)
    }
  }

  const entries = []
  const byKey = new Map()
  raw.models.forEach((item, index) => {
    const label = `models[${index}]`
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TypeError(`${label} must be an object`)
    const model = requireName(item.model, `${label}.model`)
    const extra = Array.isArray(item.aliases) ? item.aliases.map((alias) => requireName(alias, `${label}.aliases[]`)) : []
    const keys = [...new Set([model, ...extra].flatMap((name) => modelKeys(name)))]

    let regions
    if (item.prices !== undefined) {
      if (!item.prices || typeof item.prices !== 'object' || Array.isArray(item.prices)) throw new TypeError(`${label}.prices must be an object`)
      regions = Object.entries(item.prices)
      if (regions.length === 0) throw new TypeError(`${label}.prices must not be empty`)
    } else {
      // Legacy flat entry: a single price list, optionally named by `region`.
      regions = [[item.region ?? 'default', item]]
    }
    const prices = {}
    for (const [region, value] of regions) {
      const name = requireName(region, `${label}.prices key`)
      if (name in prices) throw new TypeError(`${label}.prices has duplicate region ${name}`)
      prices[name] = normalizePrice(value, `${label}.prices.${name}`, fx, baseCurrency)
    }
    const defaultRegion = item.defaultRegion === undefined
      ? Object.keys(prices)[0]
      : requireName(item.defaultRegion, `${label}.defaultRegion`)
    if (!(defaultRegion in prices)) throw new TypeError(`${label}.defaultRegion ${defaultRegion} has no price`)

    const entry = {
      vendor: typeof item.vendor === 'string' ? item.vendor : '',
      model,
      defaultRegion,
      prices,
      keys,
      note: typeof item.note === 'string' ? item.note : '',
      source: typeof item.source === 'string' ? item.source : '',
    }
    for (const key of keys) {
      const existing = byKey.get(key)
      if (existing) throw new Error(`duplicate price key "${key}" for ${existing.model} and ${entry.model}`)
      byKey.set(key, entry)
    }
    entries.push(entry)
  })

  /**
   * The regional price for a reported name ("provider / model", or a bare
   * model with an optional explicit provider id), or null when unpriced.
   */
  const resolve = (name, provider) => {
    if (typeof name !== 'string') return null
    const reported = splitReportedName(name)
    let entry = null
    for (const key of new Set([...modelKeys(name), ...modelKeys(reported.model)])) {
      const found = byKey.get(key)
      if (found) {
        entry = found
        break
      }
    }
    if (!entry) return null
    const id = typeof provider === 'string' && provider.trim() !== ''
      ? provider.trim().toLowerCase()
      : (reported.provider ?? '').toLowerCase()
    const region = providerRegions[id]
    const price = (region !== undefined && entry.prices[region]) || entry.prices[entry.defaultRegion]
    if (!price) return null
    return { vendor: entry.vendor, model: entry.model, region: region !== undefined && entry.prices[region] ? region : entry.defaultRegion, ...price }
  }

  const costOf = (name, buckets, start, end) => {
    const price = resolve(name)
    if (!price || !Array.isArray(buckets) || buckets.length !== 4 || !buckets.every(isBucket)) return null
    return priceCost(price, buckets, start, end)
  }

  const publicConfig = {
    version: raw.version ?? null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    unit: typeof raw.unit === 'string' ? raw.unit : 'per 1M tokens',
    baseCurrency,
    fx: { ...fx },
    note: typeof raw.note === 'string' ? raw.note : '',
    regionNote: typeof raw.regionNote === 'string' ? raw.regionNote : '',
    scheduleNote: typeof raw.scheduleNote === 'string' ? raw.scheduleNote : '',
    providerRegions: { ...providerRegions },
    entries: entries.map((entry) => ({
      vendor: entry.vendor,
      model: entry.model,
      aliases: [...entry.keys],
      defaultRegion: entry.defaultRegion,
      prices: Object.fromEntries(Object.entries(entry.prices).map(([region, price]) => [region, {
        currency: price.currency,
        input: price.input,
        output: price.output,
        cacheRead: price.cacheRead,
        cacheWrite: price.cacheWrite,
        base: { ...price.base },
        schedules: price.schedules.map((schedule) => ({
          name: schedule.name,
          timeZone: schedule.timeZone,
          weekdays: [...schedule.weekdays],
          hours: schedule.hours.map((window) => [...window]),
          holidays: [...schedule.holidays],
          base: { ...schedule.base },
        })),
        note: price.note,
        source: price.source,
        ...(price.effectiveUntil ? { effectiveUntil: price.effectiveUntil } : {}),
      }])),
      note: entry.note,
      source: entry.source,
    })),
  }

  return { baseCurrency, updatedAt: publicConfig.updatedAt, entries, resolve, costOf, public: publicConfig }
}
