/* ===================== OPERASYON İŞLEMLERİ ===================== */
function myActiveEntries(){
  if(!session || session.isAdmin) return [];
  return entriesArray().filter(e => e.operatorUsername===session.username && (e.status==='devam'||e.status==='duruş')).sort((a,b)=>a.startTs-b.startTs);
}
function getAllowedMachines(){
  if(!session || session.isAdmin) return allMachines().map(m=>`${m.code} · ${m.name}`);
  const op = STATE.operators[session.username] || {};
  const allowedCodes = op.allowedMachines ? Object.keys(op.allowedMachines).filter(k=>op.allowedMachines[k]) : allMachineCodes();
  return allMachines().filter(m=>allowedCodes.includes(m.code)).map(m=>`${m.code} · ${m.name}`);
}
// Bir iş emrinin (isEmriNo) ENCİ SON kaydı (startTs'e göre) — o iş emrinin şu an rotada
// hangi adımda olduğunu anlamak için kullanılıyor. Bu kayıt "tamamlandi" ve sonrakiMakine
// işaretliyse o iş emri hâlâ sonrakiMakine'de bekliyor demektir — başka biri o iş emri için
// (Press/FKK'da olsun ya da olmasın, AYNI isEmriNo ile) yeni bir kayıt açtığı an bu kayıt "en
// son" olmaktan çıkar, dolayısıyla bekleyen listesinden kendiliğinden düşer (biri fiilen gelip
// işi gerçekten aldı demektir — ayrı bir "işlendi" işaretlemeye gerek yok).
/* 26.10.2026 HATA (kullanıcı: "2609080005'i arıyorum, detayda 2609100004 çıkıyor"): son kayıt U KODUNA göre
   seçiliyordu — aynı mamulün (U kodu) iki iş emri varken yenisi eskisini kuyruktan GİZLİYORDU (o gün 29 iş emri,
   149 U kodunda birden çok iş emri). Anahtar artık iş emri: talep no + takip kodu (talep no'suz eski kayıtta
   yalnız takip kodu). */
