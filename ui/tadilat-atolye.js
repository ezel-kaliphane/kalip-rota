/* ==================== ANALİZ → TADİLAT ATÖLYE (08.12.2026, kullanıcı isteği, yalnız adminler) ====================
   "Bugün, dün, son 1 hafta, aylık: tadilat makineleri kaç dakika aktif çalışmış, kaç adet tadilat yapılmış, hangi
   parçaya, kim yapmış, saat kaçta başlamış / bitirmiş, işi kim kaçta açmış, başlaması için kaç dakika beklemiş, toplam
   işlem süresi. Toplam tadilat, toplam süre (tadilat + sıra bekleme), toplam tadilat süresi, toplam bekleme süresi —
   açılıp kapanır, altında en çok bekleyen, en hızlı çözülen gibi detaylar."
   Tanımlar (iş = bir tadilat talebi):
   · Sıra bekleme  = ilk operasyonun başlaması − talebin açılması (başlamadıysa: şimdi − açılış, "bekliyor").
   · Tadilat süresi = operasyonların NET çalışma süresi (duruşlar, Gün Sonu ve Planlı Mola düşülür — Analiz'in diğer ekranlarıyla aynı
     hesap: entryNetAraliklar). Kaç operasyon olursa olsun toplanır.
   · Toplam süre   = bitiş − açılış (bitmediyse şimdi − açılış). Sıra bekleme + tadilat süresi + operasyonlar arası ara.
   · Döneme giren iş: dönem içinde açılan ya da dönem içinde makinede çalışılan. Makine dakikası döneme kırpılır.
   · Başlat ile Bitir'e 1 dakikadan kısa arayla basılmış işler (süre kaydı yok) ayrıca sayılır. */
let taDonem = 'bugun', taAtolye = 'tadilat', taAcik = null, taIsSayfa = 1;
/* Makine düğmeleri (08.12.2026, kullanıcı: "makine makine seçebilsin, filtreye koyma buton koy — şu makine bugün tadilat
   yaptı mı yapmadı mı"). İlk sürüm tadilatı YAPAN atölye makinelerini (UT04/UT05) koymuştu; kullanıcı düzeltti: "bizim
   makineler olmayacak, olması gereken üretim makineleri yani talep edilen makine". Düğmeler = bu atölyeye tadilat talebi
   açılmış bütün üretim makineleri (talepMakine, B26, V6…); üstünde dönemdeki iş sayısı, yoksa "yok" ve soluk.
   Seçilince tüm ekran o makinenin talepleri olur. Kod büyük harfe çevrilir ("b26" = B26). */
let taMakine = null;
function taKod(m){ return String(m || '').trim().toUpperCase(); }
function taSetMakine(k){ taMakine = taMakine === k ? null : k; taIsSayfa = 1; render(); }
let _taMakListe = null;
function taMakineListesi(atolye){
  if(_taMakListe && _taMakListe.src === tadilatlar && _taMakListe.atolye === atolye) return _taMakListe.l;
  const s = new Set();
  tadilatArray().forEach(t => {
    if(t.testKaydi || (atolye !== 'tumu' && (t.atolye || 'imalat') !== atolye)) return;
    const k = taKod(t.talepMakine); if(k) s.add(k);
  });
  const l = [...s].sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
  _taMakListe = { src: tadilatlar, atolye, l };
  return l;
}
/* PERFORMANS (08.12.2026, kullanıcı: "çok kasıyor, diğer ekranlardaki gibi"). Ekran Firebase'den ayrıca bir şey
   ÇEKMİYOR — tadilatlar zaten uygulamanın önbellekli dinleyicisinden geliyor (onbellekliDinle). Kasma hesaptandı:
   her render'da (başka makinede tek bir kayıt değişince de) 1 300 tadilat baştan özetleniyordu. Artık Analiz'in
   ortak önbelleği (agVeri) gibi: sonuç dönem|atölye|makine|dakika + tadilatlar referansına göre saklanır; tadilat
   özeti de kayıt başına dakikada bir kez çıkarılır. */
