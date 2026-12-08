/* SIM-MADRASAH · Tahap 2 · presensi.js
 * View presensi siswa, terminal, perizinan, presensi guru (selfie + GPS), jam mengajar, pengaturan.
 * Bergantung pada fungsi & state global dari app.js: api, $, $$, esc, modal, toast, konfirm,
 * bisa, sesi, muatRef, cacheList, fmtTgl.
 */
'use strict';

const STATUS_SISWA = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alfa'];
let pollTimer = null;
let clockTimer = null;

// Dipanggil app.js saat berpindah halaman agar polling terminal berhenti
function hentikanPolling() {
  clearInterval(pollTimer); pollTimer = null;
  clearInterval(clockTimer); clockTimer = null;
}

// ===================== UTILITAS =====================
const hariLokal = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const bulanLokal = () => hariLokal().slice(0, 7);

function tabsHtml(list) {
  return `<div class="tabs" role="tablist">${list.map(([id, l], i) =>
    `<button class="tab${i === 0 ? ' aktif' : ''}" type="button" role="tab" data-tab="${id}">${esc(l)}</button>`).join('')}
  </div><div id="tabIsi"></div>`;
}

function pasangTab(handlers) {
  $$('[data-tab]').forEach(b => {
    b.onclick = () => {
      $$('[data-tab]').forEach(x => x.classList.toggle('aktif', x === b));
      handlers[b.dataset.tab]();
    };
  });
}

function eksporRows(rows, nama) {
  if (typeof XLSX === 'undefined') return toast('Pustaka Excel belum termuat.', 'err');
  if (!rows.length) return toast('Tidak ada data untuk diekspor.', 'warn');
  const kolom = Object.keys(rows[0]);
  const ws = XLSX.utils.aoa_to_sheet([kolom].concat(rows.map(r => kolom.map(k => r[k]))));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  XLSX.writeFile(wb, nama + '.xlsx');
}

const badgeStatus = (s) => {
  const v = String(s).toLowerCase();
  if (['hadir', 'tepat', 'disetujui', 'divalidasi', 'tercatat'].includes(v)) return 'aktif';
  if (['alfa', 'ditolak', 'terlambat', 'awal'].includes(v)) return 'non';
  return 'arsip';
};

function kompresGambar(file, maks = 720, mutu = 0.7) {
  return createImageBitmap(file).then(bmp => {
    const skala = Math.min(1, maks / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * skala);
    c.height = Math.round(bmp.height * skala);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', mutu);
  });
}

function bacaSebagaiDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Berkas tidak dapat dibaca'));
    r.readAsDataURL(file);
  });
}

function ambilLokasi() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Perangkat tidak mendukung GPS'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy }),
      () => reject(new Error('Izin lokasi ditolak atau GPS tidak aktif')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

// ===================== PRESENSI SISWA =====================
async function viewPresensiSiswa() {
  const el = $('#content');
  const bolehInput = bisa('presensi_siswa', 'K');
  const tabs = bolehInput ? [['harian', 'Input Harian'], ['rekap', 'Rekap Bulanan']] : [['rekap', 'Rekap Saya']];

  el.innerHTML = `<header class="page-head"><div>
      <h1>Presensi Siswa</h1>
      <p class="sub">${bolehInput ? 'Input harian dan rekap per kelas' : 'Rekap kehadiran Anda'}</p></div>
      <div class="actions">${bolehInput
        ? '<a class="btn ghost" href="#/terminal">Buka terminal</a><a class="btn ghost" href="#/izin">Perizinan</a>'
        : '<a class="btn ghost" href="#/izin">Ajukan izin</a>'}</div></header>` + tabsHtml(tabs);

  const handlers = { harian: tabHarian, rekap: tabRekapSiswa };
  pasangTab(handlers);
  (bolehInput ? tabHarian : tabRekapSiswa)();
}

async function tabHarian() {
  const isi = $('#tabIsi');
  const kelas = await muatRef('kelas');
  isi.innerHTML = `<div class="toolbar">
      <input type="date" id="hTgl" class="input" value="${hariLokal()}" aria-label="Tanggal">
      <select id="hKelas" class="input" aria-label="Kelas">
        <option value="">Semua kelas</option>
        ${kelas.map(k => `<option value="${esc(k.ID)}">${esc(k.Nama)}</option>`).join('')}
      </select>
      <button class="btn ghost" id="hMuat" type="button">Tampilkan</button>
      <button class="btn ghost" id="hHadir" type="button">Tandai semua hadir</button>
      <button class="btn primary" id="hSimpan" type="button">Simpan presensi</button>
    </div>
    <p id="hInfo" class="sub"></p>
    <div id="hTabel" class="card table-wrap"></div>`;

  let siswa = [];
  const render = () => {
    if (!siswa.length) {
      $('#hTabel').innerHTML = '<div class="empty">Tidak ada siswa aktif pada filter ini.</div>';
      return;
    }
    $('#hTabel').innerHTML = `<table>
      <thead><tr><th>NIS</th><th>Nama</th><th>Status</th><th>Keterangan</th></tr></thead>
      <tbody>${siswa.map(s => `<tr data-id="${esc(s.ID_Siswa)}">
        <td data-label="NIS">${esc(s.NIS)}</td>
        <td data-label="Nama">${esc(s.Nama)}</td>
        <td data-label="Status"><select class="input st" aria-label="Status ${esc(s.Nama)}">
          <option value="">—</option>
          ${STATUS_SISWA.map(x => `<option ${s.Status === x ? 'selected' : ''}>${x}</option>`).join('')}
        </select></td>
        <td data-label="Keterangan"><input class="input ket" value="${esc(s.Keterangan)}"></td>
      </tr>`).join('')}</tbody></table>`;
  };

  const muat = async () => {
    const j = await api('listHarian', { tanggal: $('#hTgl').value, kelas_id: $('#hKelas').value });
    siswa = j.data.siswa;
    $('#hInfo').textContent = j.data.aktif ? '' : 'Tanggal ini bukan hari aktif presensi. Anda tetap dapat mengisi bila diperlukan.';
    render();
  };

  $('#hMuat').onclick = () => muat().catch(e => toast(e.message, 'err'));
  $('#hHadir').onclick = () => {
    $$('#hTabel tr[data-id]').forEach(tr => { tr.querySelector('.st').value = 'Hadir'; tr.dataset.ubah = '1'; });
  };
  $('#hTabel').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr) tr.dataset.ubah = '1';
  });
  $('#hSimpan').onclick = async () => {
    const items = [];
    $$('#hTabel tr[data-id]').forEach(tr => {
      if (tr.dataset.ubah !== '1') return;
      const st = tr.querySelector('.st').value;
      if (st) items.push({ ID_Siswa: tr.dataset.id, Status: st, Keterangan: tr.querySelector('.ket').value });
    });
    if (!items.length) return toast('Belum ada perubahan status', 'warn');
    try {
      const j = await api('simpanHarian', { tanggal: $('#hTgl').value, items });
      toast(j.message);
      muat();
    } catch (e) { toast(e.message, 'err'); }
  };

  await muat().catch(e => toast(e.message, 'err'));
}

