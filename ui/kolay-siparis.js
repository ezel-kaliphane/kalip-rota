/* ==================== KOLAY SİPARİŞ (07.12.2026, kullanıcı isteği) ====================
   "Sol sekmelere kolay sipariş ekranı kur: arattığım CANİAS kodlarını seçtiğimde veya Enter'a bastığımda satır
   eklesin, yanına adet, sonra açıklama girebileyim; yukarıda Excel oluştur olsun — fason ısıl işlem ve hammaddedeki
   gibi otomatik şablon oluştursun."
   - Arama: hammadde (stockItems, CANİAS kodu olanlar) + takım & sarf (toolCatalog) — kod, ad, ölçü üzerinde.
     Listede olmayan bir CANİAS kodu yazılıp Enter'a basılırsa kod olduğu gibi eklenir.
   - Liste bu tarayıcıda taslak olarak saklanır (localStorage) — veritabanına yazılmaz.
   - Excel: aynı ŞABLON dosyası (caniasSablonaYaz, ui/fason-paket.js): MALZEME = kod, ONCELIK 2, MIKTAR = adet,
     IHTIYACTARIHI bugün+7, SATINALMA 180, ACIKLAMA = girilen açıklama (boşsa malzeme adı), BIRIM AD. */
const KS_SABIT = { oncelik: 2, satinalma: 180, birim: 'AD' };
const KS_ANAHTAR = 'kolay_siparis_taslak';
let ksAra = '', ksSecili = 0;
let ksSatirlar = (() => { try{ const v = JSON.parse(localStorage.getItem(KS_ANAHTAR) || '[]'); return Array.isArray(v) ? v : []; }catch(e){ return []; } })();
function ksKaydet(){ try{ localStorage.setItem(KS_ANAHTAR, JSON.stringify(ksSatirlar)); }catch(e){} }
function ksYetki(){ return !!(session && session.isAdmin) && (typeof stokErisimVar !== 'function' || stokErisimVar()); }   // 08.12.2026: Stok'u göremeyen Kolay Sipariş'i de görmez

