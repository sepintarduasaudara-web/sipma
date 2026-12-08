/**
 * SIM-MADRASAH · Tahap 1 · Kode.gs
 * Backend REST API JSON (tanpa HtmlService, tanpa google.script.run).
 * Deploy: Execute as: Me · Who has access: Anyone
 * Semua pesan & komentar dalam Bahasa Indonesia.
 */

// ===================== KONSTANTA =====================
const SESI_JAM = 12;
const MAX_GAGAL = 5;
const KUNCI_MENIT = 15;
const LEVEL = { P: 4, K: 3, L: 2, S: 1, '-': 0 };

const ROLES = {
  SA: 'Super Administrator', KM: 'Kepala Madrasah', AD: 'Administrator',
  OP: 'Operator Madrasah', WK: 'Wakil Kepala Madrasah', TU: 'Tata Usaha',
  BN: 'Bendahara', GR: 'Guru', WL: 'Wali Kelas', BK: 'Guru BK',
  PU: 'Pengawas Ujian', PP: 'Petugas Perpustakaan', SW: 'Siswa', WS: 'Wali Siswa'
};

// 5 kartu peran pada layar login (sesuai desain Stitch).
// Peran KM dan AD dipetakan ke kartu terdekat; mohon konfirmasi pemetaan ini.
const PORTAL = {
  superadmin: { label: 'Super Administrator', roles: ['SA', 'KM'] },
  guru:       { label: 'Guru & Wali Kelas', roles: ['GR', 'WL', 'BK', 'PU'] },
  operator:   { label: 'Operator / Tata Usaha', roles: ['OP', 'TU', 'AD', 'WK', 'PP'] },
  bendahara:  { label: 'Bendahara Madrasah', roles: ['BN'] },
  siswa:      { label: 'Siswa / Wali Siswa', roles: ['SW', 'WS'] }
};

// Definisi entitas master data. Satu fungsi generik melayani semua entitas.
const ENT = {
  guru: {
    sheet: 'Guru_Staf', prefix: 'GS', akun: true, ukey: 'NIK', username: ['NIP', 'NIK'],
    roleDefault: ['GR'], wajib: ['Nama', 'NIK'],
    kolom: ['ID', 'ID_Pengguna', 'NIK', 'NIP', 'Nama', 'JK', 'WA', 'Email', 'Jabatan', 'Status_Kepegawaian', 'Status']
  },
  siswa: {
    sheet: 'Siswa', prefix: 'SS', akun: true, ukey: 'NIS', username: ['NIS'],
    roleDefault: ['SW'], roleIzin: ['SW', 'WS'], wajib: ['Nama', 'NIS'],
    kolom: ['ID', 'ID_Pengguna', 'NIS', 'NISN', 'NIK', 'Nama', 'JK', 'TTL', 'Alamat', 'Nama_Ortu', 'WA_Ortu', 'WA_Siswa', 'Kelas_ID', 'Tahun_Masuk', 'Status']
  },
  kelas: {
    sheet: 'Kelas', prefix: 'KL', ukey: 'Nama', wajib: ['Nama', 'Tingkat'],
    kolom: ['ID', 'Nama', 'Jenjang', 'Tingkat', 'Wali_ID', 'Ruangan', 'Tahun_ID', 'Status']
  },
  mapel: {
    sheet: 'Mapel', prefix: 'MP', ukey: 'Kode', wajib: ['Kode', 'Nama'],
    kolom: ['ID', 'Kode', 'Nama', 'Kategori', 'Jenjang', 'Urutan', 'Status']
  },
  tahun: {
    sheet: 'Tahun_Akademik', prefix: 'TA', ukey: 'Nama', wajib: ['Nama', 'Semester'],
    kolom: ['ID', 'Nama', 'Semester', 'Mulai', 'Selesai', 'Status']
  }
};

// ===================== ENTRY POINTS =====================
let _MEMO = null;

function doGet(e) {
  const aksi = (e && e.parameter && e.parameter.action) || 'ping';
  if (aksi === 'ping') return json_({ success: true, message: 'SIM-MADRASAH API aktif' });
  return json_({ success: false, message: 'Action tidak dikenal' });
}

function doPost(e) {
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return json_(route_(p.action, p));
  } catch (err) {
    if (err.aman) return json_({ success: false, message: err.message, code: err.code });
    console.error(err.stack || err);
    return json_({ success: false, message: 'Terjadi kesalahan pada server', code: 500 });
  }
}

