/* ===================== TADİLAT (REWORK) MODÜLÜ =====================
   Yöneticiler (Şef/SuperAdmin, veya izin verilen diğer admin hesapları) tadilat talebi açar
   (hangi U kodundan kaç adetin, hangi bölümün talebiyle, ne işlem için tadilata alınacağı).
   Operatör üretim işini "Tadilat" duruş sebebiyle durdurunca Tadilat sekmesine düşer, bekleyen
   taleplerden birini alır, bitirince otomatik olarak üretim işi "Tadilat Sonrası Ayar" duruşuna
   geçer — operatör kaldığı yerden devam edebilir.

   Çok operasyonlu yapı: Her tadilat talebi, üretim rotası gibi birden fazla "operasyon" adımından
   oluşabilir (tadilatlar/$id/operasyonlar/$opId). Bir operatör bir talebi alıp "Son Operasyon" tikini
   İŞARETLEMEDEN bitirirse, talep tekrar "bekleyen" listesine düşer — bir sonraki operatör (aynı ya da
   farklı kişi) devam eder. Sadece sonOperasyon=true olan bir operasyon tamamlanınca talep gerçekten
   kapanır. Talebin durumu (bekliyor/aktif/tamamlandı) hep operasyonlardan TÜRETİLİR, ayrı bir
   "status" alanı tutmuyoruz — tek doğruluk kaynağı operasyon listesi.
*/
let tadilatlar = {};
let activeTadilatId = null;   // operatörün şu an üzerinde çalıştığı tadilat talebinin id'si
let activeTadilatOpId = null; // o talebin hangi operasyon kaydı üzerinde çalışıyor
let tadilatExpandedIds = new Set(); // sadeleştirilmiş "Bekleyen" kartlarından hangileri detaylı gösteriliyor
let tadilatSubTab = 'talepler'; // 'talepler' | 'analiz'
function setTadilatSubTab(v){ tadilatSubTab = v; render(); }
// Tadilat için detaylı analiz: toplam süre, atölye kırılımı, kişi bazlı ve günlük dakika.
// G DÜZELTMESİ (iki nokta):
// 1) Artık isteğe bağlı bir [fromDate, toDate] tarih aralığı kabul ediyor (dönem karşılaştırması
//    yapılabilsin diye) — ikisi de boş bırakılırsa eskisi gibi TÜM geçmişi hesaplar.
// 2) Süre artık ham (bitisTs-baslamaTs) değil, entryDurationBreakdown() ile duruş süresi
//    DÜŞÜLMÜŞ net süre — bir tadilat operasyonu status:'duruş' olabiliyor (ör. malzeme
//    beklerken), eskiden bu bekleme süresi de "çalışma" gibi sayılıyordu.
// tadilatOperasyonlarArray()'ın döndürdüğü kayıtlar baslamaTs/bitisTs kullanıyor (entries'teki
// startTs/endTs değil) — entryDurationBreakdown bu adları bilmediği için doğrudan çağrılırsa
// e.startTs undefined kalıp NaN üretiyordu (görünmeyen bir hataydı: Tadilat Analizi'ndeki toplam/
// kişi/gün süreleri ile Tadilat Excel dışa aktarımının süre sütunları hep NaN oluyordu). Alanları
// eşleyip veriyoruz.
function tadilatOpDurationBreakdown(o){
  return entryDurationBreakdown({ ...o, startTs: o.baslamaTs, endTs: o.bitisTs });
}
function computeTadilatAnaliz(fromDate, toDate){
  const ops = [];
  let gecisToplamMs = 0;
  const gecisByPerson = {};
  tadilatArray().forEach(t=>{
    tadilatOperasyonlarArray(t).forEach(o=>{
      // Ayarlar'dan sadece İmalat Atölye'ye atanmış bir personel ara sıra bir tadilat işine
      // girmiş olsa bile, bu ekranda "tadilat personeli" olarak sayılmasın — Tadilat Analizi
      // sadece Ayarlar'da Tadilat Atölye'ye atanmış kişilerin katkısını gösteriyor.
      if(!getUserAtolyeler(o.operatorUsername).includes('tadilat')) return;
      if(o.baslamaTs && o.bitisTs){
        const dk = dateKey(o.baslamaTs);
        if((!fromDate || dk>=fromDate) && (!toDate || dk<=toDate)){
          ops.push({ ...o, uKodu:t.uKodu, atolye:(t.atolye||'imalat'), _netMs: tadilatOpDurationBreakdown(o).netMs });
        }
      }
      // Kesinti sırasında "hangi işi alacağım" kararı verilirken geçen süre — duruşa sayılmıyor,
      // ayrı takip ediliyor.
      // DÜZELTME: Bu blok eskiden tarih aralığı kontrolünün DIŞINDAYDI — "Son 7 Gün" seçilse bile
      // "Geçiş Süresi" göstergesi TÜM GEÇMİŞİN toplamını gösteriyordu (diğer tüm sayılar 7 güne
      // göre daralırken). Artık aynı aralığa tabi.
      if(o.gecisSureToplamMs && o.baslamaTs){
        const gdk = dateKey(o.baslamaTs);
        if((!fromDate || gdk>=fromDate) && (!toDate || gdk<=toDate)){
          gecisToplamMs += o.gecisSureToplamMs;
          gecisByPerson[o.operatorUsername] = (gecisByPerson[o.operatorUsername]||0) + o.gecisSureToplamMs;
        }
      }
    });
  });
  const toplamMs = ops.reduce((s,o)=>s+o._netMs,0);
  const byAtolye = { imalat:{ms:0,count:0}, tadilat:{ms:0,count:0} };
  ops.forEach(o=>{ byAtolye[o.atolye].ms += o._netMs; byAtolye[o.atolye].count++; });
  const byPersonMap = {};
  ops.forEach(o=>{
    const k = o.operatorUsername;
    if(!byPersonMap[k]) byPersonMap[k] = { username:o.operatorUsername, name:o.operatorName, ms:0, count:0, imalatMs:0, tadilatMs:0 };
    byPersonMap[k].ms += o._netMs;
    byPersonMap[k].count++;
    byPersonMap[k][o.atolye+'Ms'] += o._netMs;
  });
  const byDayMap = {};
  ops.forEach(o=>{
    const dk = dateKey(o.baslamaTs);
    if(!byDayMap[dk]) byDayMap[dk] = { imalatMs:0, tadilatMs:0, count:0 };
    byDayMap[dk][o.atolye+'Ms'] += o._netMs;
    byDayMap[dk].count++;
  });
  const byDay = Object.entries(byDayMap).map(([gun,v])=>({gun, ...v, toplamMs:v.imalatMs+v.tadilatMs})).sort((a,b)=>b.gun.localeCompare(a.gun));
  return {
    opCount: ops.length, toplamMs, byAtolye,
    byPerson: Object.values(byPersonMap).sort((a,b)=>b.ms-a.ms),
    byDay, gecisToplamMs, gecisByPerson
  };
}
let tadilatAnalizFrom = '', tadilatAnalizTo = ''; // boş = tüm zamanlar (geriye dönük uyumlu varsayılan)
function setTadilatAnalizFrom(v){ tadilatAnalizFrom = v; render(); }
function setTadilatAnalizTo(v){ tadilatAnalizTo = v; render(); }
function setTadilatAnalizPreset(days){
  const today = new Date();
  tadilatAnalizTo = dateKey(today.getTime());
  const from = new Date(today);
  from.setDate(from.getDate() - (days-1));
  tadilatAnalizFrom = dateKey(from.getTime());
  render();
}
function clearTadilatAnalizFilter(){ tadilatAnalizFrom=''; tadilatAnalizTo=''; render(); }
function toggleTadilatExpand(id){
  if(tadilatExpandedIds.has(id)) tadilatExpandedIds.delete(id); else tadilatExpandedIds.add(id);
  render();
}
let _tadilatArrayCache = null, _tadilatArrayCacheSrc = null;
function tadilatArray(){
  if(_tadilatArrayCacheSrc !== tadilatlar){
    _tadilatArrayCache = Object.entries(tadilatlar).map(([id,v])=>({id, ...v}));
    _tadilatArrayCacheSrc = tadilatlar;
  }
  return _tadilatArrayCache;
}
// Eski (tek operasyonlu) kayıtlarla geriye dönük uyumluluk: operasyonlar alanı yoksa, eski
// düz alanlardan (baslayanUsername, baslamaTs, status...) tek bir "sonOperasyon" operasyonu türetiyoruz.
function tadilatOperasyonlarArray(t){
  if(t.operasyonlar) return Object.entries(t.operasyonlar).map(([id,v])=>({id, ...v})).sort((a,b)=>a.baslamaTs-b.baslamaTs);
  if(t.baslayanUsername){
    return [{ id:'legacy', operatorUsername:t.baslayanUsername, operatorName:t.baslayanName, baslamaTs:t.baslamaTs||0, bitisTs:t.bitisTs||null, status: t.status==='tamamlandi'?'tamamlandi':'devam', sonOperasyon:true, kaynakEntryId:t.kaynakEntryId||null }];
  }
  return [];
}
// Maliyet optimizasyonu: functions/index.js'teki uzunDurusUyarisi artık her dakika tüm tadilatlar
// ağacını indirmiyor, bunun yerine sadece 'duruş'ta olan operasyonların küçük bir kopyasını tutan
// tadilatDurustaOperasyonlar/{tadilatId}_{opId} düğümünü okuyor (RTDB'de operasyonlar/{opId}/status
// gibi iç içe bir alana orderByChild ile filtre uygulanamıyor, sadece bir seviye altına indeks
// konabiliyor). O düğüm SADECE Cloud Function tarafında (Admin SDK, Rules'ı bypass eder) okunuyor;
// buradaki YAZMA ise operatörün tarayıcısından (client SDK) gidiyor ve mevcut Rules'a tabi. Bu
// yüzden index yazısını asıl operasyon yazısıyla AYNI atomik update()'e bağlamıyoruz — Rules bu
// yeni düğüme (henüz) izin vermiyorsa bile duruş/devam/bitir akışı bundan etkilenmesin diye index
// yazısı ayrı ve best-effort: başarısız olursa sessizce loglanır, sadece o an için maliyet
// optimizasyonu devre dışı kalır, operatörün asıl işlemi ASLA engellenmez. Tüm operasyon
// güncellemeleri doğrudan DB.ref(...).update(...) yerine bu fonksiyon üzerinden yapılmalı.
function tadilatOpUpdate(t, op, opId, deltaFields){
  const opPath = `tadilatlar/${t.id}/operasyonlar/${opId}`;
  const mergedOp = { ...op, ...deltaFields };
  const idxPath = 'tadilatDurustaOperasyonlar/'+t.id+'_'+opId;
  const idxValue = mergedOp.status==='duruş' ? {
    tadilatId: t.id, opId,
    uKodu: t.uKodu || '',
    makine: mergedOp.makine || '',
    operatorUsername: mergedOp.operatorUsername || null,
    duruşNedeni: mergedOp.duruşNedeni || null,
    duruşTs: mergedOp.duruşTs || null
  } : null;
  return DB.ref(opPath).update(deltaFields).then(result => {
    DB.ref(idxPath).set(idxValue).catch(err => console.warn('tadilatDurustaOperasyonlar index yazılamadı (Rules kontrolü gerekebilir):', err && err.message));
    return result;
  });
}
function tadilatAktifOperasyon(t){ return tadilatOperasyonlarArray(t).find(o=>o.status==='devam') || null; }
/* ==================== TADİLATTA KISMİ AKTAR (25.11.2026, kullanıcı) ====================
   "Üretimdeki Kısmi Aktar'ın aynısı: 2 adetlik bir işte 1 adet tornada 2. operasyonu bitince hemen delik
   taşlamaya verilir, kalan 1 adet tornada devam ederken o 1 adet delik taşlamaya başlar." Bu yüzden bir tadilatın
   AYNI ANDA birden çok operasyonu açık olabilir. Muhasebe ADETLE: her operasyon kaç parçayla çalışıyor (op.adet,
   yoksa talebin tamamı — eski kayıtlar), "Tamamen Bitir"le biten parçalar (parcaBitti / sonOperasyon).
   Bekleyen adet = toplam − açık operasyonlardaki − bitmiş; >0 ise talep Bekleyenler'de görünür.
   sonOperasyon YALNIZ son parça bitince yazılır — "Tadilat tamamlandı" bildirimi (functions/index.js) ve
   tadilatTamamlandiMi bunu okuyor; erken parça bitişi parcaBitti olarak kalır. */
