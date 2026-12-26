import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(__dirname, '..')
const css = readFileSync(join(root, 'src/app/globals.css'), 'utf8')
const layout = readFileSync(join(root, 'src/app/layout.tsx'), 'utf8')
const tailwind = readFileSync(join(root, 'tailwind.config.ts'), 'utf8')

describe('design-polish pass (2026-12-26)', () => {
  it('has social preview metadata with the BIO-YOU logo image', () => {
    expect(layout).toContain('openGraph')
    expect(layout).toContain('twitter')
    expect(layout).toContain('/logo.png')
    expect(layout).toContain('metadataBase')
  })

  it('keeps button labels on one line and blocks sideways page scroll', () => {
    expect(css).toContain('white-space:nowrap')
    expect(css).toContain('overflow-x:clip')
  })

  it('uses slashed-zero tabular figures for mono/code', () => {
    expect(css).toContain('slashed-zero')
  })

  it('uses svh for full-height screens', () => {
    expect(css).toContain('100svh')
  })

  it('has a visible keyboard focus ring', () => {
    expect(css).toMatch(/:focus-visible\{outline:3px/)
  })

  it('floors small text at 12px tokens', () => {
    expect(css).toContain('--fs-2xs:12px')
    expect(css).toContain('--fs-3xs:12px')
  })

  it('defines previously-undefined semantic variables in the same hue family', () => {
    expect(css).toContain('--risk-red:var(--rust)')
    expect(css).toContain('--muted-2:var(--sand)')
  })

  it('tints coloured-button shadows and eases the hero gradient', () => {
    expect(css).toContain('--shadow-clay')
    expect(css).toContain('--fade-sage:linear-gradient')
  })

  it('provides avatar-stack, highlight and hanging-quote utilities', () => {
    expect(css).toContain('.avatar-stack')
    expect(css).toContain('hanging-punctuation')
    expect(css).toMatch(/mark,\.highlight/)
  })

  it('verdict states pair colour with words (healthy/moderate/harmful classes)', () => {
    expect(css).toContain('.result-verdict--healthy')
    expect(css).toContain('.result-verdict--harmful')
  })

  it('motion is continuous, not stepped below 24fps', () => {
    expect(tailwind).not.toContain('steps(')
  })
})
