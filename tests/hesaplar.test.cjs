/* Hesap testleri (13.10.2026) — çalıştırma:  node --test tests/
   Bu oturumda canlıda bulunan hesap hatalarının (verimlilik, malzeme ihtiyacı, reçete) tekrar
   etmemesi için: her test gerçek bir hatanın ya da bir kullanıcı kararının küçük örneğidir.
   Tarihler: 2026-10-05 Pazartesi … 2026-10-11 Pazar. Vardiya 08:00–17:30, 540 dk. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { uygulamaYukle, ts, DK, SA } = require('./_uygulama.cjs');

const A = uygulamaYukle();
const SIMDI = ts('2026-11-01 12:00');     // tüm test günleri geçmişte kalsın (bugün kısmi hesabı devreye girmesin)
function kayitlar(liste){
  const e = {}; liste.forEach((x, i) => { e['k' + i] = { status: 'tamamlandi', operatorUsername: 'OP1', operatorName: 'Op Bir', isEmriNo: 'UC1', talepNo: 'T1', ...x }; });
  A.ata('nowTick', SIMDI);
  A.ata('STATE.entries', e);
}
const analiz = (bas, son) => A.ctx.computeAnalizData(bas, son, 'tumu');
const op = (d, u = 'OP1') => d.perOperator.find(o => o.operatorUsername === u);
const makine = (d, kod) => d.perMachine.find(m => m.code === kod);

/* ==================== VERİMLİLİK ==================== */
test('geç gelen, duruşa hiç basmayan operatör %100 çıkmaz (M. Kurt hatası)', () => {
  kayitlar([{ makine: 'UT04 · Torna', startTs: ts('2026-10-05 10:00'), endTs: ts('2026-10-05 17:30') }]);
  const o = op(analiz('2026-10-05', '2026-10-05'));
  assert.equal(o.workMin, 450);
  assert.equal(o.availMin, 540);
  assert.equal(o.verimlilik, 83);   // eski formül çalışma/(çalışma+duruş) = %100 veriyordu
});

test('iki güne yayılan iş (Gün Sonu ile) her güne kendi payı kadar yazılır', () => {
  const gs = ts('2026-10-05 17:30'), sure = 14.5 * SA;
  kayitlar([{ makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-06 17:30'),
    excludedMs: sure, excludedLog: [{ ts: gs, sureMs: sure, neden: A.ctx.GUN_SONU_REASON }] }]);
  const o = op(analiz('2026-10-05', '2026-10-06'));
  const pzt = o.days.find(d => d.tarih === '2026-10-05'), sal = o.days.find(d => d.tarih === '2026-10-06');
  assert.equal(pzt.workMin, 570); assert.equal(sal.workMin, 570);   // eskiden hepsi Pazartesi'ye yığılıyordu
  assert.equal(o.verimlilik, 100);
});

test('kapatılmayan kayıt başladığı güne yığılmaz, uzun koşu uyarısı verir', () => {
  kayitlar([{ makine: 'UT04 · Torna', startTs: ts('2026-10-09 08:00'), endTs: ts('2026-10-12 09:00') }]);   // Cuma → Pazartesi
  const d = analiz('2026-10-09', '2026-10-12');
  const o = op(d);
  assert.equal(o.days.find(x => x.tarih === '2026-10-09').workMin, 960);   // eskiden Cuma'ya ~3800 dk
  assert.equal(o.days.find(x => x.tarih === '2026-10-12').workMin, 540);
  assert.ok(makine(d, 'UT04').hasPhysicalAnomaly, 'uzun koşu işaretlenmeli');
  assert.ok(o.verimlilik <= 100);
});

test('aynı anda iki makine: operatör süresi bir kez, paralel ayrı', () => {
  kayitlar([
    { makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 17:30') },
    { makine: 'UT05 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 17:30') }
  ]);
  const d = analiz('2026-10-05', '2026-10-05'), o = op(d);
  assert.equal(o.workMin, 570);       // eskiden 1140
  assert.equal(o.paralelMin, 570);
  assert.equal(makine(d, 'UT04').workMin, 570);
  assert.equal(makine(d, 'UT05').workMin, 570);
});

test('duruş kendi saatiyle düşülür', () => {
  kayitlar([{ makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 17:30'),
    duruşToplamMs: 60 * DK, durusLog: [{ ts: ts('2026-10-05 10:00'), sureMs: 60 * DK, neden: 'Arıza' }] }]);
  const o = op(analiz('2026-10-05', '2026-10-05'));
  assert.equal(o.workMin, 510);
  assert.equal(o.durusMin, 60);
  assert.equal(o.verimlilik, 94);
});

test('makine paydası yalnız hafta içi günler (Cumartesi-Pazar hariç)', () => {
  kayitlar([{ makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 16:30') }]);
  const m = makine(analiz('2026-10-05', '2026-10-11'), 'UT04');
  assert.equal(m.availMin, 5 * 540);   // eskiden 7 × 540
  assert.equal(m.verimlilik, 19);
});

test('gece de çalışan makine %100\'ü aşmaz (vardiya dışı = fazla mesai)', () => {
  kayitlar([{ makine: 'C02 · CNC', startTs: ts('2026-10-05 00:00'), endTs: ts('2026-10-06 00:00') }]);
  const m = makine(analiz('2026-10-05', '2026-10-05'), 'C02');
  assert.equal(m.workMin, 1440);
  assert.equal(m.overtimeMin, 900);    // 870 vardiya dışı + 30 öğle arası (540 aşımı)
  assert.equal(m.verimlilikRaw, 100);
});

/* Grup kayıtlarını ELLE yazmak yerine uygulamanın kendi finishGrup'u üretir (dış inceleme K4/H1:
   eski test tam bitiş saati veriyordu, finishGrup ise adet payına göre kısaltılmış saat yazıyor). */
function grupBitir(uyeler, bitis, eskiBicim){
  const e = {}; uyeler.forEach((x, i) => { e['g' + i] = { status: 'devam', operatorUsername: 'OP1', operatorName: 'Op Bir', talepNo: 'T' + i, groupId: 'g1', ...x }; });
  A.ata('nowTick', SIMDI);
  A.ata('STATE.entries', e);
  let yazilan = null;
  const eskiDB = A.calistir('DB'), eskiNow = Date.now;
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return Promise.resolve(); } }) });
  A.ctx.toast = () => {}; A.ctx.render = () => {};
  A.ata('session', { username: 'OP1', displayName: 'Op Bir' });
  Date.now = () => bitis;
  try{ A.ctx.finishGrup('g1', null, null); } finally { Date.now = eskiNow; A.ata('DB', eskiDB); }
  const son = JSON.parse(JSON.stringify(e));
  Object.entries(yazilan).forEach(([yol, v]) => { const [, id, alan] = yol.split('/'); son[id][alan] = v; });
  if(eskiBicim) Object.values(son).forEach(x => { delete x.gercekBitisTs; delete x.grupPayi; });   // 13.10 öncesi kayıtlar
  A.ata('STATE.entries', son);
  return son;
}

test('grup bitirme: makine ve operatör süresi gerçek süre (H1)', () => {
  const son = grupBitir([
    { makine: 'UT04 · Torna', isEmriNo: 'UC1', adet: 10, startTs: ts('2026-10-05 08:00') },
    { makine: 'UT04 · Torna', isEmriNo: 'UC2', adet: 10, startTs: ts('2026-10-05 08:00') }
  ], ts('2026-10-05 09:40'));
  assert.equal(son.g0.endTs, ts('2026-10-05 08:50'), 'endTs adet payına göre kısaltılmış kalır (kayıt başına toplamlar)');
  const d = analiz('2026-10-05', '2026-10-05');
  assert.equal(makine(d, 'UT04').workMin, 100);   // eskiden 50
  assert.equal(op(d).workMin, 100);
});

test('grup bitirme: 13.10 öncesi kayıtlarda da gerçek süre geri hesaplanır', () => {
  grupBitir([
    { makine: 'UT04 · Torna', isEmriNo: 'UC1', adet: 30, startTs: ts('2026-10-05 08:00') },
    { makine: 'UT04 · Torna', isEmriNo: 'UC2', adet: 10, startTs: ts('2026-10-05 08:30') }
  ], ts('2026-10-05 10:00'), true);
  assert.equal(makine(analiz('2026-10-05', '2026-10-05'), 'UT04').workMin, 120);   // 08:00–10:00
});

test('hafta sonu çalışması fazla mesai', () => {
  kayitlar([{ makine: 'UT04 · Torna', startTs: ts('2026-10-10 09:00'), endTs: ts('2026-10-10 12:00') }]);   // Cumartesi
  const g = op(analiz('2026-10-10', '2026-10-10')).days[0];
  assert.equal(g.haftaIci, false);
  assert.equal(g.overtimeMin, 180);
  assert.equal(g.availMin, 180);
});

/* ==================== MALZEME BEKLEYEN ==================== */
test('çubukta ihtiyaç = parça boyu × İ.E. + testere payı (2344 Ø66 hatası)', () => {
  const ih = A.ctx.malzemeIhtiyac;
  assert.equal(ih({ birim: 'mm', gerekenMiktar: 60, ieMiktar: 2 }), 126);   // eskiden 66
  assert.equal(ih({ birim: 'mm', gerekenMiktar: 45, ieMiktar: 0 }), 48);    // miktar bilinmiyorsa 1
  assert.equal(ih({ birim: 'adet', gerekenMiktar: 12, ieMiktar: 3 }), 12);  // adet kalemde toplamdır, pay yok
  assert.equal(A.ctx.malzemeGerekenYazi({ birim: 'mm', gerekenMiktar: 60, ieMiktar: 2 }), '60 mm × 2 = 120 mm');
});

test('rezerve yalnız aynı hammaddenin AKTİF kayıtları; taslak toplamı istek no\'suzlardan', () => {
  A.ata('malzemeBekleyen', {
    a: { hammaddeId: 'H1', birim: 'mm', gerekenMiktar: 60, ieMiktar: 2, durum: 'bekliyor', talepNo: '2609180021', mamulAdi: 'M12X35 KALIP', isaretTs: 1 },
    b: { hammaddeId: 'H1', birim: 'mm', gerekenMiktar: 65, ieMiktar: 3, durum: 'bekliyor', talepNo: '2609180020', mamulAdi: 'M12x40 KALIP', isaretTs: 2, caniasIstekNo: '26090535' },
    c: { hammaddeId: 'H1', birim: 'mm', gerekenMiktar: 50, ieMiktar: 3, durum: 'karsilandi', talepNo: 'X', isaretTs: 3 },
    d: { hammaddeId: 'H2', birim: 'mm', gerekenMiktar: 99, ieMiktar: 1, durum: 'bekliyor', talepNo: 'Y', isaretTs: 4 }
  });
  assert.equal(A.ctx.malzemeRezerve('H1'), 126 + 204);
  assert.equal(A.ctx.mbTaslakMetni('H1'), '2609180021 M12X35 KALIP\n\nTOPLAM GEREKLİ: 126 MM\n\n1000 MM\n\n874 MM STOK KALACAKTIR');
});

test('malzeme siparişi: +500 mm pay, tam metreye yukarı; Excel satırı', () => {
  assert.equal(A.ctx.mbSiparisMm(2950), 4000);
  assert.equal(A.ctx.mbSiparisMm(3500), 4000);
  assert.equal(A.ctx.mbSiparisMm(3501), 5000);
  assert.equal(A.ctx.mbSiparisAdet(148), 200);   // en az 50 adet stok kalır
  assert.equal(A.ctx.mbSiparisAdet(149), 200);
  assert.equal(A.ctx.mbSiparisAdet(150), 200);
  assert.equal(A.ctx.mbSiparisAdet(151), 250);
  assert.equal(A.ctx.mbSiparisAdet(42), 100);
  A.ata('stockItems', { H1: { kod: '4140', cap: 'Ø65', canias: 'KLPHM000221', birim: 'mm' }, H2: { kod: 'X', birim: 'mm' } });
  A.ata('malzemeBekleyen', {
    a: { hammaddeId: 'H1', birim: 'mm', gerekenMiktar: 2950, ieMiktar: 1, durum: 'bekliyor', talepNo: '2611060036', mamulAdi: 'YPB37003 B37 SABIT KALIP KONTRA SAPLAMASI', isaretTs: 5 },
    b: { hammaddeId: 'H2', birim: 'mm', gerekenMiktar: 10, ieMiktar: 1, durum: 'bekliyor', talepNo: 'Y', isaretTs: 1 }
  });
  const g = A.ctx.mbExcelGruplari();
  assert.equal(JSON.stringify(g.map(x => [x.hid, x.kod])), JSON.stringify([['H2', ''], ['H1', 'KLPHM000221']]));
  const s = JSON.parse(JSON.stringify(A.ctx.mbExcelSatirlari(g.filter(x => x.kod), new Date(2026, 10, 9, 12).getTime())));
  assert.equal(s.length, 2);
  assert.equal(JSON.stringify([s[1][0], s[1][1], s[1][2], s[1][4], s[1][6]]), JSON.stringify(['KLPHM000221', 2, 1, 180, 'AD']));
  assert.equal(s[1][3].t, 'n');
  // 2950 + 3 mm testere payı = 2953 → +500 → 4000
  assert.equal(s[1][5], '2611060036 YPB37003 B37 SABIT KALIP KONTRA SAPLAMASI\n\nTOPLAM GEREKLİ: 2953 MM\n\n4000 MM\n\n1047 MM STOK KALACAKTIR');
  // adetli kalem (kama/parmak): pay yok, 50'lik dilime yukarı, Excel MIKTAR = sipariş adedi
  A.ata('stockItems', { K1: { kod: 'KAMA', canias: 'KLPHM000385', birim: 'adet' } });
  A.ata('malzemeBekleyen', {
    k: { hammaddeId: 'K1', birim: 'adet', gerekenMiktar: 671, ieMiktar: 3, durum: 'bekliyor', talepNo: '2611060039', mamulAdi: 'C-PARMAK', isaretTs: 1 }
  });
  const k = JSON.parse(JSON.stringify(A.ctx.mbExcelSatirlari(A.ctx.mbExcelGruplari(), new Date(2026, 10, 9, 12).getTime())));
  assert.equal(k[1][2], 750);
  assert.equal(k[1][5], '2611060039 C-PARMAK (671 adet)\n\nTOPLAM GEREKLİ: 671 ADET\n\n750 ADET\n\n79 ADET STOK KALACAKTIR');
});

test('satın almaya mail: 15 günden uzun bekleyen siparişler, istek no + hammadde başına bir blok', () => {
  const gun = 864e5, simdi = new Date(2026, 10, 11, 9).getTime();
  A.ata('stockItems', { H1: { kod: '3343', cap: 'Ø26', isim: '3343 Ø26 HSS CELIK', birim: 'mm', tur: 'boy' }, H2: { kod: '2344', cap: 'Ø51', isim: '2344 Ø51 CELIK', birim: 'mm', tur: 'boy' } });
  A.ata('malzemeIstek', {
    '26100287_H1': { istekNo: '26100287', hammaddeId: 'H1', miktar: 2000, birim: 'mm', durum: 'acik', acilisTs: simdi - 30 * gun },
    '26090535_H2': { istekNo: '26090535', hammaddeId: 'H2', miktar: 8000, gelen: 3600, birim: 'mm', durum: 'acik', acilisTs: simdi - 30 * gun }
  });
  A.ata('malzemeBekleyen', {
    a: { hammaddeId: 'H1', birim: 'mm', gerekenMiktar: 25, ieMiktar: 5, durum: 'bekliyor', talepNo: '2609280018', mamulAdi: 'ADPT-M8', isaretTs: simdi - 36 * gun - 3600e3, caniasIstekNo: '26100287' },
    b: { hammaddeId: 'H2', birim: 'mm', gerekenMiktar: 55, ieMiktar: 6, durum: 'bekliyor', talepNo: '2609280008', mamulAdi: 'M8 KALIP', isaretTs: simdi - 20 * gun, caniasIstekNo: '26090535' },
    c: { hammaddeId: 'H2', birim: 'mm', gerekenMiktar: 50, ieMiktar: 2, durum: 'bekliyor', talepNo: '2609280007', mamulAdi: 'M6 KALIP', isaretTs: simdi - 10 * gun, caniasIstekNo: '26090535' },
    d: { hammaddeId: 'H2', birim: 'mm', gerekenMiktar: 50, ieMiktar: 2, durum: 'bekliyor', talepNo: 'YENI', isaretTs: simdi - 40 * gun },           // istek no yok → mail değil
    e: { hammaddeId: 'H1', birim: 'mm', gerekenMiktar: 50, ieMiktar: 2, durum: 'bekliyor', talepNo: 'TAZE', isaretTs: simdi - 5 * gun, caniasIstekNo: '26999999' } // 5 gün → değil
  });
  const l = A.ctx.mmGecikenSiparisler(simdi);
  assert.equal(JSON.stringify(l.map(s => [s.no, s.gun, s.kayitlar.length])), JSON.stringify([['26100287', 36, 1], ['26090535', 20, 2]]));
  const m = A.ctx.mmMetin(l);
  assert.ok(m.includes('1) 3343 Ø26 HSS CELIK – 2000 mm\n   36 gündür bekliyor\n   İstek no: 26100287\n   İstek tarihi: 12.10.2026\n   Bekleyen iş emirleri (1):'), m);
  assert.ok(m.includes('2) 2344 Ø51 CELIK – 8000 mm\n   20 gündür bekliyor (3600 mm geldi, 4400 mm bekleniyor)'), m);
  assert.ok(m.includes('   - 2609280008 M8 KALIP\n   - 2609280007 M6 KALIP'), m);
  assert.ok(m.startsWith('Merhabalar,\n\nAşağıdaki 2 satın alma isteğimiz 15 günden uzun'), m);
});

test('takım otomatik sipariş:alt limitte olan, istek no\'suz, işaretli kalem Excel\'e girer', () => {
  A.ata('toolCatalog', {
    T1: { ad: '0.2 PARMAK FREZE MİCRO', canias: 'U0003644', altLimit: 3, siparisMiktari: 10, otoSiparis: true },
    T2: { ad: 'MATKAP', canias: 'U0003192', altLimit: 2, otoSiparis: true },                 // sipariş miktarı yok → alt limit
    T3: { ad: 'YETERLİ', canias: 'U1', altLimit: 2, siparisMiktari: 5, otoSiparis: true },
    T4: { ad: 'SİPARİŞTE', canias: 'U2', altLimit: 2, siparisMiktari: 5, otoSiparis: true },
    T5: { ad: 'İŞARETSİZ', canias: 'U3', altLimit: 9, siparisMiktari: 5 },
    T6: { ad: 'KODSUZ', altLimit: 2, siparisMiktari: 5, otoSiparis: true }
  });
  A.ata('toolStock', { T1: { miktar: 3 }, T2: { miktar: 0 }, T3: { miktar: 7 }, T4: { miktar: 1, otoIstekNo: '26110400' }, T5: { miktar: 0 }, T6: { miktar: 0 } });
  const l = A.ctx.takimOtoListe();
  assert.equal(JSON.stringify(l.map(x => [x.it.id, x.durum])), JSON.stringify([['T6', 'gerekli'], ['T2', 'gerekli'], ['T1', 'gerekli'], ['T4', 'sipariste'], ['T3', 'yeterli']]));
  const e = A.ctx.takimOtoExcelListesi();
  assert.equal(JSON.stringify(e.uygun.map(x => x.it.id)), JSON.stringify(['T2', 'T1']));
  assert.equal(JSON.stringify(e.kodsuz.map(x => x.it.id)), JSON.stringify(['T6']));
  const s = JSON.parse(JSON.stringify(A.ctx.takimOtoExcelSatirlari(e.uygun, new Date(2026, 10, 11, 12).getTime())));
  assert.equal(JSON.stringify([s[2][0], s[2][1], s[2][2], s[2][4], s[2][6]]), JSON.stringify(['U0003644', 2, 10, 180, 'AD']));
  assert.equal(s[1][2], 2);
  assert.equal(s[2][5], '0.2 PARMAK FREZE MİCRO\n\nSTOK: 3 ADET\nALT LİMİT: 3 ADET\nSİPARİŞ: 10 ADET');
});

