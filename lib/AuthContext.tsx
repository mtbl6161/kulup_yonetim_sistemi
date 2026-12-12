'use client'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { User, Session } from '@supabase/supabase-js'
import { useRouter, usePathname } from 'next/navigation'
import { Profil, Okul, Il } from './types'
import { tarayicidaDemoMu, demoCikisAdresi } from './demo/mod'

interface AuthContextType {
  user: User | null
  session: Session | null
  profil: Profil | null
  okul: Okul | null
  il: Il | null
  loading: boolean
  /** Tanıtımdaki "Demoyu deneyin" ile açılan, verisi yalnızca tarayıcıda duran demo okul */
  demo: boolean
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [okul, setOkul] = useState<Okul | null>(null)
  const [il, setIl] = useState<Il | null>(null)
  const [loading, setLoading] = useState(true)
  // Aynı kullanıcı için profil/okul sorgularını tekrarlamamak için (getSession + onAuthStateChange + token yenileme)
  const yuklenenUid = useRef<string | null>(null)
  const router = useRouter()
  const pathname = usePathname()

  // Kurgusal demo kullanıcısı; değer yalnızca tarayıcıda oluşan oturumdan okunur (SSR'de false)
  const demo = user?.app_metadata?.demo === true

  // Realtime listener for school updates (demoda gerçek zamanlı bağlantı açılmaz)
  useEffect(() => {
    if (!okul?.id || tarayicidaDemoMu()) return
    const channel = supabase
      .channel(`okul_status_${okul.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'okullar', filter: `id=eq.${okul.id}` },
        (payload) => {
          setOkul(payload.new as Okul)
        }
      )
      .subscribe()

    return () => { channel.unsubscribe() }
  }, [okul?.id])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) loadProfile(session.user.id)
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) loadProfile(session.user.id)
      else {
        yuklenenUid.current = null
        setProfil(null)
        setOkul(null)
        setIl(null)
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // Lisans ve Ödeme Durumu Kontrolü — admin kullanıcılar için
  useEffect(() => {
    if (loading || !user || !profil) return
    if (profil.rol === 'super_admin' || profil.rol === 'denetim_yetkilisi') return

    const publicPages = ['/login', '/signup', '/reset-password']
    if (publicPages.includes(pathname)) return

    if (!okul) return

    const lisansBitisTarihi = okul.lisans_bitis ? new Date(okul.lisans_bitis) : null
    const bugun = new Date()
    
    // 1. İzin Verilen Durumlar
    const denemeSuresiVar = okul.odeme_durumu === 'deneme' && lisansBitisTarihi && lisansBitisTarihi > bugun
    const abonelikAktif = okul.odeme_durumu === 'aktif' && (!lisansBitisTarihi || lisansBitisTarihi > bugun)

    if (denemeSuresiVar || abonelikAktif) {
      // Aktif aboneliği olanların da ödeme/yenileme sayfasını görmesine izin ver (erken yenileme vb. için)
      return 
    }

    // 2. Kısıtlanan Durumlar
    const kilitli = ['borclu', 'kapali', 'pasif'].includes(okul.odeme_durumu || '')
    const suresiDolmus = lisansBitisTarihi ? lisansBitisTarihi < bugun : false

    const isPaymentPage = ['/odeme-yap', '/abonelik-yenile'].includes(pathname)

    if (kilitli || suresiDolmus) {
      if (isPaymentPage) return // Zaten doğru yerdeler
      const dahahaOnceAktifti = okul.lisans_bitis != null
      router.replace(dahahaOnceAktifti ? '/abonelik-yenile' : '/odeme-yap')
    } else {
      // Lisans geçerliyse ama ödeme sayfasındaysa dışarı at
      if (isPaymentPage) {
        router.replace('/')
      }
    }
  }, [user, profil, okul, loading, pathname, router])

  async function loadProfile(uid: string, zorla = false) {
    if (!zorla && yuklenenUid.current === uid) return
    yuklenenUid.current = uid
    try {
      // Profil, okul ve il tek sorguda (veritabanı uzak bölgede; her ayrı istek yüzlerce ms bekletir)
      const birlesik = await supabase.from('profiller').select('*, okullar(*), iller(*)').eq('id', uid).single()
      const { data: hamProfil, error: pErr } = birlesik.error && birlesik.error.code !== 'PGRST116'
        ? await supabase.from('profiller').select('*').eq('id', uid).single() // ilişki tanımlı değilse eski yol
        : birlesik

      if (pErr || !hamProfil) {
        yuklenenUid.current = null
        setLoading(false)
        return
      }
      const tek = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null
      const { okullar: gomuluOkul, iller: gomuluIl, ...pData } = hamProfil as Profil & { okullar?: Okul | Okul[] | null; iller?: Il | Il[] | null }
      setProfil(pData as Profil)

      // Son giriş yalnızca ilk yüklemede yazılır (yenilemede ve token tazelemede değil)
      if (!zorla) {
        supabase
          .from('profiller')
          .update({ son_giris: new Date().toISOString() })
          .eq('id', uid)
          .then(({ error }) => {
            if (error) console.error('Son giriş güncelleme hatası:', error)
          })
      }

      if (pData?.rol === 'denetim_yetkilisi' && pData?.il_id) {
        // Denetim yetkilisi: il bilgisi (gömülü gelmediyse ayrıca)
        setIl(tek(gomuluIl) ?? (await supabase.from('iller').select('*').eq('id', pData.il_id).single()).data)
      } else if (pData?.okul_id) {
        // Admin: okul bilgisi (gömülü gelmediyse ayrıca)
        setOkul(tek(gomuluOkul) ?? (await supabase.from('okullar').select('*').eq('id', pData.okul_id).single()).data)
      }
    } catch (err) {
      console.error('Profil yükleme hatası:', err)
    } finally {
      setLoading(false)
    }
  }

  const refresh = async () => {
    if (user) await loadProfile(user.id, true)
  }

  const signOut = async () => {
    if (tarayicidaDemoMu()) {
      // Demodan çıkış: çerez sunucuda silinir, bellekteki örnek veri sayfa değişince kendiliğinden yok olur
      window.location.assign(new URL(demoCikisAdresi('/tanitim'), window.location.origin))
      return
    }
    await supabase.auth.signOut()
    // Tam yeniden yükleme: çıkıştan sonra bellekte hiçbir kurum verisi kalmasın
    window.location.assign(new URL('/login', window.location.origin))
  }

  return (
    <AuthContext.Provider value={{ user, session, profil, okul, il, loading, demo, signOut, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