function route_(aksi, p) {
  if (aksi === 'login') return login_(p);

  const u = verifyToken_(p.token);
  if (!u) throw fail_('Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.', 401);

  switch (aksi) {
    case 'me':            return { success: true, data: sesiInfo_(u) };
    case 'dashboard':     return dashboard_(u);
    case 'list':          return list_(p, u);
    case 'save':          return simpan_(p, u);
    case 'delete':        return nonaktifkan_(p, u);
    case 'resetPassword': return resetSandi_(p, u);
    case 'import':        return impor_(p, u);
    default: throw fail_('Action tidak dikenal');
  }
}

// ===================== UTILITAS UMUM =====================
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Galat yang boleh ditampilkan ke pengguna. */
function fail_(msg, code) {
  const e = new Error(msg);
  e.aman = true;
  e.code = code || 400;
  return e;
}

function own_(obj, k) {
  return Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : null;
}

function ent_(nama) {
  const e = own_(ENT, nama);
  if (!e) throw fail_('Entitas tidak dikenal');
  return e;
}

function kosong_(v) {
  return v === undefined || v === null || String(v).trim() === '';
}

function cekWajib_(ent, o) {
  ent.wajib.forEach(k => { if (kosong_(o[k])) throw fail_('Kolom ' + k + ' wajib diisi'); });
}

function newId_(prefix) {
  return prefix + '-' + Utilities.getUuid().slice(0, 8).toUpperCase();
}

function denganKunci_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ===================== PROPERTI & RAHASIA =====================
function prop_(k, def) {
  if (!_MEMO) _MEMO = PropertiesService.getScriptProperties().getProperties();
  const v = _MEMO[k];
  return (v === undefined || v === '') ? (def === undefined ? '' : def) : v;
}

function setProp_(k, v) {
  PropertiesService.getScriptProperties().setProperty(k, String(v));
  if (_MEMO) _MEMO[k] = String(v);
}

function delProp_(k) {
  PropertiesService.getScriptProperties().deleteProperty(k);
  if (_MEMO) delete _MEMO[k];
}

function secret_() {
  let s = prop_('SESSION_SECRET');
  if (!s) { s = acak_(64); setProp_('SESSION_SECRET', s); }
  return s;
}

function acak_(n) {
  const huruf = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  while (s.length < n) {
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Math.random() + Date.now())
      .forEach(b => { if (s.length < n) s += huruf[(b & 0xff) % huruf.length]; });
  }
  return s;
}

function sandiAcak_(n) {
  const s = acak_(n);
  return /\d/.test(s) && /[A-Za-z]/.test(s) ? s : sandiAcak_(n);
}

/** Hash sandi: iterasi HMAC-SHA256 dengan salt. */
function hashPass_(pass, salt) {
  let h = String(pass);
  for (let i = 0; i < 300; i++) {
    h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + salt, salt));
  }
  return h;
}

/** Perbandingan waktu-konstan. */
function samaAman_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ===================== SESI TOKEN (HMAC stateless) =====================
function hmac_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, '');
}

function sign_(o) {
  const b = Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  return b + '.' + hmac_(b);
}

function padB64_(s) {
  while (s.length % 4) s += '=';
  return s;
}

/** Verifikasi token, cabut sesi bila perlu, lalu baca ulang status akun (live). */
function verifyToken_(t) {
  try {
    const bagian = String(t || '').split('.');
    if (bagian.length !== 2 || !samaAman_(hmac_(bagian[0]), bagian[1])) return null;
    const p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padB64_(bagian[0]))).getDataAsString());
    if (!p.x || p.x < Date.now()) return null;
    if (p.i < Number(prop_('REV_' + p.uid, 0))) return null;   // sesi sudah dicabut

    const r = penggunaRows_().find(x => x.ID_Pengguna === p.uid);
    if (!r || r.Status !== 'Aktif') return null;
    return { uid: r.ID_Pengguna, username: r.Username, nama: r.Nama, roles: splitRoles_(r.Roles), portal: p.p };
  } catch (err) {
    return null;
  }
}

function revokeAll_(uid) {
  setProp_('REV_' + uid, String(Date.now()));
}

function splitRoles_(s) {
  return String(s || '').split(',').map(x => x.trim()).filter(x => own_(ROLES, x));
}