async function tabRekapSiswa() {
  const isi = $('#tabIsi');
  const bolehKelas = bisa('presensi_siswa', 'K');
  const kelas = bolehKelas ? await muatRef('kelas') : [];
  isi.innerHTML = `<div class="toolbar">
      <input type="month" id="rBulan" class="input" value="${bulanLokal()}" aria-label="Bulan">
      ${bolehKelas ? `<select id="rKelas" class="input" aria-label="Kelas">
        <option value="">Semua kelas</option>
        ${kelas.map(k => `<option value="${esc(k.ID)}">${esc(k.Nama)}</option>`).join('')}</select>` : ''}
      <button class="btn primary" id="rMuat" type="button">Tampilkan</button>
      <button class="btn ghost" id="rEkspor" type="button">Ekspor Excel</button>
    </div>
    <p id="rInfo" class="sub"></p>
    <div id="rTabel" class="card table-wrap"></div>`;

  let data = { rows: [], bulan: '' };
  const muat = async () => {
    const j = await api('rekapSiswa', { bulan: $('#rBulan').value, kelas_id: bolehKelas ? $('#rKelas').value : '' });
    data = j.data;
    $('#rInfo').textContent = `Hari aktif pada bulan ini: ${data.hariAktif} hari`;
    if (!data.rows.length) {
      $('#rTabel').innerHTML = '<div class="empty">Belum ada data siswa.</div>';
      return;
    }
    $('#rTabel').innerHTML = `<table>
      <thead><tr><th>Nama</th><th>Kelas</th><th>Hadir</th><th>Terlambat</th><th>Izin</th><th>Sakit</th><th>Alfa</th><th>% Hadir</th></tr></thead>
      <tbody>${data.rows.map(r => `<tr>
        <td data-label="Nama">${esc(r.Nama)}</td><td data-label="Kelas">${esc(r.Kelas)}</td>
        <td data-label="Hadir">${r.Hadir}</td><td data-label="Terlambat">${r.Terlambat}</td>
        <td data-label="Izin">${r.Izin}</td><td data-label="Sakit">${r.Sakit}</td>
        <td data-label="Alfa">${r.Alfa}</td><td data-label="% Hadir">${r.Persen}%</td>
      </tr>`).join('')}</tbody></table>`;
  };

  $('#rMuat').onclick = () => muat().catch(e => toast(e.message, 'err'));
  $('#rEkspor').onclick = () => eksporRows(data.rows, 'rekap_presensi_siswa_' + $('#rBulan').value);
  await muat().catch(e => toast(e.message, 'err'));
}