/* ==================== MALİYET ==================== */
function maliyetKur(P){
  A.ata('maliyetDurum.veri', { surumler: [{ ts: 0, p: A.ctx.maliyetVarsayilan() }, { ts: 1, p: P }] });
  A.ata('_maliyetOnbellek', {});
}
function parametre(){
  const P = A.ctx.maliyetVarsayilan();
  P.kur = { mod: 'elle', usd: 40, eur: 45 };
  P.gruplar.find(g => g.key === 'torna').dk = 10;
  P.celik = [{ tur: '2344', fiyat: 5, para: 'EUR', yogunluk: 7.85, isil: '' }];
  P.isil = [{ tur: 'Islah', fiyat: 20, para: 'TRY' }];
  return P;
}
const isEmri = (ana, ek) => ({ talep: 'T1', uKodu: 'UC1', finishedAt: ts('2026-10-05 12:00'), ana, zarf: [], elmas: [], dalli: false, adet: 2,
  hmRaw: { kaynak: 'stok', kalemler: [{ kod: '2344 Ø66', birim: 'mm', cap: 'Ø66', miktar: 126 }] }, karburRaw: [], ...ek });
const kg126 = Math.PI * 33 * 33 * 126 * 7.85 / 1e6;

test('maliyet: boş parametre sürümü atlanır, işçilik + çelik + birim doğru', () => {
  maliyetKur(parametre());
  const e = { id: 'k0', makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 09:40'), status: 'tamamlandi', isEmriNo: 'UC1' };
  kayitlar([e]);
  const m = A.ctx.maliyetHesapla(isEmri([e]), true);
  assert.ok(Math.abs(m.iscilik - 1000) < 0.01, 'işçilik 100 dk × 10 ₺');
  assert.ok(Math.abs(m.celik.kg - kg126) < 1e-9);
  assert.ok(Math.abs(m.celik.tutar - kg126 * 5 * 45) < 1e-6);
  assert.ok(Math.abs(m.birim - m.toplam / 2) < 1e-9);
});

test('maliyet: fason ısıl işlemde seçilen tür kg × fiyat', () => {
  maliyetKur(parametre());
  const t = { id: 'k0', makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 09:00'), status: 'tamamlandi', isEmriNo: 'UC1' };
  const f = { id: 'k1', makine: 'FII01 · Fason Isıl İşlem', startTs: ts('2026-10-05 09:00'), endTs: ts('2026-10-05 10:00'), status: 'tamamlandi', isEmriNo: 'UC1', fasonIsilTur: ['Islah'] };
  kayitlar([t, f]);
  const m = A.ctx.maliyetHesapla(isEmri([t, f]), true);
  assert.ok(Math.abs(m.isil.tutar - kg126 * 20) < 1e-6);
});

test('maliyet: grupta süre üyelere bir kez bölünür — eski ve yeni kayıt (H1)', () => {
  maliyetKur(parametre());
  [false, true].forEach(eski => {
    const son = grupBitir([
      { makine: 'UT04 · Torna', isEmriNo: 'UC1', adet: 10, startTs: ts('2026-10-05 08:00') },
      { makine: 'UT04 · Torna', isEmriNo: 'UC2', adet: 10, startTs: ts('2026-10-05 08:00') }
    ], ts('2026-10-05 09:40'), eski);
    A.ata('_maliyetOnbellek', {});
    const m = A.ctx.maliyetHesapla(isEmri([{ id: 'g0', ...son.g0 }]), true);
    assert.ok(Math.abs(m.iscilik - 500) < 0.01, (eski ? 'eski' : 'yeni') + ' kayıt: 100 dk / 2 = 50 dk × 10 ₺ (eskiden 250)');
  });
});

test('maliyet: hepsi hurda olan işte birim maliyet yok (H4)', () => {
  maliyetKur(parametre());
  const e = { id: 'k0', makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 09:00'), status: 'tamamlandi', isEmriNo: 'UC1',
    uygunsuzluklar: { u1: { karar: 'hurda', adet: 2 } } };
  kayitlar([e]);
  const m = A.ctx.maliyetHesapla(isEmri([e]), true);
  assert.equal(m.saglam, 0); assert.equal(m.birim, null);
});

test('maliyet: kayıt düzeltilince önbellek yenilenir (H2)', () => {
  maliyetKur(parametre());
  const e = { id: 'k0', makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 09:40'), status: 'tamamlandi', isEmriNo: 'UC1' };
  kayitlar([e]);
  const once = A.ctx.maliyetHesapla(isEmri([e]), true).iscilik;
  const e2 = { ...e, duruşToplamMs: 60 * DK, durusLog: [{ ts: ts('2026-10-05 08:10'), sureMs: 60 * DK, neden: 'Arıza' }] };
  kayitlar([e2]);   // yeni STATE.entries referansı — aynı iş emri, aynı bitiş
  const sonra = A.ctx.maliyetHesapla(isEmri([e2]), true).iscilik;
  assert.ok(Math.abs(once - 1000) < 0.01 && Math.abs(sonra - 400) < 0.01, `önce ${once}, sonra ${sonra}`);
});

test('maliyet: kur günü yerel güne göre (H8)', () => {
  const P = parametre(); P.kur = { mod: 'otomatik', usd: 0, eur: 0 };
  A.ata('maliyetKurSeri', { seri: { '2026-10-05': { usd: 40, eur: 45 }, '2026-10-06': { usd: 41, eur: 46 } } });
  const k = A.ctx.maliyetKur(ts('2026-10-06 01:30'), P);   // UTC'de hâlâ 5 Ekim
  assert.equal(k.tarih, '2026-10-06');
  A.ata('maliyetKurSeri', null);
});

test('karbür: çubuktan uzun parça seçenek dışı (H6)', () => {
  const r = A.ctx.karburPack({ boy: 156 }, [{ boy: 160 }, { boy: 50 }]);
  assert.equal(r.sigmayan, 1);
});

test('malzeme: İ.E. miktarı yoksa ekranda belli (H7)', () => {
  assert.match(A.ctx.malzemeGerekenYazi({ birim: 'mm', gerekenMiktar: 45, ieMiktar: 0 }), /İ\.E\. miktarı yok/);
});

/* ==================== CANİAS KODU AYRI ALANDA (13.10.2026) ==================== */
test('CANİAS kodu: yeni alan ve eski "(KLPHM…)" açıklama ikisi de okunur', () => {
  const C = A.ctx;
  assert.equal(C.stokCanias({ isim: '12X12X61 BB — B25 PARMAK (KLPHM000378)' }), 'KLPHM000378');
  assert.equal(C.stokAciklama({ isim: '12X12X61 BB — B25 PARMAK (KLPHM000378)' }), '12X12X61 BB — B25 PARMAK');
  assert.equal(C.stokCanias({ isim: '12X12X61 BB — B25 PARMAK', canias: 'klphm000378' }), 'KLPHM000378');
  assert.equal(C.stokAciklama({ isim: '12X12X61 BB — B25 PARMAK', canias: 'KLPHM000378' }), '12X12X61 BB — B25 PARMAK');
});

test('QR okutma hem taşınmış hem eski kalemi bulur', () => {
  A.ata('stockItems', {
    yeni: { kod: 'B25', tur: 'adet', isim: '12X12X61 BB', canias: 'KLPHM000378', miktar: 5, birim: 'adet' },
    eski: { kod: 'B31', tur: 'adet', isim: '12X14X61 BB (KLPHM000422)', miktar: 3, birim: 'adet' }
  });
  assert.equal(A.ctx.stockOptionByScanCode('KLPHM000378').option.itemId, 'yeni');
  assert.equal(A.ctx.stockOptionByScanCode('klphm000422').option.itemId, 'eski');
});

test('açıklamadaki normal parantez kod sayılmaz: "(1000 YOGUNLUK)"', () => {
  const it = { isim: 'POLIETILEN Ø55 PLASTIK MALZEME (1000 YOGUNLUK)', canias: 'KLPHM000362' };
  assert.equal(A.ctx.stokAciklama(it), 'POLIETILEN Ø55 PLASTIK MALZEME (1000 YOGUNLUK)');
  assert.equal(A.ctx.stokCanias({ isim: 'POLIETILEN Ø55 PLASTIK MALZEME (1000 YOGUNLUK)' }), '');
});

/* ==================== TAKIM — DOLAP BAZLI STOK (13.10.2026) ==================== */
function sahteDB(depo){
  return { ref: yol => ({ transaction: fn => {
    const cur = depo[yol] === undefined ? null : JSON.parse(JSON.stringify(depo[yol]));
    const sonuc = fn(cur);
    if(sonuc === undefined) return Promise.resolve({ committed: false, snapshot: { val: () => depo[yol] } });
    depo[yol] = sonuc; return Promise.resolve({ committed: true, snapshot: { val: () => sonuc } });
  } }) };
}
test('takım: eski tek konumlu kayıt ilk çıkışta dolaplı biçime geçer, yetmeyen dolaptan çıkış iptal', async () => {
  const depo = { 'toolStock/T1': { miktar: 6, siparisAcik: true } };
  const eskiDB = A.calistir('DB'); A.ata('DB', sahteDB(depo));
  try{
    const it = { locId: 'CNC' };
    let r = await A.ctx.toolDolapTx('T1', it, depo['toolStock/T1'], 'CNC', { delta: -2 });
    assert.ok(r.committed); assert.equal(JSON.stringify(depo['toolStock/T1'].dolaplar), JSON.stringify({ CNC: 4 })); assert.equal(depo['toolStock/T1'].miktar, 4);
    assert.equal(depo['toolStock/T1'].siparisAcik, true, 'diğer alanlar korunur');
    r = await A.ctx.toolDolapTx('T1', it, depo['toolStock/T1'], 'ATOLYE', { delta: 5 });
    assert.equal(JSON.stringify(depo['toolStock/T1'].dolaplar), JSON.stringify({ CNC: 4, ATOLYE: 5 })); assert.equal(depo['toolStock/T1'].miktar, 9);
    r = await A.ctx.toolDolapTx('T1', it, depo['toolStock/T1'], 'ATOLYE', { delta: -6 });
    assert.equal(r.committed, false, 'ATOLYE dolabında 5 var, 6 çıkamaz');
    assert.equal(depo['toolStock/T1'].miktar, 9);
  } finally { A.ata('DB', eskiDB); }
});
test('takım: dolap erişimi — kaydı olmayan herkes tüm dolapları görür', () => {
  A.ata('appSettings', { takimDolapErisim: { OP1: { CNC: true }, OP3: { _hicbiri: true } } });
  assert.equal(A.ctx.toolDolapErisebilir('OP1', 'CNC'), true);
  assert.equal(A.ctx.toolDolapErisebilir('OP1', 'ATOLYE'), false);
  assert.equal(A.ctx.toolDolapErisebilir('OP2', 'ATOLYE'), true);
  assert.equal(A.ctx.toolDolapErisebilir('OP3', 'CNC'), false);
  A.ata('appSettings', {});
});

test('takım: dolaplar arası taşıma toplamı değiştirmez, kaynakta yetmezse iptal', async () => {
  const depo = { 'toolStock/T2': { miktar: 6, dolaplar: { CNC: 4, ATOLYE: 2 } } };
  const eskiDB = A.calistir('DB'); A.ata('DB', sahteDB(depo));
  try{
    let r = await A.ctx.toolTasiTx('T2', {}, depo['toolStock/T2'], 'CNC', 'ATOLYE', 3);
    assert.ok(r.committed);
    assert.equal(JSON.stringify(depo['toolStock/T2'].dolaplar), JSON.stringify({ CNC: 1, ATOLYE: 5 }));
    assert.equal(depo['toolStock/T2'].miktar, 6);
    r = await A.ctx.toolTasiTx('T2', {}, depo['toolStock/T2'], 'CNC', 'ATOLYE', 2);
    assert.equal(r.committed, false);
  } finally { A.ata('DB', eskiDB); }
});

/* ==================== STOKSUZ ÇUBUK (15.10.2026) ==================== */
test('çubuk stoğu yoksa kalem yine seçilir; kesim yalnız tüketim olarak yazılır, stok düşülmez', () => {
  A.ata('stockItems', {
    c1: { kod: '2344', cap: 'Ø66', tur: 'boy', birim: 'mm', isim: '2344 Ø66 CELIK', canias: 'KLPHM000224' },
    c2: { kod: '2344', cap: 'Ø91', tur: 'boy', birim: 'mm', isim: '2344 Ø91 CELIK', lots: { L1: { boy: 1000 } } },
    a1: { kod: 'B25', tur: 'adet', isim: 'KAMA', miktar: 5, birim: 'adet' }
  });
  const opts = A.ctx.stockConsumableOptions();
  const c1 = opts.filter(o => o.itemId === 'c1'), c2 = opts.filter(o => o.itemId === 'c2');
  assert.equal(c1.length, 1); assert.equal(c1[0].value, 'c1'); assert.equal(c1[0].stoksuz, true);
  assert.equal(c2.length, 1); assert.equal(c2[0].value, 'c2::L1', 'kayıtlı çubuk varsa yalnız çubuklar');
  let yazilan = null;
  const eskiDB = A.calistir('DB');
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return Promise.resolve(); } }) });
  A.ata('session', { username: 'OP1', displayName: 'Op Bir' });
  try{ A.ctx.consumeStock('c1', null, 126, { isEmriNo: 'UC1', talepNo: 'T1' }); } finally { A.ata('DB', eskiDB); }
  const yollar = Object.keys(yazilan);
  assert.ok(!yollar.some(y => /\/miktar$|\/lots\//.test(y)), 'stok yolu yazılmamalı: ' + yollar.join(', '));
  const h = yollar.filter(y => y.startsWith('stockHareketleri/')).map(y => yazilan[y])[0];
  assert.equal(h.miktar, -126); assert.equal(h.talepNo, 'T1'); assert.equal(h.stoksuz, true);
});

test('stoksuz çubuktan tüketimde onay sorulur; stoklu / adet kalemde sorulmaz', () => {
  A.ata('stockItems', {
    c1: { kod: '2344', cap: 'Ø66', tur: 'boy', birim: 'mm' },
    c2: { kod: '2344', cap: 'Ø91', tur: 'boy', birim: 'mm', lots: { L1: { boy: 1000 } } },
    a1: { kod: 'B25', tur: 'adet', miktar: 5 }
  });
  const sorular = []; const eski = A.ctx.confirm;
  A.ctx.confirm = m => { sorular.push(m); return false; };
  try{
    assert.equal(A.ctx.stoksuzTuketimOnay([{ itemId: 'c2', lotId: 'L1', miktar: 100 }, { itemId: 'a1', miktar: 2 }]), true);
    assert.equal(sorular.length, 0);
    assert.equal(A.ctx.stoksuzTuketimOnay([{ itemId: 'c1', lotId: null, miktar: 126, etiket: 'T1' }]), false);
    assert.equal(sorular.length, 1); assert.match(sorular[0], /STOKSUZ/); assert.match(sorular[0], /2344 Ø66 — 126 mm \(T1\)/);
  } finally { A.ctx.confirm = eski; }
});

/* ==================== MALZEME SİPARİŞİ — KISMİ TESLİM (15.10.2026) ==================== */
test('sipariş kısmi teslim: 8000 mm siparişin 3600\'ü gelince 4400 yolda, sipariş açık; kalanı gelince kapanır', async () => {
  const depo = { istek: { 'X_H1': { istekNo: 'X', hammaddeId: 'H1', miktar: 8000, birim: 'mm', durum: 'acik' } } };
  A.ata('malzemeIstek', depo.istek);
  A.ata('malzemeBekleyen', {});
  A.ata('stockItems', { H1: { kod: '2344', cap: 'Ø91', tur: 'boy', birim: 'mm' } });
  A.ata('session', { username: 'SEF', displayName: 'Şef', isSef: true, isAdmin: true });
  const uygula = o => { Object.entries(o).forEach(([yol, v]) => { const p = yol.split('/'); if(p[0] !== 'malzemeIstek') return;
    let n = depo.istek; for(let i = 1; i < p.length - 1; i++){ n = (n[p[i]] ||= {}); } n[p[p.length - 1]] = v; }); };
  const eskiDB = A.calistir('DB'); A.ctx.toast = () => {}; A.ctx.render = () => {}; A.ctx.canManageStock = () => true;
  A.ata('DB', { ref: () => ({ update: o => { uygula(o); return Promise.resolve(); } }) });
  try{
    await A.ctx.malzemeIstekGeldiYaz('X', 'H1', true, 3600);
    let s = A.ctx.malzemeAcikIstekler('H1')[0];
    assert.equal(s.gelen, 3600); assert.equal(s.kalan, 4400); assert.notEqual(depo.istek.X_H1.durum, 'geldi');
    await A.ctx.malzemeIstekGeldiYaz('X', 'H1', true, 4400);
    assert.equal(depo.istek.X_H1.durum, 'geldi'); assert.equal(depo.istek.X_H1.gelen, 8000);
    assert.equal(Object.keys(depo.istek.X_H1.teslimler).length, 2);
    assert.equal(A.ctx.malzemeAcikIstekler('H1').length, 0, 'tamamı gelen sipariş açık listede yok');
  } finally { A.ata('DB', eskiDB); }
});

/* ==================== FASON ISIL İŞLEM — SERTLİK ARALIĞI (15.10.2026) ==================== */
test('fason ısıl işlem: tür seçilince sertlik aralığı zorunlu, kayda yazılır', () => {
  const C = A.ctx; const mesajlar = []; let yazilan = null, bitirilen = null;
  const eskiDB = A.calistir('DB'), eskiToast = C.toast, eskiBitir = C.bitir;
  C.toast = m => mesajlar.push(m); C.bitir = id => { bitirilen = id; };
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return Promise.resolve(); } }) });
  try{
    A.ata('fasonIsilModal', { id: 'e1', groupId: null, secili: { 'Islah': true }, sertMin: '', sertMax: '' });
    C.fasonIsilKaydet(false);
    assert.equal(yazilan, null); assert.match(mesajlar.pop(), /Sertlik aralığını yazın/);
    A.ata('fasonIsilModal', { id: 'e1', groupId: null, secili: { 'Islah': true }, sertMin: '56', sertMax: '54' });
    C.fasonIsilKaydet(false);
    assert.equal(JSON.stringify(yazilan['entries/e1/fasonIsilSertlik']), JSON.stringify({ min: 54, max: 56, birim: 'HRC' }), 'ters yazılırsa düzeltilir');
    assert.equal(bitirilen, 'e1');
    assert.equal(C.fasonIsilSertlikYazi({ min: 54, max: 56 }), '54–56 HRC');
    assert.equal(C.fasonIsilSertlikYazi({ min: 40.5, max: 40.5, birim: 'HRC' }), '40,5 HRC');
  } finally { A.ata('DB', eskiDB); C.toast = eskiToast; C.bitir = eskiBitir; }
});

