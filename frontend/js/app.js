/* SIM-MADRASAH · Tahap 1 · app.js
 * SPA ringan. Semua data diambil dari backend GAS (REST JSON).
 * Hak akses ditegakkan di server; antarmuka ini hanya menyembunyikan tombol yang tidak diizinkan.
 */
'use strict';

// ===================== UTILITAS =====================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const kpi = (label, nilai) => `<div class="kpi"><span>${esc(label)}</span><strong>${esc(nilai)}</strong></div>`;

const SESI_KEY = 'simmadrasah.sesi';
const TEMA_KEY = 'simmadrasah.tema';
const LVL = { P: 4, K: 3, L: 2, S: 1, '-': 0 };
const ROLE_NAMA = {
  SA: 'Super Administrator', KM: 'Kepala Madrasah', AD: 'Administrator', OP: 'Operator Madrasah',
  WK: 'Wakil Kepala Madrasah', TU: 'Tata Usaha', BN: 'Bendahara', GR: 'Guru', WL: 'Wali Kelas',
  BK: 'Guru BK', PU: 'Pengawas Ujian', PP: 'Petugas Perpustakaan', SW: 'Siswa', WS: 'Wali Siswa'
};

// Lima kartu peran pada layar login (sesuai Stitch)
const PORTAL = [
  { id: 'superadmin', judul: 'Super Administrator', ket: 'Kelola sistem, peran, dan seluruh modul' },
  { id: 'guru', judul: 'Guru & Wali Kelas', ket: 'Jurnal, nilai, presensi, kelas binaan' },
  { id: 'operator', judul: 'Operator / Tata Usaha', ket: 'Data induk, administrasi, surat izin' },
  { id: 'bendahara', judul: 'Bendahara Madrasah', ket: 'Pembayaran, tabungan, kas, gaji, BOS' },
  { id: 'siswa', judul: 'Siswa / Wali Siswa', ket: 'Data dan layanan milik sendiri' }
];

const STATUS_OPSI = [['Aktif', 'Aktif'], ['Nonaktif', 'Nonaktif']];
const JK_OPSI = [['L', 'Laki-laki'], ['P', 'Perempuan']];