// ===================== PERIZINAN =====================
async function viewIzin() {
  const el = $('#content');
  const bolehSetujui = bisa('presensi_siswa', 'K');
  el.innerHTML = `<header class="page-head"><div>
      <h1>Perizinan Siswa</h1>
      <p class="sub">Pengajuan izin dan sakit: verifikasi wali kelas, persetujuan TU</p></div>
      <div class="actions"><button class="btn primary" id="izAjukan" type="button">+ Ajukan izin</button></div></header>
    <div class="toolbar"><select id="izStatus" class="input" aria-label="Filter status">
      <option value="">Semua status</option>
      ${['Diajukan', 'Diverifikasi', 'Disetujui', 'Ditolak'].map(s => `<option>${s}</option>`).join('')}
    </select></div>
    <div id="izDaftar"></div>`;

  let data = [];
  const kartu = (iz) => {
    const bisaVerif = iz.Status === 'Diajukan';
    const bisaSetuju = bolehSetujui && (iz.Status === 'Diajukan' || iz.Status === 'Diverifikasi');
    const bisaTolak = iz.Status === 'Diajukan' || iz.Status === 'Diverifikasi';
    return `<article class="card izin-card">
      <div class="izin-head"><strong>${esc(iz.Nama)}</strong>
        <small>${esc(iz.Kelas)} · NIS ${esc(iz.NIS)}</small>
        <span class="badge ${badgeStatus(iz.Status)}">${esc(iz.Status)}</span></div>
      <p>${esc(iz.Jenis)} · ${fmtTgl(iz.Tgl_Mulai)} s.d. ${fmtTgl(iz.Tgl_Selesai)}</p>
      <p class="muted">${esc(iz.Alasan)}</p>
      ${iz.Catatan ? `<p class="muted">Catatan: ${esc(iz.Catatan)}</p>` : ''}
      <div class="actions">
        ${iz.AdaLampiran ? `<button class="btn ghost sm" type="button" data-lampiran="${esc(iz.ID)}">Lihat lampiran</button>` : ''}
        ${bisaVerif ? `<button class="btn ghost sm" type="button" data-aksi="verifikasi" data-id="${esc(iz.ID)}">Verifikasi wali</button>` : ''}
        ${bisaSetuju ? `<button class="btn primary sm" type="button" data-aksi="setujui" data-id="${esc(iz.ID)}">Setujui</button>` : ''}
        ${bisaTolak ? `<button class="btn danger sm" type="button" data-aksi="tolak" data-id="${esc(iz.ID)}">Tolak</button>` : ''}
      </div></article>`;
  };

  const muat = async () => {
    const j = await api('listIzin', { status: $('#izStatus').value });
    data = j.data;
    $('#izDaftar').innerHTML = data.length ? data.map(kartu).join('')
      : '<div class="card empty">Belum ada pengajuan izin.</div>';
  };

  $('#izStatus').onchange = () => muat().catch(e => toast(e.message, 'err'));
  $('#izAjukan').onclick = () => formAjukanIzin(muat);

  $('#izDaftar').onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.lampiran) {
        const j = await api('lampiranIzin', { id: b.dataset.lampiran });
        const berkas = j.data.berkas;
        const isiGambar = berkas.startsWith('data:image/');
        modal(`<h2>Lampiran izin</h2>
          ${isiGambar ? `<img src="${berkas}" alt="Lampiran" style="width:100%;border-radius:12px">`
            : `<p>Berkas PDF siap diunduh.</p><a class="btn primary" href="${berkas}" download="lampiran-izin.pdf">Unduh PDF</a>`}
          <footer><button class="btn ghost" type="button" data-tutup>Tutup</button></footer>`);
        return;
      }
      const aksi = b.dataset.aksi;
      if (!aksi) return;
      if (aksi === 'tolak') {
        const ok = await konfirm('Tolak pengajuan izin ini? Keputusan akan tercatat.', 'Tolak', true);
        if (!ok) return;
      }
      const j = await api('verifikasiIzin', { id: b.dataset.id, aksi: aksi });
      toast(j.message);
      muat();
    } catch (err) { toast(err.message, 'err'); }
  };

  await muat().catch(e => toast(e.message, 'err'));
}