/* ==================== FASON ISIL İŞLEM PAKETİ (15.10.2026) ==================== */
test('ısıl işlem paketi: kopyalanan taslak kullanıcının ERP biçiminde', () => {
  const paket = { id: 'g1', kg: 9.27, ts: ts('2026-10-09 14:00'), gonderen: 'OP14', gonderenAd: 'Şeref' };
  const ortak = { makine: 'FII01 · Fason Isıl İşlem', status: 'devam', groupId: 'g1', startTs: ts('2026-10-09 14:00'),
    fasonIsilTur: ['2344 sertleştirme'], fasonIsilSertlik: { min: 45, max: 47, birim: 'HRC' }, fasonPaket: paket };
  kayitlar([
    { ...ortak, talepNo: '2610020008', isEmriNo: 'UC1', adet: '2' },
    { ...ortak, talepNo: '2610020010', isEmriNo: 'UC2', adet: '2' },
    { ...ortak, talepNo: '2610020012', isEmriNo: 'UC3', adet: '3' },
    { ...ortak, talepNo: '2610050021', isEmriNo: 'UC4', adet: '1' },
    { makine: 'FII01 · Fason Isıl İşlem', status: 'devam', talepNo: '2609030006', isEmriNo: 'UC5', adet: '42', startTs: ts('2026-10-10 13:09'),
      fasonIsilTur: ['3343 sertleştirme'], fasonIsilSertlik: { min: 61, max: 63 }, fasonPaket: { id: 'k4', kg: 3 } }
  ]);
  A.ctx.usMamulAdi = e => ({ UC1: 'M12X35 KALIP' })[e.isEmriNo] || '';
  A.ctx.getTalepInfo = k => k === '2610020010' ? { malzemeAdi: 'B33 KONIK KVN' } : null;
  const l = A.ctx.fasonPaketleri();
  assert.equal(l.length, 2);
  const p1 = l.find(p => p.id === 'g1'), p4 = l.find(p => p.id === 'k4');
  assert.equal(p1.adet, 8);
  const metin = A.ctx.fpTaslakMetni(p1).split('\n');
  assert.equal(metin[0], '8 ADET (9,27 KG) 2344 45-47 HRC');
  assert.equal(metin[1], '');
  assert.equal(metin[2], '2610020008 M12X35 KALIP - 2 ADET');
  assert.equal(metin[3], '2610020010 B33 KONIK KVN - 2 ADET');
  assert.equal(metin.length, 6);
  assert.equal(A.ctx.fpTaslakMetni(p4).split('\n')[0], '42 ADET (3 KG) 3343 61-63 HRC');
});

test('ısıl işlem paketi: iş emri başına kg kayda gider, 1 adet kg hesaplanır, önceki tartım bulunur', () => {
  kayitlar([
    { makine: 'FII01 · Fason Isıl İşlem', status: 'tamamlandi', talepNo: '2609010001', isEmriNo: 'UC9_ELMAS', adet: '4', fasonKg: 2, startTs: ts('2026-09-01 10:00') },
    { makine: 'FII01 · Fason Isıl İşlem', status: 'tamamlandi', talepNo: '2609200001', isEmriNo: 'UC9_ELMAS', adet: '2', fasonKg: 1.2, startTs: ts('2026-09-20 10:00') },
    { makine: 'FII01 · Fason Isıl İşlem', status: 'tamamlandi', talepNo: '2609200002', isEmriNo: 'UC9_ZARF', adet: '2', fasonKg: 9, startTs: ts('2026-09-25 10:00') }
  ]);
  // en son tartılan aynı kod (ZARF farklı parça, sayılmaz)
  assert.equal(A.ctx.fasonOncekiBirimKg('UC9_ELMAS'), 0.6);
  assert.equal(A.ctx.fasonOncekiBirimKg('YOK'), null);
  assert.equal(A.ctx.fasonBirimKg({ fasonKg: 4.1, adet: '2' }), 2.05);
  A.ata('session', { username: 'OPRT14', displayName: 'Şeref' });
  A.ata('fasonGonderim', { tur: ['2344 sertleştirme'], sertlik: { min: 45, max: 47, birim: 'HRC' }, kg: 5.3,
    kgler: { [A.ctx.fasonKalemAnahtar('2610020008', 'UC1')]: 4.1, [A.ctx.fasonKalemAnahtar('2610020010', 'UC2')]: 1.2 } });
  const a = A.ctx.fasonGonderimAlanlari('g1', '2610020008', 'UC1');
  assert.equal(a.fasonKg, 4.1);
  assert.equal(a.fasonPaket.kg, 5.3);
  assert.equal(a.fasonPaket.id, 'g1');
  // aynı kalemlerle tekrar başlatmada pencere tekrar açılmaz; farklı makinede bilgi temizlenir
  assert.equal(A.ctx.fasonIsilGerekli('FII01 · Fason Isıl İşlem', [{ talepNo: '2610020008', isEmriNo: 'UC1' }, { talepNo: '2610020010', isEmriNo: 'UC2' }]), false);
  assert.equal(A.ctx.fasonIsilGerekli('UT03 · Torna', [{ talepNo: '2610020008', isEmriNo: 'UC1' }]), false);
  assert.equal(A.calistir('fasonGonderim'), null);
  // kopyalanan metinde iş emri satırına kg
  A.ctx.usMamulAdi = () => '';
  const p = { adet: 2, kg: 4.1, tur: ['2344 sertleştirme'], sertlik: { min: 45, max: 47 }, uyeler: [{ talepNo: '2610020008', adet: '2', fasonKg: 4.1 }] };
  assert.equal(A.ctx.fpTaslakMetni(p).split('\n')[2], '2610020008 - 2 ADET - 4,1 KG');
});

/* 16.10.2026 hata taraması: FII01'de Kısmi Aktar — kalan kayıtta kg aynı kalıp adet azalınca "1 adet kg"
   katlanıyordu; aktarılan kısım paket bilgisini taşımıyordu. Kayıt uygulamanın kendi fonksiyonlarıyla üretilir. */
test('ısıl işlem paketi: kısmi aktar kg\'yi adede göre böler, paket bilgisi aktarılan kısma geçer', () => {
  A.ata('session', { username: 'OPRT14', displayName: 'Şeref' });
  A.ata('fasonGonderim', { tur: ['2344 sertleştirme'], sertlik: { min: 45, max: 47, birim: 'HRC' }, kg: 6,
    kgler: { [A.ctx.fasonKalemAnahtar('2610020008', 'UC1')]: 6 } });
  const e = { isEmriNo: 'UC1', talepNo: '2610020008', makine: 'FII01 · Fason Isıl İşlem', adet: '3', status: 'devam',
    operatorUsername: 'OPRT14', operatorName: 'Şeref', startTs: ts('2026-10-14 11:00'), ...A.ctx.fasonGonderimAlanlari('p1', '2610020008', 'UC1') };
  A.ata('fasonGonderim', null);
  A.ata('STATE.entries', { p1: e });
  let yazilan = null;
  const eskiDB = A.calistir('DB'), eskiGet = A.ctx.document.getElementById;
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return { then: () => ({ catch: () => {} }) }; } }) });
  A.ctx.document.getElementById = id => id === 'kismi-aktar-adet' ? { value: '1' } : null;
  try{ A.ctx.confirmKismiAktar('p1'); } finally { A.ata('DB', eskiDB); A.ctx.document.getElementById = eskiGet; }
  assert.ok(yazilan, 'yazma yok');
  assert.ok(!Object.keys(yazilan).some(y => y.includes('undefined')));
  const cocukYol = Object.keys(yazilan).find(y => y.split('/').length === 2 && y !== 'entries/p1');
  const cocuk = yazilan[cocukYol];
  assert.equal(cocuk.adet, '1');
  assert.equal(cocuk.fasonKg, 2);
  assert.equal(yazilan['entries/p1/fasonKg'], 4);
  assert.equal(yazilan['entries/p1/adet'], '2');
  assert.equal(cocuk.fasonPaket.id, 'p1');
  assert.equal(JSON.stringify(cocuk.fasonIsilTur), '["2344 sertleştirme"]');
  // 1 adet ağırlığı iki tarafta da aynı kalır
  assert.equal(A.ctx.fasonBirimKg(cocuk), 2);
  assert.equal(A.ctx.fasonBirimKg({ fasonKg: yazilan['entries/p1/fasonKg'], adet: yazilan['entries/p1/adet'] }), 2);
});

test('karbür durum araması: kelimeler ayrı ayrı, sayı ölçüyle tam eşleşir', () => {
  const k1 = { kod: 'C15XH156X3XVA90', disCap: 15, delik: '3', kalite: 'VA90', boy: 156 };
  const k2 = { kod: 'V150X156X3XST7', disCap: 150, delik: '3', kalite: 'ST7', boy: 156 };
  const ara = q => { A.ata('karburDurumAra', q); return [k1, k2].filter(A.ctx.karburDurumEslesir).map(k => k.kod).join(','); };
  assert.equal(ara(''), 'C15XH156X3XVA90,V150X156X3XST7');
  assert.equal(ara('15 va90'), 'C15XH156X3XVA90');
  assert.equal(ara('Ø15'), 'C15XH156X3XVA90');
  assert.equal(ara('st7'), 'V150X156X3XST7');
  assert.equal(ara('156'), 'C15XH156X3XVA90,V150X156X3XST7');
  assert.equal(ara('c15xh'), 'C15XH156X3XVA90');
  assert.equal(ara('99'), '');
  A.ata('karburDurumAra', '');
});

test('karbür Ctrl+D: üstteki hücre; çapta delik + kalite de gelir; Ctrl+Shift+D satırın tamamı', () => {
  A.ctx.toast = () => {};
  const ust = { isEmri: '2610010001', disCap: '15', delik: '3', kalite: 'VA90', boy: '52', adet: '4' };
  const yeni = () => ({ isEmri: '', disCap: '12', delik: '1.5', kalite: 'ST7', boy: '', adet: '' });
  const satirlar = () => JSON.parse(A.calistir('JSON.stringify(karburRows)'));
  A.ata('karburRows', [ust, yeni()]);
  assert.equal(A.ctx.karburTusKopyala('kesim', 1, 'boy', false), true);
  assert.equal(JSON.stringify(satirlar()[1]), JSON.stringify({ isEmri: '', disCap: '12', delik: '1.5', kalite: 'ST7', boy: '52', adet: '' }));
  A.ata('karburRows', [ust, yeni()]);
  A.ctx.karburTusKopyala('kesim', 1, 'disCap', false);
  assert.equal(JSON.stringify(satirlar()[1]), JSON.stringify({ isEmri: '', disCap: '15', delik: '3', kalite: 'VA90', boy: '', adet: '' }));
  A.ata('karburRows', [ust, yeni()]);
  A.ctx.karburTusKopyala('kesim', 1, 'adet', true);
  assert.equal(JSON.stringify(satirlar()[1]), JSON.stringify(ust));
  assert.equal(A.ctx.karburTusKopyala('kesim', 0, 'boy', false), false);   // üstte satır yok
  A.ata('karburRows', []);
});

/* 19.10.2026 maliyet: entries/tadilatlar haftalık dilimlerle dinleniyor — dilimler her kaydı TAM BİR kez kapsamalı */
test('parçalı dinleme: haftalık dilimler boşluksuz ve çakışmasız', () => {
  const simdi = ts('2026-10-19 11:00');
  const s = A.ctx.parcaSinirlari(simdi);
  assert.equal(new Date(s[0]).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'long' }), 'Pazartesi');
  assert.ok(s[s.length - 1] <= simdi && simdi - s[s.length - 1] < 7 * 864e5, 'son dilim bu hafta başlamalı');
  // firebase sorgularının anlamı: [ -∞ , s0-1 ], [ s_i , s_{i+1}-1 ], [ s_n , +∞ )
  const dilimler = [[-Infinity, s[0] - 1]].concat(s.map((b, i) => [b, i + 1 < s.length ? s[i + 1] - 1 : Infinity]));
  const ornekler = [0, s[0] - 1, s[0], s[1] - 1, s[1], ts('2026-08-14 10:00'), ts('2026-10-12 00:00'), ts('2026-10-18 23:59'), simdi, simdi + 30 * 864e5];
  ornekler.forEach(v => assert.equal(dilimler.filter(([a, b]) => v >= a && v <= b).length, 1, 'değer ' + v));
});

/* 06.11.2026: acil iş emri — yalnız o makinenin sırasında bekliyorsa uyarır, başlayınca düşer */
test('acil iş: makinenin sırasında bekleyen acil iş bulunur, başlanınca uyarı kalkar', () => {
  kayitlar([
    { makine: 'TES01 · Testere', talepNo: '2611010001', isEmriNo: 'UA1', startTs: ts('2026-10-30 09:00'), endTs: ts('2026-10-30 09:10'), sonrakiMakine: 'UT01 · Torna' },
    { makine: 'TES01 · Testere', talepNo: '2611010002', isEmriNo: 'UA1', startTs: ts('2026-10-30 10:00'), endTs: ts('2026-10-30 10:10'), sonrakiMakine: 'UT01 · Torna' },   // aynı U kodu, acil değil
    { makine: 'TES01 · Testere', talepNo: '2611010003', isEmriNo: 'UA3', startTs: ts('2026-10-30 11:00'), endTs: ts('2026-10-30 11:10'), sonrakiMakine: 'C01 · CNC' }
  ]);
  A.ata('_isEmriAcilDinleniyor', true);
  A.ata('isEmriAcil', { a: { talepNo: '2611010001', isEmriNo: 'UA1' }, b: { talepNo: '2611010003', isEmriNo: 'UA3' } });
  const nolar = m => A.ctx.acilBekleyenler(m).map(a => a.talepNo).join(',');
  assert.equal(nolar('UT01 · Torna'), '2611010001');
  assert.equal(nolar('UT01'), '2611010001');
  assert.equal(nolar('C01 · CNC'), '2611010003');
  assert.equal(nolar('UT02 · Torna'), '');
  assert.equal(A.ctx.acilMi('2611010002', 'UA1'), false);
  // tornada başlandı → artık sırada değil
  const e = A.calistir('STATE.entries');
  A.ata('STATE.entries', { ...e, k9: { status: 'devam', makine: 'UT01 · Torna', talepNo: '2611010001', isEmriNo: 'UA1', operatorUsername: 'OP1', startTs: ts('2026-10-31 08:00') } });
  assert.equal(nolar('UT01 · Torna'), '');
  // pano: konum metni — tornada işleniyor / CNC sırasında bekliyor
  const durumlar = A.ctx.acilKayitlari().map(r => r.a.talepNo + ': ' + A.ctx.acilDurum(r).metin);
  assert.equal(JSON.stringify(durumlar.sort()), JSON.stringify(['2611010001: UT01 · Torna — işleniyor', '2611010003: C01 · CNC sırasında bekliyor']));
  // 23.11.2026: rota tamamlandı (son operasyon, sonraki makine yok) → listeden düşer, işaret silinir
  const silinen = [];
  A.ata('DB', { ref: yol => ({ on: () => {}, remove: () => { silinen.push(yol); return Promise.resolve(); } }) });
  const e2 = A.calistir('STATE.entries');
  A.ata('STATE.entries', { ...e2, k10: { status: 'tamamlandi', makine: 'C01 · CNC', talepNo: '2611010003', isEmriNo: 'UA3', startTs: ts('2026-10-31 09:00'), endTs: ts('2026-10-31 10:00'), sonOperasyon: true, sonrakiMakine: '' } });
  assert.equal(A.ctx.acilKayitlari().map(r => r.a.talepNo).join(','), '2611010001');
  assert.equal(silinen.join(','), 'isEmriAcil/b');
  A.ctx.acilKayitlari(); assert.equal(silinen.length, 1, 'aynı işaret bir kez silinir');
  // son operasyon ama başka makineye bırakılmış (ör. dal prese gidiyor) → hâlâ acil
  A.ata('STATE.entries', { ...e2, k10: { status: 'tamamlandi', makine: 'C01 · CNC', talepNo: '2611010003', isEmriNo: 'UA3', startTs: ts('2026-10-31 09:00'), endTs: ts('2026-10-31 10:00'), sonOperasyon: true, sonrakiMakine: 'PR01 · Pres' } });
  assert.equal(A.ctx.acilKayitlari().length, 2);
  A.ata('DB', undefined);
  A.ata('isEmriAcil', {});
});

/* 27.10.2026 maliyet: eski haftalar tarayıcıda — saklanan bölge ile canlı sorgu (startAt(canliBas)) tam tümleyen olmalı */
test('önbellek: saklanan / canlı bölge ayrımı ve değişiklik uygulama', () => {
  const canliBas = ts('2026-10-19 00:00');
  // RTDB: startAt(sayı) sayıları ≥ ve bütün metin/nesneleri alır; null/boolean/küçük sayılar saklanan bölgede kalır
  [[canliBas, true], [canliBas - 1, false], [ts('2026-08-01 10:00'), false], [null, false], [undefined, false], [true, false], ['2026', true], [{ a: 1 }, true]]
    .forEach(([v, beklenen]) => assert.equal(A.ctx.obCanliMi(v, canliBas), beklenen, 'değer ' + JSON.stringify(v)));
  const kayit = { veri: { a: { startTs: ts('2026-09-01 08:00'), adet: '1' }, b: { startTs: ts('2026-09-02 08:00') } } };
  A.ctx.obUygula(kayit, 'a', { startTs: ts('2026-09-01 08:00'), adet: '2' }, 'startTs', canliBas);   // eski kayıt düzeltildi
  A.ctx.obUygula(kayit, 'b', null, 'startTs', canliBas);                                            // silindi
  A.ctx.obUygula(kayit, 'c', { startTs: ts('2026-09-05 08:00') }, 'startTs', canliBas);             // tarihi geriye çekildi → saklanan bölgeye girdi
  A.ctx.obUygula(kayit, 'a2', { startTs: canliBas + 1 }, 'startTs', canliBas);                      // canlı bölgeye geçti → saklanmaz
  assert.deepEqual(Object.keys(kayit.veri).sort(), ['a', 'c']);
  assert.equal(kayit.veri.a.adet, '2');
});

/* 19.10.2026: İş Yoğunluğu yer düzeltme — sahte operasyon yerine son kaydın bırakılan yeri değişir */
test('yer düzeltme: son kaydın yeri değişir, FKK seçilince rota kapanır, not düşülür', () => {
  const fkk = A.ctx.allMachines().find(m => m.code === 'FKK'), diger = A.ctx.allMachines().find(m => m.code !== 'FKK');
  assert.ok(fkk && diger, 'makine listesi');
  kayitlar([
    { makine: diger.code + ' · ' + diger.name, status: 'tamamlandi', talepNo: '2610020008', isEmriNo: 'UC1', adet: '4', startTs: ts('2026-10-17 09:00'), endTs: ts('2026-10-17 10:00'), sonOperasyon: false, sonrakiMakine: 'Belirsiz' }
  ]);
  let yazilan = null;
  const eskiDB = A.calistir('DB');
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return Promise.resolve(); }, push: () => ({ key: 'k1' }) }) });
  A.ata('session', { username: 'SEF1', displayName: 'Şef Bir', isSef: true });
  A.ctx.render = () => {}; A.ctx.toast = () => {};
  try{
    A.ctx.ydKayitAc('UC1');
    A.calistir("ydModal.secim = 'FKK'");
    A.ctx.ydKaydet();
  } finally { A.ata('DB', eskiDB); }
  const id = Object.keys(JSON.parse(A.calistir('JSON.stringify(STATE.entries)')))[0];
  assert.equal(yazilan['entries/' + id + '/sonrakiMakine'], 'FKK · ' + fkk.name);
  assert.equal(yazilan['entries/' + id + '/sonOperasyon'], true);
  const not = yazilan['entries/' + id + '/yerDuzeltme/k1'];
  assert.equal(not.eskiYer, 'Belirsiz'); assert.equal(not.kim, 'SEF1');
  assert.ok(!Object.keys(yazilan).some(y => y.includes('undefined')));
});

