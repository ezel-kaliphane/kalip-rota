/* ==================== BEKLEME VE DARBOĞAZ (22.12.2026) ====================
   Raporlar makinenin ve operatörün ne kadar ÇALIŞTIĞINI gösteriyordu, işin neden geç bittiğini değil.
   Biten iş emirlerinde ilk operasyonun başından bitişe kadar geçen süre üçe ayrılır:
     operasyonda = en az bir (fason olmayan) kayıt açık; fasonda = yalnız fason kaydı açık;
     bekleme     = hiçbir kayıt açık değil → sıradaki operasyonun makinesine yazılır.
   Üst üste binen kayıtlar (zarf + elmas, partiler) bir kez sayılır. Süre TAKVİM günüdür: gece ve hafta sonu
   dahil — "İş emri süresi" kartıyla aynı ölçü. Kaydın kendi duruşu bekleme değil, operasyondadır (Duruş bölümü).
   Termin tarihi yok; CANIAS'tan gelince "geç kalan" buraya eklenecek. */
let bkMakine = null;
function bkMakineSec(k){ bkMakine = bkMakine===k ? null : k; render(); if(bkMakine) rtKaydir('bk-liste'); }

function bkIsOzeti(e){
  const ops = usOps(e).filter(o=>o.startTs).slice().sort((a,b)=>a.startTs-b.startTs);
  const ar = o => [o.startTs, Math.min(entryGercekBitis(o), e.endTs)];
  const hepsi = araliklariBirlestir(ops.map(ar)), ic = araliklariBirlestir(ops.filter(o=>!isFasonMachine(o.makine)).map(ar));
  const beklemeler = []; let son = null, sonOp = null;
  ops.forEach(o=>{
    const [b, s] = ar(o);
    if(son!=null && b>son) beklemeler.push({ e, once: usMakine(sonOp), makine: usMakine(o)||'—', bas: son, bit: b, ms: b-son });
    if(son==null || s>son){ son = s; sonOp = o; }
  });
  const islem = araliklarToplam(ic);
  return { toplamMs: Math.max(0, e.endTs-usIlk(e)), islemMs: islem, fasonMs: araliklarToplam(hepsi)-islem,
    beklemeMs: beklemeler.reduce((t,x)=>t+x.ms,0), beklemeler };
}
/* Tek kayıtlı iş emrinde iki operasyon arası yoktur — hesaba girmez */
function bkOzet(liste){
  const L = liste.filter(e=>usOps(e).length>1).map(bkIsOzeti);
  const top = k => L.reduce((t,x)=>t+x[k],0), toplam = top('toplamMs');
  const m = {};
  L.forEach(x=>x.beklemeler.forEach(b=>(m[b.makine] ||= []).push(b)));
  return { isEmri: L.length, toplamMs: toplam, islemMs: top('islemMs'), fasonMs: top('fasonMs'), beklemeMs: top('beklemeMs'),
    pay: toplam>0 ? top('beklemeMs')/toplam*100 : null,
    ortaToplam: rtMedyan(L.map(x=>x.toplamMs)), ortaBekleme: rtMedyan(L.map(x=>x.beklemeMs)),
    makineler: Object.entries(m).map(([kod,l])=>({ kod, l: l.sort((a,b)=>b.ms-a.ms), sayi: l.length, isEmri: new Set(l.map(b=>b.e.id)).size,
      ms: l.reduce((t,b)=>t+b.ms,0), orta: rtMedyan(l.map(b=>b.ms)) })).sort((a,b)=>b.ms-a.ms) };
}
function bkSure(ms){ return ms==null ? '—' : rtDk(ms/60000); }