// Definisi form & tabel per entitas. Kolom: [kunci, label, wajib, tipe, opsi|ref]
const ENT = {
  guru: {
    judul: 'Guru & Staf', akun: true, roleOpsi: ['GR', 'WL', 'BK', 'PU', 'WK', 'TU', 'OP', 'AD', 'KM', 'BN', 'PP'],
    roleDefault: ['GR'], refs: [],
    kolom: [
      ['Nama', 'Nama lengkap', 1, 'text'],
      ['NIK', 'NIK', 1, 'text'],
      ['NIP', 'NIP / NUPTK', 0, 'text'],
      ['JK', 'Jenis kelamin', 0, 'select', JK_OPSI],
      ['WA', 'WhatsApp', 0, 'text'],
      ['Email', 'Email', 0, 'email'],
      ['Jabatan', 'Jabatan', 0, 'text'],
      ['Status_Kepegawaian', 'Status kepegawaian', 0, 'select', [['PNS', 'PNS'], ['PPPK', 'PPPK'], ['GTY', 'GTY'], ['GTT', 'GTT'], ['Honorer', 'Honorer']]],
      ['Status', 'Status', 0, 'select', STATUS_OPSI]
    ],
    tabel: ['Nama', 'NIK', 'NIP', 'Username', 'roles', 'Jabatan', 'Status']
  },
  siswa: {
    judul: 'Siswa', akun: true, roleOpsi: ['SW', 'WS'], roleDefault: ['SW'], refs: ['kelas'],
    kolom: [
      ['Nama', 'Nama lengkap', 1, 'text'],
      ['NIS', 'NIS', 1, 'text'],
      ['NISN', 'NISN', 0, 'text'],
      ['NIK', 'NIK', 0, 'text'],
      ['JK', 'Jenis kelamin', 0, 'select', JK_OPSI],
      ['TTL', 'Tempat, tanggal lahir', 0, 'text'],
      ['Alamat', 'Alamat', 0, 'area'],
      ['Nama_Ortu', 'Nama orang tua / wali', 0, 'text'],
      ['WA_Ortu', 'WhatsApp orang tua', 0, 'text'],
      ['WA_Siswa', 'WhatsApp siswa', 0, 'text'],
      ['Kelas_ID', 'Kelas', 0, 'ref', 'kelas'],
      ['Tahun_Masuk', 'Tahun masuk', 0, 'number'],
      ['Status', 'Status', 0, 'select', STATUS_OPSI]
    ],
    tabel: ['NIS', 'Nama', 'Kelas_ID', 'Username', 'roles', 'Status']
  },
  kelas: {
    judul: 'Kelas', akun: false, refs: ['guru', 'tahun'],
    kolom: [
      ['Nama', 'Nama kelas', 1, 'text'],
      ['Jenjang', 'Jenjang', 0, 'select', [['MI', 'MI'], ['MTs', 'MTs'], ['MA', 'MA']]],
      ['Tingkat', 'Tingkat', 1, 'text'],
      ['Wali_ID', 'Wali kelas', 0, 'ref', 'guru'],
      ['Ruangan', 'Ruangan', 0, 'text'],
      ['Tahun_ID', 'Tahun akademik', 0, 'ref', 'tahun'],
      ['Status', 'Status', 0, 'select', STATUS_OPSI]
    ],
    tabel: ['Nama', 'Jenjang', 'Tingkat', 'Wali_ID', 'Ruangan', 'Tahun_ID', 'Status']
  },
  mapel: {
    judul: 'Mata Pelajaran', akun: false, refs: [],
    kolom: [
      ['Kode', 'Kode', 1, 'text'],
      ['Nama', 'Nama mapel', 1, 'text'],
      ['Kategori', 'Kategori', 0, 'text'],
      ['Jenjang', 'Jenjang', 0, 'select', [['Semua', 'Semua'], ['MI', 'MI'], ['MTs', 'MTs'], ['MA', 'MA']]],
      ['Urutan', 'Urutan', 0, 'number'],
      ['Status', 'Status', 0, 'select', STATUS_OPSI]
    ],
    tabel: ['Urutan', 'Kode', 'Nama', 'Kategori', 'Jenjang', 'Status']
  },
  tahun: {
    judul: 'Tahun Akademik', akun: false, refs: [],
    kolom: [
      ['Nama', 'Nama (contoh: 2026/2027 Ganjil)', 1, 'text'],
      ['Semester', 'Semester', 1, 'select', [['Ganjil', 'Ganjil'], ['Genap', 'Genap']]],
      ['Mulai', 'Tanggal mulai', 0, 'date'],
      ['Selesai', 'Tanggal selesai', 0, 'date'],
      ['Status', 'Status', 0, 'select', [['Aktif', 'Aktif (berjalan)'], ['Arsip', 'Arsip']]]
    ],
    tabel: ['Nama', 'Semester', 'Mulai', 'Selesai', 'Status']
  }
};

const NAV = [
  { id: 'dashboard', label: 'Dashboard', modul: 'dashboard', min: 'S', kode: 'DB' },
  { id: 'guru', label: 'Guru & Staf', modul: 'master_data', min: 'S', kode: 'GU' },
  { id: 'siswa', label: 'Siswa', modul: 'master_data', min: 'S', kode: 'SI' },
  { id: 'kelas', label: 'Kelas', modul: 'master_data', min: 'S', kode: 'KL' },
  { id: 'mapel', label: 'Mata Pelajaran', modul: 'master_data', min: 'S', kode: 'MP' },
  { id: 'tahun', label: 'Tahun Akademik', modul: 'master_data', min: 'S', kode: 'TA' }
];

// ===================== STATE =====================
let sesi = null;
const cacheList = {};    // cache daftar referensi (kelas, guru, tahun)
let sibuk = 0;

// ===================== KOMUNIKASI API =====================
function loader(d) {
  sibuk = Math.max(0, sibuk + (d ? 1 : -1));
  $('#loader').hidden = sibuk === 0;
}

async function api(aksi, isi = {}) {
  if (!GAS_URL || GAS_URL.includes('GANTI_')) {
    throw new Error('URL Web App belum diatur di js/config.js');
  }
  loader(true);
  try {
    const res = await fetch(GAS_URL, {
      method: 'POST',
      // WAJIB text/plain agar tidak memicu preflight CORS pada Apps Script
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: aksi, token: sesi ? sesi.token : undefined, ...isi })
    });
    const j = await res.json();
    if (!j.success) {
      if (j.code === 401 && aksi !== 'login') keluar(true);
      throw new Error(j.message || 'Permintaan gagal');
    }
    return j;
  } catch (err) {
    if (err instanceof TypeError) throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet.');
    throw err;
  } finally {
    loader(false);
  }
}

