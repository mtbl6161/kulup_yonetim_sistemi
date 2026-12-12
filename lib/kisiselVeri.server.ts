import 'server-only'
// Kişisel veri şifreleme — sunucu katmanı: okul anahtarlarını yönetir, yetkiyi denetler, şifreler ve çözer.
// Ana anahtar (KISISEL_VERI_ANAHTARI) yalnızca burada okunur; hiçbir yanıtta ya da günlükte yer almaz.
import { createClient } from '@supabase/supabase-js'
import { adminClient, type Cagiran } from './apiAuth'
import {
  KAPSAM, ayristir, coz, dekAc, dekSar, genelIndeksAnahtari, kekOku, korIndeks, okulIndeksAnahtari, sifrele, sifreliKolonMu, yeniDek,
} from './kisiselVeriKripto'

// Yalnızca bulunan anahtar önbelleğe alınır: değişken sonradan tanımlanırsa (ör. .env.local değişti) yeniden okunur
let kekOnbellek: Buffer | null = null
export function kek(): Buffer | null {
  kekOnbellek ??= kekOku(process.env.KISISEL_VERI_ANAHTARI)
  return kekOnbellek
}
export const sifrelemeAcik = () => !!kek()

// Açılmış okul anahtarları kısa süre bellekte tutulur (sunucusuz örnek ömrü kadar)
const DEK_OMRU = 10 * 60 * 1000
const dekOnbellek = new Map<string, { dek: Buffer; zaman: number }>() // "okul:sürüm"
const sonSurum = new Map<number, { surum: number; zaman: number }>()
const taze = (z: number) => Date.now() - z < DEK_OMRU

/** Okulun veri anahtarı: sürüm verilirse o sürüm, verilmezse en yenisi (yoksa ve olustur ise üretilir) */
async function dekGetir(okulId: number, surum: number | null, olustur: boolean): Promise<{ dek: Buffer; surum: number } | null> {
  const k = kek()
  if (!k) throw new Error('Şifreleme anahtarı tanımlı değil')
  const s0 = surum ?? (sonSurum.get(okulId) && taze(sonSurum.get(okulId)!.zaman) ? sonSurum.get(okulId)!.surum : null)
  if (s0 != null) {
    const o = dekOnbellek.get(`${okulId}:${s0}`)
    if (o && taze(o.zaman)) return { dek: o.dek, surum: s0 }
  }

  const admin = adminClient()
  const oku = async () => {
    let q = admin.from('okul_anahtarlari').select('surum, sarili_dek').eq('okul_id', okulId)
    q = surum != null ? q.eq('surum', surum) : q.order('surum', { ascending: false }).limit(1)
    const { data, error } = await q
    if (error) throw new Error('Okul anahtarı okunamadı: ' + error.message)
    return data?.[0] as { surum: number; sarili_dek: string } | undefined
  }
  let satir = await oku()
  if (!satir) {
    if (!olustur || surum != null) return null
    const { error } = await admin.from('okul_anahtarlari').insert({ okul_id: okulId, surum: 1, sarili_dek: dekSar(k, yeniDek(), okulId, 1) })
    // Aynı anda başka bir istek oluşturduysa onunki kullanılır
    if (error && error.code !== '23505') throw new Error('Okul anahtarı oluşturulamadı: ' + error.message)
    satir = await oku()
    if (!satir) throw new Error('Okul anahtarı oluşturulamadı')
  }
  const dek = dekAc(k, satir.sarili_dek, okulId, satir.surum)
  dekOnbellek.set(`${okulId}:${satir.surum}`, { dek, zaman: Date.now() })
  if (surum == null) sonSurum.set(okulId, { surum: satir.surum, zaman: Date.now() })
  return { dek, surum: satir.surum }
}

/** Çağıran bu okulun verisini çözebilir mi? Okul kullanıcısı kendi okulunu, denetçi denetlediği okulları. Süper yönetici çözemez. */
async function yetkiDenetleyici(cagiran: Cagiran, token: string) {
  const sonuc = new Map<number, boolean>()
  let denetciIstemci: ReturnType<typeof createClient> | null = null
  return async (okulId: number) => {
    if (sonuc.has(okulId)) return sonuc.get(okulId)!
    let izin = false
    if (cagiran.rol === 'super_admin') izin = false
    else if (cagiran.rol === 'denetim_yetkilisi') {
      denetciIstemci ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
      })
      const { data } = await denetciIstemci.rpc('denetim_okulu_mu', { p_okul_id: okulId } as never)
      izin = data === true
    } else izin = cagiran.okulId != null && cagiran.okulId === okulId
    sonuc.set(okulId, izin)
    return izin
  }
}

/** Şifreli değerleri çözer. Yetkisiz ya da bozuk değer için null döner (istemci kilit simgesi gösterir). */
export async function cozDegerler(cagiran: Cagiran, token: string, degerler: string[]): Promise<{ sonuc: (string | null)[]; okullar: Set<number> }> {
  const izinli = await yetkiDenetleyici(cagiran, token)
  const okullar = new Set<number>()
  const sonuc: (string | null)[] = []
  for (const v of degerler) {
    const b = typeof v === 'string' ? ayristir(v) : null
    if (!b || !sifreliKolonMu(b.tablo, b.kolon) || !(await izinli(b.okulId))) { sonuc.push(null); continue }
    try {
      const a = await dekGetir(b.okulId, b.surum, false)
      sonuc.push(a ? coz(a.dek, b) : null)
      if (a) okullar.add(b.okulId)
    } catch {
      sonuc.push(null)
    }
  }
  return { sonuc, okullar }
}

export type Satir = Record<string, unknown>

/** Yazılacak satırların şifreli kolonlarını şifreler; T.C. varsa kör indeksini (tc_bidx) ekler. Okul, çağıranın okuludur. */
export async function satirlariSifrele(okulId: number, tablo: string, satirlar: Satir[]): Promise<Satir[]> {
  const kapsam = KAPSAM[tablo]
  if (!kapsam) throw new Error('Bu tablo şifreleme kapsamında değil')
  const a = await dekGetir(okulId, null, true)
  if (!a) throw new Error('Okul anahtarı yok')
  const idx = kapsam.tc === 'genel' ? genelIndeksAnahtari(kek()!) : okulIndeksAnahtari(a.dek)
  return satirlar.map(s => {
    const y: Satir = { ...s }
    for (const kolon of kapsam.kolonlar) {
      if (!(kolon in s)) continue
      const v = s[kolon]
      if (kolon === 'tc' && kapsam.tc) y.tc_bidx = korIndeks(idx, v)
      if (typeof v === 'string' && v !== '' && !v.startsWith('enc:')) y[kolon] = sifrele(a.dek, okulId, a.surum, tablo, kolon, v)
    }
    return y
  })
}

/** "Bu T.C. kayıtlı mı?" aramaları için kör indeksler (öğrencide çağıranın okulu, personelde platform geneli anahtar) */
export async function tcIndeksleri(okulId: number | null, tablo: string, tcler: unknown[]): Promise<(string | null)[]> {
  const kapsam = KAPSAM[tablo]
  if (!kapsam?.tc) throw new Error('Bu tabloda T.C. indeksi yok')
  if (kapsam.tc === 'genel') { const k = genelIndeksAnahtari(kek()!); return tcler.map(t => korIndeks(k, t)) }
  if (okulId == null) throw new Error('Okul bilgisi yok')
  const a = await dekGetir(okulId, null, true)
  const k = okulIndeksAnahtari(a!.dek)
  return tcler.map(t => korIndeks(k, t))
}