/* Aranabilir kodlar: { kod, ad, kaynak } — aynı kod iki kaynakta varsa bir kez */
function ksKatalog(){
  const l = [], gor = new Set();
  const ekle = (kod, ad, kaynak) => { kod = String(kod || '').trim().toUpperCase(); if(!kod || gor.has(kod)) return; gor.add(kod); l.push({ kod, ad: String(ad || '').trim(), kaynak }); };
  Object.values(stockItems || {}).forEach(it => {
    if(!it) return;
    const ad = it.isim || it.kod || '', cap = it.cap && !String(ad).includes(it.cap) ? it.cap : '';   // "4140" + Ø110 → "4140 Ø110"
    ekle(typeof stokCanias === 'function' ? stokCanias(it) : it.canias, [ad, cap].filter(Boolean).join(' '), 'Hammadde');
  });
  Object.values(typeof toolCatalog !== 'undefined' && toolCatalog ? toolCatalog : {}).forEach(it => { if(it && it.aktif !== false) ekle(it.canias, [it.ad, it.marka ? '(' + it.marka + ')' : ''].filter(Boolean).join(' '), 'Takım & Sarf'); });
  return l;
}
function ksSonuclar(q){
  const kel = stokAramaKelimeleri(q); if(!kel.length) return [];
  const qn = trNorm(String(q).trim());
  return ksKatalog().filter(x => stokAramaUyar(kel, x.kod + ' ' + x.ad))
    .sort((a, b) => (trNorm(b.kod).startsWith(qn) ? 1 : 0) - (trNorm(a.kod).startsWith(qn) ? 1 : 0) || a.kod.localeCompare(b.kod, 'tr', { numeric: true }))
    .slice(0, 12);
}
function ksKodGibiMi(q){ return /^[A-Z]{1,6}\d{4,}$/i.test(String(q || '').trim()); }
function ksEkle(kod, ad){
  kod = String(kod || '').trim().toUpperCase(); if(!kod) return;
  const var_ = ksSatirlar.findIndex(s => s.kod === kod);
  if(var_ >= 0){ toast(kod + ' zaten listede'); ksAra = ''; ksSecili = 0; render(); ksOdak('ks-adet-' + var_); return; }
  ksSatirlar.push({ kod, ad: ad || '', adet: '', aciklama: '' });
  ksKaydet(); ksAra = ''; ksSecili = 0; render();
  ksOdak('ks-adet-' + (ksSatirlar.length - 1));
}
function ksOdak(id){ setTimeout(() => { const el = document.getElementById(id); if(el){ el.focus(); if(el.select) el.select(); } }, 30); }
function ksAraYaz(v){ ksAra = v; ksSecili = 0; render(); }
function ksAraTus(ev){
  const l = ksSonuclar(ksAra);
  if(ev.key === 'ArrowDown'){ ev.preventDefault(); ksSecili = Math.min(l.length - 1, ksSecili + 1); render(); }
  else if(ev.key === 'ArrowUp'){ ev.preventDefault(); ksSecili = Math.max(0, ksSecili - 1); render(); }
  else if(ev.key === 'Escape'){ ksAra = ''; render(); }
  else if(ev.key === 'Enter'){
    ev.preventDefault();
    const x = l[Math.min(ksSecili, l.length - 1)];
    if(x) ksEkle(x.kod, x.ad);
    else if(ksKodGibiMi(ksAra)) ksEkle(ksAra, '');
    else if(String(ksAra).trim()) toast('Eşleşen CANİAS kodu yok');
  }
}
function ksAlan(i, alan, v){ if(!ksSatirlar[i]) return; ksSatirlar[i][alan] = alan === 'adet' ? String(v).replace(/[^0-9.,]/g, '') : v; ksKaydet(); }
function ksSil(i){ ksSatirlar.splice(i, 1); ksKaydet(); render(); }
function ksTemizle(){ if(!ksSatirlar.length || !confirm('Listedeki ' + ksSatirlar.length + ' satır silinsin mi?')) return; ksSatirlar = []; ksKaydet(); render(); }
function ksMiktar(s){ return Number(String(s.adet || '').replace(',', '.')) || 0; }
function ksExcelSatirlari(liste, simdi){
  const tarih = fpExcelTarih(simdi), s = KS_SABIT;
  return [['MALZEME', 'ONCELIK', 'MIKTAR', 'IHTIYACTARIHI', 'SATINALMA', 'ACIKLAMA', 'BIRIM']]
    .concat(liste.map(x => [x.kod, s.oncelik, ksMiktar(x), tarih, s.satinalma, String(x.aciklama || '').trim() || x.ad || '', s.birim]));
}
async function ksExcelOlustur(yeniSec){
  if(!ksYetki()){ toast("Excel'i yönetici oluşturur"); return; }
  const uygun = ksSatirlar.filter(s => ksMiktar(s) > 0), adetsiz = ksSatirlar.length - uygun.length;
  if(!uygun.length){ toast(ksSatirlar.length ? 'Adet girilmiş satır yok' : 'Önce kod ekleyin'); return; }
  await caniasSablonaYaz(ksExcelSatirlari(uygun), uygun.length, adetsiz ? ` (${adetsiz} satırın adedi yok, alınmadı)` : '', yeniSec);
}
function gotoKolaySiparis(){ setView('kolaySiparis'); }