function sesiInfo_(u) {
  const portal = own_(PORTAL, u.portal);
  return {
    uid: u.uid, username: u.username, nama: u.nama,
    portal: u.portal, portalLabel: portal ? portal.label : '',
    roles: u.roles, roleNames: u.roles.map(r => ROLES[r]),
    perms: perms_(u.roles)
  };
}

// ===================== SHEET HELPERS =====================
function sheet_(nama) {
  const id = prop_('SPREADSHEET_ID');
  const sh = id ? SpreadsheetApp.openById(id).getSheetByName(nama) : null;
  if (!sh) throw fail_('Database belum disiapkan. Jalankan setupAppEnvironment() terlebih dahulu.', 500);
  return sh;
}

function header_(nama) {
  const sh = sheet_(nama);
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}

/** Baca seluruh sheet sekali (batch) menjadi array objek; _row = nomor baris sheet. */
function rows_(nama) {
  const v = sheet_(nama).getDataRange().getValues();
  if (v.length < 2) return [];
  const h = v[0];
  return v.slice(1)
    .map((r, i) => { const o = { _row: i + 2 }; h.forEach((k, j) => { o[k] = r[j]; }); return o; })
    .filter(o => String(o[h[0]]) !== '');
}

/** Tulis satu baris. baris = 0 berarti tambah di akhir. Mengembalikan nomor baris. */
function tulis_(nama, baris, obj) {
  const sh = sheet_(nama);
  const h = header_(nama);
  const nilai = h.map(k => (obj[k] === undefined || obj[k] === null) ? '' : obj[k]);
  if (baris) {
    sh.getRange(baris, 1, 1, h.length).setValues([nilai]);
    return baris;
  }
  sh.appendRow(nilai);
  return sh.getLastRow();
}

function penggunaRows_() {
  return rows_('Pengguna');
}

function audit_(u, aksi, entitas, id, ket) {
  tulis_('Audit_Log', 0, {
    Waktu: new Date(), UID: u ? u.uid : 'system', Aksi: aksi,
    Entitas: entitas, ID_Data: id || '', Ringkas: ket || ''
  });
}

// ===================== LOGIN =====================
function login_(p) {
  const uname = String(p.username || '').trim().toLowerCase();
  const portal = own_(PORTAL, p.portal);
  if (!uname || !p.password || !portal) throw fail_('Lengkapi username, kata sandi, dan pilih peran');

  const kunci = 'LOCK_' + uname;
  const st = JSON.parse(prop_(kunci, '{"n":0,"until":0}'));
  if (st.until > Date.now()) {
    throw fail_('Terlalu banyak percobaan gagal. Coba lagi dalam ' + KUNCI_MENIT + ' menit.', 429);
  }

  const akun = penggunaRows_().find(r => String(r.Username).toLowerCase() === uname);
  const cocok = !!akun && samaAman_(hashPass_(p.password, akun.Salt), akun.Hash);
  if (!cocok || akun.Status !== 'Aktif') {
    st.n += 1;
    if (st.n >= MAX_GAGAL) { st.until = Date.now() + KUNCI_MENIT * 60000; st.n = 0; }
    setProp_(kunci, JSON.stringify(st));
    throw fail_('Username atau kata sandi salah', 401);
  }

  const roles = splitRoles_(akun.Roles);
  if (!roles.some(r => portal.roles.includes(r))) {
    throw fail_('Akun ini tidak memiliki peran untuk ' + portal.label, 403);
  }

  delProp_(kunci);
  tulis_('Pengguna', akun._row, Object.assign({}, akun, { Last_Login: new Date() }));

  const u = { uid: akun.ID_Pengguna, username: akun.Username, nama: akun.Nama, roles: roles, portal: p.portal };
  const token = sign_({ uid: u.uid, p: p.portal, i: Date.now(), x: Date.now() + SESI_JAM * 3600000 });
  return { success: true, token: token, data: sesiInfo_(u) };
}

// ===================== RBAC =====================
function hak_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('HAK_V1');
  if (c) return JSON.parse(c);
  const m = {};
  rows_('Hak_Akses').forEach(r => {
    m[r.Modul] = m[r.Modul] || {};
    m[r.Modul][r.Role] = r.Level;
  });
  cache.put('HAK_V1', JSON.stringify(m), 300);
  return m;
}