function tadilatToplamAdet(t){ return Math.max(1, Math.round(Number(t && t.adet) || 0) || 1); }
function tadilatOpAdet(t, o){ const n = Math.round(Number(o && o.adet) || 0); return n > 0 ? n : tadilatToplamAdet(t); }
function tadilatAktifOperasyonlar(t){ return tadilatOperasyonlarArray(t).filter(o=>o.status==='devam'||o.status==='duruş'); }
function tadilatBitenAdet(t){ return tadilatOperasyonlarArray(t).filter(o=>o.status==='tamamlandi' && (o.sonOperasyon || o.parcaBitti)).reduce((s,o)=>s+tadilatOpAdet(t,o), 0); }
function tadilatBekleyenAdet(t){
  const acik = tadilatAktifOperasyonlar(t).reduce((s,o)=>s+tadilatOpAdet(t,o), 0);
  return Math.max(0, tadilatToplamAdet(t) - acik - tadilatBitenAdet(t));
}
// Bir makinede şu an aktif bir tadilat operasyonu var mı? Makine Matrisi'nde ayrı bir renk/durum
// olarak göstermek için (üretim "entries" tablosunda hiç izi olmasa bile).
function tadilatAktifOnMachine(makineLabel){
  if(!makineLabel) return null;
  for(const t of tadilatArray()){
    const op = tadilatAktifOperasyonlar(t).find(o=>o.status==='devam' && o.makine===makineLabel);   // kısmi aktarda birden çok açık operasyon olabilir
    if(op) return { tadilat:t, operasyon:op };
  }
  return null;
}
function tadilatTamamlandiMi(t){ return tadilatOperasyonlarArray(t).some(o=>o.status==='tamamlandi' && o.sonOperasyon); }
function tadilatBekliyorMu(t){ return !tadilatTamamlandiMi(t) && tadilatBekleyenAdet(t) > 0; }
function tadilatBekleyenler(atolye){
  const list = tadilatArray().filter(t=>tadilatBekliyorMu(t)).sort((a,b)=>a.olusturmaTs-b.olusturmaTs);
  return atolye ? list.filter(t=>(t.atolye||'imalat')===atolye) : list;
}
// Bir kullanıcının erişebildiği TÜM atölyelerdeki bekleyen talepleri birleştirir (tekrarsız).
function tadilatBekleyenlerCombined(code){
  const atolyeler = getUserAtolyeler(code);
  const seen = new Set(); const out = [];
  atolyeler.forEach(a=>{ tadilatBekleyenler(a).forEach(t=>{ if(!seen.has(t.id)){ seen.add(t.id); out.push(t); } }); });
  return out;
}
/* Çoklu iş izni olan operatör (ör. birden çok makineye bakan usta) aynı anda birden fazla tadilat açabilir (15.12.2026,
   kullanıcı isteği: "A makinesinin sayacı çalışırken B için yeni tadilat başlatamıyor"). Tadilat sekmesi hangisini
   gösterecek: tadilatSeciliOpId. tadilatYeniAl: açık işi bırakmadan bekleyen listeyi aç ("Başka tadilat al"). */