// ===================== UI: TOAST, MODAL, KONFIRMASI =====================
function toast(pesan, tipe = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast ' + tipe;
  el.textContent = pesan;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 4000);
}

function modal(html) {
  const m = document.createElement('div');
  m.className = 'modal-bg';
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener('click', (e) => {
    if (e.target === m || e.target.closest('[data-tutup]')) m.remove();
  });
  $('#modalRoot').append(m);
  return m;
}

function konfirm(pesan, label = 'Ya, lanjutkan', bahaya = false) {
  return new Promise((resolve) => {
    const m = modal(`<h2>Konfirmasi</h2><p>${esc(pesan)}</p>
      <footer><button class="btn ghost" type="button" data-tutup>Batal</button>
      <button class="btn ${bahaya ? 'danger' : 'primary'}" type="button" data-ya>${esc(label)}</button></footer>`);
    m.querySelector('[data-ya]').onclick = () => { m.remove(); resolve(true); };
    m.addEventListener('click', (e) => {
      if (e.target === m || e.target.closest('[data-tutup]')) resolve(false);
    });
  });
}

function tampilSandi(judul, username, sandi) {
  const m = modal(`<h2>${esc(judul)}</h2>
    <p>Simpan kredensial berikut. <b>Sandi hanya ditampilkan sekali.</b></p>
    <p><b>Username:</b> ${esc(username)}</p>
    <div class="sandi-box">${esc(sandi)}</div>
    <footer><button class="btn ghost" type="button" data-salin>Salin</button>
    <button class="btn primary" type="button" data-tutup>Sudah saya catat</button></footer>`);
  m.querySelector('[data-salin]').onclick = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(`Username: ${username}\nSandi: ${sandi}`);
    toast('Disalin ke papan klip');
  };
}

// ===================== PENYIMPANAN SESI & TEMA =====================
function simpanSesi() { localStorage.setItem(SESI_KEY, JSON.stringify(sesi)); }
function muatSesi() {
  try { return JSON.parse(localStorage.getItem(SESI_KEY) || 'null'); } catch (e) { return null; }
}

function terapkanTema(t) {
  document.documentElement.dataset.theme = t;
  $('#btnTema').textContent = t === 'dark' ? 'Mode terang' : 'Mode gelap';
  localStorage.setItem(TEMA_KEY, t);
}

// ===================== AUTENTIKASI =====================
function renderPeran() {
  $('#peran').innerHTML = PORTAL.map((p, i) => `
    <label class="peran">
      <input type="radio" name="portal" value="${p.id}" ${i === 0 ? 'checked' : ''}>
      <strong>${esc(p.judul)}</strong>
      <small>${esc(p.ket)}</small>
    </label>`).join('');
}

async function masuk(e) {
  e.preventDefault();
  const errEl = $('#lErr');
  const tampilErr = (m) => { errEl.textContent = m; errEl.hidden = false; };
  errEl.hidden = true;

  const portal = (document.querySelector('input[name=portal]:checked') || {}).value;
  const username = $('#lUser').value.trim();
  const password = $('#lPass').value;
  if (!portal) return tampilErr('Pilih peran terlebih dahulu.');
  if (!username || !password) return tampilErr('Isi username dan kata sandi.');

  try {
    const j = await api('login', { username, password, portal });
    sesi = { token: j.token, ...j.data };
    simpanSesi();
    $('#lPass').value = '';
    bukaApp();
  } catch (ex) {
    tampilErr(ex.message);
  }
}

function keluar(paksa = false) {
  sesi = null;
  localStorage.removeItem(SESI_KEY);
  $('#vApp').hidden = true;
  $('#vLogin').hidden = false;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (paksa) toast('Sesi berakhir. Silakan masuk kembali.', 'warn');
}

// ===================== SHELL & NAVIGASI =====================
const lvl = (modul) => LVL[(sesi && sesi.perms && sesi.perms[modul]) || '-'] ?? 0;
const bisa = (modul, min) => lvl(modul) >= LVL[min];
const navTersedia = () => NAV.filter(n => bisa(n.modul, n.min));

