import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { adminClient } from '@/lib/apiAuth'
import { serverError } from '@/lib/api-error'
import { DESTEK_EPOSTA } from '@/lib/destek'
import { epostaGonder, htmlKacis } from '@/lib/eposta'
import { bugunkuHatirlatma, hatirlatmaPostasi, type HatirlatmaOkulu } from '@/lib/hatirlatma'

export const maxDuration = 60

/** Vercel, zamanlanmış isteğe CRON_SECRET'ı Authorization başlığında ekler. Tanımlı değilse görev kapalıdır. */
function yetkili(request: NextRequest) {
  const gizli = process.env.CRON_SECRET
  if (!gizli) return false
  const gelen = Buffer.from(request.headers.get('authorization') || '')
  const beklenen = Buffer.from(`Bearer ${gizli}`)
  return gelen.length === beklenen.length && timingSafeEqual(gelen, beklenen)
}

// Günde bir kez (vercel.json → crons): başlamamış ve denemesi bitmek üzere olan okullara hatırlatma
export async function GET(request: NextRequest) {
  if (!yetkili(request)) return NextResponse.json({ error: 'Yetkisiz' }, { status: 401 })
  const db = adminClient()
  const bugun = new Date()

  const { data: okullar, error } = await db.from('okullar').select('id, ad, odeme_durumu, lisans_bitis, created_at').eq('odeme_durumu', 'deneme')
  if (error) return serverError(error, 'hatirlatma-liste')

  let gonderilen = 0, hatali = 0
  for (const okul of (okullar || []) as HatirlatmaOkulu[]) {
    const tur = bugunkuHatirlatma(okul, bugun)
    if (!tur) continue
    try {
      if (tur === 'baslamadi') {
        const [ogr, per] = await Promise.all(['ogrenciler', 'personel'].map(t => db.from(t).select('id', { count: 'exact', head: true }).eq('okul_id', okul.id)))
        if (ogr.error || per.error) throw ogr.error || per.error
        if ((ogr.count || 0) + (per.count || 0) > 0) continue
      }
      const { data: profil } = await db.from('profiller').select('id').eq('okul_id', okul.id).eq('rol', 'admin').limit(1).maybeSingle()
      if (!profil) continue
      const { data: { user } } = await db.auth.admin.getUserById(profil.id)
      if (!user?.email || !user.email_confirmed_at) continue

      const girisUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.klup360.com'}/login`
      await epostaGonder({
        to: user.email, replyTo: DESTEK_EPOSTA, ...hatirlatmaPostasi(tur, htmlKacis(okul.ad), girisUrl),
        tekrarAnahtari: `hatirlatma-${tur}-${okul.id}`,
      })
      gonderilen++
    } catch (e) {
      hatali++
      console.error('[hatirlatma]', okul.id, tur, e instanceof Error ? e.message : e)
    }
  }
  return NextResponse.json({ ok: true, gonderilen, hatali })
}