async function formAjukanIzin(onSelesai) {
  const siswa = await muatRef('siswa');
  if (!siswa.length) return toast('Belum ada data siswa yang dapat dipilih.', 'warn');

  const m = modal(`<form novalidate>
    <header><h2>Ajukan izin atau sakit</h2>
      <button class="icon" type="button" data-tutup aria-label="Tutup">×</button></header>
    <div class="grid-form">
      <div class="field full"><label for="zSiswa">Siswa</label>
        <select id="zSiswa" class="input" ${siswa.length === 1 ? 'disabled' : ''}>
          ${siswa.map(s => `<option value="${esc(s.ID)}">${esc(s.Nama)} (${esc(s.NIS)})</option>`).join('')}
        </select></div>
      <div class="field"><label for="zMulai">Mulai</label><input type="date" id="zMulai" class="input"></div>
      <div class="field"><label for="zSelesai">Sampai</label><input type="date" id="zSelesai" class="input"></div>
      <div class="field"><label for="zJenis">Jenis</label>
        <select id="zJenis" class="input"><option>Izin</option><option>Sakit</option></select></div>
      <div class="field"><label for="zFile">Surat / bukti (opsional, maks 1 MB)</label>
        <input type="file" id="zFile" class="input" accept="image/*,application/pdf"></div>
      <div class="field full"><label for="zAlasan">Alasan</label>
        <textarea id="zAlasan" class="input" rows="3"></textarea></div>
    </div>
    <p class="err" hidden></p>
    <footer><button class="btn ghost" type="button" data-tutup>Batal</button>
      <button class="btn primary" type="submit">Kirim pengajuan</button></footer>
  </form>`);

  const form = m.querySelector('form');
  const errEl = form.querySelector('.err');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const tampilErr = (t) => { errEl.textContent = t; errEl.hidden = false; };
    errEl.hidden = true;
    const file = $('#zFile', form).files[0];
    if (file && file.size > 1024 * 1024) return tampilErr('Berkas melebihi 1 MB.');
    try {
      const lampiran = file ? { data: await bacaSebagaiDataUrl(file) } : null;
      await api('ajukanIzin', {
        ID_Siswa: $('#zSiswa', form).value,
        mulai: $('#zMulai', form).value,
        selesai: $('#zSelesai', form).value,
        jenis: $('#zJenis', form).value,
        alasan: $('#zAlasan', form).value.trim(),
        lampiran: lampiran
      });
      m.remove();
      toast('Pengajuan izin dikirim');
      onSelesai();
    } catch (err) { tampilErr(err.message); }
  };
}

// ===================== TERMINAL =====================
async function viewTerminal() {
  const el = $('#content');
  el.innerHTML = `<section class="terminal">
    <div class="term-head">
      <div><h1>Terminal Presensi Siswa</h1><p class="sub" id="tmTgl"></p></div>
      <div class="term-jam" id="tmJam" aria-live="off">--:--:--</div>
    </div>
    <form id="tmForm" class="term-input" autocomplete="off">
      <input id="tmKode" class="input term-kode" placeholder="NIS atau pindai QR" inputmode="numeric"
        aria-label="NIS siswa" autofocus>
      <button class="btn primary" type="submit">Catat</button>
      <button class="btn ghost" type="button" id="tmKamera">Pindai QR</button>
    </form>
    <div id="tmHasil" class="term-hasil" aria-live="polite"><p>Siap mencatat. Masukkan NIS atau pindai QR siswa.</p></div>
    <div class="card"><h2>Riwayat hari ini</h2><div id="tmRiwayat" class="sub">Memuat…</div></div>
  </section>`;

  const jamSekarang = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    $('#tmJam').textContent = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    $('#tmTgl').textContent = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  jamSekarang();
  clockTimer = setInterval(jamSekarang, 1000);

  const tampilHasil = (d, pesan, tipe) => {
    const kotak = $('#tmHasil');
    kotak.className = 'term-hasil ' + tipe;
    kotak.innerHTML = tipe === 'ok' && d
      ? `<p class="term-status">${esc(d.status)}</p><p class="term-nama">${esc(d.nama)}</p>
         <p class="sub">${esc(d.kelas)} · NIS ${esc(d.nis)} · pukul ${esc(d.jam)}</p>`
      : `<p class="term-status">Gagal</p><p>${esc(pesan)}</p>`;
  };

  const muatRiwayat = async () => {
    try {
      const j = await api('riwayatHarian', {}, { diam: true });
      $('#tmRiwayat').innerHTML = j.data.length
        ? `<ul class="term-list">${j.data.map(r => `<li><span>${esc(r.Jam)}</span> ${esc(r.Nama)}
            <small>${esc(r.Kelas)}</small> <span class="badge ${badgeStatus(r.Status)}">${esc(r.Status)}</span></li>`).join('')}</ul>`
        : '<p class="sub">Belum ada presensi hari ini.</p>';
    } catch (e) { /* polling: galat sesaat diabaikan */ }
  };

  const catat = async (kode) => {
    if (!kode) return;
    try {
      const j = await api('scanSiswa', { kode }, { diam: true });
      tampilHasil(j.data, j.message, 'ok');
    } catch (err) {
      tampilHasil(null, err.message, 'err');
    }
    const input = $('#tmKode');
    input.value = '';
    input.focus();
    muatRiwayat();
  };

  $('#tmForm').onsubmit = (e) => { e.preventDefault(); catat($('#tmKode').value.trim()); };
  $('#tmKamera').onclick = () => pindaiQR(catat);

  await muatRiwayat();
  pollTimer = setInterval(muatRiwayat, 5000);   // sinkron real-time sederhana
}

