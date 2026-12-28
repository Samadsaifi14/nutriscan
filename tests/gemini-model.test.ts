import { describe, it, expect, afterEach, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = join(__dirname, '..')
const originalFetch = globalThis.fetch

afterEach(() => {
  delete process.env.GEMINI_MODEL
  delete process.env.GEMINI_API_KEY
  globalThis.fetch = originalFetch
  vi.resetModules()
  vi.restoreAllMocks()
})

describe('Gemini model selection', () => {
  it('defaults to gemini-3.5-flash-lite for text and vision', async () => {
    delete process.env.GEMINI_MODEL
    vi.resetModules()
    const { GEMINI_MODEL } = await import('@/lib/gemini')
    expect(GEMINI_MODEL).toBe('gemini-3.5-flash-lite')
  })

  it('honours the GEMINI_MODEL env override', async () => {
    process.env.GEMINI_MODEL = 'gemini-custom-override'
    vi.resetModules()
    const { GEMINI_MODEL } = await import('@/lib/gemini')
    expect(GEMINI_MODEL).toBe('gemini-custom-override')
  })

  it('callGemini posts to the default model endpoint', async () => {
    delete process.env.GEMINI_MODEL
    process.env.GEMINI_API_KEY = 'test-key'
    vi.resetModules()
    const urls: string[] = []
    globalThis.fetch = vi.fn(async (url: any) => {
      urls.push(String(url))
      return {
        ok: true,
        status: 200,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }],
              usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 },
            })
          ),
      } as any
    }) as any
    const { callGemini } = await import('@/lib/gemini')
    const out = await callGemini('ping')
    expect(out.text).toBe('{"ok":true}')
    expect(urls[0]).toContain('/models/gemini-3.5-flash-lite:generateContent')
  })

  it('no retired Gemini model names remain in src', () => {
    const retired = /gemini-(2\.5|2\.0|1\.5|1\.0)-/
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name)
        if (statSync(full).isDirectory()) walk(full)
        else if (/\.(ts|tsx)$/.test(name) && retired.test(readFileSync(full, 'utf8'))) offenders.push(full)
      }
    }
    walk(join(root, 'src'))
    expect(offenders).toEqual([])
  })
})