test('sıraya koy: kaydı olmayan iş emri kuyrukta, ilk kayıt açılınca düşer', () => {
  const sira = { '2610050001_TEK': { talepNo: '2610050001', isEmriNo: 'UC9', adet: '3', makine: 'TES01 · Testere', ts: ts('2026-10-18 08:00'), kim: 'SEF1' } };
  A.ata('isEmriSira', sira); A.ata('_isEmriSiraDinleniyor', true);
  kayitlar([]);
  let k = A.ctx.isEmriSiraKuyrukKayitlari();
  assert.equal(k.length, 1); assert.equal(k[0].sonrakiMakine, 'TES01 · Testere'); assert.equal(k[0]._sira, true);
  kayitlar([{ makine: 'TES01 · Testere', status: 'devam', talepNo: '2610050001', isEmriNo: 'UC9', adet: '3', startTs: ts('2026-10-19 08:00') }]);
  assert.equal(A.ctx.isEmriSiraKuyrukKayitlari().length, 0);
  A.ata('isEmriSira', {}); A.ata('_isEmriSiraDinleniyor', false);
});

/* 19.10.2026 (kullanıcı): "+ Sıraya koy" bir yerde bekleyen işi ikinci bir yere sokabiliyordu — tek pencere durumu bulur */
test('yer düzelt penceresi: bekleyen iş → değiştir, sıradaki → değiştir, hiç kaydı yok → sıraya koy, işlenen → işlem yok', () => {
  A.ata('session', { username: 'SEF1', displayName: 'Şef Bir', isSef: true });
  A.ctx.render = () => {}; A.ctx.toast = () => {};
  A.ata('_isEmriSiraDinleniyor', true);
  A.ata('isEmriSira', { 'T3_TEK': { talepNo: 'T3', isEmriNo: 'T3', makine: 'TES01 · Testere', ts: ts('2026-10-18 08:00') } });
  kayitlar([
    { makine: 'C01 · CNC Torna', status: 'tamamlandi', talepNo: 'T1', isEmriNo: 'T1', adet: '4', startTs: ts('2026-10-17 09:00'), endTs: ts('2026-10-17 10:00'), sonrakiMakine: 'UF01 · Freze' },
    { makine: 'C01 · CNC Torna', status: 'devam', talepNo: 'T2', isEmriNo: 'T2', adet: '2', startTs: ts('2026-10-19 09:00') }
  ]);
  const durum = t => { A.ctx.ydBulAc(t); return JSON.parse(A.calistir('JSON.stringify({ tip: ydModal.tip, eski: ydModal.eskiYer })')); };
  assert.equal(JSON.stringify(durum('T1')), JSON.stringify({ tip: 'kayit', eski: 'UF01 · Freze' }));
  assert.equal(durum('T2').tip, null);                       // şu an işleniyor
  assert.equal(JSON.stringify(durum('T3')), JSON.stringify({ tip: 'sira', eski: 'TES01 · Testere' }));
  assert.equal(durum('T4').tip, 'yeni');                     // hiç kaydı yok
  A.ata('ydModal', null); A.ata('isEmriSira', {}); A.ata('_isEmriSiraDinleniyor', false);
});

/* 19.10.2026: FKK başlamadan önce aynı iş emrinin diğer operasyon notlarını görmeli */
test('önceki notlar: aynı talep no (dallar dahil), kendi kaydı ve boş notlar hariç, zaman sırasıyla', () => {
  kayitlar([
    { makine: 'TES01 · Testere', status: 'tamamlandi', talepNo: '2610010001', isEmriNo: 'UC5_ZARF', startTs: ts('2026-10-14 08:00'), not: 'Malzeme çapı küçük geldi' },
    { makine: 'C01 · CNC Torna', status: 'tamamlandi', talepNo: '2610010001', isEmriNo: 'UC5', startTs: ts('2026-10-15 08:00'), not: '  ' },
    { makine: 'UF01 · Freze', status: 'tamamlandi', talepNo: '2610010001', isEmriNo: 'UC5', startTs: ts('2026-10-16 08:00'), not: 'Takım kırıldı, yüzeyde iz var' },
    { makine: 'C01 · CNC Torna', status: 'tamamlandi', talepNo: '2610019999', isEmriNo: 'UC5', startTs: ts('2026-10-16 09:00'), not: 'başka iş emri' },
    { makine: 'FKK · Final Kalite Kontrol', status: 'devam', talepNo: '2610010001', isEmriNo: 'UC5', startTs: ts('2026-10-17 08:00'), not: 'kendi notu' }
  ]);
  const fkk = A.ctx.entriesArray().find(e => e.makine.startsWith('FKK'));
  const l = A.ctx.oncekiNotlar(fkk, fkk.id).map(e => e.not);
  assert.equal(JSON.stringify(l), JSON.stringify(['Malzeme çapı küçük geldi', 'Takım kırıldı, yüzeyde iz var']));
  assert.ok(A.ctx.oncekiNotlarHtml(fkk, fkk.id).includes('Takım kırıldı'));
  assert.equal(A.ctx.oncekiNotlarHtml({ talepNo: '2610030000', isEmriNo: 'X' }, null), '');
});

/* 19.10.2026: stok tabloları — gruplama ve renk durumu */
test('stok tablosu: kalite / ölçü ayrıştırma ve stok durumu', () => {
  const adet = { kod: '1040 LAMA 30X85X400', tur: 'adet', miktar: -2 };
  const cubuk = { kod: '2344', cap: 'Ø80', tur: 'boy', lots: {} };
  const parmak = { kod: 'B13', isim: '12X12X56 BB — B13 DAYAMALAR', tur: 'adet', miktar: 120 };
  assert.equal(A.ctx.hamKalite(adet), '1040'); assert.equal(A.ctx.hamOlcu(adet), 'LAMA 30X85X400');
  assert.equal(A.ctx.hamKalite(cubuk), '2344'); assert.equal(A.ctx.hamOlcu(cubuk), 'Ø80');
  assert.equal(A.ctx.hamDurum(adet), 'eksi'); assert.equal(A.ctx.hamDurum(cubuk), 'tutulmuyor'); assert.equal(A.ctx.hamDurum(parmak), 'ok');
  assert.equal(A.ctx.hamDurum({ kod: 'X', tur: 'adet', miktar: 2, altLimit: 3 }), 'kritik');
  A.ata('toolStock', { a: { miktar: 0 }, b: { miktar: 1 }, c: { miktar: 9 } });
  assert.equal(A.ctx.takimDurum({ id: 'a', altLimit: 10 }), 'yok');
  assert.equal(A.ctx.takimDurum({ id: 'b', altLimit: 1 }), 'kritik');
  assert.equal(A.ctx.takimDurum({ id: 'c', altLimit: 1 }), 'ok');
  A.ata('toolStock', {});
});

/* 21.10.2026 (Şeref KOLDAŞ): kg başlatma formunda adetle birlikte girilir — gönderim penceresinde dolu gelir */
test('fason ısıl gönderim: formda yazılan iş emri kg\'si pencerede dolu, yazılmayan boş', () => {
  A.ctx.render = () => {};
  A.ata('appSettings', { isilIslemTurleri: ['2344 sertleştirme'] });
  kayitlar([]);
  A.ctx.fasonIsilGonderimAc([{ talepNo: 'T1', isEmriNo: 'UC1', adet: '2', kg: '4,1' }, { talepNo: 'T2', isEmriNo: 'UC2', adet: '3', kg: '' }]);
  const k = JSON.parse(A.calistir('JSON.stringify(fasonIsilModal.kalemler.map(x => ({ kg: x.kg, oneri: x.oneri })))'));
  assert.equal(JSON.stringify(k), JSON.stringify([{ kg: '4,1', oneri: false }, { kg: '', oneri: false }]));
  A.ata('fasonIsilModal', null); A.ata('appSettings', {});
});

/* 26.10.2026 HATA: aynı U kodlu iki iş emri — arama/geçmiş/kuyruk U koduna göre karışıyordu */
test('aynı U kodlu iki iş emri: kuyrukta ikisi de, arama iş emri / U kodu ayrımı, geçmiş yalnız o iş emri', () => {
  kayitlar([
    { makine: 'UT01 · Torna', status: 'tamamlandi', talepNo: '2609080005', isEmriNo: 'UC13040009', adet: '5', startTs: ts('2026-10-01 08:00'), endTs: ts('2026-10-01 10:00'), sonrakiMakine: 'PT01 · Pres' },
    { makine: 'ODT03 · Taşlama', status: 'tamamlandi', talepNo: '2609100004', isEmriNo: 'UC13040009', adet: '5', startTs: ts('2026-10-10 08:00'), endTs: ts('2026-10-10 10:00'), sonrakiMakine: 'UT01 · Torna' },
    { makine: 'P01 · Pres', status: 'tamamlandi', talepNo: '2609100004', isEmriNo: 'UC13040009', adet: '5', startTs: ts('2026-09-26 08:00'), endTs: ts('2026-09-26 08:10'), sonrakiMakine: 'F02 · Fırın' }
  ]);
  const kuyruk = A.ctx.bekleyenSonrakiOperasyonlar().map(e => e.talepNo + '→' + e.sonrakiMakine.split(' · ')[0]).sort();
  assert.equal(JSON.stringify(kuyruk), JSON.stringify(['2609080005→PT01', '2609100004→UT01']));
  assert.equal(JSON.stringify(A.ctx.iyAramaSonuclari('2609080005').map(g => g.talepNo)), JSON.stringify(['2609080005']));
  assert.equal(A.ctx.iyAramaSonuclari('UC13040009').length, 2);
  assert.equal(A.ctx.iyGecmisIcinKayitlar('UC13040009', '2609080005').length, 1);
  assert.equal(A.ctx.iyGecmisIcinKayitlar('UC13040009', '2609100004').length, 2);
});

/* 06.11.2026 (kullanıcı): fason ısıl istekleri CANIAS yükleme şablonuna (XLSTBL) yazılır */
test('fason ısıl excel: sabit sütunlar, ihtiyaç tarihi +7 gün, açıklama = taslak metni', () => {
  const p = { adet: 1, kg: 17.73, tur: ['2344'], sertlik: { min: 45, max: 47 }, uyeler: [{ talepNo: '2609280017', adet: '1', fasonKg: 17.73 }] };
  const s = JSON.parse(JSON.stringify(A.ctx.fpExcelSatirlari([p], ts('2026-11-06 12:00'))));
  assert.equal(JSON.stringify(s[0]), JSON.stringify(['MALZEME', 'ONCELIK', 'MIKTAR', 'IHTIYACTARIHI', 'SATINALMA', 'ACIKLAMA', 'BIRIM']));
  assert.equal(JSON.stringify(s[1].slice(0, 5).concat(s[1][6])), JSON.stringify(['O0000007', 2, 1, { t: 'n', v: 46339, z: 'm/d/yy' }, 180, 'KG']));
  assert.equal(s[1][5].split('\n')[0], '1 ADET (17,73 KG) 2344 45-47 HRC');
  assert.equal(s[1][5].split('\n')[1], '');
  assert.ok(s[1][5].split('\n')[2].startsWith('2609280017'));
  assert.equal(A.ctx.fpIhtiyacTarihi(ts('2026-12-28 09:00')), '04.01.2027');
});

