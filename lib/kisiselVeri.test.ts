import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ayristir, coz, dekAc, dekSar, kekOku, korIndeks, okulIndeksAnahtari, sifrele, tcNormal, yeniDek, KAPSAM,
} from './kisiselVeriKripto'
import { SIFRELI_KOLONLAR, KILITLI, kisiselVeriBelleginiTemizle, sifreliIstemci } from './kisiselVeriIstemci'

const kek = Buffer.alloc(32, 7)
const dek = yeniDek()

describe('kişisel veri şifreleme çekirdeği', () => {
  it('şifreler ve çözer; değer her seferinde farklı görünür', () => {
    const a = sifrele(dek, 5, 1, 'ogrenciler', 'ad', 'ÇAĞLA')
    const b = sifrele(dek, 5, 1, 'ogrenciler', 'ad', 'ÇAĞLA')
    expect(a).not.toBe(b)
    expect(a.startsWith('enc:v1:5:1:ogrenciler.ad:')).toBe(true)
    expect(a).not.toContain('ÇAĞLA')
    expect(coz(dek, ayristir(a)!)).toBe('ÇAĞLA')
  })
  it('başka okula ya da kolona taşınan değeri çözmez', () => {
    const v = sifrele(dek, 5, 1, 'ogrenciler', 'tc', '12345678901')
    const baska = v.replace('enc:v1:5:', 'enc:v1:6:')
    expect(() => coz(dek, ayristir(baska)!)).toThrow()
    const kolon = v.replace('ogrenciler.tc', 'ogrenciler.ad')
    expect(() => coz(dek, ayristir(kolon)!)).toThrow()
  })
  it('bozulmuş değeri ve yanlış anahtarı reddeder', () => {
    const v = sifrele(dek, 5, 1, 'personel', 'iban', 'TR000000000000000000000000')
    const b = ayristir(v)!
    expect(() => coz(yeniDek(), b)).toThrow()
    const govde = Buffer.from(b.govde, 'base64url'); govde[14] ^= 1
    expect(() => coz(dek, { ...b, govde: govde.toString('base64url') })).toThrow()
  })
  it('okul anahtarını ana anahtarla sarar; başka okul olarak açılamaz', () => {
    const s = dekSar(kek, dek, 5, 1)
    expect(dekAc(kek, s, 5, 1).equals(dek)).toBe(true)
    expect(() => dekAc(kek, s, 6, 1)).toThrow()
    expect(() => dekAc(Buffer.alloc(32, 8), s, 5, 1)).toThrow()
  })
  it('T.C. kör indeksi kararlı, boşluklara duyarsız; geçersiz T.C. için yok', () => {
    const k = okulIndeksAnahtari(dek)
    expect(korIndeks(k, '123 456 789 01')).toBe(korIndeks(k, '12345678901'))
    expect(korIndeks(k, '12345678901')).not.toBe(korIndeks(okulIndeksAnahtari(yeniDek()), '12345678901'))
    expect(korIndeks(k, '1234')).toBeNull()
    expect(tcNormal(' 12345678901 ')).toBe('12345678901')
  })
  it('ana anahtar 32 bayt olmalı', () => {
    expect(kekOku(undefined)).toBeNull()
    expect(() => kekOku(Buffer.alloc(16).toString('base64'))).toThrow()
    expect(kekOku(kek.toString('base64'))!.equals(kek)).toBe(true)
  })
  it('tarayıcıdaki kolon listesi sunucudakiyle aynı', () => {
    expect(Object.fromEntries(Object.entries(KAPSAM).map(([t, k]) => [t, [...k.kolonlar]]))).toEqual(
      Object.fromEntries(Object.entries(SIFRELI_KOLONLAR).map(([t, k]) => [t, [...k]])))
  })
})

// ── Tarayıcı katmanı: sahte Supabase istemcisi ve sahte /api/kisisel-veri ──
const OKUL = 9
const idx = okulIndeksAnahtari(dek)
function sahteSunucu(izinliOkul = OKUL) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const g = JSON.parse(String(init.body))
    const j = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })
    if (g.islem === 'durum') return j({ acik: true })
    if (g.islem === 'coz') return j({ sonuc: g.degerler.map((v: string) => { const b = ayristir(v); return b && b.okulId === izinliOkul ? coz(dek, b) : null }) })
    if (g.islem === 'indeks') return j({ acik: true, indeksler: g.tcler.map((t: string) => korIndeks(idx, t)) })
    if (g.islem === 'sifrele') {
      return j({ acik: true, satirlar: g.satirlar.map((s: Record<string, string>) => {
        const y: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(s)) {
          if (k === 'tc') y.tc_bidx = korIndeks(idx, v)
          y[k] = typeof v === 'string' && v ? sifrele(dek, OKUL, 1, g.tablo, k, v) : v
        }
        return y
      }) })
    }
    return new Response('{}', { status: 400 })
  })
}

function sahteIstemci(veri: unknown) {
  const cagrilar: [string, unknown[]][] = []
  const builder: Record<string, unknown> = {}
  for (const ad of ['select', 'insert', 'update', 'upsert', 'eq', 'neq', 'in', 'order', 'single', 'limit', 'range']) {
    builder[ad] = (...a: unknown[]) => { cagrilar.push([ad, a]); return builder }
  }
  builder.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: veri, error: null }).then(ok)
  const istemci = {
    from: (t: string) => { cagrilar.push(['from', [t]]); return builder },
    rpc: () => builder,
    auth: { getSession: async () => ({ data: { session: { access_token: 'x' } } }) },
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- sahte zincir: her yöntem kendini döner
  return { istemci: sifreliIstemci(istemci) as unknown as { from: (t: string) => any }, cagrilar }
}

