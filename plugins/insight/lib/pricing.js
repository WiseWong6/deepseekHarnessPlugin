/** Pure model price book and cost estimator.
 *
 * Prices are edited in `../pricing.json`; this module only validates them,
 * matches a reported model name to an entry, and prices the four disjoint
 * token buckets recorded by the session fold:
 *   [uncachedInput, output, cacheRead, cacheWrite] / 1,000,000 tokens.
 *
 * Amounts are estimates at the configured list prices. They are not provider
 * invoices: discounts, service tiers, context-length tiers, time-of-day rates
 * and cache-storage fees are not known to the local session log.
 */

export const PRICE_FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite']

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

  const entries = []
  const byKey = new Map()
  raw.models.forEach((item, index) => {
    const label = `models[${index}]`
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TypeError(`${label} must be an object`)
    const model = requireName(item.model, `${label}.model`)
    const currency = requireName(item.currency, `${label}.currency`).toUpperCase()
    const rate = fx[currency]
    if (!(typeof rate === 'number' && rate > 0)) throw new TypeError(`${label}.currency ${currency} is missing from fx`)
    const native = {}
    for (const field of PRICE_FIELDS) native[field] = requirePrice(item[field], `${label}.${field}`)
    // fx[currency] = units of that currency per 1 USD; baseCurrencyAmount = nativeAmount * fx[base] / fx[native]
    const factor = fx[baseCurrency] / rate
    const base = {}
    for (const field of PRICE_FIELDS) base[field] = native[field] * factor
    const extra = Array.isArray(item.aliases) ? item.aliases.map((alias) => requireName(alias, `${label}.aliases[]`)) : []
    const keys = [...new Set([model, ...extra].flatMap((name) => modelKeys(name)))]
    const entry = {
      vendor: typeof item.vendor === 'string' ? item.vendor : '',
      model,
      currency,
      ...native,
      base,
      keys,
      note: typeof item.note === 'string' ? item.note : '',
      source: typeof item.source === 'string' ? item.source : '',
      ...(typeof item.effectiveUntil === 'string' ? { effectiveUntil: item.effectiveUntil } : {}),
    }
    for (const key of keys) {
      const existing = byKey.get(key)
      if (existing) throw new Error(`duplicate price key "${key}" for ${existing.model} and ${entry.model}`)
      byKey.set(key, entry)
    }
    entries.push(entry)
  })

  const resolve = (name) => {
    for (const key of modelKeys(name)) {
      const found = byKey.get(key)
      if (found) return found
    }
    return null
  }

  const costOf = (name, buckets) => {
    const entry = resolve(name)
    if (!entry || !Array.isArray(buckets) || buckets.length !== 4) return null
    if (!buckets.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)) return null
    return entryCost(entry, buckets)
  }

  const publicConfig = {
    version: raw.version ?? null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    unit: typeof raw.unit === 'string' ? raw.unit : 'per 1M tokens',
    baseCurrency,
    fx: { ...fx },
    note: typeof raw.note === 'string' ? raw.note : '',
    entries: entries.map((entry) => ({
      vendor: entry.vendor,
      model: entry.model,
      aliases: [...entry.keys],
      currency: entry.currency,
      input: entry.input,
      output: entry.output,
      cacheRead: entry.cacheRead,
      cacheWrite: entry.cacheWrite,
      base: { ...entry.base },
      note: entry.note,
      source: entry.source,
      ...(entry.effectiveUntil ? { effectiveUntil: entry.effectiveUntil } : {}),
    })),
  }

  return { baseCurrency, updatedAt: publicConfig.updatedAt, entries, resolve, costOf, public: publicConfig }
}

/** Estimate one entry's cost from the session fold's four token buckets. */
export function entryCost(entry, buckets) {
  const rates = entry.base ?? entry
  return (
    buckets[0] * (rates.input ?? 0)
    + buckets[1] * (rates.output ?? 0)
    + buckets[2] * (rates.cacheRead ?? 0)
    + buckets[3] * (rates.cacheWrite ?? 0)
  ) / 1_000_000
}
