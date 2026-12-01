/* ===================== MALZEME BEKLEYENLER — EKRAN (29.09.2026) =====================
   Onaylanan maketin (maket-malzeme.html) kodu. Gruplama HAMMADDEYE göre, iş emrine göre
   değil: kritik an malzemenin geldiği an ve o anda sorulan soru "bu çapı kim bekliyordu".

   Yeni desen icat edilmedi — KPI şeridi .stok-genel-kpi/.sgk-card, sekmeler .sub-tab-btn,
   rozetler .matrix-tag, uyarı .notice, modal .modal-overlay/.modal-box. */

let mbYeniAcik = false;
let mbForm = { girilen:'', talepNo:'', mamulKodu:'', mamulAdi:'', ieMiktar:'', ieListe:0, hammaddeId:'', gerekenMiktar:'', busy:false, bulundu:null };
let mbIstekDuzenId = null, mbIstekDeger = '', mbIstekMiktar = '';
let mbDuzen = null;   // { id, gereken, ie } — açık kaydın parça boyu / İ.E. miktarını düzelt (24.11.2026)
let mbToplu = null;   // { hid, secili:{id:true}, no, miktar } — hammadde başlığından toplu istek no (12.10.2026)
let mbExcelTopluAcik = false, mbExcelTopluMetin = '', mbExcelTopluIlk = '';   // Excel satırlarına toplu istek no (20.11.2026)
function mbTopluAc(hid){
  if(!malzemeIstekNoYetkisi()){ toast('İstek numarasını yalnızca SuperAdmin girebilir'); return; }
  const bos = malzemeBosBekleyenler(hid); const secili = {}; bos.forEach(x=>{ secili[x.id] = true; });
  mbToplu = { hid, secili, no:'', miktar:'' }; render();
}
function mbTopluToplam(){ return mbToplu ? malzemeBosBekleyenler(mbToplu.hid).filter(x=>mbToplu.secili[x.id]).reduce((t,x)=>t+malzemeIhtiyac(x), 0) : 0; }
function mbTopluPay(p){ if(!mbToplu) return; mbToplu.miktar = String(Math.ceil(mbTopluToplam()) + p); render(); }
function mbTopluKaydet(){
  if(!mbToplu) return;
  const ids = Object.keys(mbToplu.secili).filter(k=>mbToplu.secili[k]);
  if(malzemeTopluIstekKaydet(mbToplu.hid, mbToplu.no, mbToplu.miktar, ids)) mbToplu = null;
  render();
}
function renderMbTopluModal(){
  if(!mbToplu) return '';
  const it = (stockItems||{})[mbToplu.hid], b = esc((it && it.birim) || '');
  const bos = malzemeBosBekleyenler(mbToplu.hid), top = mbTopluToplam();
  const m = Number(String(mbToplu.miktar||'').replace(',','.')) || 0;
  return `<div class="modal-overlay" onclick="if(event.target===this){mbToplu=null; render();}">
    <div class="modal-box kal-modal" style="max-width:560px">
      <div class="kal-modal-bas"><div class="sec-h" style="margin-top:0">Toplu sipariş — ${esc(it ? hammaddeEtiket(it) : '')}</div>
        <div style="font-size:12.5px;color:var(--text-muted);margin-top:-4px">İstek no'su olmayan ${bos.length} iş emri. Seçilenlerin hepsine aynı istek no yazılır; fazlası sonra gelen iş emirlerine kendiliğinden bağlanır.</div></div>
      <div class="kal-modal-govde">
        ${bos.map(x=>`<label style="display:flex;align-items:center;gap:10px;padding:6px 2px;border-bottom:1px solid var(--border);font-size:13px">
          <input type="checkbox" ${mbToplu.secili[x.id]?'checked':''} onchange="mbToplu.secili['${escJs(x.id)}']=this.checked; render()">
          <span class="mono" style="min-width:100px">${esc(x.isEmriNo||'')}</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.mamulAdi||'')}</span>
          <span class="mono">${Math.round(malzemeIhtiyac(x))} ${b}</span></label>`).join('')}
        <div style="margin:10px 0 12px;font-size:13px">Seçilenlerin toplam ihtiyacı <b>${Math.round(top)} ${b}</b> <span style="color:var(--text-muted)">(testere payı dahil)</span></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field" style="margin:0"><label>İstek No</label><input placeholder="ör. 26100277" value="${esc(mbToplu.no)}" oninput="mbToplu.no=this.value"></div>
          <div class="field" style="margin:0"><label>Sipariş miktarı (${b})</label><input inputmode="decimal" placeholder="${Math.ceil(top)}" value="${esc(mbToplu.miktar)}" oninput="mbToplu.miktar=this.value.replace(/[^0-9.,]/g,''); render()"></div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center;font-size:12px;color:var(--text-muted)">Emniyet payı ekle:
          ${[0,500,1000].map(p=>`<button class="chip" onclick="mbTopluPay(${p})">${p ? '+'+p : 'tam'} ${b}</button>`).join('')}
          ${m>0 ? `<span style="margin-left:6px;color:${m>=top?'var(--success)':'var(--danger)'}">${m>=top ? 'fazla '+Math.round(m-top)+' '+b+' — sonraki iş emirleri bundan tüketir' : 'eksik '+Math.round(top-m)+' '+b}</span>` : ''}
        </div>
      </div>
      <div class="kal-modal-alt"><button class="btn-primary" style="flex:1" onclick="mbTopluKaydet()">Kaydet</button><button class="btn-ghost" onclick="mbToplu=null; render()">Vazgeç</button></div>
    </div></div>`;
}
let mbSiparisMiktarAcik = null, mbSiparisMiktarDeger = ''; // grup başlığında miktar düzenlenen sipariş anahtarı
let mbGecmisAcik = false;
let mbHamAra = '';

/* TASLAK KORUNUYOR (05.10.2026): şef formu doldurup malzemenin olmadığını görünce yeni hammadde
   açıyor; eskiden pencere kapanıp yeniden açılınca her şeyi baştan yazıyordu. Artık form yalnızca
   kayıt başarılı olunca ya da "Vazgeç"e basılınca sıfırlanıyor; boşluğa basıp kapatmak taslağı
   silmiyor, tekrar açınca kaldığı yerden devam ediyor. */
function mbFormBos(){ return { girilen:'', talepNo:'', mamulKodu:'', mamulAdi:'', ieMiktar:'', ieListe:0, hammaddeId:'', gerekenMiktar:'', busy:false, bulundu:null }; }
function mbTaslakVar(){ return !!(mbForm && (String(mbForm.girilen||'').trim() || mbForm.hammaddeId || String(mbForm.ieMiktar||'').trim() || String(mbForm.gerekenMiktar||'').trim())); }
function mbYeniAc(){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return; }
  mbYeniAcik = true; mbHamAra = '';
  if(!mbTaslakVar()) mbForm = mbFormBos();
  mbForm.busy = false;
  render();
}
function mbYeniKapat(taslakSil){ mbYeniAcik = false; if(taslakSil){ mbForm = mbFormBos(); mbHamAra = ''; } render(); }
function mbGecmisToggle(){ mbGecmisAcik = !mbGecmisAcik; render(); }
/* 13.10.2026 (kullanıcı): Karşılananlar ayrı sekme gibi (eskiden listenin en altına ekleniyordu);
   hammadde grupları açılır-kapanır — başlıkta yalnız kalem + durum + toplamlar, iş emirleri tıklayınca. */
const mbAcikGruplar = new Set();
function mbGrupToggle(hid){ if(mbAcikGruplar.has(hid)) mbAcikGruplar.delete(hid); else mbAcikGruplar.add(hid); render(); }
function mbTumGruplar(ac, hidler){ if(ac) hidler.forEach(h=>mbAcikGruplar.add(h)); else mbAcikGruplar.clear(); render(); }

/* İş emri / talep no girilince ERP listesinden mamul, varsa reçeteden hammadde ve miktar
   OTOMATİK doluyor. Şefin elle yazacağı tek şey, reçetesi olmayan mamulde hammadde seçimi. */
function mbKodAra(){
  const b = isEmriBilgisiBul(mbForm.girilen);
  mbForm.bulundu = !!b;
  if(b){
    mbForm.talepNo = b.talepNo; mbForm.mamulKodu = b.mamulKodu; mbForm.mamulAdi = b.mamulAdi;
    mbForm.ieListe = b.ieMiktar>0 ? b.ieMiktar : 0;
    if(b.ieMiktar>0 && !mbForm.ieMiktar) mbForm.ieMiktar = String(b.ieMiktar);
    const r = receteOku(b.mamulKodu);
    if(r){
      if(!mbForm.hammaddeId) mbForm.hammaddeId = r.hammaddeId||'';
      const adet = Number(mbForm.ieMiktar)||0;
      if(!mbForm.gerekenMiktar && r.birimBasina>0 && (adet>0 || r.birim==='mm')){
        mbForm.gerekenMiktar = String(r.birim==='mm' ? Math.round(r.birimBasina*100)/100 : r.birim==='adet' ? Math.ceil(r.birimBasina*adet - 1e-9) : Math.round(r.birimBasina*adet*100)/100);   // çubukta parça boyu; adette yukarı yuvarla
      }
    }
  } else {
    mbForm.talepNo=''; mbForm.mamulKodu=''; mbForm.mamulAdi=''; mbForm.ieListe=0;
  }
  render();
}
/* QR (30.09.2026): iş kağıdındaki QR iş emri alanına, malzeme etiketindeki QR hammadde
   seçimine gidiyor. Kalem eşleşmesi stockOptionByScanCode ile aynı kural (CANİAS kodu, yoksa
   kod) ama çubuk (lot) değil KALEM seçiliyor — bekleyen kayıt kaleme bağlı. Birden fazla kalem
   eşleşirse (aynı kodun farklı çapları) tahmin edilmiyor, şef listeden seçiyor. */
