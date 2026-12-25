/* ===================== YARDIMCI FONKSİYONLAR ===================== */
const uid = () => Math.random().toString(36).slice(2,10);
/* Şifreler artık düz metin yerine SHA-256 hash olarak saklanıyor (bkz. doLogin/changePassword/
   addOperator). Tarayıcının kendi Web Crypto API'si kullanılıyor, ek kütüphane gerekmiyor.
   Eski (henüz hash'lenmemiş) kayıtlarla geriye dönük uyumluluk için doLogin, düz metin eşleşmesi
   olursa girişe izin verip o an sessizce hash'e yükseltiyor — ayrı bir "şifre sıfırlama" göçü
   gerekmiyor, her operatör bir sonraki girişinde otomatik olarak güvenli hale geliyor. */
async function sha256Hex(str){
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
const esc = s => (s==null?"":String(s)).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// onclick="fn('DEĞER')" gibi, HTML ÖZNİTELİĞİ İÇİNDEKİ bir JS STRING'ine değer gömerken kullanılır.
// DÜZELTME: Buralarda tek başına esc() kullanmak GÜVENLİ DEĞİL — esc() tek tırnağı &#39; yapar, ama
// tarayıcı öznitelik değerindeki karakter referanslarını JS'i derlemeden ÖNCE çözer, yani &#39;
// tekrar ' olur ve JS string'i erken kapanır: resimBul('U123'A') → SyntaxError, buton ölür
// (kötü niyetli bir değerle kod enjeksiyonu da mümkün olur). Doğrusu: ÖNCE JS için kaçır
// (ters bölü + tek tırnak), SONRA HTML için kaçır. Tarayıcı HTML kaçışını çözünce geriye
// geçerli bir JS kaçışı (\') kalır.
const escJs = s => esc(String(s==null?"":s).replace(/\\/g,"\\\\").replace(/'/g,"\\'"));
const fmtDT = ts => new Date(ts).toLocaleString("tr-TR",{day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit"});
const fmtDur = ms => { const m=Math.round(ms/60000); return m<60?`${m} dk`:`${Math.floor(m/60)} sa ${m%60} dk`; };
// Bekleme süresi — fmtDur günlerce bekleyen bir talep için "76 sa 12 dk" diyor ve
// okunmuyor. 24 saatin altında fmtDur ile aynı, üstünde gün/saat.
const fmtBekleme = ms => {
  const dk = Math.max(0, Math.round(ms/60000));
  if(dk < 60) return `${dk} dk`;
  const sa = Math.floor(dk/60);
  if(sa < 24) return `${sa} sa ${dk%60} dk`;
  return `${Math.floor(sa/24)} gün ${sa%24} sa`;
};
const fmtElapsed = ms => { const s=Math.max(0,Math.floor(ms/1000)); const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60; const p=n=>String(n).padStart(2,"0"); return h>0?`${p(h)}:${p(m)}:${p(sec)}`:`${p(m)}:${p(sec)}`; };
// ÖNEMLİ DÜZELTME: Eskiden toISOString() kullanıyordu — bu HER ZAMAN UTC döndürür. Türkiye
// UTC+3 olduğu için, yerel saatle 00:00-03:00 arası başlayan işler yanlışlıkla BİR ÖNCEKİ
// güne yazılıyordu (Analiz'de kaybolma, Gantt'ta görünmeme, "Bugün" filtresinin gece 3'ten
// önce dünü seçmesi gibi sorunlara yol açıyordu). Artık tarayıcının YEREL tarih bileşenleri
// (getFullYear/getMonth/getDate) kullanılıyor — dateKey artık gerçekten "bu yerel gün" demek.
function dateKey(ts){
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
function clampDateKey(dk, fromDate, toDate){ return dk<fromDate ? fromDate : (dk>toDate ? toDate : dk); }
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.className='toast show'; clearTimeout(t._t); t._t=setTimeout(()=>t.className='toast',2200); }
function bigToast(msg){ const t=document.getElementById('toast-big'); if(!t) return; t.textContent=msg; t.className='toast-big show'; clearTimeout(t._t); t._t=setTimeout(()=>t.className='toast-big',3800); }
/* Başarı bildirimi — ekranın ortasında, yeşil kenarlıklı, onay rozetli. Uzun süren ve sonucu
   merak edilen işler için (Excel yüklemeleri): küçük alttaki toast bu işlerde gözden kaçıyordu.
   Ekranda 4.5 sn duruyor — normal toast'tan uzun ama okunup geçilecek kadar kısa. */
function bigToastOk(msg){ const t=document.getElementById('toast-big'); if(!t) return; t.textContent=msg; t.className='toast-big ok show'; clearTimeout(t._t); t._t=setTimeout(()=>t.className='toast-big',4500); }
function connDot(){ return `<span class="conn-dot ${connOK?'on':'off'}" title="${connOK?'Buluta bağlı (senkron)':'Bağlantı yok — internet kontrol edin'}"></span>`; }
function save(k,v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
function load(k,d){ try{ const v=localStorage.getItem(k); return v?JSON.parse(v):d; }catch(e){ return d; } }

/* ===================== DURUM (STATE) ===================== */
let STATE = { operators: {}, entries: {}, messages: {}, validIsEmri: {}, durusReasons: [], tadilatOnHazirIstekler: {}, myPushHistory: {}, pushLogAll: {} };
/* ===================== BİLEŞEN (KOVAN/KARBÜR) AYRIMI =====================
   Bazı malzemelerde kalıp iki farklı yarı mamulden oluşuyor (kovan/sıkma çemberi ve karbür),
   bunlar farklı rotalarda ayrı ayrı işlenip sonra shrink-fit ile birleşiyor. ERP (Canias)
   bu iki yarı mamulü _ZARF (kovan) ve _ELMAS (karbür) ekleriyle ayırıyor; aynı mantığı
   burada da kullanıyoruz ki rotalar birbirine karışmasın. */
const BILESEN_SUFFIX = { ZARF: '_ZARF', ELMAS: '_ELMAS' };
const BILESEN_LABEL = { ZARF: 'Çelik', ELMAS: 'Karbür' };
function baseIsEmriNo(code){
  const s = String(code||'').trim().toUpperCase();
  for(const suf of Object.values(BILESEN_SUFFIX)){ if(s.endsWith(suf)) return s.slice(0, -suf.length); }
  return s;
}
function bilesenOfCode(code){
  const s = String(code||'').trim().toUpperCase();
  for(const key of Object.keys(BILESEN_SUFFIX)){ if(s.endsWith(BILESEN_SUFFIX[key])) return key; }
  return null;
}
// Excel'e (validIsEmri listesi) bağlı olmadan her zaman kabul edilen sabit bir test kodu — deneme
// amaçlı kayıt açmak için gerçek bir iş emri no aramaya gerek kalmasın diye. Report ekranındaki
// arama + "Seçilenleri Sil" ile (İş Emri No alanına "DENEME" yazıp hepsini seçerek) kolayca
// temizlenebilir, ayrı bir silme mekanizması gerekmiyor.
const TEST_ISEMRI_NO = 'DENEME';
function isEmriValid(code){
  const upper = String(code||'').trim().toUpperCase();
  if(upper===TEST_ISEMRI_NO) return true;
  if(Object.keys(STATE.validIsEmri||{}).length===0) return true; // liste boşsa doğrulama yapılmaz
  if(STATE.validIsEmri[upper]) return true;
  const base = baseIsEmriNo(upper);
  return base !== upper && !!STATE.validIsEmri[base];
}
// Girilen İş Emri No (Talep No) için, ERP listesinden eşleşen malzeme kodu/adı bilgisini döner
// (varsa) — operatöre/şefe "bu talep no hangi malzemeye ait" bilgisini anında göstermek için.
function getTalepInfo(code){
  if(!code) return null;
  const upper = String(code||'').trim().toUpperCase();
  if(baseIsEmriNo(upper)===TEST_ISEMRI_NO) return { malzemeKodu: TEST_ISEMRI_NO, malzemeAdi: 'Test kaydı' };
  let v = STATE.validIsEmri && STATE.validIsEmri[upper];
  if(!v){ const base = baseIsEmriNo(upper); if(base!==upper) v = STATE.validIsEmri && STATE.validIsEmri[base]; }
  return (v && typeof v === 'object') ? v : null;
}
/* İş emrinin ne olduğu: ERP listesindeki mamul adı (ör. "M16X80-Ø14.54-TP-RONDELA KALIBI") — 06.11.2026 */
function isEmriMamulAdi(talepNo, isEmriNo){ const i = getTalepInfo(talepNo) || getTalepInfo(isEmriNo); return (i && i.malzemeAdi) || ''; }
/* U kodu (CANIAS malzeme kodu, ör. UC13050225) → malzeme adı. Tadilat talebinde iş talep no değil U kodu
   giriliyor; getTalepInfo yalnız talep no ile arıyor, bu yüzden tadilat ekranı ve Excel'inde ad hep boş
   kalıyordu (2026-11-20). Önce Malzeme Listesi (tüm kodlar), sonra iş emri listesi (talep no ya da
   malzeme kodu olarak). Serbest yazılmış ("KALIP", "PARMAK") kayıtta boş döner. */
function uKoduMalzemeAdi(uKodu){
  const k = String(uKodu||'').trim().toUpperCase().replace(/_(ZARF|ELMAS)$/,'');
  if(!k) return '';
  const ml = (typeof malzemeListesi!=='undefined' && malzemeListesi) || {};
  if(ml[k]) return String(ml[k]);
  const i = getTalepInfo(k);
  if(i && i.malzemeAdi) return i.malzemeAdi;
  return _malzemeKoduAdIndeksi()[k] || '';
}
/* Performans (08.12.2026): eskiden her çağrıda ~5 000 iş emri tek tek taranıyordu — Analiz → Tadilat Atölye
   1 300 tadilat için bunu render başına iki kez yaptığından ekran kasıyordu. Malzeme kodu → ilk iş emrinin
   malzeme adı dizini, iş emri listesi (STATE.validIsEmri) değişince bir kez kurulur; sonuç eskisiyle aynı. */
let _mkaIndeks = null, _mkaKaynak = null;
function _malzemeKoduAdIndeksi(){
  const src = (STATE && STATE.validIsEmri) || null;
  if(_mkaIndeks && _mkaKaynak === src) return _mkaIndeks;
  const ix = {};
  Object.values(src || {}).forEach(v => {
    if(!v || typeof v !== 'object' || !v.malzemeAdi) return;
    const mk = String(v.malzemeKodu || '').trim().toUpperCase();
    if(mk && !(mk in ix)) ix[mk] = v.malzemeAdi;
  });
  _mkaIndeks = ix; _mkaKaynak = src;
  return ix;
}
let extraMachines = {}; // admin tarafından sonradan eklenen makineler (Firebase 'machines_extra')
let hiddenMachines = {}; // silinen dahili makineler (Firebase 'machines_hidden')
let fasonMachines = {}; // "Fason / Dışarı Gönderim" olarak işaretlenen makineler (Firebase 'machines_fason')
function allMachines(){ return MACHINE_LIST.filter(m=>!hiddenMachines[m.code]).concat(Object.entries(extraMachines).map(([code,v])=>({code, name:v.name}))); }
/* Elle yazılmış makine adı → listedeki etiket (22.12.2026): tadilat makine kutusu serbest metin, "Ut05", "Ut5", "Ut.04Torna"
   raporlarda ayrı makine sayılıyordu. Kod (harf + sayı) tek bir makineye uyuyorsa onun etiketi, yoksa yazılan aynen döner. */
function makineEtiketi(ham){
  const s = String(ham||'').trim(), l = allMachines();
  const tam = l.find(m=>m.code===s.split(' · ')[0]);
  if(tam) return `${tam.code} · ${tam.name}`;
  const coz = x => { const m = /^([A-Z]+)0*(\d+)([A-ZÇĞİÖŞÜ]*)$/.exec(String(x).toUpperCase().replace(/[^A-ZÇĞİÖŞÜ0-9]/g,'')); return m && { kod: m[1]+m[2], ek: m[3] }; };
  const h = coz(s); if(!h) return s;
  const uyan = l.filter(m=>{ const c = coz(m.code); return c && c.kod===h.kod && !c.ek && (!h.ek || String(m.name||'').toLocaleUpperCase('tr').replace(/[^A-ZÇĞİÖŞÜ0-9]/g,'').startsWith(h.ek)); });
  return uyan.length===1 ? `${uyan[0].code} · ${uyan[0].name}` : s;
}
// Fason makinede (ör. dışarıya ısıl işleme giden) aynı anda birden fazla parti/iş emri açılabilir;
// "makine meşgul" kısıtı burada uygulanmaz. Ayrıca bu makinelerdeki aktif işler, fasonYetkisi verilen
// operatörlere kim başlatmış olursa olsun görünür ve onlar tarafından kapatılabilir.
function isFasonMachine(makineLabel){
  const code = String(makineLabel||'').split(' · ')[0];
  return !!fasonMachines[code];
}
/* PARALEL İŞ (06.10.2026, kullanıcı isteği): "FKK'da devam eden iş varken yeni iş açılmıyor".
   "Bu makinede zaten aktif bir iş var" kuralı makineye bakıyor; operatörün Çoklu İş izni onu
   aşmıyor. Fason işaretlemek kuralı kaldırır ama makineyi analizden çıkarır ve Fasonda Bekleyen
   İşler listesine sokar — FKK için yanlış. Bu ayar YALNIZCA makine-meşgul kuralını (ve "Devral"
   önerisini) kaldırır. settings/paralelMakineler/{kod} (settings canlı, kural değişikliği yok).
   Final Kalite Kontrol varsayılan olarak açık (birden çok iş emri aynı anda kontrol bekliyor). */
function isParalelMachine(makineLabel){
  const code = String(makineLabel||'').split(' · ')[0].trim();
  const v = ((typeof appSettings!=='undefined' && appSettings && appSettings.paralelMakineler) || {})[code];
  return v===undefined || v===null ? code==='FKK' : !!v;
}
function toggleMachineParalel(code){
  if(!session || !(session.isSuperAdmin || session.isSef)){ toast('Bu işlem için yetkin yok'); return; }
  const yeni = !isParalelMachine(code);
  DB.ref('settings/paralelMakineler/'+code).set(yeni)
    .then(()=>toast(code+(yeni ? ': aynı anda birden fazla iş açılabilir' : ': aynı anda tek iş')))
    .catch(err=>toast('Kaydedilemedi: '+((err&&err.message)||'hata')));
}
function toggleMachineFason(code){
  if(!session || !(session.isSuperAdmin || session.isSef)){ toast('Bu işlem için yetkin yok'); return; }
  const yeni = !fasonMachines[code];
  DB.ref('machines_fason/'+code).set(yeni);
  fasonMachines[code] = yeni; render(); // artık canlı dinlenmiyor, yerel kopyayı biz güncelliyoruz
}
function toggleFasonYetkisi(code){
  // DÜZELTME: Komşu fonksiyonların (toggleMachineFason/setMachineAtolye/toggleUserAtolye) hepsinde
  // olan yetki kontrolü burada atlanmıştı — fasonYetkisi, fason makinelerde başkasının işlerini
  // görme/kapatma yetkisi verdiği için bu ciddi bir boşluktu.
  if(!session || !(session.isSuperAdmin || session.isSef)){ toast('Bu işlem için yetkin yok'); return; }
  const op = STATE.operators[code] || {};
  DB.ref('operators/'+code+'/fasonYetkisi').set(!op.fasonYetkisi);
}
// Makineleri "İmalat Atölye" / "Tadilat Atölye" olarak ikiye ayırmak için (Firebase 'machines_atolye').
// Belirtilmemiş makineler varsayılan olarak İmalat Atölye sayılır.
let machineAtolye = {};
function machineAtolyeOf(code){ return machineAtolye[code]==='tadilat' ? 'tadilat' : 'imalat'; }
function setMachineAtolye(code, val){
  if(!session || !(session.isSuperAdmin || session.isSef)){ toast('Bu işlem için yetkin yok'); return; }
  DB.ref('machines_atolye/'+code).set(val);
  machineAtolye[code] = val; render(); // artık canlı dinlenmiyor, yerel kopyayı biz güncelliyoruz
}
// Personeli (hem sıradan operatörleri hem tadilat açabilen yönetici/şef hesaplarını) İmalat/Tadilat
// Atölye'ye ata — artık ikili (ya bu ya o) değil, çoklu seçim: hiçbiri/biri/ikisi de işaretlenebilir
// (0-1-2 durumu). Bir kullanıcının hem Bekleyen listesi hem Yeni Talep formundaki atölye seçeneği
// buradan türetiliyor. Hiçbiri işaretli değilse (ve eski tekil "atolye" alanı da yoksa) varsayılan
// İmalat Atölye sayılır ki kimse yanlışlıkla erişimsiz kalmasın.
function getUserAtolyeler(code){
  const op = STATE.operators[code] || {};
  if(op.isSuperAdmin) return ['imalat','tadilat']; // SuperAdmin her zaman her iki atölyeyi de görür/yönetir
  if(op.atolyeImalat===undefined && op.atolyeTadilat===undefined){
    return op.atolye==='tadilat' ? ['tadilat'] : ['imalat']; // eski tekil alan / hiç ayarlanmamış
  }
  const list = [];
  if(op.atolyeImalat) list.push('imalat');
  if(op.atolyeTadilat) list.push('tadilat');
  return list.length>0 ? list : ['imalat'];
}
function toggleUserAtolye(code, which){
  if(!session || !(session.isSuperAdmin || session.isSef)){ toast('Bu işlem için yetkin yok'); return; }
  const cur = getUserAtolyeler(code);
  const isImalat = cur.includes('imalat'), isTadilat = cur.includes('tadilat');
  DB.ref('operators/'+code).update({
    atolyeImalat: which==='imalat' ? !isImalat : isImalat,
    atolyeTadilat: which==='tadilat' ? !isTadilat : isTadilat
  });
}
/* ===================== MALZEME STOK TAKİBİ (opsiyonel modül) =====================
   Tamamen tek bir anahtarla açılıp kapanabilir (appSettings.stockTrackingEnabled).
   İki tür stok kalemi var:
   - "adet": dikdörtgen/kare gibi sabit ölçülü parçalar — düz adet sayacı (86x100x55 gibi).
   - "boy": Ø'li çubuklar — aynı kod/çapta BİRDEN FAZLA ayrı çubuk (lot) olabilir, her lotun
     kendi kalan boyu var (ör. 2344 Ø18'den 2000mm'lik ve 1500mm'lik iki ayrı çubuk). Tüketirken
     operatör HANGİ çubuktan kesileceğini seçer, kestiği mm'yi girer, o çubuğun boyu düşer.
*/
let appSettings = {};
let stockItems = {};
let stockHareketleri = {};
function stockEnabled(){ return !!appSettings.stockTrackingEnabled; }
function canManageStock(){ return !!(session && (session.isSuperAdmin || session.isSef)); }
/* Hammadde tarafı ekranlarını GÖRME (Hammadde, Malzeme Bekleyenler, Yarı Mamul, Isıl İşlem, Excel → Hammadde):
   Şef/SuperAdmin + kişi yetkisindeki "Stok · Hammadde" kutusu (08.12.2026). İşlem yetkileri canManageStock'ta kaldı. */
function stokHammaddeGor(){ return canManageStock() && (typeof isAdminTabVisible !== 'function' || isAdminTabVisible('hammaddeStok')); }
function canManageBildirimAyarlari(){
  if(!session) return false;
  if(session.isSuperAdmin) return true;
  const op = STATE.operators[session.username]||{};
  return !!(session.isAdmin && op.permBildirimYonetimi);
}
function toggleStockTracking(){
  /* 08.12.2026: modülü açıp kapamak yalnız SuperAdmin (Takım ve Karbür anahtarlarıyla aynı) — Şef de kapatabiliyordu */
  if(!(session && session.isSuperAdmin)){ toast('Stok modülünü yalnız SuperAdmin açıp kapatabilir'); render(); return; }
  DB.ref('settings/stockTrackingEnabled').set(!stockEnabled());
}
/* ===================== RESİM/ÇİZİM BULMA (opsiyonel modül) =====================
   Yerel ağdaki resim arama sunucusuna bağımlı olduğu için, sadece sunucu ayaktayken
   ve SuperAdmin tarafından istendiğinde açılabilir bir anahtarla kontrol edilir
   (appSettings.resimBulEnabled). Kapalıyken "${ico('camera',13)} Resim/Çizim Bul" butonları hiçbir
   ekranda görünmez.
*/
function resimBulEnabled(){ return !!appSettings.resimBulEnabled; }
function toggleResimBul(){
  if(!session || !session.isSuperAdmin){ toast('Bu işlem için SuperAdmin yetkisi gerekli'); return; }
  DB.ref('settings/resimBulEnabled').set(!resimBulEnabled());
}
/* ===================== UZUN DURUŞ UYARISI (opsiyonel modül) =====================
   Bir iş emri/operasyon, "Gün Sonu" dışındaki bir nedenle appSettings.uzunDurusEsikDk
   dakikadan (varsayılan 30) daha uzun süredir duruşta kalmışsa, admin ekranlarında görsel
   uyarı (Makine Matrisi'nde yanıp sönen çerçeve + üst barda sayaç rozeti) gösterilir.
   "Gün Sonu (Mesai Bitti...)" nedeni hariç tutulur çünkü o zaten beklenen/planlı bir duruştur. */
function uzunDurusUyariEnabled(){ return appSettings.uzunDurusUyariEnabled !== false; } // varsayılan: açık
function uzunDurusEsikMs(){ return (Number(appSettings.uzunDurusEsikDk) || 30) * 60000; }
function toggleUzunDurusUyari(){
  if(!canManageBildirimAyarlari()){ toast('Bu işlem için yetkin yok'); return; }
  DB.ref('settings/uzunDurusUyariEnabled').set(!uzunDurusUyariEnabled());
}
function setUzunDurusEsikDk(v){
  if(!canManageBildirimAyarlari()) return;
  const n = Math.max(1, Math.min(600, parseInt(v,10)||30));
  DB.ref('settings/uzunDurusEsikDk').set(n);
}
/* Sessiz saatler — gece vardiyası olmayan işletmelerde, o saatler arasında uzunDurusUyarisi
   fonksiyonunun (dakikada bir çalışan, en maliyetli sorgu) hiç veri çekmeden atlaması için. */
function sessizSaatlerEnabled(){ return !!appSettings.sessizSaatlerEnabled; } // varsayılan: kapalı
function toggleSessizSaatler(){
  if(!canManageBildirimAyarlari()){ toast('Bu işlem için yetkin yok'); return; }
  DB.ref('settings/sessizSaatlerEnabled').set(!sessizSaatlerEnabled());
}
function setSessizSaat(hangisi, val){ // hangisi: 'Baslangic' | 'Bitis'
  if(!canManageBildirimAyarlari()) return;
  DB.ref('settings/sessizSaat'+hangisi).set(val || null);
}
/* Tadilat tamamlandığında şeflere giden anlık bildirim — aç/kapa. */
function tadilatTamamlandiBildirimEnabled(){ return appSettings.tadilatTamamlandiBildirimEnabled !== false; } // varsayılan: açık
function toggleTadilatTamamlandiBildirim(){
  if(!canManageBildirimAyarlari()){ toast('Bu işlem için yetkin yok'); return; }
  DB.ref('settings/tadilatTamamlandiBildirimEnabled').set(!tadilatTamamlandiBildirimEnabled());
}
/* Gün başında (mesai başlangıcında) hâlâ duruşta olan işler için — Gün Sonu nedeni DAHİL —
   "lütfen makineyi devreye alınız" hatırlatması. Diğer uyarılardan farkı: eşik/süre değil,
   günün belirli bir saatinde (mesai başlangıcı + birkaç dk) TEK SEFER tetikleniyor. */
function gunBasiHatirlaticiEnabled(){ return appSettings.gunBasiHatirlaticiEnabled !== false; } // varsayılan: açık
function toggleGunBasiHatirlatici(){
  if(!canManageBildirimAyarlari()){ toast('Bu işlem için yetkin yok'); return; }
  DB.ref('settings/gunBasiHatirlaticiEnabled').set(!gunBasiHatirlaticiEnabled());
}
function setGunBasiSaat(gunTipi, val){ // gunTipi: 'HaftaIci' | 'Cumartesi' | 'Pazar'
  if(!canManageBildirimAyarlari()) return;
  DB.ref('settings/gunBasiSaat'+gunTipi).set(val || null); // boş bırakılırsa o gün tipinde çalışmaz
}
function uzunDurusluKayitlar(){
  // Normal imalat/tadilat rota kayıtları (entries) + devam eden tadilat operasyonları, birleşik liste.
  if(!uzunDurusUyariEnabled()) return [];
  const esik = uzunDurusEsikMs();
  const sonuc = [];
  entriesArray().forEach(e=>{
    if(e.status==='duruş' && e.duruşTs && !isVerimlilikDisiDurus(e.duruşNedeni)){
      const ms = nowTick - e.duruşTs;
      if(ms>=esik) sonuc.push({ tur:'entry', makine:e.makine, isEmriNo:e.isEmriNo||e.talepNo, operatorName:e.operatorName, operatorUsername:e.operatorUsername, neden:e.duruşNedeni, ms, ref:e });
    }
  });
  tadilatArray().forEach(t=>{
    tadilatOperasyonlarArray(t).forEach(op=>{
      if(op.status==='duruş' && op.duruşTs && !isVerimlilikDisiDurus(op.duruşNedeni)){
        const ms = nowTick - op.duruşTs;
        if(ms>=esik) sonuc.push({ tur:'tadilat', makine:op.makine, isEmriNo:t.uKodu, operatorName:op.operatorName, operatorUsername:op.operatorUsername, neden:op.duruşNedeni, ms, ref:op });
      }
    });
  });
  return sonuc.sort((a,b)=>b.ms-a.ms);
}
let uzunDurusModalOpen = false;
function openUzunDurusModal(){ uzunDurusModalOpen = true; render(); }
function closeUzunDurusModal(){ uzunDurusModalOpen = false; render(); }
/* ===================== UZUN SÜREDİR DEVAM EDEN UYARISI (opsiyonel modül) =====================
   uzunDurusUyarisi'nin ayna görüntüsü ama TERSİ senaryo için: operatör bir işi/tadilat
   operasyonunu "Bitir" ya da "Duraklat" demeden, status:'devam'da bırakıp gitmiş olabilir (ör.
   eve giderken unutmuş). Bu durum ne uzunDurusluKayitlar()'da (sadece 'duruş' bakıyor) ne de
   Gün Başı Hatırlatıcısı'nda (o da sadece 'duruş' bakıyor) hiç yakalanmıyordu — kayıt sessizce
   günler boyu "aktif çalışıyor" gibi görünüp raporlarda hayali süre biriktirmeye devam ediyordu.
   Eşik kasıtlı olarak duruş uyarısından çok daha yüksek (varsayılan 14 saat, normal bir vardiya +
   tolerans) — 'devam'da 30 dakika gibi kısa bir eşik gerçekten çalışılan işler için sürekli yanlış
   alarm üretirdi. Farklı bir mesaj/eylem gerektirdiği için uzunDurusUyarisi ile BİLEREK ayrı
   tutuluyor (biri "makineyi devreye al" der, bu "hâlâ açık görünüyor, unuttun mu" demeli). */
function uzunDevamEdenUyariEnabled(){ return appSettings.uzunDevamEdenUyariEnabled !== false; } // varsayılan: açık
function uzunDevamEdenEsikMs(){ return (Number(appSettings.uzunDevamEdenEsikSaat) || 14) * 3600000; }
function toggleUzunDevamEdenUyari(){
  if(!canManageBildirimAyarlari()){ toast('Bu işlem için yetkin yok'); return; }
  DB.ref('settings/uzunDevamEdenUyariEnabled').set(!uzunDevamEdenUyariEnabled());
}
function setUzunDevamEdenEsikSaat(v){
  if(!canManageBildirimAyarlari()) return;
  const n = Math.max(1, Math.min(48, parseInt(v,10)||14));
  DB.ref('settings/uzunDevamEdenEsikSaat').set(n);
}
function uzunDevamEdenKayitlar(){
  // Fason (dışarı gönderim) makineleri BİLİNÇLİ olarak dışlanıyor — bir iş fasonda günlerce
  // 'devam' durumunda kalması bug değil, ne kadar süre kaybedildiğini ölçmenin asıl yöntemi.
  // Gerçek veri: FII01/OPRT14'te 78 kayıt, hepsi bu desende — "unutulmuş iş" değil, fason'un
  // doğası. Bu filtre olmadan alarm sürekli gürültü üretir ve gerçek unutulmuş kayıtları gizler.
  if(!uzunDevamEdenUyariEnabled()) return [];
  const esik = uzunDevamEdenEsikMs();
  const sonuc = [];
  entriesArray().forEach(e=>{
    // Ham (nowTick-startTs) yerine NET süre kullanılıyor — yoksa gece boyu doğru şekilde
    // "Gün Sonu" verilmiş (excludedMs'e düşmüş) bir iş, sabah normal devam ediyor olsa bile
    // ham geçen süre eşiği aştığı için yanlışlıkla "unutulmuş" diye işaretlenirdi (bkz.
    // entryDurationBreakdown — Analiz'de zaten kullanılan aynı net hesap).
    if(e.status==='devam' && e.startTs && !isFasonMachine(e.makine)){
      const ms = entryDurationBreakdown(e).netMs;
      if(ms>=esik) sonuc.push({ tur:'entry', makine:e.makine, isEmriNo:e.isEmriNo||e.talepNo, operatorName:e.operatorName, operatorUsername:e.operatorUsername, ms, ref:e });
    }
  });
  tadilatArray().forEach(t=>{
    tadilatOperasyonlarArray(t).forEach(op=>{
      if(op.status==='devam' && op.baslamaTs && !isFasonMachine(op.makine)){
        const ms = tadilatOpDurationBreakdown(op).netMs;
        if(ms>=esik) sonuc.push({ tur:'tadilat', makine:op.makine, isEmriNo:t.uKodu, operatorName:op.operatorName, operatorUsername:op.operatorUsername, ms, ref:op });
      }
    });
  });
  return sonuc.sort((a,b)=>b.ms-a.ms);
}
let uzunDevamEdenModalOpen = false;
function openUzunDevamEdenModal(){ uzunDevamEdenModalOpen = true; render(); }
function closeUzunDevamEdenModal(){ uzunDevamEdenModalOpen = false; render(); }
function stockItemsArray(){ return Object.entries(stockItems).map(([id,v])=>({id, ...v})).sort((a,b)=>(a.kod||'').localeCompare(b.kod||'')); }
function lotsArray(item){ return Object.entries(item.lots||{}).map(([id,v])=>({id, ...v})).sort((a,b)=>(b.boy||0)-(a.boy||0)); }
/* KESİK PARÇA (01.12.2026, kullanıcı: "8620 Ø130 28 mm 10 adet kesik geliyor, stoğa girerken adet giremiyorum; 1000 mm
   geldi ama kaç adet geldi?"): bir çubuk kaydı (lot) kesik parça da olabilir — lot.kesik = { parcaBoy, adet }, lot.boy =
   parcaBoy × adet (Malzeme Bekleyenler / stok mm hesabı aynen çalışsın). Kesimde testere payı yok, adet düşer. */
function lotKesikMi(l){ return !!(l && l.kesik && Number(l.kesik.parcaBoy) > 0); }
function lotYazi(l, birim){
  const b = birim || 'mm';
  return lotKesikMi(l) ? `${Math.max(0, Math.round(Number(l.kesik.adet) || 0))} adet × ${l.kesik.parcaBoy} ${b} (kesik)` : `${l.boy} ${b}`;
}
function lotBul(deger){
  const [iid, lid] = String(deger || '').split('::');
  const it = lid && typeof stockItems !== 'undefined' && stockItems ? stockItems[iid] : null;
  return it && it.lots ? it.lots[lid] || null : null;
}
// Bir isEmriNo için daha önce hiç kayıt açılmamışsa "ilk operasyon"dur — hammadde tüketimi
// sadece bu noktada sorulur, rotanın sonraki adımlarında tekrar sorulmaz.
/* talepNo verilirse (07.10.2026): yalnız AYNI iş emrinin kayıtlarına bakılır — önceden U koduna
   bakıldığı için aynı CANIAS kodu ikinci kez üretime girdiğinde hammadde kutusu hiç çıkmıyordu.
   Birleşme (eksiz U kodu) dalları olan bir iş emrinde ilk operasyon sayılmaz: malzeme dallarda
   tüketildi. */
function isFirstOperationFor(isEmriNo, talepNo){
  if(!isEmriNo) return true;
  /* Test kodu (DENEME) her seferinde ilk operasyon sayılır — denemeler birikince hammadde kutusu
     kayboluyordu; kullanıcı isteği 07.10.2026. */
  if(baseIsEmriNo(isEmriNo) === TEST_ISEMRI_NO) return true;
  const t = String(talepNo || '').trim().toUpperCase();
  if(!t) return !entriesArray().some(e => e.isEmriNo === isEmriNo);
  const ie = String(isEmriNo).toUpperCase(), base = baseIsEmriNo(ie), anaMi = base === ie;
  return !entriesArray().some(e => {
    if(String(e.talepNo || '').trim().toUpperCase() !== t) return false;
    return e.isEmriNo === isEmriNo || (anaMi && baseIsEmriNo(e.isEmriNo) === base);
  });
}
/* ===================== KISMİ AKTARIM (FAZ 5 / MADDE 7) =====================
   Bir iş emrinin, mevcut operasyonu tam bitmeden ELİNDEKİ HAZIR ADEDİ bir sonraki operasyona
   aktarabilme özelliği. Mantık: mevcut kayıttan bir "parti" (kısmi adet) koparılıp AYRI bir
   kayıt olarak "tamamlandi, son operasyon değil" şeklinde işaretlenir; orijinal kayıt kalan
   adetle çalışmaya devam eder. Biri o iş emrini tekrar açtığında (aynı Talep No ile), bekleyen
   parti varsa otomatik olarak ona bağlanır (parentEntryId) — ayrı bir "bekleyen partiler" ekranı
   AÇMADAN, mevcut "Talep No'yu tekrar gir" akışına sessizce entegre olur.
   partiRootId: aynı soydan gelen TÜM kayıtların (orijinal + tüm parçaları) paylaştığı ortak kök
   id — Tamamlanan Kodlar/Excel/Rapor'da hepsi TEK bir iş emri olarak gruplanabilsin diye.
   parentEntryId: bu kayıt hangi kayıttan koptu/devam ediyor (soy ağacı, sadece iç mantık için).
*/
let kismiAktarId = null;
function openKismiAktar(id){
  const e = STATE.entries[id]; if(!e) return;
  if(e.sonOperasyon){ toast('Son operasyon olarak işaretli işlerde kısmi aktarım yapılmaz — bu, rotayı kapatan adımdır.'); return; }
  kismiAktarId = id;
  render();
}
function cancelKismiAktar(){ kismiAktarId = null; render(); }
// Bu iş emri (isEmriNo) için "tamamlanmış ama son operasyon değil VE henüz kimse devam etmemiş"
// bekleyen bir parti var mı? Varsa, yeni açılan kayıt otomatik olarak ona (parentEntryId ile) bağlanır.
function findPendingParti(isEmriNo){
  if(!isEmriNo) return null;
  const all = entriesArray();
  const claimedParentIds = new Set(all.filter(e=>e.parentEntryId).map(e=>e.parentEntryId));
  return all.find(e => e.isEmriNo===isEmriNo && e.partiRootId && e.status==='tamamlandi' && !e.sonOperasyon && !claimedParentIds.has(e.id)) || null;
}
// Rapor ekranında "unutulmasın" diye gösterilecek — hiç kimsenin henüz devralmadığı, bekleyen
// TÜM partileri döner (Tadilat modülündeki "gölgede kalan iş" uyarısıyla aynı mantık).
function pendingPartiList(){
  const all = entriesArray();
  const claimedParentIds = new Set(all.filter(e=>e.parentEntryId).map(e=>e.parentEntryId));
  return all.filter(e => e.partiRootId && e.status==='tamamlandi' && !e.sonOperasyon && !claimedParentIds.has(e.id));
}
function confirmKismiAktar(id){
  const e = STATE.entries[id]; if(!e) return;
  const miktarRaw = (document.getElementById('kismi-aktar-adet')?.value||'').trim();
  const miktar = Number(miktarRaw);
  const mevcut = Number(e.adet)||0;
  if(!miktarRaw || !Number.isFinite(miktar) || miktar<=0){ toast('Geçerli bir adet girin'); return; }
  if(!Number.isInteger(miktar)){ toast('Adet tam sayı olmalı'); return; }
  if(miktar>=mevcut){ toast(`Kalan adedin tamamını (${mevcut}) aktaracaksan "Bitir" kullan — Kısmi Aktar sadece BİR KISMINI ayırmak içindir.`); return; }
  const now = Date.now();
  const rootId = e.partiRootId || e.id; // ilk kez bölünüyorsa bu kayıt kendisi kök olur
  const kalan = mevcut - miktar;
  const childId = uid();
  const childEntry = {
    isEmriNo: e.isEmriNo, talepNo: e.talepNo||'', makine: e.makine,
    malzemeCinsi: e.malzemeCinsi||'', capBoy: e.capBoy||'', not: e.not||'',
    adet: String(miktar), sonOperasyon:false,
    operatorUsername: e.operatorUsername, operatorName: e.operatorName,
    startedByUsername: e.startedByUsername||e.operatorUsername, startedByName: e.startedByName||e.operatorName,
    startTs: e.startTs, endTs: now, status:'tamamlandi',
    duruşToplamMs:0, excludedMs:0,
    partiRootId: rootId, parentEntryId: e.id
  };
  /* Fason ısıl paket bilgisi (16.10.2026 hata taraması): aktarılan kısım da aynı paketin parçası — tür,
     sertlik, paket ve istek no taşınır; iş emri kg'si adede göre bölünür. Yoksa kalan kayıtta
     "1 adet kg" katlanıyor (kg aynı, adet azalmış), aktarılan kısım da listede bilgisiz paket görünüyordu. */
  ['fasonIsilTur', 'fasonIsilSertlik', 'fasonIs', 'fasonPaket', 'fasonIstekNo'].forEach(k => { if(e[k] != null) childEntry[k] = e[k]; });
  const updates = {};
  if(Number(e.fasonKg) > 0){
    const kgCocuk = Math.round(Number(e.fasonKg) * miktar / mevcut * 1000) / 1000;
    childEntry.fasonKg = kgCocuk;
    updates['entries/'+id+'/fasonKg'] = Math.round((Number(e.fasonKg) - kgCocuk) * 1000) / 1000;
  }
  updates['entries/'+childId] = childEntry;
  updates['entries/'+id+'/adet'] = String(kalan);
  updates['entries/'+id+'/partiRootId'] = rootId;
  DB.ref().update(updates).then(()=>{
    kismiAktarId = null;
    bigToast(`${miktar} adet bir sonraki operasyona aktarıldı — ${kalan} adet ile burada devam ediyorsun.`);
    render();
  }).catch(err=>{ console.error(err); toast('Aktarılamadı: '+(err&&err.message||'hata')); });
}
// Forma tek bir düz liste olarak basılacak seçenekler: adet kalemleri tek seçenek, boy kalemleri
// HER LOT ayrı bir seçenek olarak (operatör hangi çubuğu kullanacağını doğrudan seçsin).
function stockConsumableOptions(){
  const opts = [];
  stockItemsArray().forEach(it=>{
    if(it.tur==='boy'){
      /* STOKSUZ ÇUBUK (15.10.2026, kullanıcı onayı): 253 çubuk kaleminin hiçbirinde kayıtlı çubuk yoktu,
         operatör (ör. testerede Ali Bilici) yalnız adet kalemleri görüyor, hammaddeyi atlıyordu. Kayıtlı
         çubuk yoksa kalem yine seçilebilir; kesilen boy yalnız TÜKETİM olarak iş emrine yazılır, stok
         düşülmez (bkz. consumeStock). Çubuk stoğu girilmeye başlanınca kendiliğinden stoklu akış. */
      if(!lotsArray(it).length){
        opts.push({
          value: it.id, itemId: it.id, lotId: null, tur:'boy', stoksuz: true,
          label: `${it.kod}${it.cap?' '+it.cap:''} · parça boyunu yaz (çubuk stoğu tutulmuyor)${it.caniasBekliyor && !stokCanias(it) ? ' · KOD YOK' : ''}`,
          remaining: null, birim: it.birim||'mm'
        });
        return;
      }
      lotsArray(it).forEach(lot=>{
        opts.push({
          value: it.id+'::'+lot.id, itemId: it.id, lotId: lot.id, tur:'boy', kesik: lotKesikMi(lot) ? lot.kesik : null,
          label: `${it.kod}${it.cap?' '+it.cap:''} · ${lotKesikMi(lot) ? lotYazi(lot, it.birim) : lot.boy+(it.birim||'mm')} kaldı${it.caniasBekliyor && !stokCanias(it) ? ' · KOD YOK' : ''}`,
          remaining: lot.boy, birim: it.birim||'mm'
        });
      });
    } else {
      opts.push({
        value: it.id, itemId: it.id, lotId: null, tur:'adet',
        label: `${hammaddeGosterimAdi(it)} (mevcut: ${it.miktar} ${it.birim||'adet'})`,
        remaining: it.miktar, birim: it.birim||'adet', mode: it.mode
      });
    }
  });
  return opts;
}
function stockOptionByValue(val){ return stockConsumableOptions().find(o=>o.value===val) || null; }
/* İlk Operasyon hammadde seçimini QR ile de yapabilsin diye — CANİAS koduna göre eşleştiriyor
   (isim'in sonundaki "(KOD)" parçasından, bkz. malzemeCaniasFromIsim), Kod ile Giriş'teki mal
   kabul akışıyla aynı mantık. CANİAS'ı olmayan kalemlerde (boy takipli çelik gibi) kod alanına
   düşülür. Boy takipli kalemde aynı kod+çap'ta birden fazla çubuk (lot) eşleşirse OTOMATİK
   SEÇİM YAPILMAZ — hangi fiziksel çubuğun tarandığı QR'dan anlaşılamaz, operatör elle seçsin. */
function stockOptionByScanCode(code){
  code = String(code||'').trim().toUpperCase();
  if(!code) return { status:'empty' };
  const matches = stockConsumableOptions().filter(o=>{
    const item = stockItems[o.itemId]; if(!item) return false;
    const canias = stokCanias(item);
    return canias ? canias===code : String(item.kod||'').trim().toUpperCase()===code;
  });
  if(matches.length===1) return { status:'ok', option: matches[0] };
  if(matches.length===0) return { status:'none' };
  return { status:'multi', options: matches };
}
function stockScanUygula(setStockItemId){
  openQrScanner(function(code){
    const r = stockOptionByScanCode(code);
    if(r.status==='ok'){ setStockItemId(r.option.value); toast('Seçildi: '+r.option.label); }
    else if(r.status==='multi'){ toast(`"${code}" için ${r.options.length} çubuk eşleşti — listeden elle seçin`); }
    else { toast(`"${code}" ile eşleşen hammadde bulunamadı`); }
    render();
  });
}
/* V1 (13.10.2026 — dış inceleme): stok "oku-hesapla-yaz" ile ve dört ayrı yazmayla düşülüyordu;
   iki operatör aynı anda aynı çubuktan kesince biri kayboluyor, bağlantı koparsa stok düşüp hareket
   yazılmayabiliyordu. Artık sunucu tarafı azaltma (increment, çevrimdışında da sıraya girer) ve
   stok + meta + hareket TEK yazmada. */
function stokAzalt(n){ return (typeof firebase !== 'undefined' && firebase.database && firebase.database.ServerValue) ? firebase.database.ServerValue.increment(n) : null; }
/* Stoksuz çubuktan tüketim onayı (15.10.2026, kullanıcı: "stoksuz malzemeden tüketim yapılıyor pop up çıksın").
   satirlar: [{ itemId, lotId, miktar, etiket }] — stoksuz olmayanlar atlanır; hiç yoksa sormadan true. */
function stoksuzTuketimOnay(satirlar){
  const l = (satirlar || []).filter(s => { const it = stockItems[s.itemId]; return it && it.tur === 'boy' && !s.lotId && Number(s.miktar) > 0; });
  if(!l.length) return true;
  const nl = String.fromCharCode(10);
  return confirm('⚠ STOKSUZ MALZEMEDEN TÜKETİM' + nl + nl
    + l.map(s => { const it = stockItems[s.itemId]; return '• ' + [it.kod, it.cap].filter(Boolean).join(' ') + ' — ' + s.miktar + ' ' + (it.birim || 'mm') + (s.etiket ? ' (' + s.etiket + ')' : ''); }).join(nl)
    + nl + nl + 'Bu malzemenin çubuk stoğu tutulmuyor: kesim iş emrine yazılacak ama stoktan düşülmeyecek.' + nl + 'Devam edilsin mi?');
}
/* KESİM = 1 PARÇA BOYU × ADET (25.11.2026, kullanıcı — MRP hazırlığı). "Kesilen boy" sorulunca kimi 1 parçanın
   boyunu, kimi toplamı yazıyordu (İ.E.≥2 çıkışların 133'ü parça, 111'i toplam gibi): stoklu çubukta stok eksik
   düşüyor, tüketimden reçete öğrenilemiyordu. Artık çubukta 1 parçanın boyu soruluyor; uygulama adetle çarpıp
   testere payını (parça başı MALZEME_KESIM_PAYI_MM — Malzeme Bekleyenler'deki hesapla aynı) ekliyor. Hareketin
   miktarı TOPLAM kalır (stok, maliyet, BOM ekranı aynen okur); parcaBoy/adet/kesimPayi ayrıca yazılır. */
function kesimToplami(parcaBoy, adet, itemId){
  const p = Number(String(parcaBoy == null ? '' : parcaBoy).replace(',', '.')) || 0;
  const n = Math.max(1, Math.round(Number(adet) || 0) || 1);
  const yok = (typeof testerePayiYokMu === 'function' && testerePayiYokMu(String(itemId || '').split('::')[0])) || lotKesikMi(lotBul(itemId));   // HARDOX / kesik parça: kerf yok
  const pay = yok ? 0 : (typeof MALZEME_KESIM_PAYI_MM !== 'undefined' ? MALZEME_KESIM_PAYI_MM : 3) * n;
  return { parcaBoy: p, adet: n, kesimPayi: pay, toplam: p > 0 ? Math.round((p * n + pay) * 100) / 100 : 0 };
}
/* BİRDEN ÇOK ÇUBUKTAN KESİM (07.12.2026, kullanıcı: "aynı işe birden farklı çubuklardan parça çıkılamıyor — 300 mm ve
   500 mm çubuk, 2 adet × 260 mm: biri 40, diğeri 240 kalmalı"). Operatör seçili çubuğa ek olarak aynı kalemin başka
   çubuklarından kaç adet kestiğini girer; kalan adet seçili çubuktan kesilir. Her çubuk kendi hareketini yazar (parça
   boyu aynı, testere payı her çubukta kesim başına). Saf: anaDeger 'itemId::lotId', ekler [{deger, adet}].
   Dönüş { satirlar:[{deger, adet}] } ya da { hata }. Başka kaleme ait / artık olmayan ek çubuklar yok sayılır. */
function cubukDagilimi(anaDeger, ekler, adetToplam){
  const ana = String(anaDeger || ''), [iid, lid] = ana.split('::');
  const n = Math.round(Number(adetToplam) || 0);
  if(!lid) return { satirlar: [] };
  const it = typeof stockItems !== 'undefined' && stockItems ? stockItems[iid] : null;
  const ek = (ekler || []).filter(e => e && e.deger && String(e.deger).split('::')[0] === iid && it && it.lots && it.lots[String(e.deger).split('::')[1]]);
  if(!ek.length) return { satirlar: [{ deger: ana, adet: n }] };
  const gorulen = new Set([ana]); let ekTop = 0;
  for(const e of ek){
    const a = Math.round(Number(e.adet) || 0);
    if(!(a > 0)) return { hata: 'Ek çubuktan kaç adet kesildiğini girin' };
    if(gorulen.has(e.deger)) return { hata: 'Aynı çubuk iki kez seçilmiş' };
    gorulen.add(e.deger); ekTop += a;
  }
  if(!(n > ekTop)) return { hata: `Toplam adet (${n || 0}), ek çubuklardan kesilen ${ekTop} adetten fazla olmalı — seçili çubuktan en az 1 adet kesilir` };
  return { satirlar: [{ deger: ana, adet: n - ekTop }].concat(ek.map(e => ({ deger: String(e.deger), adet: Math.round(Number(e.adet)) }))) };
}
function kesimOzetYazi(parcaBoy, adet, stoksuz, itemId){
  const k = kesimToplami(parcaBoy, adet, itemId);
  if(!(k.parcaBoy > 0)) return '1 parçanın boyunu yaz — uygulama adetle çarpar, testere payını ekler';
  if(!(Math.round(Number(adet) || 0) > 0)) return k.parcaBoy + ' mm × ? adet — adet girilince toplam hesaplanır';
  return k.parcaBoy + ' mm × ' + k.adet + ' adet' + (k.kesimPayi ? ' + ' + k.kesimPayi + ' mm testere payı' : ' (testere payı yok)') + ' = ' + k.toplam + ' mm ' + (stoksuz ? 'iş emrine yazılacak' : 'stoktan düşülecek');
}
/* Yazarken yalnız özet satırı güncellenir — formu yeniden çizmek telefonda klavyeyi kapatıyordu */
function kesimOzetGuncelle(elId, parcaBoy, adet, stoksuz, itemId){
  const el = typeof document !== 'undefined' && document.getElementById(elId);
  if(el) el.textContent = kesimOzetYazi(parcaBoy, adet, stoksuz, itemId);
}
/* ÇIKIŞ → REÇETE (25.11.2026, kullanıcı): her kesim o ürünün (U kodu) reçetesini günceller — tekrar eden işte
   hammadde ve parça boyu kendiliğinden gelir, MRP bu reçeteyle hesaplar. Önceden reçete yalnız Malzeme
   Bekleyenler'den doluyordu (195 mamul), 336 mamulde çıkış vardı. Kurallar: standart (BOM + Rota) varsa
   dokunulmaz; _ZARF/_ELMAS dalı ana ürünün reçetesini ezmez; çubukta birimBasina = parça boyu, adetli
   kalemde = miktar / adet; hammadde değiştiyse gözlem sayısı baştan. Saf fonksiyon — alanları döndürür. */
function kesimReceteAlanlari(isEmriNo, talepNo, item, itemId, miktar, meta, eski, kim, ts){
  const kod = String(isEmriNo || '').trim().toUpperCase();
  if(!kod || !item || !itemId || /_(ZARF|ELMAS)$/.test(kod) || kod === TEST_ISEMRI_NO) return null;
  const r = eski || {};
  if(r.standart) return null;
  const boy = item.tur === 'boy', n = Math.round(Number(meta && meta.adet) || 0);
  const birimBasina = boy ? (Number(meta && meta.parcaBoy) || 0) : (n > 0 ? Math.round(Number(miktar) / n * 10000) / 10000 : 0);
  if(!(birimBasina > 0)) return null;
  return {
    hammaddeId: itemId, hammaddeKod: typeof hammaddeEtiket === 'function' ? hammaddeEtiket(item) : (item.kod || ''),
    birim: boy ? (item.birim || 'mm') : (item.birim || 'adet'), birimBasina,
    gozlemSayisi: (r.hammaddeId === itemId ? Number(r.gozlemSayisi) || 0 : 0) + 1,
    sonTs: ts, sonKullanan: kim, sonIsEmri: talepNo || '', kaynak: 'kesim'
  };
}
function kesimEkleri(hareket, yazma, item, itemId, miktar, meta, ts){
  if(Number(meta.parcaBoy) > 0){ hareket.parcaBoy = Number(meta.parcaBoy); hareket.kesimPayi = Number(meta.kesimPayi) || 0; }
  if(Math.round(Number(meta.adet) || 0) > 0) hareket.adet = Math.round(Number(meta.adet));
  if(typeof hammaddeRecete === 'undefined' || (typeof hammaddeReceteReady !== 'undefined' && !hammaddeReceteReady)) return;   // reçete yüklenmeden yazılmaz — standardı göremezdi
  const mamul = String(meta.isEmriNo || '').trim().toUpperCase();
  const f = kesimReceteAlanlari(meta.isEmriNo, meta.talepNo, item, itemId, miktar, meta, hammaddeRecete[mamul], session.username, ts);
  if(!f) return;
  Object.entries(f).forEach(([k, v]) => { yazma['hammaddeRecete/' + mamul + '/' + k] = v; });   // alan alan: karbür / rota dalları silinmez
  hammaddeRecete[mamul] = { ...(hammaddeRecete[mamul] || {}), ...f };
}
function consumeStock(itemId, lotId, miktar, meta){
  if(!itemId || !miktar) return;
  const item = stockItems[itemId]; if(!item) return;
  meta = meta || {};
  const now = Date.now(), hid = uid(), yazma = {};
  let hareket;
  if(item.tur==='boy' && !lotId){
    /* Stoksuz çubuk: stok düşülmez (çubuk kaydı yok), yalnız tüketim hareketi — BOM / maliyet / hammaddesiz listesi bunu okur */
    hareket = {
      itemId, lotId: null, stoksuz: true, itemKod: item.kod||'', itemIsim: `${item.cap||''} (stoksuz kesim)`, miktar: -Number(miktar), birim: item.birim||'mm',
      isEmriNo: meta.isEmriNo||'', talepNo: meta.talepNo||'', operatorUsername: session.username, operatorName: session.displayName, ts: now
    };
    yazma['stockItems/'+itemId+'/sonHareketTs'] = now;
    yazma['stockItems/'+itemId+'/sonHareketAciklama'] = 'Kesim (stoksuz)'+(meta.isEmriNo?' · '+meta.isEmriNo:'');
    kesimEkleri(hareket, yazma, item, itemId, miktar, meta, now);
    yazma['stockHareketleri/'+hid] = hareket;
    DB.ref().update(yazma).catch(err=>toast('Tüketim yazılamadı: '+((err && err.message)||'hata')));
    stockHareketleri[hid] = hareket;
    return;
  }
  if(item.tur==='boy' && lotId){
    const lot = (item.lots||{})[lotId]; if(!lot) return;
    const inc = stokAzalt(-Number(miktar));
    yazma[`stockItems/${itemId}/lots/${lotId}/boy`] = inc != null ? inc : (Number(lot.boy)||0) - Number(miktar);
    if(lotKesikMi(lot)){   // kesik parça: kaç adet alındıysa o kadar düşer
      const al = Math.round(Number(meta.adet) || 0) || Math.round(Number(miktar) / Number(lot.kesik.parcaBoy)) || 1;
      yazma[`stockItems/${itemId}/lots/${lotId}/kesik/adet`] = Math.max(0, Math.round(Number(lot.kesik.adet) || 0) - al);
    }
    hareket = {
      itemId, lotId, itemKod: item.kod||'', itemIsim: `${item.cap||''} (${lotKesikMi(lot) ? lotYazi(lot, item.birim) : lot.boy+(item.birim||'mm')+' çubuk'})`, miktar: -Number(miktar), birim: item.birim||'mm',
      isEmriNo: meta.isEmriNo||'', talepNo: meta.talepNo||'', operatorUsername: session.username, operatorName: session.displayName, ts: now
    };
  } else {
    const inc = stokAzalt(-Number(miktar));
    yazma['stockItems/'+itemId+'/miktar'] = inc != null ? inc : (Number(item.miktar)||0) - Number(miktar);
    hareket = {
      itemId, itemKod: item.kod||'', itemIsim: item.isim||'', miktar: -Number(miktar), birim: item.birim||'',
      isEmriNo: meta.isEmriNo||'', talepNo: meta.talepNo||'', operatorUsername: session.username, operatorName: session.displayName, ts: now
    };
  }
  yazma['stockItems/'+itemId+'/sonHareketTs'] = now;   // Genel Bakış "Son Hareket" sütunu için denormalize alan
  yazma['stockItems/'+itemId+'/sonHareketAciklama'] = 'Üretim tüketimi'+(meta.isEmriNo?' · '+meta.isEmriNo:'');
  kesimEkleri(hareket, yazma, item, itemId, miktar, meta, now);
  yazma['stockHareketleri/'+hid] = hareket;
  DB.ref().update(yazma).catch(err=>toast('Stok düşülemedi: '+((err && err.message)||'hata')));
  stockHareketleri[hid] = hareket; // artık canlı dinlenmiyor (bkz. loadStockHareketleri), yerel kopyayı biz güncelliyoruz
}
/* HAMMADDE İADESİ (13.10.2026, kullanıcı: "kaydı silerek yapıyorduk ama iade daha mantıklı").
   Yanlış / fazla stok çıkışı silinmez: aynı iş emrine + yazan bir iade hareketi açılır, stok geri
   artar, asıl harekette iadeEdilen birikir. BOM + Rota ve maliyet, iş emrinin tüketiminden iadeyi düşer.
   Çubukta: çubuk duruyorsa boyuna eklenir; yoksa iade edilen boyda yeni çubuk açılır. */
function stokIadeEt(hid){
  if(!canManageStock()){ toast('İadeyi Şef ya da SuperAdmin yapabilir'); return; }
  const h = stockHareketleri[hid]; if(!h || !(Number(h.miktar) < 0)) return;
  const item = stockItems[h.itemId]; if(!item){ toast('Kalem bulunamadı (silinmiş olabilir)'); return; }
  const kalan = Math.abs(Number(h.miktar)) - (Number(h.iadeEdilen)||0);
  if(!(kalan > 0)){ toast('Bu çıkışın tamamı zaten iade edilmiş'); return; }
  const girdi = prompt(`${h.itemKod||''} · ${h.talepNo||h.isEmriNo||''}\nİade edilecek miktar (${h.birim||''}) — en fazla ${kalan}:`, String(kalan));
  if(girdi == null) return;
  const x = Number(String(girdi).replace(',', '.'));
  if(!(x > 0) || x > kalan){ toast('Geçerli bir miktar girin (0 – '+kalan+')'); return; }
  const now = Date.now(), yeniHid = uid(), yazma = {};
  let lotId = h.lotId || null;
  if(item.tur==='boy'){
    if(lotId && (item.lots||{})[lotId]){
      const inc = stokAzalt(x); yazma[`stockItems/${h.itemId}/lots/${lotId}/boy`] = inc != null ? inc : (Number(item.lots[lotId].boy)||0) + x;
    } else { lotId = uid(); yazma[`stockItems/${h.itemId}/lots/${lotId}`] = { boy: x, eklenmeTs: now, kaynak: 'iade' }; }
  } else {
    const inc = stokAzalt(x); yazma['stockItems/'+h.itemId+'/miktar'] = inc != null ? inc : (Number(item.miktar)||0) + x;
  }
  const iadeHareket = { itemId: h.itemId, lotId, itemKod: h.itemKod||'', itemIsim: h.itemIsim||'', miktar: x, birim: h.birim||'',
    tip: 'iade', iadeOf: hid, isEmriNo: h.isEmriNo||'', talepNo: h.talepNo||'', aciklama: 'İade — yanlış / fazla çıkış',
    operatorUsername: session.username, operatorName: session.displayName, ts: now };
  yazma['stockHareketleri/'+yeniHid] = iadeHareket;
  yazma['stockHareketleri/'+hid+'/iadeEdilen'] = (Number(h.iadeEdilen)||0) + x;
  yazma['stockItems/'+h.itemId+'/sonHareketTs'] = now;
  yazma['stockItems/'+h.itemId+'/sonHareketAciklama'] = 'İade'+(h.talepNo||h.isEmriNo ? ' · '+(h.talepNo||h.isEmriNo) : '');
  DB.ref().update(yazma).then(()=>{
    stockHareketleri[yeniHid] = iadeHareket; stockHareketleri[hid] = { ...h, iadeEdilen: (Number(h.iadeEdilen)||0) + x };
    if(typeof bomRotaVeri !== 'undefined' && bomRotaVeri.stok){ bomRotaVeri.stok[yeniHid] = iadeHareket; bomRotaVeri.ts = Date.now(); }
    toast(x+' '+(h.birim||'')+' iade edildi — stoğa geri eklendi'); render();
  }).catch(err=>toast('İade kaydedilemedi: '+((err && err.message)||'hata')));
}
/* ---------- Kod ile Giriş (mal kabul) — SuperAdmin/Şef ----------
   Tadilat'taki "Malzeme Ara" modalıyla (bkz. js/catalog.js malzemeLikeMatch, ui/catalog-ui.js
   renderMalzemeAramaModal) AYNI arama deneyimi: tek kutuya kelimeler boşlukla, sırasız yazılır
   (ya da Canias alışkanlığı için %joker%), eşleşenler ANINDA liste olarak aşağıda çıkar,
   tıklayınca seçilir — ayrı bir "Ara" tuşuna basmaya ya da kodu harfiyen bilmeye gerek yok.
   stockItems zaten bellek-içi (canlı dinleniyor), ayrıca Firebase okuması YAPILMIYOR. TEK giriş
   noktası — hem adet takipli kalemler (mal kabul: adet+not+sipariş açık) hem boy takipli
   çubuklar (yeni çubuk ekleme) burada; Durum ekranında artık sadece düzeltme/silme var, giriş yok. */
let stokGirisArama = '';
let stokGirisFoundId = null;
let stokGirisMiktar = 1;
let stokGirisNot = '';
let stokGirisSiparisAcik = false;
let stokGirisCubukBoyu = '';
let stokGirisKesik = false, stokGirisParcaBoy = '', stokGirisParcaAdet = '';   // kesik parça girişi (01.12.2026)
function stokGirisKesikSec(v){ stokGirisKesik = !!v; render(); }
function stokGirisKesikOzet(){
  const p = Number(String(stokGirisParcaBoy||'').replace(',', '.')) || 0, n = Math.round(Number(stokGirisParcaAdet) || 0);
  return p > 0 && n > 0 ? `${n} adet × ${p} mm = ${Math.round(p * n * 100) / 100} mm stoğa girer (siparişin teslimi bu mm ile sayılır). Kesimde testere payı eklenmez.` : 'Kesik gelen parça: bir parçanın boyu ve kaç adet geldiği.';
}
let stokGirisIstekKapat = {}; // { istekNo: true } — bu giriş hangi açık malzeme siparişinin teslimi (06.10.2026)
/* Girişten sonra işaretli siparişleri "geldi" yap. */
function stokGirisIstekleriKapat(itemId, girilenMiktar){
  const nolar = Object.keys(stokGirisIstekKapat).filter(k=>stokGirisIstekKapat[k]);
  stokGirisIstekKapat = {};
  if(!nolar.length || typeof malzemeIstekGeldiYaz!=='function') return;
  /* Kısmi teslim (15.10.2026): tek sipariş işaretliyse girilen miktar o siparişe teslim sayılır;
     birden çok işaretliyse (hangisine ne kadar belli değil) hepsi tamamen geldi sayılır. */
  if(nolar.length===1 && Number(girilenMiktar)>0){ malzemeIstekGeldiYaz(nolar[0], itemId, false, Number(girilenMiktar)); return; }
  nolar.forEach(no=>malzemeIstekGeldiYaz(no, itemId, true));
  toast('Sipariş geldi olarak işaretlendi: '+nolar.join(', '));
}
/* Seçili kalemin açık malzeme siparişleri — Stok Girişi'nde "teslim" kutuları. */
function stokGirisIstekKutulariHtml(itemId){
  if(typeof malzemeAcikIstekler!=='function') return '';
  if(typeof ensureMalzemeBekleyenLoaded==='function') ensureMalzemeBekleyenLoaded();
  const liste = malzemeAcikIstekler(itemId); if(!liste.length) return '';
  return `<div class="notice" style="--nc:var(--warn);margin:0 0 12px;padding:9px 12px"><div class="notice-sub">
    <b>Bu malzemenin açık siparişi var.</b> Bu giriş siparişin teslimiyse işaretli bırak — girilen miktar o siparişe teslim sayılır, tamamı gelince sipariş kapanır (kısmi gelirse kalanı yolda kalır). Sipariş dışı bir girişse işareti kaldır:
    ${liste.map(s=>`<label style="display:flex;align-items:center;gap:8px;margin-top:6px;cursor:pointer">
      <input type="checkbox" style="width:auto" ${stokGirisIstekKapat[s.istekNo]?'checked':''} onchange="stokGirisIstekKapat['${escJs(s.istekNo)}']=this.checked">
      İstek <b class="mono">${esc(s.istekNo)}</b> · ${s.miktar==null?'miktar bilinmiyor':s.miktar+' '+esc(s.birim||'')+(s.gelen>0?` (${s.gelen} geldi, ${s.kalan} yolda)`:'')} · ${s.bagli.length} iş emri bekliyor</label>`).join('')}
  </div></div>`;
}
function stockGirisAramaSonuclar(){
  const q = stokGirisArama.trim();
  if(!q) return [];
  /* 01.10.2026: malzemeLikeMatch yerine hammaddeAra — aynı kelime/%joker% kuralı, artı Ø'süz
     yazım ("4140 25"), Türkçe ı/İ ve en iyi eşleşme başta (bkz. js/catalog.js). */
  return hammaddeAra(stockItemsArray(), q).slice(0,50);
}
function stockGirisSecKalem(itemId){
  const it = stockItems[itemId]; if(!it) return;
  stokGirisFoundId = itemId;
  stokGirisMiktar = 1;
  stokGirisNot = '';
  stokGirisSiparisAcik = !!it.siparisAcik;
  stokGirisCubukBoyu = '';
  stokGirisKesik = false; stokGirisParcaBoy = ''; stokGirisParcaAdet = '';
  stokGirisIstekKapat = {};
  /* Tek açık sipariş varsa teslim kutusu işaretli gelir (01.12.2026): "Geldi" artık yalnız burada; unutulursa
     sipariş sonsuza dek "yolda" kalırdı. Giriş sipariş değilse (sayım düzeltmesi vb.) işaret kaldırılır. */
  const acikIstek = typeof malzemeAcikIstekler === 'function' ? malzemeAcikIstekler(itemId) : [];
  if(acikIstek.length === 1) stokGirisIstekKapat[acikIstek[0].istekNo] = true;
  render();
}
function stokGirisScanQr(){
  openQrScanner(function(kod){
    stokGirisArama = kod;
    const exact = stockItemsArray().find(it=>String(it.kod||'').trim().toUpperCase()===String(kod||'').trim().toUpperCase());
    if(exact) stockGirisSecKalem(exact.id); else render();
  });
}
function stokGirisGeriDon(){
  stokGirisFoundId = null; stokGirisArama = '';
  stokGirisMiktar = 1; stokGirisNot = ''; stokGirisSiparisAcik = false; stokGirisCubukBoyu = '';
  stokGirisKesik = false; stokGirisParcaBoy = ''; stokGirisParcaAdet = '';
  render();
}
function stokGirisMiktarDegistir(delta){
  stokGirisMiktar = Math.max(1, (Number(stokGirisMiktar)||1) + delta);
  render();
}
/* Saf: çubuk ya da kesik parça girişinin yazılacakları (test edilebilir). Girişler artık stok hareketine de
   yazılıyor (tip:'giris') — önceden çubuk eklemek hareket bırakmıyordu, MRP "giriş yok" görüyordu. */
function stokGirisCubukYazimi(item, itemId, kesik, boyRaw, parcaRaw, adetRaw, kim, ts, lotId, hid){
  const sayi = v => Number(String(v == null ? '' : v).replace(',', '.')) || 0;
  const b = item.birim || 'mm';
  let lot, aciklama;
  if(kesik){
    const p = sayi(parcaRaw), n = Math.round(sayi(adetRaw));
    if(!(p > 0)) return { hata: 'Parça boyunu girin (mm)' };
    if(!(n > 0)) return { hata: 'Kaç adet geldiğini girin' };
    lot = { boy: Math.round(p * n * 100) / 100, kesik: { parcaBoy: p, adet: n }, eklenmeTs: ts, kaynak: 'giris' };
    aciklama = `${n} adet × ${p} ${b} kesik parça`;
  } else {
    const boy = sayi(boyRaw);
    if(!(boy > 0)) return { hata: 'Boy (mm) girin' };
    lot = { boy, eklenmeTs: ts, kaynak: 'giris' };
    aciklama = `${boy} ${b} çubuk`;
  }
  const u = {};
  u[`stockItems/${itemId}/lots/${lotId}`] = lot;
  u[`stockItems/${itemId}/sonHareketTs`] = ts;
  u[`stockItems/${itemId}/sonHareketAciklama`] = kesik ? 'Kesik parça girişi' : 'Yeni çubuk eklendi';
  u[`stockHareketleri/${hid}`] = { itemId, lotId, itemKod: item.kod || '', itemIsim: `${item.cap || ''} (${aciklama})`, miktar: lot.boy, birim: b,
    tip: 'giris', aciklama, ...(kesik ? { kesik: lot.kesik } : {}), operatorUsername: kim.username, operatorName: kim.displayName || kim.username, ts };
  return { u, lot, aciklama };
}
function stokGirisCubukEkle(){
  if(!canManageStock()) return;
  const itemId = stokGirisFoundId; if(!itemId) return;
  const item = stockItems[itemId]; if(!item) return;
  const r = stokGirisCubukYazimi(item, itemId, stokGirisKesik, stokGirisCubukBoyu, stokGirisParcaBoy, stokGirisParcaAdet, session, Date.now(), uid(), uid());
  if(r.hata){ toast(r.hata); return; }
  DB.ref().update(r.u).then(()=>{
    const hk = Object.keys(r.u).find(k => k.startsWith('stockHareketleri/'));
    if(hk) stockHareketleri[hk.split('/')[1]] = r.u[hk];
    toast((stokGirisKesik ? 'Kesik parça eklendi: ' : 'Yeni çubuk eklendi: ') + r.aciklama);
    stokGirisIstekleriKapat(itemId, r.lot.boy);
    stokGirisGeriDon();
  }).catch(err=>toast('Kaydedilemedi: '+((err&&err.message)||'hata')));
}
function stockGirisKaydet(){
  if(!canManageStock()) return;
  const itemId = stokGirisFoundId; if(!itemId) return;
  const item = stockItems[itemId]; if(!item) return;
  const miktar = Math.max(1, Number(stokGirisMiktar)||1);
  const siparisAcik = !!stokGirisSiparisAcik;
  DB.ref('stockItems/'+itemId+'/miktar').transaction(cur => (Number(cur)||0) + miktar)
    .then(result=>{
      if(!result.committed){ toast('İşlem tamamlanamadı, tekrar deneyin'); return; }
      const sonrakiMiktar = Number(result.snapshot.val())||0;
      DB.ref('stockItems/'+itemId+'/siparisAcik').set(siparisAcik);
      DB.ref('stockItems/'+itemId+'/sonHareketTs').set(Date.now()); // Genel Bakış "Son Hareket" sütunu için denormalize alan
      DB.ref('stockItems/'+itemId+'/sonHareketAciklama').set('Stok girişi');
      const hid = uid();
      const hareket = {
        itemId, itemKod: item.kod||'', itemIsim: item.isim||'', miktar: miktar, birim: item.birim||'',
        tip:'giris', aciklama: (stokGirisNot||'').trim(),
        operatorUsername: session.username, operatorName: session.displayName, ts: Date.now()
      };
      DB.ref('stockHareketleri/'+hid).set(hareket);
      stockHareketleri[hid] = hareket;
      stockItems[itemId] = { ...item, miktar: sonrakiMiktar, siparisAcik, sonHareketTs: Date.now() };
      toast(`Giriş kaydedildi: ${item.kod||''} (+${miktar})`);
      stokGirisIstekleriKapat(itemId, miktar);
      stokGirisGeriDon();
    }).catch(err=>{
      toast('Giriş kaydedilemedi: '+(err.message||'bilinmeyen hata'));
    });
}
function toggleStockItemSiparisAcik(id){
  if(!canManageStock()) return;
  const cur = !!(stockItems[id]||{}).siparisAcik;
  DB.ref('stockItems/'+id+'/siparisAcik').set(!cur).then(()=>{
    stockItems[id] = { ...(stockItems[id]||{}), siparisAcik: !cur };
    render();
  });
}

/* ---------- Malzeme Excel Toplu Yükleme (SuperAdmin/Şef) ----------
   Kama gibi kalemler (Ölçü/Tip/CANİAS Kodu alanları) için: bu bilgiler ayrı şema alanı olarak
   DEĞİL, isim metnine gömülü tutuluyor (kullanıcı kararı). Bu yüzden CANİAS kodu, tekrar
   yüklemede eşleştirme için isim'in sonundaki "(KOD)" parçasından ayrıştırılıyor — toolstock'ta
   canias ayrı bir alan olduğu için doğrudan eşleşiyordu, buradaki tek fark bu. kod alanı
   biricik DEĞİL (ör. B13 dört farklı ölçüde tekrar eder), o yüzden upsert anahtarı kod değil. */
const MALZEME_EXCEL_COLS = {
  kod:      ['KOD'],
  olcu:     ['ÖLÇÜ (WXDXL)','OLCU (WXDXL)','ÖLÇÜ','OLCU'],
  tip:      ['TİP','TIP'],
  stok:     ['STOK'],
  canias:   ['CANİAS KODU','CANIAS KODU','CANİAS','CANIAS'],
  aciklama: ['AÇIKLAMA','ACIKLAMA'],
};
function malzemeFindColIdx(header, candidates){
  const norm = header.map(h=>trNorm(String(h||'').trim()));
  for(const c of candidates){ const nc=trNorm(c); const i=norm.findIndex(h=>h===nc); if(i!==-1) return i; }
  for(const c of candidates){ const nc=trNorm(c); const i=norm.findIndex(h=>h.includes(nc)); if(i!==-1) return i; }
  return -1;
}
function malzemeCaniasFromIsim(isim){
  const m = String(isim||'').match(/\(([^()]+)\)\s*$/);
  return m ? m[1].trim().toUpperCase() : '';
}
/* CANİAS KODU AYRI ALANDA (13.10.2026, kullanıcı: "kodu açıklamanın içinde saklamak saçma, ayrı kutuya al").
   stockItems/{id}/canias. Taşınmamış eski kayıtlar için açıklamanın sonundaki "(KLPHM…)" hâlâ okunur —
   böylece geçiş sırasında QR okutma, Excel eşleştirmesi, kod bağlama bozulmaz. Kodu OKUYAN her yer
   stokCanias'ı, açıklamayı GÖSTEREN her yer stokAciklama'yı kullanır. */
/* Yalnız KOD biçimindeki parantez (KLPHM000378) kod sayılır — "(1000 YOGUNLUK)" gibi açıklama parçası değil */
function caniasKoduMu(s){ return /^[A-Z]{2,}\d{3,}$/.test(String(s||'')); }
function stokCanias(it){
  if(!it) return '';
  const alan = String(it.canias||'').trim().toUpperCase(); if(alan) return alan;
  const ek = malzemeCaniasFromIsim(it.isim); return caniasKoduMu(ek) ? ek : '';
}
function stokAciklama(it){
  const s = String((it && it.isim)||'').replace(/\s+/g,' ').trim();
  return caniasKoduMu(malzemeCaniasFromIsim(s)) ? s.replace(/\s*\([^()]*\)\s*$/,'').trim() : s;
}
function malzemeKamaIsimOlustur(r){
  const parcalar = [r.olcu, r.tip].filter(Boolean).join(' ');
  let isim = parcalar;
  if(r.aciklama) isim += (isim?' — ':'') + r.aciklama;
  return isim.trim();   // CANİAS kodu artık ayrı alanda (canias), açıklamaya eklenmiyor
}
/* ---------- CANİAS hammadde listesi (01.10.2026) ----------
   CANİAS'tan alınan BAST03_SELMATERIAL dışa aktarımı yalnızca iki sütun taşıyor: "Canias Kodu"
   ve "Açıklama" (KOD/STOK yok). Bu dosya Excel Yükleme → Hammadde'ye verilince yukarıdaki kama
   akışı yerine bu "liste modu" çalışıyor: sistemde OLMAYAN CANİAS kodları sıfır stoklu kalem
   olarak açılıyor, var olanlara hiç dokunulmuyor (isim, kod, stok aynen kalıyor). Liste büyüdükçe
   (CANİAS'ta yeni KLPHM kodu açıldıkça) aynı dosya yeniden yüklenip yalnızca yeniler ekleniyor.
   Kalem türü açıklamadan çıkarılıyor:
     "Ø" geçen → yuvarlak çubuk, boy takipli (kod = kalite, ör. "4140 ISLAHLI"; cap = "Ø25")
     KAMA / DÖKÜM PARMAK → adet (açıklamada B kodu varsa kod o)
     diğerleri (lama, blok: "130X20X400") → adet, kod = açıklamanın kendisi
   CANİAS kodu, kama akışındaki gibi isim'in sonuna "(KOD)" olarak yazılıyor — QR ve yeniden
   yüklemede eşleştirme bu parçadan (malzemeCaniasFromIsim). Sıfır stok + alt limit 0 olduğu
   için yeni kalemler Kritik Stok'a düşmüyor. Stok hareketi YAZILMIYOR: ortada sayım yok,
   yüzlerce "0 adet" satırı Son Hareketler'i doldururdu. */
function caniasMalzemeCoz(canias, aciklama){
  const ac = String(aciklama||'').replace(/\s+/g,' ').trim();
  const isim = ac;   // kod ayrı alanda (canias) — 13.10.2026'ya kadar "(KOD)" açıklamaya ekleniyordu
  const capM = ac.match(/Ø\s*([\d]+(?:[.,]\d+)?)/);
  if(capM){
    const kalite = ac.slice(0, capM.index).trim() || ac;
    return { tur:'boy', sinif:'yuvarlak', kod: kalite, cap: 'Ø'+capM[1], birim:'mm', isim };
  }
  if(/^(KAMA|D[OÖ]K[UÜ]M PARMAK)\b/i.test(ac)){
    const bKod = ac.match(/\bB\d+\b/i);
    const kod = bKod ? bKod[0].toUpperCase() : ac;
    return { tur:'adet', sinif:'kama', kod, isim, birim:'adet' };
  }
  return { tur:'adet', sinif:'prizmatik', kod: ac.replace(/\s+[CÇ]EL[İI]K$/i,''), isim, birim:'adet' };
}
/* ---------- CANİAS'ta henüz açılmamış hammadde (01.10.2026) ----------
   Bazen ürün CANİAS'ta kodu olmayan bir malzemeyle yapılıyor: usta malzemeyi belirliyor, kodu
   SuperAdmin sonra CANİAS'ta açıyor. Şef beklemesin diye hammadde aramasında "+ Yeni hammadde
   aç" var: kalem hemen açılıyor, caniasBekliyor:true taşıyor ve her yerde "KOD YOK" görünüyor.
   Kod iki yoldan bağlanıyor: CANİAS listesi yeniden yüklenince açıklamadan kendiliğinden
   (caniasListesiOnizlemeKur), ya da Stok Genel Bakış'taki karttan elle (hammaddeKodBagla).
   SuperAdmin'e haber Cloud Function'dan (yeniHammaddeBildirimi) Bildirimlerim'e düşüyor —
   telefona push YOK (kullanıcı kararı); pushLog istemciye yazma kapalı olduğu için oradan.
   Yetki: Şef + SuperAdmin (canManageStock). */
function hammaddeEslesmeAnahtari(s){
  return hammaddeNorm(String(s||'').replace(/\s*\([^()]*\)\s*$/,'')).replace(/\b[cç]el[iı]k\b/g,'').replace(/\s+/g,' ').trim();
}
/* Aramaya yazılan metinden form taslağı: "4140 ıslahlı 27" / "4140 Ø27" → çubuk (kalite +
   çap); ölçü ("90x40x400") → adet. Şef formda düzeltebilir. */
function yeniHammaddeTaslak(metin){
  const ust = String(metin||'').replace(/%/g,' ').replace(/\s+/g,' ').trim().toLocaleUpperCase('tr-TR');
  if(/\d\s*X\s*\d/.test(ust)) return { tur:'adet', kod: ust, cap:'', aciklama: ust };
  const ortada = ust.match(/^(.*?)\s*Ø\s*(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if(ortada && ortada[1].trim()){
    const cap = 'Ø'+ortada[2].replace('.',',');
    return { tur:'boy', kod: ortada[1].trim(), cap, aciklama: [ortada[1].trim(), cap, ortada[3].trim()].filter(Boolean).join(' ') };
  }
  const sonda = ust.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
  if(sonda && sonda[1].trim()){
    const cap = 'Ø'+sonda[2].replace('.',',');
    return { tur:'boy', kod: sonda[1].trim(), cap, aciklama: `${sonda[1].trim()} ${cap}` };
  }
  return { tur:'adet', kod: ust, cap:'', aciklama: ust };
}
let yhModal = null; // { hedef, tur, kod, cap, aciklama, boy, adet, busy, aciklamaElle }
function yeniHammaddeAc(metin, hedef){
  if(!canManageStock()){ toast('Yeni hammaddeyi yalnızca Şef ya da SuperAdmin açabilir'); return; }
  yhModal = { hedef: hedef||'', ...yeniHammaddeTaslak(metin), boy:'', adet:'', busy:false, aciklamaElle:false };
  render();
}
function yeniHammaddeKapat(){ yhModal = null; render(); }
function yeniHammaddeYaz(alan, deger, cizme){
  if(!yhModal) return;
  yhModal[alan] = deger;
  /* Kalite/çap/tür değişince açıklama da (şef elle değiştirmediyse) birlikte güncellensin. */
  if(alan==='aciklama') yhModal.aciklamaElle = true;
  else if((alan==='kod' || alan==='cap' || alan==='tur') && !yhModal.aciklamaElle){
    yhModal.aciklama = yhModal.tur==='boy' ? [yhModal.kod, yhModal.cap].filter(Boolean).join(' ') : yhModal.kod;
  }
  if(cizme!==false) render();
}
/* Kaydedilen kalemi açıldığı yerde seçili hâle getir. */
function yeniHammaddeHedefeSec(hedef, id, lotId){
  const it = stockItems[id]; if(!it){ render(); return; }
  /* İşaretleme penceresi o arada kapatılmış olsa bile taslağıyla birlikte geri açılsın. */
  if(hedef==='mb'){ mbYeniAcik = true; mbHamSec(id); return; }
  if(hedef==='giris'){ stokGirisArama = ''; stockGirisSecKalem(id); return; }
  if(String(hedef).startsWith('op')){
    const deger = it.tur==='boy' ? (lotId ? id+'::'+lotId : '') : id;
    if(!deger){ toast('Çubuk boyu girilmediği için seçilemedi — boyu Stok Girişi\'nden ekle'); render(); return; }
    const i = hedef.startsWith('op:') ? Number(hedef.slice(3)) : -1;
    const hedefForm = i>=0 ? (newForm.cokluItems||[])[i] : newForm;
    if(hedefForm){ hedefForm.stockItemId = deger; hedefForm.stokAra = ''; }
  }
  render();
}
function yeniHammaddeKaydet(){
  if(!canManageStock() || !yhModal || yhModal.busy) return;
  const m = yhModal;
  const kod = String(m.kod||'').replace(/\s+/g,' ').trim().toLocaleUpperCase('tr-TR');
  let cap = String(m.cap||'').replace(/\s+/g,'').toLocaleUpperCase('tr-TR').replace(/^Ø?/,'Ø').replace('.',',');
  if(m.tur!=='boy') cap = '';
  const aciklama = String(m.aciklama||'').replace(/\s+/g,' ').trim().toLocaleUpperCase('tr-TR') || [kod, cap].filter(Boolean).join(' ');
  if(!kod){ toast(m.tur==='boy' ? 'Kaliteyi yazın (ör. 4140 ISLAHLI)' : 'Kodu ya da ölçüyü yazın'); return; }
  if(m.tur==='boy' && !/^Ø\d/.test(cap)){ toast('Çapı yazın (ör. Ø27)'); return; }
  /* Aynısı zaten varsa yeni kalem açma, onu seç. */
  const ayni = stockItemsArray().find(it=> m.tur==='boy'
    ? (it.tur==='boy' && hammaddeEslesmeAnahtari(it.isim || `${it.kod||''} ${it.cap||''}`)===hammaddeEslesmeAnahtari(aciklama))
    : (it.tur!=='boy' && hammaddeEslesmeAnahtari(it.isim||it.kod||'')===hammaddeEslesmeAnahtari(aciklama)));
  if(ayni){ toast('Bu malzeme zaten var: '+hammaddeGosterimAdi(ayni)+' — o seçildi'); const h=m.hedef; yhModal=null; yeniHammaddeHedefeSec(h, ayni.id, null); return; }
  const id = uid(), now = Date.now();
  const iz = { caniasBekliyor:true, acanUsername: session.username, acanName: session.displayName||session.username, acilisTs: now, altLimit:0 };
  let lotId = null, data;
  if(m.tur==='boy'){
    const boy = Number(m.boy)||0;
    data = { kod, tur:'boy', cap, birim:'mm', isim: aciklama, ...iz };
    if(boy>0){ lotId = uid(); data.lots = { [lotId]: { boy } }; }
  } else {
    data = { kod, tur:'adet', isim: aciklama, birim:'adet', miktar: Number(m.adet)||0, mode:'manuel', ...iz };
  }
  m.busy = true; render();
  DB.ref('stockItems/'+id).set(data).then(()=>{
    stockItems[id] = data;
    toast('Hammadde açıldı — CANİAS kodu bekleniyor');
    const h = m.hedef; yhModal = null;
    yeniHammaddeHedefeSec(h, id, lotId);
  }).catch(err=>{ m.busy = false; toast('Açılamadı: '+(err.message||'bilinmeyen hata')); render(); });
}
function caniasKoduBekleyenler(){
  return stockItemsArray().filter(it=>it.caniasBekliyor && !stokCanias(it))
    .sort((a,b)=>(Number(b.acilisTs)||0)-(Number(a.acilisTs)||0));
}
let hkGirdi = {}; // { itemId: SuperAdmin'in yazdığı CANİAS kodu }
function hammaddeKodBagla(id){
  if(!session || !session.isSuperAdmin){ toast('CANİAS kodunu yalnızca SuperAdmin bağlayabilir'); return; }
  const it = stockItems[id]; if(!it) return;
  const kod = String(hkGirdi[id]||'').replace(/\s+/g,'').toUpperCase();
  if(!kod){ toast('CANİAS kodunu yazın (ör. KLPHM000566)'); return; }
  const baska = stockItemsArray().find(x=>x.id!==id && stokCanias(x)===kod);
  if(baska){ toast('Bu kod zaten başka kalemde: '+hammaddeGosterimAdi(baska)); return; }
  const isim = stokAciklama(it) || [it.kod, it.cap].filter(Boolean).join(' ');
  DB.ref('stockItems/'+id).update({ isim, canias: kod, caniasBekliyor:null, kodBaglamaTs: Date.now(), kodBaglayan: session.displayName||session.username }).then(()=>{
    delete hkGirdi[id]; toast('CANİAS kodu bağlandı: '+kod); render();
  }).catch(err=>toast('Kaydedilemedi: '+(err.message||'bilinmeyen hata')));
}
/* ---------- CANİAS KODU BEKLEYEN KALEMİ DÜZELT / DEĞİŞTİR / SİL (05.10.2026, kullanıcı isteği) ----------
   "Şef bazen yanlış açabilir veya doğru malzemeyi yazmamış olabilir; hangi iş emrine istedi
   görünsün, düzelt ve sil olsun." Yalnızca SuperAdmin.
   - Düzelt (bilgi): kalite/kod, çap, açıklama. Bekleyen kayıtlarda ve reçetelerde saklanan
     hammaddeKod metni de yeni ada güncellenir (o ekranlar adı oradan okuyor).
   - Değiştir: doğru malzeme sistemde zaten varsa, bu kalemi gösteren bütün bekleyen kayıtlar
     (karşılananlar dahil) ve çelik reçeteleri ona taşınır; bu kalemdeki stok (çubuklar ya da
     adet) ona aktarılır; bu kalem silinir. Tek çok-yollu yazma — yarım kalmaz.
   - Sil: kalemi bekleyen AKTİF iş emri varsa izin yok (iş emri hammaddesiz kalırdı) — önce
     Değiştir. Reçetelerdeki çelik alanları temizlenir, karbür reçetesine dokunulmaz. */
let hdModal = null; // { id, sekme:'bilgi'|'degistir', kod, cap, isim, ara, hedefId, busy }
function hammaddeBagliKayitlar(id){
  const mb = (typeof malzemeBekleyenArray==='function' ? malzemeBekleyenArray() : []).filter(x=>x.hammaddeId===id);
  const recete = Object.entries((typeof hammaddeRecete!=='undefined' && hammaddeRecete) || {}).filter(([,r])=>r && r.hammaddeId===id).map(([m])=>m);
  return { mb, aktif: mb.filter(x=>x.durum!=='karsilandi'), recete };
}
function hammaddeDuzeltAc(id){
  if(!session || !session.isSuperAdmin){ toast('Yalnızca SuperAdmin düzeltebilir'); return; }
  const it = stockItems[id]; if(!it) return;
  if(typeof ensureMalzemeBekleyenLoaded==='function') ensureMalzemeBekleyenLoaded();
  if(typeof ensureHammaddeReceteLoaded==='function') ensureHammaddeReceteLoaded(()=>safeRender());
  hdModal = { id, sekme:'bilgi', kod: it.kod||'', cap: it.cap||'', isim: stokAciklama(it), canias: stokCanias(it), ara:'', hedefId:'', busy:false };
  render();
}
function hammaddeDuzeltKapat(){ hdModal = null; render(); }
function hammaddeDuzeltYaz(alan, deger, cizme){ if(!hdModal) return; hdModal[alan] = deger; if(cizme!==false) render(); }
function hammaddeDuzeltKaydet(){
  if(!session || !session.isSuperAdmin || !hdModal || hdModal.busy) return;
  const m = hdModal, it = stockItems[m.id]; if(!it){ hammaddeDuzeltKapat(); return; }
  const boy = it.tur==='boy';
  const kod = String(m.kod||'').replace(/\s+/g,' ').trim().toLocaleUpperCase('tr-TR');
  let cap = boy ? String(m.cap||'').replace(/\s+/g,'').toLocaleUpperCase('tr-TR').replace(/^Ø?/,'Ø').replace('.',',') : '';
  const kalinti = malzemeCaniasFromIsim(m.isim);   // eski alışkanlıkla açıklamaya "(KLPHM…)" yazılmışsa kod alanına taşı
  if(caniasKoduMu(kalinti) && !String(m.canias||'').trim()) m.canias = kalinti;
  const isim = (caniasKoduMu(kalinti) ? String(m.isim||'').replace(/\s*\([^()]*\)\s*$/,'') : String(m.isim||'')).replace(/\s+/g,' ').trim().toLocaleUpperCase('tr-TR') || [kod, cap].filter(Boolean).join(' ');
  if(!kod){ toast(boy ? 'Kaliteyi yazın' : 'Kodu ya da ölçüyü yazın'); return; }
  if(boy && !/^Ø\d/.test(cap)){ toast('Çapı yazın (ör. Ø27)'); return; }
  const canias = String(m.canias||'').replace(/\s+/g,'').toUpperCase();
  if(canias){ const baska = stockItemsArray().find(x=>x.id!==m.id && stokCanias(x)===canias); if(baska){ toast('Bu CANİAS kodu başka kalemde: '+hammaddeGosterimAdi(baska)); return; } }
  const ayni = stockItemsArray().find(x=>x.id!==m.id && (x.tur==='boy')===boy && hammaddeEslesmeAnahtari(x.isim || `${x.kod||''} ${x.cap||''}`)===hammaddeEslesmeAnahtari(isim));
  if(ayni){ toast('Bu malzeme zaten var: '+hammaddeGosterimAdi(ayni)+' — "Mevcut malzemeyle değiştir"i kullanın'); hdModal.sekme='degistir'; hdModal.hedefId=ayni.id; render(); return; }
  const yeni = { ...it, kod, isim, canias: canias || null, ...(canias ? { caniasBekliyor: null } : {}), ...(boy ? { cap } : {}) };
  const etiket = hammaddeEtiket(yeni);
  const b = hammaddeBagliKayitlar(m.id), updates = {};
  updates['stockItems/'+m.id+'/kod'] = kod; updates['stockItems/'+m.id+'/isim'] = isim;
  updates['stockItems/'+m.id+'/canias'] = canias || null;
  if(canias) updates['stockItems/'+m.id+'/caniasBekliyor'] = null;
  if(boy) updates['stockItems/'+m.id+'/cap'] = cap;
  b.mb.forEach(x=>{ updates['malzemeBekleyen/'+x.id+'/hammaddeKod'] = etiket; });
  b.recete.forEach(mm=>{ updates['hammaddeRecete/'+mm+'/hammaddeKod'] = etiket; });
  m.busy = true; render();
  DB.ref().update(updates).then(()=>{
    stockItems[m.id] = yeni;
    b.recete.forEach(mm=>{ hammaddeRecete[mm] = { ...hammaddeRecete[mm], hammaddeKod: etiket }; });
    toast('Düzeltildi: '+etiket); hdModal = null; render();
  }).catch(err=>{ m.busy = false; toast('Kaydedilemedi: '+(err.message||'hata')); render(); });
}
function hammaddeDegistirKaydet(){
  if(!session || !session.isSuperAdmin || !hdModal || hdModal.busy) return;
  const m = hdModal, src = stockItems[m.id], dst = stockItems[m.hedefId];
  if(!src){ hammaddeDuzeltKapat(); return; }
  if(!dst || m.hedefId===m.id){ toast('Doğru malzemeyi listeden seçin'); return; }
  const stok = hammaddeStokSayi(src);
  if(stok>0 && (src.tur==='boy')!==(dst.tur==='boy')){ toast('Bu kalemde stok var ve seçilen malzemenin türü farklı (çubuk / adet) — önce stoğu düzeltin'); return; }
  /* Bağlı kayıtlar okunmadan değiştirilirse bekleyen kayıtlar silinen kaleme bağlı kalırdı */
  if((typeof malzemeBekleyenReady!=='undefined' && !malzemeBekleyenReady) || (typeof hammaddeReceteReady!=='undefined' && !hammaddeReceteReady)){
    if(typeof ensureMalzemeBekleyenLoaded==='function') ensureMalzemeBekleyenLoaded();
    if(typeof ensureHammaddeReceteLoaded==='function') ensureHammaddeReceteLoaded(()=>safeRender());
    toast('Bağlı kayıtlar yükleniyor — birkaç saniye sonra tekrar deneyin'); return;
  }
  const b = hammaddeBagliKayitlar(m.id), etiket = hammaddeEtiket(dst), updates = {};
  b.mb.forEach(x=>{ updates['malzemeBekleyen/'+x.id+'/hammaddeId'] = m.hedefId; updates['malzemeBekleyen/'+x.id+'/hammaddeKod'] = etiket; });
  b.recete.forEach(mm=>{ updates['hammaddeRecete/'+mm+'/hammaddeId'] = m.hedefId; updates['hammaddeRecete/'+mm+'/hammaddeKod'] = etiket; });
  const yeniLotlar = {};
  if(stok>0){
    if(src.tur==='boy') lotsArray(src).forEach(l=>{ const lid = uid(); const { id, ...lot } = l; yeniLotlar[lid] = lot; updates['stockItems/'+m.hedefId+'/lots/'+lid] = lot; });
    else updates['stockItems/'+m.hedefId+'/miktar'] = (Number(dst.miktar)||0) + (Number(src.miktar)||0);
  }
  updates['stockItems/'+m.id] = null;
  const ozet = `${hammaddeGosterimAdi(src)} → ${hammaddeGosterimAdi(dst)}\n\n`
    + `${b.mb.length} bekleyen kayıt ve ${b.recete.length} reçete yeni malzemeye geçecek`
    + (stok>0 ? `, bu kalemdeki stok (${stok} ${src.birim||''}) ona aktarılacak` : '')
    + `, bu kalem silinecek. Devam edilsin mi?`;
  if(!confirm(ozet)) return;
  m.busy = true; render();
  DB.ref().update(updates).then(()=>{
    if(stok>0){
      if(src.tur==='boy') stockItems[m.hedefId] = { ...dst, lots: { ...(dst.lots||{}), ...yeniLotlar } };
      else stockItems[m.hedefId] = { ...dst, miktar: (Number(dst.miktar)||0) + (Number(src.miktar)||0) };
    }
    delete stockItems[m.id];
    b.recete.forEach(mm=>{ hammaddeRecete[mm] = { ...hammaddeRecete[mm], hammaddeId: m.hedefId, hammaddeKod: etiket }; });
    const eskiAd = hammaddeGosterimAdi(src), yeniAd = hammaddeGosterimAdi(dst);
    const talepler = b.mb.map(x=>x.talepNo||x.isEmriNo).filter(Boolean);
    const mesaj = `${eskiAd} → ${yeniAd}: `
      + (b.mb.length ? `${b.mb.length} bekleyen kayıt${talepler.length ? ' ('+talepler.slice(0,5).join(', ')+(talepler.length>5?' …':'')+')' : ''}` : 'bekleyen kayıt yok')
      + (b.recete.length ? ` ve ${b.recete.length} reçete` : '') + (b.mb.length || b.recete.length ? ' taşındı' : '')
      + (stok>0 ? `, ${stok} ${src.birim||''} stok aktarıldı` : '')
      + `; ${eskiAd} kalemi silindi.`;
    (typeof bigToastOk==='function' ? bigToastOk : toast)(mesaj); hdModal = null; render();
  }).catch(err=>{ m.busy = false; toast('Kaydedilemedi: '+(err.message||'hata')); render(); });
}
function hammaddeBekleyenKalemSil(id){
  if(!session || !session.isSuperAdmin){ toast('Yalnızca SuperAdmin silebilir'); return; }
  const it = stockItems[id]; if(!it) return;
  const b = hammaddeBagliKayitlar(id);
  if(b.aktif.length){ toast(`Bu malzemeyi bekleyen ${b.aktif.length} iş emri var (${b.aktif.map(x=>x.talepNo||x.isEmriNo).join(', ')}). Önce Düzelt → "Mevcut malzemeyle değiştir" ile doğru malzemeye taşıyın ya da bekleyen kaydı silin.`); return; }
  const stok = hammaddeStokSayi(it);
  if(!confirm(`${hammaddeGosterimAdi(it)} silinsin mi?` + (stok>0 ? `\n\nDİKKAT: bu kalemde stok var (${stok} ${it.birim||''}), o da silinir.` : '') + (b.recete.length ? `\n${b.recete.length} mamulün çelik reçetesinden çıkarılır.` : ''))) return;
  const updates = { ['stockItems/'+id]: null };
  b.recete.forEach(mm=>{ ['hammaddeId','hammaddeKod','birimBasina','birim'].forEach(k=>{ updates['hammaddeRecete/'+mm+'/'+k] = null; }); });
  DB.ref().update(updates).then(()=>{
    delete stockItems[id];
    b.recete.forEach(mm=>{ const r = { ...hammaddeRecete[mm] }; ['hammaddeId','hammaddeKod','birimBasina','birim'].forEach(k=>delete r[k]); hammaddeRecete[mm] = r; });
    toast('Silindi'); render();
  }).catch(err=>toast('Silinemedi: '+(err.message||'hata')));
}
/* rows: [[caniasKodu, aciklama], ...] (başlık satırı hariç). Dosya okuyucu ile doğrudan
   çağrı aynı yoldan geçsin diye ayrı tutuldu. */
function caniasListesiOnizlemeKur(rows){
  const mevcut = {};
  Object.entries(stockItems||{}).forEach(([id,v])=>{ const c = stokCanias(v); if(c) mevcut[c] = id; });
  /* Şefin açtığı, CANİAS kodu bekleyen kalemler (bkz. yeniHammaddeKaydet). Listede yeni bir
     kod bunlardan birine uyuyorsa YENİ KALEM AÇILMIYOR — kod o kaleme yazılıyor ki çubuğu ve
     geçmişi kaybolmasın, aynı malzemeden iki kalem olmasın. Uyma: açıklama ("ÇELİK" hariç,
     Ø'süz) aynı, ya da çubukta kalite + çap aynı. Her bekleyen kalem en fazla bir koda. */
  const bekleyen = Object.entries(stockItems||{}).filter(([,v])=>v && v.caniasBekliyor && !stokCanias(v))
    .map(([id,v])=>({ id, v, anahtar: hammaddeEslesmeAnahtari(v.isim || `${v.kod||''} ${v.cap||''}`), kodCap: v.tur==='boy' ? hammaddeNorm(`${v.kod||''} ${v.cap||''}`) : null }));
  const eslesen = [];
  const gorulen = new Set(), yeni = [];
  let zatenVar = 0, bos = 0, dosyadaTekrar = 0;
  const sinifSay = { yuvarlak:0, kama:0, prizmatik:0 };
  const aciklamaKodlari = {};
  rows.forEach(r=>{
    const canias = String((r && r[0])||'').trim().toUpperCase();
    const aciklama = String((r && r[1])||'').replace(/\s+/g,' ').trim();
    if(!canias || !aciklama){ bos++; return; }
    if(gorulen.has(canias)){ dosyadaTekrar++; return; }
    gorulen.add(canias);
    const anahtar = aciklama.replace(/\s*[CÇ]EL[İI]K\s*$/i,'').replace(/\s*Ø\s*/g,'Ø').toUpperCase();
    (aciklamaKodlari[anahtar] = aciklamaKodlari[anahtar] || []).push(canias);
    if(mevcut[canias]){ zatenVar++; return; }
    const c = caniasMalzemeCoz(canias, aciklama);
    const aAnahtar = hammaddeEslesmeAnahtari(aciklama);
    const kodCap = c.tur==='boy' ? hammaddeNorm(`${c.kod} ${c.cap}`) : null;
    const bi = bekleyen.findIndex(x=> x.anahtar===aAnahtar || (kodCap && x.kodCap===kodCap));
    if(bi!==-1){
      const x = bekleyen.splice(bi,1)[0];
      eslesen.push({ canias, aciklama, isim: c.isim, itemId: x.id, eskiAd: x.v.isim || `${x.v.kod||''} ${x.v.cap||''}`.trim() });
      return;
    }
    sinifSay[c.sinif]++;
    yeni.push({ canias, aciklama, ...c });
  });
  /* CANİAS'ta aynı açıklamayla iki ayrı kod açılmış olabiliyor (ör. 2767 Ø75). İkisi de ayrı
     kalem olarak açılıyor — hangisinin geçerli olduğuna CANİAS tarafı karar verir — ama
     önizlemede gösteriliyor ki fark edilsin. */
  const ayniAciklama = Object.entries(aciklamaKodlari).filter(([,k])=>k.length>1).map(([a,k])=>({ aciklama:a, kodlar:k }));
  return { katalog:true, toplam: gorulen.size, yeni, eslesen, zatenVar, bos, dosyadaTekrar, sinifSay, ayniAciklama };
}
function caniasListesiYukle(){
  if(!canManageStock() || !malzemeExcelPreview || !malzemeExcelPreview.katalog) return;
  const yeni = malzemeExcelPreview.yeni, eslesen = malzemeExcelPreview.eslesen || [];
  if(yeni.length===0 && eslesen.length===0){ toast('Eklenecek yeni kalem yok — listedeki tüm kodlar zaten sistemde'); return; }
  const updates = {};
  const now = Date.now();
  eslesen.forEach(e=>{
    updates['stockItems/'+e.itemId+'/isim'] = e.isim;
    updates['stockItems/'+e.itemId+'/canias'] = e.canias;
    updates['stockItems/'+e.itemId+'/caniasBekliyor'] = null;
    updates['stockItems/'+e.itemId+'/kodBaglamaTs'] = now;
    updates['stockItems/'+e.itemId+'/kodBaglayan'] = 'CANİAS listesi';
  });
  yeni.forEach(r=>{
    const id = uid();
    updates['stockItems/'+id] = r.tur==='boy'
      ? { kod: r.kod, tur:'boy', cap: r.cap, birim:'mm', altLimit:0, isim: r.isim, canias: r.canias }
      : { kod: r.kod, tur:'adet', isim: r.isim, canias: r.canias, birim:'adet', miktar:0, mode:'manuel', altLimit:0 };
  });
  DB.ref().update(updates).then(()=>{
    toast(`${yeni.length} yeni hammadde kalemi eklendi`+(eslesen.length?`, ${eslesen.length} bekleyen kaleme kod bağlandı`:''));
    malzemeExcelPreview = null;
    render();
  }).catch(err=>{
    toast('Yükleme başarısız: '+(err.message||'bilinmeyen hata'));
  });
}
let malzemeExcelPreview = null;
let malzemeExcelUpdateStock = false;
async function handleMalzemeExcelPreview(){
  if(!canManageStock()) return;
  const fileInput = document.getElementById('malzeme-excel-file-input');
  const file = fileInput?.files?.[0];
  const statusEl = document.getElementById('malzeme-excel-status');
  if(!file){ toast('Bir dosya seçin'); return; }
  if(!(await ensureXLSX())) return;
  if(statusEl) statusEl.textContent = 'Okunuyor…';
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, {type:'array'});
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = xlsxSatirlar(ws);
      if(rows.length===0){ if(statusEl) statusEl.textContent = 'Sayfa boş.'; return; }
      const header = rows[0];
      const col = {
        kod: malzemeFindColIdx(header, MALZEME_EXCEL_COLS.kod),
        olcu: malzemeFindColIdx(header, MALZEME_EXCEL_COLS.olcu),
        tip: malzemeFindColIdx(header, MALZEME_EXCEL_COLS.tip),
        stok: malzemeFindColIdx(header, MALZEME_EXCEL_COLS.stok),
        canias: malzemeFindColIdx(header, MALZEME_EXCEL_COLS.canias),
        aciklama: malzemeFindColIdx(header, MALZEME_EXCEL_COLS.aciklama),
      };
      if(col.kod===-1 || col.stok===-1){
        /* KOD/STOK yok ama CANİAS + Açıklama var → CANİAS hammadde listesi (bkz. caniasMalzemeCoz). */
        if(col.canias!==-1 && col.aciklama!==-1){
          malzemeExcelPreview = caniasListesiOnizlemeKur(rows.slice(1).map(r=>[r[col.canias], r[col.aciklama]]));
          if(statusEl) statusEl.textContent = `CANİAS hammadde listesi tanındı — ${malzemeExcelPreview.toplam} kod okundu, önizleme aşağıda.`;
          render();
          return;
        }
        if(statusEl) statusEl.textContent = 'KOD/STOK sütunu bulunamadı.';
        return;
      }
      const parsed = [];
      const seenCodes = new Set();
      let dupCount = 0, blankCount = 0;
      for(let i=1;i<rows.length;i++){
        const r = rows[i];
        const kod = col.kod!==-1 ? String(r[col.kod]||'').trim() : '';
        if(!kod){ blankCount++; continue; }
        const canias = col.canias!==-1 ? String(r[col.canias]||'').trim().toUpperCase() : '';
        if(canias){ if(seenCodes.has(canias)) dupCount++; seenCodes.add(canias); }
        const row = {
          kod,
          olcu: col.olcu!==-1 ? String(r[col.olcu]||'').trim() : '',
          tip: col.tip!==-1 ? String(r[col.tip]||'').trim() : '',
          stok: col.stok!==-1 ? (Number(r[col.stok])||0) : 0,
          canias,
          aciklama: col.aciklama!==-1 ? String(r[col.aciklama]||'').trim() : '',
        };
        row.isim = malzemeKamaIsimOlustur(row);
        parsed.push(row);
      }
      if(parsed.length===0){ if(statusEl) statusEl.textContent = 'Geçerli satır bulunamadı.'; return; }
      malzemeExcelPreview = { rows: parsed, blankCount, dupCount };
      malzemeExcelUpdateStock = false;
      if(statusEl) statusEl.textContent = `${parsed.length} satır okundu, önizleme aşağıda.`;
      render();
    } catch(err){
      console.warn(err);
      if(statusEl) statusEl.textContent = 'Dosya okunamadı, .xlsx formatında olduğundan emin olun.' + (err && err.message ? ' (' + err.message + ')' : '');
    }
  };
  reader.readAsArrayBuffer(file);
}
function confirmMalzemeExcelUpload(){
  if(!canManageStock() || !malzemeExcelPreview) return;
  if(malzemeExcelPreview.katalog){ caniasListesiYukle(); return; }
  const rows = malzemeExcelPreview.rows;
  if(rows.length===0){ toast('Yüklenecek satır yok'); return; }
  // Mevcut kalemleri isim'in sonundaki (CANİAS) parçasından eşleştir — kod biricik değil.
  const byCanias = {};
  Object.entries(stockItems).forEach(([id,v])=>{
    if(v.tur==='boy') return;
    const c = stokCanias(v);
    if(c) byCanias[c] = id;
  });
  const now = Date.now();
  const updates = {};
  let yeni = 0, guncellendi = 0;
  rows.forEach(r=>{
    const existingId = r.canias ? byCanias[r.canias] : null;
    const isNew = !existingId;
    const itemId = isNew ? uid() : existingId;
    updates['stockItems/'+itemId+'/kod'] = r.kod;
    updates['stockItems/'+itemId+'/isim'] = r.isim;
    if(r.canias) updates['stockItems/'+itemId+'/canias'] = r.canias;
    updates['stockItems/'+itemId+'/tur'] = 'adet';
    updates['stockItems/'+itemId+'/birim'] = 'adet';
    if(isNew){
      yeni++;
      updates['stockItems/'+itemId+'/mode'] = 'manuel';
      updates['stockItems/'+itemId+'/miktar'] = r.stok;
      const hid = uid();
      updates['stockHareketleri/'+hid] = {
        itemId, itemKod: r.kod, itemIsim: r.isim, miktar: r.stok, birim:'adet',
        tip:'sayim', aciklama:'Excel toplu yükleme (ilk kayıt)',
        operatorUsername: session.username, operatorName: session.displayName, ts: now
      };
    } else if(malzemeExcelUpdateStock){
      guncellendi++;
      updates['stockItems/'+itemId+'/miktar'] = r.stok;
      const onceki = Number((stockItems[itemId]||{}).miktar)||0;
      const hid = uid();
      updates['stockHareketleri/'+hid] = {
        itemId, itemKod: r.kod, itemIsim: r.isim, miktar: r.stok-onceki, birim:'adet',
        tip:'sayim', aciklama:'Excel toplu yükleme (sayım güncelleme)',
        operatorUsername: session.username, operatorName: session.displayName, ts: now
      };
    } else {
      guncellendi++;
    }
  });
  DB.ref().update(updates).then(()=>{
    toast(`Yükleme tamamlandı: ${yeni} yeni, ${guncellendi} güncellendi`);
    malzemeExcelPreview = null;
    render();
  }).catch(err=>{
    toast('Yükleme başarısız: '+(err.message||'bilinmeyen hata'));
  });
}

let stokAddTurState = 'adet';
function addStockItem(){
  if(!canManageStock()) return;
  const tur = stokAddTurState;
  const kod = (document.getElementById('stok-kod')?.value||'').trim();
  if(!kod){ toast('Stok kodu girin'); return; }
  const id = uid();
  const altLimit = Number(document.getElementById('stok-alt-limit')?.value||0);
  if(tur==='boy'){
    const cap = (document.getElementById('stok-cap')?.value||'').trim();
    const birim = document.getElementById('stok-birim-boy')?.value||'mm';
    const ilkBoy = Number(document.getElementById('stok-ilk-boy')?.value||0);
    if(ilkBoy<=0){ toast('İlk boy (mm) girin'); return; }
    const lotId = uid();
    DB.ref('stockItems/'+id).set({ kod, tur:'boy', cap, birim, altLimit, lots: { [lotId]: { boy: ilkBoy } } }).then(()=>{
      toast('Boy takipli stok kalemi eklendi (1 çubuk ile)');
      ['stok-kod','stok-cap','stok-ilk-boy','stok-alt-limit'].forEach(fid=>{ const el=document.getElementById(fid); if(el) el.value=''; });
    });
  } else {
    const isim = (document.getElementById('stok-isim')?.value||'').trim();
    const birim = document.getElementById('stok-birim')?.value||'adet';
    const miktar = Number(document.getElementById('stok-miktar')?.value||0);
    const mode = document.getElementById('stok-mode')?.value||'oto';
    DB.ref('stockItems/'+id).set({ kod, tur:'adet', isim, birim, miktar, mode, altLimit }).then(()=>{
      toast('Stok kalemi eklendi');
      ['stok-kod','stok-isim','stok-miktar','stok-alt-limit'].forEach(fid=>{ const el=document.getElementById(fid); if(el) el.value=''; });
    });
  }
}
function updateStockItemField(id, field, val){
  if(!canManageStock()) return;
  DB.ref('stockItems/'+id+'/'+field).set((field==='miktar'||field==='altLimit') ? Number(val) : val);
}
function deleteStockItem(id){
  if(!canManageStock()) return;
  if(!confirm('Bu malzeme stok kalemini silmek istediğinize emin misiniz?')) return;
  DB.ref('stockItems/'+id).remove();
}
function updateStockLot(itemId, lotId, val){
  if(!canManageStock()) return;
  DB.ref(`stockItems/${itemId}/lots/${lotId}/boy`).set(Number(val));
}
function deleteStockLot(itemId, lotId){
  if(!canManageStock()) return;
  if(!confirm('Bu çubuğu/lotu silmek istediğinize emin misiniz?')) return;
  DB.ref(`stockItems/${itemId}/lots/${lotId}`).remove();
}