/* 06.11.2026 (kullanıcı): Analiz → Operatör Günlüğü — kişi-gün işleri rota gibi */
test('operatör günlüğü: iş sırası, ara, paralel, ertesi güne süren iş, biten adet', () => {
  kayitlar([
    { makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:10'), endTs: ts('2026-10-05 10:00'), adet: '20' },
    { makine: 'PT01 · Pres', startTs: ts('2026-10-05 10:30'), endTs: ts('2026-10-05 12:00'), adet: '5' },
    { makine: 'UT04 · Torna', startTs: ts('2026-10-05 11:30'), endTs: ts('2026-10-06 10:00'), adet: '7' }
  ]);
  const o = op(analiz('2026-10-05', '2026-10-06'));
  const pzt = A.ctx.ogGunOzeti(o.days.find(d => d.tarih === '2026-10-05'));
  assert.equal(pzt.isSayisi, 3); assert.equal(pzt.bitenSayisi, 2); assert.equal(pzt.bitenAdet, 25); assert.equal(pzt.gecDk, 10); assert.equal(pzt.geceDevam, true);
  assert.equal(pzt.adimlar[1].boslukMin, 30);
  assert.equal(pzt.adimlar[2].paralel, true); assert.equal(pzt.adimlar[2].surdu, true); assert.equal(pzt.adimlar[2].bitti, false);
  const sal = A.ctx.ogGunOzeti(o.days.find(d => d.tarih === '2026-10-06'));
  assert.equal(sal.isSayisi, 1); assert.equal(sal.adimlar[0].dunden, true); assert.equal(sal.bitenAdet, 7); assert.equal(sal.geldi, null); assert.equal(sal.gitti, ts("2026-10-06 10:00"));
});

/* 20.11.2026 (kullanıcı): CANIAS istek no'ları Excel satır sırasıyla ardışık veriyor — toplu yapıştır / ardışık doldur */
test('fason toplu istek no: CANIAS satırı yapıştırılır, "-" boş satır, ardışık doldurma', () => {
  const nos = A.ctx.fpTopluNumaralar('I2\t26110398\tO0000007\tFASON ISIL ISLEM ISLERI\nI2\t26110399\tO0000007\tFASON\n\n-\n26110401 26110402');
  assert.equal(JSON.stringify(nos), JSON.stringify(['26110398', '26110399', null, '26110401', '26110402']));
  assert.equal(A.ctx.fpTopluArdisikMetin('26110398', 3), '26110398\n26110399\n26110400');
  assert.equal(A.ctx.fpTopluArdisikMetin('2611039x', 3), null);
});
test('fason toplu istek no: numaralar kayıtlı Excel sırasıyla dağılır, girilmiş paket atlanır, tutmayan sayı / tekrar engellenir', () => {
  const paket = (id, startTs, sira, ek) => ({ status: 'devam', makine: 'FII01 · Fason Isıl İşlem', isEmriNo: 'U' + id, talepNo: 'T' + id, adet: '2', startTs,
    operatorUsername: 'OP1', fasonPaket: { id, kg: 2 }, fasonIsilTur: ['2344'], fasonIsilSertlik: { min: 45, max: 47 }, fasonExcelParti: { id: 'X1', ts: 5, sira }, ...ek });
  A.ata('nowTick', Date.now());
  /* Ekran sırası (yeni → eski) A, B, C; Excel'e yazıldığı sıra C, A, B — B'ye istek no elle girilmiş */
  A.ata('STATE.entries', { a: paket('pA', Date.now() - 1e3, 1), b: paket('pB', Date.now() - 2e3, 2, { fasonIstekNo: '26110400' }), c: paket('pC', Date.now() - 3e3, 0) });
  const t = A.ctx.fpTopluListe();
  assert.equal(t.kayitli, true);
  assert.equal(t.paketler.map(p => p.id).join(','), 'pC,pA,pB');
  const e = A.ctx.fpTopluEslesme(t, 'I2\t26110398\nI2\t26110399\nI2\t26110400');
  assert.equal(e.uyusuyor, true); assert.equal(e.hata, false); assert.equal(e.yazilacak, 2);
  assert.equal(e.satirlar.map(x => x.p.id + '=' + (x.durum === 'yaz' ? x.no : x.durum)).join(','), 'pC=26110398,pA=26110399,pB=var');
  assert.equal(A.ctx.fpTopluEslesme(t, '26110398\n26110399').uyusuyor, false);
  assert.equal(A.ctx.fpTopluEslesme(t, '26110398\n26110398\n26110400').hata, true);
});
test('malzeme toplu istek no: satır = hammadde, kayıtlı Excel sırası, kapanmış satır numarasını atlar, satırın kendi numarası çakışma sayılmaz', () => {
  const p = (sira, hid) => ({ id: 'X9', ts: 7, n: 3, sira, hid, siparis: sira === 0 ? 2000 : 100 });
  A.ata('STATE.entries', {}); A.ata('malzemeIstek', {});
  A.ata('stockItems', { H1: { kod: 'K1', ad: 'Parmak', birim: 'adet', canias: 'KLPHM1' }, H2: { kod: 'K2', ad: '2344 Ø66', birim: 'mm', canias: 'KLPHM2' } });
  A.ata('malzemeBekleyen', {
    m1: { hammaddeId: 'H1', talepNo: 'T1', birim: 'adet', gerekenMiktar: 30, isaretTs: 1, excelParti: p(1, 'H1') },
    m2: { hammaddeId: 'H2', talepNo: 'T2', birim: 'mm', gerekenMiktar: 60, ieMiktar: 2, isaretTs: 2, excelParti: p(0, 'H2') },
    m3: { hammaddeId: 'H2', talepNo: 'T3', birim: 'mm', gerekenMiktar: 65, ieMiktar: 3, isaretTs: 3, caniasIstekNo: '26110500', excelParti: p(0, 'H2') },
    m4: { hammaddeId: 'H3', talepNo: 'T4', birim: 'mm', gerekenMiktar: 50, isaretTs: 4, durum: 'karsilandi', excelParti: p(2, 'H3') }
  });
  const t = A.ctx.mbExcelTopluListe();
  assert.equal(t.kayitli, true); assert.equal(t.satirlar.length, 3);
  assert.equal(t.satirlar[0].hid, 'H2'); assert.equal(t.satirlar[0].siparis, 2000); assert.equal(t.satirlar[1].hid, 'H1'); assert.ok(t.satirlar[2].atla);
  const e = A.ctx.caniasTopluEslesme(t.satirlar, '26110500\n26110501\n26110502');
  assert.equal(e.uyusuyor, true); assert.equal(e.hata, false); assert.equal(e.yazilacak, 2);
  assert.equal(e.satirlar.map(x => x.durum + (x.no ? ':' + x.no : '')).join(','), 'yaz:26110500,yaz:26110501,atla:26110502');
  /* Uygulamada başka bir istekte kayıtlı numara → engel */
  A.ata('malzemeIstek', { a: { istekNo: '26110501' } });
  assert.equal(A.ctx.caniasTopluEslesme(t.satirlar, '26110500\n26110501\n26110502').hata, true);
});
test('tadilat malzeme adı: U kodu Malzeme Listesinden, sonra iş emri listesinden (malzeme kodu olarak); serbest yazı boş', () => {
  A.ata('malzemeListesi', { UC13050225: 'M14 6921 TIRTIL KALIBI' });
  A.ata('STATE.validIsEmri', { '2611130042': { malzemeKodu: 'UV14000026', malzemeAdi: 'V-ÇİZİK KALIBI' } });
  assert.equal(A.ctx.uKoduMalzemeAdi(' uc13050225 '), 'M14 6921 TIRTIL KALIBI');
  assert.equal(A.ctx.uKoduMalzemeAdi('uv14000026'), 'V-ÇİZİK KALIBI');
  /* talep no ile arama getTalepInfo üzerinden; satır 478'deki test onu sahte fonksiyonla değiştiriyor */
  assert.equal(A.ctx.uKoduMalzemeAdi('2610020010'), 'B33 KONIK KVN');
  assert.equal(A.ctx.uKoduMalzemeAdi('kalıp'), '');
  A.ata('malzemeListesi', {}); A.ata('STATE.validIsEmri', {});
});
test('malzeme düzelt: parça boyu + İ.E. yazılır, eski değer saklanır, reçete yalnız aynı hammadde ve standart değilse', () => {
  const k = { id: 'm1', birim: 'mm', gerekenMiktar: 1000, ieMiktar: 40, mamulKodu: 'uc18000128', hammaddeId: 'H1' };
  const u = A.ctx.malzemeDuzeltmeYazimi(k, 25, 40, { hammaddeId: 'H1', birimBasina: 1000 }, 'SEF', 5);
  assert.equal(u['malzemeBekleyen/m1/gerekenMiktar'], 25);
  assert.equal(u['malzemeBekleyen/m1/ieMiktar'], 40);
  assert.equal(JSON.stringify(u['malzemeBekleyen/m1/duzeltme']), JSON.stringify({ ts: 5, kim: 'SEF', eskiGereken: 1000, eskiIeMiktar: 40 }));
  assert.equal(u['hammaddeRecete/UC18000128/birimBasina'], 25);   // çubukta birimBasina = parça boyu
  // adetli: birimBasina = gereken / İ.E.
  assert.equal(A.ctx.malzemeDuzeltmeYazimi({ ...k, birim: 'adet' }, 60, 30, { hammaddeId: 'H1' }, 'SEF', 5)['hammaddeRecete/UC18000128/birimBasina'], 2);
  // standart reçete ya da başka hammadde → reçeteye dokunulmaz
  assert.equal(A.ctx.malzemeDuzeltmeYazimi(k, 25, 40, { hammaddeId: 'H1', standart: true }, 'SEF', 5)['hammaddeRecete/UC18000128/birimBasina'], undefined);
  assert.equal(A.ctx.malzemeDuzeltmeYazimi(k, 25, 40, { hammaddeId: 'H2' }, 'SEF', 5)['hammaddeRecete/UC18000128/birimBasina'], undefined);
  // geçersiz
  assert.equal(A.ctx.malzemeDuzeltmeYazimi(k, 0, 40, null, 'SEF', 5), null);
});

test('iş emri listesi: "GÜNCEL ÜRETİM İŞ EMRİ TAKİP.xlsx" başlıklarında miktar = İ.E. TALEP; şef değiştirirse uyarı metni', () => {
  const bas = ['BELGE NUMARASI', 'Malzeme kodu', 'MALZEME ADI', 'MAKİNE', 'DURUMU', 'İŞ TALEP NO', 'İ.E. TALEP', 'İ.E. BİTEN'].map(h => A.ctx.trNorm(h));
  assert.deepEqual({ ...A.ctx.isEmriSutunlariBul(bas, A.ctx.trNorm('İş Talep No')) }, { anahtar: 5, kod: 1, ad: 2, miktar: 6 });
  const eski = ['Malzeme', 'İş Emri Num.', 'Malzeme Açıklaması', 'İ.E. Miktarı', 'İş Emri Durumu'].map(h => A.ctx.trNorm(h));
  assert.deepEqual({ ...A.ctx.isEmriSutunlariBul(eski, A.ctx.trNorm('İş Talep No')) }, { anahtar: 1, kod: 0, ad: 2, miktar: 3 });
  assert.equal(A.ctx.malzemeIeFarkYazi(5, 4), 'İş emri adedi 5 olan işin adedi 4 olarak değiştirilecek (eksik yapılacak)');
  assert.equal(A.ctx.malzemeIeFarkYazi(5, 7), 'İş emri adedi 5 olan işin adedi 7 olarak değiştirilecek (fazla yapılacak)');
  assert.equal(A.ctx.malzemeIeFarkYazi(5, 5), '');
  assert.equal(A.ctx.malzemeIeFarkYazi(0, 4), '');   // listede miktar yok → uyarı yok
  assert.equal(A.ctx.malzemeIeFarkYazi(5, ''), '');
});

test('kesim: 1 parça boyu × adet + testere payı; hareket toplamı yazar, ürün reçetesi parça boyuyla güncellenir', () => {
  // hesap
  const k = A.ctx.kesimToplami('25', 40);
  assert.equal(k.toplam, 25 * 40 + 3 * 40); assert.equal(k.kesimPayi, 120); assert.equal(k.parcaBoy, 25);
  assert.equal(A.ctx.kesimToplami('12,5', 2).toplam, 31);
  assert.equal(A.ctx.kesimToplami('', 5).toplam, 0);
  assert.match(A.ctx.kesimOzetYazi(25, 40, true), /25 mm × 40 adet \+ 120 mm testere payı = 1120 mm iş emrine yazılacak/);
  assert.match(A.ctx.kesimOzetYazi(25, '', false), /adet girilince/);
  // reçete kuralları
  const cubuk = { tur: 'boy', birim: 'mm', kod: '2344', cap: 'Ø41' }, kama = { tur: 'adet', birim: 'adet', kod: 'B25' };
  const R = (...a) => A.ctx.kesimReceteAlanlari(...a);
  const f = R('UC18000128', '2611130042', cubuk, 'H1', 1120, { parcaBoy: 25, adet: 40 }, null, 'OP1', 9);
  assert.equal(f.hammaddeId, 'H1'); assert.equal(f.birimBasina, 25); assert.equal(f.birim, 'mm'); assert.equal(f.gozlemSayisi, 1); assert.equal(f.kaynak, 'kesim'); assert.equal(f.sonIsEmri, '2611130042');
  assert.equal(R('UC18000128', 'T', cubuk, 'H1', 1120, { parcaBoy: 25, adet: 40 }, { hammaddeId: 'H1', gozlemSayisi: 2 }, 'OP1', 9).gozlemSayisi, 3);
  assert.equal(R('UC18000128', 'T', cubuk, 'H1', 1120, { parcaBoy: 25, adet: 40 }, { hammaddeId: 'H9', gozlemSayisi: 4 }, 'OP1', 9).gozlemSayisi, 1, 'hammadde değişti → baştan');
  assert.equal(R('UC18000128', 'T', cubuk, 'H1', 1120, { parcaBoy: 25, adet: 40 }, { hammaddeId: 'H9', standart: { by: 'SEF' } }, 'OP1', 9), null, 'standart ezilmez');
  assert.equal(R('UC18000094_ZARF', 'T', cubuk, 'H1', 100, { parcaBoy: 25, adet: 4 }, null, 'OP1', 9), null, 'zarf dalı ana reçeteyi ezmez');
  assert.equal(R('DENEME', 'T', cubuk, 'H1', 100, { parcaBoy: 25, adet: 4 }, null, 'OP1', 9), null);
  assert.equal(R('UC1', 'T', cubuk, 'H1', 126, {}, null, 'OP1', 9), null, 'parça boyu bilinmeyen eski çağrı reçeteye yazmaz');
  assert.equal(R('UC1', 'T', kama, 'K1', 8, { adet: 4 }, null, 'OP1', 9).birimBasina, 2, 'adetli kalem: miktar / adet');
  // consumeStock uçtan uca
  A.ata('stockItems', { c1: cubuk, c2: { ...cubuk, lots: { L1: { boy: 3000 } } } });
  A.ata('session', { username: 'OP1', displayName: 'Op Bir' });
  A.ata('hammaddeRecete', { UC5: { karbur: { satirlar: [] } } }); A.ata('hammaddeReceteReady', true);
  let yazilan = null; const eskiDB = A.calistir('DB');
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return Promise.resolve(); } }) });
  try{
    const kk = A.ctx.kesimToplami(25, 40);
    A.ctx.consumeStock('c2', 'L1', kk.toplam, { isEmriNo: 'UC5', talepNo: 'T5', parcaBoy: kk.parcaBoy, adet: kk.adet, kesimPayi: kk.kesimPayi });
  } finally { A.ata('DB', eskiDB); }
  const h = Object.keys(yazilan).filter(y => y.startsWith('stockHareketleri/')).map(y => yazilan[y])[0];
  assert.equal(h.miktar, -1120); assert.equal(h.parcaBoy, 25); assert.equal(h.adet, 40); assert.equal(h.kesimPayi, 120);
  assert.equal(yazilan['stockItems/c2/lots/L1/boy'] != null, true);
  assert.equal(yazilan['hammaddeRecete/UC5/birimBasina'], 25); assert.equal(yazilan['hammaddeRecete/UC5/hammaddeId'], 'c2');
  assert.equal(Object.keys(yazilan).some(y => y === 'hammaddeRecete/UC5' || y.startsWith('hammaddeRecete/UC5/karbur')), false, 'karbür dalı silinmez');
  assert.deepEqual(A.calistir('hammaddeRecete.UC5.karbur'), { satirlar: [] });
  A.ata('hammaddeRecete', {}); A.ata('hammaddeReceteReady', false);
});

test('yeni kayıt: adet iş emri listesinden (ilk operasyonda, elle yazılan ezilmez); hammadde seçilince malzeme cinsi / çap-boy sorulmaz', () => {
  const eskiVI = A.calistir('STATE.validIsEmri'), eskiE = A.calistir('STATE.entries'), eskiAyar = A.calistir('appSettings.stockTrackingEnabled');
  A.calistir("STATE.validIsEmri = { '2611250001': { malzemeKodu:'U0001', ieMiktar:40 }, '2611250002': { malzemeKodu:'U0002', ieMiktar:12 }, '2611250003': { malzemeKodu:'U0003' } }");
  A.calistir("STATE.entries = { x: { isEmriNo:'U0002', talepNo:'2611250002', adet:'12', status:'tamamlandi', startTs:1 } }");   // 2611250002'de ilk operasyon geçti
  A.ata('stockItems', { c1: { tur: 'boy', birim: 'mm', kod: '2344', cap: 'Ø41' } }); A.calistir('appSettings.stockTrackingEnabled = true');
  const eskiGTI = A.ctx.getTalepInfo;   // satır 478'deki test sahte fonksiyon bırakıyor
  A.ctx.getTalepInfo = k => (A.calistir('STATE.validIsEmri') || {})[String(k || '').trim().toUpperCase()] || null;
  try{
    const f = { adet: '' };
    A.ctx.nfAdetDoldur(f, '2611250001', ''); assert.equal(f.adet, '40');
    A.ctx.nfAdetDoldur(f, '2611250003', ''); assert.equal(f.adet, '', 'listede miktar yoksa otomatik değer temizlenir');
    const g = { adet: '' }; A.ctx.nfAdetDoldur(g, '2611250001', ''); g.adet = '30';
    A.ctx.nfAdetDoldur(g, '2611250001', ''); assert.equal(g.adet, '30', 'aynı iş emrinde elle yazılan ezilmez');
    A.ctx.nfAdetDoldur(g, '2611250003', ''); assert.equal(g.adet, '30', 'yeni iş emrinin adedi bilinmiyorsa elle yazılan kalır');
    A.ctx.nfAdetDoldur(g, '2611250001', ''); assert.equal(g.adet, '40', 'iş emri değişince yeni iş emrinin adedi gelir');
    const h = { adet: '' }; A.ctx.nfAdetDoldur(h, '2611250002', ''); assert.equal(h.adet, '12', 'sonraki operasyon: önceki kaydın adedi');
    A.calistir("STATE.entries = { x: { isEmriNo:'U0002', talepNo:'2611250002', makine:'C01', adet:'3', status:'tamamlandi', startTs:1 }, y: { isEmriNo:'U0002', talepNo:'2611250002', makine:'C01', adet:'3', status:'tamamlandi', startTs:2 } }");
    assert.equal(A.ctx.nfOncekiAdet('2611250002', ''), 3, 'aynı işin yeniden başlatılması toplanmaz (3+3 → 3)');
    A.calistir("STATE.entries = { x: { isEmriNo:'U0002', talepNo:'2611250002', makine:'C01', adet:'7', status:'devam', startTs:1, partiRootId:'x' }, c: { isEmriNo:'U0002', talepNo:'2611250002', makine:'C01', adet:'5', status:'tamamlandi', startTs:1, partiRootId:'x', parentEntryId:'x' } }");
    assert.equal(A.ctx.nfOncekiAdet('2611250002', ''), 5, 'kısmi aktarılmış parti bekliyorsa onun adedi');
    assert.equal(A.ctx.nfAdetFarkYazi({ n: 5, kaynak: 'onceki' }, 6), 'Önceki operasyon adedi 5 olan işin adedi 6 olarak değiştirilecek (önceki operasyondan fazla)');
    A.calistir("STATE.entries = { x: { isEmriNo:'U0002', talepNo:'2611250002', adet:'12', status:'tamamlandi', startTs:1 } }");
    A.ata('newForm', { isEmriNo: '2611250001', bilesen: '', stockItemId: 'c1', cokluMode: false, cokluItems: [] });
    assert.equal(A.ctx.nfSerbestMalzemeGoster(), false, 'hammadde seçili → sorulmaz');
    A.ata('newForm', { isEmriNo: '2611250001', bilesen: '', stockItemId: '', cokluMode: false, cokluItems: [] });
    assert.equal(A.ctx.nfSerbestMalzemeGoster(), true, 'ilk op + hammadde yok → listede yoksa yazsın');
    A.ata('newForm', { isEmriNo: '2611250002', bilesen: '', stockItemId: '', cokluMode: false, cokluItems: [] });
    assert.equal(A.ctx.nfSerbestMalzemeGoster(), false, 'sonraki operasyon → sorulmaz');
    A.ata('newForm', { isEmriNo: '2611250001', bilesen: '', adet: '30', cokluMode: false, cokluItems: [] });
    assert.match(A.ctx.nfAdetFarkHtml(), /İş emri adedi 40 olan işin adedi 30 olarak değiştirilecek/);
  } finally {
    A.ctx.getTalepInfo = eskiGTI;
    A.ata('__vi', eskiVI); A.calistir('STATE.validIsEmri = __vi'); A.ata('__e', eskiE); A.calistir('STATE.entries = __e');
    A.ata('__a', eskiAyar); A.calistir('appSettings.stockTrackingEnabled = __a');
  }
});

test('tadilatta kısmi aktar: 2 adetten 1i sıradaki operasyona; iki operasyon aynı anda; talep son parça bitince kapanır', async () => {
  const C = A.ctx;
  const t = { adet: '2', uKodu: 'U1', operasyonlar: {} };
  assert.equal(C.tadilatBekleyenAdet(t), 2); assert.equal(C.tadilatBekliyorMu(t), true);
  t.operasyonlar.a = { makine: 'UT02 · Torna', status: 'devam', baslamaTs: 1, adet: 2 };
  assert.equal(C.tadilatBekliyorMu(t), false, 'tornada 2 adet → bekleyen yok');
  // kısmi aktar 1
  const kim = { username: 'OP1', displayName: 'Op' };
  const op = { id: 'a', ...t.operasyonlar.a };
  assert.match(C.tadilatKismiAktarYazimi(t, 'T1', op, '2', kim, 5, 'k1').hata, /tamamını \(2\)/);
  assert.match(C.tadilatKismiAktarYazimi(t, 'T1', op, '', kim, 5, 'k1').hata, /Geçerli/);
  const r = C.tadilatKismiAktarYazimi(t, 'T1', op, '1', kim, 5, 'k1');
  assert.equal(r.u['tadilatlar/T1/operasyonlar/a/adet'], 1); assert.equal(r.u['tadilatlar/T1/kismiAktarlar/k1'].adet, 1);
  t.operasyonlar.a.adet = 1;
  assert.equal(C.tadilatBekleyenAdet(t), 1); assert.equal(C.tadilatBekliyorMu(t), true, 'aktarılan 1 adet Bekleyenler\'e döner');
  // delik taşlama 1 adetle başlar
  t.operasyonlar.b = { makine: 'DT01 · Delik Taşlama', status: 'devam', baslamaTs: 6, adet: 1 };
  assert.equal(C.tadilatBekliyorMu(t), false);
  assert.equal(C.tadilatAktifOperasyonlar(t).map(o => o.id).sort().join(','), 'a,b', 'iki operasyon aynı anda açık');
  // delik taşlama "Tamamen Bitir" → yalnız parça biter, talep kapanmaz, sonOperasyon yazılmaz
  let yazilan = {}; const eskiDB = A.calistir('DB');
  A.ata('DB', { ref: yol => ({ update: o => { yazilan[yol] = o; return Promise.resolve(); }, set: () => Promise.resolve(), on: () => {}, remove: () => Promise.resolve() }) });
  A.ata('tadilatlar', { T1: t });
  C.tadilatBitir('T1', 'b', true); await new Promise(r => setTimeout(r, 0)); A.ata('DB', eskiDB);   // .then içindeki yazımlar da sahte DB'ye gitsin
  const yb = yazilan['tadilatlar/T1/operasyonlar/b'];
  assert.equal(yb.sonOperasyon, false); assert.equal(yb.parcaBitti, true);
  Object.assign(t.operasyonlar.b, yb);
  assert.equal(C.tadilatTamamlandiMi(t), false); assert.equal(C.tadilatBekliyorMu(t), false, 'kalan 1 adet tornada');
  // torna kalan adedi "Bu Operasyonu Bitir (devamı var)" → 1 adet bekleyenlere
  Object.assign(t.operasyonlar.a, { status: 'tamamlandi', sonOperasyon: false });
  assert.equal(C.tadilatBekleyenAdet(t), 1);
  // son parça delik taşlamada "Tamamen Bitir" → artık sonOperasyon (bildirim ve kapanış)
  t.operasyonlar.c = { makine: 'DT01 · Delik Taşlama', status: 'devam', baslamaTs: 9, adet: 1 };
  yazilan = {};
  A.ata('DB', { ref: yol => ({ update: o => { yazilan[yol] = o; return Promise.resolve(); }, set: () => Promise.resolve(), on: () => {}, remove: () => Promise.resolve() }) });
  C.tadilatBitir('T1', 'c', true); await new Promise(r => setTimeout(r, 0)); A.ata('DB', eskiDB);   // .then içindeki yazımlar da sahte DB'ye gitsin
  assert.equal(yazilan['tadilatlar/T1/operasyonlar/c'].sonOperasyon, true);
  Object.assign(t.operasyonlar.c, yazilan['tadilatlar/T1/operasyonlar/c']);
  assert.equal(C.tadilatTamamlandiMi(t), true);
  // eski kayıtlar (op.adet yok) eskisi gibi
  const eski = { adet: '3', operasyonlar: { x: { status: 'devam', baslamaTs: 1 } } };
  assert.equal(C.tadilatBekliyorMu(eski), false);
  eski.operasyonlar.x.status = 'tamamlandi'; assert.equal(C.tadilatBekliyorMu(eski), true);
  eski.operasyonlar.x.sonOperasyon = true; assert.equal(C.tadilatTamamlandiMi(eski), true); assert.equal(C.tadilatBekliyorMu(eski), false);
  A.ata('tadilatlar', {});
});

