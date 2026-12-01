/* ===================== MALZEME BEKLEYEN İŞ EMİRLERİ (29.09.2026) =====================
   Kullanıcının anlattığı gerçek akış:

     İş emri çıkar → şef ölçü verir, malzemeliğe gider → FİZİKİ kontrol
       · malzeme VARSA  → işleme alır, kullandığını zaten sistemden yazıyor
       · malzeme YOKSA  → iş emrini müdüre getirir, müdür CANIAS'ta istek açar,
                          iş emri bekleme alanına park eder, şef Excel'e yazar
     Malzeme gelince → bekleyenler incelenir, EŞLEŞEN ÇAPA dağıtılır → testere

   Bu modül o Excel'i öldürüyor. SİPARİŞ AÇMIYOR: sipariş CANIAS'ta açılıyor, burada
   yalnızca "bekliyor" durumu ve CANIAS istek numarası tutuluyor. Tedarikçi, teslim
   takibi, sipariş kalemi gibi kavramlar bilinçli olarak YOK.

   İKİ AŞAMALI: şef "yok" işaretler (istek no henüz yoktur), sonra müdür CANIAS'ta
   isteği açıp numarayı girer. Numarası olmayan kayıtlar müdürün kuyruğudur.

   REZERVE AYRI DÜĞÜMDE TUTULMUYOR. Bekleyen kayıtların gereken miktarları toplanarak
   türetiliyor: kullanılabilir = stok − rezerve. Ayrı bir rezerve düğümü tutulsaydı bir
   kayıt silindiğinde/karşılandığında orada asılı kalma riski olurdu; tek kaynak var.

   REÇETE KENDİLİĞİNDEN BİRİKİYOR. Şef bir mamul için hangi hammaddeyi seçtiyse
   hammaddeRecete'ye yazılıyor; aynı mamul ikinci kez geldiğinde hammadde ve birim
   başına miktar hazır geliyor. Ayrı bir "reçete gir" ekranı YOK — kimse doldurmaz.

   CANLI (05.10.2026): eskiden maliyet gerekçesiyle bir kez okunuyordu; kullanıcı "şefin girdiği
   sipariş ya da benim girdiğim istek no anlık güncellenmiyor, uygulamayı kapatıp açmam gerekiyor"
   dedi. Artık ilk ihtiyaç anında (Malzeme Bekleyenler ya da İş Yoğunluğu açılınca) on('value')
   ile dinleniyor ve oturum boyunca açık kalıyor. Liste küçük (bekleyen iş emri sayısı, onlarca
   kayıt) ve seyrek değişiyor; RTDB yalnızca değişen kısmı gönderiyor. Yazma sonrası yerel
   kopyanın elle güncellenmesi duruyor — dinleyici gelene kadar anında görünsün diye. */

let malzemeBekleyen = {}, malzemeBekleyenReady = false, malzemeBekleyenLoading = false, malzemeBekleyenError = null;
let malzemeBekleyenDenemeTs = 0, malzemeBekleyenDinleniyor = false;
/* SİPARİŞ MİKTARI (06.10.2026, kullanıcı isteği): "aynı çapı bekleyen iki iş emri için 1500 mm
   sipariş açtım, ikisinin istek no'su aynı; ~1200 mm fazla yolda — yeni çıkan işlerde bunu göz
   önünde bulundursun." Kararlar: (1) yeni bekleyen kayıt yoldaki fazla yetiyorsa o siparişe
   KENDİLİĞİNDEN bağlanır; (2) ihtiyaca kesim başına 3 mm testere payı eklenir; (3) siparişi
   "geldi" Şef ve SuperAdmin kapatır.
   malzemeIstek/{istekNo_hammaddeId} = { istekNo, hammaddeId, hammaddeKod, miktar|null, birim,
     durum:'acik'|'geldi', acanUsername, acanName, acilisTs, geldiTs, geldiUsername, geldiName }
   Anahtar istek no + hammadde: CANIAS'ta tek istek birden fazla malzeme içerebilir. Miktarı
   girilmemiş (eski) istekler "miktar bilinmiyor" sayılır — fazlası hesaplanmaz, bağlama yapılmaz. */
const MALZEME_KESIM_PAYI_MM = 3;
let malzemeIstek = {}, malzemeIstekDinleniyor = false, malzemeIstekHata = null;
let hammaddeRecete = {}, hammaddeReceteReady = false, hammaddeReceteLoading = false;

function ensureMalzemeBekleyenLoaded(cb){
  /* Dinleyici bir kez kurulur. Hata olursa (ör. yetki) her render'da yeniden denemesin diye
     en erken bir dakika sonra tekrar denenir. */
  if(malzemeBekleyenDinleniyor && !(malzemeBekleyenError && Date.now()-malzemeBekleyenDenemeTs > 60000)) return;
  malzemeBekleyenDinleniyor = true; malzemeBekleyenLoading = true;
  malzemeBekleyenDenemeTs = Date.now();
  if(!malzemeIstekDinleniyor){
    malzemeIstekDinleniyor = true;
    DB.ref('malzemeIstek').on('value', snap => { malzemeIstek = snap.val() || {}; malzemeIstekHata = null; safeRender(); },
      err => { malzemeIstekHata = (err && err.message) || 'okuma hatası'; console.warn('malzemeIstek okunamadı (kural yayınlanmamış olabilir):', malzemeIstekHata); });
  }
  DB.ref('malzemeBekleyen').on('value', snap => {
    malzemeBekleyenLoading = false;
    malzemeBekleyen = snap.val() || {};
    malzemeBekleyenReady = true; malzemeBekleyenError = null;
    safeRender();
  }, err => {
    malzemeBekleyenLoading = false;
    malzemeBekleyenError = (err && err.message) || 'okuma hatası';
    safeRender();
  });
}
function ensureHammaddeReceteLoaded(cb, force){
  if((hammaddeReceteReady && !force) || hammaddeReceteLoading) return;
  hammaddeReceteLoading = true;
  DB.ref('hammaddeRecete').once('value').then(snap => {
    hammaddeReceteLoading = false;
    hammaddeRecete = snap.val() || {};
    hammaddeReceteReady = true;
    cb && cb();
  }).catch(() => { hammaddeReceteLoading = false; });
}

