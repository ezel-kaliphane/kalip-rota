/* ===================== RENDER: OPERATÖR ANA UYGULAMA ===================== */
function renderOperator(){
  /* Standart BOM/rota (hammaddeRecete) — ilk operasyon hammadde önerisi ve sıradaki makine önerisi için; tek seferlik küçük okuma */
  if(typeof ensureHammaddeReceteLoaded === 'function' && !hammaddeReceteReady) ensureHammaddeReceteLoaded(() => safeRender());
  if(view==='new' && !getUserAtolyeler(session.username).includes('imalat')){ view = 'tadilat'; }
  const detailEntry = activeDetailId ? entriesArray().find(e=>e.id===activeDetailId && (e.status==='devam'||e.status==='duruş')) : null;
  if(detailEntry) return renderLockScreen(detailEntry);
  const groupMembers = activeGroupId ? entriesArray().filter(e=>e.groupId===activeGroupId && (e.status==='devam'||e.status==='duruş')) : [];
  if(activeGroupId && groupMembers.length>0) return renderGroupScreen(activeGroupId, groupMembers);
  if(activeGroupId && groupMembers.length===0){ activeGroupId=null; }

  const header = `
    <div class="header">
      <div class="header-left">${connDot()}<div><div class="brand">ROTA TAKİP</div><div class="brand-sub">${esc(session.username)} · ${esc(session.displayName)}</div></div></div>
      <div class="header-actions">
        <span class="phone-hide">${themeToggleHtml()}</span>
        <button class="icon-btn phone-hide" onclick="openSendMessage()" title="Mesaj / Öneri Gönder">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
        </button>
        ${canViewMessages() ? `<button class="icon-btn" style="position:relative" onclick="openMessagesModal()" title="Mesajlar">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M2 6l10 7 10-7"></path></svg>
          ${unreadMessageCount()>0 ? `<span style="position:absolute;top:-4px;left:-4px;background:var(--danger);color:var(--btn-primary-text);font-size:10px;font-weight:700;border-radius:10px;padding:1px 5px;min-width:16px;text-align:center;line-height:1.3">${unreadMessageCount()}</span>` : ''}
        </button>` : ''}
        <button class="icon-btn" style="position:relative" onclick="openMyPushHistoryModal()" title="Bildirimlerim">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
          ${unreadPushCount()>0 ? `<span style="position:absolute;top:-4px;left:-4px;background:var(--accent);color:var(--btn-primary-text);font-size:10px;font-weight:700;border-radius:10px;padding:1px 5px;min-width:16px;text-align:center;line-height:1.3">${unreadPushCount()}</span>` : ''}
        </button>
        <button class="icon-btn ${opNavOgeleri().length>5?'phone-hide':''}" onclick="setView('settings')" title="Ayarlar">${ico('gear',14)}</button>
        <button class="icon-btn ${opNavOgeleri().length>5?'phone-hide':''}" onclick="doLogout()" title="Çıkış">${ico('logout',14)}</button>
      </div>
    </div>
    ${myPushHistoryModalOpen ? renderMyPushHistoryModal() : ''}
    ${yeniHammaddeModalHtml()}
    <div class="tabs">
      <button class="tab-btn ${view==='list'?'active':''}" onclick="setView('list')">${ico('factory',14)} Makineler</button>
      ${getUserAtolyeler(session.username).includes('imalat') ? `<button class="tab-btn ${view==='new'?'active':''}" onclick="setView('new')">+ Yeni Kayıt</button>` : ''}
      <button class="tab-btn ${view==='gecmis'?'active':''}" onclick="setView('gecmis')">${ico('history',14)} Geçmiş</button>
      ${(STATE.operators[session.username]||{}).fasonYetkisi ? `<button class="tab-btn ${view==='fason'?'active':''}" onclick="setView('fason')">${ico('box',14)} Fason${fasonBekleyenCount()>0?` (${fasonBekleyenCount()})`:''}</button>` : ''}
      <button class="tab-btn ${view==='tadilat'?'active':''}" onclick="setView('tadilat')">${ico('wrench',14)} Tadilat${tadilatBekleyenlerCombined(session.username).length>0?` (${tadilatBekleyenlerCombined(session.username).length})`:''}</button>
      ${toolStokEnabled() && canSeeToolStok() ? `<button class="tab-btn ${view==='takimStok'?'active':''}" onclick="setView('takimStok')">🔧 Takım Dolabı</button>` : ''}
    </div>`;

  let body = '';
  if(view==='takimStok' && !(toolStokEnabled() && canSeeToolStok())){ view = 'list'; }
  if(view==='takimStok'){
    /* body-pad: alt gezinme çubuğu kadar boşluk — yoksa telefonda "Çıkış Yap" düğmesi çubuğun ARKASINDA
       kalıp basılamıyordu (19.10.2026, operatör bildirdi; 360×640'ta yeniden üretildi) */
    body = `<div class="body-pad">${renderToolStokOperator()}</div>`;
  } else if(view==='tadilat'){
    const sess = (tadilatForceBekleyen || tadilatYeniAl) ? null : myActiveTadilatSession();
    /* Çoklu iş izni olanlar: açık tadilatlar arasında geçiş şeridi + "Başka tadilat al" (15.12.2026) */
    const cokluSerit = (cur) => {
      if(!tadilatCokluMu()) return '';
      const acik = myAllTadilatSessions(), bek = tadilatBekleyenlerCombined(session.username).length;
      return `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:12px 16px 0">
        ${acik.map(({tadilat:st, operasyon:so})=>{
          const secili = cur && so.id===cur.id, dur = so.status==='duruş';
          return `<button class="chip ${secili?'active':''}" onclick="tadilatSec('${so.id}')" title="${esc(st.uKodu)} · ${esc(so.makine||'')}"><span class="matrix-dot" style="display:inline-block;width:8px;height:8px;margin-right:6px;background:${dur?'var(--warn)':'var(--success)'}"></span>${esc(String(so.makine||'—').split(' · ')[0])} · ${esc(st.uKodu)}</button>`;
        }).join('')}
        ${cur ? `<button class="btn-ghost" style="padding:6px 12px;font-size:12px" onclick="tadilatYeniAlAc()">${ico('plus',13)} Başka tadilat al${bek?` (${bek})`:''}</button>` : ''}
      </div>`;
    };
    if(sess && sess.operasyon.status==='duruş'){
      const { tadilat: mine, operasyon: op } = sess;
      const isTadDurus = isTadilatReason(op.duruşNedeni);
      body = cokluSerit(op) + `<div class="lock-screen" style="padding-top:40px">
        <div class="lock-label" style="color:${durusEkranBilgi(op.duruşNedeni).renk}">TADİLAT — ${isVerimlilikDisiDurus(op.duruşNedeni) ? durusEkranBilgi(op.duruşNedeni).baslik : 'DURAKLATILDI'}</div>
        <div class="lock-id">${esc(mine.uKodu)}</div>
        <div class="lock-machine">${esc(op.makine||'—')}</div>
        <div class="lock-timer" style="color:${durusEkranBilgi(op.duruşNedeni).renk}">${live(()=> op.duruşTs ? fmtElapsed(durusSayacMs(op, tadilatOpDurationBreakdown(op).netMs)) : '—:—')}</div>
        <div class="lock-meta">${op.duruşTs ? durusEkranBilgi(op.duruşNedeni).meta : 'seçim yapılıyor — duruş henüz başlamadı'}</div>
        ${durusReasonBoxHtml(op.duruşNedeni)}
        <div class="lock-actions lock-actions-nav-clear" style="display:flex;gap:10px;margin-top:24px">
          <button class="btn-start" style="width:auto;padding:13px 26px" onclick="devamEtTadilatDurus()">${ico('play',14)} Duraklatmayı Devam Ettir</button>
        </div>
        ${isTadDurus ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:18px;max-width:320px;text-align:center">İstersen Tadilat sekmesinden bekleyen başka bir işi alıp devam edebilirsin — bu iş burada duraklatılmış kalır, bitirdiğinde otomatik geri döneceksin.</div>` : ''}
      </div>`;
    } else if(sess){
      const { tadilat: mine, operasyon: op } = sess;
      const opsGecmis = tadilatOperasyonlarArray(mine).filter(o=>o.id!==op.id);
      if(tadilatDurusPickerOpen){
        body = cokluSerit(op) + `<div class="lock-screen" style="padding-top:40px">
          <div class="lock-label">TADİLATI DURAKLAT</div>
          <div class="lock-id" style="font-size:22px">${esc(mine.uKodu)}</div>
        </div>${renderDurusModal()}`;
      } else {
        body = cokluSerit(op) + `<div class="lock-screen" style="padding-top:40px">
          <div class="lock-label">TADİLAT — AKTİF</div>
          <div class="lock-id">${esc(mine.uKodu)}</div>
          ${resimBulEnabled() ? `<button class="btn-ghost" style="margin-top:4px;padding:6px 14px;font-size:11.5px" onclick="resimBul('${escJs(mine.uKodu)}')">${ico('camera',14)} Resim/Çizim Bul</button>` : ''}
          <div class="lock-machine">${esc(op.makine||'—')}</div>
          <div class="lock-timer">${live(()=> fmtElapsed(tadilatOpDurationBreakdown(op).netMs))}</div>
          <div class="lock-meta">${fmtDT(op.baslamaTs)} itibarıyla devam ediyor${opsGecmis.length>0?` · Bu, ${opsGecmis.length+1}. operasyon`:''}</div>
          <div class="lock-meta">${mine.bolum?`${esc(mine.bolum)} · `:''}${mine.adet?(tadilatOpAdet(mine, op) < tadilatToplamAdet(mine) ? `Bu operasyonda: <b>${tadilatOpAdet(mine, op)} adet</b> (talep ${esc(mine.adet)} adet)` : `Adet: ${esc(mine.adet)}`):''}</div>
          ${mine.aciklama ? `<div class="lock-note">"${esc(mine.aciklama)}"</div>` : ''}
          <div style="font-size:12px;color:var(--text-muted);margin-top:16px;max-width:320px;text-align:center">Bitirirken seç: bu iş tamamen bitti mi, yoksa devamı gelecek mi?</div>
          <div class="lock-actions lock-actions-col lock-actions-nav-clear" style="display:flex;flex-direction:column;gap:10px;margin-top:14px;width:100%;max-width:340px">
            <button class="btn-primary" style="padding:14px" onclick="tadilatBitir('${mine.id}','${op.id}',true)">${ico('stop',14)} Tamamen Bitir <span style="font-weight:400;opacity:.85">(Son Operasyon)</span></button>
            <button style="padding:14px;font-size:14px;border-radius:10px;border:2px solid var(--gunsonu);background:var(--gunsonu-med);color:var(--gunsonu);font-weight:700;cursor:pointer" onclick="tadilatBitir('${mine.id}','${op.id}',false)">${ico('pause',14)} Bu Operasyonu Bitir <span style="opacity:.85;font-weight:600">(Devamı Var)</span></button>
            ${tadilatOpAdet(mine, op) > 1 ? `<button class="btn-ghost" onclick="openTadilatKismiAktar('${mine.id}','${op.id}')" title="Hazır olan bir kısmını bir sonraki operasyona aktar">${ico('shuffle',14)} Kısmi Aktar <span style="opacity:.7;font-weight:400">(hazır olanı sıradaki operasyona ver)</span></button>` : ''}
            <button class="btn-ghost" onclick="openTadilatDurusPicker()">${ico('clock',14)} Duraklat <span style="opacity:.7;font-weight:400">(daha acil bir iş çıktıysa)</span></button>
          </div>
          ${op.kaynakEntryId ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:18px;max-width:320px;text-align:center">Hangisini seçersen seç, duraklattığın üretim işi otomatik olarak "${TADILAT_SONRASI_REASON}" duruşuna geçecek — kaldığın yerden devam edebileceksin.</div>` : ''}
          ${op.kaynakTadilatRef ? `<div style="font-size:11.5px;color:var(--tadilat-info);margin-top:18px;max-width:320px;text-align:center">Bunu bitirince, daha önce duraklattığın diğer tadilata otomatik döneceksin.</div>` : ''}
        </div>${renderTadilatKismiAktarModal()}`;
      }
    } else {
      const renderCard = (t) => {
        const expanded = tadilatExpandedIds.has(t.id);
        const gecmis = tadilatOperasyonlarArray(t).filter(o=>o.status==='tamamlandi');
        const secimAcik = tadilatMakineSecimId===t.id;
        const bekAdet = tadilatBekleyenAdet(t), digerAcik = tadilatAktifOperasyonlar(t);   // kısmi aktar: bir kısmı başka operasyonda
        return `<div class="card">
          <div class="card-header" style="cursor:pointer" onclick="toggleTadilatExpand('${t.id}')"><span class="card-id" style="color:var(--warn)">${ico('hourglass',13)} ${esc(t.uKodu)}${tadilatKisaLabel(t)?` <span style="color:var(--text-muted);font-weight:400;font-size:.75em">${esc(tadilatKisaLabel(t))}</span>`:''}</span><span class="card-meta">${expanded?`${ico('chevronUp',12)} gizle`:`${ico('chevronDown',12)} detay`}</span></div>
          ${bekAdet < tadilatToplamAdet(t) ? `<div style="font-size:12px;color:var(--tadilat-info);font-weight:600;margin:2px 0 8px">${ico('shuffle',13)} ${bekAdet} adet sıradaki operasyonu bekliyor${digerAcik.length ? ` · diğer ${digerAcik.reduce((s,o)=>s+tadilatOpAdet(t,o),0)} adet ${digerAcik.map(o=>esc(String(o.makine||'').split(' · ')[0])).join(', ')}'de devam ediyor` : ''}</div>` : ''}
          ${expanded ? `
            <div style="font-size:12.5px;color:var(--text-muted);margin:6px 0 8px">${t.talepEdenKisi?`${esc(t.talepEdenKisi)} · `:''}${t.bolum?`${esc(t.bolum)} · `:''}${t.adet?`Adet: ${esc(t.adet)}`:''}</div>
            <div style="font-size:13px;margin-bottom:8px">${esc(t.aciklama)}</div>
            ${gecmis.length>0 ? `<div style="font-size:11.5px;color:var(--accent);margin-bottom:10px">${ico('repeat',13)} ${gecmis.length} operasyon tamamlandı, devamı bekleniyor</div>` : ''}
            ${resimBulEnabled() ? `<button class="btn-ghost" style="padding:6px 14px;font-size:11.5px;margin-bottom:8px" onclick="event.stopPropagation(); resimBul('${escJs(t.uKodu)}')">${ico('camera',14)} Resim/Çizim Bul</button>` : ''}
          ` : ''}
          ${secimAcik ? `
            <div style="background:var(--panel-alt);border:1px solid var(--border);border-radius:8px;padding:10px;margin-bottom:8px">
              <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Hangi makinede yapılacak?</div>
              ${favMakineCipleri(getAllowedMachines(), '', v=>`document.getElementById('tad-al-makine-${t.id}').value='${escJs(v)}'`)}
              <input id="tad-al-makine-${t.id}" list="tadilat-makine-options" placeholder="Makine seç" value="${esc(tadilatKaynakMakine())}" style="margin-bottom:8px">
              <div style="display:flex;gap:8px">
                <button class="btn-primary" style="flex:1" onclick="tadilatAl('${t.id}', document.getElementById('tad-al-makine-${t.id}').value)">${ico('play',14)} Başla</button>
                <button class="btn-ghost" onclick="cancelTadilatMakineSecim()">Vazgeç</button>
              </div>
            </div>
          ` : `<button class="btn-primary" onclick="openTadilatMakineSecim('${t.id}')">${ico('play',14)} Bu İşi Al ve Başla</button>`}
        </div>`;
      };
      const myAtolyeler = getUserAtolyeler(session.username);
      body = `<div class="body-pad">
        <datalist id="tadilat-makine-options">${getAllowedMachines().map(m=>`<option value="${esc(m)}">`).join('')}</datalist>
        <div style="font-size:14px;font-weight:600;margin-bottom:4px">Bekleyen Tadilat İşleri</div>
        <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:16px">Bir işi alırsan üzerinde çalışmaya başlarsın. İşi bitirirken tamamen mi bitti yoksa devamı mı var, orada seçersin.</div>
        ${tadilatYeniAl && !tadilatForceBekleyen ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--tadilat-med);border:2px solid var(--tadilat-info);border-radius:12px;padding:14px 16px;margin-bottom:16px">
          <div style="font-size:13.5px;font-weight:700;color:var(--tadilat-info)">${ico('wrench',14)} Açık tadilatların çalışmaya devam ediyor — yeni alacağın tadilatı seç.</div>
          <button class="btn-ghost" style="white-space:nowrap" onclick="tadilatYeniAlKapat()">${ico('x',14)} Vazgeç, geri dön</button>
        </div>` : ''}
        ${tadilatForceBekleyen ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--tadilat-med);border:2px solid var(--tadilat-info);border-radius:12px;padding:14px 16px;margin-bottom:16px">
          <div style="font-size:13.5px;font-weight:700;color:var(--tadilat-info)">${ico('wrench',14)} Tadilat duraklatıldı — devam edeceğin işi seç.</div>
          <button class="btn-ghost" style="white-space:nowrap" onclick="cancelTadilatInterrupt()">${ico('x',14)} İptal, geri dön</button>
        </div>` : ''}
        ${myAtolyeler.map(a=>{
          const list = tadilatBekleyenler(a);
          return `<div style="font-size:12.5px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.5px;margin:14px 0 8px">${a==='tadilat'?(ico('wrench',14)+' Tadilat Atölye'):(ico('factory',14)+' İmalat Atölye')} (${list.length})</div>
          ${list.length===0 ? `<div style="color:var(--text-muted);padding:14px 0;font-size:12.5px">Bekleyen tadilat işi yok.</div>` : list.map(renderCard).join('')}`;
        }).join('')}
      </div>`;
    }
  } else if(view==='fason'){
    const items = entriesArray().filter(e => (e.status==='devam'||e.status==='duruş') && isFasonMachine(e.makine));
    const groups = [];
    const seenG = new Set();
    items.forEach(e=>{
      if(e.groupId){
        if(seenG.has(e.groupId)) return;
        seenG.add(e.groupId);
        groups.push({ groupId:e.groupId, members: items.filter(x=>x.groupId===e.groupId) });
      } else {
        groups.push({ groupId:null, members:[e] });
      }
    });
    body = `<div class="body-pad">
      <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:16px">Fason makinelerdeki (dışarı gönderilen) tüm aktif işler — kim başlatmış olursa olsun burada görünür ve kapatılabilir.</div>
      ${groups.length===0 ? `<div class="empty-state">Fasonda bekleyen iş yok.</div>` : groups.map(g=>{
        if(g.members.length===1){
          const e = g.members[0];
          const dotColor = e.status==='duruş'?'var(--warn)':'var(--success)';
          const subInfo = e.status==='duruş' ? `Duruşta: "${esc(e.duruşNedeni)}"` : `${fmtElapsed(entryDurationBreakdown(e).netMs)} · ${esc(e.operatorUsername)} başlattı`;
          return `<div class="card" style="cursor:pointer" onclick="openActiveDetail('${e.id}')">
            <div class="card-header"><span class="card-id">${esc(e.talepNo || e.isEmriNo)}</span><span class="matrix-dot" style="background:${dotColor}"></span></div>
            ${e.talepNo ? `<div style="font-size:11px;color:var(--text-muted);margin:-4px 0 4px" class="mono">U kodu: ${esc(e.isEmriNo)}</div>` : ''}
            <div class="op-top" style="margin-bottom:6px"><span class="op-code">${esc(e.makine)}</span></div>
            <div class="op-foot">${subInfo}${e.adet?` · Adet: ${esc(e.adet)}`:''}</div>
          </div>`;
        }
        const makine = g.members[0].makine;
        const anyDurus = g.members.some(m=>m.status==='duruş');
        const dotColor = anyDurus ? 'var(--warn)' : 'var(--success)';
        return `<div class="card" style="cursor:pointer" onclick="openGroupDetail('${g.groupId}')">
          <div class="card-header"><span class="card-id">${g.members.length} İş Emri Aktif</span><span class="matrix-dot" style="background:${dotColor}"></span></div>
          <div class="op-top" style="margin-bottom:6px"><span class="op-code">${esc(makine)}</span></div>
          <div class="op-foot">${g.members.map(m=>`${esc(m.talepNo || m.isEmriNo)} (${m.status==='duruş'?'duruşta':fmtElapsed(entryDurationBreakdown(m).netMs)})`).join(', ')}</div>
        </div>`;
      }).join('')}
    </div>`;
  } else if(view==='new'){
    const allowed = getAllowedMachines();
    const canCoklu = !!(STATE.operators[session.username]||{}).cokluIsEmri;
    // Telefonda form iki adıma bölünüyor: (1) iş emri + makine, (2) adet + detay + başlat.
    // Masaüstünde tek sayfa olarak kalıyor (twoStep=false).
    const twoStep = isPhone();
    const s1 = !twoStep || newStep===1;
    const s2 = !twoStep || newStep===2;
    const stepBar = twoStep ? `<div style="display:flex;align-items:center;gap:10px;margin-bottom:18px">
        <div style="flex:1;height:4px;border-radius:2px;background:var(--accent)"></div>
        <div style="flex:1;height:4px;border-radius:2px;background:${newStep===2?'var(--accent)':'var(--panel-alt)'}"></div>
        <span style="font-size:11.5px;color:var(--text-muted);white-space:nowrap">Adım ${newStep} / 2</span>
      </div>` : '';
    body = `<div class="body-pad">
      ${stepBar}
      ${s1 ? `
      ${canCoklu ? switchRow('nf-coklu-mode', newForm.cokluMode, 'Çoklu İş Emri', 'Bu makinede aynı anda birden fazla iş emri', {onchange:'toggleCokluMode(this.checked)', style:'margin-bottom:14px'}) : ''}
      ${newForm.cokluMode ? `
        <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:10px">Her iş için ayrı İş Emri No (Talep No) ve Adet gir. İstediğin kadar ekleyebilirsin.</div>
        ${newForm.cokluItems.map((it,i)=>{
          const cInfo = getTalepInfo(it.isEmriNo);
          nfAdetDoldur(it, it.isEmriNo, it.bilesen);
          /* Fason ısılda satıra Kg (toplam) da giriyor — telefonda sığmıyordu (iş emri kutusu ezildi): satır iki sıraya iner */
          const kgli = typeof fasonIsilMakinesiMi==='function' && fasonIsilMakinesiMi(newForm.makine);
          return `
          <div style="margin-bottom:10px">
          <div style="display:flex;gap:8px;align-items:flex-end${kgli?';flex-wrap:wrap':''}">
            <div class="field" style="flex:1.3;margin-bottom:0;min-width:${kgli?'150px':'0'}"><label>İ.E. No ${i+1}</label><div style="position:relative"><input id="nf-coklu-isemri-${i}" class="mono" style="padding-right:46px" placeholder="ör. 2607140006" value="${esc(it.isEmriNo)}" oninput="newForm.cokluItems[${i}].isEmriNo=this.value" onblur="render()"><button type="button" style="position:absolute;right:0;top:0;bottom:0;width:42px;display:flex;align-items:center;justify-content:center;background:transparent;border:none;color:var(--text-muted);padding:0;line-height:0" title="QR Kod Okut" onclick="openQrScanner(function(v){ newForm.cokluItems[${i}].isEmriNo=v; render(); })">${ico('camera',14)}</button></div></div>
            <div class="field" style="width:110px;margin-bottom:0;flex-shrink:0"><label>Bileşen</label><select id="nf-coklu-bilesen-${i}" onchange="newForm.cokluItems[${i}].bilesen=this.value; render()">
              <option value="" ${!it.bilesen?'selected':''}>Tek Parça</option>
              <option value="ZARF" ${it.bilesen==='ZARF'?'selected':''}>_ZARF (Çelik)</option>
              <option value="ELMAS" ${it.bilesen==='ELMAS'?'selected':''}>_ELMAS (Karbür)</option>
            </select></div>
            <div class="field" style="width:80px;margin-bottom:0;flex-shrink:0"><label>Adet</label><input id="nf-coklu-adet-${i}" inputmode="numeric" placeholder="120" value="${esc(it.adet)}" oninput="this.value=this.value.replace(/\\D/g,''); newForm.cokluItems[${i}].adet=this.value" onblur="render()"></div>
            ${typeof fasonIsilMakinesiMi==='function' && fasonIsilMakinesiMi(newForm.makine) ? `<div class="field" style="width:84px;margin-bottom:0;flex-shrink:0"><label title="Bu iş emrinin tüm parçaları birlikte">Kg (toplam)</label><input id="nf-coklu-kg-${i}" inputmode="decimal" placeholder="tart" value="${esc(it.kg||'')}" oninput="this.value=this.value.replace(/[^0-9.,]/g,''); newForm.cokluItems[${i}].kg=this.value"></div>` : ''}
            ${newForm.cokluItems.length>1 ? `<button type="button" class="btn-ghost" style="padding:10px 12px;flex-shrink:0" onclick="removeCokluItem(${i})">${ico('trash',14)}</button>` : ''}
          </div>
          ${it.isEmriNo ? (cInfo ? `<div style="font-size:11.5px;color:var(--success);margin:4px 0 0 2px">${ico('check',14)} ${esc(cInfo.malzemeKodu||'')}${cInfo.malzemeKodu&&cInfo.malzemeAdi?' · ':''}${esc(cInfo.malzemeAdi||'')}</div>` : (Object.keys(STATE.validIsEmri||{}).length>0 ? `<div style="font-size:11.5px;color:var(--warn);margin:4px 0 0 2px">${ico('alert',14)} Bu talep no listede bulunamadı</div>` : '')) : ''}
          ${(() => {
            if(!stockEnabled() || !it.isEmriNo) return '';
            const { isEmriNo: prevCode, talepNo: prevTalep } = resolveTrackingCode(it.isEmriNo, it.bilesen);
            if(!isFirstOperationFor(prevCode, prevTalep)) return '';
            const opts = stockConsumableOptions();
            if(opts.length===0) return '';
            if(typeof urunHammaddeOnSecim === 'function') urunHammaddeOnSecim(it, prevCode, prevTalep + '|' + prevCode);
            if(typeof urunParcaBoyuDoldur === 'function') urunParcaBoyuDoldur(it, prevCode);
            const selOpt = stockOptionByValue(it.stockItemId);
            const isManualInput = selOpt && (selOpt.tur==='boy' || selOpt.mode==='manuel');
            return `<div style="background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:10px;margin-top:6px">
              <div style="font-size:10.5px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">${ico('box',14)} İlk Operasyon — Hammadde</div>
              ${typeof urunHammaddeIpucuHtml === 'function' ? urunHammaddeIpucuHtml(prevCode) : ''}
              ${favHammaddeCipleri(opts, it.stockItemId, v=>`newForm.cokluItems[${i}].stockItemId='${escJs(v)}'; newForm.cokluItems[${i}].stokAra=''; render()`, q=>`newForm.cokluItems[${i}].stokAra='${escJs(q)}'; render()`)}
              ${opHammaddeAramaHtml(it.stokAra, opts, 'nf-coklu-stok-ara-'+i, `newForm.cokluItems[${i}].stokAra=this.value; render()`, v=>`newForm.cokluItems[${i}].stockItemId='${escJs(v)}'; newForm.cokluItems[${i}].stokAra=''; render()`, 'op:'+i)}
              <div style="display:flex;gap:6px;margin-bottom:${isManualInput?'6px':'0'}">
                <select id="nf-coklu-stok-${i}" onchange="newForm.cokluItems[${i}].stockItemId=this.value; render()" style="flex:1;margin-bottom:0">
                  <option value="">Hammadde tüketilmiyor</option>
                  ${opts.map(o=>`<option value="${o.value}" ${it.stockItemId===o.value?'selected':''}>${esc(o.label)}</option>`).join('')}
                </select>
                ${selOpt ? favYildizHtml('hammadde', selOpt.itemId, true) : ''}
                <button type="button" class="btn-ghost" style="padding:8px 10px;flex-shrink:0" title="QR Okut" onclick="stockScanUygula(function(v){ newForm.cokluItems[${i}].stockItemId=v; })">${ico('camera',14)}</button>
              </div>
              ${selOpt ? (isManualInput
                ? (selOpt.tur==='boy'
                  ? `<input id="nf-coklu-stok-miktar-${i}" type="number" inputmode="decimal" placeholder="1 parçanın boyu (${esc(selOpt.birim||'mm')})" value="${esc(it.stockMiktar)}" oninput="newForm.cokluItems[${i}].stockMiktar=this.value; kesimOzetGuncelle('nf-coklu-kesim-${i}', this.value, newForm.cokluItems[${i}].adet, ${String(it.stockItemId||'').includes('::')?'false':'true'}, newForm.cokluItems[${i}].stockItemId)">
                     <div id="nf-coklu-kesim-${i}" style="font-size:11px;color:var(--text-muted);margin-top:4px">${esc(kesimOzetYazi(it.stockMiktar, it.adet, !String(it.stockItemId||'').includes('::'), it.stockItemId))}</div>`
                  : `<input id="nf-coklu-stok-miktar-${i}" type="number" placeholder="Kullanılan miktar" value="${esc(it.stockMiktar)}" oninput="newForm.cokluItems[${i}].stockMiktar=this.value">`)
                : `<div style="font-size:11px;color:var(--text-muted)">Otomatik: Adet kadar (${esc(it.adet||'?')} ${esc(selOpt.birim||'')}) düşülecek</div>`) : ''}
            </div>`;
          })()}
          </div>
        `}).join('')}
        <button type="button" class="btn-ghost" style="margin-bottom:14px" onclick="addCokluItem()">+ İş Emri Ekle</button>
      ` : `
        <div style="display:flex;gap:8px;align-items:flex-end">
          <div class="field" style="flex:1;margin-bottom:0;min-width:0"><label>İ.E. No</label><div style="position:relative"><input id="nf-isemri" class="mono" style="padding-right:46px" placeholder="ör. 2607140006" value="${esc(newForm.isEmriNo)}" oninput="newForm.isEmriNo=this.value" onblur="render()"><button type="button" style="position:absolute;right:0;top:0;bottom:0;width:42px;display:flex;align-items:center;justify-content:center;background:transparent;border:none;color:var(--text-muted);padding:0;line-height:0" title="QR Kod Okut" onclick="openQrScanner(function(v){ newForm.isEmriNo=v; render(); })">${ico('camera',14)}</button></div></div>
          <div class="field" style="width:130px;margin-bottom:0;flex-shrink:0"><label>Bileşen</label><select id="nf-bilesen" onchange="newForm.bilesen=this.value; render()">
            <option value="" ${!newForm.bilesen?'selected':''}>Tek Parça</option>
            <option value="ZARF" ${newForm.bilesen==='ZARF'?'selected':''}>_ZARF (Çelik)</option>
            <option value="ELMAS" ${newForm.bilesen==='ELMAS'?'selected':''}>_ELMAS (Karbür)</option>
          </select></div>
        </div>
        ${(() => {
          const info = getTalepInfo(newForm.isEmriNo);
          nfAdetDoldur(newForm, newForm.isEmriNo, newForm.bilesen);
          const lines = [];
          if(newForm.isEmriNo){
            if(info) lines.push(`<div style="font-size:11.5px;color:var(--success)">${ico('check',14)} ${esc(info.malzemeKodu||'')}${info.malzemeKodu&&info.malzemeAdi?' · ':''}${esc(info.malzemeAdi||'')}</div>`);
            else if(Object.keys(STATE.validIsEmri||{}).length>0) lines.push(`<div style="font-size:11.5px;color:var(--warn)">${ico('alert',14)} Bu talep no listede bulunamadı</div>`);
          }
          if(newForm.bilesen) lines.push(`<div style="font-size:11.5px;color:var(--text-muted)">Kaydedilecek kod: <b class="mono" style="color:var(--accent)">${esc(newForm.isEmriNo||'…')}${BILESEN_SUFFIX[newForm.bilesen]}</b></div>`);
          /* Karbür kesim planı varsa tek satırlık şerit — planlamacının yaptığı plan makinenin
             başında da görünsün. Kayıt yoksa hiçbir şey basmaz; okuma hedefli ve tek seferlik. */
          if(typeof karburOzetSerit === 'function'){
            const kSerit = karburOzetSerit(newForm.isEmriNo);
            if(kSerit) lines.push(kSerit);
          }
          if(!newForm.bilesen && newForm.isEmriNo){
            const incomplete = incompleteBilesenBranches(newForm.isEmriNo);
            if(incomplete.length>0){
              const msg = incomplete.map(x=>`_${x.suf} (${BILESEN_LABEL[x.suf]}) ${x.durum}`).join(' ve ');
              lines.push(`<div style="font-size:11.5px;color:var(--danger)">⛔ Tamamlanmamış: ${esc(msg)} — birleştirme başlatılamaz</div>`);
            }
          }
          return lines.length ? `<div style="margin:8px 0 14px 2px;display:flex;flex-direction:column;gap:3px">${lines.join('')}</div>` : '';
        })()}
        ${(() => {
          if(!stockEnabled() || !newForm.isEmriNo) return '';
          const { isEmriNo: previewCode, talepNo: previewTalep } = resolveTrackingCode(newForm.isEmriNo, newForm.bilesen);
          if(!isFirstOperationFor(previewCode, previewTalep)) return '';
          const opts = stockConsumableOptions();
          if(opts.length===0) return '';
          if(typeof urunHammaddeOnSecim === 'function') urunHammaddeOnSecim(newForm, previewCode, previewTalep + '|' + previewCode);
          if(typeof urunParcaBoyuDoldur === 'function') urunParcaBoyuDoldur(newForm, previewCode);
          const selOpt = stockOptionByValue(newForm.stockItemId);
          const isManualInput = selOpt && (selOpt.tur==='boy' || selOpt.mode==='manuel');
          return `<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px;margin-bottom:14px">
            <div style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">${ico('box',14)} İlk Operasyon — Kullanılan Hammadde</div>
            ${typeof urunHammaddeIpucuHtml === 'function' ? urunHammaddeIpucuHtml(previewCode) : ''}
            ${favHammaddeCipleri(opts, newForm.stockItemId, v=>`newForm.stockItemId='${escJs(v)}'; newForm.stokAra=''; render()`, q=>`newForm.stokAra='${escJs(q)}'; render()`)}
            ${opHammaddeAramaHtml(newForm.stokAra, opts, 'nf-stok-ara', "newForm.stokAra=this.value; render()", v=>`newForm.stockItemId='${escJs(v)}'; newForm.stokAra=''; render()`, 'op')}
            <div style="display:flex;gap:6px;margin-bottom:${isManualInput?'8px':'0'}">
              <select id="nf-stok-item" onchange="newForm.stockItemId=this.value; render()" style="flex:1;margin-bottom:0">
                <option value="">Hammadde tüketilmiyor</option>
                ${opts.map(o=>`<option value="${o.value}" ${newForm.stockItemId===o.value?'selected':''}>${esc(o.label)}</option>`).join('')}
              </select>
              ${selOpt ? favYildizHtml('hammadde', selOpt.itemId, true) : ''}
              <button type="button" class="btn-ghost" style="padding:8px 10px;flex-shrink:0" title="QR Okut" onclick="stockScanUygula(function(v){ newForm.stockItemId=v; })">${ico('camera',14)}</button>
            </div>
            ${selOpt ? (isManualInput
              ? (selOpt.tur==='boy'
                ? `<label for="nf-stok-miktar" style="font-size:11.5px;font-weight:600;color:var(--text-muted);display:block;margin-bottom:4px">1 parçanın boyu (${esc(selOpt.birim||'mm')})</label>
                   <input id="nf-stok-miktar" type="number" inputmode="decimal" placeholder="ör. 25" value="${esc(newForm.stockMiktar)}" oninput="newForm.stockMiktar=this.value; kesimOzetGuncelle('nf-kesim-ozet', this.value, document.getElementById('nf-adet')?.value ?? newForm.adet, ${String(newForm.stockItemId||'').includes('::')?'false':'true'}, newForm.stockItemId)"${(newForm.ekCubuklar||[]).length ? ' onblur="render()"' : ''}>
                   <div id="nf-kesim-ozet" style="font-size:11.5px;color:var(--text-muted);margin-top:4px${(newForm.ekCubuklar||[]).length ? ';display:none' : ''}">${esc(kesimOzetYazi(newForm.stockMiktar, newForm.adet, !String(newForm.stockItemId||'').includes('::'), newForm.stockItemId))}</div>
                   ${nfEkCubukHtml()}`
                : `<input id="nf-stok-miktar" type="number" placeholder="Kullanılan miktar (${esc(selOpt.birim||'')})" value="${esc(newForm.stockMiktar)}" oninput="newForm.stockMiktar=this.value">`)
              : `<div style="font-size:11.5px;color:var(--text-muted)">Otomatik: Adet kadar (${esc(newForm.adet||'?')} ${esc(selOpt.birim||'')}) düşülecek</div>`) : ''}
          </div>`;
        })()}
      `}
      <div class="field"><label>Çalışılan Makine</label>
        ${favMakineCipleri(allowed, newForm.makine, v=>`newForm.makine='${escJs(v)}'; render()`)}
        <div style="display:flex;gap:8px">
          <input id="nf-makine" list="makine-options" placeholder="Yazmaya başla… ör. TES" value="${esc(newForm.makine)}" oninput="newForm.makine=this.value" onblur="render()" onfocus="this.select()" style="flex:1">
          ${allowed.includes(newForm.makine) ? favYildizHtml('makine', newForm.makine, true) : ''}
          <button type="button" class="btn-ghost" title="Temizle" onclick="newForm.makine=''; render(); const el=document.getElementById('nf-makine'); if(el){el.focus();}">${ico('x',14)}</button>
        </div>
        <datalist id="makine-options">${allowed.map(m=>`<option value="${esc(m)}">`).join('')}</datalist>
      </div>
      ${(() => {
        const cand = machineHandoffCandidate(newForm.makine);
        if(!cand) return '';
        const groupCount = cand.groupId ? entriesArray().filter(x=>x.groupId===cand.groupId && (x.status==='devam'||x.status==='duruş')).length : 1;
        const durumTxt = cand.status==='duruş' ? `Duruşta: "${esc(cand.duruşNedeni||'')}"` : `${fmtElapsed(entryDurationBreakdown(cand).netMs)} çalışıyor`;
        return `<div style="background:var(--warn-soft);border:1px solid var(--warn-border);border-radius:10px;padding:14px;margin-bottom:14px">
          <div style="font-size:12.5px;color:var(--warn);font-weight:600;margin-bottom:6px">${ico('alert',14)} Bu makinede yarım kalmış ${groupCount>1?`${groupCount} iş emri`:'bir iş'} var</div>
          <div style="font-size:13px;margin-bottom:2px"><span class="mono" style="color:var(--accent)">${esc(cand.talepNo || cand.isEmriNo)}</span>${groupCount>1?` +${groupCount-1} daha`:''} · ${esc(cand.operatorUsername)} · ${esc(cand.operatorName)}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px">${durumTxt}${cand.adet?` · Adet: ${esc(cand.adet)}`:''}</div>
          <button type="button" class="btn-ghost" style="border-color:var(--warn);color:var(--warn)" onclick="devralIs('${cand.id}')">↺ ${groupCount>1?'Tümünü Devral':'Bu İşi Devral'} (Kaldığı Yerden Devam Et)</button>
        </div>`;
      })()}
      ${typeof acilUyariFormHtml==='function' ? acilUyariFormHtml(newForm.makine) : ''}
      ${twoStep ? `<button type="button" class="btn-start" onclick="goNewStep2()">Devam → Adet ve Başlat</button>` : ''}
      ` : ''}
      ${s2 ? `
      ${twoStep ? `<button type="button" class="btn-ghost" style="margin-bottom:16px" onclick="setNewStep(1)">← Geri · iş emri ve makine</button>` : ''}
      ${nfSerbestMalzemeGoster() ? `
      ${stockEnabled() ? `<div style="font-size:11.5px;color:var(--text-muted);margin:-4px 0 8px">Hammadde listede yoksa buraya yaz — şef sonra listeden bağlar.</div>` : ''}
      <div class="field"><label>Malzeme Cinsi (opsiyonel)</label><input id="nf-malzeme-cinsi" placeholder="ör. 4Mo1 ıslahlı" value="${esc(newForm.malzemeCinsi)}" oninput="newForm.malzemeCinsi=this.value"></div>
      <div class="field"><label>Çap ve Boy (opsiyonel)</label><input id="nf-cap-boy" placeholder="ör. Ø26 x 200" value="${esc(newForm.capBoy)}" oninput="newForm.capBoy=this.value"></div>` : ''}
      ${!newForm.cokluMode ? `<div class="field"><label>Adet${nfAdetEtiket()}</label><input id="nf-adet" inputmode="numeric" placeholder="ör. 120" value="${esc(newForm.adet)}" oninput="this.value=this.value.replace(/\\D/g,''); newForm.adet=this.value" onblur="render()"></div>
      ${nfAdetFarkHtml()}
      ${typeof fasonIsilMakinesiMi==='function' && fasonIsilMakinesiMi(newForm.makine) ? `<div class="field"><label>Kg (toplam) <span style="text-transform:none;font-weight:500;letter-spacing:0;color:var(--text-muted)">— parçaların hepsi birlikte</span></label><input id="nf-fason-kg" inputmode="decimal" placeholder="tart, ör. 4,1" value="${esc(newForm.fasonKg||'')}" oninput="this.value=this.value.replace(/[^0-9.,]/g,''); newForm.fasonKg=this.value"></div>` : ''}` : ''}
      ${(twoStep && !newForm.cokluMode) ? `<div style="display:flex;gap:8px;margin:-6px 0 16px">${[10,50,100,250,500].map(n=>`<button type="button" class="chip" style="flex:1;text-align:center;padding:11px 4px" onclick="setAdetQuick(${n})">${n}</button>`).join('')}</div>` : ''}
      <div class="field"><label>Not (opsiyonel)</label><textarea id="nf-not" style="min-height:60px" placeholder="Serbest not" oninput="newForm.not=this.value">${esc(newForm.not)}</textarea></div>
      ${(()=>{ /* Düzeltme (rework) işi — iş emrinin kayıtlı bir hatası varsa (06.10.2026) */
        if(newForm.cokluMode || !newForm.isEmriNo || typeof kaliteAcikHatalar!=='function') return '';
        const t = resolveTrackingCode(newForm.isEmriNo, newForm.bilesen), ref = { isEmriNo: t.isEmriNo, talepNo: t.talepNo };
        const hatalar = kaliteAcikHatalar(ref); if(!hatalar.length) return '';
        const makine = (document.getElementById('nf-makine')||{}).value || newForm.makine || '';
        const anahtar = t.isEmriNo+'|'+makine;
        if(newForm.duzeltmeOto!==anahtar){ newForm.duzeltmeOto = anahtar; const o = kaliteDuzeltmeOnerisi(ref, makine); if(o){ newForm.duzeltme = true; newForm.duzeltmeRef = o; } }
        return `${switchRow('nf-duzeltme', newForm.duzeltme, 'Düzeltme (rework) işi', 'Bir hatanın düzeltmesi — süresi ayrıca sayılır', {onchange:'newForm.duzeltme=this.checked; render()', style:'margin-bottom:10px'})}
          ${newForm.duzeltme ? `<div class="field" style="margin-top:-4px"><label>Hangi hatanın düzeltmesi?</label><select id="nf-duzeltme-ref" onchange="newForm.duzeltmeRef=this.value">
            ${hatalar.map(h=>`<option value="${esc(h.ref)}" ${newForm.duzeltmeRef===h.ref?'selected':''}>${esc(h.etiket)}</option>`).join('')}
            <option value="" ${newForm.duzeltmeRef===''?'selected':''}>Listede yok</option></select></div>` : ''}`;
      })()}
      ${switchRow('nf-son-operasyon', newForm.sonOperasyon, 'Son Operasyon', 'Bitince iş rotası kapanır', {onchange:'newForm.sonOperasyon=this.checked', style:'margin-bottom:14px'})}
      ${typeof oncekiNotlarFormHtml==='function' ? oncekiNotlarFormHtml() : ''}
      <button class="btn-start" onclick="baslat()">${ico('play',14)} Başla (saat otomatik)</button>
      ` : ''}
    </div>`;
  } else if(view==='gecmis'){
    const myEntries = entriesArray()
      .filter(e => e.operatorUsername===session.username)
      .filter(e => (!gecmisFrom || dateKey(e.startTs)>=gecmisFrom) && (!gecmisTo || dateKey(e.startTs)<=gecmisTo))
      .filter(e => !gecmisSearch || e.isEmriNo.toLowerCase().includes(gecmisSearch.toLowerCase()) || (e.talepNo||'').toLowerCase().includes(gecmisSearch.toLowerCase()));
    const myTadilatOps = [];
    tadilatArray().forEach(t=>{
      tadilatOperasyonlarArray(t).forEach(o=>{
        if(o.operatorUsername!==session.username) return;
        myTadilatOps.push({
          id: 'tad-'+t.id+'-'+o.id, isEmriNo: t.uKodu, talepNo: t.uKodu,
          makine: o.makine||'', startTs: o.baslamaTs, endTs: o.bitisTs||null,
          status: o.status==='tamamlandi' ? 'tamamlandi' : (o.status==='duruş' ? 'duruş' : 'devam'),
          duruşToplamMs: o.duruşToplamMs||0, excludedMs: o.excludedMs||0, duruşNedeni: o.duruşNedeni||null, duruşTs: o.duruşTs||null,
          _isTadilat: true, _sonOperasyon: !!o.sonOperasyon,
          malzemeCinsi: t.kisaAciklama || t.aciklama || ''
        });
      });
    });
    const myTadilatOpsFiltered = myTadilatOps
      .filter(e => (!gecmisFrom || dateKey(e.startTs)>=gecmisFrom) && (!gecmisTo || dateKey(e.startTs)<=gecmisTo))
      .filter(e => !gecmisSearch || e.isEmriNo.toLowerCase().includes(gecmisSearch.toLowerCase()));
    const myAll = [...myEntries, ...myTadilatOpsFiltered].sort((a,b)=>b.startTs-a.startTs);
    body = `<div class="body-pad">
      <div class="field"><label>İş Emri No / Talep No Ara</label><input id="gecmis-search" class="mono" placeholder="ör. 2607140006" value="${esc(gecmisSearch)}" oninput="setGecmisSearch(this.value)"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <input type="date" class="filter-input" style="flex:1;min-width:130px" value="${esc(gecmisFrom)}" onchange="setGecmisFrom(this.value)" title="Başlangıç">
        <input type="date" class="filter-input" style="flex:1;min-width:130px" value="${esc(gecmisTo)}" onchange="setGecmisTo(this.value)" title="Bitiş">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
        <button class="chip" onclick="setGecmisPreset(7)">Son 7 Gün</button>
        <button class="chip" onclick="setGecmisPreset(30)">Son 30 Gün</button>
        ${(gecmisFrom||gecmisTo||gecmisSearch) ? `<button class="btn-ghost" onclick="clearGecmisFilter()">${ico('x',14)} Temizle</button>` : ''}
      </div>
      ${myAll.length===0 ? `<div class="empty-state">Bu aralıkta kayıt yok.</div>` : myAll.map(e=>{
        if(e._isTadilat){
          const durT = e.endTs ? fmtDur(entryDurationBreakdown(e).netMs)+' çalışma' : fmtElapsed(entryDurationBreakdown(e).netMs)+' (sürüyor)';
          const statusLabelT = e.status==='tamamlandi' ? (e._sonOperasyon?'Tadilat Tamamlandı':'Operasyon Bitti (Devamı Var)') : 'Tadilat — Devam Ediyor';
          return `<div class="card" style="border-color:var(--tadilat-info);border-left:4px solid var(--tadilat-info);cursor:pointer" onclick="openTadilatHistoryDetail('${e.id}')">
            <div class="card-header"><span class="card-id" style="color:var(--tadilat-info)">${ico('wrench',14)} ${esc(e.isEmriNo)}</span><span class="card-meta">${dateKey(e.startTs)}</span></div>
            ${e.malzemeCinsi ? `<div style="font-size:11.5px;color:var(--text-muted);margin:-4px 0 4px">${esc(e.malzemeCinsi)}</div>` : ''}
            <div class="op-top"><span class="op-code">${esc(e.makine||'—')}</span></div>
            <div class="op-foot">${ico('clock',14)} ${fmtDT(e.startTs)} → ${e.endTs?fmtDT(e.endTs):'—'} · ${durT}</div>
            <div style="margin-top:6px;font-size:12px;font-weight:600;color:var(--tadilat-info)">${statusLabelT}</div>
          </div>`;
        }
        const statusColor = e.status==='devam'?'var(--accent)':e.status==='duruş'?'var(--warn)':'var(--success)';
        const statusLabel = e.status==='devam'?'Devam Ediyor':e.status==='duruş'?'Duruşta':'Tamamlandı';
        const dur = e.endTs ? fmtDur(entryDurationBreakdown(e).netMs)+' çalışma' : (e.status==='devam' ? fmtElapsed(entryDurationBreakdown(e).netMs)+' (sürüyor)' : '—');
        return `<div class="card" style="cursor:pointer" onclick="openEntryDetail('${e.id}')">
          <div class="card-header"><span class="card-id">${esc(e.talepNo || e.isEmriNo)}</span><span class="card-meta">${dateKey(e.startTs)}</span></div>
          ${e.talepNo ? `<div style="font-size:11.5px;color:var(--text-muted);margin:-4px 0 4px" class="mono">U kodu: ${esc(e.isEmriNo)}</div>` : ''}
          <div class="op-top"><span class="op-code">${esc(e.makine||'—')}</span></div>
          <div class="op-foot">${ico('clock',14)} ${fmtDT(e.startTs)} → ${e.endTs?fmtDT(e.endTs):'—'} · ${dur}</div>
          <div style="margin-top:6px;font-size:12px;font-weight:600;color:${statusColor}">${statusLabel}</div>
          ${e.sonrakiMakine ? `<div style="margin-top:2px;font-size:11.5px;color:var(--text-muted)">${ico('chevronRight',12)} Sıradaki: <span style="color:var(--accent);font-weight:600">${esc(e.sonrakiMakine)}</span></div>` : ''}
        </div>`;
      }).join('')}
      ${entryDetailId ? renderEntryDetailModal() : ''}
      ${tadilatHistoryDetailId ? renderTadilatHistoryDetailModal() : ''}
    </div>`;
  } else if(view==='settings'){
    const chev = `<span class="chev">${ico('chevronRight',17)}</span>`;
    const pushOn = pushPermissionState==='granted' && !(STATE.operators[session.username]||{}).pushMuted;
    body = `<div class="body-pad">
      <div class="set-card" style="display:flex;align-items:center;gap:13px">
        <span class="avatar">${esc(initials(session.displayName))}</span>
        <span>
          <span style="display:block;font-size:16px;font-weight:700">${esc(session.displayName)}</span>
          <span style="display:block;font-size:12px;color:var(--text-muted);margin-top:2px">${esc(session.username)} · ${myRoleLabel()}</span>
        </span>
      </div>

      <div class="set-sec">GÖRÜNÜM</div>
      <div class="theme-pick">
        ${themeOptHtml('dark','Koyu','#0B0D10','#0B0D10')}
        ${themeOptHtml('light','Açık','#ffffff','#ffffff')}
        ${themeOptHtml('system','Sistem','#0B0D10','#ffffff')}
      </div>

      <div style="display:flex;flex-direction:column;gap:9px;margin-top:14px">
        ${pushConfigured() ? (
          pushPermissionState==='denied'
            ? `<div class="set-card" style="border-color:var(--danger)"><div style="font-size:14px;font-weight:600;margin-bottom:4px">${ico('bell',15)} Bildirimler kapalı</div><div style="font-size:12px;color:var(--text-muted);margin-bottom:10px">${esc(pushBlockedInstructions())}</div><button class="btn-ghost" style="font-size:12px;padding:6px 12px" onclick="enablePushNotifications()">🔄 Ayarı değiştirdim, tekrar dene</button></div>`
            : switchRow('set-push', pushOn, 'Bildirimler', pushOn ? 'Uzun duruş hatırlatması açık' : 'Uzun duruş hatırlatması', { ok:true, onchange:'onPushToggle(this)' })
        ) : ''}
        <button class="set-row" onclick="togglePwPanel()">${ico('lock',17)} Şifre değiştir ${pwOpen?'<span class="chev">−</span>':chev}</button>
        ${pwOpen ? `<div class="set-card">
          <div class="field"><label>Mevcut Şifre</label><input id="pw-current" type="password" placeholder="••••"></div>
          <div class="field"><label>Yeni Şifre (max 8 hane, sadece rakam)</label><input id="pw-next" type="password" inputmode="numeric" maxlength="8" placeholder="ör. 4821"></div>
          <div class="field" style="margin-bottom:12px"><label>Yeni Şifre (tekrar)</label><input id="pw-confirm" type="password" inputmode="numeric" maxlength="8" placeholder="ör. 4821"></div>
          <button class="btn-primary" onclick="changePassword()">${ico('check',15)} Şifreyi Güncelle</button>
        </div>` : ''}
        <button class="set-row" onclick="openSendMessage()">${ico('mail',17)} Mesaj / öneri gönder ${chev}</button>
      </div>

      ${renderMyPushHistoryList()}

      <button class="btn-ghost" style="width:100%;margin-top:26px;min-height:52px;border-color:var(--danger);color:var(--danger);font-size:15px;font-weight:700" onclick="doLogout()">${ico('logout',16)} Çıkış Yap</button>
    </div>`;
  } else {
    const mine = myActiveEntries();
    // Aynı groupId'ye sahip kayıtları TEK kart olarak göster (çoklu iş emri).
    const groups = [];
    const seenGroups = new Set();
    mine.forEach(e=>{
      if(e.groupId){
        if(seenGroups.has(e.groupId)) return;
        seenGroups.add(e.groupId);
        groups.push({ groupId: e.groupId, members: mine.filter(x=>x.groupId===e.groupId) });
      } else {
        groups.push({ groupId: null, members: [e] });
      }
    });
    body = `<div class="body-pad">`;
    // Madde 3+4 ile ilgili "gölgede kalan iş" riskine karşı: tadilat sonrası ayar bekleyen
    // işler sadece arka planda durmasın, operatör buraya her girdiğinde göze çarpsın.
    const bekleyenAyar = mine.filter(e => e.status==='duruş' && e.duruşNedeni===TADILAT_SONRASI_REASON);
    if(bekleyenAyar.length>0){
      body += `<div class="notice" style="--nc:var(--tadilat-info)">
        <div class="notice-title">${ico('wrench',14)} Devam Etmeyi Bekleyen ${bekleyenAyar.length} Duraklatılmış İş Var</div>
        ${bekleyenAyar.map(e=>`
          <div class="notice-row" onclick="openActiveDetail('${e.id}')">
            <div><span class="mono" style="color:var(--accent);font-weight:700">${esc(e.talepNo || e.isEmriNo)}</span> <span style="font-size:11.5px;color:var(--text-muted)">${esc(e.makine)}</span></div>
            <span style="font-size:11.5px;color:var(--tadilat-info)">Tadilat sonrası ayar →</span>
          </div>
        `).join('')}
      </div>`;
    }
    // Bir operatör aynı anda birden fazla iş açık bırakıp (ör. çoklu iş izni olan biri tadilatı
    // kapattım sanıp üstüne yeni bir üretim işi de açarsa) birini unutabiliyor — hepsini tek
    // bakışta gösteren bir uyarı + tadilatları da bu listeye dahil ediyoruz, sadece Tadilat
    // sekmesinde gizli kalmasın. Kesinti zinciri yüzünden BİRDEN FAZLA yarım tadilat olabilir
    // (biri aktif, diğerleri duraklatılmış) — hepsi ayrı ayrı listeleniyor.
    const myTadilatSessions = myAllTadilatSessions();
    const totalActiveCount = groups.length + myTadilatSessions.length;
    if(totalActiveCount>1){
      body += `<div class="notice">
        <div class="notice-title">${ico('alert',14)} Aynı anda ${totalActiveCount} aktif işin var</div>
        <div class="notice-sub">${groups.length>0?(ico('factory',13)+` ${groups.length} üretim işi`):''}${groups.length>0 && myTadilatSessions.length>0?' · ':''}${myTadilatSessions.length>0?(ico('wrench',13)+` ${myTadilatSessions.length} tadilat`):''}</div>
      </div>`;
    }
    if(groups.length===0 && myTadilatSessions.length===0) body += `<div class="empty-state">Henüz aktif işlem yok.<br><span style="font-size:12px">"+ Yeni Kayıt" ile bir makine başlat.</span></div>`;
    myTadilatSessions.forEach(({tadilat: mt, operasyon: mop})=>{
      const isPaused = mop.status==='duruş';
      body += `<div class="card" style="cursor:pointer;border-color:${isPaused?'var(--warn)':'var(--tadilat-info)'};border-left:4px solid ${isPaused?'var(--warn)':'var(--tadilat-info)'}" onclick="tadilatSeciliOpId='${mop.id}'; tadilatYeniAl=false; setView('tadilat')">
        <div class="card-header"><span class="card-id" style="color:${isPaused?'var(--warn)':'var(--tadilat-info)'}">${ico('wrench',14)} ${esc(mt.uKodu)}</span><span class="matrix-dot" style="background:${isPaused?'var(--warn)':'var(--tadilat-info)'}"></span></div>
        <div class="op-top" style="margin-bottom:6px"><span class="op-code">${esc(mop.makine||'—')}</span></div>
        <div class="op-foot">${isPaused ? (mop.duruşTs ? `${live(()=> fmtElapsed(durusSayacMs(mop, tadilatOpDurationBreakdown(mop).netMs)))} ${durusEkranBilgi(mop.duruşNedeni).sabit ? 'çalışıldı' : 'duruşta'} · "${esc(mop.duruşNedeni)}"` : `seçim yapılıyor · "${esc(mop.duruşNedeni)}"`) : `${live(()=> fmtElapsed(tadilatOpDurationBreakdown(mop).netMs))} çalışıyor · Tadilat${mt.adet?` · Adet: ${esc(mt.adet)}`:''}`}</div>
      </div>`;
    });
    groups.forEach(g=>{
      if(g.members.length===1){
        const e = g.members[0];
        const dotColor = e.status==='duruş'?'var(--warn)':'var(--success)';
        const subInfo = e.status==='duruş' ? `Duruşta: "${esc(e.duruşNedeni)}"` : `${live(()=> fmtElapsed(entryDurationBreakdown(e).netMs))} çalışıyor`;
        body += `<div class="card" style="cursor:pointer" onclick="openActiveDetail('${e.id}')">
          <div class="card-header"><span class="card-id">${esc(e.talepNo || e.isEmriNo)}</span><span class="matrix-dot" style="background:${dotColor}"></span></div>
          ${e.talepNo ? `<div style="font-size:11px;color:var(--text-muted);margin:-4px 0 4px" class="mono">U kodu: ${esc(e.isEmriNo)}</div>` : ''}
          <div class="op-top" style="margin-bottom:6px"><span class="op-code">${esc(e.makine)}</span></div>
          <div class="op-foot">${subInfo}${e.adet?` · Adet: ${esc(e.adet)}`:''}</div>
        </div>`;
      } else {
        const makine = g.members[0].makine;
        const anyDurus = g.members.some(m=>m.status==='duruş');
        const dotColor = anyDurus ? 'var(--warn)' : 'var(--success)';
        body += `<div class="card" style="cursor:pointer" onclick="openGroupDetail('${g.groupId}')">
          <div class="card-header"><span class="card-id">${g.members.length} İş Emri Aktif</span><span class="matrix-dot" style="background:${dotColor}"></span></div>
          <div class="op-top" style="margin-bottom:6px"><span class="op-code">${esc(makine)}</span></div>
          <div class="op-foot">${g.members.map(m=>`${esc(m.talepNo || m.isEmriNo)} (${m.status==='duruş'?'duruşta':live(()=> fmtElapsed(entryDurationBreakdown(m).netMs))})`).join(', ')}</div>
        </div>`;
      }
    });
    body += `</div>`;
  }

  return `<div class="root-mobile theme-${resolvedTheme()}">${header}${body}${bottomNavHtml()}${messagesModalOpen ? renderMessagesModal() : ''}${sendMsgOpen ? renderSendMessageModal() : ''}${resimAramaOpen ? renderResimAramaModal() : ''}${typeof fasonIsilModal!=='undefined' && fasonIsilModal && fasonIsilModal.mod ? renderFasonIsilModal() : ''}</div>`;
}

/* İlk Operasyon hammadde araması (01.10.2026). CANİAS listesi yüklenince bu açılır liste 118
   seçeneğe çıktı (adet kalemleri + her çubuk ayrı satır). Şef keserken sistemin her yerdeki
   gibi yazıyor ("4140 25", "b13 kalın", %joker%) ve altta çıkan satıra dokunuyor; açılır liste
   olduğu gibi duruyor. Puanlama kalem üzerinden (hammaddeAra, js/catalog.js), satır metni
   seçeneğin kendi etiketi — boy kalemde hangi çubuk ve kaç mm kaldığı görünsün. */
function opHammaddeAramaHtml(deger, opts, inputId, yazJs, secJs, hedef){
  const q = String(deger||'');
  let liste = '';
  if(q.trim()){
    const adaylar = opts.map(o=>({ ...((stockItems||{})[o.itemId]||{}), id:o.value, _o:o }));
    const s = hammaddeAra(adaylar, q);
    liste = hammaddeSonucListesiHtml(s.slice(0,6).map(x=>({ metin: x._o.label, alt:'', onclick: secJs(x._o.value) })), s.length, { metin: q, hedef });
  }
  return `<input id="${inputId}" placeholder="Yaz: 4140 25 · b13 kalın" value="${esc(q)}" oninput="${yazJs}" style="margin-bottom:6px">${liste}`;
}

/* ==================== YENİ KAYIT SADELEŞTİ (25.11.2026, kullanıcı) ====================
   "Hammaddeyi zaten en başta seçiyoruz; malzeme cinsi, çap ve boy tekrar sorulmasın. Adam bir parçanın boyunu
   yazacak, adedi yazacak, geçecek. Adet de Malzeme Bekleyenler gibi otomatik gelsin. Adetle tüketilen hammaddede
   çap-boy hiç çıkmasın." → Malzeme Cinsi / Çap ve Boy yalnız ilk operasyonda hammadde SEÇİLMEDİYSE (listede yoksa)
   görünür — şefin Hammaddesiz listesinde "Operatör yazdı" olarak çıkar. Stok takibi kapalıysa eskisi gibi. */
function nfIlkOpMu(raw, bilesen){
  if(!String(raw || '').trim()) return false;
  const t = resolveTrackingCode(raw, bilesen);
  return isFirstOperationFor(t.isEmriNo, t.talepNo);
}
function nfSerbestMalzemeGoster(){
  if(!stockEnabled() || !stockConsumableOptions().length) return true;
  const satirlar = newForm.cokluMode ? (newForm.cokluItems || []) : [newForm];
  return satirlar.some(x => String(x.isEmriNo || '').trim() && x.bilesen !== 'ELMAS' && !x.stockItemId && nfIlkOpMu(x.isEmriNo, x.bilesen));
}
/* ADET KENDİLİĞİNDEN GELİR. İlk operasyonda iş emri listesinden (CANIAS "İ.E. TALEP"); sonraki operasyonlarda
   ÖNCEKİ operasyondan (25.11.2026, kullanıcı: "sonraki operasyondaki adet bir öncekiyle aynı olmalı, ondan
   fazlasını çıkaramaz"). Önceki = kısmi aktarılmış bekleyen parti varsa onun adedi, yoksa aynı iş emrinin (dalın)
   EN SON kaydının adedi. Toplanmıyor: canlı veride önceki makinede birden çok kayıt olan 245 geçişin 206'sında
   sonraki operasyon son kaydın adediyle başlamış (aynı işi yeniden başlatma, ör. 3+3 → 3), toplamla yalnız 11'i.
   Operatörün elle yazdığı adet, iş emri değişse de ezilmez (yalnız boşsa ya da önceki otomatik değer duruyorsa). */
function nfIeListe(raw){ const i = getTalepInfo(raw); return Math.round(Number(i && i.ieMiktar) || 0); }
function nfOncekiAdet(raw, bilesen){
  if(!String(raw || '').trim()) return 0;
  const t = resolveTrackingCode(raw, bilesen); if(!t.isEmriNo) return 0;
  const p = findPendingParti(t.isEmriNo); if(p) return Math.round(Number(p.adet) || 0);
  const tal = String(t.talepNo || '').trim().toUpperCase(), ie = String(t.isEmriNo).toUpperCase(), base = baseIsEmriNo(ie), anaMi = base === ie;
  let son = null;
  for(const e of entriesArray()){   // eşleşme isFirstOperationFor ile aynı: ana kod dalların kayıtlarını da görür (birleşme)
    const es = tal ? (String(e.talepNo || '').trim().toUpperCase() === tal && (e.isEmriNo === t.isEmriNo || (anaMi && baseIsEmriNo(e.isEmriNo) === base)))
                   : e.isEmriNo === t.isEmriNo;
    if(es && (!son || (Number(e.startTs) || 0) > (Number(son.startTs) || 0))) son = e;
  }
  return son ? Math.round(Number(son.adet) || 0) : 0;
}
function nfAdetKaynagi(raw, bilesen){
  return nfIlkOpMu(raw, bilesen) ? { n: nfIeListe(raw), kaynak: 'liste' } : { n: nfOncekiAdet(raw, bilesen), kaynak: 'onceki' };
}
function nfAdetDoldur(hedef, raw, bilesen){
  const anahtar = String(raw || '').trim().toUpperCase() + '|' + (bilesen || '');
  if(!String(raw || '').trim() || hedef.adetOto === anahtar) return;
  hedef.adetOto = anahtar;   // aynı iş emrinde yeniden çizimde elle yazılan adede dokunulmaz; iş emri değişince yeni adet gelir
  const elle = String(hedef.adet || '').trim() && String(hedef.adet) !== String(hedef.adetOtoDeger || '');
  const n = nfAdetKaynagi(raw, bilesen).n;
  if(n > 0) hedef.adet = String(n);
  else if(!elle) hedef.adet = '';   // adet bilinmiyorsa elle yazılan kalır
  hedef.adetOtoDeger = n > 0 ? String(n) : '';
}
function nfAdetEtiket(){
  const k = nfAdetKaynagi(newForm.isEmriNo, newForm.bilesen);
  return k.n > 0 ? ` <span style="text-transform:none;letter-spacing:0;font-weight:500;color:var(--text-muted)">· ${k.kaynak === 'liste' ? 'listede' : 'önceki operasyon'} ${k.n}</span>` : '';
}
/* Değiştirildiyse onay sorulmaz, yalnız uyarı (Malzeme Bekleyenler'deki metnin aynısı) */
function nfAdetFarkYazi(k, girilen){
  const l = k.n, g = Math.round(Number(girilen) || 0);
  if(!(l > 0) || !(g > 0) || l === g) return '';
  if(k.kaynak === 'liste') return typeof malzemeIeFarkYazi === 'function' ? malzemeIeFarkYazi(l, g) : '';
  return 'Önceki operasyon adedi ' + l + ' olan işin adedi ' + g + ' olarak değiştirilecek' + (g > l ? ' (önceki operasyondan fazla)' : ' (eksik yapılacak)');
}
function nfAdetFarkHtml(){
  if(newForm.cokluMode || !String(newForm.isEmriNo || '').trim()) return '';
  const y = nfAdetFarkYazi(nfAdetKaynagi(newForm.isEmriNo, newForm.bilesen), newForm.adet);
  return y ? `<div style="font-size:12px;color:var(--warn-text, var(--warn));font-weight:600;margin:-6px 0 12px">${ico('alert',12)} ${esc(y)}</div>` : '';
}

/* Birden çok çubuktan kesim (07.12.2026) — bkz. cubukDagilimi (js/state.js). Seçili çubuğun altında
   "+ Başka çubuktan da kes": aynı kalemin diğer çubukları + kaç adet. Kalan adet seçili çubuktan. */
function nfEkCubukSecenekleri(sel){
  const [iid, lid] = String(sel || '').split('::'); const it = (stockItems || {})[iid];
  if(!it || !lid || it.tur !== 'boy') return [];
  return lotsArray(it).filter(l => l.id !== lid && (Number(l.boy) || 0) > 0).map(l => ({ value: iid + '::' + l.id, label: lotYazi(l, it.birim) }));
}
function nfEkCubukEkle(){ newForm.ekCubuklar = (newForm.ekCubuklar || []).concat([{ deger: '', adet: '1' }]); render(); }
function nfEkCubukSil(i){ (newForm.ekCubuklar || []).splice(i, 1); render(); }
function nfEkCubukHtml(){
  const f = newForm, sec = nfEkCubukSecenekleri(f.stockItemId);
  const [iid] = String(f.stockItemId || '').split('::');
  f.ekCubuklar = (f.ekCubuklar || []).filter(e => !e.deger || String(e.deger).split('::')[0] === iid);   // kalem değişince eski satırlar düşer
  const ek = f.ekCubuklar;
  if(!sec.length) return '';
  const it = stockItems[iid], b = esc((it && it.birim) || 'mm');
  const satirlar = ek.map((e, i) => `<div style="display:flex;gap:6px;align-items:center;margin-top:6px">
      <select id="nf-ek-cubuk-${i}" onchange="newForm.ekCubuklar[${i}].deger=this.value; render()" style="flex:1;margin-bottom:0;min-width:0">
        <option value="">Çubuk seç…</option>
        ${sec.map(o => `<option value="${esc(o.value)}" ${o.value === e.deger ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
      </select>
      <input id="nf-ek-adet-${i}" inputmode="numeric" style="width:70px;margin-bottom:0" placeholder="adet" value="${esc(e.adet || '')}" oninput="this.value=this.value.replace(/\\D/g,''); newForm.ekCubuklar[${i}].adet=this.value" onblur="render()">
      <span style="font-size:11.5px;color:var(--text-muted)">adet</span>
      <button type="button" class="btn-ghost" style="padding:8px 10px;flex-shrink:0" title="Kaldır" onclick="nfEkCubukSil(${i})">${ico('trash', 14)}</button>
    </div>`).join('');
  let ozet = '';
  if(ek.some(e => e.deger)){
    const d = cubukDagilimi(f.stockItemId, ek, f.adet);
    const pb = Number(String(f.stockMiktar || '').replace(',', '.')) || 0;
    ozet = d.hata ? `<div style="font-size:11.5px;color:var(--danger);margin-top:6px">${ico('alert', 13)} ${esc(d.hata)}</div>`
      : `<div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;display:flex;flex-direction:column;gap:2px">${d.satirlar.map((s, i) => {
          const l = lotBul(s.deger), k = kesimToplami(pb, s.adet, s.deger), kalan = l ? Math.round(((Number(l.boy) || 0) - k.toplam) * 100) / 100 : null;
          return `<span>${i === 0 ? 'Seçili' : 'Ek'} çubuk <b>${esc(l ? lotYazi(l, it.birim) : '?')}</b>: ${s.adet} × ${pb || '?'} ${b}${k.kesimPayi ? ' + ' + k.kesimPayi + ' pay' : ''} = ${pb ? k.toplam : '?'} ${b}${pb && kalan != null ? ` → <b style="color:${kalan < 0 ? 'var(--danger)' : 'var(--success)'}">${kalan} ${b} kalır</b>` : ''}</span>`; }).join('')}</div>`;
  }
  return `<div style="margin-top:8px">
    ${satirlar}${ozet}
    ${ek.length < sec.length ? `<button type="button" class="btn-ghost" style="width:auto;padding:6px 12px;margin-top:6px;font-size:12px" onclick="nfEkCubukEkle()">${ico('plus', 13)} Başka çubuktan da kes</button>` : ''}
  </div>`;
}