/** Level terbaik per modul dari seluruh peran pengguna. */
function perms_(roles) {
  const h = hak_();
  const out = {};
  Object.keys(h).forEach(modul => {
    let best = '-';
    roles.forEach(r => {
      const lv = h[modul][r] || '-';
      if (LEVEL[lv] > LEVEL[best]) best = lv;
    });
    out[modul] = best;
  });
  return out;
}

/** Pengecekan hak di server pada setiap permintaan. */
function izin_(u, modul, minimal) {
  const lv = perms_(u.roles)[modul] || '-';
  if (LEVEL[lv] < LEVEL[minimal]) throw fail_('Anda tidak memiliki akses untuk tindakan ini.', 403);
  return lv;
}

// ===================== DASHBOARD =====================
function dashboard_(u) {
  const data = { perms: perms_(u.roles) };
  if (LEVEL[data.perms.master_data || '-'] >= LEVEL.L) {
    const guru = rows_('Guru_Staf').filter(r => r.Status === 'Aktif');
    const siswa = rows_('Siswa').filter(r => r.Status === 'Aktif');
    const kelas = rows_('Kelas').filter(r => r.Status === 'Aktif');
    const tahun = rows_('Tahun_Akademik').find(r => r.Status === 'Aktif');
    const namaKelas = {};
    kelas.forEach(k => { namaKelas[k.ID] = k.Nama; });
    const perKelas = {};
    siswa.forEach(s => {
      const n = namaKelas[s.Kelas_ID] || 'Tanpa kelas';
      perKelas[n] = (perKelas[n] || 0) + 1;
    });
    data.ringkas = {
      guru: guru.length,
      siswa: siswa.length,
      kelas: kelas.length,
      lk: siswa.filter(s => s.JK === 'L').length,
      pr: siswa.filter(s => s.JK === 'P').length,
      tahunAktif: tahun ? tahun.Nama : '-',
      perKelas: Object.keys(perKelas).sort().map(k => ({ kelas: k, jumlah: perKelas[k] }))
    };
  }
  return { success: true, data: data };
}

// ===================== LIST =====================
function list_(p, u) {
  const ent = ent_(p.entity);
  const lv = izin_(u, 'master_data', 'S');
  let rows = rows_(ent.sheet);

  // Row-level: level S hanya boleh melihat data miliknya sendiri.
  if (LEVEL[lv] < LEVEL.L) rows = rows.filter(r => r.ID_Pengguna && r.ID_Pengguna === u.uid);

  if (ent.akun) {
    const peta = {};
    penggunaRows_().forEach(a => { peta[a.ID_Pengguna] = a; });
    rows.forEach(r => {
      const a = peta[r.ID_Pengguna];
      r.Username = a ? a.Username : '';
      r.roles = a ? a.Roles : '';
    });
  }

  const q = String(p.q || '').toLowerCase().trim();
  if (q) rows = rows.filter(r => Object.keys(r).some(k => k !== '_row' && String(r[k]).toLowerCase().includes(q)));

  const tz = Session.getScriptTimeZone();
  const out = rows.map(r => {
    const o = {};
    Object.keys(r).forEach(k => {
      if (k === '_row') return;
      const v = r[k];
      o[k] = v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v;
    });
    return o;
  });
  return { success: true, data: out, total: out.length };
}

// ===================== SIMPAN, IMPOR, NONAKTIFKAN =====================
function sanitasi_(d, ent) {
  const o = {};
  ent.kolom.forEach(k => {
    if (k === 'ID_Pengguna' || d[k] === undefined) return;   // ID_Pengguna hanya diisi server
    o[k] = typeof d[k] === 'string' ? d[k].trim().slice(0, 500) : d[k];
  });
  if (o.Email && !/^\S+@\S+\.\S+$/.test(o.Email)) throw fail_('Format email tidak valid');
  return o;
}

/** Validasi peran. Mengembalikan null bila tidak ada peran valid (berarti: tidak diubah). */
function peranValid_(list, ent, u) {
  const arr = typeof list === 'string' ? list.split(',') : list;
  if (!Array.isArray(arr)) return null;
  const r = arr.map(x => String(x).trim()).filter(x => own_(ROLES, x));
  if (!r.length) return null;
  if (ent.roleIzin && r.some(x => !ent.roleIzin.includes(x))) throw fail_('Peran tidak sesuai untuk data ini');
  if (r.includes('SA') && !u.roles.includes('SA')) throw fail_('Hanya Super Administrator yang dapat memberi peran SA');
  return r;
}