function malzemeBekleyenArray(){
  return Object.entries(malzemeBekleyen||{}).map(([id,v])=>({id,...v}));
}
function malzemeBekleyenAktif(){
  return malzemeBekleyenArray().filter(x=>x.durum!=='karsilandi');
}
/* Siparişin rengi (05.10.2026, kullanıcı isteği): CANIAS istek no girildiyse SARI (sipariş açıldı,
   malzeme yolda), girilmediyse KIRMIZI (müdürün kuyruğu, henüz sipariş yok). Malzeme Bekleyenler ve
   İş Yoğunluğu aynı kuralı buradan okuyor. */
function malzemeIstekVar(x){ return !!String((x && x.caniasIstekNo)||'').trim(); }
/* Üç durum: istek yok = kırmızı, sipariş açık (yolda) = sarı, malzeme geldi = yeşil. */
function malzemeIstekDurumu(x){
  const no = String((x && x.caniasIstekNo)||'').trim(); if(!no) return 'yok';
  const k = malzemeIstekKaydi(no, x.hammaddeId);
  return k && k.durum==='geldi' ? 'geldi' : 'acik';
}
function malzemeIstekRenk(x){ const d = malzemeIstekDurumu(x); return d==='yok' ? 'var(--danger)' : d==='geldi' ? 'var(--success)' : 'var(--warn)'; }
function malzemeIstekAnahtar(istekNo, hid){ return (String(istekNo||'').trim().toUpperCase()+'_'+String(hid||'')).replace(/[.#$\[\]\/]/g,'-'); }
function malzemeIstekKaydi(istekNo, hid){ return (malzemeIstek||{})[malzemeIstekAnahtar(istekNo, hid)] || null; }
/* İhtiyaç = gereken + testere payı. Pay yalnız mm ile takip edilen çubukta; kesim sayısı = İ.E.
   miktarı (her parça ayrı kesilir), bilinmiyorsa 1. */
/* 01.12.2026 (kullanıcı: "9 mm lazım, 9 mm gelecek ama yetmiyor diyor"): HARDOX sac/plaka — lazer / su jetiyle
   kesik geliyor, testere kerfi yok. Kalemde testerePayiYok:true ya da adında HARDOX varsa pay eklenmez. */
function testerePayiYokMu(hid){
  const it = hid && typeof stockItems !== 'undefined' && stockItems ? stockItems[hid] : null;
  return !!(it && (it.testerePayiYok || /HARDOX/i.test([it.kod, it.isim, it.cap].filter(Boolean).join(' '))));
}
function malzemeKesimPayi(x){
  if(String((x && x.birim)||'')!=='mm') return 0;
  if(testerePayiYokMu(x && x.hammaddeId)) return 0;
  return MALZEME_KESIM_PAYI_MM * Math.max(1, Math.round(Number(x.ieMiktar)||0) || 1);
}
/* mm ile takip edilen çubukta gerekenMiktar = PARÇA BOYU (13.10.2026: şef hep parça boyunu
   giriyor — "Ø72X40 → 45 mm", İ.E. 3 — ama hesap onu toplam sanıyordu; rezerve adet kadar eksik
   çıkıyordu). Toplam = parça boyu × İ.E. miktarı (bilinmiyorsa 1). Adet/kg kalemlerde toplamdır. */
function malzemeBoyMu(x){ return String((x && x.birim)||'')==='mm'; }
function malzemeToplamGereken(x){
  const g = Number(x && x.gerekenMiktar)||0;
  return malzemeBoyMu(x) ? g * Math.max(1, Math.round(Number(x.ieMiktar)||0) || 1) : g;
}
function malzemeIhtiyac(x){ return malzemeToplamGereken(x) + malzemeKesimPayi(x); }
/* Ekranda: "45 mm × 3 = 135 mm" (çubuk) ya da "12 adet" */
function malzemeGerekenYazi(x){
  const g = Number(x && x.gerekenMiktar)||0, b = (x && x.birim)||'';
  if(!malzemeBoyMu(x)) return g + ' ' + b;
  if(!(Math.round(Number(x.ieMiktar)||0) > 0)) return g + ' mm × ? (İ.E. miktarı yok — 1 sayıldı)';   // H7: sessiz varsayım görünsün
  const n = Math.max(1, Math.round(Number(x.ieMiktar)||0) || 1);
  return n > 1 ? g + ' mm × ' + n + ' = ' + Math.round(g * n) + ' mm' : g + ' mm';
}
/* Bir hammaddenin AÇIK siparişleri: kayıtlı olanlar + bekleyen kayıtlarda geçip kaydı olmayan
   (miktarı bilinmeyen) istek no'lar. Her biri için bağlı aktif kayıtlar, kullanılan ve fazla. */
function malzemeAcikIstekler(hid){
  const aktif = malzemeBekleyenAktif().filter(x=>x.hammaddeId===hid);
  const nolar = new Map();
  Object.values(malzemeIstek||{}).forEach(k=>{ if(k && k.hammaddeId===hid && k.durum!=='geldi') nolar.set(String(k.istekNo).trim().toUpperCase(), k.istekNo); });
  aktif.forEach(x=>{ const no = String(x.caniasIstekNo||'').trim(); if(no && malzemeIstekDurumu(x)!=='geldi' && !nolar.has(no.toUpperCase())) nolar.set(no.toUpperCase(), no); });
  return [...nolar.values()].map(no=>{
    const k = malzemeIstekKaydi(no, hid);
    const bagli = aktif.filter(x=>String(x.caniasIstekNo||'').trim().toUpperCase()===String(no).trim().toUpperCase());
    const kullanilan = bagli.reduce((t,x)=>t+malzemeIhtiyac(x), 0);
    const miktar = (k && k.miktar!=null && k.miktar!=='' && Number(k.miktar)>0) ? Number(k.miktar) : null;
    /* Kısmi teslim (15.10.2026): gelen = şimdiye kadar teslim alınan; yolda kalan = sipariş − gelen */
    const gelen = Number(k && k.gelen) || 0;
    return { istekNo: no, anahtar: malzemeIstekAnahtar(no, hid), kayit: k, miktar, gelen, kalan: miktar==null ? null : Math.max(0, miktar - gelen),
      birim: (k && k.birim) || (bagli[0] && bagli[0].birim) || '',
      bagli, kullanilan, fazla: miktar==null ? null : miktar - kullanilan, acilisTs: (k && k.acilisTs) || 0 };
  }).sort((a,b)=>(a.acilisTs||0)-(b.acilisTs||0));
}
/* Yeni ihtiyaca yeten açık sipariş: fazlası yetenlerden en az fazlası olan (en sıkı uyan). */
function malzemeUygunIstek(hid, ihtiyac){
  return malzemeAcikIstekler(hid).filter(s=>s.fazla!=null && s.fazla >= ihtiyac).sort((a,b)=>a.fazla-b.fazla)[0] || null;
}
/* Bir hammadde kaleminin rezervesi = o kalemi bekleyen aktif kayıtların toplamı. */
function malzemeRezerve(hammaddeId){
  return malzemeBekleyenAktif()
    .filter(x=>x.hammaddeId===hammaddeId)
    .reduce((t,x)=>t + malzemeIhtiyac(x), 0); // testere payı dahil
}
/* Hammadde kaleminin ekranda görünen adı. 'boy' türünde çap ayırt edici olan şey
   (eşleştirme çapa göre yapılıyor), 'adet' türünde isim. */
function hammaddeEtiket(it){
  if(!it) return '—';
  const kod = it.kod || '';
  if(it.tur==='boy') return (kod + ' ' + (it.cap||'')).trim();
  return kod;
}
function hammaddeAciklama(it){
  if(!it) return '';
  return stokAciklama(it);
}
/* Bir hammadde kaleminin anlık stok sayısı. 'boy' lot bazlı: lotların toplamı. */
function hammaddeStokSayi(it){
  if(!it) return 0;
  if(it.tur==='boy'){
    const lots = it.lots || {};
    return Object.values(lots).reduce((t,l)=>t + (Number(l && l.kalan!=null ? l.kalan : (l && l.boy))||0), 0);
  }
  return Number(it.miktar)||0;
}

/* İş emri (U kodu) ya da iş talep no girilince ERP listesinden mamul bilgisini bulur.
   validIsEmri TALEP NO ile anahtarlı ({malzemeKodu, malzemeAdi}), o yüzden iki yönlü
   arama yapılıyor: önce talep no olarak, bulunamazsa malzeme kodu (U kodu) olarak. */
function isEmriBilgisiBul(girilen){
  const q = String(girilen||'').trim().toUpperCase();
  if(!q) return null;
  const vi = (STATE && STATE.validIsEmri) || {};
  const dogrudan = vi[q];
  if(dogrudan && typeof dogrudan==='object'){
    return { talepNo:q, mamulKodu:dogrudan.malzemeKodu||'', mamulAdi:dogrudan.malzemeAdi||'', ieMiktar:Number(dogrudan.ieMiktar)||0 };
  }
  if(dogrudan===true) return { talepNo:q, mamulKodu:'', mamulAdi:'', ieMiktar:0 };
  for(const [talep,v] of Object.entries(vi)){
    if(v && typeof v==='object' && String(v.malzemeKodu||'').toUpperCase()===q){
      return { talepNo:talep, mamulKodu:v.malzemeKodu||'', mamulAdi:v.malzemeAdi||'', ieMiktar:Number(v.ieMiktar)||0 };
    }
  }
  return null;
}
function receteOku(mamulKodu){
  const k = String(mamulKodu||'').trim().toUpperCase();
  const r = k ? hammaddeRecete[k] : null;
  return (r && r.hammaddeId) ? r : null; // yalnız karbür reçetesi olan mamul çelik reçetesi sayılmaz
}

/* İ.E. miktarı iş emri listesinden (CANIAS) gelir; şef değiştirebilir (fazla yapılacak / malzeme yetmiyor).
   Değiştirince onay SORULMAZ, yalnız uyarı görünür (24.11.2026, kullanıcı). */
function malzemeIeFarkYazi(liste, girilen){
  const l = Math.round(Number(liste) || 0), g = Math.round(Number(girilen) || 0);
  if(!(l > 0) || !(g > 0) || l === g) return '';
  return 'İş emri adedi ' + l + ' olan işin adedi ' + g + ' olarak değiştirilecek' + (g > l ? ' (fazla yapılacak)' : ' (eksik yapılacak)');
}
function malzemeBekleyenEkle(veri, bitti){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return; }
  const now = Date.now();
  const id = DB.ref('malzemeBekleyen').push().key;
  const kayit = {
    isEmriNo: veri.isEmriNo||'', talepNo: veri.talepNo||'',
    mamulKodu: veri.mamulKodu||'', mamulAdi: veri.mamulAdi||'',
    ieMiktar: Number(veri.ieMiktar)||0,
    hammaddeId: veri.hammaddeId||'', hammaddeKod: veri.hammaddeKod||'',
    gerekenMiktar: Number(veri.gerekenMiktar)||0, birim: veri.birim||'adet',
    durum: 'bekliyor',
    isaretleyenUsername: session.username, isaretleyenName: session.displayName,
    isaretTs: now, caniasIstekNo: ''
  };
  if(Number(veri.ieListeMiktar) > 0) kayit.ieListeMiktar = Number(veri.ieListeMiktar);   // CANIAS'taki iş emri miktarı (şef değiştirdiyse farkı görünsün)
  const uygun = malzemeUygunIstek(kayit.hammaddeId, malzemeIhtiyac(kayit));
  if(uygun){ kayit.caniasIstekNo = uygun.istekNo; kayit.istekOtomatik = true; kayit.istekTs = now; }
  const updates = {};
  updates['malzemeBekleyen/'+id] = kayit;
  /* Reçete aynı yazmada güncelleniyor: şefin seçtiği hammadde bu mamulün reçetesi olur.
     birimBasina = gereken / iş emri miktarı; iş emri miktarı bilinmiyorsa oran
     hesaplanamaz, o zaman yalnızca hammadde eşlemesi saklanır (miktar 0).
     Çubukta (mm) gereken zaten parça boyu → birimBasina = gereken. */
  const mamul = String(kayit.mamulKodu||'').trim().toUpperCase();
  if(mamul && kayit.hammaddeId && !(hammaddeRecete[mamul] || {}).standart){   // Şef/SuperAdmin standardı varsa reçete ona dokunmaz (bkz. js/urun-agaci.js)
    const eski = hammaddeRecete[mamul] || {};
    const birimBasina = malzemeBoyMu(kayit) ? kayit.gerekenMiktar : kayit.ieMiktar>0 ? (kayit.gerekenMiktar / kayit.ieMiktar) : 0;
    const yeniRecete = {
      hammaddeId: kayit.hammaddeId, hammaddeKod: kayit.hammaddeKod,
      birimBasina: birimBasina || Number(eski.birimBasina)||0, birim: kayit.birim,
      gozlemSayisi: (Number(eski.gozlemSayisi)||0) + 1,
      sonTs: now, sonKullanan: session.username
    };
    /* Alan alan yazılıyor, kaydın tamamı değil: aynı mamul kaydının altında karbür reçetesi
       (hammaddeRecete/{mamul}/karbur, bkz. js/karbur.js REÇETE) duruyor ve silinmemeli. */
    Object.entries(yeniRecete).forEach(([k,v])=>{ updates['hammaddeRecete/'+mamul+'/'+k] = v; });
    hammaddeRecete[mamul] = { ...eski, ...yeniRecete };
  }
  DB.ref().update(updates).then(()=>{
    /* Yerel kopya elle güncellenmiyor: canlı dinleyici (ensureMalzemeBekleyenLoaded) yazmayı anında
       getiriyor; elle yazmak, arada başka cihazdan gelen daha yeni değeri geri alabiliyordu. */
    if(!malzemeBekleyenDinleniyor) malzemeBekleyen[id] = kayit;
    toast((kayit.isEmriNo||kayit.talepNo)+' malzeme bekliyor olarak işaretlendi' + (uygun ? ` — açık siparişe bağlandı: istek ${uygun.istekNo}, kalan fazla ${Math.round(uygun.fazla - malzemeIhtiyac(kayit))} ${kayit.birim}` : ''));
    bitti && bitti();
    render();
  }).catch(err=>{ toast('Kaydedilemedi: '+((err&&err.message)||'hata')); });
}

/* CANIAS istek numarası İKİNCİ AŞAMA: isteği müdür açıyor, o yüzden yalnızca SuperAdmin
   girebiliyor. Şefe açılması istenirse koşul canManageStock()'a çevrilir. */
function malzemeIstekNoYetkisi(){ return !!(session && session.isSuperAdmin); }
/* TOPLU SİPARİŞ (12.10.2026, kullanıcı): "birden fazla iş emri için toplamın üstüne 500–1000 mm emniyet
   payı koyup TEK sipariş açıyorum; sonra gelenler bu paydan tüketiyor, yetmezse yeni istek." Önceden
   fazla yalnız SONRADAN işaretlenen kayıtlara bağlanıyordu; siparişten önce bekleyenlere tek tek no
   girmek gerekiyordu. Artık istek no + miktar girilince (ya da miktar artırılınca) aynı hammaddeyi
   bekleyen, istek no'su olmayan kayıtlar fazla yettiği kadar — en eski önce — kendiliğinden bağlanır. */
function malzemeBosBekleyenler(hid){
  return malzemeBekleyenAktif().filter(x=>x.hammaddeId===hid && !malzemeIstekVar(x))
    .sort((a,b)=>(Number(a.isaretTs)||0)-(Number(b.isaretTs)||0));
}
function malzemeIstekKullanilan(hid, istekNo, haricId){
  const no = String(istekNo||'').trim().toUpperCase();
  return malzemeBekleyenAktif().filter(x=>x.hammaddeId===hid && x.id!==haricId && String(x.caniasIstekNo||'').trim().toUpperCase()===no)
    .reduce((t,x)=>t+malzemeIhtiyac(x), 0);
}
function malzemeFazlayaBagla(hid, istekNo, miktar, kullanilan, haric, updates, now){
  if(!(miktar>0)) return [];
  const bagli = []; let k = kullanilan;
  malzemeBosBekleyenler(hid).forEach(x=>{
    if(haric.has(x.id)) return;
    const ih = malzemeIhtiyac(x);
    if(k + ih > miktar) return;
    k += ih; bagli.push(x);
    updates['malzemeBekleyen/'+x.id+'/caniasIstekNo'] = istekNo;
    updates['malzemeBekleyen/'+x.id+'/istekOtomatik'] = true;
    updates['malzemeBekleyen/'+x.id+'/istekTs'] = now;
    updates['malzemeBekleyen/'+x.id+'/istekGirenUsername'] = session.username;
  });
  return bagli;
}
/* Hammadde başlığından toplu giriş: seçilen kayıtların hepsine istek no + sipariş miktarı. */
function malzemeTopluIstekKaydet(hid, no, miktar, ids){
  if(!malzemeIstekNoYetkisi()){ toast('İstek numarasını yalnızca SuperAdmin girebilir'); return false; }
  const temiz = String(no||'').trim(), m = Number(String(miktar==null?'':miktar).replace(',','.'));
  if(!temiz){ toast('İstek no girin'); return false; }
  if(!ids.length){ toast('En az bir iş emri seçin'); return false; }
  /* malzemeBekleyen ham düğüm — kayıtlarda id alanı YOK; id eklenmezse yollar 'malzemeBekleyen/undefined' olur (12.10.2026'da oldu) */
  const kayitlar = ids.filter(id=>malzemeBekleyen[id]).map(id=>({ id, ...malzemeBekleyen[id] }));
  const ihtiyac = kayitlar.reduce((t,x)=>t+malzemeIhtiyac(x), 0);
  const key = malzemeIstekAnahtar(temiz, hid), var_ = malzemeIstek[key];
  const top = m>0 ? m : (var_ && Number(var_.miktar)) || 0;
  const onceki = malzemeIstekKullanilan(hid, temiz);
  if(top>0 && onceki + ihtiyac > top && !confirm('Sipariş miktarı ('+top+') seçilen iş emirlerinin ihtiyacını karşılamıyor (gereken '+Math.round(onceki+ihtiyac)+').'+String.fromCharCode(10,10)+'Yine de hepsine bu istek no yazılsın mı?')) return false;
  const now = Date.now(), it = (stockItems||{})[hid], updates = {};
  if(kayitlar.some(x=>!x.id || x.id==='undefined')){ toast('Kayıt kimliği okunamadı — yazılmadı'); return false; }
  kayitlar.forEach(x=>{
    updates['malzemeBekleyen/'+x.id+'/caniasIstekNo'] = temiz;
    updates['malzemeBekleyen/'+x.id+'/istekOtomatik'] = null;
    updates['malzemeBekleyen/'+x.id+'/istekTs'] = now;
    updates['malzemeBekleyen/'+x.id+'/istekGirenUsername'] = session.username;
  });
  if(!var_) updates['malzemeIstek/'+key] = { istekNo: temiz, hammaddeId: hid, hammaddeKod: it ? hammaddeEtiket(it) : (kayitlar[0].hammaddeKod||''),
    miktar: m>0 ? m : null, birim: (it && it.birim) || kayitlar[0].birim || '', durum:'acik',
    acanUsername: session.username, acanName: session.displayName||session.username, acilisTs: now };
  else if(m>0 && m!==Number(var_.miktar)) updates['malzemeIstek/'+key+'/miktar'] = m;
  DB.ref().update(updates).then(()=>{ toast('İstek '+temiz+' · '+kayitlar.length+' iş emrine yazıldı'+(top>0?' · fazla '+Math.round(top-onceki-ihtiyac)+' '+((it&&it.birim)||''):'')); render(); })
    .catch(err=>toast('Kaydedilemedi: '+((err&&err.message)||'hata')));
  return true;
}
function malzemeIstekNoKaydet(id, no, miktar){
  if(!malzemeIstekNoYetkisi()){ toast('İstek numarasını yalnızca SuperAdmin girebilir'); return; }
  const kayit = malzemeBekleyen[id]; if(!kayit) return;
  const temiz = String(no||'').trim();
  const now = Date.now();
  const updates = {};
  updates['malzemeBekleyen/'+id+'/caniasIstekNo'] = temiz;
  updates['malzemeBekleyen/'+id+'/istekGirenUsername'] = session.username;
  updates['malzemeBekleyen/'+id+'/istekTs'] = now;
  updates['malzemeBekleyen/'+id+'/istekOtomatik'] = null;
  /* Sipariş kaydı: bu istek no + hammadde için ilk kez giriliyorsa açılır; miktar yazıldıysa
     (yeni ya da düzeltme) kaydedilir. Aynı istek no'yu ikinci iş emrine yazarken miktar boş
     bırakılabilir — sipariş zaten biliniyor. */
  const m = Number(String(miktar==null?'':miktar).replace(',','.'));
  if(temiz && kayit.hammaddeId){
    const key = malzemeIstekAnahtar(temiz, kayit.hammaddeId), var_ = malzemeIstek[key];
    if(!var_){
      updates['malzemeIstek/'+key] = { istekNo: temiz, hammaddeId: kayit.hammaddeId, hammaddeKod: kayit.hammaddeKod||'',
        miktar: m>0 ? m : null, birim: kayit.birim||'', durum:'acik',
        acanUsername: session.username, acanName: session.displayName||session.username, acilisTs: now };
    } else if(m>0 && m!==Number(var_.miktar)){
      updates['malzemeIstek/'+key+'/miktar'] = m;
    }
  }
  /* Siparişin fazlası, istek no'su olmayan diğer bekleyenlere (en eski önce) kendiliğinden bağlanır */
  let ekBagli = [];
  if(temiz && kayit.hammaddeId){
    const top = m>0 ? m : Number((malzemeIstek[malzemeIstekAnahtar(temiz, kayit.hammaddeId)]||{}).miktar)||0;
    if(top>0) ekBagli = malzemeFazlayaBagla(kayit.hammaddeId, temiz, top,
      malzemeIstekKullanilan(kayit.hammaddeId, temiz, id) + malzemeIhtiyac(kayit), new Set([id]), updates, now);
  }
  DB.ref().update(updates).then(()=>{
    if(!malzemeBekleyenDinleniyor) malzemeBekleyen[id] = { ...kayit, caniasIstekNo: temiz, istekGirenUsername: session.username, istekTs: now };
    toast(temiz ? ('İstek no kaydedildi: '+temiz+(ekBagli.length ? ' · '+ekBagli.length+' iş emri daha bu siparişin fazlasına bağlandı' : '')) : 'İstek no temizlendi');
    render();
  }).catch(err=>{
    /* malzemeIstek kuralı yayınlanmamışsa çok-yollu yazma bütünüyle reddedilir — istek no'nun
       kendisi kaybolmasın diye sipariş kaydı olmadan bir kez daha denenir. */
    const sipYollari = Object.keys(updates).filter(k=>k.startsWith('malzemeIstek/'));
    if(!sipYollari.length){ toast('Kaydedilemedi: '+((err&&err.message)||'hata')); return; }
    sipYollari.forEach(k=>delete updates[k]);
    DB.ref().update(updates).then(()=>{ toast('İstek no kaydedildi: '+temiz+' — sipariş miktarı kaydedilemedi (malzemeIstek kuralı yayınlanmamış olabilir)'); render(); })
      .catch(err2=>toast('Kaydedilemedi: '+((err2&&err2.message)||'hata')));
  });
}

/* KARŞILANDI = bekleme bitti, rezerve düşer. STOK HAREKETİ YAZMIYOR: gelen malzemenin
   girişi ve işe çıkışı zaten Hammadde ekranının kendi giriş/çıkış akışında yapılıyor;
   burada da yazsaydık aynı miktar iki kez sayılırdı. */
function malzemeBekleyenKarsila(id){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return; }
  const kayit = malzemeBekleyen[id]; if(!kayit) return;
  const now = Date.now();
  const updates = {};
  updates['malzemeBekleyen/'+id+'/durum'] = 'karsilandi';
  updates['malzemeBekleyen/'+id+'/karsilanmaTs'] = now;
  updates['malzemeBekleyen/'+id+'/karsilayanUsername'] = session.username;
  updates['malzemeBekleyen/'+id+'/karsilayanName'] = session.displayName;
  DB.ref().update(updates).then(()=>{
    if(!malzemeBekleyenDinleniyor) malzemeBekleyen[id] = { ...kayit, durum:'karsilandi', karsilanmaTs:now,
      karsilayanUsername:session.username, karsilayanName:session.displayName };
    toast((kayit.isEmriNo||kayit.talepNo)+' karşılandı');
    render();
  }).catch(err=>{ toast('Kaydedilemedi: '+((err&&err.message)||'hata')); });
}
/* Yanlışlıkla "Karşılandı" denen kaydı beklemeye geri döndür (12.10.2026, yalnız SuperAdmin). */
function malzemeBekleyenGeriAc(id){
  if(!(session && session.isSuperAdmin)){ toast('Bu işlem yalnız SuperAdmin için'); return; }
  const kayit = malzemeBekleyen[id]; if(!kayit) return;
  if(!confirm((kayit.isEmriNo||kayit.talepNo)+' yeniden "bekliyor" olsun mu?')) return;
  const updates = {};
  updates['malzemeBekleyen/'+id+'/durum'] = 'bekliyor';
  ['karsilanmaTs','karsilayanUsername','karsilayanName'].forEach(k=>{ updates['malzemeBekleyen/'+id+'/'+k] = null; });
  DB.ref().update(updates).then(()=>{ toast((kayit.isEmriNo||kayit.talepNo)+' yeniden bekliyor'); render(); })
    .catch(err=>toast('Kaydedilemedi: '+((err&&err.message)||'hata')));
}
/* Açık kaydın parça boyu / gereken miktarı ve İ.E. miktarını düzelt (24.11.2026, kullanıcı: "şef yanlış girmiş,
   malzeme boylarını düzeltmem gerek"). Silip yeniden eklemek bekleme süresini ve istek no'yu kaybettiriyordu.
   Reçete de düzelir: kaydı açarken yazılan birimBasina (ör. 1000 mm) bir sonraki işte yine öneriliyordu.
   Reçeteye yalnız aynı hammaddeyi gösteriyorsa ve standart (BOM + Rota) değilse dokunulur; gözlem sayısı artmaz.
   Saf fonksiyon: yazılacak yolları döndürür (test edilebilir). */
function malzemeDuzeltmeYazimi(kayit, gereken, ieMiktar, recete, kim, ts){
  const g = Number(gereken), n = Math.round(Number(ieMiktar)) || 0;
  if(!kayit || !(g > 0) || n < 0) return null;
  const u = {}, yol = 'malzemeBekleyen/' + kayit.id + '/';
  u[yol + 'gerekenMiktar'] = g;
  u[yol + 'ieMiktar'] = n;
  u[yol + 'duzeltme'] = { ts, kim, eskiGereken: Number(kayit.gerekenMiktar) || 0, eskiIeMiktar: Number(kayit.ieMiktar) || 0 };
  const mamul = String(kayit.mamulKodu || '').trim().toUpperCase();
  const r = recete || {};
  if(mamul && kayit.hammaddeId && !r.standart && r.hammaddeId === kayit.hammaddeId){
    const birimBasina = malzemeBoyMu(kayit) ? g : n > 0 ? g / n : 0;
    if(birimBasina > 0){ u['hammaddeRecete/' + mamul + '/birimBasina'] = birimBasina; u['hammaddeRecete/' + mamul + '/sonTs'] = ts; u['hammaddeRecete/' + mamul + '/sonKullanan'] = kim; }
  }
  return u;
}
function malzemeBekleyenDuzelt(id, gereken, ieMiktar, bitti){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return; }
  const kayit = malzemeBekleyen[id]; if(!kayit) return;
  const mamul = String(kayit.mamulKodu || '').trim().toUpperCase();
  const u = malzemeDuzeltmeYazimi({ ...kayit, id }, gereken, ieMiktar, mamul ? hammaddeRecete[mamul] : null, session.username, Date.now());
  if(!u){ toast(malzemeBoyMu(kayit) ? 'Parça boyu 0\'dan büyük olmalı' : 'Gereken miktar 0\'dan büyük olmalı'); return; }
  DB.ref().update(u).then(() => {
    const rb = mamul && u['hammaddeRecete/' + mamul + '/birimBasina'];
    if(rb) hammaddeRecete[mamul] = { ...(hammaddeRecete[mamul] || {}), birimBasina: rb };
    toast((kayit.talepNo || kayit.isEmriNo) + ' düzeltildi' + (rb ? ' — reçete de güncellendi' : ''));
    bitti && bitti();
  }).catch(err => toast('Kaydedilemedi: ' + ((err && err.message) || 'hata')));
}
function malzemeBekleyenSil(id){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return; }
  const kayit = malzemeBekleyen[id]; if(!kayit) return;
  if(!confirm((kayit.isEmriNo||kayit.talepNo)+' kaydını silmek istediğine emin misin?')) return;
  DB.ref('malzemeBekleyen/'+id).remove().then(()=>{
    delete malzemeBekleyen[id];
    toast('Kayıt silindi');
    render();
  }).catch(err=>{ toast('Silinemedi: '+((err&&err.message)||'hata')); });
}
/* Sipariş miktarını sonradan gir/düzelt (SuperAdmin) — eski, miktarı bilinmeyen istekler için de. */
function malzemeIstekMiktarKaydet(istekNo, hid, miktar){
  if(!malzemeIstekNoYetkisi()){ toast('Sipariş miktarını yalnızca SuperAdmin girebilir'); return; }
  const m = Number(String(miktar==null?'':miktar).replace(',','.'));
  if(!(m>0)){ toast('Miktarı girin'); return; }
  const key = malzemeIstekAnahtar(istekNo, hid), var_ = malzemeIstek[key], it = (stockItems||{})[hid];
  const upd = var_ ? { ['malzemeIstek/'+key+'/miktar']: m }
    : { ['malzemeIstek/'+key]: { istekNo: String(istekNo).trim(), hammaddeId: hid, hammaddeKod: it ? hammaddeEtiket(it) : '',
        miktar: m, birim: (it && it.birim)||'', durum:'acik', acanUsername: session.username, acanName: session.displayName||session.username, acilisTs: Date.now() } };
  const ekBagli = malzemeFazlayaBagla(hid, String(istekNo).trim(), m, malzemeIstekKullanilan(hid, istekNo), new Set(), upd, Date.now());
  DB.ref().update(upd).then(()=>{ toast('Sipariş miktarı kaydedildi: '+m+(ekBagli.length ? ' · '+ekBagli.length+' bekleyen iş emri bu siparişe bağlandı' : '')); render(); })
    .catch(err=>toast('Kaydedilemedi: '+((err&&err.message)||'hata')+' — malzemeIstek kuralı yayınlandı mı?'));
}
/* Sipariş geldi (Şef + SuperAdmin). Yoldaki miktar artık stokta sayılır — stok girişinin
   kendisi Stok Girişi'nden yapılır (orada bu kutu işaretlenince ikisi birlikte olur).
   KISMİ TESLİM (15.10.2026, kullanıcı: "8000 mm istedim, 3600'ü geldi; şef 3600 geldi diyebilmeli"):
   gelenMiktar verilirse siparişin gelen'ine eklenir, teslim geçmişine (teslimler) yazılır; toplam
   gelen sipariş miktarına ulaşınca sipariş kendiliğinden "geldi" olur. gelenMiktar yoksa ya da
   siparişin miktarı bilinmiyorsa tamamı geldi sayılır (eski davranış). */