function bukaApp() {
  $('#vLogin').hidden = true;
  $('#vApp').hidden = false;
  $('#tbUser').textContent = sesi.nama;
  $('#sbUser').textContent = (sesi.roleNames || []).join(', ');
  $('#sbPortal').textContent = sesi.portalLabel || '';
  renderNav();

  const awal = navTersedia()[0]?.id || 'dashboard';
  if (!location.hash || location.hash === '#/' || location.hash === '#') {
    location.hash = '#/' + awal;   // hashchange akan memanggil route()
  } else {
    route();
  }
}

function renderNav() {
  const items = navTersedia();
  $('#navDesktop').innerHTML = items.map(n =>
    `<a href="#/${n.id}" data-nav="${n.id}"><span class="ikon">${n.kode}</span><span>${esc(n.label)}</span></a>`
  ).join('');
  $('#navMobile').innerHTML = items.map(n =>
    `<a href="#/${n.id}" data-nav="${n.id}"><span class="ikon">${n.kode}</span><span>${esc(n.label.split(' ')[0])}</span></a>`
  ).join('');
}

function tandaNav(id) {
  $$('[data-nav]').forEach(a => a.classList.toggle('aktif', a.dataset.nav === id));
}

function route() {
  if (!sesi) return;
  const items = navTersedia();
  let id = location.hash.replace(/^#\/?/, '') || (items[0] ? items[0].id : 'dashboard');
  if (!items.some(n => n.id === id)) id = items[0] ? items[0].id : 'dashboard';
  tandaNav(id);
  const judul = (NAV.find(n => n.id === id) || {}).label || 'Dashboard';
  document.title = judul + ' · SIM-MADRASAH';

  const halaman = id === 'dashboard' ? viewDashboard() : viewEntitas(id);
  halaman.catch((err) => {
    $('#content').innerHTML = `<div class="card empty"><strong>Gagal memuat halaman</strong><p>${esc(err.message)}</p></div>`;
  });
}

// ===================== DASHBOARD =====================
async function viewDashboard() {
  const el = $('#content');
  const j = await api('dashboard');
  const r = j.data.ringkas;

  if (!r) {
    el.innerHTML = `<header class="page-head"><div>
        <h1>Selamat datang, ${esc(sesi.nama)}</h1><p class="sub">${esc(sesi.portalLabel)}</p></div></header>
      <section class="card"><p>Ringkasan dan layanan untuk peran Anda akan tersedia pada tahap berikutnya.
        Gunakan menu di samping untuk melihat data milik Anda.</p></section>`;
    return;
  }

  const maks = Math.max(1, ...r.perKelas.map(x => x.jumlah));
  el.innerHTML = `
    <header class="page-head"><div>
      <h1>Dashboard</h1><p class="sub">Tahun akademik: ${esc(r.tahunAktif)}</p></div></header>
    <div class="kpi-grid">
      ${kpi('Siswa aktif', r.siswa)}
      ${kpi('Guru & staf aktif', r.guru)}
      ${kpi('Kelas aktif', r.kelas)}
      ${kpi('Laki-laki / Perempuan', r.lk + ' / ' + r.pr)}
    </div>
    <section class="card">
      <h2>Jumlah siswa per kelas</h2>
      ${r.perKelas.length
        ? r.perKelas.map(x => `<div class="bar-row"><span>${esc(x.kelas)}</span>
            <div class="bar"><i style="width:${(x.jumlah / maks) * 100}%"></i></div><b>${x.jumlah}</b></div>`).join('')
        : '<p class="muted">Belum ada data siswa.</p>'}
    </section>`;
}

// ===================== REFERENSI & FORMAT =====================
async function muatRef(nama) {
  if (!cacheList[nama]) {
    const j = await api('list', { entity: nama });
    cacheList[nama] = j.data;
  }
  return cacheList[nama];
}

function invalidasiSemua() {
  Object.keys(cacheList).forEach(k => delete cacheList[k]);
}

const namaRef = (ref, id) => {
  const r = (cacheList[ref] || []).find(x => String(x.ID) === String(id));
  return r ? (r.Nama || '') : (id ? '—' : '');
};

const labelKolom = (E, k) => {
  const c = E.kolom.find(x => x[0] === k);
  if (c) return c[1];
  return { Username: 'Username', roles: 'Peran', Status: 'Status', Kelas_ID: 'Kelas',
    Wali_ID: 'Wali kelas', Tahun_ID: 'Tahun akademik' }[k] || k;
};

function fmtTgl(v) {
  if (!v) return '—';
  const d = new Date(String(v).length === 10 ? v + 'T00:00:00' : v);
  return isNaN(d) ? esc(v) : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function tampilSel(k, v) {
  if (k === 'Status') {
    const s = String(v).toLowerCase();
    const kelas = s === 'aktif' ? 'aktif' : s === 'arsip' ? 'arsip' : 'non';
    return `<span class="badge ${kelas}">${esc(v)}</span>`;
  }
  if (k === 'roles') {
    return String(v || '').split(',').filter(Boolean)
      .map(r => `<span class="chip">${esc(ROLE_NAMA[r] || r)}</span>`).join('');
  }
  if (k === 'Kelas_ID') return esc(namaRef('kelas', v));
  if (k === 'Wali_ID') return esc(namaRef('guru', v));
  if (k === 'Tahun_ID') return esc(namaRef('tahun', v));
  if (k === 'Mulai' || k === 'Selesai') return fmtTgl(v);
  return esc(v);
}

const labelRow = (r) => r.Nama || r.NIS || r.Kode || '';

// ===================== VIEW: ENTITAS MASTER DATA =====================
async function viewEntitas(key) {
  const E = ENT[key];
  const bolehUbah = bisa('master_data', 'K');
  const el = $('#content');

  el.innerHTML = `
    <header class="page-head">
      <div><h1>${esc(E.judul)}</h1><p class="sub" id="ringkas">Memuat data…</p></div>
      <div class="actions">
        ${bolehUbah ? '<button class="btn ghost" type="button" data-aksi="impor">Impor Excel</button>' : ''}
        <button class="btn ghost" type="button" data-aksi="ekspor">Ekspor Excel</button>
        ${bolehUbah ? '<button class="btn primary" type="button" data-aksi="tambah">+ Tambah</button>' : ''}
      </div>
    </header>
    <div class="toolbar">
      <input id="cari" class="input" type="search" placeholder="Cari nama, NIS/NIK, kode…" aria-label="Cari data">
      <select id="fStatus" class="input" aria-label="Filter status">
        <option value="">Semua status</option>
        <option>Aktif</option><option>Nonaktif</option><option>Arsip</option>
      </select>
    </div>
    <div id="tabel" class="card table-wrap"></div>
    <input type="file" id="fileImpor" accept=".xlsx,.xls,.csv" hidden>`;

  await Promise.all(E.refs.map(muatRef));

  let data = [];
  let timer = null;

  const rowsTerfilter = () => {
    const st = $('#fStatus').value;
    return data.filter(r => !st || r.Status === st);
  };

  const aksiBtn = (r) => {
    const nonaktif = r.Status === 'Nonaktif' || r.Status === 'Arsip';
    return `<button class="link" type="button" data-edit="${esc(r.ID)}">Ubah</button>` +
      (E.akun && r.Username ? ` <button class="link" type="button" data-reset="${esc(r.ID)}">Reset sandi</button>` : '') +
      (!nonaktif ? ` <button class="link danger" type="button" data-hapus="${esc(r.ID)}">Nonaktifkan</button>` : '');
  };

  const render = () => {
    const rows = rowsTerfilter();
    $('#ringkas').textContent = `${rows.length} dari ${data.length} data`;
    if (!rows.length) {
      $('#tabel').innerHTML = `<div class="empty"><strong>Belum ada data</strong>
        <p>Tambahkan data baru${bolehUbah ? ' atau impor dari berkas Excel' : ''}.</p></div>`;
      return;
    }
    $('#tabel').innerHTML = `<table>
      <thead><tr>${E.tabel.map(k => `<th>${esc(labelKolom(E, k))}</th>`).join('')}${bolehUbah ? '<th>Aksi</th>' : ''}</tr></thead>
      <tbody>${rows.map(r => `<tr>
        ${E.tabel.map(k => `<td data-label="${esc(labelKolom(E, k))}">${tampilSel(k, r[k])}</td>`).join('')}
        ${bolehUbah ? `<td class="aksi" data-label="Aksi">${aksiBtn(r)}</td>` : ''}
      </tr>`).join('')}</tbody></table>`;
  };

  const muat = async () => {
    const j = await api('list', { entity: key, q: $('#cari').value.trim() });
    data = j.data;
    render();
  };

  // Event: tabel & tombol aksi (didelegasikan)
  el.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.aksi === 'tambah') return bukaForm(E, key, {}, muat);
      if (b.dataset.aksi === 'ekspor') return ekspor(E, key, rowsTerfilter());
      if (b.dataset.aksi === 'impor') return $('#fileImpor').click();

      const id = b.dataset.edit || b.dataset.reset || b.dataset.hapus;
      if (!id) return;
      const row = data.find(r => String(r.ID) === id);
      if (!row) return;

      if (b.dataset.edit) return bukaForm(E, key, row, muat);

      if (b.dataset.reset) {
        const ok = await konfirm(`Buat sandi baru untuk ${labelRow(row)}? Sandi lama dan sesi aktif akan tidak berlaku.`, 'Reset sandi', true);
        if (!ok) return;
        const j = await api('resetPassword', { entity: key, id: row.ID });
        tampilSandi('Sandi baru', row.Username, j.sandi);
        return;
      }

      if (b.dataset.hapus) {
        const ok = await konfirm(`Nonaktifkan ${labelRow(row)}? Data tidak dihapus permanen dan dapat diaktifkan kembali.`, 'Nonaktifkan', true);
        if (!ok) return;
        await api('delete', { entity: key, id: row.ID });
        toast('Data dinonaktifkan');
        invalidasiSemua();
        muat();
      }
    } catch (err) {
      toast(err.message, 'err');
    }
  };

  // Event: cari (debounce) & impor berkas
  $('#cari').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => muat().catch(err => toast(err.message, 'err')), 300);
  });
  $('#fStatus').addEventListener('change', render);

  $('#fileImpor').onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const rows = await bacaExcel(file);
      const j = await api('import', { entity: key, rows });
      invalidasiSemua();
      ringkasImpor(j.data);
      muat();
    } catch (err) {
      toast(err.message, 'err');
    }
  };

  await muat();
}