function renderKolaySiparis(){
  if(typeof ensureToolCatalogLoaded === 'function') ensureToolCatalogLoaded(() => safeRender());
  if(typeof XLSX === 'undefined' && typeof loadScriptOnce === 'function') loadScriptOnce(LAZY_LIB_URLS.xlsx).catch(() => {});
  const sonuc = ksSonuclar(ksAra), q = String(ksAra).trim();
  const n = ksSatirlar.filter(s => ksMiktar(s) > 0).length;
  const dosyaSec = typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
  const liste = q ? `<div class="ks-sonuc" role="listbox">
      ${sonuc.map((x, i) => `<button type="button" role="option" aria-selected="${i === ksSecili}" class="ks-sonuc-satir ${i === ksSecili ? 'secili' : ''}" onmousedown="event.preventDefault()" onclick="ksEkle('${escJs(x.kod)}','${escJs(x.ad)}')">
          <b class="mono">${esc(x.kod)}</b><span>${esc(x.ad || '—')}</span><small>${esc(x.kaynak)}</small></button>`).join('')}
      ${!sonuc.length ? `<div class="ks-bos">${ksKodGibiMi(q) ? `Listede yok — Enter'a basınca <b class="mono">${esc(q.toUpperCase())}</b> olduğu gibi eklenir` : 'Eşleşen CANİAS kodu yok'}</div>` : ''}
    </div>` : '';
  return `<div class="settings-wrap ks-wrap">
    <div class="ks-ust">
      <button class="btn-primary" ${n ? '' : 'disabled'} title="Adet girilmiş satırlar CANIAS yükleme şablonuna yazılır" onclick="ksExcelOlustur(false)">${ico('file', 14)} Excel oluştur${n ? ` (${n})` : ''}</button>
      ${dosyaSec ? `<button class="btn-ghost mb-mini" title="Yazılacak ŞABLON dosyasını yeniden seç" onclick="ksExcelOlustur(true)">Dosyayı değiştir</button>` : ''}
      <span class="ks-bilgi">Öncelik ${KS_SABIT.oncelik} · ihtiyaç ${fpIhtiyacTarihi()} · satın alma ${KS_SABIT.satinalma} · ${KS_SABIT.birim}</span>
      ${ksSatirlar.length ? `<button class="btn-ghost mb-mini" style="margin-left:auto" onclick="ksTemizle()">${ico('trash', 12)} Listeyi temizle</button>` : ''}
    </div>
    <div class="ks-ara-kutu">
      <label class="ks-ara">${ico('search', 16)}<input id="ks-ara" class="mono" autocomplete="off" placeholder="CANİAS kodu ya da malzeme adı yaz — ör. KLPHM000573 · 4140 110 · tnmg" value="${esc(ksAra)}" oninput="ksAraYaz(this.value)" onkeydown="ksAraTus(event)" autofocus></label>
      ${liste}
    </div>
    ${ksSatirlar.length ? `<div class="sg-table-wrap"><table class="ks-tablo">
      <thead><tr><th style="width:36px">#</th><th>CANİAS kodu</th><th>Malzeme</th><th style="width:110px">Adet</th><th>Açıklama</th><th style="width:44px"></th></tr></thead>
      <tbody>${ksSatirlar.map((s, i) => `<tr>
        <td class="mono st-soluk">${i + 1}</td>
        <td class="mono"><b>${esc(s.kod)}</b></td>
        <td>${esc(s.ad || '—')}</td>
        <td><input id="ks-adet-${i}" class="mono" inputmode="decimal" placeholder="adet" value="${esc(s.adet)}" style="margin:0;${ksMiktar(s) > 0 ? '' : 'border-color:var(--warn)'}"
          oninput="ksAlan(${i}, 'adet', this.value); this.value=ksSatirlar[${i}].adet" onchange="render()" onkeydown="if(event.key==='Enter'){ event.preventDefault(); render(); ksOdak('ks-aciklama-${i}'); }"></td>
        <td><input id="ks-aciklama-${i}" placeholder="açıklama (boşsa malzeme adı yazılır)" value="${esc(s.aciklama)}" style="margin:0"
          oninput="ksAlan(${i}, 'aciklama', this.value)" onkeydown="if(event.key==='Enter'){ event.preventDefault(); ksOdak('ks-ara'); }"></td>
        <td><button class="del-btn" title="Satırı sil" onclick="ksSil(${i})">${ico('trash', 13)}</button></td>
      </tr>`).join('')}</tbody></table></div>`
    : `<div class="notice" style="--nc:var(--accent)"><div class="notice-title">Liste boş</div>
       <div class="notice-sub">Yukarıya CANİAS kodu ya da malzeme adı yaz, listeden seç ya da <b>Enter</b>'a bas — satır eklenir. Adeti yaz, Enter → açıklama, Enter → yeni arama. Bitince <b>Excel oluştur</b>.</div></div>`}
  </div>`;
}
