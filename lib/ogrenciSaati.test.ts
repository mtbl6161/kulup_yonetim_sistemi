import { describe, expect, it } from 'vitest'
import { ESKI_SAAT_KOLONU, OZEL_SAAT_KOLONU, ozelSaatOku } from './ogrenciSaati'

describe('Excel aylık ders saati', () => {
  it('boş ve sıfır: ayarlardan hesaplanır', () => {
    expect(ozelSaatOku({})).toEqual({})
    expect(ozelSaatOku({ [OZEL_SAAT_KOLONU]: '0' })).toEqual({})
  })
  it('aylık toplamı kabul eder', () => {
    expect(ozelSaatOku({ [OZEL_SAAT_KOLONU]: '44' })).toEqual({ saat: 44 })
    expect(ozelSaatOku({ [ESKI_SAAT_KOLONU]: '44' })).toEqual({ saat: 44 })
  })
  it('günlük saat yazılmışsa satırı durdurur', () => {
    expect(ozelSaatOku({ [ESKI_SAAT_KOLONU]: '2' }).hata).toContain('günlük saate benziyor')
    expect(ozelSaatOku({ [OZEL_SAAT_KOLONU]: 'iki' }).hata).toContain('sayı olmalı')
  })
})