function mbIsEmriQr(){
  openQrScanner(function(v){ mbForm.girilen = String(v||'').trim(); mbKodAra(); });
}
function mbHammaddeQr(){
  openQrScanner(function(kod){
    kod = String(kod||'').trim().toUpperCase();
    const eslesen = Object.entries(stockItems||{}).filter(([id,it])=>{
      const canias = stokCanias(it);
      return canias ? canias===kod : String((it && it.kod)||'').trim().toUpperCase()===kod;
    });
    if(eslesen.length===1){ toast('Seçildi: '+hammaddeEtiket(eslesen[0][1])); mbFormYaz('hammaddeId', eslesen[0][0]); }
    else { toast(eslesen.length>1 ? `"${kod}" için ${eslesen.length} kalem eşleşti — listeden elle seçin` : `"${kod}" ile eşleşen hammadde bulunamadı`); render(); }
  });
}
/* Açılır liste ve sonuç satırı metni — operatör formuyla ortak (hammaddeGosterimAdi, js/catalog.js). */
function mbSecenekMetni(it){ return hammaddeGosterimAdi(it); }
/* MALZEME TASLAĞI (13.10.2026, kullanıcı isteği): satın alma isteği açarken istek no girilmemiş
   iş emirlerini "talep no + mamul adı" olarak alt alta panoya kopyalar (ekrandaki sırayla). */
/* 09.11.2026 (kullanıcı, CANIAS Excel'i ile): metin şu biçimde — iş emirleri alt alta, boş satır, TOPLAM GEREKLİ,
   boş satır, sipariş miktarı (toplam + 500 mm pay, tam metreye yukarı), boş satır, "… MM STOK KALACAKTIR".
   Adetli kalemde (mm girilmeyen: parmak, kama…) 50'lik dilime yukarı, ama en az 50 adet stok kalacak
   (09.11.2026: "148 için 2 adet stok olmamış, min 50 stok — 148'i 200'e yuvarlasın"). */
const MB_SIPARIS_PAY_MM = 500, MB_SIPARIS_YUVARLA_MM = 1000, MB_SIPARIS_YUVARLA_ADET = 50, MB_SIPARIS_MIN_STOK_ADET = 50;
function mbSiparisMm(top){ return Math.ceil((Math.round(top) + MB_SIPARIS_PAY_MM) / MB_SIPARIS_YUVARLA_MM) * MB_SIPARIS_YUVARLA_MM; }
function mbSiparisAdet(top){ return Math.ceil((Math.round(top) + MB_SIPARIS_MIN_STOK_ADET) / MB_SIPARIS_YUVARLA_ADET) * MB_SIPARIS_YUVARLA_ADET; }
/* İstek no'suz iş emirlerinin toplamı ve sipariş miktarı — açıklama metni ve Excel MIKTAR'ı buradan */
function mbSiparis(hid){
  const l = mbTaslakSatirlari(hid);
  if(!l.length) return null;
  const top = Math.round(l.reduce((t,x)=>t+malzemeIhtiyac(x), 0)), birim = String(l[0].birim||'').toLocaleUpperCase('tr') || 'ADET';
  const mm = birim === 'MM';
  return { l, top, birim, mm, siparis: mm ? mbSiparisMm(top) : mbSiparisAdet(top) };
}
function mbTaslakSatirlari(hid){
  return malzemeBekleyenAktif().filter(x=>x.hammaddeId===hid && !malzemeIstekVar(x))
    .sort((a,b)=>(Number(a.isaretTs)||0)-(Number(b.isaretTs)||0));
}
function mbTaslakMetni(hid){
  const s = mbSiparis(hid);
  if(!s) return '';
  /* Toplam ihtiyaç (parça boyu × İ.E. + testere payı) — kullanıcı: "alt satırına MM yaz" */
  /* Adetli kalemde (parmak/kama) her iş emrinin yanına kaç adet istendiği (11.11.2026: "… M5-R-L-8 (30 adet)");
     çubukta (mm) yazılmaz. */
  return s.l.map(x=>[x.talepNo||x.isEmriNo, x.mamulAdi||''].filter(Boolean).join(' ') + (s.mm ? '' : ' (' + Math.round(malzemeIhtiyac(x)) + ' adet)')).join('\n')
    + '\n\nTOPLAM GEREKLİ: ' + s.top + ' ' + s.birim + '\n\n' + s.siparis + ' ' + s.birim + '\n\n' + (s.siparis - s.top) + ' ' + s.birim + ' STOK KALACAKTIR';
}
function mbTaslakSatirSayisi(hid){ return malzemeBekleyenAktif().filter(x=>x.hammaddeId===hid && !malzemeIstekVar(x)).length; }
function mbTaslakKopyala(hid){
  const metin = mbTaslakMetni(hid);
  if(!metin){ toast('İstek no girilmemiş iş emri yok'); return; }
  const n = mbTaslakSatirSayisi(hid), tamam = () => toast(n + ' iş emri + toplam satırı kopyalandı — satın alma isteğine yapıştır');
  const yedek = () => {
    const t = document.createElement('textarea'); t.value = metin; t.setAttribute('readonly',''); t.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(t); t.select();
    let ok = false; try{ ok = document.execCommand('copy'); }catch(e){}
    document.body.removeChild(t);
    if(ok) tamam(); else window.prompt('Kopyalanamadı — buradan seçip kopyala:', metin);
  };
  if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(metin).then(tamam, yedek); else yedek();
}
/* ==================== EXCEL OLUŞTUR → CANIAS SATIN ALMA YÜKLEMESİ (09.11.2026, kullanıcı isteği) ====================
   Fason ısıldakinin aynısı, aynı ŞABLON dosyasına: istek no'su girilmemiş iş emri olan her hammadde bir satır.
   MALZEME = hammaddenin CANİAS kodu (kodu yoksa alınmaz, ekranda söylenir) · ONCELIK 2 · MIKTAR 1 (adetli kalemde
   sipariş adedi, örn. 700 — 09.11.2026) · IHTIYACTARIHI
   bugün+7 · SATINALMA 180 · ACIKLAMA = "Malzeme taslağı kopyala" metninin aynısı · BIRIM AD. */
const MB_EXCEL_SABIT = { oncelik: 2, miktar: 1, satinalma: 180, birim: 'AD' };
/* Grup sırası EXCEL İLE AYNI (24.11.2026, kullanıcı: "düzeltme yaptıktan sonra sıra değişti, Excel doğru kaldı").
   Eskiden gruplar "kullanılabilir"e göre sıralanıyordu; Düzenle ile ihtiyaç değişince grup yer değiştiriyor,
   istek no'ları Excel sırasıyla yapıştırırken ekran tutmuyordu. Şimdi: istek no'suz iş emri olan gruplar önce
   (Excel'e girenler), en eski işaretlenme sırasıyla — mbExcelGruplari ile aynı anahtar; kalanlar ardından. */