async function pindaiQR(onKode) {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices) {
    return toast('Pemindai kamera tidak didukung perangkat ini. Masukkan NIS secara manual.', 'warn');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (e) {
    return toast('Kamera tidak dapat diakses. Periksa izin kamera.', 'err');
  }
  const m = modal(`<h2>Arahkan kamera ke QR siswa</h2>
    <video autoplay playsinline muted style="width:100%;border-radius:12px"></video>
    <footer><button class="btn ghost" type="button" data-tutup>Batal</button></footer>`);
  const video = m.querySelector('video');
  video.srcObject = stream;
  const detektor = new BarcodeDetector({ formats: ['qr_code'] });
  let aktif = true;
  const berhenti = () => { aktif = false; stream.getTracks().forEach(t => t.stop()); };
  m.addEventListener('click', (e) => { if (e.target.closest('[data-tutup]') || e.target === m) berhenti(); });

  const putaran = async () => {
    if (!aktif) return;
    try {
      const hasil = await detektor.detect(video);
      if (hasil.length) {
        berhenti();
        m.remove();
        onKode(String(hasil[0].rawValue || '').trim());
        return;
      }
    } catch (e) { /* frame belum siap */ }
    setTimeout(putaran, 400);
  };
  video.onloadeddata = putaran;
}

// ===================== PRESENSI GURU (SELFIE + GPS) =====================
let selfieData = null;

async function viewPresensiGuru() {
  const el = $('#content');
  const bolehRekap = bisa('presensi_guru', 'L');
  const bolehAdmin = bisa('presensi_guru', 'K');
  const tabs = [['absen', 'Absen Hari Ini'], ['riwayat', 'Riwayat Saya']];
  if (bolehRekap) tabs.push(['rekap', 'Rekap Bulanan']);
  tabs.push(['jam', 'Jam Mengajar']);

  el.innerHTML = `<header class="page-head"><div>
      <h1>Presensi Guru & Staf</h1>
      <p class="sub">Absen masuk dan pulang dengan selfie dan lokasi GPS</p></div></header>` + tabsHtml(tabs);

  pasangTab({
    absen: tabAbsen,
    riwayat: tabRiwayatGuru,
    rekap: () => tabRekapGuru(bolehAdmin),
    jam: () => tabJamMengajar(bolehAdmin)
  });
  tabAbsen();
}

async function tabAbsen() {
  selfieData = null;
  const isi = $('#tabIsi');
  isi.innerHTML = `<div class="absen-grid">
    <section class="card absen-kartu">
      <h2>1. Selfie</h2>
      <p class="sub">Ambil foto wajah Anda dengan kamera depan.</p>
      <div class="selfie-box">
        <img id="aFoto" alt="Pratinjau selfie" hidden>
        <span id="aFotoKosong" class="muted">Belum ada foto</span>
      </div>
      <label class="btn ghost block" for="aFile">Ambil selfie</label>
      <input type="file" id="aFile" accept="image/*" capture="user" hidden>
    </section>
    <section class="card absen-kartu">
      <h2>2. Catat absen</h2>
      <div id="aStatus" class="sub">Memuat status hari ini…</div>
      <p id="aLok" class="sub"></p>
      <div class="absen-btn">
        <button class="btn primary block" id="aMasuk" type="button">Catat masuk</button>
        <button class="btn primary block" id="aPulang" type="button">Catat pulang</button>
      </div>
    </section>
  </div>`;

  $('#aFile').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      selfieData = await kompresGambar(file);
      $('#aFoto').src = selfieData;
      $('#aFoto').hidden = false;
      $('#aFotoKosong').hidden = true;
    } catch (err) { toast('Foto tidak dapat diproses', 'err'); }
  };

  let hari = [];
  try {
    const j = await api('riwayatGuru', { bulan: bulanLokal() }, { diam: true });
    hari = j.data.filter(r => r.Tanggal === hariLokal() && r.Jenis !== 'Manual');
  } catch (e) { /* tampilkan tombol tanpa status */ }

  const masuk = hari.find(r => r.Jenis === 'Masuk');
  const pulang = hari.find(r => r.Jenis === 'Pulang');
  $('#aStatus').innerHTML = masuk
    ? `Masuk: <b>${esc(masuk.Waktu)}</b> <span class="badge ${badgeStatus(masuk.Status)}">${esc(masuk.Status)}</span>
       ${pulang ? `· Pulang: <b>${esc(pulang.Waktu)}</b>` : ''}`
    : 'Belum ada catatan masuk hari ini.';
  $('#aMasuk').disabled = !!masuk;
  $('#aPulang').disabled = !masuk || !!pulang;

  const absen = async (jenis) => {
    if (!selfieData) return toast('Ambil selfie terlebih dahulu', 'warn');
    try {
      $('#aLok').textContent = 'Mengambil lokasi GPS…';
      const lok = await ambilLokasi();
      $('#aLok').textContent = 'Lokasi terbaca (akurasi ±' + Math.round(lok.akurasi) + ' m)';
      const j = await api('absenGuru', { jenis: jenis, lat: lok.lat, lng: lok.lng, akurasi: lok.akurasi, selfie: selfieData });
      toast(j.message);
      tabAbsen();
    } catch (err) {
      $('#aLok').textContent = '';
      toast(err.message, 'err');
    }
  };
  $('#aMasuk').onclick = () => absen('Masuk');
  $('#aPulang').onclick = () => absen('Pulang');
}

