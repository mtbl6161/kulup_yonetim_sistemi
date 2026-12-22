import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import PublicShell from '@/components/public/PublicShell'
import { DENEME_GUN } from '@/lib/deneme'

// Kaynak: MEB mevzuat listesindeki güncel metin (31.07.2024 değişiklikleri işlenmiş).
// Yönerge değişirse madde özetlerini, KONTROL tarihini ve app/sitemap.ts'teki tarihi birlikte güncelleyin.
const RESMI_METIN = 'https://mevzuat.meb.gov.tr/dosyalar/1706.pdf'
const KONTROL = '22 Aralık 2026'

export const metadata: Metadata = {
  title: 'Çocuk Kulübü Yönetmeliği 2026 (Yönerge Son Hali) | Klüp360',
  description:
    'MEB Çocuk Kulüpleri Yönergesi’nin son hali, madde madde: kaç öğrenciyle açılır, ücret nasıl belirlenir, gelir yüzde kaç dağıtılır, hangi defterler tutulur?',
  alternates: { canonical: 'https://www.klup360.com/rehber/cocuk-kulubu-yonetmeligi' },
  openGraph: {
    title: 'Çocuk Kulübü Yönetmeliği 2026: Yönergenin son hali, madde madde',
    description: 'Açılış şartları, ücret sınırları, gelir dağılımı, defterler ve denetim.',
    url: 'https://www.klup360.com/rehber/cocuk-kulubu-yonetmeligi',
    siteName: 'Klüp360', locale: 'tr_TR', type: 'article',
    images: [{ url: '/logo.png', width: 512, height: 512, alt: 'Klüp360' }],
  },
}

const ICINDEKILER = [
  ['acilis', 'Açılış şartları ve öğrenci sayısı'],
  ['calisma', 'Çalışma saatleri'],
  ['ucret', 'Kulüp ücreti ve ücretsiz öğrenciler'],
  ['yonetim', 'Yönetim kurulu ve personel'],
  ['dagilim', 'Gelirin dağılımı'],
  ['defterler', 'Defterler ve dosyalar'],
  ['denetim', 'Denetim'],
  ['degisiklik', '2024 değişiklikleri'],
  ['sorular', 'Sık sorulan sorular'],
]

const DAGILIM: [string, string][] = [
  ['Öğretmen, usta öğretici ve koordinatör öğretmen', '%55'],
  ['Temel giderler (malzeme, beslenme, SGK primi, okulun diğer giderleri)', '%26'],
  ['Yönetim kurulu başkanı', '%7'],
  ['Yönetim kurulundaki müdür yardımcısı (yoksa yerine görevlendirilen öğretmen)', '%5'],
  ['Temizlik, bakım ve beslenme personeli', '%4'],
  ['Yazışma ve muhasebe personeli', '%2'],
  ['Denetim yetkilileri', '%1'],
]

const TAVAN: [string, string][] = [
  ['Resmî görevi bulunmayan öğretmen ve usta öğretici', '%400'],
  ['Resmî görevi bulunan öğretmen ve usta öğretici', '%300'],
  ['Yönetim kurulu başkanı, koordinatör öğretmen, denetim yetkilisi', '%275'],
  ['Yönetim kurulundaki müdür yardımcısı', '%250'],
  ['Yazışma, muhasebe, temizlik, bakım ve beslenme personeli', '%200'],
]

const SORULAR: [string, string][] = [
  ['Çocuk kulübü yönetmeliği mi, yönergesi mi?',
    'Doğru adı yönergedir: “Millî Eğitim Bakanlığı Okul Öncesi Eğitim ve İlköğretim Kurumları Çocuk Kulüpleri Yönergesi”. Halk arasında yönetmelik olarak da anılır; ikisiyle aynı metin kastedilir.'],
  ['Çocuk kulübü en az kaç öğrenciyle açılır?',
    'Kulüp için en az 10 çocuk gerekir. Bir gruptaki sayının okul öncesinde 20’yi, ilköğretimde 30’u geçmemesi esastır (madde 5).'],
  ['Kulüp ücretini kim belirler?',
    'Resmî okullarda çocuk kulübü yönetim kurulu, yönergedeki alt ve üst sınırlar içinde belirler. Özel okullarda ücreti okul yönetimi belirler (madde 14).'],
  ['Okul müdürü veya müdür yardımcısı kulüp öğretmeni olabilir mi?',
    'Hayır, okul yöneticileri kulüp öğretmeni olarak görevlendirilemez. Uygun öğretmen bulunamazsa müdür yardımcısı koordinatör öğretmen olabilir (madde 12).'],
  ['Kulüp ücretini ödemeyen velinin çocuğu ne olur?',
    'Ücret bir ay içinde yatırılmazsa çocuk sonraki ay etkinliklere alınmaz ve kulüple ilişiği kesilir (madde 14).'],
  ['Devamsızlıkta ücret iade edilir mi?',
    '7 günden uzun raporlu hastalık, doğal afet veya anne, baba ya da kardeşin ölümü gibi durumlarda gelinmeyen günlerin ücreti sonraki aya sayılır; sonraki ay ödeme yoksa iade edilir (madde 10).'],
]

