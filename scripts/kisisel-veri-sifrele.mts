// Mevcut kişisel verileri şifreleyen (ya da geri açan) tek seferlik doldurma betiği.
// Okul okul çalışır, yalnızca henüz şifrelenmemiş değerleri işler; yarıda kalırsa yeniden çalıştırılabilir.
//
// Gerekli ortam değişkenleri (.env.local'dan da okunur):
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, KISISEL_VERI_ANAHTARI (Vercel'deki ile AYNI olmalı)
//
// Kullanım (proje klasöründe):
//   npm run kisisel-veri → yalnızca sayar, hiçbir şey yazmaz
//   npm run kisisel-veri:uygula → şifreler
//   npm run kisisel-veri:kontrol → düz metin kalan alan var mı
//   npm run kisisel-veri:geri-al → şifreyi çözüp düz metne döndürür
//   --okul 12 → yalnızca bir okul (doğrudan node ile: node --experimental-strip-types scripts/kisisel-veri-sifrele.mts --uygula --okul 12)
// Not: Windows PowerShell 5.1 "npm run x -- --arg" yazımındaki -- işaretini yutar; bu yüzden her işlemin ayrı npm komutu var.
import { existsSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import {
  KAPSAM, ayristir, coz, dekAc, dekSar, genelIndeksAnahtari, kekOku, korIndeks, okulIndeksAnahtari, sifrele, sifreliMi, yeniDek,
} from '../lib/kisiselVeriKripto.ts'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const arg = process.argv.slice(2)
const UYGULA = arg.includes('--uygula')
const KONTROL = arg.includes('--kontrol')
const GERI_AL = arg.includes('--geri-al')
const tekOkul = arg.includes('--okul') ? Number(arg[arg.indexOf('--okul') + 1]) : null

const kek = kekOku(process.env.KISISEL_VERI_ANAHTARI)
if (!kek) {
  console.error("KISISEL_VERI_ANAHTARI tanımlı değil. Vercel'dekiyle aynı anahtarı yalnızca bu oturum için verin (dosyaya yazmayın):\n  PowerShell:  $env:KISISEL_VERI_ANAHTARI = Read-Host 'Anahtar'\n  Bash:        read -rs KISISEL_VERI_ANAHTARI && export KISISEL_VERI_ANAHTARI")
  process.exit(1)
}
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) { console.error('Supabase adresi / service role anahtarı tanımlı değil.'); process.exit(1) }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const genelIdx = genelIndeksAnahtari(kek)

type Satir = Record<string, unknown> & { id: number }

async function okulDek(okulId: number, olustur: boolean) {
  const oku = async () => (await db.from('okul_anahtarlari').select('surum, sarili_dek').eq('okul_id', okulId).order('surum', { ascending: false })).data ?? []
  let satirlar = await oku()
  if (!satirlar.length) {
    if (!olustur) return null
    const { error } = await db.from('okul_anahtarlari').insert({ okul_id: okulId, surum: 1, sarili_dek: dekSar(kek!, yeniDek(), okulId, 1) })
    if (error && error.code !== '23505') throw new Error(`Okul ${okulId} anahtarı oluşturulamadı: ${error.message}`)
    satirlar = await oku()
  }
  const surumler = new Map<number, Buffer>(satirlar.map(s => [s.surum as number, dekAc(kek!, s.sarili_dek as string, okulId, s.surum as number)]))
  const son = satirlar[0].surum as number
  return { surum: son, dek: surumler.get(son)!, surumler }
}

// Veritabanında bulunmayan kolonlar (ör. kurulumda hiç açılmamış personel.sgk_no) bir kez öğrenilip atlanır
const eksikKolonlar = new Map<string, Set<string>>()
const mevcutKolonlar = (tablo: string, kolonlar: readonly string[]) => kolonlar.filter(k => !eksikKolonlar.get(tablo)?.has(k))

async function hepsi(tablo: string, kolonlar: string[], okulId: number): Promise<Satir[]> {
  const tum: Satir[] = []
  for (let bas = 0; ; ) {
    const secilen = mevcutKolonlar(tablo, kolonlar)
    const { data, error } = await db.from(tablo).select(['id', ...secilen].join(', ')).eq('okul_id', okulId).order('id').range(bas, bas + 999)
    if (error) {
      const eksik = /column [\w.]*?\.?(\w+) does not exist/.exec(error.message)?.[1]
      if (eksik && secilen.includes(eksik)) {
        if (!eksikKolonlar.has(tablo)) eksikKolonlar.set(tablo, new Set())
        eksikKolonlar.get(tablo)!.add(eksik)
        console.log(`  · ${tablo}.${eksik} veritabanında yok, atlanıyor`)
        continue
      }
      throw new Error(`${tablo}: ${error.message}`)
    }
    tum.push(...((data ?? []) as unknown as Satir[]))
    if (!data || data.length < 1000) return tum
    bas += 1000
  }
}

async function main() {
  let okulSorgu = db.from('okullar').select('id, ad').order('id')
  if (tekOkul) okulSorgu = okulSorgu.eq('id', tekOkul)
  const { data: okullar, error } = await okulSorgu
  if (error) throw new Error(`Okullar okunamadı: ${error.message}`)
  console.log(`${okullar!.length} okul · ${KONTROL ? 'KONTROL' : GERI_AL ? 'GERİ AL' : 'ŞİFRELE'} · ${UYGULA ? 'YAZILIYOR' : 'deneme (yazılmıyor; yazmak için --uygula)'}`)

  let toplamDegisen = 0, toplamDuz = 0, hatalar = 0
  for (const okul of okullar!) {
    const okulId = okul.id as number
    const anahtar = await okulDek(okulId, !KONTROL && !GERI_AL && UYGULA)
    const okulIdx = anahtar ? okulIndeksAnahtari(anahtar.dek) : null
    let okulDegisen = 0
    for (const [tablo, kapsam] of Object.entries(KAPSAM)) {
      const kolonlar = [...kapsam.kolonlar, ...(kapsam.tc ? ['tc_bidx'] : [])]
      let satirlar: Satir[]
      try { satirlar = await hepsi(tablo, kolonlar, okulId) } catch (e) { console.warn(`  ! ${(e as Error).message}`); continue }
      for (const s of satirlar) {
        const y: Record<string, unknown> = {}
        for (const k of mevcutKolonlar(tablo, kapsam.kolonlar)) {
          const v = s[k]
          if (typeof v !== 'string' || v === '') continue
          if (KONTROL) { if (!sifreliMi(v)) toplamDuz++; continue }
          if (GERI_AL) {
            const b = ayristir(v)
            if (!b || !anahtar) continue
            const dek = anahtar.surumler.get(b.surum)
            if (!dek || b.okulId !== okulId) { hatalar++; continue }
            y[k] = coz(dek, b)
          } else if (!sifreliMi(v)) {
            y[k] = anahtar ? sifrele(anahtar.dek, okulId, anahtar.surum, tablo, k, v) : '(şifrelenecek)'
          }
        }
        if (kapsam.tc && !KONTROL) {
          if (GERI_AL) { if (s.tc_bidx != null) y.tc_bidx = null }
          else if (s.tc_bidx == null && typeof s.tc === 'string' && s.tc) {
            const duzTc = sifreliMi(s.tc) ? (anahtar ? coz(anahtar.surumler.get(ayristir(s.tc)!.surum)!, ayristir(s.tc)!) : null) : s.tc
            const idx = kapsam.tc === 'genel' ? genelIdx : okulIdx
            if (idx && duzTc) y.tc_bidx = korIndeks(idx, duzTc)
          }
        }
        if (!Object.keys(y).length) continue
        okulDegisen++
        if (UYGULA) {
          const { error: e } = await db.from(tablo).update(y).eq('id', s.id)
          if (e) { hatalar++; console.warn(`  ! ${tablo} #${s.id}: ${e.message}`) }
        }
      }
    }
    toplamDegisen += okulDegisen
    if (okulDegisen) console.log(`  okul ${okulId}: ${okulDegisen} satır ${UYGULA ? 'güncellendi' : 'güncellenecek'}`)
  }
  if (KONTROL) console.log(toplamDuz ? `✗ ${toplamDuz} alan hâlâ düz metin.` : '✓ Düz metin kişisel veri kalmadı. Şimdi supabase/migration_kisisel_veri_sifreleme_tamamla.sql çalıştırılabilir.')
  else console.log(`Toplam ${toplamDegisen} satır${UYGULA ? '' : ' (deneme)'}${hatalar ? ` · ${hatalar} hata` : ''}.`)
  if (hatalar) process.exit(2)
}

main().catch(e => { console.error('Hata:', e instanceof Error ? e.message : e); process.exit(1) })
