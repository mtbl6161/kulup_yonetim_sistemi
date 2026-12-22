import { describe, expect, it } from 'vitest'
import { bugunkuHatirlatma, hatirlatmaPostasi } from './hatirlatma'

const bugun = new Date('2027-01-10T07:30:00Z')
const okul = { id: 1, ad: 'X', odeme_durumu: 'deneme', lisans_bitis: '2027-01-23T10:00:00Z', created_at: '2027-01-08T20:00:00Z' }

describe('hatırlatma seçimi', () => {
  it('kayıttan 2 gün sonra ve bitişe 3 gün kala, yalnızca o gün', () => {
    expect(bugunkuHatirlatma(okul, bugun)).toBe('baslamadi')
    expect(bugunkuHatirlatma(okul, new Date('2027-01-11T07:00:00Z'))).toBeNull()
    expect(bugunkuHatirlatma(okul, new Date('2027-01-20T08:00:00Z'))).toBe('bitiyor')
    expect(bugunkuHatirlatma(okul, new Date('2027-01-21T07:00:00Z'))).toBeNull()
  })
  it('abone olan ya da süresi çoktan dolmuş okula gitmez', () => {
    expect(bugunkuHatirlatma({ ...okul, odeme_durumu: 'aktif' }, bugun)).toBeNull()
    expect(bugunkuHatirlatma({ ...okul, created_at: '2026-09-01T00:00:00Z', lisans_bitis: '2026-11-03T00:00:00Z' }, bugun)).toBeNull()
  })
  it('posta okul adını ve giriş bağlantısını taşır', () => {
    const p = hatirlatmaPostasi('bitiyor', 'Örnek Okulu', 'https://x/login')
    expect(p.html).toContain('Örnek Okulu')
    expect(p.html).toContain('https://x/login')
  })
})