// ===================== FORM TAMBAH / UBAH =====================
function fieldHtml(k, l, wajib, t, opsi, nilai) {
  const id = 'f_' + k;
  const v = nilai === undefined || nilai === null ? '' : nilai;
  const lbl = `<label for="${id}">${esc(l)}${wajib ? ' <span class="req">*</span>' : ''}</label>`;
  let input;

  if (t === 'select') {
    input = `<select id="${id}" name="${k}" class="input">${opsi.map(([a, b]) =>
      `<option value="${esc(a)}" ${String(v) === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  } else if (t === 'ref') {
    const rows = cacheList[opsi] || [];
    input = `<select id="${id}" name="${k}" class="input"><option value="">— Pilih —</option>${rows.map(r =>
      `<option value="${esc(r.ID)}" ${String(v) === String(r.ID) ? 'selected' : ''}>${esc(r.Nama)}</option>`).join('')}</select>`;
  } else if (t === 'area') {
    input = `<textarea id="${id}" name="${k}" class="input" rows="2">${esc(v)}</textarea>`;
  } else {
    const type = { email: 'email', date: 'date', number: 'number' }[t] || 'text';
    const val = t === 'date' ? String(v).slice(0, 10) : v;
    input = `<input id="${id}" name="${k}" class="input" type="${type}" value="${esc(val)}">`;
  }
  return `<div class="field${t === 'area' ? ' full' : ''}">${lbl}${input}</div>`;
}

function bukaForm(E, key, data, onSimpan) {
  const edit = !!data.ID;
  const rolesAktif = String(data.roles || (E.roleDefault || []).join(',')).split(',');
  const fields = E.kolom.map(([k, l, wajib, t, opsi]) => fieldHtml(k, l, wajib, t, opsi, data[k])).join('');
  const roles = E.akun ? `<fieldset class="roles">
      <legend>Peran (boleh lebih dari satu)</legend>
      ${E.roleOpsi.map(r => `<label class="chk">
        <input type="checkbox" name="roles" value="${r}" ${rolesAktif.includes(r) ? 'checked' : ''}> ${esc(ROLE_NAMA[r])}
      </label>`).join('')}
    </fieldset>` : '';

  const m = modal(`<form novalidate>
      <header><h2>${edit ? 'Ubah' : 'Tambah'} ${esc(E.judul)}</h2>
        <button class="icon" type="button" data-tutup aria-label="Tutup">×</button></header>
      <input type="hidden" name="ID" value="${esc(data.ID || '')}">
      <div class="grid-form">${fields}</div>
      ${roles}
      <p class="err" hidden></p>
      <footer>
        <button class="btn ghost" type="button" data-tutup>Batal</button>
        <button class="btn primary" type="submit">Simpan</button>
      </footer>
    </form>`);

  const form = m.querySelector('form');
  const errEl = form.querySelector('.err');
  const tampilErr = (t) => { errEl.textContent = t; errEl.hidden = false; };

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errEl.hidden = true;

    const isi = {};
    form.querySelectorAll('[name]').forEach(el => {
      if (el.type !== 'checkbox') isi[el.name] = el.value.trim();
    });
    if (!isi.ID) delete isi.ID;
    if (E.akun) isi.roles = Array.from(form.querySelectorAll('input[name=roles]:checked')).map(x => x.value);

    const kurang = E.kolom.filter(c => c[2] && !isi[c[0]]).map(c => c[1]);
    if (kurang.length) return tampilErr('Wajib diisi: ' + kurang.join(', '));
    if (E.akun && !isi.roles.length) return tampilErr('Pilih minimal satu peran.');

    try {
      const j = await api('save', { entity: key, data: isi });
      m.remove();
      toast(j.message);
      invalidasiSemua();
      if (j.sandi) tampilSandi('Akun baru dibuat', j.username, j.sandi);
      await onSimpan();
    } catch (ex) {
      tampilErr(ex.message);
    }
  });

  const pertama = form.querySelector('input:not([type=hidden]), select, textarea');
  if (pertama) pertama.focus();
}