function arsipkanLain_(rows, id) {
  rows.forEach(r => {
    if (String(r.ID) !== String(id) && r.Status === 'Aktif') {
      r.Status = 'Arsip';
      tulis_('Tahun_Akademik', r._row, r);
    }
  });
}

/**
 * Inti tambah/ubah. Dipakai oleh simpan (satu baris) dan impor (banyak baris).
 * Mencocokkan data lama lewat ID atau kunci unik (ukey), dan mengembalikan hasil per baris.
 */
function upsertBatch_(ent, items, u) {
  return denganKunci_(() => {
    const rows = rows_(ent.sheet);
    const pengguna = ent.akun ? penggunaRows_() : [];
    const hasil = [];

    items.forEach((raw, i) => {
      try {
        const d = sanitasi_(raw || {}, ent);
        const rolesIn = ent.akun ? peranValid_(raw && raw.roles, ent, u) : null;
        const ada = d.ID
          ? rows.find(r => String(r.ID) === String(d.ID))
          : (ent.ukey && !kosong_(d[ent.ukey]) ? rows.find(r => String(r[ent.ukey]) === String(d[ent.ukey])) : null);
        if (d.ID && !ada) throw fail_('Data tidak ditemukan');

        if (!ada) {
          // ----- TAMBAH -----
          const obj = Object.assign({ Status: 'Aktif' }, d, { ID: newId_(ent.prefix) });
          cekWajib_(ent, obj);
          let sandi = null, uname = '';
          if (ent.akun) {
            uname = ent.username.map(k => String(obj[k] || '').trim()).find(Boolean) || '';
            if (!uname) throw fail_('NIP/NIK atau NIS wajib diisi untuk membuat akun');
            if (pengguna.some(p => String(p.Username).toLowerCase() === uname.toLowerCase())) {
              throw fail_('Username ' + uname + ' sudah digunakan');
            }
            sandi = sandiAcak_(10);
            const salt = Utilities.getUuid();
            const pr = {
              ID_Pengguna: newId_('USR'), Username: uname.toLowerCase(), Nama: obj.Nama,
              Roles: (rolesIn || ent.roleDefault).join(','), Hash: hashPass_(sandi, salt), Salt: salt,
              Status: 'Aktif', Ref_ID: obj.ID, Last_Login: '', Dibuat: new Date()
            };
            pr._row = tulis_('Pengguna', 0, pr);
            pengguna.push(pr);
            obj.ID_Pengguna = pr.ID_Pengguna;
          }
          obj._row = tulis_(ent.sheet, 0, obj);
          rows.push(obj);
          if (ent.sheet === 'Tahun_Akademik' && obj.Status === 'Aktif') arsipkanLain_(rows, obj.ID);
          hasil.push({ ok: true, mode: 'tambah', id: obj.ID, sandi: sandi, uname: uname, baris: i + 1 });
        } else {
          // ----- UBAH -----
          const merged = Object.assign({}, ada, d);
          cekWajib_(ent, merged);
          if (ent.ukey && rows.some(r => r._row !== ada._row && String(r[ent.ukey]) === String(merged[ent.ukey]))) {
            throw fail_(ent.ukey + ' ' + merged[ent.ukey] + ' sudah terdaftar');
          }
          tulis_(ent.sheet, ada._row, merged);
          Object.assign(ada, merged);

          if (ent.akun) {
            const pr = pengguna.find(p => p.ID_Pengguna === ada.ID_Pengguna);
            if (pr) {
              if (rolesIn) pr.Roles = rolesIn.join(',');
              pr.Nama = merged.Nama;
              pr.Status = merged.Status === 'Aktif' ? 'Aktif' : 'Nonaktif';
              tulis_('Pengguna', pr._row, pr);
            }
          }
          if (ent.sheet === 'Tahun_Akademik' && merged.Status === 'Aktif') arsipkanLain_(rows, merged.ID);
          hasil.push({ ok: true, mode: 'ubah', id: merged.ID, baris: i + 1 });
        }
      } catch (err) {
        if (!err.aman) console.error(err.stack || err);
        hasil.push({ ok: false, baris: i + 1, pesan: err.aman ? err.message : 'Gagal menyimpan baris ini' });
      }
    });
    return hasil;
  });
}