let tadilatSeciliOpId = null, tadilatYeniAl = false;
function tadilatCokluMu(){ return !!(session && (STATE.operators[session.username]||{}).multiJob); }
function tadilatSec(opId){ tadilatSeciliOpId = opId; tadilatYeniAl = false; tadilatDurusPickerOpen = false; render(); }
function tadilatYeniAlAc(){ if(!tadilatCokluMu()) return; tadilatYeniAl = true; render(); }
function tadilatYeniAlKapat(){ tadilatYeniAl = false; render(); }
function myActiveTadilatSession(){
  if(tadilatSeciliOpId){
    const sec = myAllTadilatSessions().find(x => x.operasyon.id===tadilatSeciliOpId);
    if(sec) return sec;
  }
  let paused = null;
  for(const t of tadilatArray()){
    const op = tadilatOperasyonlarArray(t).find(o=>o.status!=='tamamlandi' && o.operatorUsername===session.username);
    if(op){
      if(op.status==='devam') return { tadilat:t, operasyon:op };
      if(op.status==='duruş' && !paused) paused = { tadilat:t, operasyon:op };
    }
  }
  return paused;
}
// Kesinti zinciri yüzünden bir operatörün AYNI ANDA birden fazla yarım tadilatı olabilir (biri
// aktif, diğerleri duraklatılmış) — Makineler listesinde HİÇBİRİ kaybolmasın diye hepsini döner.
function myAllTadilatSessions(){
  const out = [];
  tadilatArray().forEach(t=>{
    tadilatOperasyonlarArray(t).forEach(op=>{
      if(op.status!=='tamamlandi' && op.operatorUsername===session.username) out.push({ tadilat:t, operasyon:op });
    });
  });
  return out.sort((a,b)=>{
    if(a.operasyon.status==='devam' && b.operasyon.status!=='devam') return -1;
    if(b.operasyon.status==='devam' && a.operasyon.status!=='devam') return 1;
    return (b.operasyon.duruşTs||b.operasyon.baslamaTs||0) - (a.operasyon.duruşTs||a.operasyon.baslamaTs||0);
  });
}
function canCreateTadilat(){
  if(!session) return false;
  if(session.isSuperAdmin) return true;
  if(!session.isAdmin) return false;
  const op = STATE.operators[session.username]||{};
  if(op.permTadilatOlustur===true) return true;
  if(op.permTadilatOlustur===false) return false;
  return !!(session.isSef || session.isUretimSef); // varsayılan: Şef/Üretim Şef açabilir, diğer yöneticiler kapalı (Ayarlar'dan açılabilir)
}
// Tamamlanan tadilatların süre/istatistik analizini üretim şefleri ve müdürü de görebilsin diye
// SuperAdmin ile sınırlı değil — Şef/Üretim Şefi/Admin/SuperAdmin hepsi görebiliyor. Talep açma/
// alma yetkisi bundan ayrı (canCreateTadilat), Şef ve izinli diğer hesaplar hâlâ talep açabilir.
function canViewTadilatAnaliz(){ return !!(session && (session.isSef || session.isUretimSef || session.isAdmin || session.isSuperAdmin)); }
function toggleTadilatYetkisi(code){
  const op = STATE.operators[code] || {};
  const effectiveNow = op.permTadilatOlustur===true ? true : (op.permTadilatOlustur===false ? false : !!(op.isSef || op.isUretimSef));
  DB.ref('operators/'+code+'/permTadilatOlustur').set(!effectiveNow);
}
// Operatör/yönetici en son hangi atölye için talep açtıysa, bir sonraki sefer form o atölyede
// açılsın diye kullanıcı bazlı hatırlıyoruz (localStorage) — her talepte "İmalat"a geri dönmesin.
function tadilatFormAtolyeGet(){
  const saved = load('tadilat_form_atolye_'+(session?session.username:'anon'), 'imalat');
  const allowed = session ? getUserAtolyeler(session.username) : ['imalat'];
  return allowed.includes(saved) ? saved : allowed[0];
}
function tadilatFormAtolyeSet(v){ save('tadilat_form_atolye_'+(session?session.username:'anon'), v); }
function addTadilat(){
  if(!canCreateTadilat()) return;
  const uKodu = (document.getElementById('tad-ukodu')?.value||'').trim();
  const kisaAciklama = (document.getElementById('tad-kisaaciklama')?.value||'').trim();
  const adet = (document.getElementById('tad-adet')?.value||'').trim();
  const bolum = document.getElementById('tad-bolum')?.value || '';
  const talepMakine = (document.getElementById('tad-makine')?.value||'').trim().toUpperCase();
  const talepEdenKisi = (document.getElementById('tad-kisi')?.value||'').trim();
  const atolye = document.getElementById('tad-atolye')?.value || 'imalat';
  const aciklama = (document.getElementById('tad-aciklama')?.value||'').trim();
  if(!uKodu){ toast('U kodu girin'); return; }
  if(!kisaAciklama){ toast('Açıklama girin'); return; }
  if(!adet){ toast('Adet girin'); return; }
  if(!/^\d+$/.test(adet)){ toast('Adet sadece rakam olmalı'); return; }
  const kisiErr = validateTalepEdenKisi(talepEdenKisi);
  if(kisiErr){ toast(kisiErr); return; }
  if(!bolum){ toast('Talep eden bölümü seçin'); return; }
  if(!tadilatBolumOptions().includes(bolum)){ toast('Bölümü listeden seçin'); return; }
  const makineErr = validateTalepMakine(bolum, talepMakine);
  if(makineErr){ toast(makineErr); return; }
  if(!aciklama){ toast('Ne işlem yapılacağını girin'); return; }
  if(!tadilatAdetOnayli(adet)) return;
  tadilatFormAtolyeSet(atolye);
  const id = uid();
  DB.ref('tadilatlar/'+id).set({
    uKodu, kisaAciklama, adet, bolum, talepMakine, talepEdenKisi: canonicalTalepEdenKisi(talepEdenKisi), atolye, aciklama,
    olusturanUsername: session.username, olusturanName: session.displayName, olusturmaTs: Date.now()
  }).then(()=>{
    toast('Tadilat talebi oluşturuldu');
    newTadilatForm = { uKodu:'', kisaAciklama:'', bolum:'', talepMakine:'', talepKisi:'', adet:'', aciklama:'', aciklamaManual:false };
    tadPresetSelections = {}; tadPresetInsertedLines = {};
    ['tad-ukodu','tad-kisaaciklama','tad-adet','tad-bolum','tad-makine','tad-kisi','tad-aciklama'].forEach(fid=>{ const el=document.getElementById(fid); if(el) el.value=''; });
  });
}
function deleteTadilat(id){
  if(!session || !session.isSuperAdmin){ toast('Bu işlem için SuperAdmin yetkisi gerekli'); return; }
  if(!confirm('Bu tadilat talebini silmek istediğinize emin misiniz? Bu işlem geri alınamaz.')) return;
  DB.ref('tadilatlar/'+id).remove();
}
// Rapor ekranındaki "Düzelt" ile aynı mantık: tadilat talebinin temel bilgilerini (kod, açıklama,
// adet, bölüm, makine, kişi, atölye) düzeltebilmek için — yöneticiler (canCreateTadilat) kullanır.
let tadilatEditId = null;
let tadilatEditForm = null;
function openTadilatEdit(id){
  if(!canCreateTadilat()) return;
  const t = tadilatlar[id]; if(!t) return;
  tadilatEditId = id;
  tadilatEditForm = { uKodu:t.uKodu||'', kisaAciklama:t.kisaAciklama||'', adet:t.adet||'', bolum:t.bolum||'', talepMakine:t.talepMakine||'', talepEdenKisi:t.talepEdenKisi||'', atolye:t.atolye||'imalat', aciklama:t.aciklama||'', aciklamaManual:false };
  render();
}
function cancelTadilatEdit(){ tadilatEditId = null; tadilatEditForm = null; render(); }
function saveTadilatEdit(id){
  if(!canCreateTadilat()) return;
  const uKodu = (document.getElementById('tedit-ukodu')?.value||'').trim();
  const kisaAciklama = (document.getElementById('tedit-kisaaciklama')?.value||'').trim();
  const adet = (document.getElementById('tedit-adet')?.value||'').trim();
  const bolum = document.getElementById('tedit-bolum')?.value || '';
  const talepMakine = (document.getElementById('tedit-makine')?.value||'').trim().toUpperCase();
  const talepEdenKisi = (document.getElementById('tedit-kisi')?.value||'').trim();
  const t0 = tadilatlar[id] || {};
  const atolye = session.isSuperAdmin ? (document.getElementById('tedit-atolye')?.value || 'imalat') : (t0.atolye || 'imalat');
  const aciklama = (document.getElementById('tedit-aciklama')?.value||'').trim();
  if(!uKodu){ toast('U kodu boş olamaz'); return; }
  if(!kisaAciklama){ toast('Açıklama boş olamaz'); return; }
  if(!adet){ toast('Adet boş olamaz'); return; }
  if(!/^\d+$/.test(adet)){ toast('Adet sadece rakam olmalı'); return; }
  const kisiErr2 = validateTalepEdenKisi(talepEdenKisi);
  if(kisiErr2){ toast(kisiErr2); return; }
  if(!bolum){ toast('Talep eden bölüm boş olamaz'); return; }
  const makineErr = validateTalepMakine(bolum, talepMakine);
  if(makineErr){ toast(makineErr); return; }
  if(!aciklama){ toast('Ne işlem yapılacağı boş olamaz'); return; }
  if(String(adet)!==String(t0.adet||'') && !tadilatAdetOnayli(adet)) return;
  DB.ref('tadilatlar/'+id).update({ uKodu, kisaAciklama, adet, bolum, talepMakine, talepEdenKisi: canonicalTalepEdenKisi(talepEdenKisi), atolye, aciklama }).then(()=>{
    toast('Tadilat talebi güncellendi');
    cancelTadilatEdit();
  });
}
let tadilatMakineSecimId = null; // hangi bekleyen tadilat kartı için makine seçim kutusu açık
function openTadilatMakineSecim(id){ tadilatMakineSecimId = id; render(); }
function cancelTadilatMakineSecim(){ tadilatMakineSecimId = null; render(); }
// Operatörün şu an "Tadilat" sebebiyle duraklattığı bir üretim işi varsa, o işin makinesini
// otomatik makine önerisi olarak kullanıyoruz (çünkü tadilatı muhtemelen aynı makinede yapıyor).
function tadilatKaynakMakine(){
  const kaynakTad = myActiveTadilatSession();
  if(kaynakTad && kaynakTad.operasyon.status==='duruş' && kaynakTad.operasyon.makine) return kaynakTad.operasyon.makine;
  const kaynak = entriesArray().find(e => e.operatorUsername===session.username && e.status==='duruş' && isTadilatReason(e.duruşNedeni));
  return kaynak ? kaynak.makine : '';
}
// Faz 5 / Madde 6 — İç İçe Kesinti Zinciri: bir tadilat yaparken daha acil bir tadilat gelirse,
// operatör elindekini "Tadilat duruşu" sebebiyle duraklatabilir (aynı üretim işlerindeki duruş
// mekanizması) ve doğrudan yeni tadilata geçebilir. Yeni tadilatı bitirdiğinde otomatik olarak
// duraklattığı ilk tadilata geri döner — zincir kaç seviye derinleşirse derinleşsin, her adım
// bir öncekine referans taşıdığı için sırayla geri sarılır.
let tadilatDurusPickerOpen = false;
function openTadilatDurusPicker(){ tadilatDurusPickerOpen = true; render(); }
function cancelTadilatDurusPicker(){ tadilatDurusPickerOpen = false; render(); }
function confirmTadilatDurus(){
  const reason = durusReasonSel==='Diğer' ? (document.getElementById('durus-custom')?.value||'').trim() : durusReasonSel;
  if(!reason){ toast('Duruş nedeni seçmelisin'); return; }
  const sess = myActiveTadilatSession();
  if(!sess || sess.operasyon.status!=='devam'){ toast('Aktif bir tadilatın yok'); return; }
  const { tadilat: t, operasyon: op } = sess;
  const isInterrupt = isTadilatReason(reason);
  // Kesinti durumunda (başka bir tadilata geçiş) gerçek duruş sayacı HEMEN başlamıyor — hangi işi
  // alacağına karar verirken geçen süre A'nın duruşuna sayılmasın diye. Bu "seçim süresi" ayrı
  // (gecisBaslangic) tutuluyor; yeni tadilat FİİLEN başladığı an gerçek duruş sayacı da başlıyor
  // (bkz. tadilatAl), o ana kadarki fark ise "gecisSureToplamMs" olarak (sadece SuperAdmin görür) kaydediliyor.
  tadilatOpUpdate(t, op, op.id, {
    status:'duruş', duruşNedeni: reason,
    duruşTs: isInterrupt ? null : Date.now(),
    gecisBaslangic: isInterrupt ? Date.now() : null
  }).then(()=>{
    tadilatDurusPickerOpen = false; durusReasonSel=''; durusCustom='';
    toast('Duruş kaydedildi');
    if(isInterrupt){
      bigToast('Tadilat duraklatıldı — diğer tadilata geçebilirsin.');
      tadilatForceBekleyen = true;
      view = 'tadilat';
    } else {
      bigToast('Tadilat duraklatıldı.');
    }
    if(reason===GUN_SONU_REASON){
      carryGunSonuToOtherPausedEntries(session.username, []);
      carryGunSonuToOtherPausedTadilatOps(session.username, t.id+'_'+op.id);
    }
    render();
  }).catch(err=>{ console.error(err); toast('Duraklatılamadı: '+(err&&err.message||'hata')); });
}
// operations.js'teki carryGunSonuToOtherPausedEntries ile AYNI mantık ama tadilat operasyonları
// için — bir operatör herhangi bir işine (üretim ya da tadilat) Gün Sonu verdiğinde, elinde
// duruşta unutulmuş başka bir tadilat operasyonu varsa (ör. malzeme bekleyen, geri dönülmemiş)
// onu da Gün Sonu'na çeviriyoruz — yoksa gece boyu gerçek saatle duruşta saymaya devam eder.
function carryGunSonuToOtherPausedTadilatOps(username, excludeKey){
  const now = Date.now();
  tadilatArray().forEach(t=>{
    tadilatOperasyonlarArray(t).forEach(op=>{
      const key = t.id+'_'+op.id;
      if(op.operatorUsername!==username || op.status!=='duruş' || key===excludeKey || isVerimlilikDisiDurus(op.duruşNedeni)) return;
      const extra = op.duruşTs ? Math.max(0, now - op.duruşTs) : 0;
      const duruşToplamMs = (op.duruşToplamMs||0) + extra;
      const durusLog = appendDurusLog(op.durusLog, op.duruşNedeni, extra, op.duruşTs);
      // gunSonuOncesiNeden: bkz. operations.js'teki aynı alan — bu operasyonun cascade ile mi
      // (gerçek bir önceki nedeni var) yoksa doğrudan mı Gün Sonu'na düştüğünü ayırt eder.
      tadilatOpUpdate(t, op, op.id, { duruşNedeni: GUN_SONU_REASON, duruşTs: now, duruşToplamMs, durusLog, gunSonuOncesiNeden: op.duruşNedeni });
    });
  });
}
// carryGunSonuToOtherPausedTadilatOps'un tersi — operations.js'teki wakeOtherGunSonuEntries ile
// aynı mantık, tadilat operasyonları için: operatör fiilen çalışmaya döndüğünde, cascade ile
// Gün Sonu'na düşmüş operasyonları gerçek nedenlerine geri döndürüp yeniden GERÇEK duruş
// saymaya başlatır.
function wakeOtherGunSonuTadilatOps(username, excludeKey){
  const now = Date.now();
  tadilatArray().forEach(t=>{
    tadilatOperasyonlarArray(t).forEach(op=>{
      const key = t.id+'_'+op.id;
      if(op.operatorUsername!==username || op.status!=='duruş' || key===excludeKey || op.duruşNedeni!==GUN_SONU_REASON || !op.gunSonuOncesiNeden) return;
      const extra = op.duruşTs ? Math.max(0, now - op.duruşTs) : 0;   // bkz. wakeOtherGunSonuEntries (22.12.2026)
      tadilatOpUpdate(t, op, op.id, { duruşNedeni: op.gunSonuOncesiNeden, duruşTs: now, gunSonuOncesiNeden: null,
        excludedMs: (op.excludedMs||0) + extra, excludedLog: appendDurusLog(op.excludedLog, GUN_SONU_REASON, extra, op.duruşTs) });
    });
  });
}
function devamEtTadilatDurus(){
  const sess = myActiveTadilatSession();
  if(!sess || sess.operasyon.status!=='duruş') return;
  const { tadilat: t, operasyon: op } = sess;
  const extra = op.duruşTs ? Math.max(0, Date.now()-op.duruşTs) : 0;
  const isGunSonu = isVerimlilikDisiDurus(op.duruşNedeni);   // H3 (13.10.2026): Planlı Mola da duruş değil
  // DÜZELTME: Eskiden Gün Sonu beklemesi de KOŞULSUZ duruşToplamMs'e ekleniyordu (üretim
  // işlerindeki bitir()/devamEt() ise excludedMs'e ayırıyor). Bu yüzden bir tadilat 17:30'da
  // Gün Sonu ile duraklatılıp ertesi sabah devam ettirildiğinde, gece boyu geçen ~14.5 saat
  // gerçek bir duruşmuş gibi raporlara giriyordu (Duruş Analizi'nde uydurma bir kalem).
  // Artık üretim tarafıyla aynı ayrım yapılıyor ve excludedMs de yazılıyor.
  const duruşToplamMs = (op.duruşToplamMs||0) + (isGunSonu?0:extra);
  const excludedMs = (op.excludedMs||0) + (isGunSonu?extra:0);
  const durusLog = (!isNaN(extra) && !isGunSonu) ? appendDurusLog(op.durusLog, op.duruşNedeni, extra, op.duruşTs) : (op.durusLog||null);
  // GÜN SONU süresini de (durusLog'a benzer şekilde) zaman damgalı ayrı bir listede tutuyoruz —
  // yoksa "hangi gün ne kadarı Gün Sonu'na ait" bilinemiyor, günlere bölünürken bu süre ya hiç
  // düşülmüyor (Özet tablosu şişiyor) ya da yanlış güne düşülüyor (Gantt'ta iş "hiç yapılmamış"
  // gibi sıfırlanıyor) — bkz. renderMachineModal'daki gün-bazlı bölme mantığı.
  const excludedLog = (!isNaN(extra) && isGunSonu) ? appendDurusLog(op.excludedLog, op.duruşNedeni, extra, op.duruşTs) : (op.excludedLog||null);
  // Hiç gerçek duruş başlamadan (kesinti sonrası "hangi işi alacağım" kararı verilirken) direkt
  // "Devam Ettir"e basılırsa, o karar süresi de geçiş süresine (duruşa değil) ekleniyor.
  const gecisEk = (!op.duruşTs && op.gecisBaslangic) ? Math.max(0, Date.now()-op.gecisBaslangic) : 0;
  const gecisSureToplamMs = (op.gecisSureToplamMs||0) + gecisEk;
  tadilatOpUpdate(t, op, op.id, { status:'devam', duruşNedeni:null, duruşTs:null, gunSonuOncesiNeden:null, gecisBaslangic:null, duruşToplamMs, excludedMs, gecisSureToplamMs, durusLog, excludedLog }).then(()=>{
    // DÜZELTME: Buradaki mesaj eskiden duraklatma mesajının aynısıydı ("Duruş kaydedildi") —
    // operatör yanlışlıkla tekrar duraklattığını sanabiliyordu. Ayrıca .catch yoktu: yazma
    // reddedilirse hiçbir uyarı çıkmadan operasyon duruşta kalıyordu.
    toast('Tadilata devam ediliyor');
    render();
    // Operatör fiilen çalışmaya döndü — elinde cascade ile Gün Sonu'na düşmüş başka iş/tadilat
    // varsa gerçek nedenlerine geri döndür (bkz. operations.js'teki aynı desen).
    wakeOtherGunSonuEntries(session.username, []);
    wakeOtherGunSonuTadilatOps(session.username, t.id+'_'+op.id);
  }).catch(err=>{ console.error('devamEtTadilatDurus hatası', err); toast('Devam ettirilemedi: '+(err&&err.message||'hata')); });
}
// "Diğer tadilata geçebilirsin" uyarısında yanlışlıkla duraklattıysa ya da vazgeçtiyse, direkt
// buradan iptal edip duraklattığı işe geri dönebilsin diye. Duraklatılan iş ya AKTİF BİR TADİLAT
// (confirmTadilatDurus'tan gelir, devamEtTadilatDurus bunu bulur) ya da NORMAL BİR ÜRETİM İŞİ
// olabilir (confirmDurus'tan tadilat nedenli duruş verilince gelir) — devamEtTadilatDurus sadece
// tadilat oturumlarını bildiği için ikinci durumda hiçbir şey yapmadan sessizce çıkıyor ve buton
// tepkisiz görünüyordu. İkisini de kontrol edip uygun olanı devam ettiriyoruz.
function cancelTadilatInterrupt(){
  tadilatForceBekleyen = false;
  const sess = myActiveTadilatSession();
  if(sess && sess.operasyon.status==='duruş'){ devamEtTadilatDurus(); return; }
  const entry = entriesArray().find(e => e.operatorUsername===session.username && e.status==='duruş' && isTadilatReason(e.duruşNedeni));
  if(entry){ devamEt(entry.id); activeDetailId = entry.id; activeGroupId = entry.groupId || null; view = 'list'; }
  render();
}
function tadilatAl(tadilatId, makine){
  const t = tadilatlar[tadilatId]; if(!t || !tadilatBekliyorMu(t)){ toast('Bu talep şu an müsait değil'); return; }
  if(!makine){ toast('Hangi makinede yapacağını seç'); return; }
  makine = makineEtiketi(makine);   // elle "Ut05" yazılsa da listedeki makine olarak kaydedilir
  // Kaynak önceliği: önce operatörün "Tadilat duruşu" ile duraklattığı BAŞKA bir tadilat var mı
  // bak (iç içe kesinti zinciri) — yoksa madde 3/4'teki gibi duraklattığı bir üretim işine bak.
  const kaynakTad = myActiveTadilatSession();
  const kaynakTadGecerli = kaynakTad && kaynakTad.operasyon.status==='duruş' && isTadilatReason(kaynakTad.operasyon.duruşNedeni);
  const kaynak = !kaynakTadGecerli ? entriesArray().find(e => e.operatorUsername===session.username && e.status==='duruş' && isTadilatReason(e.duruşNedeni)) : null;
  const opId = uid();
  const now = Date.now();
  const opAdet = tadilatBekleyenAdet(t);   // kısmi aktarda yalnız bekleyen parçalar; normalde talebin tamamı
  // Duraklattığı tadilat (kaynakTad) için gerçek duruş sayacı ŞİMDİ başlıyor — o ana kadar (hangi
  // işi alacağına karar verirken) geçen süre duruşa hiç sayılmıyor, ayrı bir alanda toplanıyor.
  if(kaynakTadGecerli){
    const kOp = kaynakTad.operasyon;
    const gecisSuresi = kOp.gecisBaslangic ? Math.max(0, now - kOp.gecisBaslangic) : 0;
    tadilatOpUpdate(kaynakTad.tadilat, kOp, kOp.id, {
      duruşTs: now, gecisBaslangic: null,
      gecisSureToplamMs: (kOp.gecisSureToplamMs||0) + gecisSuresi
    });
  }
  DB.ref(`tadilatlar/${tadilatId}/operasyonlar/${opId}`).set({
    operatorUsername: session.username, operatorName: session.displayName, makine,
    baslamaTs: now, bitisTs: null, status:'devam', sonOperasyon: false, adet: opAdet,
    kaynakEntryId: kaynak ? kaynak.id : null,
    kaynakTadilatRef: kaynakTadGecerli ? { tadilatId: kaynakTad.tadilat.id, opId: kaynakTad.operasyon.id } : null
  }).then(()=>{
    activeTadilatId = tadilatId;
    activeTadilatOpId = opId;
    tadilatMakineSecimId = null;
    tadilatForceBekleyen = false;
    tadilatYeniAl = false; tadilatSeciliOpId = opId;   // yeni alınan iş ekrana gelir; öncekiler şeritten seçilir
    if(opAdet < tadilatToplamAdet(t)) bigToast(`${opAdet} adetle başladın — talebin diğer ${tadilatToplamAdet(t) - opAdet} adedi başka operasyonda.`);
    render();
  }).catch(err=>{ console.error(err); toast('Tadilat alınamadı: '+(err&&err.message||'hata')); });
}
// Aktif operasyonu bitirir. "Son operasyon mu" kararı artık İŞE BAŞLARKEN değil, İŞİ BİTİRİRKEN
// veriliyor — çünkü operatör çoğu zaman işin tek seferde mi bitecek yoksa devamı mı gelecek
// bunu ancak işin içine girince anlıyor. sonOperasyon true ise talep tamamen kapanır; false ise
// talep tekrar "bekleyen" listesine döner (bir sonraki operasyon için). Kaynak (üretim işi VEYA
// duraklatılmış başka bir tadilat) varsa, bu SADECE bu operatörün kendi duraklattığı şeyi geri
// getirir — talebin genel kapanma durumundan bağımsız çalışır.
function tadilatBitir(tadilatId, opId, sonOperasyon){
  const t = tadilatlar[tadilatId]; if(!t) return;
  const isLegacy = !t.operasyonlar && opId==='legacy';
  const op = tadilatOperasyonlarArray(t).find(o=>o.id===opId);
  if(!op){ toast('Operasyon bulunamadı'); return; }
  const bitisTs = Date.now();
  /* Kısmi aktarda "Tamamen Bitir": başka parçalar hâlâ işlemdeyse yalnız bu operasyonun parçaları biter
     (parcaBitti) — talep kapanmaz, "tamamlandı" bildirimi gitmez; son parça bitince sonOperasyon yazılır. */
  const kalanParca = sonOperasyon && !isLegacy ? tadilatToplamAdet(t) - tadilatBitenAdet(t) - tadilatOpAdet(t, op) : 0;
  const parcaBitti = !!sonOperasyon && kalanParca > 0;
  if(parcaBitti) sonOperasyon = false;
  const writeP = isLegacy
    ? DB.ref('tadilatlar/'+tadilatId).update({ status:'tamamlandi', bitisTs }) // eski kayıt formatı
    : tadilatOpUpdate({ ...t, id: tadilatId }, op, opId, { status:'tamamlandi', bitisTs, sonOperasyon: !!sonOperasyon, ...(parcaBitti ? { parcaBitti: true } : {}) });
  writeP.then(()=>{
    let kaynakVarMi = false, kaynakTadilatVarMi = false;
    // Önce iç içe kesinti zinciri: duraklatılmış başka bir tadilat varsa ona dön.
    if(op.kaynakTadilatRef && op.kaynakTadilatRef.tadilatId){
      const kt = tadilatlar[op.kaynakTadilatRef.tadilatId];
      const kop = kt && kt.operasyonlar && kt.operasyonlar[op.kaynakTadilatRef.opId];
      if(kop && kop.status==='duruş'){
        // Duraklatılmış tadilatı olduğu gibi (hâlâ duruşta) bırakıyoruz — operatör "Devam Ettir"e
        // basınca kaldığı yerden sürdürüyor. Burada sadece ekranı ona yönlendiriyoruz.
        activeTadilatId = op.kaynakTadilatRef.tadilatId;
        activeTadilatOpId = op.kaynakTadilatRef.opId;
        kaynakTadilatVarMi = true;
      }
    }
    if(!kaynakTadilatVarMi && op.kaynakEntryId){
      const src = STATE.entries[op.kaynakEntryId];
      if(src && src.status==='duruş'){
        const extra = src.duruşTs ? Math.max(0, Date.now()-src.duruşTs) : 0;
        // DÜZELTME (bkz. devamEtTadilatDurus'taki aynı düzeltme): Gün Sonu süresi de koşulsuz
        // duruşToplamMs'e ekleniyordu; artık üretim tarafıyla aynı şekilde excludedMs'e ayrılıyor.
        const isGunSonuSrc = isVerimlilikDisiDurus(src.duruşNedeni);   // H3: Planlı Mola da
        const duruşToplamMs = (src.duruşToplamMs||0) + (isGunSonuSrc?0:extra);
        const excludedMs = (src.excludedMs||0) + (isGunSonuSrc?extra:0);
        const durusLog = !isGunSonuSrc ? appendDurusLog(src.durusLog, src.duruşNedeni, extra, src.duruşTs) : (src.durusLog||null);
        const excludedLog = isGunSonuSrc ? appendDurusLog(src.excludedLog, src.duruşNedeni, extra, src.duruşTs) : (src.excludedLog||null);
        DB.ref('entries/'+op.kaynakEntryId).update({ duruşNedeni: TADILAT_SONRASI_REASON, duruşTs: Date.now(), gunSonuOncesiNeden: null, duruşToplamMs, excludedMs, durusLog, excludedLog });
        kaynakVarMi = true;
      }
    }
    if(!kaynakTadilatVarMi) { activeTadilatId = null; activeTadilatOpId = null; }
    if(parcaBitti){
      bigToast(`${tadilatOpAdet(t, op)} adet tamamlandı — talebin kalan ${kalanParca} adedi diğer operasyonda devam ediyor.`);
    } else if(sonOperasyon){
      bigToast(kaynakTadilatVarMi
        ? 'Tadilat tamamlandı. Duraklattığın önceki tadilata dönüyorsun.'
        : kaynakVarMi
        ? 'Tadilat tamamlandı. Tadilat duruşu devam ettirildi ve tadilat sonrası ayar duruşu başlatıldı.'
        : 'Tadilat tamamlandı.');
    } else {
      bigToast(kaynakTadilatVarMi
        ? 'Bu operasyon tamamlandı, tadilat sıradaki operasyonu bekliyor. Duraklattığın önceki tadilata dönüyorsun.'
        : kaynakVarMi
        ? 'Bu operasyon tamamlandı, tadilat sıradaki operasyonu bekliyor. Tadilat duruşu devam ettirildi ve tadilat sonrası ayar duruşu başlatıldı.'
        : 'Bu operasyon tamamlandı — tadilat sıradaki operasyon için bekleyenler listesine döndü.');
    }
    if(!kaynakTadilatVarMi && kaynakVarMi) activeDetailId = op.kaynakEntryId;
    view = kaynakTadilatVarMi ? 'tadilat' : 'list';
    render();
  }).catch(err=>{ console.error(err); toast('Tadilat bitirilemedi: '+(err&&err.message||'hata')); });
}
let tadilatKismiAktar = null;   // { tadilatId, opId } — açık pencere
function openTadilatKismiAktar(tadilatId, opId){ tadilatKismiAktar = { tadilatId, opId }; render(); setTimeout(()=>{ const el = document.getElementById('tad-kismi-adet'); if(el) el.focus(); }, 30); }
function cancelTadilatKismiAktar(){ tadilatKismiAktar = null; render(); }
/* Saf: yazılacak yollar ya da hata metni (test edilebilir) */
function tadilatKismiAktarYazimi(t, tadilatId, op, miktarRaw, kim, ts, kayitId){
  const mevcut = tadilatOpAdet(t, op), miktar = Number(String(miktarRaw || '').trim());
  if(!String(miktarRaw || '').trim() || !Number.isFinite(miktar) || miktar <= 0) return { hata: 'Geçerli bir adet girin' };
  if(!Number.isInteger(miktar)) return { hata: 'Adet tam sayı olmalı' };
  if(miktar >= mevcut) return { hata: `Kalan adedin tamamını (${mevcut}) aktaracaksan "Bu Operasyonu Bitir" kullan — Kısmi Aktar sadece BİR KISMINI ayırmak içindir.` };
  const u = {};
  u[`tadilatlar/${tadilatId}/operasyonlar/${op.id}/adet`] = mevcut - miktar;
  u[`tadilatlar/${tadilatId}/kismiAktarlar/${kayitId}`] = { opId: op.id, adet: miktar, makine: op.makine || '', ts, kim: kim.username, kimAdi: kim.displayName || '' };
  return { u, miktar, kalan: mevcut - miktar };
}
function confirmTadilatKismiAktar(){
  const k = tadilatKismiAktar; if(!k) return;
  const t = tadilatlar[k.tadilatId]; const op = t && tadilatOperasyonlarArray({ ...t, id: k.tadilatId }).find(o=>o.id===k.opId);
  if(!op || !(op.status==='devam' || op.status==='duruş')){ toast('Operasyon bulunamadı'); tadilatKismiAktar = null; render(); return; }
  const r = tadilatKismiAktarYazimi(t, k.tadilatId, op, document.getElementById('tad-kismi-adet')?.value, session, Date.now(), uid());
  if(r.hata){ toast(r.hata); return; }
  DB.ref().update(r.u).then(()=>{
    tadilatKismiAktar = null;
    bigToast(`${r.miktar} adet bir sonraki operasyona aktarıldı — ${r.kalan} adet ile burada devam ediyorsun.`);
    render();
  }).catch(err=>{ console.error(err); toast('Aktarılamadı: '+(err&&err.message||'hata')); });
}
function renderTadilatKismiAktarModal(){
  const k = tadilatKismiAktar; if(!k) return '';
  const t = tadilatlar[k.tadilatId]; const op = t && tadilatOperasyonlarArray({ ...t, id: k.tadilatId }).find(o=>o.id===k.opId);
  if(!op){ tadilatKismiAktar = null; return ''; }
  return `<div class="modal-overlay" onclick="if(event.target===this) cancelTadilatKismiAktar()">
    <div class="modal-box" style="max-width:400px">
      <div class="modal-header">
        <div><div class="modal-title" style="font-size:18px">${ico('shuffle',14)} Kısmi Aktar</div><div class="modal-sub">${esc(t.uKodu||'')} · ${esc(op.makine||'')} · Mevcut adet: ${tadilatOpAdet(t, op)}</div></div>
        <button class="icon-btn" onclick="cancelTadilatKismiAktar()">${ico('x',14)}</button>
      </div>
      <div class="modal-body">
        <div class="field"><label>Kaç adet hazır, bir sonraki operasyona aktarılsın?</label><input id="tad-kismi-adet" inputmode="numeric" placeholder="ör. 1" oninput="this.value=this.value.replace(/\\D/g,'')"></div>
        <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:14px">Bu miktar senin operasyonundan düşülür ve Bekleyen Tadilat İşleri listesine döner — bir sonraki operasyonu yapacak kişi "Bu İşi Al" deyince o adetle başlar. Sen kalan adetle burada çalışmaya devam edersin.</div>
        <div style="display:flex;gap:10px">
          <button class="btn-primary" onclick="confirmTadilatKismiAktar()">${ico('check',14)} Aktar</button>
          <button class="btn-ghost" onclick="cancelTadilatKismiAktar()">${ico('x',14)} Vazgeç</button>
        </div>
      </div>
    </div>
  </div>`;
}
function fasonBekleyenCount(){
  return entriesArray().filter(e => (e.status==='devam'||e.status==='duruş') && isFasonMachine(e.makine)).length;
}
function allMachineCodes(){ return allMachines().map(m=>m.code); }
function resolveMachineLabel(code){ const m = allMachines().find(x=>x.code===code); return m ? `${m.code} · ${m.name}` : ""; }
let session = load('rota_remember', false) ? load('rota_session', null) : null;
let theme = load('rota_theme', 'dark');
let view = 'list';
let nowTick = Date.now();
let newForm = { isEmriNo:'', bilesen:'', makine:'', malzemeCinsi:'', capBoy:'', adet:'', not:'', sonOperasyon:false, stockItemId:'', stockMiktar:'', cokluMode:false, cokluItems:[{isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''},{isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''}] };
function toggleCokluMode(v){ newForm.cokluMode = v; render(); }
function addCokluItem(){ newForm.cokluItems.push({isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''}); render(); }
function removeCokluItem(i){ newForm.cokluItems.splice(i,1); render(); }
let activeDetailId = null; // görüntülenen aktif işin id'si (Makineler listesinden tıklanan)
let activeGroupId = null; // görüntülenen çoklu iş emri grubunun id'si
function openGroupDetail(groupId){ activeGroupId = groupId; render(); }
function closeGroupDetail(){ activeGroupId = null; view='list'; render(); }
let editingActiveId = null; // düzenleme modunda olan aktif işin id'si
let editForm = { talepNo:'', malzemeCinsi:'', capBoy:'', adet:'', not:'', sonOperasyon:false };
function openEditActive(id){
  const active = STATE.entries[id] || {};
  editingActiveId = id;
  editForm = { talepNo: active.talepNo || active.isEmriNo || '', malzemeCinsi: active.malzemeCinsi||'', capBoy: active.capBoy||'', adet: active.adet||'', not: active.not||'', sonOperasyon: !!active.sonOperasyon };
  render();
}
function cancelEditActive(){ editingActiveId = null; render(); }
function saveEditActive(id){
  const before = STATE.entries[id] || {};
  const talepNoRaw = (document.getElementById('edit-talepno').value||'').trim();
  const malzemeCinsi = (document.getElementById('edit-malzeme-cinsi').value||'').trim();
  const capBoy = (document.getElementById('edit-cap-boy').value||'').trim();
  const adet = (document.getElementById('edit-adet').value||'').trim();
  const not = (document.getElementById('edit-not').value||'').trim();
  const sonOperasyon = !!document.getElementById('edit-son-operasyon')?.checked;
  if(!talepNoRaw){ toast('İş Talep No boş olamaz'); return; }
  if(!adet){ toast('Adet boş olamaz'); return; }
  if(!/^\d+$/.test(adet)){ toast('Adet sadece rakam olmalı'); return; }
  if(!isEmriValid(talepNoRaw)){ toast(`"${talepNoRaw}" bulunamadı, lütfen kodunuzu kontrol edin`); return; }

  // U kodu operatör tarafından elle girilmiyor — Talep No'dan, aynı "+ Yeni Kayıt" akışındaki gibi
  // ERP listesinden otomatik çözülüyor. Varsa mevcut bileşen (_ZARF/_ELMAS) korunuyor.
  const existingBilesen = bilesenOfCode(before.isEmriNo);
  const { isEmriNo, talepNo } = resolveTrackingCode(talepNoRaw, existingBilesen);

  const fieldLabels = { talepNo:'İş Talep No', malzemeCinsi:'Malzeme Cinsi', capBoy:'Çap ve Boy', adet:'Adet', not:'Not', sonOperasyon:'Son Operasyon' };
  const after = { isEmriNo, talepNo, malzemeCinsi, capBoy, adet, not, sonOperasyon };
  const changes = [];
  Object.keys(fieldLabels).forEach(f=>{
    const oldV = f==='sonOperasyon' ? (before[f]?'Evet':'Hayır') : (before[f]||'');
    const newV = f==='sonOperasyon' ? (after[f]?'Evet':'Hayır') : (after[f]||'');
    if(oldV !== newV) changes.push({ field: fieldLabels[f], oldValue: oldV||'—', newValue: newV||'—' });
  });

  DB.ref('entries/'+id).update(after);

  if(changes.length>0){
    const mid = uid();
    DB.ref('messages/'+mid).set({
      type: 'edit', isEmriNo: before.isEmriNo, operatorUsername: session.username, operatorName: session.displayName,
      makine: before.makine||'', changes, ts: Date.now(), read: false
    });
  }

  toast('Güncellendi');
  editingActiveId = null;
  render();
}
let durusOpen = false, durusReasonSel = '', durusCustom = '';
let nextOpPendingId = null, nextOpPendingGroupId = null, nextOpMachineSel = ''; // "Sıradaki Operasyon" seçici modalı — bkz. js/operations.js bitir()/bitirGrup()
let pwForm = { current:'', next:'', confirm:'' };
let loginForm = { username:'', password:'' };
let loginError = '';
let reportFilter = { isEmriNo:'', tarihFrom:'', tarihTo:'' };
let reportOperatorFilter = new Set();
let reportMakineFilter = new Set();
let reportOperatorDropdownOpen = false;
let reportMakineDropdownOpen = false;
function toggleReportOperatorDropdown(){ reportOperatorDropdownOpen = !reportOperatorDropdownOpen; reportMakineDropdownOpen=false; render(); }
function toggleReportMakineDropdown(){ reportMakineDropdownOpen = !reportMakineDropdownOpen; reportOperatorDropdownOpen=false; render(); }
function toggleReportOperatorSelect(code){ if(reportOperatorFilter.has(code)) reportOperatorFilter.delete(code); else reportOperatorFilter.add(code); reportSelectedIds=new Set(); render(); }
function toggleReportMakineSelect(label){ if(reportMakineFilter.has(label)) reportMakineFilter.delete(label); else reportMakineFilter.add(label); reportSelectedIds=new Set(); render(); }
function clearReportOperatorFilter(){ reportOperatorFilter.clear(); reportSelectedIds=new Set(); render(); }
function clearReportMakineFilter(){ reportMakineFilter.clear(); reportSelectedIds=new Set(); render(); }
let accessOperator = '';
let settingsSubTab = 'access';
let showMachineList = false;
let matrixSort = 'alpha'; // 'alpha' | 'calisma'
function setMatrixSort(v){ matrixSort = v; render(); }
// Makine grupları — Makine Matrisi ekranında gruba göre filtreleme için.
const MACHINE_GROUPS = [
  { name: 'Torna', codes: ['UT01','UT02','UT03'] },
  { name: 'Freze-Matkap', codes: ['UF01','SM01','KCM01'] },
  { name: 'Parlatma', codes: ['PT01','PT02'] },
  { name: 'EDM', codes: ['TE01','TE02','DE01','DE02','DE03','DDTE01'] },
  { name: 'CNC', codes: ['C01','C02'] },
  { name: 'Taşlama', codes: ['ODT01','ODT02','ODT03','MDT01'] },
];
function machineGroupOf(code){
  const g = MACHINE_GROUPS.find(g=>g.codes.includes(code));
  return g ? g.name : 'Diğer';
}
let matrixGroupFilter = 'Tümü';
function setMatrixGroupFilter(v){ matrixGroupFilter = v; render(); }
let matrixAtolyeFilter = 'tumu'; // 'tumu' | 'imalat' | 'tadilat'
function setMatrixAtolyeFilter(v){ matrixAtolyeFilter = v; render(); }
let matrixArama = '';
function setMatrixArama(v){ matrixArama = v; render(); }
let isYogunluguAcikMakine = null; // "İş Yoğunluğu" sekmesinde detayı açık olan makine satırı
function toggleIsYogunluguDetay(label){ isYogunluguAcikMakine = isYogunluguAcikMakine===label ? null : label; render(); }
// İş Yoğunluğu'nun 4 görünümü (liste/özet/hafta/pano) — seçim cihazda hatırlanır.
let isYogunluguGorunum = (()=>{ try{ return localStorage.getItem('rota_iy_gorunum') || 'liste'; }catch(e){ return 'liste'; } })();
function setIsYogunluguGorunum(g){
  isYogunluguGorunum = g;
  try{ localStorage.setItem('rota_iy_gorunum', g); }catch(e){}
  render();
}
// İş Yoğunluğu'nda "iş emri no yazarak nerede olduğunu bul" araması.
let iyAramaMetni = '';
function setIyAramaMetni(v){ iyAramaMetni = v; render(); }
// İş Yoğunluğu'nda bir iş emri no'ya tıklayınca açılan "geçmiş" penceresi — hangi makinelerden
// geçti, kim işledi, ne zaman işledi. isEmriNo ile açılıyor (talep no değil — _ZARF/_ELMAS
// gibi bileşenler aynı talep no'yu paylaşabilir, isEmriNo tekil).
let iyGecmisModalIsEmriNo = null, iyGecmisModalTalepNo = '';
/* talepNo verilirse yalnız O İŞ EMRİNİN kayıtları (aynı U kodlu başka iş emirleri karışmaz — 26.10.2026) */
function openIyGecmisModal(isEmriNo, talepNo){ iyGecmisModalIsEmriNo = isEmriNo; iyGecmisModalTalepNo = talepNo || ''; render(); }
function closeIyGecmisModal(){ iyGecmisModalIsEmriNo = null; iyGecmisModalTalepNo = ''; render(); }
// Tam ekran atölye panosu: index.html?pano=1 — bkz. js/app.js render()/renderLiveBits().
function isYogunluguPanoMode(){
  try{ return new URLSearchParams(location.search).get('pano') === '1'; }catch(e){ return false; }
}
// Bir tadilat talebinin "Bekleme" (talep açıldıktan sonra bir operatörün işi seçip başlamasına
// kadar geçen) süresinde ilgili operatörün sistemde ne yaptığını gösteren detay ekranı — kısa süreli
// işler için uzun beklemelerin savunulabilir olup olmadığını görmek için. Şu an SADECE SuperAdmin
// görüyor; Şef/Üretim Şefi gibi başka rollere açmak istersen kod değişikliği GEREKMEZ — ilgili
// operatörün Firebase'deki "permTadilatBeklemeDetay" alanını true yapman yeterli (permTadilatOlustur
// ile aynı desen, bkz. canCreateTadilat).
function canViewTadilatBeklemeDetay(){
  if(!session) return false;
  if(session.isSuperAdmin) return true;
  const op = STATE.operators[session.username]||{};
  return op.permTadilatBeklemeDetay===true;
}
let beklemeDetayId = null; // hangi tadilat talebinin bekleme detayı açık
function openBeklemeDetay(id){ beklemeDetayId = id; render(); }
function closeBeklemeDetay(){ beklemeDetayId = null; render(); }
let machineModal = null; // açık modal'ın makine kodu
let entryDetailId = null; // Rapor tablosunda tıklanan tek kaydın detay penceresi
function openEntryDetail(id){ entryDetailId = id; render(); }
function closeEntryDetail(){ entryDetailId = null; render(); }
let reportEditId = null; // Rapor tablosunda "Düzelt" ile açılan düzenleme penceresi
let reportEditForm = null;
function openReportEdit(id){
  if(!canEditReport()) return;
  const e = STATE.entries[id]; if(!e) return;
  reportEditId = id;
  const bilinenNedenler = getDurusReasons();
  reportEditForm = {
    isEmriNo:e.isEmriNo||'', talepNo:e.talepNo||'', malzemeCinsi:e.malzemeCinsi||'', capBoy:e.capBoy||'', adet:e.adet||'', not:e.not||'', sonOperasyon:!!e.sonOperasyon, status:e.status||'tamamlandi', baslangic: tsToLocalInputStr(e.startTs), bitis: tsToLocalInputStr(e.endTs),
    // Kayıttaki mevcut neden hazır listede yoksa (ör. eski/serbest metin bir neden), "Diğer"
    // seçilip kutuya o metin önceden dolduruluyor — admin açtığında mevcut neden sessizce
    // değişmiş/kaybolmuş olmasın.
    duruşNedeni: (e.duruşNedeni && bilinenNedenler.includes(e.duruşNedeni)) ? e.duruşNedeni : (e.duruşNedeni ? 'Diğer' : (bilinenNedenler[0]||'')),
    duruşNedeniCustom: (e.duruşNedeni && !bilinenNedenler.includes(e.duruşNedeni)) ? e.duruşNedeni : ''
  };
  render();
}
function closeReportEdit(){ reportEditId = null; reportEditForm = null; render(); }
function saveReportEdit(){
  if(!canEditReport() || !reportEditId) return;
  const isEmriNo = (document.getElementById('redit-isemri')?.value||'').trim().toUpperCase();
  const talepNo = (document.getElementById('redit-talepno')?.value||'').trim().toUpperCase();
  const malzemeCinsi = (document.getElementById('redit-malzeme')?.value||'').trim();
  const capBoy = (document.getElementById('redit-capboy')?.value||'').trim();
  const adet = (document.getElementById('redit-adet')?.value||'').trim();
  const not = (document.getElementById('redit-not')?.value||'').trim();
  const sonOperasyon = !!document.getElementById('redit-sonop')?.checked;
  const status = document.getElementById('redit-status')?.value||'tamamlandi';
  const baslangicStr = document.getElementById('redit-baslangic')?.value;
  const bitisStr = document.getElementById('redit-bitis')?.value;
  if(!isEmriNo){ toast('İş Emri No (U kodu) boş olamaz'); return; }
  if(adet && !/^\d+$/.test(adet)){ toast('Adet sadece rakam olmalı'); return; }
  if(!baslangicStr){ toast('Başlangıç zamanı boş olamaz'); return; }
  const startTs = new Date(baslangicStr).getTime();
  if(isNaN(startTs)){ toast('Başlangıç zamanı geçersiz'); return; }
  const patch = { isEmriNo, talepNo, malzemeCinsi, capBoy, adet, not, sonOperasyon, status, startTs };
  if(status==='duruş'){
    // SuperAdmin'in, operatörün kullanıcısına girmeden yanlış işaretlenmiş bir duruş nedenini
    // (ör. "Gün Sonu" olması gerekirken başka bir neden girilmiş) düzeltebilmesi için.
    const durusNedeniSec = document.getElementById('redit-durusnedeni')?.value || '';
    const durusNedeni = durusNedeniSec==='Diğer' ? (document.getElementById('redit-durusnedeni-custom')?.value||'').trim() : durusNedeniSec;
    if(!durusNedeni){ toast('Duruş nedeni boş olamaz'); return; }
    patch.duruşNedeni = durusNedeni;
  }
  if(status==='tamamlandi'){
    const endTs = bitisStr ? new Date(bitisStr).getTime() : Date.now();
    if(isNaN(endTs)){ toast('Bitiş zamanı geçersiz'); return; }
    if(endTs < startTs){ toast('Bitiş, başlangıçtan önce olamaz'); return; }
    patch.endTs = endTs;
  } else {
    patch.endTs = null; // devam/duruş'ta bitiş olmaz — daha önce 'duruş' için de yanlışlıkla set edilebiliyordu
  }
  DB.ref('entries/'+reportEditId).update(patch).then(()=>{
    toast('Kayıt güncellendi');
    closeReportEdit();
  });
}
let modalSelectedIds = new Set();
let modalVisibleIds = [];
let reportSelectedIds = new Set();
let reportVisibleIds = [];
/* Rapor sayfalama (30.09.2026, kullanici istegi: 30 kayit, telefonda ve masaustunde ayni).
   Rapor suzulen kayitlarin HEPSINI tek seferde ciziyordu: 4 106 kayit = 124 bin sayfa ogesi,
   masaustu islemcide 1,2 sn; ekran acikken her 15 sn'de bir yeniden cizildigi icin telefon
   duzenli olarak donuyordu. Sayfa numarasi suzgec IMZASINA bagli: imza degisince 1'e donuyor,
   boylece her suzgec ayarlayicisina ayri ayri sifirlama eklemek gerekmiyor. */
