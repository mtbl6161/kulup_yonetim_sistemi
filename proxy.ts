import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { DEMO_CEREZ } from '@/lib/demo/mod'

export async function proxy(request: NextRequest) {
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    return response
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() { return request.cookies.getAll() },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        )
      },
    },
  })

  const { pathname } = request.nextUrl

  if (pathname.startsWith('/_next') || pathname.includes('.') || pathname.startsWith('/api')) {
    return response
  }

  if (request.method === 'POST') {
    return response
  }

  // DEMO: /demo ve /demo/cikis çerezi yazan/silen rotalardır, oturum gerektirmez
  if (pathname === '/demo' || pathname.startsWith('/demo/')) {
    return response
  }

  // DEMO MODU: veri tarayıcı belleğindeki örnek okuldan gelir; sunucu veritabanına (bakım ve lisans
  // sorguları dahil) hiç gidilmez. Panel sayfaları istemci bileşenidir, çerez tek başına hiçbir veriye erişim açmaz.
  if (request.cookies.get(DEMO_CEREZ)?.value === '1') {
    // Giriş/kayıt sayfaları gerçek hesapla çalışır: demo çerezi silinip aynı sayfa demo dışı yüklenir
    if (pathname === '/login' || pathname === '/signup' || pathname === '/reset-password') {
      const temiz = NextResponse.redirect(request.nextUrl)
      temiz.cookies.set(DEMO_CEREZ, '', { path: '/', maxAge: 0 })
      return temiz
    }
    const demodaKapali = pathname.startsWith('/yonetim') || pathname.startsWith('/denetim')
      || pathname === '/kurulum' || pathname === '/odeme-yap' || pathname === '/abonelik-yenile'
    if (demodaKapali) return NextResponse.redirect(new URL('/', request.url))
    return response
  }

  try {
    const { data: { user } } = await supabase.auth.getUser()
    const isAuthPage     = pathname === '/login' || pathname === '/signup'
    const isPaymentPage  = pathname === '/odeme-yap' || pathname === '/abonelik-yenile'
    const isKurulumPage  = pathname === '/kurulum'
    const isPublicPage   = isAuthPage
                        || pathname === '/reset-password'
                        || pathname === '/bakim'
                        || pathname.startsWith('/tanitim')
                        || pathname === '/fiyatlandirma'
                        || pathname === '/ek-ders-hesaplama'
                        || pathname === '/cocuk-kulubu-bordro-hesaplama'
                        || pathname === '/cocuk-kulubu-aidat-hesaplama'
                        || pathname === '/cocuk-kulubu-butce-tablosu'
                        || pathname === '/gelir-vergisi-dilimleri-2026'
                        || pathname.startsWith('/rehber')
                        || pathname.startsWith('/opengraph-image')
                        || isPaymentPage

    // Veritabanı uzak bölgede: her istek yüzlerce ms. Bakım ayarı ile profil + okul (lisans) aynı anda istenir;
    // okul, profille tek sorguda (gömülü) gelir. Eskiden bu dört istek art arda bekleniyordu.
    const bakimGerekli = !isPublicPage && pathname !== '/favicon.ico'
    const profilGerekli = !!user && pathname !== '/reset-password' && !isPaymentPage && !isKurulumPage
    type OkulLisans = { odeme_durumu: string | null; lisans_bitis: string | null }
    type ProfilLisans = { rol: string | null; okul_id: number | null; okullar?: OkulLisans | OkulLisans[] | null }
    const profilGetir = async (): Promise<ProfilLisans | null> => {
      if (!user) return null
      const birlesik = await supabase.from('profiller').select('rol, okul_id, okullar(odeme_durumu, lisans_bitis)').eq('id', user.id).maybeSingle()
      if (!birlesik.error) return birlesik.data as ProfilLisans | null
      // Veritabanında profiller → okullar ilişkisi tanımlı değilse eski yoldan
      const { data } = await supabase.from('profiller').select('rol, okul_id').eq('id', user.id).maybeSingle()
      if (!data?.okul_id) return data
      const { data: o } = await supabase.from('okullar').select('odeme_durumu, lisans_bitis').eq('id', data.okul_id).maybeSingle()
      return { ...data, okullar: o }
    }
    const [bakimSonuc, profilSonuc] = await Promise.all([
      bakimGerekli ? supabase.from('sistem_ayarlari').select('deger').eq('anahtar', 'bakim_modu').maybeSingle() : Promise.resolve({ data: null }),
      (bakimGerekli || profilGerekli) ? profilGetir() : Promise.resolve(null),
    ])
    const profilLisans = profilSonuc

    // 1. BAKIM MODU KONTROLÜ
    if (bakimGerekli && (bakimSonuc.data as { deger?: { aktif?: boolean } } | null)?.deger?.aktif === true) {
      if (profilLisans?.rol !== 'super_admin') {
        return NextResponse.redirect(new URL('/bakim', request.url))
      }
    }

    // 2. GİRİŞ YAPMAMIŞ → LOGIN
    if (!user && !isPublicPage) {
      if (pathname === '/') {
        return NextResponse.redirect(new URL('/tanitim', request.url))
      }
      return NextResponse.redirect(new URL('/login', request.url))
    }

    // 3. GİRİŞ YAPMIŞ + AUTH SAYFASINDA → ANA SAYFA
    if (user && isAuthPage) {
      return NextResponse.redirect(new URL('/', request.url))
    }

    // 4. ROL & LİSANS KONTROLÜ
    if (profilGerekli) {
      const profil = profilLisans

      // Auth hesabı var ama profil/okul kaydı yarım kalmış → deneme kurulumunu tamamlat
      if (!profil) {
        return NextResponse.redirect(new URL('/kurulum', request.url))
      }

      const rol = profil?.rol

      if (rol === 'super_admin' && !pathname.startsWith('/yonetim')) {
        return NextResponse.redirect(new URL('/yonetim', request.url))
      }
      if (rol !== 'super_admin' && pathname.startsWith('/yonetim')) {
        return NextResponse.redirect(new URL('/', request.url))
      }

      if (rol === 'denetim_yetkilisi' && !pathname.startsWith('/denetim')) {
        return NextResponse.redirect(new URL('/denetim', request.url))
      }
      if (rol !== 'denetim_yetkilisi' && pathname.startsWith('/denetim')) {
        return NextResponse.redirect(new URL('/', request.url))
      }

      if (rol !== 'super_admin' && rol !== 'denetim_yetkilisi') {
        const okulId = profil?.okul_id
        if (!okulId) return NextResponse.redirect(new URL('/odeme-yap', request.url))

        const okul = Array.isArray(profil.okullar) ? profil.okullar[0] : profil.okullar

        const isDeneme = okul?.odeme_durumu === 'deneme' &&
                         okul?.lisans_bitis != null &&
                         new Date(okul.lisans_bitis) > new Date()

        const isAktif = okul?.odeme_durumu === 'aktif' &&
                        okul?.lisans_bitis != null &&
                        new Date(okul.lisans_bitis) > new Date()

        const lisansGecerli = isDeneme || isAktif

        if (!lisansGecerli) {
          const dahahaOnceAktifti = okul?.lisans_bitis != null
          if (isPaymentPage) return response
          return NextResponse.redirect(new URL(
            dahahaOnceAktifti ? '/abonelik-yenile' : '/odeme-yap',
            request.url
          ))
        }
      }
    }
  } catch (e) {
    console.error('[Proxy Error]:', e)
  }

  return response
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
}