let _taVeriOnb = [];
const _taOzetOnb = new WeakMap();
function taOzet(t, simdi){
  const dk = Math.floor(simdi / 60000), c = _taOzetOnb.get(t);
  if(c && c.dk === dk) return c.o;
  const o = taIsOzeti(t, simdi);
  _taOzetOnb.set(t, { dk, o });
  return o;
}
function taVeriOnb(donem, atolye, makineKodu){
  const simdi = Date.now(), k = donem + '|' + atolye + '|' + (makineKodu || '') + '|' + Math.floor(simdi / 60000);
  const c = _taVeriOnb.find(x => x.k === k && x.src === tadilatlar);
  if(c) return c.d;
  const d = taVeri(donem, atolye, simdi, makineKodu);
  _taVeriOnb = [{ k, src: tadilatlar, d }, ..._taVeriOnb].slice(0, 6);
  return d;
}
const TA_SAYFA = 30;
const TA_DONEMLER = [['bugun', 'Bugün'], ['dun', 'Dün'], ['hafta', 'Son 1 hafta'], ['ay', 'Son 1 ay']];
function taSetDonem(k){ taDonem = k; taIsSayfa = 1; render(); }
function taSetAtolye(k){ taAtolye = k; taMakine = null; taIsSayfa = 1; render(); }
function taToggle(k){ taAcik = taAcik === k ? null : k; render(); }
function taPencere(k, simdi){
  const n = new Date(simdi || Date.now()); n.setHours(0, 0, 0, 0);
  const g = 864e5, bugun = n.getTime(), yarin = bugun + g;
  if(k === 'dun') return [bugun - g, bugun];
  if(k === 'hafta') return [bugun - 6 * g, yarin];
  if(k === 'ay') return [bugun - 29 * g, yarin];
  return [bugun, yarin];
}
function taSure(ms){
  const m = Math.max(0, Math.round((ms || 0) / 60000));
  if(m < 60) return m + ' dk';
  if(m < 1440) return Math.floor(m / 60) + ' sa' + (m % 60 ? ' ' + (m % 60) + ' dk' : '');
  const sa = Math.round(m / 60);
  return Math.floor(sa / 24) + ' gün' + (sa % 24 ? ' ' + (sa % 24) + ' sa' : '');
}
function taSaat(ts){ return ts ? new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—'; }
function taGunSaat(ts, d0){
  if(!ts) return '—';
  const ayniGun = d0 != null && dateKey(ts) === dateKey(d0) && taDonem !== 'hafta' && taDonem !== 'ay';
  return ayniGun ? taSaat(ts) : new Date(ts).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
/* Bir operasyonu Analiz'in süre fonksiyonlarına uyan kayda çevirir */
function taOpKaydi(t, o){
  return { id: 'ta_' + t.id + '_' + o.id, makine: makineEtiketi(o.makine), startTs: o.baslamaTs, endTs: o.bitisTs || null,
    status: o.status === 'tamamlandi' ? 'tamamlandi' : (o.status === 'duruş' ? 'duruş' : 'devam'),
    duruşToplamMs: o.duruşToplamMs || 0, excludedMs: o.excludedMs || 0, duruşTs: o.duruşTs || null,
    durusLog: o.durusLog || null, excludedLog: o.excludedLog || null, operatorUsername: o.operatorUsername, operatorName: o.operatorName };
}
/* Bir talebin özeti (saf — tadilat kaydı + şimdi) */
function taIsOzeti(t, simdi){
  simdi = simdi || Date.now();
  const ops = tadilatOperasyonlarArray(t).filter(o => o.baslamaTs);
  const bitti = tadilatTamamlandiMi(t);
  const ilk = ops.length ? Math.min(...ops.map(o => o.baslamaTs)) : null;
  const sonBitis = ops.length ? Math.max(...ops.map(o => o.bitisTs || 0)) : 0;
  const bitis = bitti ? (sonBitis || null) : null;
  const acilis = Number(t.olusturmaTs) || ilk || simdi;
  const kayitlar = ops.map(o => taOpKaydi(t, o));
  const islemMs = kayitlar.reduce((s, e) => s + araliklarToplam(entryNetAraliklar(e, 0, Infinity)), 0);
  const beklemeMs = Math.max(0, (ilk || simdi) - acilis);
  const toplamMs = Math.max(0, (bitis || simdi) - acilis);
  const anlik = ops.length > 0 && ops.every(o => o.bitisTs && o.bitisTs - o.baslamaTs < 60000);
  return { t, ops, kayitlar, bitti, basladi: !!ilk, ilk, bitis, acilis, islemMs, beklemeMs, toplamMs, anlik,
    araMs: bitis ? Math.max(0, toplamMs - beklemeMs - islemMs) : 0,
    adet: Math.round(Number(t.adet) || 0),
    parca: [t.uKodu, t.kisaAciklama].filter(Boolean).join(' · ') || '—',
    mamul: typeof uKoduMalzemeAdi === 'function' ? uKoduMalzemeAdi(t.uKodu) : '',
    makineler: [...new Set(ops.map(o => makineEtiketi(o.makine).split(' · ')[0]).filter(Boolean))],
    yapanlar: [...new Set(ops.map(o => o.operatorName || o.operatorUsername).filter(Boolean))],
    acan: t.olusturanName || t.olusturanUsername || '—' };
}
function taVeri(donem, atolye, simdi, makineKodu){
  const [d0, d1] = taPencere(donem, simdi);
  const isler = [], makine = {};
  simdi = simdi || Date.now();
  tadilatArray().forEach(t => {
    if(t.testKaydi) return;
    if(atolye !== 'tumu' && (t.atolye || 'imalat') !== atolye) return;
    if(makineKodu && taKod(t.talepMakine) !== makineKodu) return;
    const o = taOzet(t, simdi);
    const acildi = o.acilis >= d0 && o.acilis < d1;
    const calisildi = o.kayitlar.some(e => e.startTs < d1 && entryGercekBitis(e) > d0);
    if(!acildi && !calisildi) return;
    isler.push(o);
    o.kayitlar.forEach(e => {
      const net = araliklarToplam(entryNetAraliklar(e, d0, d1));
      if(!(e.startTs < d1 && entryGercekBitis(e) > d0)) return;
      const k = e.makine || '—', m = makine[k] || (makine[k] = { makine: k, netMs: 0, isler: new Set(), adet: 0, kisiler: new Set(), opSay: 0 });
      m.netMs += net; m.opSay++; if(!m.isler.has(t.id)){ m.isler.add(t.id); m.adet += o.adet; }
      if(e.operatorName || e.operatorUsername) m.kisiler.add(e.operatorName || e.operatorUsername);
    });
  });
  isler.sort((a, b) => b.acilis - a.acilis);
  const bitenler = isler.filter(x => x.bitti && (x.bitis >= d0 && x.bitis < d1));
  const sureli = isler.filter(x => x.basladi && !x.anlik);
  return { d0, d1, isler, bitenler,
    makineler: Object.values(makine).sort((a, b) => b.netMs - a.netMs),
    toplamAdet: isler.reduce((s, x) => s + x.adet, 0),
    islemMs: isler.reduce((s, x) => s + x.islemMs, 0),
    beklemeMs: isler.reduce((s, x) => s + x.beklemeMs, 0),
    toplamMs: isler.reduce((s, x) => s + x.toplamMs, 0),
    bekleyen: isler.filter(x => !x.basladi), devam: isler.filter(x => x.basladi && !x.bitti),
    anlik: isler.filter(x => x.anlik), sureli };
}
function taOrt(l, f){ return l.length ? l.reduce((s, x) => s + f(x), 0) / l.length : 0; }

function taIsSatiri(x, d0, sira){
  const durum = !x.basladi ? ['var(--warn)', 'BEKLİYOR'] : !x.bitti ? ['var(--accent)', 'DEVAM'] : ['var(--success)', 'BİTTİ'];
  return `<tr class="${x.anlik ? 'ta-anlik' : ''}">
    ${sira != null ? `<td class="mono st-soluk">${sira}</td>` : ''}
    <td><div class="st-ad mono">${esc(x.parca)}</div><div class="st-alt">${esc(x.mamul || x.t.aciklama || '')}</div></td>
    <td class="st-sag mono">${x.adet || '—'}</td>
    <td class="mono">${esc(taKod(x.t.talepMakine) || '—')}</td>
    <td><div>${esc(x.acan)}</div><div class="st-alt mono">${taGunSaat(x.acilis, d0)}</div></td>
    <td class="st-sag mono"><b style="color:${x.beklemeMs > 4 * 36e5 ? 'var(--danger)' : x.beklemeMs > 36e5 ? 'var(--warn)' : 'inherit'}">${taSure(x.beklemeMs)}</b></td>
    <td class="mono">${x.basladi ? taGunSaat(x.ilk, d0) : '—'}</td>
    <td class="mono">${x.bitis ? taGunSaat(x.bitis, d0) : '—'}</td>
    <td class="st-sag mono">${x.basladi ? (x.anlik ? '<span title="Başlat ile Bitir 1 dakikadan kısa arayla basılmış — süre kaydı yok">&lt;1 dk ⚠</span>' : taSure(x.islemMs)) : '—'}</td>
    <td class="st-sag mono">${taSure(x.toplamMs)}</td>
    <td>${esc(x.makineler.join(', ') || '—')}</td>
    <td>${esc(x.yapanlar.join(', ') || '—')}</td>
    <td><span class="matrix-tag" style="--sb:${durum[0]}">${durum[1]}</span></td>
  </tr>`;
}
function taIsTablosu(l, d0, sirali){
  if(!l.length) return `<div class="st-soluk" style="font-size:12.5px;padding:10px 2px">Kayıt yok.</div>`;
  return `<div class="sg-table-wrap"><table class="ta-tablo"><thead><tr>
    ${sirali ? '<th>#</th>' : ''}<th>Parça</th><th class="st-sag">Adet</th><th>Talep mak.</th><th>Açan · saat</th><th class="st-sag">Sıra bekleme</th><th>Başladı</th><th>Bitti</th>
    <th class="st-sag">Tadilat süresi</th><th class="st-sag">Toplam süre</th><th>Yapan makine</th><th>Yapan</th><th>Durum</th>
  </tr></thead><tbody>${l.map((x, i) => taIsSatiri(x, d0, sirali ? i + 1 : null)).join('')}</tbody></table></div>`;
}

function renderAnalizTadilatAtolye(){
  const tumMak = taMakineListesi(taAtolye);
  if(taMakine && !tumMak.includes(taMakine)) taMakine = null;
  const hepsi = taVeriOnb(taDonem, taAtolye);
  const v = taMakine ? taVeriOnb(taDonem, taAtolye, taMakine) : hepsi, { d0 } = v;
  const makSay = {}; hepsi.isler.forEach(x => { const k = taKod(x.t.talepMakine); if(k) makSay[k] = (makSay[k] || 0) + 1; });
  const etiket = (TA_DONEMLER.find(d => d[0] === taDonem) || [])[1] || '';
  const sureli = v.sureli, bekleyenSirali = v.isler.slice().sort((a, b) => b.beklemeMs - a.beklemeMs);
  const enHizli = sureli.filter(x => x.bitti).slice().sort((a, b) => a.islemMs - b.islemMs);
  const enUzun = sureli.slice().sort((a, b) => b.islemMs - a.islemMs);
  const enUzunToplam = v.isler.slice().sort((a, b) => b.toplamMs - a.toplamMs);
  const basladi = v.isler.filter(x => x.basladi);

  const ust = `<div class="mba-tarih-cubuk" style="margin-bottom:12px">
    <div class="mba-hazir">${TA_DONEMLER.map(([k, l]) => `<button class="chip ${taDonem === k ? 'active' : ''}" onclick="taSetDonem('${k}')">${l}</button>`).join('')}</div>
    <div class="mba-hazir">${[['tadilat', 'Tadilat Atölye'], ['imalat', 'İmalat Atölye'], ['tumu', 'Tümü']].map(([k, l]) => `<button class="chip ${taAtolye === k ? 'active' : ''}" onclick="taSetAtolye('${k}')">${l}</button>`).join('')}
      <button class="btn-ghost mb-mini" onclick="taExcel()" ${v.isler.length ? '' : 'disabled'}>${ico('file', 12)} Excel</button></div>
  </div>
  ${tumMak.length ? `<div class="ta-mak-bas">Talep edilen makine <span class="st-soluk">· ${etiket.toLocaleLowerCase('tr-TR')} ${Object.keys(makSay).length} makineye tadilat</span></div>
  <div class="ta-makineler" role="group" aria-label="Talep edilen makine">
    <button class="ta-mak ${!taMakine ? 'secili' : ''}" onclick="taMakine=null; taIsSayfa=1; render()"><b>Tümü</b><span>${hepsi.isler.length} iş</span></button>
    ${tumMak.map(k => { const n = makSay[k] || 0; return `<button class="ta-mak ${taMakine === k ? 'secili' : ''} ${n ? '' : 'bos'}" onclick="taSetMakine('${escJs(k)}')" title="${n ? n + ' tadilat işi' : 'Bu dönemde tadilat yok'}"><b class="mono">${esc(k)}</b><span>${n ? n + ' iş' : 'yok'}</span></button>`; }).join('')}
  </div>` : ''}`;

  const yorum = taMakine ? agYorum([
    v.isler.length ? `<b>${esc(taMakine)}</b> için ${etiket.toLocaleLowerCase('tr-TR')} <b>${v.isler.length}</b> tadilat işi var (<b>${v.toplamAdet}</b> adet); <b>${v.bitenler.length}</b> tanesi bu dönemde bitti, <b>${v.devam.length}</b> tanesi yarım, <b>${v.bekleyen.length}</b> tanesi hiç başlamadı.`
      : `<b style="color:var(--text-muted)">${esc(taMakine)} için ${etiket.toLocaleLowerCase('tr-TR')} tadilat yok.</b>`,
    basladi.length ? `İşler başlamadan önce ortalama <b>${taSure(taOrt(basladi, x => x.beklemeMs))}</b> sırada bekledi; tadilat makinelerinde toplam <b>${taSure(v.makineler.reduce((s, m) => s + m.netMs, 0))}</b> çalışıldı.` : '',
    v.anlik.length ? `<span style="color:var(--warn)"><b>${v.anlik.length}</b> işte Başlat ile Bitir'e 1 dakikadan kısa arayla basılmış — süre kaydı yok.</span>` : ''
  ]) : agYorum([
    v.isler.length ? `${etiket} ${taAtolye === 'tumu' ? 'tüm atölyelerde' : taAtolye === 'tadilat' ? 'Tadilat Atölye\'de' : 'İmalat Atölye\'de'} <b>${v.isler.length}</b> tadilat işi var (<b>${v.toplamAdet}</b> adet); <b>${v.bitenler.length}</b> tanesi bu dönemde bitti, <b>${v.devam.length}</b> tanesi yarım, <b>${v.bekleyen.length}</b> tanesi hiç başlamadı.`
      : `${etiket} bu atölyede tadilat işi yok.`,
    basladi.length ? `İşler başlamadan önce ortalama <b>${taSure(taOrt(basladi, x => x.beklemeMs))}</b> sırada bekledi; makinelerde toplam <b>${taSure(v.makineler.reduce((s, m) => s + m.netMs, 0))}</b> aktif çalışıldı.` : '',
    v.anlik.length ? `<span style="color:var(--warn)"><b>${v.anlik.length}</b> işte Başlat ile Bitir'e 1 dakikadan kısa arayla basılmış — bu işlerin tadilat süresi kayıtlı değil, ortalamalara katılmadı.</span>` : ''
  ]);

  const kart = (k, n, l, alt, renk) => `<button type="button" class="ta-kart ${taAcik === k ? 'acik' : ''}" onclick="taToggle('${k}')" aria-expanded="${taAcik === k}">
    <div class="ta-kart-n mono" style="${renk ? 'color:' + renk : ''}">${n}</div><div class="ta-kart-l">${l}</div><div class="ta-kart-alt">${alt}</div>
    <span class="ta-kart-ok">${ico(taAcik === k ? 'chevronUp' : 'chevronDown', 14)}</span></button>`;
  const kartlar = `<div class="ta-kartlar">
    ${kart('adet', v.isler.length, 'Toplam tadilat', `${v.toplamAdet} adet · ${v.bitenler.length} bitti`)}
    ${kart('toplam', taSure(v.toplamMs), 'Toplam süre', 'sıra bekleme + tadilat')}
    ${kart('islem', taSure(v.islemMs), 'Toplam tadilat süresi', `iş başına ort. ${taSure(taOrt(sureli, x => x.islemMs))}`, 'var(--success)')}
    ${kart('bekleme', taSure(v.beklemeMs), 'Toplam bekleme süresi', `iş başına ort. ${taSure(taOrt(v.isler, x => x.beklemeMs))}`, 'var(--warn)')}
  </div>`;

  const sayac = (baslik, l) => { const m = {}; l.forEach(x => { m[x] = (m[x] || 0) + 1; }); const s = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8);
    return `<div class="ta-mini"><div class="ta-mini-b">${baslik}</div>${s.length ? s.map(([a, n]) => `<div class="ta-mini-s"><span>${esc(a)}</span><b class="mono">${n}</b></div>`).join('') : '<div class="st-soluk">—</div>'}</div>`; };
  let detay = '';
  if(taAcik === 'adet') detay = `<div class="ta-detay-grid">
      ${sayac('Talep eden', v.isler.map(x => x.t.talepEdenKisi || '—'))}
      ${sayac('İşi açan', v.isler.map(x => x.acan))}
      ${sayac('Bölüm', v.isler.map(x => x.t.bolum || '—'))}
      ${sayac('Talep makinesi', v.isler.map(x => x.t.talepMakine || '—'))}
    </div>
    <div class="ta-alt-b">En çok adetli işler</div>${taIsTablosu(v.isler.slice().sort((a, b) => b.adet - a.adet).slice(0, 10), d0, true)}`;
  else if(taAcik === 'toplam') detay = `<div class="ta-alt-b">En uzun süren işler (açılıştan bitişe)</div>${taIsTablosu(enUzunToplam.slice(0, 10), d0, true)}`;
  else if(taAcik === 'islem') detay = `<div class="ta-alt-b">En hızlı çözülenler <span class="st-soluk">(bitmiş, süresi kayıtlı)</span></div>${taIsTablosu(enHizli.slice(0, 10), d0, true)}
    <div class="ta-alt-b">En uzun tadilat süreli işler</div>${taIsTablosu(enUzun.slice(0, 10), d0, true)}
    ${v.anlik.length ? `<div class="ta-alt-b" style="color:var(--warn)">Süre kaydı olmayanlar (Başlat–Bitir &lt;1 dk) · ${v.anlik.length}</div>${taIsTablosu(v.anlik, d0, false)}` : ''}`;
  else if(taAcik === 'bekleme') detay = `<div class="ta-alt-b">En çok bekleyenler</div>${taIsTablosu(bekleyenSirali.slice(0, 10), d0, true)}
    ${v.bekleyen.length ? `<div class="ta-alt-b" style="color:var(--warn)">Hâlâ başlamamış işler · ${v.bekleyen.length}</div>${taIsTablosu(v.bekleyen.slice().sort((a, b) => b.beklemeMs - a.beklemeMs), d0, false)}` : ''}`;

  const makTablo = v.makineler.length ? `<div class="sg-table-wrap"><table><thead><tr><th>Makine</th><th class="st-sag">Aktif çalışma</th><th class="st-sag">İş</th><th class="st-sag">Adet</th><th>Yapan</th></tr></thead><tbody>
    ${v.makineler.map(m => `<tr><td class="mono"><b>${esc(m.makine)}</b></td><td class="st-sag mono">${Math.round(m.netMs / 60000)} dk <span class="st-soluk">(${taSure(m.netMs)})</span></td>
      <td class="st-sag mono">${m.isler.size}</td><td class="st-sag mono">${m.adet}</td><td>${esc([...m.kisiler].join(', '))}</td></tr>`).join('')}
  </tbody></table></div>` : `<div class="st-soluk" style="font-size:12.5px">Bu dönemde makinede tadilat çalışılmadı.</div>`;

  const sayfaSon = taIsSayfa * TA_SAYFA, gorunen = v.isler.slice(0, sayfaSon);
  return `<div class="ta-wrap">
    ${ust}${yorum}${kartlar}
    ${detay ? `<div class="analiz-chart-box ta-detay">${detay}</div>` : ''}
    <div class="analiz-chart-box" style="margin-top:14px"><div class="ta-bas">Tadilat makineleri <span class="st-soluk">· işi yapan ${v.makineler.length} makine · aktif çalışma döneme göre</span></div>${makTablo}</div>
    <div class="analiz-chart-box" style="margin-top:14px"><div class="ta-bas">Tüm tadilat işleri <span class="st-soluk">· ${v.isler.length} iş · en son açılan üstte</span></div>
      ${taIsTablosu(gorunen, d0, false)}
      ${v.isler.length > sayfaSon ? `<button class="btn-ghost" style="width:auto;padding:7px 14px;margin-top:10px" onclick="taIsSayfa++; render()">Devamını göster (${v.isler.length - sayfaSon} iş daha)</button>` : ''}
    </div>
  </div>`;
}
async function taExcel(){
  if(!(await ensureXLSX())) return;
  const v = taVeriOnb(taDonem, taAtolye, taMakine), dk = ms => Math.round((ms || 0) / 60000), t = ts => ts ? fmtDT(ts) : '';
  const isler = [['Parça / U kodu', 'Kısa açıklama', 'Malzeme', 'Adet', 'Atölye', 'Bölüm', 'Talep eden', 'Talep makinesi', 'Açan', 'Açılış',
    'Sıra bekleme (dk)', 'Başladı', 'Bitti', 'Tadilat süresi (dk)', 'Toplam süre (dk)', 'Makine', 'Yapan', 'Durum', 'Not']]
    .concat(v.isler.map(x => [x.t.uKodu || '', x.t.kisaAciklama || '', x.mamul || '', x.adet, x.t.atolye || 'imalat', x.t.bolum || '', x.t.talepEdenKisi || '', x.t.talepMakine || '',
      x.acan, t(x.acilis), dk(x.beklemeMs), t(x.ilk), t(x.bitis), x.anlik ? '' : dk(x.islemMs), dk(x.toplamMs), x.makineler.join(', '), x.yapanlar.join(', '),
      !x.basladi ? 'Bekliyor' : !x.bitti ? 'Devam' : 'Bitti', x.anlik ? 'Başlat–Bitir <1 dk, süre kaydı yok' : '']));
  const mak = [['Makine', 'Aktif çalışma (dk)', 'İş', 'Adet', 'Yapan']].concat(v.makineler.map(m => [m.makine, dk(m.netMs), m.isler.size, m.adet, [...m.kisiler].join(', ')]));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(isler), 'Tadilat işleri');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mak), 'Makineler');
  XLSX.writeFile(wb, `tadilat_atolye_${taMakine ? taMakine + '_' : ''}${taDonem}_${dateKey(Date.now())}.xlsx`);
}