function isEmriAnahtari(e){ const t = String((e && e.talepNo) || '').trim().toUpperCase(); return (t ? t + '|' : '') + ((e && e.isEmriNo) || ''); }
function bekleyenSonrakiOperasyonlar(){
  const sonKayitlar = {};
  entriesArray().forEach(e=>{
    if(!e.isEmriNo) return;
    const k = isEmriAnahtari(e);
    const mevcut = sonKayitlar[k];
    if(!mevcut || (e.startTs||0) > (mevcut.startTs||0)) sonKayitlar[k] = e;
  });
  return Object.values(sonKayitlar).filter(e => e.status==='tamamlandi' && e.sonrakiMakine);
}
// Press bir operasyon değil — _ZARF ve _ELMAS dalları orada fiziksel olarak birleşiyor (çakılıyor).
// Bu yüzden Press'e "teslim edilen" dalları TALEP NO'ya göre eşleştirip, ikisi de bitmiş mi (Preste
// bekliyor) yoksa sadece biri mi bitmiş (diğeri bekleniyor) görmemiz lazım — aynı incompleteBilesenBranches'ın
// kullandığı "done" tanımı (tamamlandi + sonOperasyon), o kontrolle tutarlı kalsın diye. Biri gelip
// Press'te o talep no için GERÇEK bir birleştirme (Tek Parça, bileşensiz) kaydı başlattığı an —
// tıpkı diğer makinelerdeki gibi, tamamen normal Başla/Bitir akışıyla — bu çift kuyruktan düşer.
function presBekleyenCiftleri(){
  const talepNoSet = new Set();
  entriesArray().forEach(e=>{
    const bilesen = bilesenOfCode(e.isEmriNo);
    if(!bilesen || !e.talepNo) return;
    const kod = String(e.sonrakiMakine||'').split(' · ')[0];
    if(e.status==='tamamlandi' && e.sonOperasyon && kod==='P01') talepNoSet.add(e.talepNo.trim().toUpperCase());
  });
  const dalDurumu = (talepNo, suf) => {
    const branchEntries = entriesArray().filter(e => (e.talepNo||'').trim().toUpperCase()===talepNo && bilesenOfCode(e.isEmriNo)===suf);
    if(branchEntries.length===0) return null;
    const last = branchEntries.slice().sort((a,b)=>b.startTs-a.startTs)[0];
    return { last, hazir: last.status==='tamamlandi' && !!last.sonOperasyon };
  };
  const rows = [];
  talepNoSet.forEach(talepNo=>{
    const zarf = dalDurumu(talepNo, 'ZARF');
    const elmas = dalDurumu(talepNo, 'ELMAS');
    // Birleştirme (Tek Parça) işi dalların EN SON hareketinden SONRA başlamışsa artık kuyrukta
    // değildir — biri gerçekten gelip aldı demektir. Bu talep no bileşenlere ayrılmadan ÖNCEKİ
    // eski (tarihsel) bileşensiz kayıtlar burada SAYILMIYOR — yoksa yıllar önce aynı talep no'yla
    // açılmış alakasız bir eski kayıt, yeni bir birleştirme çifti hiç görünmeden kuyruktan düşerdi.
    const enSonDalTs = Math.max((zarf&&zarf.last.startTs)||0, (elmas&&elmas.last.startTs)||0);
    const birlesmeBaslamis = entriesArray().some(e => (e.talepNo||'').trim().toUpperCase()===talepNo && !bilesenOfCode(e.isEmriNo) && (e.startTs||0) > enSonDalTs);
    if(birlesmeBaslamis) return;
    const zarfHazir = !!(zarf && zarf.hazir), elmasHazir = !!(elmas && elmas.hazir);
    rows.push({ talepNo, zarf, elmas, zarfHazir, elmasHazir, ikisiDeHazir: zarfHazir && elmasHazir });
  });
  return rows.sort((a,b)=> (b.ikisiDeHazir?1:0)-(a.ikisiDeHazir?1:0) || a.talepNo.localeCompare(b.talepNo));
}
// İş Yoğunluğu'ndaki "iş emri no yazarak nerede olduğunu bul" araması. isEmriNo bazında
// gruplar (_ZARF/_ELMAS böylece kendiliğinden ayrı sonuç olur), her grubun EN SON kaydını
// (startTs'e göre) "şu anki durum" olarak, tüm kayıtlarını da kronolojik "nereden geçti"
// zinciri olarak döner. En fazla 25 sonuç — çok geniş bir sorguda ekran şişmesin diye.
function iyAramaSonuclari(sorgu){
  const q = String(sorgu||'').trim().toUpperCase();
  if(!q) return [];
  const byIsEmri = {};
  entriesArray().forEach(e=>{
    if(!e.isEmriNo) return;
    if(!e.isEmriNo.toUpperCase().includes(q) && !(e.talepNo||'').toUpperCase().includes(q)) return;
    (byIsEmri[isEmriAnahtari(e)] ||= []).push(e);
  });
  return Object.values(byIsEmri).map(list=>{
    const sorted = list.slice().sort((a,b)=>a.startTs-b.startTs), last = sorted[sorted.length-1];
    return { isEmriNo: last.isEmriNo, talepNo: last.talepNo||'', entries: sorted, last };
  }).sort((a,b)=> b.last.startTs - a.last.startTs).slice(0,25);
}
// Bir isEmriNo'nun TÜM kayıtları, kronolojik sırayla — "geçmiş" penceresinde hangi makinelerden
// geçtiğini, kimin işlediğini, ne zaman işlediğini göstermek için.
function iyGecmisIcinKayitlar(isEmriNo, talepNo){
  const t = String(talepNo||'').trim().toUpperCase();
  return entriesArray().filter(e=>e.isEmriNo===isEmriNo && (!t || String(e.talepNo||'').trim().toUpperCase()===t)).sort((a,b)=>a.startTs-b.startTs);
}
function openActiveDetail(id){ activeDetailId = id; render(); }
function closeActiveDetail(){ activeDetailId = null; setView('list'); }
// Girilen İş Talep No'yu gerçek takip koduna (U kodu + varsa bileşen eki) çevirir.
// Rota takibi (isEmriNo/tur/zincir hesapları) tarihten beri U kodu üzerinden çalıştığı için
// bunu koruyoruz; operatör sadece talep no giriyor, sistem arka planda U koduna çeviriyor.
// Bir talep no altında _ZARF/_ELMAS olarak ayrı ayrı işlenen dallardan hangileri henüz
// gerçekten bitmemiş (son operasyon işaretlenmemiş)? Ana/Tek Parça (birleştirme) işini
// başlatmadan önce bunu kontrol ediyoruz, çünkü shrink-fit birleşimi ancak her iki dal da
// gerçekten tamamlanınca mantıklı.
function incompleteBilesenBranches(talepNoRaw){
  const talepNo = String(talepNoRaw||'').trim().toUpperCase();
  if(!talepNo) return [];
  const out = [];
  ['ZARF','ELMAS'].forEach(suf=>{
    const branchEntries = entriesArray().filter(e => (e.talepNo||'').toUpperCase()===talepNo && bilesenOfCode(e.isEmriNo)===suf);
    if(branchEntries.length===0) return;
    const last = branchEntries.slice().sort((a,b)=>b.startTs-a.startTs)[0];
    const done = last.status==='tamamlandi' && !!last.sonOperasyon;
    if(!done){
      const durum = (last.status==='devam'||last.status==='duruş') ? 'aktif' : 'tamamlanmamış (son operasyon işaretlenmemiş)';
      out.push({ suf, durum });
    }
  });
  return out;
}
// Bazı makine + bileşen kombinasyonları rotanın KESİN son adımıdır — operatör "Son Operasyon"
// kutusunu işaretlemeyi unutsa bile (bkz. kullanıcı geri bildirimi, operatörler sık unutuyor)
// bu kombinasyonlarda rota otomatik kapanır: _ZARF/_ELMAS parçaları Pres'e teslim edildiğinde
// (birleştirmeden — Tek Parça'ya dönüşmeden — önceki son adım budur) ve bileşensiz (normal) iş
// emirleri Final Kalite Kontrol'e teslim edildiğinde. ÖNEMLİ: Press ve FKK birer operasyon
// DEĞİL — bu yüzden bu kural BAŞLA'da değil, sadece BİTİR → "Sıradaki Operasyon" seçiminde
// (confirmNextOp/finishGrup) uygulanıyor: operatör o an bitirdiği GERÇEK operasyonda "Sıradaki"
// olarak Press/FKK'yı seçince, işte o bitirdiği kayıt otomatik son operasyon oluyor. `makine`
// parametresi burada hem "sonraki makine" kodu olarak (asıl kullanım) hem teorik olarak mevcut
// makine kodu olarak gelebilir ama BAŞLA akışında KASITLI OLARAK ÇAĞRILMIYOR — biri Press/FKK'yı
// kendi ÇALIŞILAN MAKİNESİ olarak seçip yeni bir kayıt başlatırsa (ör. birleştirme/Tek Parça işi,
// ya da FKK'da fiilen kalite kontrol süresi takibi), bu normal, elle işaretlenen bir "Son
// Operasyon" kararı — otomatik zorlama YOK, çünkü orada olmak tek başına "rota bitti" anlamına
// gelmiyor, rotayı bitiren şey oraya "teslim edilmiş" olmasıydı.
function otomatikSonOperasyonMu(makine, bilesen){
  const kod = String(makine||'').split(' · ')[0];
  if((bilesen==='ZARF' || bilesen==='ELMAS') && kod==='P01') return true;
  if(!bilesen && kod==='FKK') return true;
  return false;
}
function resolveTrackingCode(talepNoRaw, bilesenSel){
  const talepNo = String(talepNoRaw||'').trim().toUpperCase();
  const info = getTalepInfo(talepNo);
  const uKodu = (info && info.malzemeKodu) ? info.malzemeKodu.trim().toUpperCase() : talepNo; // eşleşme yoksa talep no'yu kendisi takip kodu olsun
  const isEmriNo = uKodu + (bilesenSel ? BILESEN_SUFFIX[bilesenSel] : '');
  return { isEmriNo, talepNo };
}
function baslat(){
  const makine = (document.getElementById('nf-makine')?.value) || newForm.makine || '';
  /* 25.11.2026 ACİL: Malzeme Cinsi / Çap ve Boy artık çoğu zaman ekranda yok (hammadde seçilince sorulmuyor) —
     .value doğrudan okununca TypeError atıp BAŞLAT hiç çalışmıyordu. Kutu yoksa newForm'daki değer. */
  const malzemeCinsi = (document.getElementById('nf-malzeme-cinsi')?.value ?? newForm.malzemeCinsi ?? '').trim();
  const capBoy = (document.getElementById('nf-cap-boy')?.value ?? newForm.capBoy ?? '').trim();
  const not = (document.getElementById('nf-not')?.value ?? newForm.not ?? '').trim();
  const sonOperasyon = !!document.getElementById('nf-son-operasyon')?.checked;
  const canCoklu = !!(STATE.operators[session.username]||{}).cokluIsEmri;

  if(!getAllowedMachines().includes(makine)){ toast('Listeden geçerli bir makine seçin'); return; }

  if(canCoklu && newForm.cokluMode){
    // Çoklu İş Emri: aynı makinede, aynı anda birden fazla İş Emri No — her birinin kendi adediyle
    const items = newForm.cokluItems.map((it,i)=>{
      const raw = (document.getElementById('nf-coklu-isemri-'+i)?.value ?? it.isEmriNo ?? '').trim();
      const bilesen = document.getElementById('nf-coklu-bilesen-'+i)?.value ?? it.bilesen ?? '';
      return {
        talepNoRaw: raw,
        bilesen,
        adet: (document.getElementById('nf-coklu-adet-'+i)?.value ?? it.adet ?? '').trim(),
        kg: (document.getElementById('nf-coklu-kg-'+i)?.value ?? it.kg ?? '').trim(),
        stockItemId: document.getElementById('nf-coklu-stok-'+i)?.value ?? it.stockItemId ?? '',
        stockMiktar: (document.getElementById('nf-coklu-stok-miktar-'+i)?.value ?? it.stockMiktar ?? '').trim()
      };
    });
    if(items.length===0){ toast('En az bir İş Emri No girin'); return; }
    const seenPairs = new Set();
    for(const it of items){
      if(!it.talepNoRaw){ toast('Tüm İş Emri No alanlarını doldurun'); return; }
      if(!it.adet){ toast('Tüm Adet alanlarını doldurun'); return; }
      if(!/^\d+$/.test(it.adet)){ toast('Adet sadece rakam olmalı'); return; }
      if(!isEmriValid(it.talepNoRaw)){
        toast(`"${it.talepNoRaw}" bulunamadı, lütfen kodunuzu kontrol edin`); return;
      }
      // Aynı talep no + aynı bileşen ikinci kez eklenemez (ör. 2 kere "Tek Parça", 2 kere "_ZARF").
      // Farklı bileşenler (Zarf + Elmas gibi) aynı talep no ile birlikte açılabilir, o geçerli bir senaryo.
      const pairKey = it.talepNoRaw.trim().toUpperCase()+'::'+(it.bilesen||'TEK');
      if(seenPairs.has(pairKey)){
        const bilesenLabel = it.bilesen ? `${BILESEN_LABEL[it.bilesen]} (_${it.bilesen})` : 'Tek Parça';
        toast(`"${it.talepNoRaw}" için ${bilesenLabel} zaten listede — aynı talep no + aynı bileşen ikinci kez eklenemez.`); return;
      }
      seenPairs.add(pairKey);
      if(!it.bilesen){
        const incomplete = incompleteBilesenBranches(it.talepNoRaw);
        if(incomplete.length>0){
          const msg = incomplete.map(x=>`_${x.suf} (${BILESEN_LABEL[x.suf]}) operasyonu ${x.durum}`).join(' ve ');
          toast(`"${it.talepNoRaw}": Tamamlanmamış ${msg} — bu iş emrine (birleştirme) önce onlar bitmeden başlanamaz.`); return;
        }
      }
    }
    /* Fason ısıl işleme gönderim: doğrulamadan sonra paket bilgisi (tür, HRC, iş emri başına kg) — js/fason-isil.js */
    if(typeof fasonIsilGerekli==='function' && fasonIsilGerekli(makine, items.map(it=>{ const r = resolveTrackingCode(it.talepNoRaw, it.bilesen); return { talepNo: r.talepNo, isEmriNo: r.isEmriNo, adet: it.adet, kg: it.kg }; }), not)) return;
    /* Sırada acil iş varken başka işe başlanıyorsa sor (ui/acil.js — engel değil) */
    if(typeof acilBaslatOnayi==='function' && !acilBaslatOnayi(makine, items.map(it=>resolveTrackingCode(it.talepNoRaw, it.bilesen)))) return;
    /* İlk operasyonda hammadde seçilmemişse uyar (engel değil — 07.10.2026 kararı). Karbür dalı hariç. */
    if(stockEnabled() && stockConsumableOptions().length){
      const eksik = items.filter(it => {
        if(it.stockItemId || it.bilesen === 'ELMAS') return false;
        const r = resolveTrackingCode(it.talepNoRaw, it.bilesen);
        return isFirstOperationFor(r.isEmriNo, r.talepNo);
      });
      if(eksik.length && !confirm('İlk operasyon — hammadde seçilmedi: ' + eksik.map(it=>it.talepNoRaw).join(', ') + '\n\nHammadde kullanılmıyorsa Tamam ile başlat; kullanılıyorsa İptal deyip listeden seç.')) return;
    }
    /* Çubukta girilen 1 parçanın boyu → adet × boy + testere payı (kesimToplami, js/state.js) */
    const cokluMiktar = it => { const [sid, lid] = String(it.stockItemId||'').split('::'); const st = stockItems[sid];
      return (lid || (st && st.tur==='boy')) ? kesimToplami(it.stockMiktar, it.adet, it.stockItemId).toplam : (st && st.mode==='oto' ? Number(it.adet)||0 : Number(it.stockMiktar)||0); };
    if(stockEnabled() && !stoksuzTuketimOnay(items.filter(it=>{ if(!it.stockItemId || it.bilesen==='ELMAS') return false; const r = resolveTrackingCode(it.talepNoRaw, it.bilesen); return isFirstOperationFor(r.isEmriNo, r.talepNo); }).map(it=>{
      const [sid, lid] = it.stockItemId.split('::'); return { itemId: sid, lotId: lid||null, miktar: cokluMiktar(it), etiket: it.talepNoRaw };
    }))) return;
    const groupId = uid();
    items.forEach(it=>{
      const id = uid();
      const { isEmriNo, talepNo } = resolveTrackingCode(it.talepNoRaw, it.bilesen);
      const wasFirst = isFirstOperationFor(isEmriNo, talepNo);
      const entry = { isEmriNo, talepNo, makine, malzemeCinsi, capBoy, adet: it.adet, not, sonOperasyon, operatorUsername:session.username, operatorName:session.displayName, startedByUsername:session.username, startedByName:session.displayName, startTs:Date.now(), endTs:null, status:'devam', duruşToplamMs:0, excludedMs:0, groupId,
        ...(fasonGonderim && typeof fasonGonderimAlanlari==='function' ? fasonGonderimAlanlari(groupId, talepNo, isEmriNo) : {}) };
      const pendingParti = findPendingParti(isEmriNo);
      if(pendingParti){ entry.partiRootId = pendingParti.partiRootId; entry.parentEntryId = pendingParti.id; }
      DB.ref('entries/'+id).set(entry);
      if(stockEnabled() && wasFirst && it.stockItemId){
        const [selItemId, selLotId] = it.stockItemId.split('::');
        const stItem = stockItems[selItemId];
        const boyMu = !!(selLotId || (stItem && stItem.tur==='boy')), k = kesimToplami(it.stockMiktar, it.adet, selItemId);
        const miktar = cokluMiktar(it);
        if(miktar>0) consumeStock(selItemId, selLotId||null, miktar, boyMu ? { isEmriNo, talepNo, parcaBoy: k.parcaBoy, adet: k.adet, kesimPayi: k.kesimPayi } : { isEmriNo, talepNo, adet: it.adet });
      }
    });
    toast(`${items.length} iş emri birlikte başlatıldı`);
    fasonGonderim = null;
    newForm = { isEmriNo:'', bilesen:'', makine: (STATE.operators[session.username]||{}).defaultMachine || '', malzemeCinsi:'', capBoy:'', adet:'', not:'', sonOperasyon:false, stockItemId:'', stockMiktar:'', ekCubuklar:[], cokluMode:false, cokluItems:[{isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''},{isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''}] };
    activeGroupId = groupId;
    activeDetailId = null;
    view = 'list';
    render();
    return;
  }

  // Tekli mod (varsayılan)
  const isEmriNoRaw = (document.getElementById('nf-isemri')?.value ?? newForm.isEmriNo ?? '').trim();
  const bilesenSel = document.getElementById('nf-bilesen')?.value ?? newForm.bilesen ?? '';
  const adet = (document.getElementById('nf-adet')?.value ?? newForm.adet ?? '').trim();
  const allowMulti = !!(STATE.operators[session.username]||{}).multiJob;
  if(!allowMulti && myActiveEntries().length>0){ toast('Bu hesap aynı anda tek iş açabilir. Önce mevcut işi bitirmelisin.'); return; }
  if(!isEmriNoRaw){ toast('İş Emri No girin'); return; }
  if(!adet){ toast('Adet girin'); return; }
  if(!/^\d+$/.test(adet)){ toast('Adet sadece rakam olmalı'); return; }
  if(!isEmriValid(isEmriNoRaw)){
    toast('Bu iş emri bulunamadı, lütfen kodunuzu kontrol edin'); return;
  }
  if(!bilesenSel){
    const incomplete = incompleteBilesenBranches(isEmriNoRaw);
    if(incomplete.length>0){
      const msg = incomplete.map(x=>`_${x.suf} (${BILESEN_LABEL[x.suf]}) operasyonu ${x.durum}`).join(' ve ');
      toast(`Tamamlanmamış ${msg} — bu iş emrine (birleştirme) önce onlar bitmeden başlanamaz.`); return;
    }
  }
  const machineBusy = !isFasonMachine(makine) && !isParalelMachine(makine) && entriesArray().some(e => e.makine === makine && e.status === 'devam');
  if(machineBusy){ toast('Bu makinede zaten aktif bir iş var. Önce o iş bitirilmeli ya da duraklatılmalı.'); return; }
  const { isEmriNo, talepNo } = resolveTrackingCode(isEmriNoRaw, bilesenSel);
  if(typeof fasonIsilGerekli==='function' && fasonIsilGerekli(makine, [{ talepNo, isEmriNo, adet, kg: (document.getElementById('nf-fason-kg')?.value ?? newForm.fasonKg ?? '').trim() }], not)) return;
  if(typeof acilBaslatOnayi==='function' && !acilBaslatOnayi(makine, [{ talepNo, isEmriNo }])) return;
  const wasFirst = isFirstOperationFor(isEmriNo, talepNo);
  let stockItemIdSel = '', stockLotIdSel = null, stockMiktarSel = 0, stockKesim = null, stockParcalar = null;
  if(stockEnabled() && wasFirst){
    /* Telefonda form iki adımlı: hammadde 1. adımda seçiliyor, BAŞLAT 2. adımda — kutu artık DOM'da
       yok. Önceden burada boş okunuyor ve seçilen hammadde stoktan HİÇ düşülmüyordu (07.10.2026). */
    const rawVal = document.getElementById('nf-stok-item')?.value ?? newForm.stockItemId ?? '';
    if(rawVal){
      const [selItemId, selLotId] = rawVal.split('::');
      stockItemIdSel = selItemId; stockLotIdSel = selLotId||null;
      const stItem = stockItems[stockItemIdSel];
      const boyMu = !!(stItem && stItem.tur==='boy');   // stoksuz çubukta da kesilen boy elle girilir
      const isManual = stockLotIdSel || boyMu || (stItem && stItem.mode==='manuel');
      if(isManual){
        const girilen = document.getElementById('nf-stok-miktar')?.value ?? newForm.stockMiktar ?? 0;
        if(stockLotIdSel || boyMu){ stockKesim = kesimToplami(girilen, adet, stockItemIdSel); stockMiktarSel = stockKesim.toplam; }   // 1 parça boyu × adet + testere payı
        else stockMiktarSel = Number(girilen) || 0;
        if(stockMiktarSel<=0){ toast((stockLotIdSel || boyMu) ? '1 parçanın boyunu girin' : 'Kullanılan hammadde miktarını girin'); return; }
        /* Birden çok çubuktan kesim (07.12.2026) — her çubuk kendi adediyle ayrı düşülür */
        if(stockLotIdSel && (newForm.ekCubuklar || []).some(e => e && e.deger)){
          const d = cubukDagilimi(rawVal, newForm.ekCubuklar, adet);
          if(d.hata){ toast(d.hata); return; }
          if(d.satirlar.length > 1) stockParcalar = d.satirlar.map(s => { const [iid, lid] = s.deger.split('::'); const k = kesimToplami(girilen, s.adet, s.deger); return { itemId: iid, lotId: lid, miktar: k.toplam, k }; });
        }
        if(!stoksuzTuketimOnay([{ itemId: stockItemIdSel, lotId: stockLotIdSel, miktar: stockMiktarSel }])) return;
      } else {
        stockMiktarSel = Number(adet)||0;
      }
    } else if(bilesenSel !== 'ELMAS' && stockConsumableOptions().length
        && !confirm('İlk operasyon — hammadde seçilmedi.\n\nHammadde kullanılmıyorsa Tamam ile başlat; kullanılıyorsa İptal deyip listeden seç.')) return;
  }
  const id = uid();
  const entry = { isEmriNo, talepNo, makine, malzemeCinsi, capBoy, adet, not, sonOperasyon, operatorUsername:session.username, operatorName:session.displayName, startedByUsername:session.username, startedByName:session.displayName, startTs:Date.now(), endTs:null, status:'devam', duruşToplamMs:0, excludedMs:0 };
  const pendingParti = findPendingParti(isEmriNo);
  if(pendingParti){ entry.partiRootId = pendingParti.partiRootId; entry.parentEntryId = pendingParti.id; }
  /* Düzeltme (rework) işi — bkz. js/kalite.js; süresi kalitesizlik maliyeti, hatayı yapana atfedilir. */
  if(newForm.duzeltme && typeof kaliteDuzeltmeKaydi==='function'){
    const sel = document.getElementById('nf-duzeltme-ref');
    entry.duzeltme = kaliteDuzeltmeKaydi(sel ? sel.value : (newForm.duzeltmeRef||''));
  }
  if(fasonGonderim && typeof fasonGonderimAlanlari==='function') Object.assign(entry, fasonGonderimAlanlari(id, talepNo, isEmriNo));
  fasonGonderim = null;
  DB.ref('entries/'+id).set(entry);
  if(stockParcalar) stockParcalar.forEach(p => consumeStock(p.itemId, p.lotId, p.miktar, { isEmriNo, talepNo, parcaBoy: p.k.parcaBoy, adet: p.k.adet, kesimPayi: p.k.kesimPayi }));
  else if(stockItemIdSel && stockMiktarSel>0) consumeStock(stockItemIdSel, stockLotIdSel, stockMiktarSel, stockKesim ? { isEmriNo, talepNo, parcaBoy: stockKesim.parcaBoy, adet: stockKesim.adet, kesimPayi: stockKesim.kesimPayi } : { isEmriNo, talepNo, adet });
  toast(pendingParti ? `Operasyon başlatıldı — bekleyen ${pendingParti.adet} adetlik partiye bağlandı` : 'Operasyon başlatıldı');
  newForm = { isEmriNo:'', bilesen:'', makine: (STATE.operators[session.username]||{}).defaultMachine || '', malzemeCinsi:'', capBoy:'', adet:'', not:'', sonOperasyon:false, stockItemId:'', stockMiktar:'', ekCubuklar:[], cokluMode:false, cokluItems:[{isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''},{isEmriNo:'',bilesen:'',adet:'',stockItemId:'',stockMiktar:''}] };
  activeDetailId = id;
  view = 'list';
  render();
}
// Operatör "Bitir"e bastığında, bu son operasyon DEĞİLSE (rota burada kapanmıyorsa) önce
// "Sıradaki Operasyon" modalını açıp hangi makineye gideceğini soruyoruz — asıl bitirme
// (finishEntry) operatör bir makine seçip onaylayınca çalışır. Amaç: bir iş emrinin şu an
// hangi makinede/konumda beklediğini görüp makine bazlı iş yoğunluğunu çıkarabilmek.
function bitir(id){
  const e = STATE.entries[id] || {};
  if(kaliteMakinesiMi(e.makine)){ kaliteModalAc(id, null); return; } // Final Kalite Kontrol: önce sonuç
  if(typeof fasonIsilMakinesiMi==='function' && fasonIsilMakinesiMi(e.makine) && !e.fasonIsilTur && !fasonIsilGecildi.has(id) && fasonIsilModalAc(id, null)) return; // fason ısıl işlem: gönderimde girilmediyse önce tür
  if(!e.sonOperasyon){
    nextOpPendingId = id;
    nextOpPendingGroupId = null;
    nextOpMachineSel = (typeof nextOpRotaOnerisi === 'function' && nextOpRotaOnerisi()) || '';   // standart rotada sıradaki (öneri)
    render();
    return;
  }
  finishEntry(id, null);
}
// forceSonOperasyon: operatör "Sıradaki Operasyon" olarak Press (_ZARF/_ELMAS için) ya da Final
// Kalite Kontrol (normal iş için) seçtiğinde true gelir — bkz. confirmNextOp/otomatikSonOperasyonMu.
// Press ve FKK birer operasyon DEĞİL, rotanın kapandığı fiziksel varış noktası: bu yüzden orada
// yeni bir kayıt açılması beklenmez, rota bu bitirilen kayıtta (sonrakiMakine kaydıyla birlikte) kapanır.
function finishEntry(id, sonrakiMakine, forceSonOperasyon){
  const e = STATE.entries[id] || {};
  let extra = 0;
  if(e.status==='duruş' && e.duruşTs) extra = Date.now() - e.duruşTs;
  const isVerimDisi = isVerimlilikDisiDurus(e.duruşNedeni);
  const duruşToplamMs = (e.duruşToplamMs||0) + (isVerimDisi?0:extra);
  const excludedMs = (e.excludedMs||0) + (isVerimDisi?extra:0);
  const durusLog = isVerimDisi ? (e.durusLog||null) : appendDurusLog(e.durusLog, e.duruşNedeni, extra, e.duruşTs);
  const excludedLog = isVerimDisi ? appendDurusLog(e.excludedLog, e.duruşNedeni, extra, e.duruşTs) : (e.excludedLog||null);
  const updates = { endTs: Date.now(), ...(e.groupId ? { gercekBitisTs: Date.now(), grupPayi: 1 } : {}), status:'tamamlandi', duruşToplamMs, excludedMs, durusLog, excludedLog, finishedByUsername: session.username, finishedByName: session.displayName, sonrakiMakine: sonrakiMakine || null };
  if(forceSonOperasyon) updates.sonOperasyon = true;
  /* Final Kalite Kontrol sonucu (kaliteOnayla): onay/şartlı rotayı kapatır; red rotayı açık
     bırakır, iş emri seçilen düzeltme makinesinde bekler. */
  const kb = kaliteBekleyen[id]; // bkz. js/kalite.js kaliteOnayla
  if(kb){
    updates.kalite = kb.kalite;
    updates.sonOperasyon = !!kb.kapat;
    updates.sonrakiMakine = kb.kapat ? null : (kb.sonrakiMakine || null);
    delete kaliteBekleyen[id];
  }
  DB.ref('entries/'+id).update(updates);
  toast('Operasyon tamamlandı');
  if(activeDetailId===id){ activeDetailId=null; view='list'; }
}
// DÜZELTME: render()'daki genel "scroll koruma" mantığı, bu panel AÇILDIĞINDA/GENİŞLEDİĞİNDE
// yanlış çalışıyordu — panel kısa haldeyken (sadece "Duruşa Al" butonu) scrollTop zaten 0'dı,
// panel neden seçici + onay/vazgeç butonlarıyla GENİŞLEYİNCE de bu eski (0) konum zorla geri
// yükleniyordu. Sonuç: kullanıcı her seferinde en alttaki "Onayla" butonuna ulaşmak için elle
// kaydırmak zorunda kalıyordu (ve panel kapanmadan önce görmediği için "geri butonu yok"
// sanıyordu — o buton hep vardı, sadece görünmüyordu). Artık panel her genişlediğinde
// Not: Duruş seçici artık GERÇEK bir modal (renderDurusModal, sabit konumlu overlay) —
// sayfanın neresinde olursan ol her zaman ekranın üstünde, tam ortada açılıyor. Bu yüzden
// artık pencere kaydırmasıyla hiç uğraşmaya gerek yok (eskiden satır içi genişleyen bir
// panel olduğu için bu gerekiyordu).
function toggleDurus(open){ durusOpen=open; durusReasonSel=''; durusCustom=''; render(); }
// Duruş nedeni seçici — mockup tasarımına göre: kart listesi + "ÖZEL DURUMLAR" ayracı +
// alta sabitlenmiş "Duruşu Başlat" butonu. Gerçek bir MODAL (bkz. CSS) olduğu için arkadaki
// ekranla (canlı sayaç, matris) hiçbir etkileşim/görsel çakışma olmuyor.
const DURUS_DESCRIPTIONS = {
  [GUN_SONU_REASON]: 'İş ve duruş süresine eklenmez',
  [PLANLI_MOLA_REASON]: 'Planlı ara — süre verimlilikten düşülmez',
};
function durusOptionDesc(r){
  if(DURUS_DESCRIPTIONS[r]) return DURUS_DESCRIPTIONS[r];
  if(isTadilatRelated(r) && !isVerimlilikDisiDurus(r)) return 'Tadilat sekmesine düşer';
  return '';
}
// Hangi ekrandan (tekli iş / çoklu iş emri grubu / tadilat duraklatma) açıldığını anlayıp
// doğru onay fonksiyonunu çağıran tek merkezi fonksiyon — modal, üç farklı yerden de aynı
// şekilde tetiklenebiliyor.
function confirmDurusAny(){
  if(activeGroupId){ duraklatGrup(activeGroupId); return; }
  if(view==='tadilat' && tadilatDurusPickerOpen){ confirmTadilatDurus(); return; }
  if(activeDetailId){ confirmDurus(activeDetailId); return; }
}
function durusOptionsListHtml(){
  const reasons = getDurusReasons();
  const normal = reasons.filter(r=>!isVerimlilikDisiDurus(r) && !isTadilatRelated(r) && r!=='Diğer');
  const special = reasons.filter(r=>(isVerimlilikDisiDurus(r) || isTadilatRelated(r)) && r!=='Diğer');
  const hasDiger = reasons.includes('Diğer');
  const optionCard = (r,i)=>{
    const isOzelDurum = isVerimlilikDisiDurus(r);
    const isTad = !isOzelDurum && isTadilatRelated(r);
    const isActive = durusReasonSel===r;
    const color = isOzelDurum ? 'var(--gunsonu)' : isTad ? 'var(--tadilat-info)' : 'var(--warn)';
    const desc = durusOptionDesc(r);
    return `<button class="durus-option-card" style="${isActive?`border-color:${color};background:${isOzelDurum?'var(--gunsonu-soft)':isTad?'var(--tadilat-soft)':'var(--accent-dim)'}`:''}" onclick="pickDurusReason(${i})">
      <span class="durus-radio" style="${isActive?`border-color:${color}`:''}"><span style="width:10px;height:10px;border-radius:50%;background:${isActive?color:'transparent'}"></span></span>
      <span>
        <div class="durus-option-name" style="${isActive||isOzelDurum||isTad?`color:${color}`:''}">${esc(r)}</div>
        ${desc?`<div class="durus-option-desc">${esc(desc)}</div>`:''}
      </span>
    </button>`;
  };
  /* Favoriler (13.10.2026): yıldızlanan nedenler en üstte (bkz. js/favoriler.js) */
  const favMi = r => typeof favoriMi==='function' && favoriMi('durus', r);
  const satir = r => typeof favYildizHtml==='function' ? `<div class="nextop-satir">${optionCard(r, reasons.indexOf(r))}${favYildizHtml('durus', r)}</div>` : optionCard(r, reasons.indexOf(r));
  const favs = reasons.filter(r=>r!=='Diğer' && favMi(r));
  const ozel = special.filter(r=>!favMi(r));
  return `${favs.length ? `<div class="durus-option-divider">FAVORİLER</div>${favs.map(satir).join('')}<div class="durus-option-divider">TÜM NEDENLER</div>` : ''}
    ${normal.filter(r=>!favMi(r)).map(satir).join('')}
    ${ozel.length>0 ? `<div class="durus-option-divider">ÖZEL DURUMLAR</div>${ozel.map(satir).join('')}` : ''}
    ${hasDiger ? `<button class="durus-option-card dashed" onclick="pickDurusReason(${reasons.indexOf('Diğer')})">
      <span class="durus-radio" style="${durusReasonSel==='Diğer'?'border-color:var(--warn)':''}"><span style="width:10px;height:10px;border-radius:50%;background:${durusReasonSel==='Diğer'?'var(--warn)':'transparent'}"></span></span>
      <span class="durus-option-name" style="color:var(--text-muted)">Diğer — kendin yaz</span>
    </button>` : ''}
    ${durusReasonSel==='Diğer' ? `<input id="durus-custom" placeholder="Nedeni yaz…" value="${esc(durusCustom)}" oninput="durusCustom=this.value; updateDurusStartBtn()" style="margin-top:2px">` : ''}`;
}
function closeDurusModalAny(){
  // Modal üç farklı ekrandan açılabiliyor (tekli iş/grup → durusOpen, tadilat duraklatma →
  // tadilatDurusPickerOpen) — kapatma butonu hangisi açıksa onu kapatıyor.
  if(tadilatDurusPickerOpen){ cancelTadilatDurusPicker(); durusReasonSel=''; durusCustom=''; }
  else { toggleDurus(false); }
}
// "Diğer" kutusuna yazarken alt butonun aktif/pasif durumunu tam sayfa render olmadan güncelliyor.
function updateDurusStartBtn(){
  const btn = document.getElementById('durus-start-btn');
  // DÜZELTME: Eskiden mantık tersine dönmüştü — sadece "Diğer" seçilip metin girilince aktif
  // oluyordu, "Elektrik/Basınçlı Hava Kesintisi" gibi HER NORMAL neden için buton kalıcı
  // olarak pasif kalıyordu. Doğrusu: herhangi bir neden seçilmişse aktif — "Diğer" özel
  // durumunda ekstra olarak metin de girilmiş olmalı (bkz. renderDurusModal'daki canStart).
  const canStart = durusReasonSel && (durusReasonSel!=='Diğer' || durusCustom.trim());
  if(btn) btn.disabled = !canStart;
}
// DÜZELTME (kayan/atlayan scroll sorunu): Eskiden bir neden seçildiğinde TÜM SAYFA yeniden
// çiziliyordu (render()) — listenin ALT kısmındaki seçenekler (Gün Sonu, Yemek Molası gibi)
// için bu, görünür bir "tepeye sıçrama" flaşına yol açıyordu (render()'ın kendi scroll
// koruma mantığıyla benim "en alta kaydır" düzeltmem arasındaki yarış, sayfa ne kadar uzunsa
// o kadar belirgin oluyordu). Kökten çözüm: artık tam sayfa YENİDEN ÇİZİLMİYOR — sadece
// chip satırı + "Diğer" kutusunu içeren küçük #durus-picker-inner parçası güncelleniyor.
// Sayfanın geri kalanına hiç dokunulmadığı için scroll konumu zaten hiç bozulmuyor.
function pickDurusReason(i){
  durusReasonSel = getDurusReasons()[i];
  const el = document.getElementById('durus-picker-inner');
  if(el){ el.innerHTML = durusOptionsListHtml(); updateDurusStartBtn(); }
  else { render(); } // güvenlik ağı: beklenmedik bir ekranda id yoksa eskisi gibi tam çizim
}
/* ===================== SIRADAKİ OPERASYON SEÇİCİ =====================
   "Bitir" tıklanınca (son operasyon değilse) açılan modal — operatör bu iş emrinin bundan sonra
   hangi makineye/operasyona gideceğini işaretliyor. Bu sayede bir iş emrinin an itibarıyla hangi
   makinede beklediği görülebiliyor (bkz. entries/{id}.sonrakiMakine) ve makine bazlı iş yoğunluğu
   (kaç iş emri o makineyi bekliyor) buradan çıkarılabiliyor. Duruş modalıyla birebir aynı desen
   (renderDurusModal / durusOptionsListHtml) kullanılıyor, sadece seçenek listesi makineler. */