const RAPOR_SAYFA_BOYUT = 30;
let raporSayfa = 1, raporSonImza = null;
function raporSayfaGit(n){
  raporSayfa = n; render();
  requestAnimationFrame(()=>{ const t=document.querySelector('.rapor-tablo-bas'); if(t) t.scrollIntoView({block:'start'}); });
}
let completedSearch = '';
let completedViewMode = 'tumu'; // 'tumu' | 'bom' | 'birlesik'
function setCompletedViewMode(v){ completedViewMode = v; render(); }
let analizFrom = dateKey(Date.now());
let analizTo = analizFrom;
let analizSubTab = 'genel';
let analizRole = 'yonetici'; // 'yonetici' | 'sef' | 'kisi' | 'tadilat' | 'saha' — bkz. ANALIZ_VIEW_DEFS
function setAnalizRole(r){
  if(!isAnalizViewVisible(r)){ toast('Bu görünüm için yetkin yok'); return; }
  analizRole = r; render();
}
let analizDetayOpen = false; // Yönetim görünümündeki eski Makine/Kişi/Duruş/Mesai tablolarını aç/kapa
function toggleAnalizDetay(){ analizDetayOpen = !analizDetayOpen; render(); }
let analizKisiGun = 0; // 0=bugün, 1=dün, ... — Kişi Bazlı görünümündeki gün seçici
let analizKisiSecili = null; // seçili operatörün kullanıcı adı — Kişi Bazlı görünümündeki detay paneli
function setAnalizKisiGun(o){ analizKisiGun = o; analizKisiSecili = null; render(); }
function selectAnalizKisi(username){ analizKisiSecili = username; render(); }
let analizOperatorSecili = null; // seçili operatörün kullanıcı adı — Operatör Analizi görünümü
let analizOperatorPeriod = 'd7'; // 'bugun' | 'd7' | 'd30' — Operatör Analizi görünümündeki dönem seçici
let analizOperatorArama = ''; // Operatör Analizi görünümündeki arama kutusu
function setAnalizOperatorSecili(username){ analizOperatorSecili = username; render(); }
function setAnalizOperatorPeriod(p){ analizOperatorPeriod = p; render(); }
function setAnalizOperatorArama(v){ analizOperatorArama = v; render(); }
let tadilatAkisModalId = null; // "Detay" ile açılan iş açıldı→başlandı→bitti akış şeması (bkz. renderTadilatAkisModal)
function openTadilatAkis(id){ tadilatAkisModalId = id; render(); }
function closeTadilatAkis(){ tadilatAkisModalId = null; render(); }
let sendMsgOpen = false;
let gecmisFrom = '', gecmisTo = '', gecmisSearch = '';
function setGecmisSearch(v){ gecmisSearch=v; render(); }
function setGecmisFrom(v){ gecmisFrom=v; render(); }
function setGecmisTo(v){ gecmisTo=v; render(); }
function setGecmisPreset(days){
  const today = new Date();
  gecmisTo = dateKey(today.getTime());
  const from = new Date(today);
  from.setDate(from.getDate() - (days-1));
  gecmisFrom = dateKey(from.getTime());
  render();
}
function clearGecmisFilter(){ gecmisFrom=''; gecmisTo=''; gecmisSearch=''; render(); }
function openSendMessage(){ sendMsgOpen = true; render(); }
function cancelSendMessage(){ sendMsgOpen = false; render(); }
function submitSendMessage(){
  const text = (document.getElementById('send-msg-text').value||'').trim();
  if(!text){ toast('Mesaj boş olamaz'); return; }
  const mid = uid();
  DB.ref('messages/'+mid).set({
    type: 'manual', operatorUsername: session.username, operatorName: session.displayName,
    text, ts: Date.now(), read: false
  });
  toast('Mesaj gönderildi');
  sendMsgOpen = false;
  render();
}
let messagesModalOpen = false;
function unreadMessageCount(){ return Object.values(STATE.messages||{}).filter(m=>!m.read).length; }
function canViewMessages(){
  if(!session) return false;
  if(session.isSuperAdmin) return true;
  return !!(STATE.operators[session.username]||{}).messagesAccess;
}
function openMessagesModal(){
  messagesModalOpen = true;
  // Açılınca tüm mesajları okundu say (rozet sıfırlansın)
  Object.entries(STATE.messages||{}).forEach(([mid,m])=>{ if(!m.read) DB.ref('messages/'+mid+'/read').set(true); });
  render();
}
function closeMessagesModal(){ messagesModalOpen = false; render(); }
function deleteMessage(id){
  if(!requireSuperAdmin()) return;
  if(!confirm('Bu mesajı silmek istediğine emin misin?')) return;
  DB.ref('messages/'+id).remove();
}
function deleteAllMessages(){
  if(!requireSuperAdmin()) return;
  if(!confirm('Tüm mesajları silmek istediğine emin misin? Bu işlem geri alınamaz.')) return;
  // Güvenlik kuralları kök düğüme toplu yazmayı engellediği için tek tek siliyoruz.
  Object.keys(STATE.messages||{}).forEach(mid => DB.ref('messages/'+mid).remove());
}