// ===================== IMPOR & EKSPOR EXCEL =====================
async function bacaExcel(file) {
  if (typeof XLSX === 'undefined') throw new Error('Pustaka Excel belum termuat. Periksa koneksi internet.');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const baris = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });
  if (!baris.length) throw new Error('Berkas kosong.');

  return baris.map(r => {
    const o = {};
    Object.keys(r).forEach(k => {
      const kunci = String(k).trim();
      o[kunci] = typeof r[k] === 'string' ? r[k].trim() : r[k];
    });
    if (typeof o.roles === 'string') {
      o.roles = o.roles.split(',').map(s => s.trim()).filter(Boolean);
    }
    return o;
  });
}

function ringkasImpor(d) {
  const gagal = d.gagal.length
    ? `<h3>Baris yang gagal</h3><ul>${d.gagal.map(g => `<li>Baris ${g.baris}: ${esc(g.pesan)}</li>`).join('')}</ul>`
    : '';
  const akun = d.akunBaru.length
    ? `<h3>Akun baru (sandi hanya tampil sekali)</h3>
       <div class="card table-wrap"><table><thead><tr><th>Baris</th><th>Username</th><th>Sandi awal</th></tr></thead>
       <tbody>${d.akunBaru.map(a => `<tr><td>${a.baris}</td><td>${esc(a.username)}</td><td><code>${esc(a.sandi)}</code></td></tr>`).join('')}</tbody>
       </table></div>`
    : '';
  modal(`<h2>Hasil impor</h2>
    <p>${d.tambah} ditambahkan · ${d.ubah} diperbarui · ${d.gagal.length} gagal</p>
    ${gagal}${akun}
    <footer><button class="btn primary" type="button" data-tutup>Tutup</button></footer>`);
}

