// Kişisel verilerin şifrelenmesi / çözülmesi. Tarayıcı Supabase'den şifreli satırları RLS ile çeker,
// şifreli alanları burada çözdürür; yazmadan önce de burada şifreletir. Ayrıntı: docs/kisisel-veri-sifreleme.md
import { createHash } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { cagiraniGetir, type Cagiran } from '@/lib/apiAuth'
import { rateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit.server'
import { cozDegerler, satirlariSifrele, sifrelemeAcik, tcIndeksleri, type Satir } from '@/lib/kisiselVeri.server'
import { KAPSAM } from '@/lib/kisiselVeriKripto'

const MAKS_DEGER = 20000
// Oturum → kullanıcı ve rol, aynı sunucu örneğinde kısa süre bellekte tutulur. Her çözme isteğinde Supabase'e
// iki ayrı istek (oturum doğrulama + profil) gitmesin diye. Süre kısa: rol değişikliği en geç bu kadar gecikir.
const CAGIRAN_OMRU = 60 * 1000
const cagiranOnbellek = new Map<string, { c: Cagiran; zaman: number }>()
async function cagiranGetir(request: NextRequest, token: string): Promise<Cagiran | null> {
  const anahtar = createHash('sha256').update(token).digest('base64url')
  const o = cagiranOnbellek.get(anahtar)
  if (o && Date.now() - o.zaman < CAGIRAN_OMRU) return o.c
  const c = await cagiraniGetir(request)
  if (c) {
    if (cagiranOnbellek.size > 1000) cagiranOnbellek.clear()
    cagiranOnbellek.set(anahtar, { c, zaman: Date.now() })
  }
  return c
}

const yanit = (govde: unknown, status = 200) => NextResponse.json(govde, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: NextRequest) {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '')
  if (!token) return yanit({ error: 'Yetkisiz' }, 401)
  // Kimlik, oran sınırı ve gövde birbirini beklemeden aynı anda hazırlanır
  const [cagiran, sinir, govde] = await Promise.all([
    cagiranGetir(request, token),
    rateLimit(`kisisel-veri:${createHash('sha256').update(token).digest('base64url').slice(0, 24)}`, 600, 60 * 1000),
    request.json().catch(() => null) as Promise<{ islem?: string; degerler?: unknown; tablo?: unknown; satirlar?: unknown; tcler?: unknown } | null>,
  ])
  if (!cagiran) return yanit({ error: 'Yetkisiz' }, 401)
  if (!sinir.allowed) return yanit({ error: 'Çok fazla istek; biraz sonra tekrar deneyin.' }, 429)
  if (!govde) return yanit({ error: 'Geçersiz istek' }, 400)

  try {
    switch (govde.islem) {
      case 'durum':
        return yanit({ acik: sifrelemeAcik() })

      case 'coz': {
        const degerler = govde.degerler
        if (!Array.isArray(degerler) || degerler.length > MAKS_DEGER) return yanit({ error: 'Geçersiz istek' }, 400)
        if (!sifrelemeAcik()) return yanit({ error: 'Şifreleme anahtarı sunucuda tanımlı değil.' }, 503)
        const { sonuc, okullar } = await cozDegerler(cagiran, token, degerler as string[])
        // Denetçinin başka okulların verisini açması günlüğe yazılır (değerler yazılmaz)
        if (cagiran.rol === 'denetim_yetkilisi' && okullar.size) {
          for (const okulId of okullar) {
            await logAudit({ islem: 'coz', tablo: 'kisisel_veri', okul_id: okulId, kullanici_id: cagiran.user.id, aciklama: `Denetçi kişisel verileri görüntüledi (${degerler.length} alan)` })
          }
        }
        return yanit({ sonuc })
      }

      case 'sifrele': {
        const tablo = String(govde.tablo || '')
        const satirlar = govde.satirlar
        if (!KAPSAM[tablo] || !Array.isArray(satirlar) || satirlar.length > 5000) return yanit({ error: 'Geçersiz istek' }, 400)
        if (!sifrelemeAcik()) return yanit({ acik: false })
        // Yalnızca okul kullanıcıları kendi okulları için yazar; denetçi ve süper yönetici öğrenci/personel yazmaz
        if (cagiran.okulId == null || cagiran.rol === 'super_admin' || cagiran.rol === 'denetim_yetkilisi') return yanit({ error: 'Bu işlem için okul hesabıyla giriş yapmalısınız.' }, 403)
        return yanit({ acik: true, satirlar: await satirlariSifrele(cagiran.okulId, tablo, satirlar as Satir[]) })
      }

      case 'indeks': {
        const tablo = String(govde.tablo || '')
        const tcler = govde.tcler
        if (!KAPSAM[tablo]?.tc || !Array.isArray(tcler) || tcler.length > 5000) return yanit({ error: 'Geçersiz istek' }, 400)
        if (!sifrelemeAcik()) return yanit({ acik: false })
        if (KAPSAM[tablo].tc === 'okul' && cagiran.okulId == null) return yanit({ error: 'Okul bilgisi yok' }, 403)
        return yanit({ acik: true, indeksler: await tcIndeksleri(cagiran.okulId, tablo, tcler) })
      }

      default:
        return yanit({ error: 'Bilinmeyen işlem' }, 400)
    }
  } catch (e) {
    // İstek gövdesi ya da çözülmüş değer günlüğe yazılmaz
    console.error('[kisisel-veri]', govde.islem, e instanceof Error ? e.message : 'hata')
    return yanit({ error: 'Kişisel veri işlemi yapılamadı.' }, 500)
  }
}