const NEXT_OP_BELIRSIZ = '__BILINMIYOR__';
/* FAVORİ MAKİNELER (06.10.2026, kullanıcı isteği): operatörler sıradaki makineyi seçerken uzun
   listede çok arıyordu. Her makinenin yanında yıldız; yıldızlananlar listenin en üstünde
   "Favoriler" başlığı altında. Kişiye özel: operators/{kod}/favoriMakineler/{makineKodu}=true
   (telefon değişse de kalsın). RTDB kuralı bu alanı tanımayan bir sürümde yazma reddedilir;
   o yüzden her zaman bu cihazda da (localStorage) tutuluyor — veritabanında yoksa oradan okunur. */
function makineFavorileri(){
  const u = session && session.username; if(!u) return [];
  const db = (STATE.operators[u]||{}).favoriMakineler;
  if(db && typeof db==='object'){ const l = Object.keys(db).filter(k=>db[k]); if(l.length) return l; }
  try{ const l = JSON.parse(localStorage.getItem('favoriMakineler:'+u)||'[]'); return Array.isArray(l) ? l : []; }catch(e){ return []; }
}
function makineFavoriToggle(code){
  const u = session && session.username; if(!u || !code) return;
  const fav = new Set(makineFavorileri());
  const ekle = !fav.has(code);
  if(ekle) fav.add(code); else fav.delete(code);
  const liste = [...fav];
  try{ localStorage.setItem('favoriMakineler:'+u, JSON.stringify(liste)); }catch(e){}
  const op = STATE.operators[u];
  if(op) op.favoriMakineler = liste.length ? Object.fromEntries(liste.map(k=>[k,true])) : null;
  DB.ref('operators/'+u+'/favoriMakineler/'+code).set(ekle ? true : null)
    .catch(err=>console.warn('Favori veritabanına yazılamadı (kural yayınlanmamış olabilir) — bu cihazda saklandı:', err && err.message));
  nextOpListeyiTazele();
}
function nextOpListeyiTazele(){
  const el = document.getElementById('nextop-picker-inner');
  if(!el){ render(); return; }
  const y = el.scrollTop; el.innerHTML = nextOpOptionsListHtml(); el.scrollTop = y; updateNextOpStartBtn();
}
function nextOpOptionsListHtml(){
  const fav = new Set(makineFavorileri());
  const kart = m=>{
    const isActive = nextOpMachineSel===m.code, f = fav.has(m.code);
    return `<div class="nextop-satir"><button class="durus-option-card" style="${isActive?'border-color:var(--accent);background:var(--accent-dim)':''}" onclick="pickNextOpMachine('${m.code}')">
      <span class="durus-radio" style="${isActive?'border-color:var(--accent)':''}"><span style="width:10px;height:10px;border-radius:50%;background:${isActive?'var(--accent)':'transparent'}"></span></span>
      <span class="durus-option-name" style="${isActive?'color:var(--accent)':''}">${esc(m.code)} · ${esc(m.name)}</span>
    </button><button type="button" class="nextop-yildiz ${f?'on':''}" aria-pressed="${f}" title="${f?'Favorilerden çıkar':'Favorilere ekle'}" aria-label="${f?'Favorilerden çıkar':'Favorilere ekle'}" onclick="makineFavoriToggle('${m.code}')">${ico('star',22)}</button></div>`;
  };
  const oneri = (typeof nextOpRotaOnerisi === 'function') ? nextOpRotaOnerisi() : null;
  const tum = allMachines().filter(m => m.code !== oneri);
  const oneriM = oneri ? allMachines().find(m => m.code === oneri) : null;
  const favoriler = tum.filter(m=>fav.has(m.code)), digerleri = tum.filter(m=>!fav.has(m.code));
  const cards = (oneriM ? `<div class="durus-option-divider">★ ROTADA SIRADAKİ · standart</div>${kart(oneriM)}` : '') + (favoriler.length
    ? `<div class="durus-option-divider">FAVORİLER</div>${favoriler.map(kart).join('')}<div class="durus-option-divider">TÜM MAKİNELER</div>${digerleri.map(kart).join('')}`
    : `<div class="nextop-ipucu">${ico('star',14)} Sık gönderdiğin makinelerin yanındaki yıldıza dokun — en üste gelir.</div>${digerleri.map(kart).join('')}`);
  const isBelirsiz = nextOpMachineSel===NEXT_OP_BELIRSIZ;
  return `${cards}
    <div class="durus-option-divider">DİĞER</div>
    <button class="durus-option-card dashed" onclick="pickNextOpMachine('${NEXT_OP_BELIRSIZ}')">
      <span class="durus-radio" style="${isBelirsiz?'border-color:var(--warn)':''}"><span style="width:10px;height:10px;border-radius:50%;background:${isBelirsiz?'var(--warn)':'transparent'}"></span></span>
      <span class="durus-option-name" style="color:var(--text-muted)">Belirsiz / Henüz Belli Değil</span>
    </button>`;
}
function pickNextOpMachine(code){
  nextOpMachineSel = code;
  nextOpListeyiTazele();
}
function updateNextOpStartBtn(){
  const btn = document.getElementById('nextop-start-btn');
  if(btn) btn.disabled = !nextOpMachineSel;
}
function closeNextOpModal(){
  /* Kalite reddinden gelindiyse sonuç da iptal — kayıt hiç bitirilmedi. */
  if(nextOpPendingId) delete kaliteBekleyen[nextOpPendingId];
  if(nextOpPendingGroupId) delete kaliteBekleyen['g:'+nextOpPendingGroupId];
  nextOpPendingId = null; nextOpPendingGroupId = null; nextOpMachineSel = '';
  render();
}
function confirmNextOp(){
  if(!nextOpMachineSel){ toast('Sıradaki operasyonu seçmelisin'); return; }
  const machine = allMachines().find(m=>m.code===nextOpMachineSel);
  const sonrakiMakine = nextOpMachineSel===NEXT_OP_BELIRSIZ ? 'Belirsiz' : (machine ? `${machine.code} · ${machine.name}` : nextOpMachineSel);
  if(nextOpPendingGroupId){
    finishGrup(nextOpPendingGroupId, sonrakiMakine, nextOpMachineSel);
  } else if(nextOpPendingId){
    const e = STATE.entries[nextOpPendingId] || {};
    const forceSonOperasyon = nextOpMachineSel!==NEXT_OP_BELIRSIZ && otomatikSonOperasyonMu(nextOpMachineSel, bilesenOfCode(e.isEmriNo));
    finishEntry(nextOpPendingId, sonrakiMakine, forceSonOperasyon);
  }
  nextOpPendingId = null; nextOpPendingGroupId = null; nextOpMachineSel = '';
}
// Operatör "Gün Sonu" verdiğinde, elinde BAŞKA duruşta unutulmuş kayıt varsa (ör. "Farklı İş
// Emrine Geçiş" ile duraklatıp hiç geri dönmediği bir iş) onları da Gün Sonu'na çeviriyoruz.
// SEBEP: Gün Sonu VERİLMEZSE o kayıtların duruş sayacı gece boyu GERÇEK SAATLE işlemeye devam
// eder — sabaha karşı devasa (10+ saatlik) bir "duruş" olarak raporlanır (oysa operatör o süre
// boyunca aslında BAŞKA bir işte çalışıyordu, hiç durmamıştı) VE uzunDurusUyarisi Cloud Function'ı
// gece boyu tekrar tekrar "hâlâ duruşta" bildirimi göndermeye devam eder. Bu fonksiyon, o ana
// kadarki GERÇEK nedeni (ör. "Farklı İş Emrine Geçiş") durusLog'a olduğu gibi yazıp kaydediyor,
// bundan sonraki süre ise (B'nin kendi Gün Sonu'su gibi) verimlilikten hariç tutuluyor.
function carryGunSonuToOtherPausedEntries(username, excludeIds){
  const now = Date.now();
  const excluded = excludeIds instanceof Set ? excludeIds : new Set(excludeIds||[]);
  entriesArray().filter(e => e.operatorUsername===username && e.status==='duruş' && !excluded.has(e.id) && !isVerimlilikDisiDurus(e.duruşNedeni)).forEach(e=>{
    const extra = e.duruşTs ? Math.max(0, now - e.duruşTs) : 0;
    const duruşToplamMs = (e.duruşToplamMs||0) + extra;
    const durusLog = appendDurusLog(e.durusLog, e.duruşNedeni, extra, e.duruşTs);
    // "gunSonuOncesiNeden": bu kaydın GERÇEKTEN kendi isteğiyle mi (operatör bu işe bilerek Gün
    // Sonu verdi) yoksa CASCADE ile mi (unutulmuş başka bir duruş) Gün Sonu'na düştüğünü ayırt
    // etmek için — bkz. wakeOtherGunSonuEntries. Sadece bu alanı taşıyan kayıtlar, operatör
    // BAŞKA bir işine dönüp çalışmaya başlayınca otomatik olarak eski (gerçek) nedenine geri
    // döner; doğrudan Gün Sonu verilmiş bir kayıtta bu alan yok, o operatör kendisi dönene kadar
    // Gün Sonu'nda kalır (çünkü onun "eskiden" gerçek bir duruş nedeni yoktu, aktif çalışıyordu).
    DB.ref('entries/'+e.id).update({ duruşNedeni: GUN_SONU_REASON, duruşTs: now, duruşToplamMs, durusLog, gunSonuOncesiNeden: e.duruşNedeni });
  });
}
// carryGunSonuToOtherPausedEntries'in tersi: operatör HERHANGİ bir işini devam ettirdiğinde
// (yani artık fiilen çalışmaya döndüğünde), elinde cascade ile Gün Sonu'na düşmüş (gerçek bir
// önceki nedeni olan) başka kayıt varsa, onu kendi gerçek nedenine geri döndürüp BU ANDAN
// itibaren yeniden GERÇEK duruş saymaya başlatır — yoksa o kayıt operatör gündüz boyu çalışsa
// bile "Gün Sonu" limbo'sunda donuk kalır, gerçekten bekleyen bir iş görünmez/raporlanmaz olur.
function wakeOtherGunSonuEntries(username, excludeIds){
  const now = Date.now();
  const excluded = excludeIds instanceof Set ? excludeIds : new Set(excludeIds||[]);
  entriesArray().filter(e => e.operatorUsername===username && e.status==='duruş' && e.duruşNedeni===GUN_SONU_REASON && e.gunSonuOncesiNeden && !excluded.has(e.id)).forEach(e=>{
    // DÜZELTME (22.12.2026): Gün Sonu'nda geçen süre hiçbir yere yazılmadan duruşTs sıfırlanıyordu;
    // ne duruş ne hariç süre olan gece, net ÇALIŞMA sayılıyordu (45 günde 76 gece).
    const extra = e.duruşTs ? Math.max(0, now - e.duruşTs) : 0;
    DB.ref('entries/'+e.id).update({ duruşNedeni: e.gunSonuOncesiNeden, duruşTs: now, gunSonuOncesiNeden: null,
      excludedMs: (e.excludedMs||0) + extra, excludedLog: appendDurusLog(e.excludedLog, GUN_SONU_REASON, extra, e.duruşTs) });
  });
}
function confirmDurus(id){
  const reason = durusReasonSel==='Diğer' ? (document.getElementById('durus-custom')?.value||'').trim() : durusReasonSel;
  if(!reason){ toast('Duruş nedeni seçmelisin'); return; }
  DB.ref('entries/'+id).update({ status:'duruş', duruşNedeni: reason, duruşTs: Date.now() });
  toast('Duruş kaydedildi');
  durusOpen=false; durusReasonSel=''; durusCustom='';
  if(reason===GUN_SONU_REASON){
    carryGunSonuToOtherPausedEntries(session.username, [id]);
    carryGunSonuToOtherPausedTadilatOps(session.username, null);
  } else if(isTadilatReason(reason)){
    activeDetailId = null; activeGroupId = null;
    tadilatForceBekleyen = true;
    view = 'tadilat';
    render();
  }
}
// Bir operatör/şef bir makinede iş bırakıp gidebiliyor (ör. yerine geçen kişi izinli); ertesi gün
// asıl operatör aynı makineyi seçtiğinde, üzerinde kimin başlattığı yarım bir iş varsa burada
// buluyoruz — yeni kayıt açmak yerine "Devral" ile aynı kayda kaldığı yerden devam edebilsin.
function machineHandoffCandidate(makineLabel){
  if(!makineLabel || isFasonMachine(makineLabel) || isParalelMachine(makineLabel)) return null; // paralel makinede başkasının işi "devral" adayı değil
  return entriesArray().find(e => e.makine===makineLabel && (e.status==='devam'||e.status==='duruş') && e.operatorUsername!==session.username) || null;
}
function devralIs(id){
  const e = STATE.entries[id]; if(!e) return;
  const targets = e.groupId ? entriesArray().filter(x=>x.groupId===e.groupId && (x.status==='devam'||x.status==='duruş')) : [{ ...e, id }];
  Promise.all(targets.map(t => DB.ref('entries/'+t.id).update({ operatorUsername: session.username, operatorName: session.displayName }))).then(()=>{
    toast(targets.length>1 ? `${targets.length} iş emri devralındı — kaldığı yerden devam edebilirsin` : 'İş devralındı — kaldığı yerden devam edebilirsin');
    if(e.groupId){ activeGroupId = e.groupId; } else { activeDetailId = id; }
    view = 'list';
    render();
  }).catch(err=>{
    console.error('devralIs hatası', err);
    toast('Devralma başarısız oldu: '+(err && err.message ? err.message : 'bilinmeyen hata'));
  });
}
function devamEt(id){
  const e = STATE.entries[id] || {};
  const machineBusy = !isFasonMachine(e.makine) && !isParalelMachine(e.makine) && entriesArray().some(o => o.id!==id && o.makine===e.makine && o.status==='devam' && !(e.groupId && o.groupId===e.groupId));
  if(machineBusy){ toast('Bu makinede zaten aktif başka bir iş var. Önce onu bitir ya da duraklat.'); return; }
  // DÜZELTME (duruş süresinin çift sayılması): Eskiden burada bitir()'deki gibi bir DURUM KONTROLÜ
  // yoktu ve duruşTs hiç temizlenmiyordu. Operatör "Devam Ettir"e mobilde iki kez dokunduğunda
  // (ilk dokunuştan sonra ekran 500ms/1sn boyunca yeniden çizilmediği için buton hâlâ oradadır)
  // ikinci çağrı, kayıt zaten 'devam' olmasına rağmen bayat duruşTs'i tekrar işleyip aynı duruşu
  // duruşToplamMs'e İKİNCİ KEZ ekliyor ve durusLog'a sahte bir olay daha yazıyordu.
  if(e.status!=='duruş'){ toast('Bu iş zaten devam ediyor'); return; }
  const extra = e.duruşTs ? (Date.now() - e.duruşTs) : 0;
  const isVerimDisi = isVerimlilikDisiDurus(e.duruşNedeni);
  const duruşToplamMs = (e.duruşToplamMs||0) + (isVerimDisi?0:extra);
  const excludedMs = (e.excludedMs||0) + (isVerimDisi?extra:0);
  const durusLog = isVerimDisi ? (e.durusLog||null) : appendDurusLog(e.durusLog, e.duruşNedeni, extra, e.duruşTs);
  const excludedLog = isVerimDisi ? appendDurusLog(e.excludedLog, e.duruşNedeni, extra, e.duruşTs) : (e.excludedLog||null);
  DB.ref('entries/'+id).update({ status:'devam', duruşTs:null, duruşNedeni:null, gunSonuOncesiNeden:null, duruşToplamMs, excludedMs, durusLog, excludedLog })
    .catch(err=>{ console.error('devamEt hatası', err); toast('Devam ettirilemedi: '+(err&&err.message||'hata')); });
  toast('Operasyona devam ediliyor');
  // Operatör fiilen çalışmaya döndü — elinde cascade ile Gün Sonu'na düşmüş başka iş/tadilat
  // varsa (bkz. carryGunSonuToOtherPausedEntries), onları da gerçek nedenlerine geri döndür.
  wakeOtherGunSonuEntries(session.username, [id]);
  wakeOtherGunSonuTadilatOps(session.username, null);
}
function silKayit(id){ DB.ref('entries/'+id).remove(); }

