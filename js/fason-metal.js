/* ==================== FASON METAL İŞÇİLİĞİ (24.12.2026, kullanıcı: "kovanları fasona yolladık, bizim yerimize
   fason yapacak; bunu tıpkı fason ısıl işlem gibi ayarla") ====================
   Isıl işlem DIŞINDAKİ fason makineler (FMI Fason Metal İşleri, FPT Fason Pantograf …). Model ısıl ile aynı:
   bir başlatma = bir paket. Gönderirken yalnız "ne yapılacak" sorulur (tür / HRC / kg yok).
   entries/{id}/fasonIs = "Kovan işleme"; fasonPaket {id, ts, gonderen, gonderenAd}; fasonIstekNo ortak alan.
   Pencere fasonIsilModal üstünden açılır (metal:true) — ekranlara ayrıca bağlanmasın.
   Liste: Stok Takibi → Fason Metal (ui/fason-paket.js, tip 'metal'). */
const FASON_METAL_ORNEK = ['Kovan işleme', 'Diş açma', 'Çap taşlama', 'Kaplama'];
const FASON_IS_UZUNLUK = 120;

function fasonMetalMakinesiMi(makine){
  return typeof isFasonMachine === 'function' && isFasonMachine(makine) && !fasonIsilMakinesiMi(makine);
}
/* CANIAS isteğinde görünen işçilik adı — FMI dışındaki makinede makinenin kendi adı */
function fasonMetalIscilikAdi(makine){
  const [kod, ...ad] = String(makine || '').split(' · ');
  return kod === 'FMI' || !ad.length ? 'FASON METAL İŞÇİLİĞİ' : ad.join(' ').toLocaleUpperCase('tr-TR');
}
/* Not alanından öneri: operatörler ne yapılacağını bugüne kadar oraya yazdı ("Dişli açılmaya gönderildi") */
function fasonNottanIs(not){ return String(not || '').split(/\r?\n/)[0].trim().slice(0, FASON_IS_UZUNLUK); }
/* Tek dokunuşla seçim: en sık yazılan işler, sonra örnekler */
function fasonIsOnerileri(){
  const say = {}, gor = new Set();
  entriesArray().forEach(e => { if(e.fasonIs && fasonMetalMakinesiMi(e.makine)) say[e.fasonIs] = (say[e.fasonIs] || 0) + 1; });
  return Object.entries(say).sort((a, b) => b[1] - a[1]).map(x => x[0]).concat(FASON_METAL_ORNEK)
    .filter(x => { const k = x.toLocaleLowerCase('tr-TR'); return !gor.has(k) && gor.add(k); }).slice(0, 8);
}
function fasonMetalImza(kalemler){ return kalemler.map(k => fasonKalemAnahtar(k.talepNo, k.isEmriNo)).sort().join(','); }
function fasonMetalKalem(k, anahtar){ return { anahtar, talepNo: k.talepNo, isEmriNo: k.isEmriNo, adet: Number(k.adet) || 0, mamul: fasonKalemMamul(k) }; }
/* fasonIsilGerekli buraya yönlendirir. Cevap yalnız sorulduğu iş emirleri için geçerli: başlatma yarıda kalıp
   (ör. acil iş uyarısında İptal) başka iş emri yazılırsa yeniden sorulur. */