async function tabRiwayatGuru() {
  const isi = $('#tabIsi');
  isi.innerHTML = `<div class="toolbar">
      <input type="month" id="gBulan" class="input" value="${bulanLokal()}" aria-label="Bulan">
      <button class="btn primary" id="gMuat" type="button">Tampilkan</button>
    </div><div id="gTabel" class="card table-wrap"></div>`;
  const muat = async () => {
    const j = await api('riwayatGuru', { bulan: $('#gBulan').value });
    $('#gTabel').innerHTML = j.data.length ? `<table>
      <thead><tr><th>Tanggal</th><th>Jenis</th><th>Waktu</th><th>Status</th><th>Jarak</th><th>Selfie</th></tr></thead>
      <tbody>${j.data.map(r => `<tr>
        <td data-label="Tanggal">${fmtTgl(r.Tanggal)}</td><td data-label="Jenis">${esc(r.Jenis)}</td>
        <td data-label="Waktu">${esc(r.Waktu || '—')}</td>
        <td data-label="Status"><span class="badge ${badgeStatus(r.Status)}">${esc(r.Status)}</span></td>
        <td data-label="Jarak">${r.Jarak_m !== '' && r.Jarak_m !== undefined ? r.Jarak_m + ' m' : '—'}</td>
        <td data-label="Selfie">${r.Selfie_ID ? `<button class="link" type="button" data-foto="${esc(r.ID)}">Lihat</button>` : '—'}</td>
      </tr>`).join('')}</tbody></table>`
      : '<div class="empty">Belum ada catatan pada bulan ini.</div>';
  };
  $('#gMuat').onclick = () => muat().catch(e => toast(e.message, 'err'));
  $('#gTabel').onclick = async (e) => {
    const b = e.target.closest('[data-foto]');
    if (!b) return;
    try {
      const j = await api('fotoSelfie', { id: b.dataset.foto });
      modal(`<h2>Selfie absen</h2><img src="${j.data.berkas}" alt="Selfie" style="width:100%;border-radius:12px">
        <footer><button class="btn ghost" type="button" data-tutup>Tutup</button></footer>`);
    } catch (err) { toast(err.message, 'err'); }
  };
  await muat().catch(e => toast(e.message, 'err'));
}

async function tabRekapGuru(bolehAdmin) {
  const isi = $('#tabIsi');
  isi.innerHTML = `<div class="toolbar">
      <input type="month" id="rgBulan" class="input" value="${bulanLokal()}" aria-label="Bulan">
      <button class="btn primary" id="rgMuat" type="button">Tampilkan</button>
      <button class="btn ghost" id="rgEkspor" type="button">Ekspor Excel</button>
      ${bolehAdmin ? '<button class="btn ghost" id="rgManual" type="button">Input manual izin/sakit</button>' : ''}
    </div><p id="rgInfo" class="sub"></p><div id="rgTabel" class="card table-wrap"></div>`;

  let data = { rows: [] };
  const muat = async () => {
    const j = await api('rekapGuru', { bulan: $('#rgBulan').value });
    data = j.data;
    $('#rgInfo').textContent = 'Hari kerja pada bulan ini: ' + data.hariKerja + ' hari';
    $('#rgTabel').innerHTML = data.rows.length ? `<table>
      <thead><tr><th>Nama</th><th>NIP/NIK</th><th>Hadir</th><th>Terlambat</th><th>Izin/Sakit</th><th>Alfa</th><th>% Hadir</th><th>Jam mengajar</th></tr></thead>
      <tbody>${data.rows.map(r => `<tr>
        <td data-label="Nama">${esc(r.Nama)}</td><td data-label="NIP/NIK">${esc(r.NIP)}</td>
        <td data-label="Hadir">${r.Hadir}</td><td data-label="Terlambat">${r.Terlambat}</td>
        <td data-label="Izin/Sakit">${r.Izin}</td><td data-label="Alfa">${r.Alfa}</td>
        <td data-label="% Hadir">${r.Persen}%</td><td data-label="Jam mengajar">${r.JamMengajar} jam</td>
      </tr>`).join('')}</tbody></table>`
      : '<div class="empty">Belum ada data guru aktif.</div>';
  };

  $('#rgMuat').onclick = () => muat().catch(e => toast(e.message, 'err'));
  $('#rgEkspor').onclick = () => eksporRows(data.rows, 'rekap_presensi_guru_' + $('#rgBulan').value);
  if (bolehAdmin) $('#rgManual').onclick = () => formManualGuru(muat);
  await muat().catch(e => toast(e.message, 'err'));
}

