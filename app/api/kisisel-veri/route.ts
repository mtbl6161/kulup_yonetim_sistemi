// Kişisel verilerin şifrelenmesi / çözülmesi. Tarayıcı Supabase'den şifreli satırları RLS ile çeker,
// şifreli alanları burada çözdürür; yazmadan önce de burada şifreletir. Ayrıntı: docs/kisisel-veri-sifreleme.md
import { NextResponse, type NextRequest } from 'next/server'
import { cagiraniGetir } from '@/lib/apiAuth'
import { rateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit.server'
import { cozDegerler, satirlariSifrele, sifrelemeAcik, tcIndeksleri, type Satir } from '@/lib/kisiselVeri.server'
import { KAPSAM } from '@/lib/kisiselVeriKripto'

const MAKS_DEGER = 20000
const yanit = (govde: unknown, status = 200) => NextResponse.json(govde, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: NextRequest) {
  const cagiran = await cagiraniGetir(request)
  if (!cagiran) return yanit({ error: 'Yetkisiz' }, 401)
  const token = request.headers.get('Authorization')!.replace('Bearer ', '')

  const { allowed } = await rateLimit(`kisisel-veri:${cagiran.user.id}`, 600, 60 * 1000)
  if (!allowed) return yanit({ error: 'Çok fazla istek; biraz sonra tekrar deneyin.' }, 429)

  let govde: { islem?: string; degerler?: unknown; tablo?: unknown; satirlar?: unknown; tcler?: unknown }
  try { govde = await request.json() } catch { return yanit({ error: 'Geçersiz istek' }, 400) }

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