test('Tadilat: çoklu iş izni olan operatör A makinesinde tadilat açıkken B için de tadilat alır; ekran seçilene geçer (15.12.2026)', async () => {
  const C = A.ctx, eskiDB = A.calistir('DB'), eskiRender = A.calistir('render'); A.ata('render', function(){});
  const yazilan = {};
  A.ata('DB', { ref: yol => ({ set: v => { yazilan[yol] = v; return Promise.resolve(); }, update: () => Promise.resolve(), on: () => {}, remove: () => Promise.resolve(), push: () => ({ key: 'k' }) }) });
  A.ata('session', { username: 'AHMET', displayName: 'Ahmet Işık' });
  A.calistir("STATE.operators = { AHMET: { multiJob: true }, TEK: {} }");
  A.ata('tadilatlar', {
    T1: { uKodu: 'U1', adet: '1', atolye: 'imalat', operasyonlar: { a: { operatorUsername: 'AHMET', makine: 'UT01 · Torna', status: 'devam', baslamaTs: 1 } } },
    T2: { uKodu: 'U2', adet: '1', atolye: 'imalat' }
  });
  A.ata('tadilatSeciliOpId', null); A.ata('tadilatYeniAl', false);
  try{
    assert.equal(C.tadilatCokluMu(), true);
    assert.equal(C.myActiveTadilatSession().operasyon.id, 'a');
    C.tadilatYeniAlAc(); assert.equal(A.calistir('tadilatYeniAl'), true, 'çoklu izinli: açık iş varken bekleyen liste açılır');
    C.tadilatAl('T2', 'UT02 · Torna'); await new Promise(r => setTimeout(r, 0));
    const yol = Object.keys(yazilan).find(k => /^tadilatlar\/T2\/operasyonlar\//.test(k));
    assert.ok(yol, 'T2 için yeni operasyon yazıldı'); assert.equal(yazilan[yol].makine, 'UT02 · Torna'); assert.equal(yazilan[yol].kaynakTadilatRef, null, 'A duraklatılmadı → zincir değil');
    const yeniId = yol.split('/').pop();
    assert.equal(A.calistir('tadilatYeniAl'), false); assert.equal(A.calistir('tadilatSeciliOpId'), yeniId);
    A.ata('tadilatlar', { ...A.calistir('tadilatlar'), T2: { ...A.calistir('tadilatlar').T2, operasyonlar: { [yeniId]: { ...yazilan[yol] } } } });   // önbellek nesne değişince yenilenir
    assert.equal(C.myActiveTadilatSession().operasyon.id, yeniId, 'ekran yeni alınan B işine geçer');
    assert.equal(C.myAllTadilatSessions().length, 2, 'A ve B birlikte açık');
    C.tadilatSec('a'); assert.equal(C.myActiveTadilatSession().operasyon.id, 'a', 'şeritten A seçilince A ekranı');
    A.calistir("session = { username: 'TEK', displayName: 'Tek' }"); C.tadilatYeniAlAc();
    assert.equal(A.calistir('tadilatYeniAl'), false, 'çoklu izni olmayan için liste açılmaz (eski davranış)');
  } finally { A.ata('DB', eskiDB); A.ata('render', eskiRender); A.ata('tadilatlar', {}); A.ata('tadilatSeciliOpId', null); A.ata('tadilatYeniAl', false); }
});

test('BAŞLAT: Malzeme Cinsi / Çap-Boy kutuları ekranda yokken de iş başlar (25.11.2026 canlı hatası)', () => {
  const eskiDB = A.calistir('DB'), eskiE = A.calistir('STATE.entries');
  const yaz = [];
  A.ata('DB', { ref: y => ({ set: () => { yaz.push(y); return Promise.resolve(); }, update: () => Promise.resolve(), on(){}, once: () => Promise.resolve({ val: () => null }) }) });
  A.ata('session', { username: 'OPRT7', displayName: 'Serkan' });
  const eskiGAM = A.ctx.getAllowedMachines, eskiGTI = A.ctx.getTalepInfo;
  A.ctx.getAllowedMachines = () => ['C01 · CNC Torna'];
  A.ctx.getTalepInfo = k => k === '2610130011' ? { malzemeKodu: 'UC02000036' } : null;
  try{
    A.calistir("STATE.operators = Object.assign(STATE.operators || {}, { OPRT7: { name:'Serkan' } }); STATE.entries = { x: { isEmriNo:'UC02000036', talepNo:'2610130011', makine:'UF01', adet:'3', status:'tamamlandi', startTs:1, endTs:2 } }");
    A.calistir("newForm = { isEmriNo:'2610130011', bilesen:'', makine:'C01 · CNC Torna', adet:'3', not:'', malzemeCinsi:'', capBoy:'', cokluMode:false, cokluItems:[] }");
    A.calistir('baslat()');
    assert.equal(yaz.filter(y => y.startsWith('entries/')).length, 1, 'kayıt açılmalı');
  } finally {
    A.ata('DB', eskiDB); A.ctx.getAllowedMachines = eskiGAM; A.ctx.getTalepInfo = eskiGTI; A.ata('__e', eskiE); A.calistir('STATE.entries = __e');
  }
});

test('Makine Bazlı: aynı iş emrinin yeniden başlatılan kayıtları toplanmaz (son kayıt), kısmi aktar parçaları toplanır', () => {
  const k = (adet, ts, ekstra) => ({ adet, e: { startTs: ts, ...(ekstra || {}) } });
  assert.equal(A.ctx.mbaGrupAdet([k(3, 1), k(3, 2)]), 3);
  assert.equal(A.ctx.mbaGrupAdet([k(5, 1), k(4, 2)]), 4, 'son kayıt');
  assert.equal(A.ctx.mbaGrupAdet([k(7, 1, { partiRootId: 'x' }), k(5, 2, { partiRootId: 'x', parentEntryId: 'x' })]), 12, 'kısmi aktar: 7 + 5');
  assert.equal(A.ctx.mbaGrupAdet([k(1, 1, { _kismi: true }), k(1, 2, { _kismi: true })]), 2, 'tadilat kısmi aktar');
});

test('HARDOX (lazer kesim sac): testere payı eklenmez — ihtiyaç ve kesim toplamı (01.12.2026)', () => {
  A.ata('stockItems', { h: { kod: 'HARDOX 500', cap: 'Ø177', isim: 'HARDOX 500 Ø177', tur: 'boy', birim: 'mm' }, c: { kod: '2344', cap: 'Ø41', tur: 'boy', birim: 'mm' } });
  const kayit = id => ({ hammaddeId: id, birim: 'mm', gerekenMiktar: 3, ieMiktar: 3 });
  assert.equal(A.ctx.malzemeIhtiyac(kayit('h')), 9, 'HARDOX: 3 × 3, pay yok');
  assert.equal(A.ctx.malzemeIhtiyac(kayit('c')), 18, 'çubuk: 3 × 3 + 9 testere payı');
  assert.equal(A.ctx.kesimToplami(3, 3, 'h::L1').toplam, 9);
  assert.equal(A.ctx.kesimToplami(3, 3, 'c').toplam, 18);
  assert.match(A.ctx.kesimOzetYazi(3, 3, true, 'h'), /testere payı yok/);
});

test('kesik parça girişi: 10 adet × 28 mm → 280 mm lot + giriş hareketi; kesimde testere payı yok, adet düşer (01.12.2026)', () => {
  const it = { kod: '8620', cap: 'Ø130', tur: 'boy', birim: 'mm' };
  const kim = { username: 'SEF', displayName: 'Şef' };
  assert.match(A.ctx.stokGirisCubukYazimi(it, 'i8620', true, '', '28', '', kim, 5, 'L1', 'H1').hata, /adet/);
  const r = A.ctx.stokGirisCubukYazimi(it, 'i8620', true, '', '28', '10', kim, 5, 'L1', 'H1');
  assert.equal(r.u['stockItems/i8620/lots/L1'].boy, 280);
  assert.equal(r.u['stockItems/i8620/lots/L1'].kesik.adet, 10);
  assert.equal(r.u['stockHareketleri/H1'].tip, 'giris'); assert.equal(r.u['stockHareketleri/H1'].miktar, 280);
  const c = A.ctx.stokGirisCubukYazimi(it, 'i8620', false, '1000', '', '', kim, 5, 'L2', 'H2');
  assert.equal(c.u['stockItems/i8620/lots/L2'].boy, 1000); assert.equal(c.u['stockHareketleri/H2'].tip, 'giris', 'çubuk girişi de harekete yazılır');
  // stokta kesik lot → kesim
  A.ata('stockItems', { i8620: { ...it, lots: { L1: r.u['stockItems/i8620/lots/L1'] } } });
  assert.equal(A.ctx.lotYazi(A.ctx.lotBul('i8620::L1'), 'mm'), '10 adet × 28 mm (kesik)');
  const k = A.ctx.kesimToplami(28, 3, 'i8620::L1');
  assert.equal(k.kesimPayi, 0); assert.equal(k.toplam, 84);
  let yazilan = null; const eskiDB = A.calistir('DB');
  A.ata('DB', { ref: () => ({ update: o => { yazilan = o; return Promise.resolve(); } }) });
  A.ata('session', { username: 'OP1', displayName: 'Op' });
  try{ A.ctx.consumeStock('i8620', 'L1', 84, { isEmriNo: 'DENEME', talepNo: 'T', parcaBoy: 28, adet: 3, kesimPayi: 0 }); } finally { A.ata('DB', eskiDB); }
  assert.equal(yazilan['stockItems/i8620/lots/L1/kesik/adet'], 7);
  assert.equal(yazilan['stockItems/i8620/lots/L1/boy'] != null, true);
});

test('Stok üst araması sekmeye göre: Bekleyenler kendi metnini tutar, Takım Durum tablosunu süzer, Genel Bakış eskisi gibi (01.12.2026)', () => {
  const eskiRender = A.calistir('render'); A.ata('render', function(){});
  A.ata('session', { username: 'SA', isSuperAdmin: true });
  try{
    A.ata('stokGenelArama', ''); A.ata('stokSubView', 'bekleyen');
    A.ctx.stokAramaYaz('2610050011');
    assert.equal(A.calistir('stokSubView'), 'bekleyen', 'sekme değişmez');
    assert.equal(A.calistir('stokSekmeArama.bekleyen'), '2610050011');
    assert.equal(A.calistir('stokGenelArama'), '', 'Genel Bakış araması etkilenmez');
    assert.equal(A.ctx.stokUstArama().oku(), '2610050011');
    A.ata('stokSubView', 'takim'); A.ata('toolAdminSubView', 'gecmis');
    assert.equal(A.ctx.stokUstArama().oku(), A.calistir('toolListSearch'), 'Takım sekmesi kendi metnini gösterir');
    A.ctx.stokAramaYaz('tnmg');
    assert.equal(A.calistir('toolListSearch'), 'tnmg'); assert.equal(A.calistir('toolAdminSubView'), 'liste', 'Durum tablosuna geçer');
    A.ctx.stokAramaYaz('');
    A.ata('stokSubView', 'genel'); A.ctx.stokAramaYaz('4140');
    assert.equal(A.calistir('stokGenelArama'), '4140');
    assert.equal(A.ctx.stokAramaUyar(A.ctx.stokAramaKelimeleri('ışık 25'), 'IŞIK Ø25'), true, 'Türkçe büyük/küçük harf');
  } finally {
    A.ata('render', eskiRender); A.ata('stokGenelArama', ''); A.ata('stokSekmeArama', { bekleyen: '', yarimamul: '', isil: '' });
    A.ata('stokListeModalTur', null); A.ata('stokListeAramaIle', false); A.ata('stokSubView', 'genel');
  }
});

test('Geldi tek yerde: Bekleyenler "Stoğa gir" Kod ile Giriş\'i kalem seçili + sipariş işaretli açar; tek açık siparişte kutu kendiliğinden işaretli (01.12.2026)', () => {
  const eskiRender = A.calistir('render'), eskiAcik = A.calistir('malzemeAcikIstekler');
  A.ata('render', function(){}); A.ata('session', { username: 'SA', isSuperAdmin: true });
  A.ata('stockItems', { h1: { kod: '8620', cap: 'Ø130', tur: 'boy', birim: 'mm' } });
  try{
    A.ata('malzemeAcikIstekler', () => [{ istekNo: '26120105' }]);
    A.ctx.stockGirisSecKalem('h1');
    assert.equal(A.calistir("stokGirisIstekKapat['26120105']"), true, 'tek sipariş → işaretli');
    A.ata('malzemeAcikIstekler', () => [{ istekNo: 'A' }, { istekNo: 'B' }]);
    A.ctx.stockGirisSecKalem('h1');
    assert.equal(Object.keys(A.calistir('stokGirisIstekKapat')).length, 0, 'iki sipariş → hangisi belli değil, işaret yok');
    A.ata('stokSubView', 'bekleyen');
    A.ctx.mbStogaGir('h1', 'B');
    assert.equal(A.calistir('stokSubView'), 'malzeme'); assert.equal(A.calistir('malzemeSubView'), 'kodgiris');
    assert.equal(A.calistir('stokGirisFoundId'), 'h1');
    assert.equal(A.calistir("JSON.stringify(stokGirisIstekKapat)"), '{"B":true}');
  } finally {
    A.ata('render', eskiRender); A.ata('malzemeAcikIstekler', eskiAcik);
    A.ata('stokSubView', 'genel'); A.ata('stokGirisFoundId', null); A.ata('stokGirisIstekKapat', {});
  }
});

test('Birden çok çubuktan kesim: 300 + 500 mm çubuk, 2 × 260 mm → her çubuktan 1 adet, ayrı ayrı düşülür (07.12.2026)', () => {
  A.ata('stockItems', { d91: { kod: '2344', cap: 'Ø91', tur: 'boy', birim: 'mm', lots: { A: { boy: 300 }, B: { boy: 500 }, C: { boy: 900 } } }, x: { kod: '4140', tur: 'boy', birim: 'mm', lots: { Z: { boy: 100 } } } });
  const d = A.ctx.cubukDagilimi('d91::A', [{ deger: 'd91::B', adet: '1' }], '2');
  assert.equal(JSON.stringify(d.satirlar), JSON.stringify([{ deger: 'd91::A', adet: 1 }, { deger: 'd91::B', adet: 1 }]));
  const k = A.ctx.kesimToplami(260, 1, 'd91::A');
  assert.equal(300 - k.toplam, 37, '300 − (260 + 3 testere payı)'); assert.equal(500 - A.ctx.kesimToplami(260, 1, 'd91::B').toplam, 237);
  assert.equal(A.ctx.cubukDagilimi('d91::A', [], '2').satirlar.length, 1, 'ek çubuk yoksa tek çubuk');
  assert.match(A.ctx.cubukDagilimi('d91::A', [{ deger: 'd91::B', adet: '2' }], '2').hata, /fazla olmalı/);
  assert.match(A.ctx.cubukDagilimi('d91::A', [{ deger: 'd91::B', adet: '1' }, { deger: 'd91::B', adet: '1' }], '5').hata, /iki kez/);
  assert.match(A.ctx.cubukDagilimi('d91::A', [{ deger: 'd91::B', adet: '' }], '3').hata, /kaç adet/);
  assert.equal(A.ctx.cubukDagilimi('d91::A', [{ deger: 'x::Z', adet: '1' }], '2').satirlar.length, 1, 'başka kalemin çubuğu yok sayılır');
  const u = A.ctx.cubukDagilimi('d91::A', [{ deger: 'd91::B', adet: '2' }, { deger: 'd91::C', adet: '3' }], '6');
  assert.equal(u.satirlar.map(s => s.adet).join(','), '1,2,3');
});

test('BAŞLAT: ilk operasyonda iki çubuktan kesim — her çubuk kendi adediyle ayrı düşülür (07.12.2026)', () => {
  const eskiDB = A.calistir('DB'), eskiE = A.calistir('STATE.entries');
  const guncel = [];
  A.ata('DB', { ref: y => ({ set: () => Promise.resolve(), update: o => { guncel.push(o); return Promise.resolve(); }, on(){}, once: () => Promise.resolve({ val: () => null }) }) });
  A.ata('session', { username: 'OPRT7', displayName: 'Serkan' });
  const eskiGAM = A.ctx.getAllowedMachines, eskiGTI = A.ctx.getTalepInfo, eskiAyar = A.calistir('appSettings.stockTrackingEnabled');
  A.ctx.getAllowedMachines = () => ['TES01 · Testere'];
  A.ctx.getTalepInfo = k => k === '2612010001' ? { malzemeKodu: 'UC09999999' } : null;
  A.calistir('appSettings.stockTrackingEnabled = true');
  A.ata('stockItems', { d91: { kod: '2344', cap: 'Ø91', tur: 'boy', birim: 'mm', lots: { A: { boy: 300 }, B: { boy: 500 } } } });
  try{
    A.calistir("STATE.operators = Object.assign(STATE.operators || {}, { OPRT7: { name:'Serkan' } }); STATE.entries = {}");
    A.calistir("newForm = { isEmriNo:'2612010001', bilesen:'', makine:'TES01 · Testere', adet:'2', not:'', malzemeCinsi:'', capBoy:'', stockItemId:'d91::A', stockMiktar:'260', ekCubuklar:[{ deger:'d91::B', adet:'1' }], cokluMode:false, cokluItems:[] }");
    A.calistir('baslat()');
    const lotlar = {}; guncel.forEach(o => Object.keys(o).forEach(k => { const m = k.match(/^stockItems\/d91\/lots\/(\w+)\/boy$/); if(m) lotlar[m[1]] = o[k]; }));
    assert.equal(lotlar.A, 37, '300 − 263'); assert.equal(lotlar.B, 237, '500 − 263');
  } finally {
    A.ata('DB', eskiDB); A.ctx.getAllowedMachines = eskiGAM; A.ctx.getTalepInfo = eskiGTI; A.ata('__e', eskiE); A.calistir('STATE.entries = __e');
    A.ata('__a', eskiAyar); A.calistir('appSettings.stockTrackingEnabled = __a');
  }
});

test('Kolay Sipariş: CANİAS kodu ara → satır ekle (Enter), adet + açıklama → ŞABLON satırları (07.12.2026)', () => {
  const eskiRender = A.calistir('render'); A.ata('render', function(){});
  A.ata('stockItems', { a: { kod: '4140', cap: 'Ø110', isim: '4140', canias: 'KLPHM000573', tur: 'boy', birim: 'mm' } });
  A.ata('toolCatalog', { t: { ad: 'TNMG 160404', marka: 'Sandvik', canias: 'KLPSF000100' } });
  A.ata('ksSatirlar', []); A.ata('session', { username: 'SA', isSuperAdmin: true, isAdmin: true });
  try{
    assert.equal(A.ctx.ksSonuclar('klphm000573')[0].kod, 'KLPHM000573');
    assert.equal(A.ctx.ksSonuclar('tnmg')[0].kod, 'KLPSF000100');
    A.ata('ksAra', '4140 110'); A.ctx.ksAraTus({ key: 'Enter', preventDefault(){} });
    A.ata('ksAra', 'O0000007'); A.ctx.ksAraTus({ key: 'Enter', preventDefault(){} });   // listede yok ama kod gibi → olduğu gibi
    A.ctx.ksEkle('KLPHM000573');   // tekrar eklenmez
    assert.equal(A.calistir('ksSatirlar.map(s => s.kod).join()'), 'KLPHM000573,O0000007');
    A.ctx.ksAlan(0, 'adet', '5'); A.ctx.ksAlan(0, 'aciklama', 'acil');
    const r = A.ctx.ksExcelSatirlari(A.calistir('ksSatirlar').filter(s => A.ctx.ksMiktar(s) > 0), new Date(2026, 11, 7).getTime());
    assert.equal(r.length, 2, 'adetsiz satır alınmaz');
    assert.equal(r[0].join('|'), 'MALZEME|ONCELIK|MIKTAR|IHTIYACTARIHI|SATINALMA|ACIKLAMA|BIRIM');
    assert.equal([r[1][0], r[1][1], r[1][2], r[1][4], r[1][5], r[1][6]].join('|'), 'KLPHM000573|2|5|180|acil|AD');
    const eskiYukle = A.ctx.ensureToolCatalogLoaded; A.ctx.ensureToolCatalogLoaded = () => {};
    try{ assert.match(A.ctx.renderKolaySiparis(), /ks-adet-1/); assert.match(A.ctx.renderKolaySiparis(), /<textarea id="ks-aciklama-0"/, 'açıklama çok satırlı (Shift+Enter)'); } finally { A.ctx.ensureToolCatalogLoaded = eskiYukle; }
  } finally { A.ata('render', eskiRender); A.ata('ksSatirlar', []); A.ata('ksAra', ''); }
});

test('Kolay Sipariş: sonuç satırlarını tikleyip tek seferde ekle — listedekiler atlanır, tik aramalar arasında korunur (11.12.2026)', () => {
  const eskiRender = A.calistir('render'); A.ata('render', function(){});
  A.ata('stockItems', {});
  A.ata('toolCatalog', { a: { ad: 'Ø6 KARBUR KILAVUZ', canias: 'KLPHKKLVZ001' }, b: { ad: 'Ø8 KARBUR KILAVUZ', canias: 'KLPHKKLVZ002' }, c: { ad: 'TNMG 160404', canias: 'U0000001' } });
  A.ata('ksSatirlar', [{ kod: 'KLPHKKLVZ002', ad: 'Ø8 KARBUR KILAVUZ', adet: '3', aciklama: '' }]); A.ata('ksIsaret', {}); A.ata('ksAra', 'karb');
  A.ata('session', { username: 'SA', isSuperAdmin: true, isAdmin: true });
  const eskiYukle = A.ctx.ensureToolCatalogLoaded; A.ctx.ensureToolCatalogLoaded = () => {};
  try{
    A.ctx.ksIsaretle('KLPHKKLVZ002', 'x');   // zaten listede → işaretlenmez
    assert.equal(A.calistir('Object.keys(ksIsaret).length'), 0);
    A.ctx.ksIsaretle('KLPHKKLVZ001', 'Ø6 KARBUR KILAVUZ');
    A.ata('ksAra', 'tnmg'); A.ctx.ksIsaretle('U0000001', 'TNMG 160404');   // başka aramada da işaretli kalır
    assert.equal(A.calistir('Object.keys(ksIsaret).join()'), 'KLPHKKLVZ001,U0000001');
    assert.match(A.ctx.renderKolaySiparis(), /Seçilenleri ekle \(2\)/);
    A.ata('ksAra', 'karb'); A.ctx.ksTumunuIsaretle();   // görünenlerin hepsi işaretli → kaldır
    assert.equal(A.calistir('Object.keys(ksIsaret).join()'), 'U0000001');
    A.ata('ksAra', 'karb'); A.ctx.ksIsaretle('KLPHKKLVZ001', 'Ø6 KARBUR KILAVUZ');
    A.ctx.ksAraTus({ key: 'Enter', preventDefault(){} });   // tikli varken Enter hepsini ekler
    assert.equal(A.calistir('ksSatirlar.map(s => s.kod).join()'), 'KLPHKKLVZ002,U0000001,KLPHKKLVZ001');
    assert.equal(A.calistir('Object.keys(ksIsaret).length'), 0);
    assert.equal(A.calistir('ksSatirlar[2].ad'), 'Ø6 KARBUR KILAVUZ');
  } finally { A.ctx.ensureToolCatalogLoaded = eskiYukle; A.ata('render', eskiRender); A.ata('ksSatirlar', []); A.ata('ksAra', ''); A.ata('ksIsaret', {}); }
});

test('Tadilat Atölye analizi: sıra bekleme, net tadilat süresi, toplam süre, makine dakikası, Başlat–Bitir <1 dk (08.12.2026)', () => {
  const S = require('./_uygulama.cjs');
  const t = s => S.ts('2026-12-07 ' + s);
  A.ata('tadilatlar', {
    a: { atolye: 'tadilat', uKodu: 'U1', adet: '2', olusturmaTs: t('08:00'), olusturanName: 'STOK1', talepMakine: 'b26',
         operasyonlar: { o1: { makine: 'UT05 · Torna', operatorName: 'Mert', baslamaTs: t('09:00'), bitisTs: t('10:00'), status: 'tamamlandi', sonOperasyon: true,
           durusLog: { d: { ts: t('09:20'), sureMs: 10 * S.DK, neden: 'Çay' } }, duruşToplamMs: 10 * S.DK } } },
    b: { atolye: 'tadilat', uKodu: 'U2', adet: '1', olusturmaTs: t('08:30'), talepMakine: 'V6',
         operasyonlar: { o1: { makine: 'UT04 · Torna', baslamaTs: t('17:00'), bitisTs: t('17:00') + 1000, status: 'tamamlandi', sonOperasyon: true } } },
    c: { atolye: 'tadilat', uKodu: 'U3', adet: '5', olusturmaTs: t('11:00'), talepMakine: 'B26' },
    d: { atolye: 'imalat', uKodu: 'U4', adet: '1', olusturmaTs: t('09:00'), talepMakine: 'N3' }
  });
  const simdi = t('12:00');
  A.calistir('nowTick = ' + simdi);
  const a = A.ctx.taIsOzeti(A.calistir('tadilatArray()').find(x => x.id === 'a'), simdi);
  assert.equal(a.beklemeMs, 60 * S.DK, 'açılış 08:00 → başlama 09:00');
  assert.equal(a.islemMs, 50 * S.DK, '60 dk − 10 dk duruş');
  assert.equal(a.toplamMs, 120 * S.DK, '08:00 → 10:00');
  const c = A.ctx.taIsOzeti(A.calistir('tadilatArray()').find(x => x.id === 'c'), simdi);
  assert.equal(c.basladi, false); assert.equal(c.beklemeMs, 60 * S.DK, 'başlamadı: şimdiye kadar');
  const v = A.ctx.taVeri('bugun', 'tadilat', t('18:00'));
  assert.equal(v.isler.length, 3, 'imalat atölye hariç');
  assert.equal(v.anlik.length, 1, 'b: Başlat–Bitir 1 sn');
  assert.equal(v.bekleyen.length, 1);
  assert.equal(Math.round(v.makineler.find(m => m.makine.startsWith('UT05')).netMs / S.DK), 50);
  assert.equal(A.ctx.taSure(26 * 36e5), '1 gün 2 sa');
  // Makine düğmeleri = talep edilen üretim makinesi (atölyenin UT04/UT05'i değil)
  const b26 = A.ctx.taVeri('bugun', 'tadilat', t('18:00'), 'B26');
  assert.equal(b26.isler.map(x => x.t.uKodu).sort().join(), 'U1,U3', 'B26 talepleri ("b26" büyük harfe)');
  assert.equal(A.ctx.taVeri('dun', 'tadilat', t('18:00'), 'B26').isler.length, 0, 'dün tadilat yok');
  assert.equal(A.ctx.taMakineListesi('tadilat').join(), 'B26,V6', 'imalat atölyesinin N3 talebi yok, UT makineleri yok');
  assert.equal(A.ctx.taMakineListesi('tumu').join(), 'B26,N3,V6');
  const h = A.ctx.renderAnalizTadilatAtolye();
  assert.match(h, /Talep edilen makine/); assert.doesNotMatch(h, /taSetMakine\('UT0/);
  A.ata('tadilatlar', {}); A.calistir('nowTick = Date.now()');
});

test('Stok yetkisi: Şef\'te Takım, Karbür ve "Stok · Hammadde" kapalıysa Stok sekmesi ve Kolay Sipariş görünmez (08.12.2026)', () => {
  const eskiS = A.calistir('session'), eskiP = A.calistir('adminTabPermissions');
  try{
    A.ata('session', { username: 'ENSAR', isAdmin: true, isSef: true, displayName: 'Ensar' });
    A.ata('adminTabPermissions', { ENSAR: { takimStok: false, karbur: false } });
    assert.equal(A.ctx.stokErisimVar(), true, 'Hammadde kutusu yazılı değil → açık (kimse ekran kaybetmez)');
    A.ata('adminTabPermissions', { ENSAR: { takimStok: false, karbur: false, hammaddeStok: false } });
    assert.equal(A.ctx.stokErisimVar(), false);
    assert.equal(A.ctx.ksYetki(), false, 'Kolay Sipariş de kapanır');
    assert.ok(!A.ctx.adminNavOgeleri().some(o => o.key === 'stok' || o.key === 'kolaySiparis'));
    A.ata('adminTabPermissions', { ENSAR: { takimStok: true, karbur: false, hammaddeStok: false } });
    assert.equal(A.calistir("STOK_BOLUMLERI.filter(b => b.gor()).map(b => b.key).join()"), 'genel,takim');
    A.ata('session', { username: 'SA', isAdmin: true, isSuperAdmin: true });
    assert.equal(A.ctx.stokHammaddeGor(), true, 'SuperAdmin her zaman');
  } finally { A.ata('session', eskiS); A.ata('adminTabPermissions', eskiP); }
});

test('Excel Yükleme kişi bazlı açılıp kapanır; Hammadde stok modülünü yalnız SuperAdmin açıp kapatır (08.12.2026)', () => {
  const eskiS = A.calistir('session'), eskiP = A.calistir('adminTabPermissions'), eskiDB = A.calistir('DB'), eskiToast = A.ctx.toast, eskiR = A.calistir('render');
  const yazilan = [];
  try{
    A.calistir('render = function(){}'); A.ctx.toast = () => {};
    A.ata('DB', { ref: p => ({ set: v => { yazilan.push(p + '=' + v); return Promise.resolve(); } }) });
    A.ata('session', { username: 'ENSAR', isAdmin: true, isSef: true });
    A.ata('adminTabPermissions', {});
    assert.ok(A.ctx.adminNavOgeleri().some(o => o.key === 'excel'), 'yazılı değil → açık');
    A.ata('adminTabPermissions', { ENSAR: { excelYukleme: false } });
    assert.ok(!A.ctx.adminNavOgeleri().some(o => o.key === 'excel'), 'kapatılınca menüde yok');
    A.ctx.toggleStockTracking();
    assert.equal(yazilan.length, 0, 'Şef modülü açıp kapatamaz');
    assert.match(A.ctx.renderMalzemeStokAyarlar(), /disabled onchange="toggleStockTracking\(\)"/);
    A.ata('session', { username: 'SA', isAdmin: true, isSuperAdmin: true });
    A.ctx.toggleStockTracking();
    assert.equal(yazilan.length, 1, 'SuperAdmin açıp kapatır');
  } finally { A.ata('session', eskiS); A.ata('adminTabPermissions', eskiP); A.ata('DB', eskiDB); A.ctx.toast = eskiToast; A.ata('render', eskiR); }
});

test('Gün Sonu: bekleyen diğer iş/tadilat sabah uyanınca gece çalışma sayılmaz; doğrudan Gün Sonu verilen iş uyandırılmaz (22.12.2026)', async () => {
  const eski = { S: A.calistir('session'), DB: A.calistir('DB'), T: A.ctx.toast, R: A.calistir('render'), E: A.calistir('STATE.entries'), TD: A.calistir('tadilatlar'), D: A.calistir('Date').now };
  const GS = A.calistir('GUN_SONU_REASON'), FARKLI = 'Farklı İş Emrine Geçiş';
  let kayit, tad, simdi;
  const saat = s => { simdi = ts(s); A.ata('nowTick', simdi); };
  const yaz = (yol, u) => {
    const p = yol.split('/');
    if(p[0] === 'entries') kayit = { ...kayit, [p[1]]: { ...kayit[p[1]], ...u } };
    else { const o = tad[p[1]]; tad = { ...tad, [p[1]]: { ...o, operasyonlar: { ...o.operasyonlar, [p[3]]: { ...o.operasyonlar[p[3]], ...u } } } }; }
    A.ata('STATE.entries', kayit); A.ata('tadilatlar', tad); return Promise.resolve();
  };
  try{
    A.calistir('render = function(){}'); A.ctx.toast = () => {}; A.calistir('Date').now = () => simdi;
    A.ata('session', { username: 'OP1', displayName: 'Op Bir' });
    A.ata('DB', { ref: yol => ({ update: u => yaz(yol, u), set: () => Promise.resolve(), remove: () => Promise.resolve() }) });
    const bas = ts('2026-10-05 16:00'), ortak = { operatorUsername: 'OP1', adet: '1' };
    kayit = {
      a: { ...ortak, makine: 'UT04 · Torna', isEmriNo: 'U1', status: 'devam', startTs: bas },
      b: { ...ortak, makine: 'UT05 · Torna', isEmriNo: 'U2', status: 'duruş', startTs: bas - SA, duruşNedeni: FARKLI, duruşTs: bas } };
    tad = { t1: { uKodu: 'U3', adet: '1', operasyonlar: { o1: { ...ortak, makine: 'UF01 · Freze', status: 'duruş', baslamaTs: bas - SA, duruşNedeni: FARKLI, duruşTs: bas } } } };
    A.ata('STATE.entries', kayit); A.ata('tadilatlar', tad);
    const gunSonu = id => { A.ata('durusReasonSel', GS); A.ctx.confirmDurus(id); };
    const br = id => A.ctx.entryDurationBreakdown(kayit[id]);

    saat('2026-10-05 17:30'); gunSonu('a');
    saat('2026-10-06 08:00'); A.ctx.devamEt('a');
    assert.equal(br('a').netMs, 1.5 * SA); assert.equal(br('a').durusMs, 0);
    assert.equal(br('b').netMs, 1 * SA, 'eskiden 15,5 saat çıkıyordu');
    assert.equal(br('b').excludedMs, 14.5 * SA); assert.equal(br('b').durusMs, 1.5 * SA);
    assert.equal(kayit.b.duruşNedeni, FARKLI);
    const o1 = A.ctx.tadilatOpDurationBreakdown(tad.t1.operasyonlar.o1);
    assert.equal(o1.netMs, 1 * SA); assert.equal(o1.excludedMs, 14.5 * SA);
    assert.equal(kayit.b.excludedLog.length, 1);

    // b cascade ile Gün Sonu'na düşüp DOĞRUDAN devam ettirilirse iz kalmaz
    saat('2026-10-06 17:30'); gunSonu('a');
    assert.equal(kayit.b.gunSonuOncesiNeden, FARKLI);
    saat('2026-10-07 08:00'); A.ctx.devamEt('b');
    assert.equal(kayit.b.gunSonuOncesiNeden, null);
    saat('2026-10-07 17:30'); gunSonu('b');
    saat('2026-10-08 08:00'); A.ctx.devamEt('a');
    assert.equal(kayit.b.duruşNedeni, GS, 'doğrudan verilen Gün Sonu, başka iş devam edince duruşa dönmez');

    // ekran: Gün Sonu'nda sayaç sabit, normal duruşta işler
    assert.equal(A.ctx.durusSayacMs(kayit.b, br('b').netMs), 10.5 * SA);
    assert.equal(A.ctx.durusSayacMs({ duruşNedeni: FARKLI, duruşTs: simdi - SA }, 5), SA);
    const h = A.ctx.renderGroupScreen('g', [{ ...kayit.b, id: 'b', groupId: 'g' }]);
    assert.match(h, /GÜN SONU/); assert.doesNotMatch(h, />DURUŞTA</);
  } finally { await new Promise(r => setTimeout(r, 20));   // zincirleme yazmalar bitsin
    A.calistir('Date').now = eski.D; A.ata('session', eski.S); A.ata('DB', eski.DB); A.ctx.toast = eski.T; A.ata('render', eski.R);
    A.ata('STATE.entries', eski.E); A.ata('tadilatlar', eski.TD); A.ata('durusReasonSel', ''); A.calistir('nowTick = Date.now()');
  }
});

/* ==================== RAPOR EKRANLARI (22.12.2026 incelemesi) ==================== */
test('Makine Bazlı: aynı anda yürüyen işler makineyi bir kez meşgul eder — süre, doluluk ve duruş Genel ile aynı', () => {
  const { code: kod, name } = A.calistir('allMachines()')[0], M = `${kod} · ${name}`, g = '2026-10-05';
  kayitlar([
    { makine: M, talepNo: 'T1', startTs: ts(g + ' 08:00'), endTs: ts(g + ' 18:30') },
    { makine: M, talepNo: 'T2', isEmriNo: 'UC2', startTs: ts(g + ' 08:00'), endTs: ts(g + ' 18:30') },
    { makine: M, talepNo: 'T3', isEmriNo: 'UC3', startTs: ts('2026-10-06 08:00'), endTs: ts('2026-10-06 12:00'),
      duruşToplamMs: SA, durusLog: [{ ts: ts('2026-10-06 09:00'), neden: 'Arıza / Bakım', sureMs: SA }] }]);
  const [d0, d1] = A.ctx.mbaPencere(g, '2026-10-06'), k = A.ctx.mbaKayitlari(kod, d0, d1);
  const genel = makine(analiz(g, '2026-10-06'), kod), gun = A.ctx.mbaGunluk(k, g, '2026-10-06');
  assert.equal(A.ctx.mbaBirlesikMs(k) / DK, 630 + 180);
  assert.equal(A.ctx.mbaOzet(kod, d0, d1).netMs / DK, genel.workMin);
  const payda = gun.reduce((t, x) => t + x.kulDk + x.mesaiDk, 0);
  assert.equal(payda, genel.availMin);
  assert.ok(gun.every(x => x.doluluk <= 100));
  assert.equal(gun.reduce((t, x) => t + x.durusMs, 0) / DK, genel.durusMin);
});

test('duruş nedenleri: döneme kırpılır, makine başka işte çalışırken sayılmaz, toplamı = toplam duruş', () => {
  kayitlar([
    { makine: 'UT04 · Torna', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-07 12:00'), duruşToplamMs: 48 * SA,
      durusLog: [{ ts: ts('2026-10-05 10:00'), neden: 'Farklı İş Emrine Geçiş', sureMs: 48 * SA }] },
    { makine: 'UT04 · Torna', talepNo: 'T2', isEmriNo: 'UC2', startTs: ts('2026-10-06 08:00'), endTs: ts('2026-10-06 18:00'), duruşToplamMs: 2 * SA,
      durusLog: [{ ts: ts('2026-10-06 10:00'), neden: 'Arıza / Bakım', sureMs: 2 * SA }] }]);
  const d = analiz('2026-10-06', '2026-10-06'), n = A.ctx.analizDurusNedenleri(d), ms = x => (n.find(y => y.neden === x) || {}).ms / SA;
  assert.equal(ms('Farklı İş Emrine Geçiş'), 14, '48 saat değil: günün 24 saati − diğer işin 10 saati');
  assert.equal(ms('Arıza / Bakım'), 2, 'üst üste binen duruş son başlayan nedene, bir kez');
  assert.equal(n.reduce((t, x) => t + x.ms, 0) / DK, d.totals.durusMin);
});

test('biten iş emri: FKK tekrar kontrolü parçayı ikiye katlamaz, gerçek partiler toplanır', () => {
  const F = 'FKK · Final Kalite Kontrol', T = 'UT04 · Torna';
  const parca = (...l) => { kayitlar(l.map((x, i) => ({ startTs: ts('2026-10-05 08:00') + i * SA, endTs: ts('2026-10-05 08:30') + i * SA, ...x }))); return A.ctx.usIsEmirleri()[0].adet; };
  const son = (adet, no) => ({ makine: F, adet, sonOperasyon: true, ...(no ? { kalite: { kontrolNo: no } } : {}) });
  assert.equal(parca({ makine: T, adet: '8' }, son('8', 1), son('8', 2)), 8);
  assert.equal(parca({ makine: T, adet: '10' }, son('10', 1), son('2', 2)), 10, '2 parça revizyondan döndü');
  assert.equal(parca({ makine: T, adet: '12' }, son('1', 1), son('5', 2)), 6, 'iki ayrı parti (2610050002, kullanıcı kararı 24.12.2026)');
  const kismi = (adet, no, onay, bitti) => ({ makine: F, adet: String(adet), sonOperasyon: !!bitti, kalite: { kontrolNo: no, kontrolAdet: adet, dagilim: { onay, red: adet - onay, revizyon: adet - onay } } });
  assert.equal(parca({ makine: T, adet: '10' }, kismi(10, 1, 8), kismi(2, 2, 2, true)), 10, 'ilk kontrolde 8 onay, 2 revizyondan döndü');
  assert.equal(parca({ makine: T, adet: '3' }, kismi(3, 1, 2), kismi(3, 2, 3, true)), 3, 'ikinci kontrole hepsi girdi');
  assert.equal(parca({ makine: T, adet: '3' }, kismi(3, 1, 1), kismi(1, 2, 1, true)), 2, 'revizyondaki 1 parça henüz dönmedi');
  assert.equal(parca({ makine: T, adet: '10' }, kismi(10, 1, 4), kismi(6, 2, 3), kismi(3, 3, 3, true)), 10, 'üç turda biten');
  assert.equal(parca({ makine: T, adet: '10' }, son('10'), son('10')), 10, 'kontrol no yok (eski kayıt)');
  assert.equal(parca({ makine: T, adet: '10' }, son('5', 1), son('5', 1)), 10, 'iki parti');
  assert.equal(parca({ makine: 'TES01 · Testere', adet: '1' }, { makine: T, adet: '5' }, { makine: T, adet: '5' }, son('5', 1), son('5', 1)), 10, 'kesimden sonra çoğalan');
});

/* Kontrol no'yu test vermez, uygulamanın kendi FKK "Bitir → Onayla" akışı yazar (24.12.2026, bulgu #142): eski test
   iki partiye de elle kontrolNo 1 veriyordu, uygulama ise ikinci partiye 2 yazıyor. */
test('biten iş emri: FKK\'ya parti parti giren iş (5+5, 4+3+3) uygulamanın yazdığı kontrol no ile de tam sayılır', () => {
  const F = 'FKK · Final Kalite Kontrol', T = 'UT04 · Torna';
  const partiler = (adetler, ieMiktar) => {
    A.ata('STATE.validIsEmri', ieMiktar ? { T1: { malzemeKodu: 'UC1', ieMiktar } } : {});
    const e = { t: { status: 'tamamlandi', operatorUsername: 'OP1', isEmriNo: 'UC1', talepNo: 'T1', makine: T, adet: '10', startTs: ts('2026-10-05 08:00'), endTs: ts('2026-10-05 09:00') } };
    A.ata('nowTick', SIMDI); A.ata('session', { username: 'OP1', displayName: 'Op Bir' });
    A.ctx.toast = () => {}; A.ctx.render = () => {};
    const eskiDB = A.calistir('DB'), eskiNow = Date.now;
    A.ata('DB', { ref: yol => ({ update: o => { Object.entries(o).forEach(([k, v]) => { const p = (yol ? yol + '/' + k : k).split('/'); if(p[0] === 'entries') e[p[1]][p[2]] = v; }); return Promise.resolve(); } }) });
    try{
      adetler.forEach((adet, i) => {
        const bas = ts('2026-10-06 08:00') + i * 24 * SA;
        e['f' + i] = { status: 'devam', operatorUsername: 'OP1', isEmriNo: 'UC1', talepNo: 'T1', makine: F, adet: String(adet), startTs: bas };
        A.ata('STATE.entries', { ...e });
        Date.now = () => bas + 30 * DK;
        A.ctx.kaliteModalAc('f' + i, null); A.ctx.kaliteOnayla();
      });
    } finally { Date.now = eskiNow; A.ata('DB', eskiDB); }
    A.ata('STATE.entries', { ...e });
    assert.deepEqual(adetler.map((_, i) => e['f' + i].kalite.kontrolNo), adetler.map((_, i) => i + 1), 'uygulama partilere 1, 2, 3 yazıyor');
    return A.ctx.usIsEmirleri()[0].adet;
  };
  const eskiGTI = A.ctx.getTalepInfo;   // satır 478'deki test sahte fonksiyon bırakıyor
  A.ctx.getTalepInfo = k => (A.calistir('STATE.validIsEmri') || {})[k] || null;
  try{
    assert.equal(partiler([10]), 10, 'tek parti');
    assert.equal(partiler([5, 5]), 10, 'iki parti');
    assert.equal(partiler([4, 3, 3]), 10, 'üç parti');
    assert.equal(partiler([5, 4]), 9, 'miktar tamamlanmasa da partiler toplanır (kullanıcı kararı)');
    assert.equal(partiler([10, 10]), 10, 'aynı parçalar ikinci kez kontrol edildi');
    assert.equal(partiler([8, 8], 8), 8, 'iş emri miktarı 8: önceki makinede 10 yazsa da aşılmaz');
    partiler([8, 8]); A.ata('STATE.validIsEmri', { T1: { malzemeKodu: 'UC1', ieMiktar: 8 } });
    assert.equal(A.ctx.usIsEmirleri()[0].adet, 8, 'iş emri listesi ekrandan sonra yüklenirse sonuç yenilenir');
  } finally { A.ata('STATE.validIsEmri', {}); A.ctx.getTalepInfo = eskiGTI; }
});

test('Saha Ekranı: "Bugün Üretilen" rotası biten parça; Kişi Bazlı ileri saatli telefonla da açılır', () => {
  const eskiS = A.calistir('session'), simdi = Date.now(), gun = new Date(simdi); gun.setHours(0, 0, 0, 0);
  try{
    const b = gun.getTime();
    kayitlar([{ makine: 'UT04 · Torna', adet: '7', startTs: b, endTs: b + 1 }, { makine: 'UT05 · Torna', adet: '7', sonOperasyon: true, startTs: b + 1, endTs: b + 2 },
      { makine: 'UT05 · Torna', talepNo: 'T2', isEmriNo: 'UC2', adet: '50', status: 'devam', startTs: b + 2, endTs: null }]);
    A.ata('nowTick', Math.max(simdi, b + 1000));
    const h = A.ctx.renderAnalizSaha();
    assert.match(h, /">7<\/div>\s*<div[^>]*>parça · rotası biten 1 iş emri/);
    kayitlar([{ makine: 'UT04 · Torna', status: 'devam', startTs: simdi + 5000, endTs: null }]);
    A.ata('nowTick', simdi);
    assert.doesNotThrow(() => A.ctx.renderAnalizKisiBazli());
  } finally { A.ata('session', eskiS); A.ata('STATE.entries', {}); A.calistir('nowTick = Date.now()'); }
});

test('elle yazılmış tadilat makinesi listedeki makineye yazılır, belirsiz olan aynen kalır', () => {
  const eskiX = A.calistir('extraMachines'), eskiT = A.calistir('tadilatlar');
  try{
    A.ata('extraMachines', { ZX04: { name: 'Torna' }, ZX05: { name: 'Torna' } });
    const f = A.ctx.makineEtiketi;
    for(const x of ['Zx04', 'zx4', 'Zx.04Torna', 'ZX04 · Torna ', 'ZX04 · Torna']) assert.equal(f(x), 'ZX04 · Torna', x);
    for(const x of ['Zx', 'Tor', 'Yüzey taşlama', 'Zx09', '']) assert.equal(f(x), x);
    A.ata('tadilatlar', { t1: { uKodu: 'U1', operasyonlar: { a: { makine: 'Zx05', baslamaTs: 1, bitisTs: 2, status: 'tamamlandi' } } } });
    assert.equal(A.ctx.buildTadilatSynthetic()[0].makine, 'ZX05 · Torna');
  } finally { A.ata('extraMachines', eskiX); A.ata('tadilatlar', eskiT); }
});

test('öğleden önce aralıksız çalışana sahte fazla mesai yazılmaz; gün sonunda gerçek mesai kalır', () => {
  const eski = A.calistir('nowTick');
  try{
    kayitlar([{ makine: 'UT04 · Torna', status: 'devam', startTs: ts('2026-10-05 08:00'), endTs: null }]);
    A.ata('nowTick', ts('2026-10-05 12:00'));
    let o = op(analiz('2026-10-05', '2026-10-05'));
    assert.equal(o.overtimeMin, 0); assert.equal(o.verimlilik, 100);
    A.ata('nowTick', ts('2026-10-05 19:30'));
    o = op(analiz('2026-10-05', '2026-10-05'));
    assert.equal(o.overtimeMin, 150, '2 saat akşam + 30 dk öğle arası'); assert.equal(o.availMin, 690);
  } finally { A.ata('nowTick', eski); }
});

test('tadilat işlem süresi: Başlat ve Bitir art arda basılanlar ortancaya girmez', () => {
  const t = (id, dk) => ({ id, adet: 1, atolye: 'tadilat', operasyonlar: { a: { makine: 'X', baslamaTs: 1e6, bitisTs: 1e6 + dk * DK, status: 'tamamlandi', sonOperasyon: true } } });
  const o = A.ctx.rtOzet([t('a', 0.1), t('b', 0.2), t('c', 0.1), t('d', 20), t('e', 30)]);
  assert.equal(o.anlik, 3); assert.equal(o.netTad, 25); assert.equal(o.talep, 5);
});

test('bekleme: iki operasyon arası sıradaki makineye yazılır, fason ve üst üste binen kayıt bekleme değil', () => {
  const eskiF = A.calistir('fasonMachines');
  try{
    A.ata('fasonMachines', { FII01: true });
    const g = d => ts(`2026-10-${d} 08:00`);
    kayitlar([
      { makine: 'TES01 · Testere', isEmriNo: 'UC1_ZARF', startTs: g('05'), endTs: g('06') },
      { makine: 'C01 · CNC', isEmriNo: 'UC1_ELMAS', startTs: g('05'), endTs: g('07') },
      { makine: 'FII01 · Isıl', startTs: g('09'), endTs: g('12') },
      { makine: 'UT04 · Torna', startTs: g('15'), endTs: g('16'), sonOperasyon: true }]);
    const o = A.ctx.bkOzet(A.ctx.usIsEmirleri()), G = 24 * SA;
    assert.equal(o.toplamMs / G, 11); assert.equal(o.islemMs / G, 3); assert.equal(o.fasonMs / G, 3); assert.equal(o.beklemeMs / G, 5);
    assert.equal(o.makineler.map(m => m.kod + m.ms / G).join(), 'UT043,FII012');
    assert.equal(o.makineler[0].l[0].once, 'FII01');
  } finally { A.ata('fasonMachines', eskiF); }
});

test('vardiya şeridi gerçek saatlere göre: dünden açık iş gece yeşil görünmez', () => {
  const gun = ts('2026-10-06 00:00'), dk = x => (ts('2026-10-06 ' + x) - gun) / DK;
  const e = { isEmriNo: 'UC1', makine: 'PT01', status: 'tamamlandi', startTs: ts('2026-10-05 16:00'), endTs: ts('2026-10-06 15:00'), duruşToplamMs: SA, excludedMs: 14.5 * SA,
    excludedLog: [{ ts: ts('2026-10-05 17:30'), sureMs: 14.5 * SA, neden: A.ctx.GUN_SONU_REASON }], durusLog: [{ ts: ts('2026-10-06 10:00'), sureMs: SA, neden: 'Arıza / Bakım' }] };
  const h = A.ctx.renderGanttSegmentsHtml([e], gun, gun + 24 * SA);
  const p = [...h.matchAll(/left:([\d.]+)%;width:([\d.]+)%;background:var\(--([\w-]+)/g)].map(m => [m[3], Math.round(m[1] * 14.4), Math.round(m[2] * 14.4)]);
  assert.deepEqual(p, [['text-faint', 0, dk('08:00')], ['warn', dk('10:00'), 60], ['success', dk('08:00'), 120], ['success', dk('11:00'), 240]]);
});

/* 24.12.2026 (kullanıcı): kovanlar fasona metal işçiliğine gitti — ısıl işlem gibi paket, taslak, istek no, Excel */
test('fason metal: gönderimde yapılacak iş sorulur, paket yazılır; cevap başka iş emrine ve ısıla taşınmaz', () => {
  A.ctx.render = () => {}; A.ctx.toast = () => {};
  A.ata('fasonMachines', { FII01: true, FMI: true, FPT: true }); A.ata('session', { username: 'OPRT14', displayName: 'Şeref KOLDAŞ' });
  A.ata('appSettings', { isilIslemTurleri: ['2344 sertleştirme'] }); A.ata('fasonGonderim', null); kayitlar([]);
  const FMI = 'FMI · Fason Metal İşleri', k = [{ talepNo: '2611020005', isEmriNo: 'UC12010059', adet: '2' }];
  assert.equal(A.ctx.fasonMetalMakinesiMi(FMI), true);
  assert.equal(A.ctx.fasonMetalMakinesiMi('FII01 · Fason Isıl İşlem'), false);
  assert.equal(A.ctx.fasonMetalMakinesiMi('UT03 · Torna'), false);
  assert.equal(A.ctx.fasonIsilGerekli(FMI, k, 'Dişli açılmaya gönderildi\n24.12'), true);
  assert.equal(A.calistir('fasonIsilModal.is'), 'Dişli açılmaya gönderildi', 'nottan öneri');
  const eski = A.ctx.baslat; let basladi = 0; A.ctx.baslat = () => { basladi++; };
  try{
    A.calistir("fasonIsilModal.is = '  '"); A.ctx.fasonMetalKaydet(false); assert.equal(basladi, 0, 'boş iş kabul edilmez');
    A.calistir("fasonIsilModal.is = 'Kovan  işleme'"); A.ctx.fasonMetalKaydet(false); assert.equal(basladi, 1);
  } finally { A.ctx.baslat = eski; }
  assert.equal(A.ctx.fasonIsilGerekli(FMI, k, ''), false, 'aynı iş emri: tekrar sorulmaz');
  const a = A.ctx.fasonGonderimAlanlari('g1', '2611020005', 'UC12010059');
  assert.equal(a.fasonIs, 'Kovan işleme'); assert.equal(a.fasonPaket.id, 'g1'); assert.equal(a.fasonPaket.gonderenAd, 'Şeref KOLDAŞ'); assert.equal(a.fasonKg, undefined);
  assert.equal(A.ctx.fasonIsilGerekli(FMI, [{ talepNo: 'BASKA', isEmriNo: 'U1', adet: '1' }], ''), true, 'başka iş emri: yeniden sorulur');
  A.ata('fasonGonderim', { metal: true, imza: 'x', is: '' });
  assert.equal(A.ctx.fasonIsilGerekli('FII01 · Fason Isıl İşlem', k, ''), true, 'metal cevabı ısılda sayılmaz');
  A.ata('fasonGonderim', null); A.ata('fasonIsilModal', null);
});
test('fason metal: paket listesi ısıldan ayrı, taslak metni kg\'siz, Excel kendi malzeme koduyla', () => {
  const o = (id, ek) => ({ id, status: 'devam', makine: 'FMI · Fason Metal İşleri', adet: '2', startTs: Date.now() - 1000, operatorUsername: 'OPRT14', operatorName: 'Şeref KOLDAŞ', groupId: 'gx', ...ek });
  const eskiGTI = A.ctx.getTalepInfo;   // satır 478'deki test sahte fonksiyon bırakıyor
  A.ctx.getTalepInfo = k => (A.calistir('STATE.validIsEmri') || {})[k] || null;
  A.ata('malzemeListesi', {});
  A.ata('STATE.validIsEmri', { '2611020005': { malzemeKodu: 'UC12010059', malzemeAdi: 'B37-Ø90 SABIT KVN' }, '2608150001': { malzemeKodu: 'UC12010004', malzemeAdi: 'B28-Ø72-SABIT KOVAN' } });
  A.ata('STATE.entries', { a: o('a', { talepNo: '2611020005', isEmriNo: 'UC12010059', not: 'İlker beye' }), b: o('b', { talepNo: '2608150001', isEmriNo: 'UC12010004', not: 'İlker beye' }),
    c: o('c', { makine: 'FII01 · Fason Isıl İşlem', groupId: null, talepNo: 'T9', isEmriNo: 'UC9' }) });
  assert.equal(A.ctx.fasonPaketleri().map(p => p.id).join(), 'c');
  let p = A.ctx.fasonPaketleri('metal'); assert.equal(p.length, 1);
  assert.equal(p[0].bilgili, false); assert.equal(p[0].not, 'İlker beye');
  assert.equal(A.ctx.fpTaslakMetni(p[0]), '4 ADET FASON METAL İŞÇİLİĞİ\n\n2608150001 B28-Ø72-SABIT KOVAN - 2 ADET\n2611020005 B37-Ø90 SABIT KVN - 2 ADET');
  A.calistir("STATE.entries = { ...STATE.entries, a: { ...STATE.entries.a, fasonIs: 'Kovan işleme' }, b: { ...STATE.entries.b, fasonIs: 'Kovan işleme' } }");
  p = A.ctx.fasonPaketleri('metal');
  assert.equal(A.ctx.fpTaslakMetni(p[0]).split('\n')[0], '4 ADET FASON METAL İŞÇİLİĞİ - KOVAN İŞLEME');
  assert.equal(A.ctx.fasonMetalIscilikAdi('FPT · Fason Pantograf İşleri'), 'FASON PANTOGRAF İŞLERİ');
  A.ata('appSettings', {}); assert.equal(A.ctx.fpExcelSabit('metal').malzeme, '', 'kod girilmeden ısıl kodu kullanılmaz');
  A.ata('appSettings', { fasonMetalMalzeme: 'O0000099' });
  assert.equal(A.ctx.fpExcelSatirlari(p, Date.now(), 'metal')[1][0], 'O0000099');
  assert.equal(A.ctx.fpExcelSatirlari(p, Date.now())[1][0], 'O0000007');
  /* Metal istek no'su ısıl toplu girişinde "başka istekte kayıtlı" sayılır */
  A.calistir("STATE.entries = { ...STATE.entries, a: { ...STATE.entries.a, fasonIstekNo: '26120777' } }");
  assert.equal(A.ctx.caniasKayitliIstekNolar().has('26120777'), true);
  A.ata('appSettings', {}); A.ata('STATE.entries', {}); A.ata('STATE.validIsEmri', {}); A.ata('fasonMachines', {}); A.ctx.getTalepInfo = eskiGTI;
});
