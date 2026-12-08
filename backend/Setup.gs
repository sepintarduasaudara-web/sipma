/**
 * SIM-MADRASAH · Tahap 1 · Setup.gs
 * Jalankan setupAppEnvironment() dari editor (▶ Run). Aman dijalankan berulang (idempoten).
 */

// Matriks hak awal (turunan dari PRD bagian 3.2). Level: P, K, L, S, '-'
const DEFAULT_HAK = {
  master_data: { SA: 'P', KM: 'L', AD: 'P', OP: 'K', WK: 'K', TU: 'K', BN: '-', GR: 'S', WL: 'S', BK: '-', PU: '-', PP: '-', SW: 'S', WS: 'S' },
  dashboard:   { SA: 'P', KM: 'L', AD: 'L', OP: 'L', WK: 'L', TU: 'L', BN: 'L', GR: 'S', WL: 'S', BK: 'S', PU: 'S', PP: 'S', SW: 'S', WS: 'S' }
};

function setupAppEnvironment() {
  const props = PropertiesService.getScriptProperties();

  // 1) Spreadsheet & folder root (idempoten)
  let ss = null;
  const idLama = props.getProperty('SPREADSHEET_ID');
  if (idLama) {
    try { ss = SpreadsheetApp.openById(idLama); } catch (e) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('DB_Induk — SIM-MADRASAH');
    const folder = DriveApp.createFolder('SIM-MADRASAH');
    DriveApp.getFileById(ss.getId()).moveTo(folder);
    props.setProperty('ROOT_FOLDER_ID', folder.getId());
  }
  props.setProperty('SPREADSHEET_ID', ss.getId());

  // 2) Sheet & header
  const skema = {
    Pengguna:        ['ID_Pengguna', 'Username', 'Nama', 'Roles', 'Hash', 'Salt', 'Status', 'Ref_ID', 'Last_Login', 'Dibuat'],
    Guru_Staf:       ENT.guru.kolom,
    Siswa:           ENT.siswa.kolom,
    Kelas:           ENT.kelas.kolom,
    Mapel:           ENT.mapel.kolom,
    Tahun_Akademik:  ENT.tahun.kolom,
    Hak_Akses:       ['Role', 'Modul', 'Level'],
    Audit_Log:       ['Waktu', 'UID', 'Aksi', 'Entitas', 'ID_Data', 'Ringkas'],
    Pengaturan_Web:  ['Kunci', 'Nilai']
  };
  // Kolom yang harus berformat teks agar angka 0 di depan tidak hilang
  const kolomTeks = ['NIK', 'NIP', 'NIS', 'NISN', 'Kode', 'WA', 'WA_Ortu', 'WA_Siswa', 'Username'];

  Object.keys(skema).forEach(nama => {
    const sh = ss.getSheetByName(nama) || ss.insertSheet(nama);
    const h = skema[nama];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    h.forEach((k, j) => {
      if (kolomTeks.includes(k)) sh.getRange(2, j + 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('@');
    });
  });

  const sheetAwal = ss.getSheetByName('Sheet1');
  if (sheetAwal && ss.getSheets().length > 1 && sheetAwal.getLastRow() === 0) ss.deleteSheet(sheetAwal);

  // 3) Seed matriks hak akses (hanya bila masih kosong)
  const hak = ss.getSheetByName('Hak_Akses');
  if (hak.getLastRow() === 1) {
    const baris = [];
    Object.keys(DEFAULT_HAK).forEach(modul => {
      Object.keys(DEFAULT_HAK[modul]).forEach(role => baris.push([role, modul, DEFAULT_HAK[modul][role]]));
    });
    hak.getRange(2, 1, baris.length, 3).setValues(baris);
  }
  CacheService.getScriptCache().remove('HAK_V1');

  // 4) Pengaturan web awal
  const pw = ss.getSheetByName('Pengaturan_Web');
  if (pw.getLastRow() === 1) pw.appendRow(['NAMA_MADRASAH', 'Madrasah Contoh']);

  // 5) Rahasia: SESSION_SECRET dibangkitkan sekali
  if (!props.getProperty('SESSION_SECRET')) props.setProperty('SESSION_SECRET', acak_(64));

  // 6) Akun Super Administrator (hanya bila belum ada SA)
  const pg = ss.getSheetByName('Pengguna');
  const adaSA = pg.getLastRow() > 1 &&
    pg.getRange(2, 4, pg.getLastRow() - 1, 1).getValues().some(r => String(r[0]).indexOf('SA') !== -1);
  if (!adaSA) {
    const sandi = sandiAcak_(12);
    const salt = Utilities.getUuid();
    tulis_('Pengguna', 0, {
      ID_Pengguna: newId_('USR'), Username: 'admin', Nama: 'Super Administrator', Roles: 'SA',
      Hash: hashPass_(sandi, salt), Salt: salt, Status: 'Aktif', Ref_ID: '', Last_Login: '', Dibuat: new Date()
    });
    Logger.log('🔐 AKUN SUPER ADMINISTRATOR (catat sekarang, hanya tampil sekali):');
    Logger.log('   Username : admin');
    Logger.log('   Sandi    : ' + sandi);
  }

  _MEMO = null;   // muat ulang properti pada eksekusi berikutnya
  Logger.log('✅ Setup selesai. Spreadsheet: ' + ss.getUrl());
  Logger.log('Langkah berikut: Deploy → New deployment → Web App → Execute as: Me → Who has access: Anyone.');
}