function simpan_(p, u) {
  const ent = ent_(p.entity);
  izin_(u, 'master_data', 'K');
  const h = upsertBatch_(ent, [p.data || {}], u)[0];
  if (!h.ok) throw fail_(h.pesan);
  audit_(u, h.mode === 'tambah' ? 'TAMBAH' : 'UBAH', ent.sheet, h.id);
  return {
    success: true,
    message: h.mode === 'tambah' ? 'Data berhasil ditambahkan' : 'Perubahan berhasil disimpan',
    id: h.id,
    username: h.uname || null,
    sandi: h.sandi || null
  };
}

function impor_(p, u) {
  const ent = ent_(p.entity);
  izin_(u, 'master_data', 'K');
  const items = Array.isArray(p.rows) ? p.rows.slice(0, 1000) : [];
  if (!items.length) throw fail_('Berkas kosong atau format tidak sesuai');

  const hasil = upsertBatch_(ent, items, u);
  const tambah = hasil.filter(h => h.ok && h.mode === 'tambah').length;
  const ubah = hasil.filter(h => h.ok && h.mode === 'ubah').length;
  const gagal = hasil.filter(h => !h.ok).map(h => ({ baris: h.baris, pesan: h.pesan }));
  const akunBaru = hasil.filter(h => h.ok && h.sandi).map(h => ({ baris: h.baris, username: h.uname, sandi: h.sandi }));

  audit_(u, 'IMPOR', ent.sheet, '', 'tambah=' + tambah + ', ubah=' + ubah + ', gagal=' + gagal.length);
  return {
    success: true,
    message: 'Impor selesai: ' + tambah + ' ditambahkan, ' + ubah + ' diperbarui, ' + gagal.length + ' gagal.',
    data: { tambah: tambah, ubah: ubah, gagal: gagal, akunBaru: akunBaru }
  };
}

function nonaktifkan_(p, u) {
  const ent = ent_(p.entity);
  izin_(u, 'master_data', 'P');

  return denganKunci_(() => {
    const r = rows_(ent.sheet).find(x => String(x.ID) === String(p.id));
    if (!r) throw fail_('Data tidak ditemukan');
    const isTahun = ent.sheet === 'Tahun_Akademik';
    if (isTahun && r.Status === 'Aktif') {
      throw fail_('Tahun akademik yang sedang aktif tidak dapat diarsipkan. Aktifkan tahun lain terlebih dahulu.');
    }
    r.Status = isTahun ? 'Arsip' : 'Nonaktif';
    tulis_(ent.sheet, r._row, r);

    if (ent.akun && r.ID_Pengguna) {
      const pg = penggunaRows_().find(x => x.ID_Pengguna === r.ID_Pengguna);
      if (pg) {
        pg.Status = 'Nonaktif';
        tulis_('Pengguna', pg._row, pg);
        revokeAll_(pg.ID_Pengguna);
      }
    }
    audit_(u, 'NONAKTIF', ent.sheet, r.ID);
    return { success: true, message: 'Data dinonaktifkan' };
  });
}

/** Reset sandi akun: sandi baru ditampilkan sekali, sesi lama dicabut. */
function resetSandi_(p, u) {
  const ent = ent_(p.entity);
  if (!ent.akun) throw fail_('Entitas ini tidak memiliki akun');
  izin_(u, 'master_data', 'K');

  return denganKunci_(() => {
    const r = rows_(ent.sheet).find(x => String(x.ID) === String(p.id));
    if (!r || !r.ID_Pengguna) throw fail_('Akun tidak ditemukan');
    const pg = penggunaRows_().find(x => x.ID_Pengguna === r.ID_Pengguna);
    if (!pg) throw fail_('Akun tidak ditemukan');

    const sandi = sandiAcak_(10);
    const salt = Utilities.getUuid();
    pg.Salt = salt;
    pg.Hash = hashPass_(sandi, salt);
    tulis_('Pengguna', pg._row, pg);
    revokeAll_(pg.ID_Pengguna);
    delProp_('LOCK_' + String(pg.Username).toLowerCase());
    audit_(u, 'RESET_SANDI', ent.sheet, r.ID);
    return {
      success: true,
      message: 'Sandi baru dibuat. Berikan kepada pengguna dan minta segera diganti.',
      sandi: sandi
    };
  });
}