function fasonMetalGerekli(kalemler, not){
  const g = fasonGonderim, imza = fasonMetalImza(kalemler);
  if(g && g.metal && g.imza === imza) return false;
  fasonGonderim = null;
  fasonIsilModal = { mod: 'gonderim', metal: true, imza, is: fasonNottanIs(not), kalemler: kalemler.map(k => fasonMetalKalem(k, fasonKalemAnahtar(k.talepNo, k.isEmriNo))) };
  render();
  return true;
}
/* Listeden sonradan bilgi girme / düzeltme */
function fasonMetalPaketBilgiAc(ids){
  const uyeler = ids.map(id => STATE.entries[id]).filter(Boolean); if(!uyeler.length) return;
  const dolu = uyeler.find(e => e.fasonIs);
  fasonIsilModal = { mod: 'paket', metal: true, ids, is: dolu ? dolu.fasonIs : fasonNottanIs(uyeler[0].not), kalemler: uyeler.map((e, i) => fasonMetalKalem(e, ids[i])) };
  render();
}
function fasonMetalKaydet(atla){
  const m = fasonIsilModal; if(!m || !m.metal) return;
  const is = String(m.is || '').replace(/\s+/g, ' ').trim().slice(0, FASON_IS_UZUNLUK);
  if(!atla && !is){ toast(m.mod === 'gonderim' ? 'Ne yapılacağını yazın ya da "Şimdi değil" deyin' : 'Ne yapılacağını yazın'); const el = document.getElementById('fmt-is'); if(el) el.focus(); return; }
  if(m.mod === 'gonderim'){
    fasonGonderim = { metal: true, imza: m.imza, is: atla ? '' : is };
    fasonIsilModal = null;
    baslat();   // bilgi kayda fasonGonderimAlanlari ile yazılır
    return;
  }
  const ilk = STATE.entries[m.ids[0]] || {}, eski = ilk.fasonPaket || {};
  const paket = { ...eski, id: eski.id || ilk.groupId || m.ids[0], ts: eski.ts || ilk.startTs || Date.now(),
    gonderen: eski.gonderen || ilk.operatorUsername || '', gonderenAd: eski.gonderenAd || ilk.operatorName || '' };
  const upd = {};
  m.ids.forEach(id => { upd['entries/' + id + '/fasonIs'] = is; upd['entries/' + id + '/fasonPaket'] = paket; });
  DB.ref().update(upd).then(() => toast('Paket bilgisi kaydedildi')).catch(err => toast('Kaydedilemedi: ' + ((err && err.message) || 'hata')));
  fasonIsilModal = null; render();
}
/* Bilgisiz gönderimde de paket yazılır: gönderen ve paket kimliği sonradan "Bilgi gir" ile aynı kalsın */
function fasonMetalAlanlari(paketId){
  const g = fasonGonderim;
  return { ...(g.is ? { fasonIs: g.is } : {}), fasonPaket: { id: paketId, ts: Date.now(), gonderen: session.username, gonderenAd: session.displayName || session.username } };
}
function renderFasonMetalModal(){
  const m = fasonIsilModal, gonderim = m.mod === 'gonderim';
  return `<div class="durus-modal-overlay" onclick="if(event.target===this){fasonIsilModal=null; render();}">
    <div class="durus-modal-panel">
      <div class="durus-modal-handle" style="cursor:pointer" onclick="fasonIsilModal=null; render()"></div>
      <div class="durus-modal-header"><div><div class="durus-modal-title">${gonderim ? 'Fasona gönderim' : 'Fason paket bilgisi'}</div>
        <div class="durus-modal-sub">Fasoncu bu parçalara ne yapacak? Satın alma isteği bu bilgiyle açılır.</div></div>
        <button class="icon-btn" aria-label="Kapat" onclick="fasonIsilModal=null; render()">${ico('x', 16)}</button></div>
      <div class="durus-modal-list fis-govde">
        <div>
          <label class="fis-sertlik-bas" for="fmt-is" style="display:block">Yapılacak iş</label>
          <input id="fmt-is" maxlength="${FASON_IS_UZUNLUK}" autocomplete="off" placeholder="ör. Kovan işleme, 1 mm paylı" value="${esc(m.is)}" oninput="fasonIsilModal.is=this.value" onkeydown="if(event.key==='Enter') fasonMetalKaydet(false)">
        </div>
        <div class="fis-turler">${fasonIsOnerileri().map(t => { const on = m.is === t; return `<button type="button" class="fis-tur ${on ? 'on' : ''}" aria-pressed="${on}" onclick="fasonIsilModal.is='${escJs(t)}'; render()"><span class="fis-tur-kutu">${on ? ico('check', 13) : ''}</span>${esc(t)}</button>`; }).join('')}</div>
        ${gonderim ? `<button type="button" class="fis-atla" onclick="fasonMetalKaydet(true)">Şimdi değil — bilgisiz gönder</button>` : ''}
        <div class="fis-sertlik"><div class="fis-sertlik-bas">Bu paketteki iş emirleri</div>
          <div class="fis-kalemler">${m.kalemler.map(k => `<div class="fis-kalem">
            <div class="fis-kalem-ad"><b class="mono">${esc(k.talepNo || k.isEmriNo || '—')}</b><span>${esc(k.mamul || k.isEmriNo || '')}</span></div>
            <div class="fis-kalem-adet">${k.adet} adet</div>
          </div>`).join('')}</div></div>
      </div>
      <div class="durus-modal-footer"><button class="durus-modal-footer-btn" onclick="fasonMetalKaydet(false)">${gonderim ? 'Kaydet ve gönder (başlat)' : 'Kaydet'}</button></div>
    </div></div>`;
}