/* ===================== ÇOKLU İŞ EMRİ GRUBU — TOPLU İŞLEMLER ===================== */
function groupMembersOf(groupId){ return entriesArray().filter(e=>e.groupId===groupId && (e.status==='devam'||e.status==='duruş')); }
function duraklatGrup(groupId){
  const reason = durusReasonSel==='Diğer' ? (document.getElementById('durus-custom')?.value||'').trim() : durusReasonSel;
  if(!reason){ toast('Duruş nedeni seçmelisin'); return; }
  const now = Date.now();
  const members = groupMembersOf(groupId);
  const yazma = {};   // V2: tek yazma
  members.forEach(e=>{ yazma['entries/'+e.id+'/status'] = 'duruş'; yazma['entries/'+e.id+'/duruşNedeni'] = reason; yazma['entries/'+e.id+'/duruşTs'] = now; });
  DB.ref().update(yazma).catch(err=>toast('Kaydedilemedi: '+((err && err.message)||'hata')));
  toast('Tüm iş emirleri duraklatıldı');
  durusOpen=false; durusReasonSel=''; durusCustom='';
  if(reason===GUN_SONU_REASON){
    carryGunSonuToOtherPausedEntries(session.username, members.map(e=>e.id));
    carryGunSonuToOtherPausedTadilatOps(session.username, null);
  }
}
function devamGrup(groupId){
  const members = groupMembersOf(groupId);
  if(members.length===0) return;
  const makine = members[0].makine;
  const machineBusy = !isFasonMachine(makine) && !isParalelMachine(makine) && entriesArray().some(o => o.groupId!==groupId && o.makine===makine && o.status==='devam');
  if(machineBusy){ toast('Bu makinede zaten aktif başka bir iş var. Önce onu bitir ya da duraklat.'); return; }
  const now = Date.now();
  const yazma = {};   // V2: tek yazma
  members.forEach(e=>{
    // DÜZELTME (bkz. devamEt'teki aynı düzeltme): zaten devam eden bir üyeyi tekrar işlemek,
    // bayat duruşTs yüzünden aynı duruşu ikinci kez sayıyordu. Grupta karışık durum oluşabiliyor
    // (ör. tadilat dönüşünde sadece kaynak üye devam ettirilir), bu yüzden üye bazında kontrol.
    if(e.status!=='duruş') return;
    const extra = e.duruşTs ? (now - e.duruşTs) : 0;
    const isVerimDisi = isVerimlilikDisiDurus(e.duruşNedeni);
    const duruşToplamMs = (e.duruşToplamMs||0) + (isVerimDisi?0:extra);
    const excludedMs = (e.excludedMs||0) + (isVerimDisi?extra:0);
    const durusLog = isVerimDisi ? (e.durusLog||null) : appendDurusLog(e.durusLog, e.duruşNedeni, extra, e.duruşTs);
    const excludedLog = isVerimDisi ? appendDurusLog(e.excludedLog, e.duruşNedeni, extra, e.duruşTs) : (e.excludedLog||null);
    Object.entries({ status:'devam', duruşTs:null, duruşNedeni:null, gunSonuOncesiNeden:null, duruşToplamMs, excludedMs, durusLog, excludedLog }).forEach(([k,v])=>{ yazma['entries/'+e.id+'/'+k] = v; });
  });
  DB.ref().update(yazma).catch(err=>toast('Kaydedilemedi: '+((err && err.message)||'hata')));
  toast('Tüm iş emirleri devam ediyor');
  wakeOtherGunSonuEntries(session.username, members.map(e=>e.id));
  wakeOtherGunSonuTadilatOps(session.username, null);
}
function bitirGrup(groupId){
  const members = groupMembersOf(groupId);
  if(members.length===0) return;
  if(members.some(e=>kaliteMakinesiMi(e.makine))){ kaliteModalAc(null, groupId); return; }
  if(typeof fasonIsilMakinesiMi==='function' && members.some(e=>fasonIsilMakinesiMi(e.makine) && !e.fasonIsilTur) && !fasonIsilGecildi.has('g:'+groupId) && fasonIsilModalAc(null, groupId)) return;
  if(members.some(e=>!e.sonOperasyon)){
    nextOpPendingGroupId = groupId;
    nextOpPendingId = null;
    nextOpMachineSel = (typeof nextOpRotaOnerisi === 'function' && nextOpRotaOnerisi()) || '';   // grubun hepsi aynı öneriyi veriyorsa
    render();
    return;
  }
  finishGrup(groupId, null, null);
}
function finishGrup(groupId, sonrakiMakine, sonrakiMakineKodu){
  const members = groupMembersOf(groupId);
  if(members.length===0) return;
  const now = Date.now();
  // Duraklatılmışsa önce ortak duruş süresini kapat (Gün Sonu hariç tutma kuralı aynı şekilde uygulanır).
  const withDurus = members.map(e=>{
    let extra = 0;
    if(e.status==='duruş' && e.duruşTs) extra = now - e.duruşTs;
    const isVerimDisi = isVerimlilikDisiDurus(e.duruşNedeni);
    // Not: durusLog'a BÖLÜŞTÜRÜLMEMİŞ (tam) süre yazılıyor — çünkü fiziksel olarak makine
    // TEK bir süre kadar duraklamış, aşağıdaki "share" oranı sadece adet bazlı raporlama
    // amaçlı bir dağıtım, gerçek olayın kendisi değil.
    // DÜZELTME: ts olarak duruşun BAŞLANGICI veriliyor. Eskiden ts hiç verilmediği için
    // appendDurusLog her üye için ayrı ayrı Date.now() (= duruşun BİTİŞİ) yazıyordu; bu hem
    // msOverlap'ın gün bölme hesabını kaydırıyor hem de collectDurusEvents'in grup tekilleştirme
    // anahtarını (groupId|ts|sureMs|neden) üyeler arasında farklılaştırıp aynı fiziksel duruşun
    // birden çok kez sayılmasına yol açabiliyordu.
    const durusLog = isVerimDisi ? (e.durusLog||null) : appendDurusLog(e.durusLog, e.duruşNedeni, extra, e.duruşTs);
    const excludedLog = isVerimDisi ? appendDurusLog(e.excludedLog, e.duruşNedeni, extra, e.duruşTs) : (e.excludedLog||null);
    return { e, duruşToplamMs: (e.duruşToplamMs||0) + (isVerimDisi?0:extra), excludedMs: (e.excludedMs||0) + (isVerimDisi?extra:0), durusLog, excludedLog };
  });
  const totalAdet = withDurus.reduce((s,x)=>s+(Number(x.e.adet)||0), 0);
  const n = withDurus.length;
  const tumYazma = {};   // V2 (13.10.2026): tüm üyeler TEK yazmada — bağlantı koparsa yarım grup kalmasın
  withDurus.forEach(x=>{
    const share = totalAdet>0 ? (Number(x.e.adet)||0)/totalAdet : 1/n;
    const wallMs = now - x.e.startTs;
    const allocatedWallMs = Math.round(wallMs*share);
    const allocatedDurusMs = Math.round(x.duruşToplamMs*share);
    const allocatedExcludedMs = Math.round(x.excludedMs*share);
    const forceSonOperasyon = !x.e.sonOperasyon && sonrakiMakineKodu && sonrakiMakineKodu!==NEXT_OP_BELIRSIZ && otomatikSonOperasyonMu(sonrakiMakineKodu, bilesenOfCode(x.e.isEmriNo));
    /* endTs adet payına göre kısaltılmış kalır (kayıt başına süre toplamları ve maliyet bunu kullanır);
       makinenin gerçekte boşaldığı an gercekBitisTs, pay grupPayi (bkz. js/verimlilik.js entryGercekBitis) */
    const updates = {
      endTs: x.e.startTs + allocatedWallMs,
      gercekBitisTs: now, grupPayi: share,
      status: 'tamamlandi',
      duruşToplamMs: allocatedDurusMs,
      excludedMs: allocatedExcludedMs,
      durusLog: x.durusLog,
      excludedLog: x.excludedLog,
      finishedByUsername: session.username,
      finishedByName: session.displayName,
      sonrakiMakine: x.e.sonOperasyon ? null : (sonrakiMakine || null)
    };
    if(forceSonOperasyon) updates.sonOperasyon = true;
    const kbg = kaliteBekleyen['g:'+groupId]; // grupta tek sonuç; red → "karar sonra" (bkz. js/kalite.js)
    if(kbg){
      const adet = kaliteSayi(x.e.adet);
      const dag = { onay:0, sartli:0, red:0, revizyon:0, kstok:0, yariMamul:0, hurda:0, bekliyor:0 };
      if(kbg.tur==='onay') dag.onay = adet; else if(kbg.tur==='sartli') dag.sartli = adet; else { dag.red = adet; dag.bekliyor = adet; }
      updates.kalite = { surum:2, kontrolNo: kaliteKontrolNo(x.e), kontrolAdet: adet, dagilim: dag,
        sartliNeden: kbg.tur==='sartli' ? kbg.neden : null, redNeden: kbg.tur==='red' ? kbg.neden : null,
        aciklama: kbg.aciklama, geriMakine: null, kullanimNotu: null, ymGirisTs: null, ts: kbg.ts, username: kbg.username, name: kbg.name };
      updates.sonOperasyon = kbg.tur!=='red'; updates.sonrakiMakine = null;
    }
    Object.entries(updates).forEach(([k, v]) => { tumYazma['entries/'+x.e.id+'/'+k] = v === undefined ? null : v; });
  });
  DB.ref().update(tumYazma).catch(err=>toast('Kaydedilemedi: '+((err && err.message)||'hata')));
  delete kaliteBekleyen['g:'+groupId];
  toast('Tüm iş emirleri tamamlandı');
  activeGroupId = null; view='list'; render();
}