let analizSelectedMachines = new Set(); // Genel Analiz'deki mini matristen seçilen makine kodları (çoklu filtre)
let analizSelectedOperator = null; // Kişi Bazlı Analiz'de detayı açık olan operatör
let analizMiniSort = 'alpha'; // 'alpha' | 'calisma' | 'renk'
let analizAtolyeFilter = 'tumu'; // 'tumu' | 'imalat' | 'tadilat' — tüm Analiz sekmesini makinenin atölyesine göre süzer
function setAnalizAtolyeFilter(v){ analizAtolyeFilter = v; analizSelectedMachines = new Set(); render(); }
let tadilatAnalizAtolyeFilter = 'tumu'; // 'tumu' | 'imalat' | 'tadilat' — renderAnalizTadilat'ı talebin atölyesine göre süzer
function setTadilatAnalizAtolyeFilter(v){ tadilatAnalizAtolyeFilter = v; render(); }
let tadilatAnalizArama = ''; // renderAnalizTadilat: U Kodu / malzeme / açıklama araması
function setTadilatAnalizArama(v){ tadilatAnalizArama = v; render(); }
function setAnalizMiniSort(v){ analizMiniSort = v; render(); }
function toggleAnalizMachineFilter(code){
  if(analizSelectedMachines.has(code)) analizSelectedMachines.delete(code);
  else analizSelectedMachines.add(code);
  render();
}
function clearAnalizMachineFilter(){ analizSelectedMachines.clear(); render(); }
function setAnalizSubTab(t){ analizSubTab = t; render(); }
function setAnalizOperator(username){ analizSelectedOperator = (analizSelectedOperator===username) ? null : username; render(); }
const WORKDAY_MINUTES = 540; // gün içi standart çalışma süresi (dk)
const WORKDAY_END_MINUTE = 17*60+30; // 17:30 — bu saatten sonrası mesai sayılır
let routeModal = null; // {base, activeSuffix, finishedAt}
function openRouteDetail(isEmriNo, finishedAt){
  routeModal = { base: baseIsEmriNo(isEmriNo), activeSuffix: bilesenOfCode(isEmriNo) || 'ANA', finishedAt: Number(finishedAt) };
  render();
}
function closeRouteDetail(){ routeModal = null; render(); }
function setRouteModalTab(suf){ routeModal.activeSuffix = suf; routeModal.finishedAt = null; render(); }
// Aynı taban koda (U kodu) ait, verilen bileşen türündeki tamamlanmış rotaları (en yeni önce) döner.
function routesForBaseSuffix(base, suf){
  return computeCompletedRoutes().filter(r=>{
    return baseIsEmriNo(r.isEmriNo)===base && (bilesenOfCode(r.isEmriNo)||'ANA')===suf;
  }).sort((a,b)=>b.finishedAt-a.finishedAt);
}
let modalDateFilter = '';
let DB = null, FB_OK = false, connOK = false;

setInterval(()=>{
  nowTick = Date.now();
  if(!session) return;
  // Etkileşim penceresi (tıklamadan sonraki 500ms) yüzünden ertelenmiş bir Firebase güncellemesi
  // varsa, artık uygunsa (kullanıcı bir şeyle uğraşmıyorsa) burada yakalayıp gösteriyoruz —
  // yoksa güncelleme kaybolup, kullanıcı sekme değiştirip geri dönene kadar ekranda görünmüyordu.
  if(pendingSafeRender && !isUserInteracting()){ pendingSafeRender = false; render(); return; }
  renderLiveBits();
}, 1000);