function malzemeIstekGeldiYaz(istekNo, hid, sessiz, gelenMiktar){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return Promise.resolve(false); }
  const key = malzemeIstekAnahtar(istekNo, hid), var_ = malzemeIstek[key], it = (stockItems||{})[hid], now = Date.now();
  const birim = (var_ && var_.birim) || (it && it.birim) || '';
  const siparis = var_ && Number(var_.miktar) > 0 ? Number(var_.miktar) : null;
  const oncekiGelen = Number(var_ && var_.gelen) || 0;
  const gelen = Number(gelenMiktar) > 0 ? Number(gelenMiktar) : null;
  const tamami = siparis == null || gelen == null || oncekiGelen + gelen >= siparis;
  const yeniGelen = siparis == null ? (gelen != null ? oncekiGelen + gelen : null) : (gelen == null ? siparis : Math.min(siparis, oncekiGelen + gelen));
  const kim = { geldiUsername: session.username, geldiName: session.displayName||session.username };
  const upd = {}, yol = 'malzemeIstek/'+key;
  if(!var_) upd[yol] = { istekNo: String(istekNo).trim(), hammaddeId: hid, hammaddeKod: it ? hammaddeEtiket(it) : '', miktar: null,
    birim, acanUsername: session.username, acanName: session.displayName||session.username, acilisTs: now };
  const alan = (k, v) => { if(var_) upd[yol+'/'+k] = v; else upd[yol][k] = v; };
  if(yeniGelen != null) alan('gelen', yeniGelen);
  if(gelen != null || yeniGelen != null){
    const tid = uid();
    if(var_) upd[yol+'/teslimler/'+tid] = { miktar: gelen != null ? gelen : (siparis != null ? siparis - oncekiGelen : null), ts: now, ...kim };
    else upd[yol].teslimler = { [tid]: { miktar: gelen, ts: now, ...kim } };
  }
  alan('sonTeslimTs', now);
  if(tamami){ alan('durum', 'geldi'); alan('geldiTs', now); alan('geldiUsername', kim.geldiUsername); alan('geldiName', kim.geldiName); }
  return DB.ref().update(upd).then(()=>{
    if(!sessiz) toast(tamami ? 'Siparişin tamamı geldi: istek '+istekNo
      : `İstek ${istekNo}: ${gelen} ${birim} geldi (toplam ${yeniGelen} / ${siparis}) — ${siparis - yeniGelen} ${birim} hâlâ yolda`);
    render(); return true;
  }).catch(err=>{ toast('Kaydedilemedi: '+((err&&err.message)||'hata')+' — malzemeIstek kuralı yayınlandı mı?'); return false; });
}
let mbGeldiAcik = null, mbGeldiDeger = '';   // grup başlığında teslim miktarı girilen sipariş anahtarı
/* "Geldi" = tamamı geldi (eski davranış); kısmi teslim ayrı "Kısmi geldi" düğmesinden (15.10.2026, kullanıcı:
   "geldi üzerinden yapma, anlaşılması güç; kısmi geldi diye ayrı seçenek olsun, basınca input açılsın"). */
function malzemeIstekKismiAc(istekNo, hid){
  const s = malzemeAcikIstekler(hid).find(x => String(x.istekNo).trim().toUpperCase() === String(istekNo).trim().toUpperCase());
  if(!s) return;
  mbGeldiAcik = s.anahtar; mbGeldiDeger = ''; render();
  setTimeout(() => { const el = document.getElementById('mb-kismi-' + s.anahtar); if(el) el.focus(); }, 30);
}
function malzemeIstekGeldi(istekNo, hid){
  if(!confirm(`İstek ${istekNo} geldi olarak işaretlensin mi?\n\nMalzemeyi stoğa Stok Girişi'nden girmeyi unutma — orada "bu giriş siparişin teslimi" kutusunu işaretlersen ikisi birlikte olur.`)) return;
  malzemeIstekGeldiYaz(istekNo, hid);
}
function malzemeIstekGeldiKaydet(istekNo, hid){
  const m = Number(String(mbGeldiDeger||'').replace(',', '.'));
  if(!(m > 0)){ toast('Gelen miktarı girin'); return; }
  mbGeldiAcik = null;
  malzemeIstekGeldiYaz(istekNo, hid, false, m);
}