/* ===================== ADMİN İŞLEMLERİ ===================== */
function updateDefaultMachine(code, val){ DB.ref('operators/'+code+'/defaultMachine').set(val); toast(code+' için varsayılan makine güncellendi'); }
function toggleMachineAccess(code, machineCode){
  const op = STATE.operators[code] || {};
  const current = op.allowedMachines ? {...op.allowedMachines} : Object.fromEntries(allMachineCodes().map(c=>[c,true]));
  current[machineCode] = !current[machineCode];
  DB.ref('operators/'+code+'/allowedMachines').set(current);
}
function setAccessOperator(v){ accessOperator=v; render(); }
let machineAccessModalCode = null;
function openMachineAccessModal(code){ machineAccessModalCode = code; render(); }
function closeMachineAccessModal(){ machineAccessModalCode = null; render(); }
function toggleMultiJob(code){
  const op = STATE.operators[code] || {};
  DB.ref('operators/'+code+'/multiJob').set(!op.multiJob);
}
function toggleCokluIsEmri(code){
  const op = STATE.operators[code] || {};
  DB.ref('operators/'+code+'/cokluIsEmri').set(!op.cokluIsEmri);
}
function toggleMessagesAccess(code){
  const op = STATE.operators[code] || {};
  DB.ref('operators/'+code+'/messagesAccess').set(!op.messagesAccess);
}
function setSettingsSubTab(t){ settingsSubTab=t; if(t==='bildirimGonder') loadPushLogHistory(); render(); }