function mbGrupSirasi(satirlar){
  const bos = satirlar.filter(x=>!malzemeIstekVar(x)), l = bos.length ? bos : satirlar;
  return { excelde: bos.length ? 0 : 1, siraTs: Math.min(...l.map(x=>Number(x.isaretTs)||0)) };
}
function mbExcelGruplari(){
  const g = {};
  malzemeBekleyenAktif().filter(x=>!malzemeIstekVar(x)).forEach(x=>{ (g[x.hammaddeId] = g[x.hammaddeId] || []).push(x); });
  return Object.entries(g).map(([hid, l])=>{
    const it = (stockItems||{})[hid];
    return { hid, it, kod: it ? stokCanias(it) : '', ilkTs: Math.min(...l.map(x=>Number(x.isaretTs)||0)) };
  }).sort((a,b)=>a.ilkTs-b.ilkTs);
}
function mbExcelSatirlari(gruplar, simdi){
  const tarih = fpExcelTarih(simdi), s = MB_EXCEL_SABIT;
  return [['MALZEME', 'ONCELIK', 'MIKTAR', 'IHTIYACTARIHI', 'SATINALMA', 'ACIKLAMA', 'BIRIM']]
    .concat(gruplar.map(g=>[g.kod, s.oncelik, mbExcelMiktar(g.hid), tarih, s.satinalma, mbTaslakMetni(g.hid), s.birim]));
}
function mbExcelMiktar(hid){ const s = mbSiparis(hid); return s && !s.mm ? s.siparis : MB_EXCEL_SABIT.miktar; }
async function mbExcelOlustur(yeniSec){
  if(!malzemeIstekNoYetkisi()){ toast("Excel'i SuperAdmin oluşturur"); return; }
  const hepsi = mbExcelGruplari(), gruplar = hepsi.filter(g=>g.kod), kodsuz = hepsi.length - gruplar.length;
  if(!gruplar.length){ toast(hepsi.length ? "İstek no'su olmayan kalemlerin CANİAS kodu yok" : "İstek no'su girilmemiş iş emri yok"); return; }
  const yazildi = await caniasSablonaYaz(mbExcelSatirlari(gruplar), gruplar.length, kodsuz ? ` (${kodsuz} kalemin CANİAS kodu yok, alınmadı)` : '', yeniSec);
  /* Toplu istek no için Excel satır sırası + o satırın sipariş miktarı saklanır (ısıl işlemdekinin aynısı). Satır =
     hammadde; satırın iş emirleri ve siparişi Excel'e yazıldığı andaki hâliyle — sonra eklenen iş emri bu satıra girmez. */
  if(yazildi){
    const parti = { id: uid(), ts: Date.now(), n: gruplar.length }, upd = {};
    gruplar.forEach((g, i) => {
      const sip = mbSiparis(g.hid);
      mbTaslakSatirlari(g.hid).forEach(x => { upd['malzemeBekleyen/' + x.id + '/excelParti'] = { ...parti, sira: i, hid: g.hid, siparis: sip ? sip.siparis : null }; });
    });
    DB.ref().update(upd).catch(err => console.warn('Excel sırası kaydedilemedi', err));
  }
}
/* ---- Excel satırlarına toplu istek no (20.11.2026) — ortak mantık ui/fason-paket.js caniasToplu* ---- */
function mbExcelTopluSatir(uyeler, hid, siparis){
  const it = (stockItems || {})[hid], numarali = uyeler.filter(x => malzemeIstekVar(x));
  const kendi = [...new Set(numarali.map(x => String(x.caniasIstekNo).trim()))];
  const kod = it ? stokCanias(it) : '', ad = it ? hammaddeEtiket(it) : ((uyeler[0] || {}).hammaddeKod || '(kalem silinmiş)');
  const birim = String((it && it.birim) || (uyeler[0] || {}).birim || '');
  return { hid, uyeler, siparis, kendi,
    istekNo: uyeler.length && numarali.length === uyeler.length ? kendi[0] : '',
    ozet: [kod, ad].filter(Boolean).join(' · '),
    alt: `${uyeler.length} iş emri${siparis ? ` · sipariş ${siparis} ${birim}` : ''}` };
}
function mbExcelTopluListe(){
  const kayitli = caniasPartiSatirlari(malzemeBekleyenAktif(), x => x.excelParti && x.excelParti.id ? x.excelParti : null,
    (l, p) => mbExcelTopluSatir(l, p.hid, p.siparis));
  if(kayitli) return kayitli.satirlar.some(x => !x.atla && !x.istekNo) ? { ...kayitli, kayitli: true } : null;
  /* Sıra kaydından önce oluşturulmuş Excel: o anki Excel sırası (ilk bekleyen önce) varsayılır */
  const g = mbExcelGruplari().filter(x => x.kod);
  return g.length ? { satirlar: g.map(x => mbExcelTopluSatir(mbTaslakSatirlari(x.hid), x.hid, (mbSiparis(x.hid) || {}).siparis || null)), ts: null, kayitli: false } : null;
}
function mbExcelTopluArdisik(){
  const t = mbExcelTopluListe(); if(!t) return;
  const m = caniasTopluArdisik(t, mbExcelTopluIlk); if(m == null) return;
  mbExcelTopluMetin = m; render();
}
function mbExcelTopluKaydet(){
  if(!malzemeIstekNoYetkisi()){ toast('İstek numarasını yalnızca SuperAdmin girebilir'); return; }
  const t = mbExcelTopluListe(); if(!t) return;
  const e = caniasTopluKontrol(t, mbExcelTopluMetin); if(!e) return;
  const now = Date.now(), upd = {};
  e.satirlar.filter(x => x.durum === 'yaz').forEach(x => {
    x.uyeler.filter(u => !malzemeIstekVar(u)).forEach(u => {
      upd['malzemeBekleyen/' + u.id + '/caniasIstekNo'] = x.no;
      upd['malzemeBekleyen/' + u.id + '/istekOtomatik'] = null;
      upd['malzemeBekleyen/' + u.id + '/istekTs'] = now;
      upd['malzemeBekleyen/' + u.id + '/istekGirenUsername'] = session.username;
    });
    /* Sipariş kaydı (miktar = Excel'e yazılan sipariş) — malzemeTopluIstekKaydet ile aynı biçim */
    const key = malzemeIstekAnahtar(x.no, x.hid), it = (stockItems || {})[x.hid], ilk = x.uyeler[0] || {};
    if(!(malzemeIstek || {})[key]) upd['malzemeIstek/' + key] = { istekNo: x.no, hammaddeId: x.hid, hammaddeKod: it ? hammaddeEtiket(it) : (ilk.hammaddeKod || ''),
      miktar: x.siparis > 0 ? x.siparis : null, birim: (it && it.birim) || ilk.birim || '', durum: 'acik',
      acanUsername: session.username, acanName: session.displayName || session.username, acilisTs: now };
  });
  DB.ref().update(upd).then(() => { toast(`${e.yazilacak} hammadde satırına istek no yazıldı`); mbExcelTopluAcik = false; mbExcelTopluMetin = ''; mbExcelTopluIlk = ''; render(); })
    .catch(err => toast('Kaydedilemedi: ' + ((err && err.message) || 'hata')));
}
function mbExcelTopluHtml(){
  if(!malzemeIstekNoYetkisi()) return '';
  const t = mbExcelTopluListe(); if(!t) return '';
  return caniasTopluPanelHtml({ id: 'mb-toplu', acik: mbExcelTopluAcik, metin: mbExcelTopluMetin, ilk: mbExcelTopluIlk, birim: 'satır',
    bos: t.satirlar.filter(x => !x.atla && !x.istekNo).length, satirSayisi: t.satirlar.length,
    kaynak: t.kayitli ? `Son Excel: ${fmtDT(t.ts)} · ${t.satirlar.length} satır` : 'Excel sırası kayıtlı değil (bu özellikten önce oluşturuldu) — ekrandaki Excel sırası kullanılıyor, önizlemede CANİAS koduyla karşılaştırın',
    e: mbExcelTopluAcik ? caniasTopluEslesme(t.satirlar, mbExcelTopluMetin) : null,
    v: { acik: 'mbExcelTopluAcik', metin: 'mbExcelTopluMetin', ilk: 'mbExcelTopluIlk' }, f: { ardisik: 'mbExcelTopluArdisik', kaydet: 'mbExcelTopluKaydet' } });
}
function mbExcelDugmeHtml(){
  if(!malzemeIstekNoYetkisi()) return '';
  const hepsi = mbExcelGruplari(), n = hepsi.filter(g=>g.kod).length, kodsuz = hepsi.filter(g=>!g.kod);
  if(!hepsi.length) return '';
  if(n && typeof XLSX === 'undefined' && typeof loadScriptOnce === 'function') loadScriptOnce(LAZY_LIB_URLS.xlsx).catch(() => {});
  return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 12px">
    <button class="btn-primary" style="width:auto;padding:9px 16px" ${n ? '' : 'disabled'} title="İstek no'su girilmemiş iş emri olan her hammadde CANIAS yükleme şablonuna bir satır yazılır" onclick="mbExcelOlustur(false)">${ico('file', 14)} Excel oluştur${n ? ` (${n})` : ''}</button>
    ${typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function' ? `<button class="btn-ghost mb-mini" title="Yazılacak ŞABLON dosyasını yeniden seç" onclick="mbExcelOlustur(true)">Dosyayı değiştir</button>` : ''}
    <span style="font-size:12px;color:var(--text-muted)">Öncelik ${MB_EXCEL_SABIT.oncelik} · birim ${MB_EXCEL_SABIT.birim} · ihtiyaç ${fpIhtiyacTarihi()} · satın alma ${MB_EXCEL_SABIT.satinalma} · çubuk: miktar 1, sipariş = toplam + ${MB_SIPARIS_PAY_MM} mm, tam metreye · adetli: miktar = toplam + en az ${MB_SIPARIS_MIN_STOK_ADET} stok, ${MB_SIPARIS_YUVARLA_ADET}'lik dilime yukarı</span>
    ${kodsuz.length ? `<span style="font-size:12px;color:var(--danger)" title="CANİAS kodu olmayan kalem Excel'e yazılamaz — Stok Takibi'nde kodunu girin">${ico('alert', 12)} Kodu yok, alınmayacak: ${kodsuz.map(g=>esc(g.it ? hammaddeEtiket(g.it) : '(kalem silinmiş)')).join(', ')}</span>` : ''}
  </div>`;
}
/* 24.11.2026 (kullanıcı): hammadde seçilmeden önce etiket "Gereken Miktar"dı, şef toplamı yazdı (1000 mm × 40).
   Artık varsayılan PARÇA BOYU — adetli kalem (kama, parmak…) seçilince "Toplam adet"e döner. */
function mbBoySecili(){
  const it = mbForm.hammaddeId && (stockItems||{})[mbForm.hammaddeId];
  if(it) return (it.birim||'')==='mm';
  const r = mbForm.mamulKodu && receteOku(mbForm.mamulKodu);
  return r && r.birim ? r.birim==='mm' : true;
}
function mbGerekenEtiket(){
  if(mbBoySecili()) return 'Parça Boyu (mm)';
  const it = mbForm.hammaddeId && (stockItems||{})[mbForm.hammaddeId];
  return 'Toplam (' + ((it && it.birim) || 'adet') + ')';
}
function mbHamSec(id){ mbHamAra = ''; mbFormYaz('hammaddeId', id); }
function mbFormYaz(alan, deger){
  mbForm[alan] = deger;
  /* İ.E. miktarı değişince reçeteden gelen oranla gereken yeniden hesaplanıyor —
     şef adet düzeltince miktarı elle çarpmasın. */
  if(alan==='ieMiktar' && mbForm.mamulKodu){
    const r = receteOku(mbForm.mamulKodu);
    const adet = Number(deger)||0;
    if(r && r.birimBasina>0 && adet>0 && r.birim!=='mm') mbForm.gerekenMiktar = String(r.birim==='adet' ? Math.ceil(r.birimBasina*adet - 1e-9) : Math.round(r.birimBasina*adet*100)/100);   // çubukta parça boyu adetten bağımsız
  }
  render();
}
function mbKaydet(){
  if(mbForm.busy) return;
  const kod = String(mbForm.girilen||'').trim().toUpperCase();
  if(!kod){ toast('İş emri ya da talep numarası girin'); return; }
  if(!mbForm.hammaddeId){ toast('Hangi hammaddenin beklendiğini seçin'); return; }
  const gereken = Number(mbForm.gerekenMiktar);
  if(!isFinite(gereken) || gereken<=0){ toast(mbBoySecili() ? 'Parça boyunu girin' : 'Gereken miktarı girin'); return; }
  const it = (stockItems||{})[mbForm.hammaddeId];
  mbForm.busy = true; render();
  malzemeBekleyenEkle({
    isEmriNo: mbForm.mamulKodu || kod, talepNo: mbForm.talepNo || kod,
    mamulKodu: mbForm.mamulKodu, mamulAdi: mbForm.mamulAdi,
    ieMiktar: Number(mbForm.ieMiktar)||0, ieListeMiktar: Number(mbForm.ieListe)||0,
    hammaddeId: mbForm.hammaddeId, hammaddeKod: hammaddeEtiket(it),
    gerekenMiktar: gereken, birim: (it && it.birim) || 'adet'
  }, ()=>{ mbYeniAcik = false; mbForm = mbFormBos(); mbHamAra = ''; });
}
function mbIstekAc(id, mevcut){
  if(!malzemeIstekNoYetkisi()){ toast('İstek numarasını yalnızca SuperAdmin girebilir'); return; }
  mbIstekDuzenId = id; mbIstekDeger = mevcut||''; mbIstekMiktar = '';
  const k = malzemeBekleyen[id];
  if(k && mevcut){ const s = malzemeIstekKaydi(mevcut, k.hammaddeId); if(s && s.miktar) mbIstekMiktar = String(s.miktar); }
  render();
}
function mbIstekKapat(){ mbIstekDuzenId = null; render(); }
function mbDuzenAc(id){
  if(!canManageStock()){ toast('Bu işlem için Şef ya da SuperAdmin yetkisi gerekli'); return; }
  const k = malzemeBekleyen[id]; if(!k) return;
  mbDuzen = { id, gereken: String(Number(k.gerekenMiktar) || ''), ie: String(Math.round(Number(k.ieMiktar) || 0) || '') }; render();
}
function mbDuzenKapat(){ mbDuzen = null; render(); }
function mbDuzenKaydet(){
  if(!mbDuzen) return;
  const { id, gereken, ie } = mbDuzen;
  malzemeBekleyenDuzelt(id, String(gereken).replace(',', '.'), ie, () => { mbDuzen = null; render(); });
}
function mbIstekKaydet(){
  const id = mbIstekDuzenId; if(!id) return;
  mbIstekDuzenId = null;
  malzemeIstekNoKaydet(id, mbIstekDeger, mbIstekMiktar);
}

function mbBeklemeMetni(ts){
  const fark = Date.now() - (Number(ts)||Date.now());
  const dk = Math.floor(fark/60000);
  if(dk < 60) return { metin: dk+' dk', renk: 'var(--text-muted)' };
  const sa = Math.floor(dk/60);
  if(sa < 24) return { metin: sa+' sa', renk: 'var(--text-muted)' };
  const gun = Math.floor(sa/24);
  return { metin: gun+' gün', renk: gun>=7 ? 'var(--danger)' : gun>=3 ? 'var(--warn)' : 'var(--text-muted)' };
}

function renderMalzemeBekleyen(){
  ensureMalzemeBekleyenLoaded(()=>safeRender());
  ensureHammaddeReceteLoaded(()=>safeRender());
  if(malzemeBekleyenError){
    return `<div class="settings-wrap"><div class="notice" style="--nc:var(--danger)">
      <div class="notice-title">Liste okunamadı</div><div class="notice-sub">${esc(malzemeBekleyenError)}</div></div></div>`;
  }
  if(!malzemeBekleyenReady){
    return `<div class="settings-wrap"><div style="color:var(--text-muted);font-size:12.5px;padding:18px 0">Yükleniyor…</div></div>`;
  }

  const aktif = malzemeBekleyenAktif();
  const items = stockItems || {};
  const istekYok = aktif.filter(x=>!String(x.caniasIstekNo||'').trim()).length;
  const haftaOnce = Date.now() - 7*86400000;
  const haftaKarsilanan = malzemeBekleyenArray().filter(x=>x.durum==='karsilandi' && (Number(x.karsilanmaTs)||0) >= haftaOnce);

  /* Gruplar hammadde bazında; içinde en uzun bekleyen üstte (aksiyon sırası budur). */
  const gruplar = {};
  aktif.forEach(x=>{ (gruplar[x.hammaddeId] = gruplar[x.hammaddeId] || []).push(x); });
  const grupListesi = Object.entries(gruplar).map(([hid, satirlar])=>{
    const it = items[hid];
    const stok = hammaddeStokSayi(it);
    const rezerve = satirlar.reduce((t,s)=>t+malzemeIhtiyac(s), 0); // testere payı dahil
    /* Yolda = açık (gelmemiş) siparişlerin miktarı — kullanılabilire dahil (12.10.2026, kullanıcı:
       "4500 mm sipariş açık, 1742 kullanılacak; -1742 değil 2758 kalmalı"). Miktarı bilinmeyen
       sipariş sayılmaz. Sipariş "Geldi" olunca yoldan düşer, stoğa girişle stokta görünür. */
    const yolda = malzemeAcikIstekler(hid).reduce((t,s)=>t+(s.kalan||0), 0);   // kısmi teslimde yalnız gelmeyen kısım
    return { hid, it, stok, rezerve, yolda, kullanilabilir: stok+yolda-rezerve,
      satirlar: satirlar.sort((a,b)=>(Number(a.isaretTs)||0)-(Number(b.isaretTs)||0)), ...mbGrupSirasi(satirlar) };
  }).sort((a,b)=> a.excelde - b.excelde || a.siraTs - b.siraTs);

  /* "Eksik Kalem" (29.09.2026): eskiden burada "Rezerveli Kalem" vardı ve yalnızca grup
     sayısını (kaç farklı hammadde bekleniyor) gösteriyordu; adı da stoktan ayrılmış bir
     şeyi çağrıştırıyordu. Şimdi asıl soruyu cevaplıyor: stoğu bekleyenleri KARŞILAMAYAN
     kaç kalem var. Miktar TOPLANMIYOR — kalemler farklı birimde (mm ve adet), toplam
     anlamsız olurdu; bu yüzden kalem sayılıyor. Kalemi silinmiş grup sayılmıyor. */
  const eksikKalem = grupListesi.filter(g => g.it && g.kullanilabilir < 0).length;

  /* Üst arama (01.12.2026): hammadde adı tutarsa grubun tüm iş emirleri, yoksa yalnız tutan satırlar.
     Stok / rezerve / kullanılabilir hesapları grubun TÜM satırlarıyla yapılmaya devam ediyor. */
  const mbKel = stokAramaKelimeleri(stokSekmeArama.bekleyen);
  const mbSatirMetni = s => [s.isEmriNo, s.talepNo, s.mamulAdi, s.caniasIstekNo, s.hammaddeKod, s.isaretleyenName, s.isaretleyenUsername].join(' ');
  const mbGrupMetni = g => g.it ? [hammaddeEtiket(g.it), g.it.kod, g.it.cap, g.it.isim, typeof stokCanias === 'function' ? stokCanias(g.it) : g.it.canias, stokAciklama(g.it)].join(' ') : '';
  const gorunenGruplar = !mbKel.length ? grupListesi : grupListesi.map(g => {
    const gm = mbGrupMetni(g);
    const gorunen = stokAramaUyar(mbKel, gm) ? g.satirlar : g.satirlar.filter(s => stokAramaUyar(mbKel, gm + ' ' + mbSatirMetni(s)));
    return gorunen.length ? { ...g, gorunen } : null;
  }).filter(Boolean);
  const mbAramaQ = String(stokSekmeArama.bekleyen || '').trim();

  const kpi = (ikon, sayi, etiket, alt, uyari) => `
    <div class="sgk-card ${uyari?'uyari':''}">
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <span style="width:24px;height:24px;border-radius:7px;background:color-mix(in srgb,currentColor 15%,transparent);display:flex;align-items:center;justify-content:center;flex:none">${ico(ikon,16)}</span>
        ${uyari?`<span class="matrix-tag" style="--sb:var(--panel)">SENDE</span>`:''}
      </div>
      <div style="margin-top:6px"><div class="sgk-num">${sayi}</div><div class="sgk-label">${esc(etiket)}</div>
      <div style="font-size:12px;margin-top:4px;color:${uyari?'inherit':'var(--text-subtle)'}">${esc(alt)}</div></div>
    </div>`;

  const basliklar = `<div class="mb-bas">
    <span>İş Emri</span><span>Mamul</span><span class="mb-sag">İ.E. Mik.</span><span class="mb-sag">Gereken</span>
    <span>İşaretleyen</span><span class="mb-sag">Bekleme</span><span class="mb-sag">İstek No</span></div>`;

  const grupHtml = gorunenGruplar.map(g=>{
    const etiketMetin = g.it ? hammaddeEtiket(g.it) : '(kalem silinmiş)';
    const durum = !g.it ? { r:'var(--text-subtle)', t:'BİLİNMİYOR' }
      : g.kullanilabilir < 0 ? (g.stok <= 0 && !g.yolda ? { r:'var(--danger)', t: g.stok<0 ? 'NEGATİF' : 'STOK YOK' } : { r:'var(--danger)', t:'YETMİYOR' })
      : g.stok - g.rezerve < 0 ? { r:'var(--warn)', t:'SİPARİŞTE' }
      : { r:'var(--success)', t:'STOKTA VAR' };
    const birim = (g.it && g.it.birim) || '';
    const acik = mbAcikGruplar.has(g.hid) || mbKel.length > 0;   // aramada eşleşen gruplar açık
    return `<div class="mb-grup ${acik?'acik':'kapali'}">
      <div class="mb-grup-ust" role="button" tabindex="0" aria-expanded="${acik}" onclick="mbGrupToggle('${escJs(g.hid)}')" onkeydown="if(event.target===this && (event.key==='Enter'||event.key===' ')){event.preventDefault(); mbGrupToggle('${escJs(g.hid)}')}" title="${acik?'İş emirlerini gizle':'İş emirlerini göster'}">
        <span class="mb-ok">${ico(acik?'chevronUp':'chevronDown',16)}</span>
        <span class="mb-kod">${esc(etiketMetin)}</span>
        <span class="mb-adet">${g.gorunen && g.gorunen.length !== g.satirlar.length ? g.gorunen.length + ' / ' : ''}${g.satirlar.length} iş emri</span>
        <span class="matrix-tag" style="--sb:${durum.r}">${durum.t}</span>
        <span class="mb-olcu">${g.it && stokAciklama(g.it) ? esc(stokAciklama(g.it).slice(0,40))+' · ' : ''}Stok <b${g.stok<0?' style="color:var(--danger)"':''}>${g.stok} ${esc(birim)}</b>${g.yolda ? ` · Yolda <b>${g.yolda} ${esc(birim)}</b>` : ''} · Rezerve <b>${g.rezerve} ${esc(birim)}</b> · Kullanılabilir <b style="color:${g.kullanilabilir<0?'var(--danger)':'var(--success)'}">${g.kullanilabilir} ${esc(birim)}</b></span>
        ${(()=>{ const n = malzemeIstekNoYetkisi() ? malzemeBosBekleyenler(g.hid).length : 0;
          const bos = g.satirlar.filter(x=>!malzemeIstekVar(x)).length;
          const kopya = bos ? `<button class="btn-ghost mb-mini" title="İstek no girilmemiş iş emirleri: talep no + mamul adı, alt alta — satın alma isteğine yapıştır" onclick="event.stopPropagation(); mbTaslakKopyala('${escJs(g.hid)}')">${ico('copy',13)} Malzeme taslağı kopyala · ${bos}</button>` : '';
          const toplu = n > 1 ? `<button class="btn-ghost mb-mini" style="border-color:var(--danger);color:var(--danger)" onclick="event.stopPropagation(); mbTopluAc('${escJs(g.hid)}')">Toplu istek no gir · ${n} iş emri</button>` : '';
          return kopya || toplu ? `<span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">${kopya}${toplu}</span>` : ''; })()}
      </div>
      ${acik ? `${mbSiparislerHtml(g)}
      ${basliklar}
      ${(g.gorunen || g.satirlar).map(s=>{
        const bek = mbBeklemeMetni(s.isaretTs);
        const istek = String(s.caniasIstekNo||'').trim();
        const sd = malzemeIstekDurumu(s), pay = malzemeKesimPayi(s);
        return `<div class="mb-satir ${sd==='yok'?'mb-istek-yok':sd==='geldi'?'mb-istek-geldi':'mb-istek-var'}" title="${sd==='yok'?'İstek no girilmedi — CANIAS isteği henüz açılmadı':sd==='geldi'?'Sipariş geldi — malzeme stokta':'İstek no girildi — sipariş açık, malzeme yolda'}">
          <span><span class="mb-ie">${esc(s.isEmriNo||'—')}</span><span class="mb-talep">${esc(s.talepNo||'')}</span></span>
          <span class="mb-mamul" title="${esc(s.mamulAdi||'')}">${esc(s.mamulAdi||'—')}</span>
          <span class="mb-sag">${s.ieMiktar||`<span style="color:var(--warn)" title="İ.E. miktarı girilmemiş — ihtiyaç 1 parça sayılıyor">?</span>`}</span>
          <span class="mb-sag" title="${malzemeBoyMu(s)?'Parça boyu × İ.E. miktarı':''}">${malzemeBoyMu(s) && (Number(s.ieMiktar)||0)>1 ? `${Math.round(malzemeToplamGereken(s))} mm<small class="mb-pay" style="color:var(--text-muted)">${s.gerekenMiktar}×${Math.round(Number(s.ieMiktar))}</small>` : `${s.gerekenMiktar} ${esc(s.birim||'')}`}${pay?`<small class="mb-pay" title="Testere payı: kesim başına ${MALZEME_KESIM_PAYI_MM} mm">+${pay}</small>`:''}</span>
          <span style="color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(operatorGosterimAdi({operatorName:s.isaretleyenName, operatorUsername:s.isaretleyenUsername}))}</span>
          <span class="mb-sag" style="color:${bek.renk}">${bek.metin}</span>
          <span class="mb-sag">${istek
            ? (malzemeIstekNoYetkisi()
                ? `<button class="btn-ghost mb-mini mb-istek-no" onclick="mbIstekAc('${escJs(s.id)}','${escJs(istek)}')">${esc(istek)}</button>${s.istekOtomatik?'<small class="mb-oto" title="Açık siparişin fazlasına kendiliğinden bağlandı">oto</small>':''}`
                : `<span class="mb-istek-no">${esc(istek)}</span>${s.istekOtomatik?'<small class="mb-oto" title="Açık siparişin fazlasına kendiliğinden bağlandı">oto</small>':''}`)
            : (malzemeIstekNoYetkisi()
                ? `<button class="btn-ghost mb-mini mb-istek-gir" onclick="mbIstekAc('${escJs(s.id)}','')">no gir</button>`
                : `<span class="mb-istek-gir-yazi">istek yok</span>`)}</span>
          <span class="mb-eylem">
            ${canManageStock()?`<button class="btn-ghost mb-mini" title="${malzemeBoyMu(s) ? 'Parça boyunu' : 'Gereken miktarı'} ve İ.E. miktarını düzelt" onclick="mbDuzenAc('${escJs(s.id)}')">${ico('edit',12)} Düzenle</button>
            <button class="btn-ghost mb-mini" title="Malzemesi geldi, bekleme bitti" onclick="malzemeBekleyenKarsila('${escJs(s.id)}')">Karşılandı</button>
            <button class="del-btn" title="Kaydı sil" onclick="malzemeBekleyenSil('${escJs(s.id)}')">${ico('trash',13)}</button>`:''}
          </span>
        </div>`;
      }).join('')}` : ''}
    </div>`;
  }).join('');

  const gecmis = malzemeBekleyenArray().filter(x=>x.durum==='karsilandi')
    .filter(x => !mbKel.length || stokAramaUyar(mbKel, mbSatirMetni(x) + ' ' + (x.karsilayanName || '')))
    .sort((a,b)=>(Number(b.karsilanmaTs)||0)-(Number(a.karsilanmaTs)||0)).slice(0, mbKel.length ? 100 : 20);

  return `<div class="settings-wrap" style="max-width:none">
    <div class="stok-genel-kpi" style="padding:0 0 16px;grid-template-columns:repeat(4,1fr)">
      ${kpi('clock', aktif.length, 'Bekleyen İş Emri', grupListesi.length+' farklı hammadde')}
      ${kpi('box', eksikKalem, 'Eksik Kalem', eksikKalem>0 ? 'stok + yoldaki sipariş bekleyenleri karşılamıyor' : aktif.length===0 ? 'bekleyen iş emri yok' : 'bekleyenlerin hepsi stoktan karşılanır')}
      ${kpi('alert', istekYok, 'İstek No Girilmemiş', 'şef işaretledi, CANIAS isteği bekliyor', istekYok>0)}
      ${kpi('check', haftaKarsilanan.length, 'Bu Hafta Karşılanan', 'son 7 gün')}
    </div>

    <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      ${canManageStock()?`<button class="btn-primary" style="width:auto;padding:9px 16px" onclick="mbYeniAc()">+ Malzeme Bekliyor</button>`:''}
      ${typeof mmDugmeHtml==='function' ? mmDugmeHtml() : ''}
      <span class="mb-sekmeler" role="tablist">
        <button role="tab" aria-selected="${!mbGecmisAcik}" class="chip ${!mbGecmisAcik?'active':''}" onclick="mbGecmisAcik=false; render()">Bekleyenler <b>${aktif.length}</b></button>
        <button role="tab" aria-selected="${mbGecmisAcik}" class="chip ${mbGecmisAcik?'active':''}" onclick="mbGecmisAcik=true; render()">Karşılananlar</button>
      </span>
      ${!mbGecmisAcik && !mbKel.length && grupListesi.length>1 ? (() => { const hepsi = grupListesi.every(g=>mbAcikGruplar.has(g.hid));
        return `<button class="btn-ghost" style="width:auto;padding:7px 12px;margin-left:auto;font-size:12.5px" onclick="mbTumGruplar(${!hepsi}, ${esc(JSON.stringify(grupListesi.map(g=>g.hid)))})">${ico(hepsi?'chevronUp':'chevronDown',14)} ${hepsi?'Hepsini kapat':'Hepsini aç'}</button>`; })() : ''}
    </div>

    ${mbGecmisAcik ? '' : mbExcelDugmeHtml() + mbExcelTopluHtml()}
    ${mbAramaQ ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--text-muted);margin:0 0 10px">
      ${ico('search', 14)} <span>"<b style="color:var(--text)">${esc(mbAramaQ)}</b>" araması: ${mbGecmisAcik ? `<b>${gecmis.length}</b> karşılanan kayıt` : `<b>${gorunenGruplar.reduce((t, g) => t + g.gorunen.length, 0)}</b> iş emri · ${gorunenGruplar.length} hammadde`}</span>
      <button class="btn-ghost mb-mini" onclick="stokAramaYaz('')">${ico('x', 12)} Aramayı temizle</button></div>` : ''}
    ${mbGecmisAcik ? '' : aktif.length && mbKel.length && !gorunenGruplar.length
      ? `<div class="notice"><div class="notice-title">Eşleşen bekleyen iş emri yok</div>
         <div class="notice-sub">İş emri no, talep no, mamul adı, hammadde ya da istek no ile arayabilirsiniz. Karşılanmışsa <b>Karşılananlar</b>'a bakın.</div></div>`
      : aktif.length===0
      ? `<div class="notice" style="--nc:var(--success)"><div class="notice-title">Malzeme bekleyen iş emri yok</div>
         <div class="notice-sub">Şef malzemeliğe gidip aradığını bulamazsa buraya işaretler; iş emri o andan itibaren burada görünür.</div></div>`
      : grupHtml}

    ${mbGecmisAcik ? `<div class="sec-h" style="margin-top:4px">Karşılananlar <span class="ayar-deger mono" style="margin-left:8px">${mbKel.length ? gecmis.length + ' eşleşen' : 'son ' + gecmis.length}</span></div>
      <div class="sg-table-wrap"><table><thead><tr><th>İş Emri</th><th>Mamul</th><th>Hammadde</th><th>Gereken</th><th>İstek No</th><th>Bekledi</th><th>Karşılayan</th>${session.isSuperAdmin?'<th></th>':''}</tr></thead><tbody>
      ${gecmis.length===0?`<tr><td colspan="8" style="color:var(--text-muted);padding:14px">${mbKel.length ? 'Aramayla eşleşen karşılanan kayıt yok.' : 'Henüz karşılanan kayıt yok.'}</td></tr>`:gecmis.map(s=>{
        const sure = (Number(s.karsilanmaTs)||0) - (Number(s.isaretTs)||0);
        const gun = Math.max(0, Math.round(sure/86400000));
        return `<tr><td class="mono">${esc(s.isEmriNo||'—')}</td><td>${esc(s.mamulAdi||'—')}</td>
          <td class="mono">${esc(s.hammaddeKod||'—')}</td><td class="mono">${esc(malzemeGerekenYazi(s))}</td>
          <td class="mono">${esc(s.caniasIstekNo||'—')}</td><td>${gun} gün</td>
          <td style="color:var(--text-muted)">${esc(s.karsilayanName||s.karsilayanUsername||'—')}</td>
          ${session.isSuperAdmin?`<td style="white-space:nowrap;text-align:right"><button class="btn-ghost mb-mini" title="Yanlışlıkla kapatıldıysa yeniden beklemeye al" onclick="malzemeBekleyenGeriAc('${escJs(s.id)}')">Geri al</button>
            <button class="del-btn" title="Kaydı sil" onclick="malzemeBekleyenSil('${escJs(s.id)}')">${ico('trash',13)}</button></td>`:''}</tr>`;
      }).join('')}
      </tbody></table></div>` : ''}

    <div class="notice" style="--nc:var(--accent);margin-top:16px">
      <div class="notice-title">Reçete kendiliğinden birikiyor</div>
      <div class="notice-sub">Şef bir mamul için hangi hammaddeyi seçtiyse kaydediliyor. Aynı mamul ikinci kez geldiğinde
      hammadde ve miktar hazır geliyor — ayrı bir reçete ekranı yok. Şu an <b>${Object.values(hammaddeRecete||{}).filter(r=>r && r.hammaddeId).length}</b> mamulün reçetesi var.</div>
    </div>
  </div>${renderMbYeniModal()}${renderMbIstekModal()}${renderMbDuzenModal()}${renderMbTopluModal()}${typeof renderMmMailModal==='function' ? renderMmMailModal() : ''}`;
}

function renderMbYeniModal(){
  if(!mbYeniAcik) return '';
  /* "Yeni malzeme oluştur"a basılınca bu pencere yeni hammadde penceresinin ÜSTÜNDE kalıyordu
     (ikisi aynı katmanda, bu sonra çiziliyor) — şef kapatmak için boşluğa basmak zorundaydı
     (05.10.2026). Yeni hammadde penceresi açıkken bu pencere gizleniyor; form bilgisi
     korunuyor. Hammadde kaydedilince (hedef 'mb') bu pencere yeni kalem seçili hâlde geri
     geliyor, vazgeçilirse olduğu gibi geri geliyor. */
  if(typeof yhModal!=='undefined' && yhModal) return '';
  /* CANİAS listesi yüklendikten sonra (01.10.2026) burada ~370 kalem var. Şef arama
     kutusuna sistemin her yerdeki gibi yazar ("4140 25", "4140 Ø25", "b13 kalın", %joker%)
     ve altında çıkan satıra dokunur (hammaddeAra, js/catalog.js). Açılır liste göz atmak
     için tam hâliyle duruyor. */
  const items = Object.entries(stockItems||{}).map(([id,v])=>({id,...v}))
    .sort((a,b)=>String(a.kod||'').localeCompare(String(b.kod||''), 'tr', {numeric:true}) || String(a.cap||'').localeCompare(String(b.cap||''), 'tr', {numeric:true}));
  const sonuclar = mbHamAra.trim() ? hammaddeAra(items, mbHamAra) : null;
  const secili = mbForm.hammaddeId ? (stockItems||{})[mbForm.hammaddeId] : null;
  const stok = secili ? hammaddeStokSayi(secili) : null;
  const rezerve = mbForm.hammaddeId ? malzemeRezerve(mbForm.hammaddeId) : 0;
  const receteVar = mbForm.mamulKodu ? receteOku(mbForm.mamulKodu) : null;
  return `<div class="modal-overlay" onclick="if(event.target===this)mbYeniKapat()">
    <div class="modal-box" style="max-width:560px;padding:20px">
      <div class="sec-h" style="margin-top:0">Malzeme bekliyor olarak işaretle</div>
      <div style="font-size:12px;color:var(--text-muted);margin:-6px 0 14px">Malzemelikte bulunamayan iş emri buraya işaretlenir; müdür CANIAS'ta isteği açınca numarasını girer.</div>

      <div class="field">
        <label for="mb-kod">İş Emri (U kodu) ya da İş Talep No</label>
        <div style="display:flex;gap:8px">
          <input id="mb-kod" style="flex:1" placeholder="ör. U0007150 veya 2607300022" value="${esc(mbForm.girilen)}"
            oninput="mbForm.girilen=this.value" onchange="mbKodAra()">
          <button class="btn-ghost" style="width:auto;padding:0 14px" title="QR Kod Okut" onclick="mbIsEmriQr()">${ico('camera',14)}</button>
          <button class="btn-ghost" style="width:auto;padding:0 14px" title="Ara" onclick="mbKodAra()">${ico('search',14)}</button>
        </div>
      </div>
      ${mbForm.bulundu===false ? `<div class="notice" style="--nc:var(--warn);margin:-4px 0 12px;padding:9px 12px">
        <div class="notice-sub">Bu kod iş emri listesinde bulunamadı. Yine de işaretleyebilirsin, mamul adı boş kalır.</div></div>` : ''}
      ${mbForm.mamulKodu ? `<div class="notice" style="--nc:var(--accent);margin:-4px 0 12px;padding:9px 12px">
        <div class="notice-sub"><b class="mono">${esc(mbForm.mamulKodu)}</b> · ${esc(mbForm.mamulAdi||'—')}
        ${receteVar?` <span style="color:var(--success)">· reçete bulundu (${receteVar.gozlemSayisi||1} gözlem)</span>`:''}</div></div>` : ''}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field"><label for="mb-ie">İ.E. Miktarı${mbForm.ieListe>0 ? ` <span style="text-transform:none;letter-spacing:0;font-weight:500;color:var(--text-muted)">· listede ${mbForm.ieListe}</span>` : ''}</label>
          <input id="mb-ie" inputmode="numeric" placeholder="0" value="${esc(mbForm.ieMiktar)}"
            oninput="this.value=this.value.replace(/[^0-9.]/g,'')" onchange="mbFormYaz('ieMiktar',this.value)"></div>
        <div class="field"><label for="mb-gereken">${esc(mbGerekenEtiket())}</label>
          <input id="mb-gereken" inputmode="numeric" placeholder="${mbBoySecili() ? '1 parçanın boyu' : '0'}" value="${esc(mbForm.gerekenMiktar)}"
            oninput="this.value=this.value.replace(/[^0-9.]/g,''); mbForm.gerekenMiktar=this.value" onchange="mbFormYaz('gerekenMiktar',this.value)"></div>
      </div>
      ${malzemeIeFarkYazi(mbForm.ieListe, mbForm.ieMiktar) ? `<div style="font-size:12px;color:var(--warn-text, var(--warn));font-weight:600;margin:-6px 0 12px">${ico('alert',12)} ${esc(malzemeIeFarkYazi(mbForm.ieListe, mbForm.ieMiktar))}</div>` : ''}
      ${mbBoySecili() && !(Number(mbForm.gerekenMiktar)>0) ? `<div style="font-size:12px;color:var(--text-muted);margin:-6px 0 12px">Parça boyu: <b style="color:var(--text)">1 parça</b> için kesilecek boy. Toplamı uygulama İ.E. miktarıyla çarpar.</div>` : ''}
      ${mbBoySecili() && Number(mbForm.gerekenMiktar)>0 ? (() => { const t = { gerekenMiktar:Number(mbForm.gerekenMiktar), ieMiktar:Number(mbForm.ieMiktar)||0, birim:'mm', hammaddeId: mbForm.hammaddeId };
        return `<div style="font-size:12px;color:var(--text-muted);margin:-6px 0 12px">Toplam ihtiyaç: <b style="color:var(--text)">${esc(malzemeGerekenYazi(t))}</b> + ${malzemeKesimPayi(t)} mm testere payı = <b style="color:var(--text)">${Math.round(malzemeIhtiyac(t))} mm</b></div>`; })() : ''}

      <div class="field">
        <label for="mb-ham-ara">Beklenen Hammadde</label>
        <div style="display:flex;gap:8px;margin-bottom:6px">
          <input id="mb-ham-ara" style="flex:1;min-width:0;margin-bottom:0" placeholder="Yaz: 4140 25 · 2344 Ø80 · b13 kalın" value="${esc(mbHamAra)}"
            oninput="mbHamAra=this.value; render()">
          <button class="btn-ghost" style="width:auto;padding:0 14px;flex:none" title="Malzeme etiketindeki QR'ı okut" onclick="mbHammaddeQr()">${ico('camera',14)}</button>
        </div>
        ${sonuclar ? hammaddeSonucListesiHtml(sonuclar.slice(0,6).map(it=>({ metin: mbSecenekMetni(it), alt: 'Stok '+hammaddeStokSayi(it)+' '+(it.birim||''), onclick: `mbHamSec('${escJs(it.id)}')` })), sonuclar.length, { metin: mbHamAra, hedef:'mb' }) : ''}
        <select id="mb-ham" onchange="mbFormYaz('hammaddeId',this.value)">
          <option value="">— ya da listeden seç —</option>
          ${items.map(it=>`<option value="${escJs(it.id)}" ${mbForm.hammaddeId===it.id?'selected':''}>${esc(mbSecenekMetni(it))}</option>`).join('')}
        </select>
      </div>
      ${secili ? `<div style="font-size:12px;color:var(--text-muted);margin:-6px 0 12px">
        Stok <b style="color:${stok<=0?'var(--danger)':'var(--text)'}">${stok} ${esc(secili.birim||'')}</b> ·
        mevcut rezerve <b>${rezerve} ${esc(secili.birim||'')}</b></div>${mbSiparisOnizlemeHtml(secili)}` : ''}

      <div style="display:flex;gap:8px;margin-top:4px">
        <button class="btn-primary" style="flex:1" ${mbForm.busy?'disabled':''} onclick="mbKaydet()">${mbForm.busy?'Kaydediliyor…':'İşaretle'}</button>
        <button class="btn-ghost" onclick="mbYeniKapat(true)">Vazgeç</button>
      </div>
    </div></div>`;
}

function renderMbDuzenModal(){
  if(!mbDuzen) return '';
  const k = malzemeBekleyen[mbDuzen.id]; if(!k){ mbDuzen = null; return ''; }
  const boy = malzemeBoyMu(k), birim = k.birim || '';
  const yeni = { birim, hammaddeId: k.hammaddeId, gerekenMiktar: Number(String(mbDuzen.gereken).replace(',', '.')) || 0, ieMiktar: Number(mbDuzen.ie) || 0 };
  const mamul = String(k.mamulKodu || '').trim().toUpperCase(), r = mamul ? (hammaddeRecete[mamul] || {}) : {};
  const receteNot = !mamul ? '' : r.standart ? 'Bu ürünün standardı BOM + Rota\'da tanımlı; reçeteye dokunulmaz.'
    : r.hammaddeId === k.hammaddeId ? `Ürün reçetesi de düzelir: ${esc(mamul)} için bir sonraki işte bu değer önerilir.` : '';
  const istek = String(k.caniasIstekNo || '').trim();
  return `<div class="modal-overlay" onclick="if(event.target===this)mbDuzenKapat()">
    <div class="modal-box" style="max-width:420px;padding:20px">
      <div class="sec-h" style="margin-top:0">Malzeme kaydını düzelt</div>
      <div style="font-size:13px;font-weight:600;margin-bottom:3px">${esc(k.mamulAdi || k.isEmriNo || '—')}</div>
      <div class="mono" style="font-size:12px;color:var(--text-muted);margin-bottom:14px">${esc(k.isEmriNo || '')} · ${esc(k.talepNo || '')} · ${esc(k.hammaddeKod || '')}</div>
      <div style="display:flex;gap:10px">
        <div class="field" style="flex:1">
          <label for="mb-duz-gereken">${boy ? 'Parça boyu (mm)' : 'Gereken (' + esc(birim) + ')'}</label>
          <input id="mb-duz-gereken" inputmode="decimal" value="${esc(mbDuzen.gereken)}" oninput="this.value=this.value.replace(/[^0-9.,]/g,''); mbDuzen.gereken=this.value; mbDuzenOnizle()">
        </div>
        <div class="field" style="flex:1">
          <label for="mb-duz-ie">İ.E. miktarı</label>
          <input id="mb-duz-ie" inputmode="numeric" value="${esc(mbDuzen.ie)}" oninput="this.value=this.value.replace(/[^0-9]/g,''); mbDuzen.ie=this.value; mbDuzenOnizle()">
        </div>
      </div>
      <div id="mb-duz-onizle" style="font-size:12.5px;padding:8px 10px;border-radius:8px;background:var(--panel-alt);margin-bottom:10px">${mbDuzenOnizleMetni(k, yeni)}</div>
      <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:12px;line-height:1.5">${receteNot}${receteNot ? '<br>' : ''}Bekleme süresi${istek ? ' ve istek no (' + esc(istek) + ')' : ''} korunur.${istek ? ' Açık siparişin miktarı değişmez.' : ''}</div>
      <div style="display:flex;gap:8px">
        <button class="btn-primary" style="flex:1" onclick="mbDuzenKaydet()">Kaydet</button>
        <button class="btn-ghost" onclick="mbDuzenKapat()">Vazgeç</button>
      </div>
    </div></div>`;
}
function mbDuzenIeListe(k){
  if(Number(k && k.ieListeMiktar) > 0) return Number(k.ieListeMiktar);
  const b = k && (isEmriBilgisiBul(k.talepNo) || isEmriBilgisiBul(k.isEmriNo));
  return b && b.ieMiktar > 0 ? b.ieMiktar : 0;
}
function mbDuzenOnizleMetni(k, yeni){
  const fark = malzemeIeFarkYazi(mbDuzenIeListe(k), yeni.ieMiktar);
  const yaz = x => malzemeBoyMu(x) ? malzemeGerekenYazi(x) + (malzemeKesimPayi(x) ? ' + ' + malzemeKesimPayi(x) + ' mm testere payı' : '') : malzemeGerekenYazi(x);
  return `Şu an: <b>${esc(yaz(k))}</b><br>Yeni: <b>${yeni.gerekenMiktar > 0 ? esc(yaz(yeni)) : '—'}</b>${fark ? `<div style="margin-top:6px;color:var(--warn-text, var(--warn));font-weight:600">${ico('alert',12)} ${esc(fark)}</div>` : ''}`;
}
/* Yazarken yalnız önizleme kutusu güncellenir — tüm ekranı yeniden çizmek imleci kaçırırdı */
function mbDuzenOnizle(){
  const el = document.getElementById('mb-duz-onizle'), k = mbDuzen && malzemeBekleyen[mbDuzen.id];
  if(!el || !k) return;
  el.innerHTML = mbDuzenOnizleMetni(k, { birim: k.birim || '', hammaddeId: k.hammaddeId, gerekenMiktar: Number(String(mbDuzen.gereken).replace(',', '.')) || 0, ieMiktar: Number(mbDuzen.ie) || 0 });
}
function renderMbIstekModal(){
  if(!mbIstekDuzenId) return '';
  const k = malzemeBekleyen[mbIstekDuzenId]; if(!k) return '';
  return `<div class="modal-overlay" onclick="if(event.target===this)mbIstekKapat()">
    <div class="modal-box" style="max-width:400px;padding:20px">
      <div class="sec-h" style="margin-top:0">CANIAS istek numarası</div>
      <div style="font-size:13px;font-weight:600;margin-bottom:3px">${esc(k.mamulAdi||k.isEmriNo||'—')}</div>
      <div class="mono" style="font-size:12px;color:var(--text-muted);margin-bottom:14px">${esc(k.isEmriNo||'')} · ${esc(k.hammaddeKod||'')} ${k.gerekenMiktar} ${esc(k.birim||'')}</div>
      <div class="field">
        <label for="mb-istek">İstek No</label>
        <input id="mb-istek" placeholder="ör. 4711" value="${esc(mbIstekDeger)}" oninput="mbIstekDeger=this.value">
      </div>
      <div class="field">
        <label for="mb-istek-mik">Sipariş miktarı (${esc(k.birim||'')})</label>
        <input id="mb-istek-mik" inputmode="decimal" placeholder="ör. 1500 — bu istekle sipariş edilen toplam" value="${esc(mbIstekMiktar)}" oninput="mbIstekMiktar=this.value.replace(/[^0-9.,]/g,'')">
        <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px">Aynı istek no'yu başka iş emrine yazarken boş bırakabilirsin. Fazlası yeni gelen iş emirlerine kendiliğinden bağlanır.</div>
        ${(()=>{ const diger = malzemeBosBekleyenler(k.hammaddeId).filter(x=>x.id!==k.id); if(!diger.length) return '';
          const t = diger.reduce((s,x)=>s+malzemeIhtiyac(x), 0) + malzemeIhtiyac(k);
          return `<div style="font-size:12px;margin-top:8px;padding:8px 10px;border-radius:8px;background:var(--panel-alt)">Bu hammaddeyi bekleyen, istek no'su olmayan <b>${diger.length} iş emri daha</b> var — bununla birlikte toplam ihtiyaç <b>${Math.round(t)} ${esc(k.birim||'')}</b>. Miktar yeterse onlar da bu isteğe kendiliğinden bağlanır.</div>`; })()}
      </div>
      <div style="display:flex;gap:8px;margin-top:4px">
        <button class="btn-primary" style="flex:1" onclick="mbIstekKaydet()">Kaydet</button>
        <button class="btn-ghost" onclick="mbIstekKapat()">Vazgeç</button>
      </div>
    </div></div>`;
}
/* Grup başlığının altında açık siparişler: miktar, bağlı iş emirleri, fazla/eksik, Geldi. */
/* GELDİ TEK YERDE (01.12.2026, kullanıcı: "iki yerde de malzeme geldi demek saçma"): buradaki "Geldi" ve
   "Kısmi geldi" düğmeleri kaldırıldı. Sipariş yalnız stok girişiyle teslim alınır (Hammadde → Kod ile Giriş,
   "bu giriş siparişin teslimi" kutusu) — böylece stoğa girmeden "geldi" deyip yolda/stok hesabını şaşırtmak
   da olmuyor. "Stoğa gir" o ekrana kısayol: kalem seçili, bu siparişin kutusu işaretli. */
function mbStogaGir(hid, istekNo){
  if(!canManageStock()) return;
  const it = (stockItems || {})[hid]; if(!it){ toast('Hammadde kalemi bulunamadı'); return; }
  stokSubView = 'malzeme';
  malzemeSubView = 'kodgiris';
  stokGirisArama = [it.kod, it.cap].filter(Boolean).join(' ');
  stockGirisSecKalem(hid);
  stokGirisIstekKapat = { [istekNo]: true };
  render();
  if(typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
}
function mbSiparislerHtml(g){
  if(!g.it) return '';
  const liste = malzemeAcikIstekler(g.hid); if(!liste.length) return '';
  const birim = g.it.birim || '';
  return `<div class="mb-siparisler">${liste.map(s=>{
    const duzen = mbSiparisMiktarAcik===s.anahtar;
    const durum = s.miktar==null ? `<span class="mb-sip-bilinmiyor">miktar bilinmiyor</span>`
      : s.fazla>=0 ? `<span class="mb-sip-fazla">fazla ${Math.round(s.fazla)} ${esc(birim)}</span>`
      : `<span class="mb-sip-eksik">eksik ${Math.round(-s.fazla)} ${esc(birim)}</span>`;
    return `<div class="mb-siparis">
      <span>${ico('box',13)} İstek <b class="mono">${esc(s.istekNo)}</b> · ${s.miktar==null?'—':`<b>${s.miktar} ${esc(birim)}</b>`} sipariş${s.gelen>0 && s.miktar!=null ? ` · <b style="color:var(--success)">${s.gelen} geldi</b> · <b style="color:var(--warn)">${s.kalan} yolda</b>` : ''} · ${s.bagli.length} iş emri ${Math.round(s.kullanilan)} ${esc(birim)} · ${durum}</span>
      <span class="mb-sip-eylem">
        ${(() => {
          /* Satır içi giriş (15.10.2026, kullanıcı: "güzel gözükmüyor, alanın var genişlet"): etiket + birimi
             içinde geniş kutu + aynı boyda düğmeler tek bir grup; bir düzenleme açıkken diğer düğmeler gizli */
          const girdi = (etiket, id, deger, yer, yazJs, kaydetJs, vazgecJs) => `<span class="mb-satir-girdi">
              <label for="${id}">${etiket}</label>
              <span class="mb-girdi-kutu"><input id="${id}" class="mono" inputmode="decimal" placeholder="${esc(yer)}" value="${esc(deger)}" oninput="${yazJs}" onkeydown="if(event.key==='Enter'){ ${kaydetJs} } if(event.key==='Escape'){ ${vazgecJs} }"><em>${esc(birim)}</em></span>
              <button class="btn-primary" onclick="${kaydetJs}">Kaydet</button>
              <button class="btn-ghost" onclick="${vazgecJs}">Vazgeç</button></span>`;
          if(duzen && malzemeIstekNoYetkisi()) return girdi('Sipariş miktarı', 'mb-miktar-' + s.anahtar, mbSiparisMiktarDeger, 'ör. 8000',
            "mbSiparisMiktarDeger=this.value.replace(/[^0-9.,]/g,'')",
            `malzemeIstekMiktarKaydet('${escJs(s.istekNo)}','${escJs(g.hid)}', mbSiparisMiktarDeger); mbSiparisMiktarAcik=null`,
            "mbSiparisMiktarAcik=null; render()");
          if(mbGeldiAcik===s.anahtar && canManageStock()) return girdi('Kısmi gelen', 'mb-kismi-' + s.anahtar, mbGeldiDeger, s.kalan!=null ? 'yolda ' + s.kalan : '',
            "mbGeldiDeger=this.value.replace(/[^0-9.,]/g,'')",
            `malzemeIstekGeldiKaydet('${escJs(s.istekNo)}','${escJs(g.hid)}')`,
            "mbGeldiAcik=null; render()");
          return `${malzemeIstekNoYetkisi() ? `<button class="btn-ghost mb-mini" onclick="mbSiparisMiktarAcik='${escJs(s.anahtar)}'; mbSiparisMiktarDeger='${s.miktar||''}'; mbGeldiAcik=null; render(); setTimeout(()=>{ const el=document.getElementById('mb-miktar-${escJs(s.anahtar)}'); if(el){ el.focus(); el.select(); } },30)">${s.miktar==null?'Miktar gir':'Miktarı düzelt'}</button>` : ''}
            ${canManageStock() ? `<button class="btn-ghost mb-mini mb-sip-geldi" title="Malzeme geldi — Hammadde → Kod ile Giriş açılır, bu sipariş teslim olarak işaretli gelir" onclick="mbStogaGir('${escJs(g.hid)}','${escJs(s.istekNo)}')">${ico('plus',12)} Stoğa gir</button>` : ''}`;
        })()}
      </span>
    </div>`; }).join('')}</div>`;
}
/* Yeni kayıt penceresinde: bu ihtiyaç açık siparişten karşılanır mı? (kendiliğinden bağlanır) */
function mbSiparisOnizlemeHtml(secili){
  const g = Number(mbForm.gerekenMiktar)||0; if(!(g>0)) return '';
  const tahmini = { gerekenMiktar: g, ieMiktar: Number(mbForm.ieMiktar)||0, birim: secili.birim||'', hammaddeId: mbForm.hammaddeId };
  const ihtiyac = malzemeIhtiyac(tahmini), pay = malzemeKesimPayi(tahmini);
  const acik = malzemeAcikIstekler(mbForm.hammaddeId); if(!acik.length) return '';
  const uygun = malzemeUygunIstek(mbForm.hammaddeId, ihtiyac), b = esc(secili.birim||'');
  const enCok = acik.filter(s=>s.fazla!=null).sort((a,c)=>c.fazla-a.fazla)[0];
  return uygun
    ? `<div class="notice" style="--nc:var(--warn);margin:-4px 0 12px;padding:9px 12px"><div class="notice-sub">
        <b>Açık siparişten karşılanır:</b> istek <b class="mono">${esc(uygun.istekNo)}</b> · ihtiyaç ${ihtiyac} ${b}${pay?` (${pay} ${b} testere payı dahil)`:''} · kalan fazla <b>${Math.round(uygun.fazla-ihtiyac)} ${b}</b>. Kayıt bu siparişe kendiliğinden bağlanır, yeni istek gerekmez.</div></div>`
    : `<div class="notice" style="--nc:var(--danger);margin:-4px 0 12px;padding:9px 12px"><div class="notice-sub">
        ${enCok ? `Yolda en fazla <b>${Math.round(enCok.fazla)} ${b}</b> fazla var (istek ${esc(enCok.istekNo)}) ama <b>${ihtiyac} ${b}</b> gerekiyor${pay?` (${pay} ${b} testere payı dahil)`:''} — yeni istek gerekir.` : `Bu malzemenin açık siparişinin miktarı bilinmiyor — fazlası hesaplanamıyor, kayıt istek no'suz açılır.`}</div></div>`;
}