function Cagri({ baslik, children }: { baslik: string; children: ReactNode }) {
  return (
    <aside style={{ margin: '32px 0', padding: '22px 24px', borderRadius: 14, background: 'var(--soluk)', border: '1px solid var(--cizgi)' }}>
      <p style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 700, color: 'var(--tx)' }}>{baslik}</p>
      <p style={{ margin: '0 0 16px' }}>{children}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {/* /demo bir sayfa değil yönlendirme: Link ön yüklemesi demo oturumu açmasın */}
        <a href="/demo" className="pub-btn pub-btn-primary" style={{ color: '#fff', textDecoration: 'none' }}>Demoyu deneyin</a>
        <Link href="/signup" className="pub-btn pub-btn-ghost" style={{ color: 'var(--tx)', textDecoration: 'none' }}>{DENEME_GUN} gün ücretsiz başlayın</Link>
      </div>
    </aside>
  )
}

function Oranlar({ baslik, sutun, satirlar }: { baslik: string; sutun: string; satirlar: [string, string][] }) {
  return (
    <table>
      <thead><tr><th scope="col">{baslik}</th><th scope="col">{sutun}</th></tr></thead>
      <tbody>{satirlar.map(([ad, oran]) => <tr key={ad}><td>{ad}</td><td><strong>{oran}</strong></td></tr>)}</tbody>
    </table>
  )
}