async function addOperator(){
  const code = (document.getElementById('new-op-code').value||'').trim().toUpperCase();
  const displayName = (document.getElementById('new-op-name').value||'').trim();
  const password = (document.getElementById('new-op-pass').value||'').replace(/\D/g,'').slice(0,8);
  if(!code){ toast('Kullanıcı kodu girin'); return; }
  if(password.length < 4){ toast('En az 4 haneli bir şifre girin (varsayılan 1234 kaldırıldı)'); return; }
  if(!displayName){ toast('Ad soyad girin'); return; }
  if(STATE.operators[code]){ toast(code+' zaten kayıtlı'); return; }
  const record = { displayName, password: await sha256Hex(password), defaultMachine: '' };
  DB.ref('operators/'+code).set(record);
  toast(code+' eklendi — Yönetici/Şef/Üretim Şef yapmak için Firebase Console\'dan isAdmin/isSef/isUretimSef alanını ayarla');
  document.getElementById('new-op-code').value='';
  document.getElementById('new-op-name').value='';
  document.getElementById('new-op-pass').value='1234';
}
function addMachine(){
  const code = (document.getElementById('new-mk-code').value||'').trim().toUpperCase();
  const name = (document.getElementById('new-mk-name').value||'').trim();
  if(!code){ toast('Makine kodu girin'); return; }
  if(!name){ toast('Makine adı girin'); return; }
  if(allMachines().some(m=>m.code===code)){ toast(code+' zaten kayıtlı'); return; }
  DB.ref('machines_extra/'+code).set({ name }).then(()=>{
    extraMachines[code] = { name }; // artık canlı dinlenmiyor (bkz. firebase-push.js) — yerel kopyayı da güncelle
    toast(code+' eklendi');
    document.getElementById('new-mk-code').value='';
    document.getElementById('new-mk-name').value='';
    render();
  }).catch(err=>{ console.error(err); toast('Eklenemedi, tekrar deneyin: '+(err&&err.message||'hata')); });
}
function requireSuperAdmin(){
  if(!session || !session.isSuperAdmin){ toast('Bu işlem için süper admin yetkisi gerekli'); return false; }
  return true;
}
function canManageIsEmriList(){
  if(!session) return false;
  if(session.isSuperAdmin || session.isSef) return true;
  toast('Bu işlem için yetkin yok');
  return false;
}
// Rapor ekranında silme/düzenleme yetkisi: süper admin her zaman tam yetkili. Diğer yönetici/şef
// hesapları için bu, SuperAdmin'in Ayarlar > + Kullanıcı Ekle ekranından her kullanıcıya özel
// açıp kapatabildiği bir izin. Varsayılan: silme kapalı, düzenleme açık.
function canDeleteReport(){
  if(!session) return false;
  if(session.isSuperAdmin) return true;
  if(!session.isAdmin) return false;
  const op = STATE.operators[session.username]||{};
  return !!op.permReportDelete;
}
function canEditReport(){
  if(!session) return false;
  if(session.isSuperAdmin) return true;
  if(!session.isAdmin) return false;
  const op = STATE.operators[session.username]||{};
  return op.permReportEdit !== false;
}
function toggleUserPerm(code, field){
  if(!requireSuperAdmin()) return;
  const op = STATE.operators[code]; if(!op) return;
  const newVal = field==='permReportEdit' ? (op.permReportEdit===false) : !op[field];
  DB.ref('operators/'+code+'/'+field).set(newVal);
}