function analizBeklemeHtml(){
  const a = rtAralik(), on = rtOncekiAralik(a), onAd = rtOncekiAd(a,on);
  const o = bkOzet(usBitenler(a.bas, a.son)), oOn = bkOzet(usBitenler(on.bas, on.son));
  const bas = agBolumBas('ag-bekleme','Bekleme ve darboğaz','biten iş emirleri, iki operasyon arasında geçen zaman');
  if(!o.isEmri) return bas + agYorum(['Bu dönemde birden çok operasyonla biten iş emri yok.']);
  const simdi = {};
  bekleyenSonrakiOperasyonlar().forEach(e=>{ const k = String(e.sonrakiMakine).split(' · ')[0]; simdi[k] = (simdi[k]||0)+1; });
  const ilk = o.makineler[0], sirali = o.makineler.slice(0,12);
  const kalabalik = Object.entries(simdi).filter(([k])=>k!=='Belirsiz').sort((x,y)=>y[1]-x[1])[0];
  const oran = ms => o.toplamMs>0 ? ms/o.toplamMs*100 : 0;
  if(bkMakine && !o.makineler.some(m=>m.kod===bkMakine)) bkMakine = null;
  const sec = o.makineler.find(m=>m.kod===bkMakine), SINIR = 50;
  const cumleler = [
    `Biten iş emirleri genelde <b>${bkSure(o.ortaToplam)}</b> sürdü; bunun <b>${bkSure(o.ortaBekleme)}</b> kadarı iki operasyon arasında beklemeydi.`,
    ilk ? `En çok <b>${esc(ilk.kod)}</b> önünde beklendi: ${rtFmt(ilk.isEmri)} iş emri, her bekleyiş genelde ${bkSure(ilk.orta)}.` : '',
    kalabalik ? `Şu an en kalabalık sıra <b>${esc(kalabalik[0])}</b> önünde: ${rtFmt(kalabalik[1])} iş.` : '',
  ];
  return `${bas}
  ${agYorum(cumleler)}
  <div class="rt-kpiler">
    ${rtKpi('Bekleme payı', agYuzde(o.pay), oOn.isEmri ? rtFark(o.pay, oOn.pay, { iyi:'azalis', onAd, puan:true, bicim:agYuzde }) : '', 'toplam sürenin beklemede geçen kısmı')}
    ${rtKpi('Operasyonda', agYuzde(oran(o.islemMs)), '', 'kaydın açık olduğu süre, duruşlar dahil')}
    ${rtKpi('Fasonda', agYuzde(oran(o.fasonMs)), '', 'dışarıda geçen süre')}
  </div>
  <div class="rt-kutu">
    <div class="rt-kutu-bas"><h4>Hangi makinenin önünde beklendi</h4><span>satıra dokununca bekleyen işler açılır</span></div>
    ${sirali.length ? `<table class="rt-tablo"><thead><tr><th>Makine</th><th class="r">İş emri</th><th class="r">Bir bekleyiş (ortanca)</th><th class="r rt-dar-gizle">Beklemedeki payı</th><th class="r" title="Bugün sıradaki makinesi bu olan işler; dönemden bağımsız">Şu an sırada</th></tr></thead><tbody>
      ${sirali.map(m=>`<tr class="${m.kod===bkMakine?'secili':''}" onclick="bkMakineSec('${escJs(m.kod)}')"><td class="mono">${esc(m.kod)}</td><td class="r mono">${rtFmt(m.isEmri)}</td><td class="r mono">${bkSure(m.orta)}</td><td class="r mono rt-dar-gizle">${agYuzde(m.ms/o.beklemeMs*100)}</td><td class="r mono">${simdi[m.kod]||'—'}</td></tr>`).join('')}
    </tbody></table>` : `<div class="rt-bos">Operasyonlar arasında bekleme yok.</div>`}
    <div class="rt-dip">Süreler takvim günüdür; gece ve hafta sonu dahil.${o.makineler.length>sirali.length?` +${o.makineler.length-sirali.length} makine daha var.`:''}</div>
  </div>
  ${sec ? `<div class="rt-kutu rt-liste" id="bk-liste" style="margin-top:12px">
    <div class="rt-liste-bas"><div><h4>${esc(sec.kod)} önünde bekleyen işler</h4><span>en uzun bekleyen üstte · ${rtFmt(sec.sayi)} bekleyiş${sec.sayi>SINIR?`, ilk ${SINIR} gösteriliyor`:''}</span></div>
      <button type="button" class="btn-ghost" style="width:auto;padding:7px 12px" onclick="bkMakineSec('${escJs(sec.kod)}')">${ico('x',13)} Kapat</button></div>
    <div class="table-wrap"><table class="rt-tablo rt-tablo-liste"><thead><tr><th>İş emri</th><th>Mamul</th><th>Önceki makine</th><th>Önceki bitti</th><th>${esc(sec.kod)} başladı</th><th class="r">Bekleme</th></tr></thead><tbody>
      ${sec.l.slice(0,SINIR).map(b=>`<tr class="rt-tablo-sabit"><td><div class="mono">${esc(b.e.talepNo||'—')}</div><div class="mono rt-silik">${esc(usTabanKod(b.e.isEmriNo))}</div></td>
        <td class="rt-kes" style="max-width:260px" title="${esc(usMamulAdi(b.e))}">${esc(usMamulAdi(b.e)||'—')}</td><td class="mono">${esc(b.once||'—')}</td>
        <td class="mono" style="white-space:nowrap">${fmtDT(b.bas)}</td><td class="mono" style="white-space:nowrap">${fmtDT(b.bit)}</td><td class="r mono">${bkSure(b.ms)}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}`;
}
