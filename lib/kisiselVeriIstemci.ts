// Kişisel veri şifrelemesinin tarayıcı tarafı: Supabase istemcisini sarar, sayfalar değişmeden çalışır.
//   • Okuma: sonuçtaki her "enc:v1:" değeri (gömülü select'ler ve RPC'ler dahil) /api/kisisel-veri ile toplu çözülür.
//   • Yazma: insert / update / upsert yükündeki şifreli kolonlar yazılmadan önce sunucuda şifrelenir, T.C. için tc_bidx eklenir.
//   • Filtre: şifreli kolonda .eq/.neq/.in('tc', …) kör indekse (tc_bidx) çevrilir; şifreli kolona göre .order
//     sorgudan çıkarılıp çözmeden sonra tarayıcıda (Türkçe sıralamayla) uygulanır.
// Sunucuda anahtar tanımlı değilse (şifreleme kapalı) her şey eskisi gibi düz metin çalışır.
// Çözülmüş değerler yalnızca bu sekmenin belleğinde tutulur; localStorage'a yazılmaz.

// Kapsam sunucudakiyle aynı olmalı (lib/kisiselVeriKripto.ts → KAPSAM); o dosya node:crypto kullandığı için buraya import edilmez
export const SIFRELI_KOLONLAR: Record<string, readonly string[]> = {
  ogrenciler: ['ad', 'soyad', 'tc', 'anne_adi', 'anne_tel', 'anne_tc', 'anne_meslek', 'baba_adi', 'baba_tel', 'baba_tc', 'baba_meslek',
    'veli_ad', 'veli_eposta', 'ucretsiz_nedeni', 'ogretmen'],
  personel: ['ad', 'tc', 'iban', 'email', 'sgk_no'],
  siniflar: ['ogretmen'],
  tahsilat: ['aciklama'],
  tahsilat_kayitlari: ['aciklama'],
  tahsilat_taksit_planlari: ['aciklama'],
  isletme_defteri: ['aciklama'],
  hesap_hareketleri: ['aciklama'],
  giderler: ['aciklama'],
}
const TC_INDEKSLI = new Set(['ogrenciler', 'personel'])
const ONEK = 'enc:v1:'
/** Yetkisi olmayan ya da çözülemeyen alanlarda gösterilen değer */
export const KILITLI = '🔒'

type Satir = Record<string, unknown>
type Cagri = [string | symbol, unknown[]]
type Oturum = () => Promise<string | null>

let durumSozu: Promise<boolean> | null = null
const cozulmus = new Map<string, string>()

async function api<T>(oturum: Oturum, govde: unknown): Promise<T> {
  const token = await oturum()
  if (!token) throw new Error('Oturum yok')
  const r = await fetch('/api/kisisel-veri', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(govde),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || 'Kişisel veri işlemi yapılamadı')
  return j as T
}

/** Sunucuda şifreleme açık mı? (anahtar tanımlı mı) — oturum başına bir kez sorulur */
function acikMi(oturum: Oturum): Promise<boolean> {
  durumSozu ??= api<{ acik: boolean }>(oturum, { islem: 'durum' }).then(j => j.acik).catch(() => { durumSozu = null; return false })
  return durumSozu
}

/** Çıkışta çözülmüş değerleri bellekten siler */
export function kisiselVeriBelleginiTemizle() { cozulmus.clear(); durumSozu = null }

// ── Çözme ────────────────────────────────────────────────────────
function topla(v: unknown, hedef: Set<string>) {
  if (typeof v === 'string') { if (v.startsWith(ONEK)) hedef.add(v); return }
  if (Array.isArray(v)) { for (const x of v) topla(x, hedef); return }
  if (v && typeof v === 'object') for (const x of Object.values(v)) topla(x, hedef)
}
function yerlestir(v: unknown): unknown {
  if (typeof v === 'string') return v.startsWith(ONEK) ? (cozulmus.get(v) ?? KILITLI) : v
  if (Array.isArray(v)) return v.map(yerlestir)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, yerlestir(x)]))
  return v
}

// Aynı anda gelen çözme istekleri (ör. sayfanın Promise.all ile çektiği tablolar) tek API çağrısında toplanır
const TOPLAMA_SURESI = 8 // ms
let kuyruk = new Set<string>()
let kuyrukSozu: Promise<void> | null = null
const ucusta = new Map<string, Promise<void>>()