function ekspor(E, key, rows) {
  if (typeof XLSX === 'undefined') return toast('Pustaka Excel belum termuat.', 'err');
  if (!rows.length) return toast('Tidak ada data untuk diekspor.', 'warn');
  const kolom = E.kolom.map(c => c[0]).concat(E.akun ? ['roles'] : []);
  const aoa = [kolom].concat(rows.map(r => kolom.map(k => (r[k] === undefined || r[k] === null) ? '' : r[k])));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, E.judul.slice(0, 31));
  XLSX.writeFile(wb, key + '_' + new Date().toISOString().slice(0, 10) + '.xlsx');
}

// ===================== INIT =====================
function init() {
  terapkanTema(localStorage.getItem(TEMA_KEY) || 'light');
  $('#btnTema').onclick = () => terapkanTema(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#btnKeluar').onclick = () => keluar(false);
  $('#formLogin').addEventListener('submit', masuk);
  renderPeran();
  window.addEventListener('hashchange', route);

  sesi = muatSesi();
  if (sesi && sesi.token) {
    api('me')
      .then((j) => {
        sesi = { ...sesi, ...j.data };
        simpanSesi();
        bukaApp();
      })
      .catch((err) => {
        keluar(false);
        if (err.message) toast(err.message, 'warn');
      });
  } else {
    keluar(false);
  }
}

document.addEventListener('DOMContentLoaded', init);