async function formManualGuru(onSelesai) {
  const guru = await muatRef('guru');
  const m = modal(`<form>
    <header><h2>Input manual izin / sakit</h2><button class="icon" type="button" data-tutup>×</button></header>
    <div class="grid-form">
      <div class="field full"><label for="mGuru">Guru / staf</label>
        <select id="mGuru" class="input">${guru.map(g => `<option value="${esc(g.ID)}">${esc(g.Nama)}</option>`).join('')}</select></div>
      <div class="field"><label for="mTgl">Tanggal</label><input type="date" id="mTgl" class="input" value="${hariLokal()}"></div>
      <div class="field"><label for="mStatus">Status</label>
        <select id="mStatus" class="input"><option>Izin</option><option>Sakit</option></select></div>
      <div class="field full"><label for="mKet">Keterangan</label><input id="mKet" class="input"></div>
    </div>
    <p class="err" hidden></p>
    <footer><button class="btn ghost" type="button" data-tutup>Batal</button><button class="btn primary" type="submit">Simpan</button></footer>
  </form>`);
  const form = m.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const j = await api('absenManualGuru', {
        guru_id: $('#mGuru', form).value, tanggal: $('#mTgl', form).value,
        status: $('#mStatus', form).value, keterangan: $('#mKet', form).value.trim()
      });
      m.remove();
      toast(j.message);
      onSelesai();
    } catch (err) {
      const p = form.querySelector('.err'); p.textContent = err.message; p.hidden = false;
    }
  };
}