function cozdur(oturum: Oturum, degerler: string[]): Promise<void> {
  const beklenecek = new Set<Promise<void>>()
  const yeni: string[] = []
  for (const v of degerler) {
    if (cozulmus.has(v)) continue
    const u = ucusta.get(v)
    if (u) beklenecek.add(u); else yeni.push(v)
  }
  if (yeni.length) {
    for (const v of yeni) kuyruk.add(v)
    kuyrukSozu ??= new Promise<void>(r => setTimeout(r, TOPLAMA_SURESI)).then(async () => {
      const liste = [...kuyruk]
      kuyruk = new Set()
      kuyrukSozu = null
      for (let i = 0; i < liste.length; i += 5000) {
        const parca = liste.slice(i, i + 5000)
        try {
          const { sonuc } = await api<{ sonuc: (string | null)[] }>(oturum, { islem: 'coz', degerler: parca })
          parca.forEach((v, j) => { if (sonuc[j] != null) cozulmus.set(v, sonuc[j]!) })
        } catch (e) {
          // Çözülemeyen alan ekranda kilit olarak görünür; konsola uyarı yeter
          console.warn('[kisisel-veri] çözülemedi:', e instanceof Error ? e.message : e)
        }
      }
      for (const v of liste) ucusta.delete(v)
    })
    for (const v of yeni) ucusta.set(v, kuyrukSozu)
    beklenecek.add(kuyrukSozu)
  }
  return Promise.all(beklenecek).then(() => undefined)
}

/** Veri ağacındaki tüm şifreli değerleri çözer (gömülü nesneler dahil) */
export async function kvCoz<T>(oturum: Oturum, veri: T): Promise<T> {
  const istenen = new Set<string>()
  topla(veri, istenen)
  if (!istenen.size) return veri
  // Daha önce çözülmüş değerler sunucuya sorulmaz (cozdur süzer) ama yerine yine konur
  await cozdur(oturum, [...istenen])
  return yerlestir(veri) as T
}

// ── Şifreleme ────────────────────────────────────────────────────
async function yukuSifrele(oturum: Oturum, tablo: string, yuk: unknown): Promise<unknown> {
  const kolonlar = SIFRELI_KOLONLAR[tablo]
  const dizi = Array.isArray(yuk) ? (yuk as Satir[]) : [yuk as Satir]
  const gerekli = dizi.some(s => s && kolonlar.some(k => k in s && ((typeof s[k] === 'string' && s[k] !== '') || (k === 'tc' && TC_INDEKSLI.has(tablo)))))
  if (!gerekli) return yuk
  // Kilitli (çözülemeyen) değer geri yazılırsa veri bozulur: yazmayı durdur
  if (dizi.some(s => s && kolonlar.some(k => s[k] === KILITLI))) throw new Error('Çözülemeyen kişisel veri kaydedilemez. Sayfayı yenileyip tekrar deneyin.')
  // Yalnızca şifreli kolonlar sunucuya gider; diğer alanlar tarayıcıda kalır
  const parcalar = dizi.map(s => Object.fromEntries(kolonlar.filter(k => s && k in s).map(k => [k, s[k]])))
  const j = await api<{ acik: boolean; satirlar?: Satir[] }>(oturum, { islem: 'sifrele', tablo, satirlar: parcalar })
  if (!j.acik || !j.satirlar) return yuk
  const sonuc = dizi.map((s, i) => {
    const y = { ...s, ...j.satirlar![i] }
    // Yeni şifreli değerin çözülmüş hâli bellekte: hemen geri okunduğunda sunucuya sorulmaz
    for (const k of kolonlar) if (typeof y[k] === 'string' && (y[k] as string).startsWith(ONEK) && typeof s[k] === 'string') cozulmus.set(y[k] as string, s[k] as string)
    return y
  })
  return Array.isArray(yuk) ? sonuc : sonuc[0]
}

async function tcIndeks(oturum: Oturum, tablo: string, tcler: unknown[]): Promise<(string | null)[] | null> {
  const j = await api<{ acik: boolean; indeksler?: (string | null)[] }>(oturum, { islem: 'indeks', tablo, tcler })
  return j.acik ? j.indeksler! : null
}

// ── Supabase istemcisini saran vekil ─────────────────────────────
const YUK = new Set(['insert', 'update', 'upsert'])
// .is(kolon, null) ve .not(kolon, 'is', null) şifreli kolonda da doğru çalışır (boş değer şifrelenmez)
const FILTRE = new Set(['eq', 'neq', 'in', 'not', 'ilike', 'like', 'match', 'contains', 'textSearch', 'gt', 'gte', 'lt', 'lte'])

