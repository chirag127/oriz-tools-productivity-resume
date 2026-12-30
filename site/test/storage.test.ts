import { afterEach, describe, expect, it, vi } from 'vitest'
import { coerceResume, serialize, parseResume, fileName, load, save, clear, STORAGE_KEY } from '../src/lib/storage'
import { sampleResume, emptyResume } from '../src/lib/resume'

describe('coerceResume', () => {
  it('returns empty on garbage', () => {
    expect(coerceResume(null)).toEqual(emptyResume())
    expect(coerceResume(42)).toEqual(emptyResume())
    expect(coerceResume('nope')).toEqual(emptyResume())
  })
  it('preserves valid fields + fills missing', () => {
    const r = coerceResume({ basics: { name: 'Grace' }, template: 'compact' })
    expect(r.basics.name).toBe('Grace')
    expect(r.basics.email).toBe('')
    expect(r.template).toBe('compact')
    expect(Array.isArray(r.experience)).toBe(true)
  })
  it('rejects unknown template → default', () => {
    expect(coerceResume({ template: 'wild' }).template).toBe('ledger')
  })
  it('sanitizes non-string bullets', () => {
    const r = coerceResume({ experience: [{ role: 'X', bullets: ['ok', 5, null, 'good'] }] })
    expect(r.experience[0].bullets).toEqual(['ok', 'good'])
  })
  it('assigns ids when missing', () => {
    const r = coerceResume({ skills: [{ category: 'Lang' }] })
    expect(r.skills[0].id).toBeTruthy()
  })
  it('keeps imported experiences independently addressable when IDs collide', () => {
    const r = coerceResume({ experience: [
      { id: 'role', role: 'First' },
      { id: 'role', role: 'Second' },
      { id: 'role-1', role: 'Third' },
    ] })
    expect(new Set(r.experience.map((item) => item.id)).size).toBe(3)
    expect(r.experience.map((item) => item.role)).toEqual(['First', 'Second', 'Third'])
  })
})

describe('serialize / parseResume round-trip', () => {
  it('round-trips the sample', () => {
    const r = sampleResume()
    const back = parseResume(serialize(r))
    expect(back.basics.name).toBe(r.basics.name)
    expect(back.experience.length).toBe(r.experience.length)
    expect(back.template).toBe(r.template)
  })
  it('parseResume throws on invalid JSON', () => {
    expect(() => parseResume('{ not json')).toThrow()
  })
  it.each([null, [], {}, { unrelated: true }, { basics: null }, { basics: [] }].map((input) => ({ input })))(
    'rejects unrelated parsed JSON: $input', ({ input }) => {
      expect(() => parseResume(JSON.stringify(input))).toThrow(/resume/i)
    },
  )
  it('accepts a real export with optional fields omitted', () => {
    const r = parseResume(JSON.stringify({ basics: { name: 'Synthetic Person' }, experience: [{ role: 'Engineer' }] }))
    expect(r.basics.name).toBe('Synthetic Person')
    expect(r.basics.email).toBe('')
    expect(r.experience[0].bullets).toEqual([])
    expect(r.education).toEqual([])
  })
  it('accepts an intentionally blank export', () => {
    expect(parseResume(serialize(emptyResume()))).toEqual(emptyResume())
  })
})

describe('browser storage failures', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('does not silently treat unavailable storage as a successful save or clear', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(() => save(sampleResume())).toThrow()
    expect(() => clear()).toThrow()
    expect(() => load()).toThrow()
  })
  it('preserves a corrupt stored draft for recovery instead of returning an empty draft', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => '{"unrelated":true}', setItem })
    expect(() => load()).toThrow(/resume/i)
    expect(setItem).not.toHaveBeenCalled()
  })
  it('surfaces a denied localStorage getter to the caller', () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('Getter blocked', 'SecurityError') } })
    try {
      expect(() => load()).toThrow('Getter blocked')
      expect(() => save(sampleResume())).toThrow('Getter blocked')
      expect(() => clear()).toThrow('Getter blocked')
    } finally {
      if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
      else Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })
  it('surfaces read, write and removal failures to the caller', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new DOMException('Blocked', 'SecurityError') },
      setItem: () => { throw new DOMException('Full', 'QuotaExceededError') },
      removeItem: () => { throw new DOMException('Blocked', 'SecurityError') },
    })
    expect(() => load()).toThrow('Blocked')
    expect(() => save(sampleResume())).toThrow('Full')
    expect(() => clear()).toThrow('Blocked')
  })
  it('loads and saves a valid resume without changing other keys', () => {
    const entries = new Map([['unrelated', 'keep']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    })
    save(sampleResume())
    expect(load()?.basics.name).toBe('Ada Lovelace')
    clear()
    expect(entries.has(STORAGE_KEY)).toBe(false)
    expect(entries.get('unrelated')).toBe('keep')
  })
})

describe('fileName', () => {
  it('slugifies the name', () => {
    const r = sampleResume()
    expect(fileName(r, 'json')).toBe('ada-lovelace.json')
  })
  it('falls back when empty', () => {
    expect(fileName(emptyResume(), 'pdf')).toBe('resume.pdf')
  })
})