export default function Page() {
  return (
    <PublicShell>
      <section className="pub-hero">
        <div className="pub-container">
          <Link href="/rehber" className="pub-ust">Rehber ve araçlar</Link>
          <h1 className="pub-h1">Çocuk Kulübü Yönetmeliği 2026: Yönergenin Son Hali</h1>
          <p className="pub-lead">
            MEB Çocuk Kulüpleri Yönergesi’nin kulübü yürütenleri ilgilendiren hükümleri, madde numaralarıyla
            ve sade bir dille.
          </p>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 8 }}>
        <div className="pub-container">
          <div className="pub-prose">
            <p className="pub-prose-meta">
              Yürürlükteki metin, 31 Temmuz 2024 değişikliklerini içeren hâlidir. Son kontrol: {KONTROL}.
              Bu sayfa özettir; bağlayıcı olan{' '}
              <a href={RESMI_METIN} target="_blank" rel="noopener">MEB’in yayımladığı resmî metindir (PDF)</a>.
            </p>

            <h2>Kısaca</h2>
            <ul>
              <li>Kulüp <strong>en az 10 çocukla</strong>, il/ilçe millî eğitim müdürlüğünün onayıyla açılır.</li>
              <li>Günlük etkinlik <strong>2 ila 6 saattir</strong> ve en geç <strong>18.30</strong>’da biter.</li>
              <li>Saat ücreti, ders saati ücretinin <strong>1/6’sı ile 1/4’ü</strong> arasındadır; beslenme varsa 1/3’e çıkabilir.</li>
              <li>Gelirin <strong>%55’i öğretmenlere</strong>, <strong>%26’sı temel giderlere</strong> ayrılır.</li>
              <li>Kulüp <strong>her ay</strong> denetlenir ve denetim formu dosyalanır.</li>
            </ul>

            <nav aria-label="İçindekiler">
              <h2>İçindekiler</h2>
              <ul>{ICINDEKILER.map(([id, ad]) => <li key={id}><a href={`#${id}`}>{ad}</a></li>)}</ul>
            </nav>

            <h2>Çocuk kulübü nedir?</h2>
            <p>
              Çocuk kulübü, okul öncesi eğitim kurumları ile ilkokul ve ortaokullarda, ders saatleri dışında
              isteyen velilerin çocukları için açılan kulüptür. Sosyal, kültürel, sanatsal, sportif, akademik
              ve bilimsel etkinlikler yapılır. Katılım isteğe bağlı ve ücretlidir; veli kayda zorlanamaz
              (madde 4 ve 5).
            </p>

            <h2 id="acilis">Açılış şartları ve öğrenci sayısı (madde 5, 8, 9)</h2>
            <ul>
              <li>En az 10 çocuk, yeterli personel ve uygun fizikî ortam gerekir.</li>
              <li>Okul müdürlüğü teklif eder; il/ilçe millî eğitim müdürlüğü 7 iş günü içinde karara bağlar.</li>
              <li>Mevcudun okul öncesinde 20’yi, ilköğretimde 30’u geçmemesi esastır.</li>
              <li>Kayıt ve diğer işlemler e-Okul üzerinden yapılır; çocuğun e-Okul kaydı olmalıdır.</li>
              <li>Veliyle Çocuk Kulübü Sözleşmesi (EK-2) imzalanır.</li>
              <li>Öncelik okulun kendi öğrencilerindedir. Başvuru fazlaysa veliler huzurunda kura çekilir.</li>
            </ul>
            <p>
              Adım adım işlemler için <Link href="/rehber/cocuk-kulubu-acilis-sureci">açılış süreci rehberine</Link>,
              hazır dilekçe ve sözleşmeler için <Link href="/rehber/belgeler">belgeler sayfasına</Link> bakın.
            </p>

            <h2 id="calisma">Çalışma saatleri (madde 4 ve 6)</h2>
            <ul>
              <li>Bir etkinlik saati okul öncesinde kesintisiz 50, ilköğretimde 40 dakikadır.</li>
              <li>Günlük süre 2 saatten az, 6 saatten çok olamaz; etkinlik en geç 18.30’da biter.</li>
              <li>Aynı alanda günde en çok 2 etkinlik saati yapılır.</li>
              <li>Yarıyıl ve yaz tatilinde günde 10 etkinlik saatine kadar çıkılabilir.</li>
              <li>Resmî tatillerde kulüp çalışmaz. İlköğretimde hafta sonu etkinlik yapılabilir.</li>
            </ul>

            <h2 id="ucret">Kulüp ücreti ve ücretsiz öğrenciler (madde 6 ve 14)</h2>
            <p>
              Etkinlik saat ücretini yönetim kurulu belirler. Ölçü, gündüz öğretimi gösterge rakamı ile memur
              aylık katsayısının çarpımından bulunan ders saati ücretidir:
            </p>
            <ul>
              <li>En az: ders saati ücretinin 1/6’sı</li>
              <li>En çok: ders saati ücretinin 1/4’ü</li>
              <li>Beslenme hizmeti veriliyorsa en çok: 1/3’ü</li>
            </ul>
            <p>
              Aylık ücret, kulübün çalıştığı gün sayısına göre hesaplanıp veliye bildirilir. Veli ücreti her ay
              peşin olarak okul-aile birliği hesabı altındaki çocuk kulübü alt hesabına yatırır. Güncel sınırlar
              için <Link href="/ek-ders-hesaplama">saat ücreti hesaplama</Link>, aylık tutar için{' '}
              <Link href="/cocuk-kulubu-aidat-hesaplama">aidat hesaplama</Link> aracını kullanabilirsiniz.
            </p>
            <h3>Kimlerden ücret alınmaz, kimlere indirim yapılır?</h3>
            <ul>
              <li>Şehit, harp malulü ve muharip gazi çocuklarından ücret alınmaz.</li>
              <li>Kontenjanın 1/10’u kadar, yoksul ailelerin özel eğitim ihtiyacı olan çocuklarından ücret alınmaz.</li>
              <li>Yoksul ailelerin çocukları, kurul kararıyla ücretsiz veya indirimli yararlanabilir.</li>
              <li>Kardeşlerde, diğer çocuklar için en çok ücretin yarısı alınır; tutarı kurul belirler.</li>
            </ul>
            <p>Bu haklar için durumun belgelendirilmesi gerekir.</p>

            <Cagri baslik="Aidatı ve bordroyu her ay elle mi hesaplıyorsunuz?">
              Klüp360 yoklama, aidat, puantaj ve bordroyu tek yerde tutar. Örnek bir okulla inceleyebilir ya da
              kendi okulunuzla başlayabilirsiniz.
            </Cagri>

            <h2 id="yonetim">Yönetim kurulu ve personel (madde 11, 12, 13)</h2>
            <p>Yönetim kurulu okul müdürünün başkanlığında şu üyelerden oluşur:</p>
            <ul>
              <li>Bir müdür yardımcısı (yoksa müdürlüğün uygun gördüğü bir öğretmen)</li>
              <li>Kulüpte görevli bir öğretmen veya koordinatör öğretmen</li>
              <li>Çocuğu kulübe kayıtlı bir veli</li>
              <li>Okul-aile birliği başkanı veya muhasip üyesi</li>
            </ul>
            <p>
              Kurul; etkinlik alanlarını, kulüp ücretini ve personele ödenecek tutarları belirler, gelir ve
              giderin usulüne uygun kaydedilmesini sağlar.
            </p>
            <ul>
              <li>Okul yöneticileri kulüp öğretmeni olarak görevlendirilemez.</li>
              <li>Görevlendirmede etkinlikle ilgili alandan mezun olanlara öncelik verilir.</li>
              <li>Usta öğreticiler için bir koordinatör öğretmen görevlendirilir; usta öğretici sayısı üçü geçerse ikincisi eklenebilir.</li>
              <li>Muhasebe ve yazışma işlerini okulun memuru, yoksa sözleşmeli personel, o da yoksa müdür yardımcısı yürütür.</li>
            </ul>

            <h2 id="dagilim">Gelirin dağılımı (madde 16)</h2>
            <Oranlar baslik="Pay" sutun="Oran" satirlar={DAGILIM} />
            <p>
              Öğretmen payı, girilen etkinlik saatine göre paylaştırılır. Dağılımı kendi rakamlarınızla görmek
              için <Link href="/cocuk-kulubu-butce-tablosu">bütçe tablosu aracını</Link> kullanabilirsiniz.
            </p>
            <h3>Aylık ödemelerin üst sınırı</h3>
            <p>
              Aylık brüt ödeme, ek gösterge dâhil en yüksek devlet memuru brüt aylığının aşağıdaki oranlarını
              geçemez. Artan tutar temel giderlere aktarılır.
            </p>
            <Oranlar baslik="Görev" sutun="En çok" satirlar={TAVAN} />
            <p>
              Personel ödemeleri bordro düzenlenerek yapılır. Kadrolu personele ödenen tutar, vergi matrahına
              eklenmesi için ilgili defterdarlık muhasebe müdürlüğüne veya mal müdürlüğüne bildirilir (madde 15).
              Net ücret için <Link href="/cocuk-kulubu-bordro-hesaplama">bordro hesaplama</Link> aracına bakın.
            </p>

            <h2 id="defterler">Tutulacak defterler ve dosyalar (madde 17)</h2>
            <ol>
              <li>Karar Defteri (il/ilçe millî eğitim müdürlüğü tasdikli)</li>
              <li>Kulüp Sınıf ve Yoklama Defteri</li>
              <li>Gelir ve Harcama Belgeleri Defteri ve dosyası</li>
              <li>Etkinlik programı ve planlar dosyası</li>
              <li>Kulüp denetim dosyası</li>
            </ol>
            <p>
              Uygun olanlar elektronik ortamda da tutulabilir. Ayrıntılar:{' '}
              <Link href="/rehber/tutulacak-defterler">tutulacak defterler</Link>.
            </p>

            <h2 id="denetim">Denetim (madde 18)</h2>
            <p>
              Etkinlikler, defterler ve personelin çalışması, yönetim kurulu başkanı ile denetim yetkilisi
              tarafından <strong>her ay</strong> denetlenir. Sonuç, Çocuk Kulübü Denetim Formu’na (EK-6) yazılır
              ve denetim dosyasında saklanır. Harcama belgeleri de denetime hazır tutulmalıdır.
            </p>

            <h2 id="degisiklik">31 Temmuz 2024 değişiklikleri</h2>
            <p>Yönergede son değişiklik bu tarihte yapıldı. Öne çıkanlar:</p>
            <ul>
              <li>Etkinliklere akademik ve bilimsel alanlar eklendi.</li>
              <li>Gelir dağılımı oranları değişti; denetim yetkililerine %1 pay ayrıldı.</li>
              <li>Aylık ödemelerin üst sınırları yeniden düzenlendi.</li>
              <li>Kulüp denetim dosyası, tutulacak dosyalara eklendi.</li>
            </ul>
            <p>Önceki değişiklikler 10 Mart 2016 ve 9 Şubat 2022 tarihlidir.</p>

            <h2 id="sorular">Sık sorulan sorular</h2>
            {SORULAR.map(([soru, cevap]) => <div key={soru}><h3>{soru}</h3><p>{cevap}</p></div>)}

            <Cagri baslik="Kulübünüzün kayıtlarını denetime hazır tutun">
              Yoklama, tahsilat, bordro, işletme defteri ve denetim dosyası Klüp360’ta bir arada durur.
            </Cagri>
          </div>
        </div>
      </section>
    </PublicShell>
  )
}