/** Sorgu zincirini kaydeder; await edildiğinde yükü şifreler, filtreleri çevirir, çalıştırır ve sonucu çözer */
function kayitliSorgu(gercekFrom: (t: string) => unknown, tablo: string, oturum: Oturum) {
  const cagrilar: Cagri[] = []
  let calisma: Promise<unknown> | null = null
  const calistir = () => (calisma ??= calistirIc().catch(e => ({
    data: null, count: null, status: 0, statusText: '',
    error: { message: e instanceof Error ? e.message : 'Kişisel veri işlemi yapılamadı', code: 'KISISEL_VERI', details: '', hint: '' },
  })))
  const calistirIc = async () => {
    const kolonlar = SIFRELI_KOLONLAR[tablo]
    if (!kolonlar) return calistirGercek(cagrilar, [])
    const sifreliFiltre = ([ad, arg]: Cagri) =>
      typeof ad === 'string' && FILTRE.has(ad) && typeof arg[0] === 'string' && kolonlar.includes(arg[0]) && !(ad === 'not' && arg[1] === 'is')
    // Sunucuya "şifreleme açık mı?" yalnızca yazma ya da şifreli kolonda filtre varsa sorulur; düz okumalar beklemez
    const acik = cagrilar.some(c => (typeof c[0] === 'string' && YUK.has(c[0])) || sifreliFiltre(c)) ? await acikMi(oturum) : false
    const sonradanSirala: { kolon: string; artan: boolean }[] = []
    const hazir: Cagri[] = []
    for (const [ad, arg] of cagrilar) {
      const kolon = typeof arg[0] === 'string' ? arg[0] : ''
      // Şifreli kolona göre sıralama her durumda tarayıcıda yapılır (düz metin veride de sonuç aynı)
      if (ad === 'order' && kolonlar.includes(kolon)) {
        sonradanSirala.push({ kolon, artan: (arg[1] as { ascending?: boolean } | undefined)?.ascending !== false })
        continue
      }
      if (!acik) { hazir.push([ad, arg]); continue }
      if (typeof ad === 'string' && YUK.has(ad)) { hazir.push([ad, [await yukuSifrele(oturum, tablo, arg[0]), ...arg.slice(1)]]); continue }
      if (sifreliFiltre([ad, arg])) {
        if (kolon === 'tc' && TC_INDEKSLI.has(tablo) && (ad === 'eq' || ad === 'neq' || ad === 'in')) {
          const degerler = ad === 'in' ? (arg[1] as unknown[]) : [arg[1]]
          const idx = await tcIndeks(oturum, tablo, degerler)
          if (idx) {
            const gecerli = idx.map(x => x ?? '-')
            hazir.push([ad, ['tc_bidx', ad === 'in' ? gecerli : gecerli[0]]])
            continue
          }
        }
        throw new Error(`Şifreli kolonda (${tablo}.${kolon}) veritabanında filtre yapılamaz; tarayıcıda süzün.`)
      }
      hazir.push([ad, arg])
    }
    return calistirGercek(hazir, sonradanSirala)
  }

  const calistirGercek = async (hazir: Cagri[], sonradanSirala: { kolon: string; artan: boolean }[]) => {
    let q = gercekFrom(tablo) as Record<string | symbol, (...a: unknown[]) => unknown>
    for (const [ad, arg] of hazir) q = (q[ad] as (...a: unknown[]) => typeof q).apply(q, arg)
    const sonuc = await (q as unknown as Promise<{ data: unknown; error: unknown }>)
    if (sonuc && sonuc.data != null) {
      let data = await kvCoz(oturum, sonuc.data)
      if (sonradanSirala.length && Array.isArray(data)) {
        data = [...data].sort((a, b) => {
          for (const { kolon, artan } of sonradanSirala) {
            const f = String((a as Satir)[kolon] ?? '').localeCompare(String((b as Satir)[kolon] ?? ''), 'tr')
            if (f) return artan ? f : -f
          }
          return 0
        })
      }
      return { ...sonuc, data }
    }
    return sonuc
  }

  const vekil: unknown = new Proxy({}, {
    get(_, ad) {
      if (ad === 'then') return (ok?: (v: unknown) => unknown, hata?: (e: unknown) => unknown) => calistir().then(ok, hata)
      if (ad === 'catch') return (hata: (e: unknown) => unknown) => calistir().catch(hata)
      if (ad === 'finally') return (f: () => void) => calistir().finally(f)
      return (...arg: unknown[]) => { cagrilar.push([ad, arg]); return vekil }
    },
  })
  return vekil
}

/** RPC gibi zincirlerin sonucunu çözen vekil */
function cozenVekil(gercek: unknown, oturum: Oturum): unknown {
  return new Proxy(gercek as object, {
    get(hedef, ad) {
      const v = Reflect.get(hedef, ad)
      if (ad === 'then') {
        return (ok?: (v: unknown) => unknown, hata?: (e: unknown) => unknown) =>
          (hedef as Promise<{ data: unknown }>).then(async s => (s && s.data != null ? { ...s, data: await kvCoz(oturum, s.data) } : s)).then(ok, hata)
      }
      if (typeof v !== 'function') return v
      return (...arg: unknown[]) => { const r = v.apply(hedef, arg); return r && typeof r === 'object' ? cozenVekil(r, oturum) : r }
    },
  })
}

interface Istemci {
  from: (t: string) => unknown
  rpc: (...a: unknown[]) => unknown
  auth: { getSession: () => Promise<{ data: { session: { access_token: string } | null } }> }
}

/** Supabase istemcisini kişisel veri şifrelemesiyle sarar */
export function sifreliIstemci<T>(istemci: T): T {
  const c = istemci as unknown as Istemci
  const oturum: Oturum = async () => (await c.auth.getSession()).data.session?.access_token ?? null
  const from = (t: string) => kayitliSorgu(tb => c.from(tb), t, oturum)
  const rpc = (...a: unknown[]) => cozenVekil(c.rpc(...a), oturum)
  return new Proxy(istemci as unknown as object, {
    get(hedef, ad) {
      if (ad === 'from') return from
      if (ad === 'rpc') return rpc
      const v = Reflect.get(hedef, ad)
      return typeof v === 'function' ? v.bind(hedef) : v
    },
  }) as T
}
