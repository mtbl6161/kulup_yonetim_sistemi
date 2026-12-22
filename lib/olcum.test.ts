import { describe, expect, it } from 'vitest'
import { olcumAdresi } from './olcum'

describe('ziyaret ölçümü', () => {
  it('herkese açık sayfayı parametresiz sayar', () => {
    expect(olcumAdresi('https://k.com/rehber/belgeler?e=a@b.c#x', false)).toBe('https://k.com/rehber/belgeler')
  })
  it('okul panelini saymaz, demo açılışını sayar', () => {
    for (const p of ['/', '/ogrenciler?id=5', '/personel', '/reset-password?code=1']) expect(olcumAdresi('https://k.com' + p, false)).toBeNull()
    expect(olcumAdresi('https://k.com/', true)).toBe('https://k.com/demo')
    expect(olcumAdresi('https://k.com/ogrenciler?id=5', true)).toBeNull()
  })
})
