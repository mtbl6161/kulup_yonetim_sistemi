import { beforeAll, describe, expect, it, vi } from 'vitest'

// Sunucu katmanı: sahte veritabanıyla anahtar üretimi ve çözme yetkisi
vi.mock('server-only', () => ({}))
const anahtarlar: { okul_id: number; surum: number; sarili_dek: string }[] = []
vi.mock('./apiAuth', () => ({
  adminClient: () => ({
    from: () => {
      const f: Record<string, unknown> = {}
      const kosul: Record<string, unknown> = {}
      Object.assign(f, {
        select: () => f,
        eq: (k: string, v: unknown) => { kosul[k] = v; return f },
        order: () => f,
        limit: () => f,
        insert: async (s: { okul_id: number; surum: number; sarili_dek: string }) => {
          if (anahtarlar.some(a => a.okul_id === s.okul_id && a.surum === s.surum)) return { error: { code: '23505', message: 'var' } }
          anahtarlar.push(s); return { error: null }
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve({
          data: anahtarlar.filter(a => a.okul_id === kosul.okul_id && (kosul.surum == null || a.surum === kosul.surum)).sort((a, b) => b.surum - a.surum),
          error: null,
        }).then(ok),
      })
      return f
    },
  }),
}))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc: async (_: string, a: { p_okul_id: number }) => ({ data: a.p_okul_id === 2 }) }),
}))

let m: typeof import('./kisiselVeri.server')
beforeAll(async () => {
  process.env.KISISEL_VERI_ANAHTARI = Buffer.alloc(32, 3).toString('base64')
  m = await import('./kisiselVeri.server')
})

const okulKullanicisi = (okulId: number) => ({ user: { id: 'u' }, rol: 'admin', okulId })

describe('kişisel veri sunucu katmanı', () => {
  it('okula ilk yazışta anahtar üretir, şifreler ve kendi okulu için çözer', async () => {
    const [s] = await m.satirlariSifrele(1, 'ogrenciler', [{ ad: 'ELİF', tc: '12345678901', sinif: '1-A' }])
    expect(anahtarlar.filter(a => a.okul_id === 1)).toHaveLength(1)
    expect(String(s.ad)).toMatch(/^enc:v1:1:1:ogrenciler\.ad:/)
    expect(s.tc_bidx).toBeTruthy()
    expect(s.sinif).toBe('1-A')
    const { sonuc } = await m.cozDegerler(okulKullanicisi(1), 't', [s.ad as string, s.tc as string])
    expect(sonuc).toEqual(['ELİF', '12345678901'])
  })

  it('başka okulun kullanıcısı ve süper yönetici çözemez', async () => {
    const [s] = await m.satirlariSifrele(1, 'personel', [{ ad: 'AHMET' }])
    expect((await m.cozDegerler(okulKullanicisi(7), 't', [s.ad as string])).sonuc).toEqual([null])
    expect((await m.cozDegerler({ user: { id: 's' }, rol: 'super_admin', okulId: null }, 't', [s.ad as string])).sonuc).toEqual([null])
  })

  it('denetçi yalnızca denetlediği okulun verisini çözer', async () => {
    const [a] = await m.satirlariSifrele(2, 'personel', [{ ad: 'DENETLENEN' }])
    const [b] = await m.satirlariSifrele(1, 'personel', [{ ad: 'DIŞARIDA' }])
    const denetci = { user: { id: 'd' }, rol: 'denetim_yetkilisi', okulId: null }
    expect((await m.cozDegerler(denetci, 't', [a.ad as string, b.ad as string])).sonuc).toEqual(['DENETLENEN', null])
  })

  it('personel T.C. indeksi okullar arası aynı (il içi kontrol), öğrencininki okula özgü', async () => {
    const [p1] = await m.satirlariSifrele(1, 'personel', [{ tc: '11111111110' }])
    const [p2] = await m.satirlariSifrele(2, 'personel', [{ tc: '11111111110' }])
    expect(p1.tc_bidx).toBe(p2.tc_bidx)
    const [o1] = await m.satirlariSifrele(1, 'ogrenciler', [{ tc: '11111111110' }])
    const [o2] = await m.satirlariSifrele(2, 'ogrenciler', [{ tc: '11111111110' }])
    expect(o1.tc_bidx).not.toBe(o2.tc_bidx)
    expect(await m.tcIndeksleri(1, 'ogrenciler', ['11111111110'])).toEqual([o1.tc_bidx])
  })
})