describe('şifreli Supabase istemcisi', () => {
  afterEach(() => { vi.unstubAllGlobals(); kisiselVeriBelleginiTemizle() })

  it('yazarken şifreli kolonları şifreler ve T.C. kör indeksini ekler; diğer alanlara dokunmaz', async () => {
    vi.stubGlobal('fetch', sahteSunucu())
    const { istemci, cagrilar } = sahteIstemci(null)
    await istemci.from('ogrenciler').insert({ ad: 'ALİ', soyad: 'VELİ', tc: '12345678901', sinif: '2-A', okul_id: OKUL })
    const yuk = cagrilar.find(c => c[0] === 'insert')![1][0] as Record<string, string>
    expect(yuk.ad.startsWith('enc:v1:')).toBe(true)
    expect(yuk.tc.startsWith('enc:v1:')).toBe(true)
    expect(yuk.tc_bidx).toBe(korIndeks(idx, '12345678901'))
    expect(yuk.sinif).toBe('2-A')
  })

  it('okurken gömülü nesneler dahil çözer; yetkisiz değerde kilit gösterir', async () => {
    vi.stubGlobal('fetch', sahteSunucu())
    const veri = [{ id: 1, tutar: 5, ogrenciler: { ad: sifrele(dek, OKUL, 1, 'ogrenciler', 'ad', 'AYŞE'), soyad: sifrele(dek, 3, 1, 'ogrenciler', 'soyad', 'X') } }]
    const { istemci } = sahteIstemci(veri)
    const { data } = await istemci.from('tahsilat').select('*, ogrenciler(ad, soyad)')
    expect(data).toEqual([{ id: 1, tutar: 5, ogrenciler: { ad: 'AYŞE', soyad: KILITLI } }])
  })

  it('şifreli kolona göre sıralamayı tarayıcıda Türkçe kurala göre yapar', async () => {
    vi.stubGlobal('fetch', sahteSunucu())
    const s = (ad: string) => ({ ad: sifrele(dek, OKUL, 1, 'personel', 'ad', ad) })
    const { istemci, cagrilar } = sahteIstemci([s('ZEYNEP'), s('ÇAĞRI'), s('CEM'), s('ÖMER')])
    const { data } = await istemci.from('personel').select('*').order('ad')
    expect(cagrilar.some(c => c[0] === 'order')).toBe(false)
    expect((data as { ad: string }[]).map(x => x.ad)).toEqual(['CEM', 'ÇAĞRI', 'ÖMER', 'ZEYNEP'])
  })

  it('T.C. ile aramayı kör indekse çevirir', async () => {
    vi.stubGlobal('fetch', sahteSunucu())
    const { istemci, cagrilar } = sahteIstemci([])
    await istemci.from('ogrenciler').select('id').eq('tc', '12345678901')
    expect(cagrilar.find(c => c[0] === 'eq')![1]).toEqual(['tc_bidx', korIndeks(idx, '12345678901')])
  })

  it('şifreli kolonda veritabanı filtresini hata olarak döndürür (sessizce yanlış sonuç vermez)', async () => {
    vi.stubGlobal('fetch', sahteSunucu())
    const { istemci } = sahteIstemci([])
    const { data, error } = await istemci.from('ogrenciler').select('id').eq('ad', 'ALİ') as unknown as { data: unknown; error: { message: string } }
    expect(data).toBeNull()
    expect(error.message).toContain('ogrenciler.ad')
  })

  it('şifreleme kapalıysa her şey olduğu gibi gider', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ acik: false }), { status: 200 })))
    const { istemci, cagrilar } = sahteIstemci([{ ad: 'B' }, { ad: 'A' }])
    await istemci.from('ogrenciler').insert({ ad: 'ALİ' })
    expect((cagrilar.find(c => c[0] === 'insert')![1][0] as { ad: string }).ad).toBe('ALİ')
  })

  it('aynı anda gelen okumaları tek çözme isteğinde toplar; düz okumada "durum" sorulmaz', async () => {
    const sunucu = sahteSunucu()
    vi.stubGlobal('fetch', sunucu)
    const a = sahteIstemci([{ ad: sifrele(dek, OKUL, 1, 'ogrenciler', 'ad', 'ALİ') }])
    const b = sahteIstemci([{ ogretmen: sifrele(dek, OKUL, 1, 'siniflar', 'ogretmen', 'AYŞE HOCA') }])
    const [x, y] = await Promise.all([a.istemci.from('ogrenciler').select('*').order('soyad'), b.istemci.from('siniflar').select('*')])
    expect(x.data[0].ad).toBe('ALİ')
    expect(y.data[0].ogretmen).toBe('AYŞE HOCA')
    const islemler = sunucu.mock.calls.map(c => JSON.parse(String((c[1] as RequestInit).body)).islem)
    expect(islemler).toEqual(['coz'])
  })

  it('daha önce çözülmüş değerleri ikinci okumada da çözülmüş verir (sunucuya yeniden sormadan)', async () => {
    const sunucu = sahteSunucu()
    vi.stubGlobal('fetch', sunucu)
    const v = sifrele(dek, OKUL, 1, 'siniflar', 'ogretmen', 'AYŞE HOCA')
    const ilk = await sahteIstemci([{ ogretmen: v }]).istemci.from('siniflar').select('*')
    const ikinci = await sahteIstemci([{ ogretmen: v }]).istemci.from('siniflar').select('*')
    expect(ilk.data[0].ogretmen).toBe('AYŞE HOCA')
    expect(ikinci.data[0].ogretmen).toBe('AYŞE HOCA')
    expect(sunucu.mock.calls).toHaveLength(1)
  })
})