async function tabJamMengajar(bolehAdmin) {
  const isi = $('#tabIsi');
  const [kelas, mapel] = await Promise.all([muatRef('kelas'), muatRef('mapel')]);
  isi.innerHTML = `<section class="card">
      <h2>Catat jam mengajar</h2>
      <div class="grid-form">
        <div class="field"><label for="jTgl">Tanggal</label><input type="date" id="jTgl" class="input" value="${hariLokal()}"></div>
        <div class="field"><label for="jKelas">Kelas</label>
          <select id="jKelas" class="input"><option value="">— Pilih —</option>
          ${kelas.map(k => `<option value="${esc(k.ID)}">${esc(k.Nama)}</option>`).join('')}</select></div>
        <div class="field"><label for="jMapel">Mata pelajaran</label>
          <select id="jMapel" class="input"><option value="">— Pilih —</option>
          ${mapel.map(x => `<option value="${esc(x.ID)}">${esc(x.Nama)}</option>`).join('')}</select></div>
        <div class="field"><label for="jMulai">Jam mulai</label><input type="time" id="jMulai" class="input"></div>
        <div class="field"><label for="jSelesai">Jam selesai</label><input type="time" id="jSelesai" class="input"></div>
      </div>
      <div class="actions" style="margin-top:12px"><button class="btn primary" id="jSimpan" type="button">Simpan jam mengajar</button></div>
    </section>
    <div class="toolbar" style="margin-top:16px">
      <input type="month" id="jBulan" class="input" value="${bulanLokal()}" aria-label="Bulan">
      <button class="btn ghost" id="jMuat" type="button">Tampilkan</button>
    </div>
    <div id="jDaftar"></div>`;

  const muat = async () => {
    const j = await api('jamList', { bulan: $('#jBulan').value });
    $('#jDaftar').innerHTML = j.data.length ? `<div class="card table-wrap"><table>
      <thead><tr><th>Tanggal</th>${bolehAdmin ? '<th>Guru</th>' : ''}<th>Kelas</th><th>Mapel</th><th>Jam</th><th>Durasi</th><th>Status</th>${bolehAdmin ? '<th>Aksi</th>' : ''}</tr></thead>
      <tbody>${j.data.map(r => `<tr>
        <td data-label="Tanggal">${fmtTgl(r.Tanggal)}</td>
        ${bolehAdmin ? `<td data-label="Guru">${esc(r.Guru)}</td>` : ''}
        <td data-label="Kelas">${esc(r.Kelas)}</td><td data-label="Mapel">${esc(r.Mapel)}</td>
        <td data-label="Jam">${esc(r.Mulai)}–${esc(r.Selesai)}</td>
        <td data-label="Durasi">${r.Durasi} mnt</td>
        <td data-label="Status"><span class="badge ${badgeStatus(r.Status)}">${esc(r.Status)}</span></td>
        ${bolehAdmin ? `<td class="aksi" data-label="Aksi">${r.Status === 'Menunggu'
          ? `<button class="link" type="button" data-jv="validasi" data-id="${esc(r.ID)}">Validasi</button>
             <button class="link danger" type="button" data-jv="tolak" data-id="${esc(r.ID)}">Tolak</button>` : ''}</td>` : ''}
      </tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Belum ada jam mengajar pada bulan ini.</div>';
  };

  $('#jSimpan').onclick = async () => {
    try {
      const j = await api('jamSimpan', {
        tanggal: $('#jTgl').value, id_kelas: $('#jKelas').value, id_mapel: $('#jMapel').value,
        jam_mulai: $('#jMulai').value, jam_selesai: $('#jSelesai').value
      });
      toast(j.message);
      muat();
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#jMuat').onclick = () => muat().catch(e => toast(e.message, 'err'));
  $('#jDaftar').onclick = async (e) => {
    const b = e.target.closest('[data-jv]');
    if (!b) return;
    try {
      const j = await api('jamValidasi', { id: b.dataset.id, aksi: b.dataset.jv });
      toast(j.message);
      muat();
    } catch (err) { toast(err.message, 'err'); }
  };
  await muat().catch(e => toast(e.message, 'err'));
}

// ===================== PENGATURAN PRESENSI =====================
async function viewPengaturanPresensi() {
  const el = $('#content');
  if (!bisa('presensi_siswa', 'K')) {
    el.innerHTML = '<div class="card empty">Anda tidak memiliki akses ke halaman ini.</div>';
    return;
  }
  const j = await api('pengaturanGet');
  const v = j.data;
  const f = (k, l, t = 'text', ph = '') =>
    `<div class="field"><label for="p_${k}">${esc(l)}</label>
     <input id="p_${k}" data-k="${k}" class="input" type="${t}" value="${esc(v[k])}" placeholder="${esc(ph)}"></div>`;

  el.innerHTML = `<header class="page-head"><div>
      <h1>Pengaturan Presensi</h1><p class="sub">Berlaku untuk presensi siswa dan guru</p></div></header>
    <form class="card" id="pForm">
      <h2>Siswa</h2>
      <div class="grid-form">
        ${f('SISWA_JAM_MASUK', 'Jam masuk', 'time')}
        ${f('SISWA_TOLERANSI_MENIT', 'Toleransi terlambat (menit)', 'number')}
        ${f('SISWA_HARI_AKTIF', 'Hari aktif (1=Senin … 7=Minggu)', 'text', '1,2,3,4,5,6')}
      </div>
      <h2 style="margin-top:18px">Guru & staf</h2>
      <div class="grid-form">
        ${f('GURU_JAM_MASUK', 'Jam masuk', 'time')}
        ${f('GURU_JAM_PULANG', 'Jam pulang', 'time')}
        ${f('GURU_TOLERANSI_MENIT', 'Toleransi terlambat (menit)', 'number')}
        ${f('GURU_HARI_KERJA', 'Hari kerja (1=Senin … 7=Minggu)', 'text', '1,2,3,4,5,6')}
      </div>
      <h2 style="margin-top:18px">Lokasi madrasah (geofencing)</h2>
      <div class="grid-form">
        ${f('GEO_LAT', 'Lintang', 'text', '-6.5971')}
        ${f('GEO_LNG', 'Bujur', 'text', '106.8060')}
        ${f('GEO_RADIUS_M', 'Radius (meter)', 'number', '100')}
      </div>
      <p class="sub">Kosongkan lintang dan bujur untuk menonaktifkan pembatasan lokasi.</p>
      <div class="actions" style="margin-top:14px">
        <button class="btn primary" type="submit">Simpan pengaturan</button>
        <button class="btn ghost" type="button" id="pAmbilLok">Gunakan lokasi perangkat ini</button>
      </div>
    </form>`;

  $('#pAmbilLok').onclick = async () => {
    try {
      const lok = await ambilLokasi();
      $('#p_GEO_LAT').value = lok.lat.toFixed(6);
      $('#p_GEO_LNG').value = lok.lng.toFixed(6);
      toast('Lokasi perangkat diisi. Simpan untuk menerapkan.');
    } catch (err) { toast(err.message, 'err'); }
  };

  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const nilai = {};
    $$('[data-k]').forEach(el => { nilai[el.dataset.k] = el.value.trim(); });
    try {
      const r = await api('pengaturanSimpan', { nilai });
      toast(r.message);
    } catch (err) { toast(err.message, 'err'); }
  };
}

// ===================== KARTU DASHBOARD =====================
window.muatKartuPresensi = async (el) => {
  if (!bisa('presensi_siswa', 'L') && !bisa('presensi_guru', 'L')) return;
  try {
    const j = await api('dashboardPresensi', {}, { diam: true });
    const d = j.data;
    const siswa = d.siswa
      ? `<div class="kpi-grid">
          ${kpi('Siswa tercatat hari ini', d.siswa.tercatat + ' / ' + d.siswa.aktif)}
          ${kpi('Hadir', d.siswa.Hadir)}
          ${kpi('Terlambat', d.siswa.Terlambat)}
          ${kpi('Belum tercatat', d.siswa.belum)}
          ${kpi('Izin / sakit', d.siswa.Izin + d.siswa.Sakit)}
          ${kpi('Izin menunggu proses', d.izinMenunggu)}
        </div>` : '';
    const guru = d.guru
      ? `<div class="kpi-grid">
          ${kpi('Guru sudah masuk', d.guru.masuk + ' / ' + d.guru.aktif)}
          ${kpi('Guru terlambat', d.guru.terlambat)}
          ${kpi('Guru belum masuk', d.guru.belum)}
          ${kpi('Jam mengajar menunggu validasi', d.jamMenunggu)}
        </div>` : '';
    el.insertAdjacentHTML('beforeend', `<section class="card" style="margin-top:16px">
        <h2>Presensi hari ini</h2>${siswa}${guru}</section>`);
  } catch (e) { /* kartu opsional */ }
};

// ===================== REGISTRASI VIEW TAHAP 2 =====================
window.VIEW_LAIN = {
  'presensi-siswa': viewPresensiSiswa,
  'izin': viewIzin,
  'terminal': viewTerminal,
  'presensi-guru': viewPresensiGuru,
  'pengaturan-presensi': viewPengaturanPresensi
};
