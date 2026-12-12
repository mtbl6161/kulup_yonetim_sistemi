// Kişisel verilerin alan bazlı şifrelenmesi — çekirdek (yalnızca sunucuda ve doldurma betiğinde çalışır).
// Tasarım: docs/kisisel-veri-sifreleme.md, seçenek (a).
//   • Ana anahtar (KEK) Supabase dışında: Vercel ortam değişkeni KISISEL_VERI_ANAHTARI (base64, 32 bayt).
//   • Her okulun rastgele veri anahtarı (DEK) KEK ile sarılı olarak okul_anahtarlari tablosunda durur.
//   • Alanlar AES-256-GCM ile şifrelenir; okul, tablo ve kolon AAD ile şifreli değere bağlanır
//     (başka okula ya da kolona kopyalanan değer çözülmez).
//   • T.C. için kör indeks (HMAC) tc_bidx kolonunda: benzersizlik ve "bu T.C. kayıtlı mı?" araması.
// Bu dosya 'server-only' içermez ki betik (scripts/) ve testler de kullanabilsin; tarayıcıya hiç import edilmez.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'

export const ONEK = 'enc:v1:'

/** Şifrelenen tablolar ve kolonlar. tc: T.C. kör indeksinin anahtarı ('okul' = okul içi, 'genel' = il içi çapraz kontrol için platform geneli). */
export const KAPSAM: Record<string, { kolonlar: readonly string[]; tc?: 'okul' | 'genel' }> = {
  ogrenciler: {
    kolonlar: ['ad', 'soyad', 'tc', 'anne_adi', 'anne_tel', 'anne_tc', 'anne_meslek', 'baba_adi', 'baba_tel', 'baba_tc', 'baba_meslek',
      'veli_ad', 'veli_eposta', 'ucretsiz_nedeni', 'ogretmen'],
    tc: 'okul',
  },
  personel: { kolonlar: ['ad', 'tc', 'iban', 'email', 'sgk_no'], tc: 'genel' },
  siniflar: { kolonlar: ['ogretmen'] },
  tahsilat: { kolonlar: ['aciklama'] },
  tahsilat_kayitlari: { kolonlar: ['aciklama'] },
  tahsilat_taksit_planlari: { kolonlar: ['aciklama'] },
  isletme_defteri: { kolonlar: ['aciklama'] },
  hesap_hareketleri: { kolonlar: ['aciklama'] },
  giderler: { kolonlar: ['aciklama'] },
}

export const sifreliKolonMu = (tablo: string, kolon: string) => !!KAPSAM[tablo]?.kolonlar.includes(kolon)
export const sifreliMi = (v: unknown): v is string => typeof v === 'string' && v.startsWith(ONEK)

const b64u = (b: Buffer) => b.toString('base64url')
const aad = (okulId: number, tablo: string, kolon: string) => Buffer.from(`klup360|v1|${okulId}|${tablo}|${kolon}`)

/** Ortam değişkenindeki ana anahtar; yoksa ya da bozuksa null (şifreleme kapalı) */
export function kekOku(deger: string | undefined): Buffer | null {
  if (!deger) return null
  const k = Buffer.from(deger.trim(), 'base64')
  if (k.length !== 32) throw new Error('KISISEL_VERI_ANAHTARI 32 baytlık base64 olmalı (openssl rand -base64 32).')
  return k
}

/** Yeni okul veri anahtarı */
export const yeniDek = () => randomBytes(32)

/** DEK'i KEK ile sarar (AES-256-GCM). Biçim: base64url(iv ‖ şifreli ‖ etiket) */
export function dekSar(kek: Buffer, dek: Buffer, okulId: number, surum: number): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', kek, iv)
  c.setAAD(Buffer.from(`klup360|dek|${okulId}|${surum}`))
  return b64u(Buffer.concat([iv, c.update(dek), c.final(), c.getAuthTag()]))
}

export function dekAc(kek: Buffer, sarili: string, okulId: number, surum: number): Buffer {
  const b = Buffer.from(sarili, 'base64url')
  const d = createDecipheriv('aes-256-gcm', kek, b.subarray(0, 12))
  d.setAAD(Buffer.from(`klup360|dek|${okulId}|${surum}`))
  d.setAuthTag(b.subarray(b.length - 16))
  return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()])
}

/**
 * Şifreli değer: enc:v1:<okul_id>:<dek_sürümü>:<tablo>.<kolon>:<base64url(iv ‖ şifreli ‖ etiket)>
 * Okul ve kolon açık yazılır (çözme isteğinin yetkisi okula göre denetlenir) ve AAD ile doğrulanır.
 */
export function sifrele(dek: Buffer, okulId: number, surum: number, tablo: string, kolon: string, duz: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', dek, iv)
  c.setAAD(aad(okulId, tablo, kolon))
  const govde = Buffer.concat([iv, c.update(duz, 'utf8'), c.final(), c.getAuthTag()])
  return `${ONEK}${okulId}:${surum}:${tablo}.${kolon}:${b64u(govde)}`
}

export interface SifreliBaslik { okulId: number; surum: number; tablo: string; kolon: string; govde: string }

export function ayristir(deger: string): SifreliBaslik | null {
  if (!sifreliMi(deger)) return null
  const p = deger.slice(ONEK.length).split(':')
  if (p.length !== 4) return null
  const [okul, surum, tk, govde] = p
  const nokta = tk.indexOf('.')
  const okulId = Number(okul), s = Number(surum)
  if (!Number.isInteger(okulId) || !Number.isInteger(s) || nokta < 1 || !govde) return null
  return { okulId, surum: s, tablo: tk.slice(0, nokta), kolon: tk.slice(nokta + 1), govde }
}

/** Çözer; anahtar, okul, tablo ya da kolon tutmazsa hata fırlatır */
export function coz(dek: Buffer, b: SifreliBaslik): string {
  const v = Buffer.from(b.govde, 'base64url')
  if (v.length < 28) throw new Error('Şifreli değer bozuk')
  const d = createDecipheriv('aes-256-gcm', dek, v.subarray(0, 12))
  d.setAAD(aad(b.okulId, b.tablo, b.kolon))
  d.setAuthTag(v.subarray(v.length - 16))
  return Buffer.concat([d.update(v.subarray(12, v.length - 16)), d.final()]).toString('utf8')
}

/** T.C. normalleştirme: boşluklar atılır; 11 rakam değilse indeks üretilmez */
export function tcNormal(tc: unknown): string | null {
  const t = String(tc ?? '').replace(/\s/g, '')
  return /^\d{11}$/.test(t) ? t : null
}

const hkdf = (anahtar: Buffer, bilgi: string) => Buffer.from(hkdfSync('sha256', anahtar, Buffer.alloc(0), Buffer.from(bilgi), 32))
/** Okul içi kör indeks anahtarı: okulun DEK'inden türetilir (okul silinince indeks de anlamsızlaşır) */
export const okulIndeksAnahtari = (dek: Buffer) => hkdf(dek, 'klup360-bidx-okul-v1')
/** Platform geneli kör indeks anahtarı (yalnızca personel T.C.'si, il içi "başka kulüpte de kayıtlı" kontrolü) */
export const genelIndeksAnahtari = (kek: Buffer) => hkdf(kek, 'klup360-bidx-genel-v1')

/** Kör indeks: HMAC-SHA256'nın ilk 16 baytı (base64url). T.C. geçersizse null. */
export function korIndeks(anahtar: Buffer, tc: unknown): string | null {
  const t = tcNormal(tc)
  return t ? b64u(createHmac('sha256', anahtar).update(t).digest().subarray(0, 16)) : null
}
