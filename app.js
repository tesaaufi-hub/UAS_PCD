const origCanvas = document.getElementById('origCanvas');
const degCanvas  = document.getElementById('degCanvas');
const outCanvas  = document.getElementById('outCanvas');
const histCanvas = document.getElementById('histCanvas');
const oCtx = origCanvas.getContext('2d');
const dCtx = degCanvas.getContext('2d');
const rCtx = outCanvas.getContext('2d');
const hCtx = histCanvas.getContext('2d');

let baseImgData = null;
let secondImgData = null;
let currentTab = 'upload';
let fileSizeOrigKB = 0;
let actualFileSizeKB = 0;
let compressJobSeq = 0;
let lastCompressBlob = null;
let lastCompressQuality = 50;

const state = {
  colorMode: 'gray',
  binThresh: 128,
  pixelCat: 'arit',
  aritOp: 'add',
  logicOp: 'and',
  brightness: 0,
  contrast: 0,
  threshMode: 'global',
  globalT: 128,
  adaptiveBlock: 11,
  adaptiveC: 5,
  histMode: 'rgb',
  tx: 0, ty: 0, rot: 0, scale: 100, flipH: false, flipV: false,
  noiseModel: 'sp',
  noiseAmount: 10,
  restoreMethod: 'median',
  kernelSize: 3,
  jpegQuality: 50
};

function loadSampleImage() {
  const c = document.createElement('canvas');
  c.width = 480; c.height = 320;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 480, 320);
  grad.addColorStop(0, '#a8d0ff');
  grad.addColorStop(0.5, '#e3d1ff');
  grad.addColorStop(1, '#ffc6de');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 480, 320);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(140, 145, 70, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5c4b99';
  ctx.beginPath(); ctx.arc(140, 145, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff7eb3';
  ctx.fillRect(250, 80, 150, 140);
  ctx.fillStyle = '#3a6fc4';
  ctx.fillRect(280, 110, 90, 80);
  ctx.fillStyle = '#2d3148';
  ctx.font = 'bold 28px Segoe UI';
  ctx.fillText('LumaStudio', 165, 275);

  actualFileSizeKB = 0;
  setSourceCanvas(c);
}

function setSourceCanvas(srcCanvas) {
  lastCompressBlob = null;
  const maxW = 520;
  let w = srcCanvas.width, h = srcCanvas.height;
  if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
  [origCanvas, degCanvas, outCanvas].forEach(cv => { cv.width = w; cv.height = h; });
  oCtx.drawImage(srcCanvas, 0, 0, w, h);
  baseImgData = oCtx.getImageData(0, 0, w, h);
  fileSizeOrigKB = (w * h * 3) / 1024;
  document.getElementById('origInfo').textContent = `${w}×${h}px`;
  processCurrent();
}

function handleUpload(e, isSecond = false) {
  const file = e.target.files[0];
  if (!file) return;
  if (!isSecond) actualFileSizeKB = file.size / 1024;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      if (!isSecond) {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        setSourceCanvas(c);
      } else {
        const c = document.createElement('canvas');
        c.width = origCanvas.width; c.height = origCanvas.height;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        secondImgData = c.getContext('2d').getImageData(0, 0, c.width, c.height);
        processCurrent();
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function switchTab(tab) {
  currentTab = tab;
  if (tab !== 'compress') lastCompressBlob = null;
  document.querySelectorAll('.nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const grid = document.getElementById('canvasGrid');
  const degCard = document.getElementById('degradedCard');
  if (tab === 'restore') {
    grid.classList.add('three');
    degCard.classList.remove('hidden');
    document.getElementById('outTitle').textContent = 'Hasil Restorasi';
  } else {
    grid.classList.remove('three');
    degCard.classList.add('hidden');
    document.getElementById('outTitle').textContent = 'Hasil Olahan';
  }
  renderControls();
  processCurrent();
}

function renderControls() {
  const p = document.getElementById('controlPanel');
  let html = '';

  if (currentTab === 'upload') {
    html = `
      <h2>🏠 Beranda & Upload</h2>
      <p class="desc">Unggah gambar utama untuk mulai mengolah citra. Gambar kedua bersifat opsional untuk operasi aritmetika, logika, atau histogram matching.</p>
      <label class="upload-box">
        <strong>📁 Pilih Gambar Utama</strong><br><small>JPG / PNG / WebP</small>
        <input type="file" accept="image/*" onchange="handleUpload(event, false)">
      </label>
      <label class="upload-box" style="border-color:var(--blue);background:var(--blue-soft);">
        <strong>➕ Gambar ke-2 (Opsional)</strong><br><small>Untuk Aritmetika, Logika & Matching</small>
        <input type="file" accept="image/*" onchange="handleUpload(event, true)">
      </label>
      <div class="tip-box purple">
        <strong>✨ Pemulihan Citra:</strong><br>
        Buka menu <b>Restorasi</b> di sebelah kiri untuk mencoba simulasi <i>Salt-and-Pepper, Gaussian,</i> atau <i>Motion Blur</i> sekaligus memperbaikinya dengan <i>Median, Mean,</i> atau <i>Wiener Filter</i>.
      </div>`;
  } else if (currentTab === 'color') {
    html = `
      <h2>🎨 Konversi Warna</h2>
      <p class="desc">Ubah ruang warna citra RGB menjadi Grayscale, Biner, HSV, atau YCbCr.</p>
      <div class="control-group">
        <label>Mode Konversi</label>
        <select onchange="state.colorMode=this.value;renderControls();processCurrent()">
          <option value="gray" ${state.colorMode==='gray'?'selected':''}>RGB ke Grayscale</option>
          <option value="bin" ${state.colorMode==='bin'?'selected':''}>RGB ke Biner (Thresholding)</option>
          <option value="hsv" ${state.colorMode==='hsv'?'selected':''}>RGB ke HSV (Visualisasi)</option>
          <option value="ycbcr" ${state.colorMode==='ycbcr'?'selected':''}>RGB ke YCbCr (Visualisasi)</option>
        </select>
      </div>
      ${state.colorMode==='bin' ? `
      <div class="control-group">
        <label>Ambang Batas (Threshold) <span>${state.binThresh}</span></label>
        <input type="range" min="0" max="255" value="${state.binThresh}" oninput="state.binThresh=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>` : ''}`;
  } else if (currentTab === 'pixel') {
    html = `
      <h2>🧮 Operasi Piksel</h2>
      <div class="pill-tabs">
        <button class="pill ${state.pixelCat==='arit'?'active':''}" onclick="state.pixelCat='arit';renderControls();processCurrent()">Aritmetika</button>
        <button class="pill ${state.pixelCat==='logic'?'active':''}" onclick="state.pixelCat='logic';renderControls();processCurrent()">Logika</button>
        <button class="pill ${state.pixelCat==='int'?'active':''}" onclick="state.pixelCat='int';renderControls();processCurrent()">Intensitas</button>
        <button class="pill ${state.pixelCat==='thresh'?'active':''}" onclick="state.pixelCat='thresh';renderControls();processCurrent()">Ambang</button>
      </div>`;
    if (state.pixelCat === 'arit') {
      html += `
      <div class="control-group"><label>Operasi Aritmetika</label>
        <select onchange="state.aritOp=this.value;processCurrent()">
          <option value="add" ${state.aritOp==='add'?'selected':''}>Penjumlahan (A + B)</option>
          <option value="sub" ${state.aritOp==='sub'?'selected':''}>Pengurangan (A - B)</option>
          <option value="mul" ${state.aritOp==='mul'?'selected':''}>Perkalian (A × B)</option>
          <option value="div" ${state.aritOp==='div'?'selected':''}>Pembagian (A ÷ B)</option>
        </select>
      </div>
      <div class="tip-box">Jika gambar ke-2 belum diunggah, sistem otomatis menggunakan citra pola gradien bawaan sebagai B.</div>`;
    } else if (state.pixelCat === 'logic') {
      html += `
      <div class="control-group"><label>Operasi Logika</label>
        <select onchange="state.logicOp=this.value;processCurrent()">
          <option value="and" ${state.logicOp==='and'?'selected':''}>AND</option>
          <option value="or" ${state.logicOp==='or'?'selected':''}>OR</option>
          <option value="not" ${state.logicOp==='not'?'selected':''}>NOT (Inversi Biner)</option>
          <option value="xor" ${state.logicOp==='xor'?'selected':''}>XOR</option>
        </select>
      </div>`;
    } else if (state.pixelCat === 'int') {
      html += `
      <div class="control-group">
        <label>Brightness <span>${state.brightness}</span></label>
        <input type="range" min="-100" max="100" value="${state.brightness}" oninput="state.brightness=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>
      <div class="control-group">
        <label>Contrast <span>${state.contrast}</span></label>
        <input type="range" min="-100" max="100" value="${state.contrast}" oninput="state.contrast=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>
      <button class="btn btn-soft" onclick="applyNegative()">🌓 Terapkan Image Negative</button>`;
    } else {
      html += `
      <div class="control-group"><label>Metode Thresholding</label>
        <select onchange="state.threshMode=this.value;renderControls();processCurrent()">
          <option value="global" ${state.threshMode==='global'?'selected':''}>Global Thresholding</option>
          <option value="adaptive" ${state.threshMode==='adaptive'?'selected':''}>Adaptive Thresholding</option>
        </select>
      </div>
      ${state.threshMode==='global' ? `
      <div class="control-group">
        <label>Nilai Ambang <span>${state.globalT}</span></label>
        <input type="range" min="0" max="255" value="${state.globalT}" oninput="state.globalT=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>` : `
      <div class="control-group">
        <label>Ukuran Blok <span>${state.adaptiveBlock}</span></label>
        <input type="range" min="3" max="21" step="2" value="${state.adaptiveBlock}" oninput="state.adaptiveBlock=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>
      <div class="control-group">
        <label>Konstanta C <span>${state.adaptiveC}</span></label>
        <input type="range" min="-15" max="25" value="${state.adaptiveC}" oninput="state.adaptiveC=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>`}`;
    }
  } else if (currentTab === 'hist') {
    html = `
      <h2>📊 Histogram Citra</h2>
      <p class="desc">Analisis distribusi piksel dan lakukan perbaikan kontras.</p>
      <div class="control-group"><label>Pilih Mode Histogram</label>
        <select onchange="state.histMode=this.value;processCurrent()">
          <option value="gray" ${state.histMode==='gray'?'selected':''}>Analisis: Histogram Grayscale</option>
          <option value="rgb" ${state.histMode==='rgb'?'selected':''}>Analisis: Histogram RGB</option>
          <option value="norm" ${state.histMode==='norm'?'selected':''}>Analisis: Histogram Normalisasi</option>
          <option value="stretch" ${state.histMode==='stretch'?'selected':''}>Olahan: Histogram Stretching</option>
          <option value="match" ${state.histMode==='match'?'selected':''}>Olahan: Histogram Matching (Spec)</option>
        </select>
      </div>
      <div class="tip-box">Grafik histogram tampil di panel bawah secara langsung.</div>`;
  } else if (currentTab === 'geom') {
    html = `
      <h2>🔄 Transformasi Geometri</h2>
      <div class="control-group">
        <label>Translasi X <span>${state.tx}px</span></label>
        <input type="range" min="-150" max="150" value="${state.tx}" oninput="state.tx=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value+'px';processCurrent()">
      </div>
      <div class="control-group">
        <label>Translasi Y <span>${state.ty}px</span></label>
        <input type="range" min="-150" max="150" value="${state.ty}" oninput="state.ty=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value+'px';processCurrent()">
      </div>
      <div class="control-group">
        <label>Rotasi <span>${state.rot}°</span></label>
        <input type="range" min="-180" max="180" value="${state.rot}" oninput="state.rot=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value+'°';processCurrent()">
      </div>
      <div class="control-group">
        <label>Scaling <span>${state.scale}%</span></label>
        <input type="range" min="30" max="200" value="${state.scale}" oninput="state.scale=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value+'%';processCurrent()">
      </div>
      <div class="pill-tabs">
        <button class="pill ${state.flipH?'active':''}" onclick="state.flipH=!state.flipH;renderControls();processCurrent()">⇄ Flip Horizontal</button>
        <button class="pill ${state.flipV?'active':''}" onclick="state.flipV=!state.flipV;renderControls();processCurrent()">⇅ Flip Vertical</button>
      </div>`;
  } else if (currentTab === 'restore') {
    const rec = state.noiseModel === 'sp' ? 'Median Filter' : (state.noiseModel === 'gauss' ? 'Mean Filter' : 'Wiener Filter');
    html = `
      <h2>✨ Pemulihan Citra</h2>
      <p class="desc">Simulasikan kerusakan gambar lalu pulihkan dengan filter restorasi yang paling sesuai.</p>
      <div class="control-group"><label>1. Model Degradasi</label>
        <select onchange="state.noiseModel=this.value;renderControls();processCurrent()">
          <option value="sp" ${state.noiseModel==='sp'?'selected':''}>Salt-and-Pepper Noise</option>
          <option value="gauss" ${state.noiseModel==='gauss'?'selected':''}>Gaussian Noise</option>
          <option value="blur" ${state.noiseModel==='blur'?'selected':''}>Motion Blur</option>
        </select>
      </div>
      <div class="control-group">
        <label>Tingkat Kerusakan <span>${state.noiseAmount}</span></label>
        <input type="range" min="2" max="35" value="${state.noiseAmount}" oninput="state.noiseAmount=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value;processCurrent()">
      </div>
      <div class="control-group"><label>2. Metode Restorasi</label>
        <select onchange="state.restoreMethod=this.value;processCurrent()">
          <option value="median" ${state.restoreMethod==='median'?'selected':''}>Median Filter</option>
          <option value="mean" ${state.restoreMethod==='mean'?'selected':''}>Mean Filter</option>
          <option value="wiener" ${state.restoreMethod==='wiener'?'selected':''}>Wiener Filter</option>
        </select>
      </div>
      <div class="control-group">
        <label>Ukuran Kernel <span>${state.kernelSize}×${state.kernelSize}</span></label>
        <input type="range" min="3" max="5" step="2" value="${state.kernelSize}" oninput="state.kernelSize=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value+'×'+this.value;processCurrent()">
      </div>
      <div class="tip-box purple">
        <strong>💡 Rekomendasi Terbaik:</strong><br>
        Untuk <b>${state.noiseModel==='sp'?'Salt-and-Pepper':state.noiseModel==='gauss'?'Gaussian Noise':'Motion Blur'}</b>, metode yang paling optimal adalah <b>${rec}</b>.
      </div>`;
  } else if (currentTab === 'compress') {
    html = `
      <h2>📦 Pemampatan Citra</h2>
      <p class="desc">Bandingkan ukuran byte <b>Lossy (JPEG)</b> dan <b>Lossless (PNG Aktual)</b> dari browser, plus simulasi <b>RLE</b>.</p>
      <div class="control-group">
        <label>Kualitas Lossy (JPEG) <span>${state.jpegQuality}%</span></label>
        <input type="range" min="5" max="100" value="${state.jpegQuality}" oninput="state.jpegQuality=+this.value;this.previousElementSibling.querySelector('span').textContent=this.value+'%';processCurrent()">
      </div>
      <div class="tip-box">Download di tab ini mengunduh <b>JPEG</b> sesuai kualitas slider. JPEG & PNG dihitung lewat <code>toBlob()</code>; RLE RGB adalah simulasi byte mentah.</div>`;
  }
  p.innerHTML = html;
}

function cloneImgData(src) {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

function applyNegative() {
  if (!baseImgData) return;
  const out = cloneImgData(baseImgData);
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = 255 - out.data[i];
    out.data[i + 1] = 255 - out.data[i + 1];
    out.data[i + 2] = 255 - out.data[i + 2];
  }
  rCtx.putImageData(out, 0, 0);
  document.getElementById('outInfo').textContent = 'Image Negative';
}

function canvasToBlobAsync(canvas, type, quality) {
  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), type, quality);
  });
}

function computeRleBytesRGB(imgData) {
  const d = imgData.data;
  let bytes = 0;
  for (let c = 0; c < 3; c++) {
    let prev = d[c];
    let run = 1;
    for (let i = c + 4; i < d.length; i += 4) {
      const cur = d[i + c];
      if (cur === prev && run < 255) {
        run++;
      } else {
        bytes += 2;
        prev = cur;
        run = 1;
      }
    }
    bytes += 2;
  }
  return bytes;
}

function processCurrent() {
  if (!baseImgData) return;
  const w = baseImgData.width, h = baseImgData.height;
  let out = cloneImgData(baseImgData);
  histCanvas.classList.add('hidden');
  let statsHTML = '';

  if (currentTab === 'upload') {
    rCtx.putImageData(out, 0, 0);
    const refSizeKB = actualFileSizeKB > 0 ? actualFileSizeKB : fileSizeOrigKB;
    const refLabel = actualFileSizeKB > 0 ? 'Ukuran File Asli' : 'Estimasi Raw RGB';
    statsHTML = `<div class="stat"><small>Dimensi</small><strong>${w} × ${h} px</strong></div>
                 <div class="stat"><small>${refLabel}</small><strong>${refSizeKB.toFixed(1)} KB</strong></div>
                 <div class="stat"><small>Status Gambar Ke-2</small><strong>${secondImgData?'Terpasang':'Default'}</strong></div>`;
    document.getElementById('outInfo').textContent = 'Original Copy';
  } else if (currentTab === 'color') {
    const d = out.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (state.colorMode === 'gray') {
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        d[i] = d[i + 1] = d[i + 2] = y;
      } else if (state.colorMode === 'bin') {
        const y = (0.299 * r + 0.587 * g + 0.114 * b) >= state.binThresh ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = y;
      } else if (state.colorMode === 'hsv') {
        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), diff = max - min;
        let hval = 0;
        if (diff !== 0) {
          if (max === rn) hval = ((gn - bn) / diff) % 6;
          else if (max === gn) hval = (bn - rn) / diff + 2;
          else hval = (rn - gn) / diff + 4;
          hval *= 60; if (hval < 0) hval += 360;
        }
        const s = max === 0 ? 0 : diff / max;
        d[i] = (hval / 360) * 255; d[i + 1] = s * 255; d[i + 2] = max * 255;
      } else if (state.colorMode === 'ycbcr') {
        d[i]     = 16  + 0.257 * r + 0.504 * g + 0.098 * b;
        d[i + 1] = 128 - 0.148 * r - 0.291 * g + 0.439 * b;
        d[i + 2] = 128 + 0.439 * r - 0.368 * g - 0.071 * b;
      }
    }
    rCtx.putImageData(out, 0, 0);
    document.getElementById('outInfo').textContent = state.colorMode.toUpperCase();
  } else if (currentTab === 'pixel') {
    const d = out.data;
    if (state.pixelCat === 'arit' || state.pixelCat === 'logic') {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const br = secondImgData ? secondImgData.data[i]     : Math.round((x / w) * 255);
          const bg = secondImgData ? secondImgData.data[i + 1] : Math.round((y / h) * 255);
          const bb = secondImgData ? secondImgData.data[i + 2] : 180;
          if (state.pixelCat === 'arit') {
            if (state.aritOp === 'add') { d[i] += br; d[i + 1] += bg; d[i + 2] += bb; }
            else if (state.aritOp === 'sub') { d[i] -= br; d[i + 1] -= bg; d[i + 2] -= bb; }
            else if (state.aritOp === 'mul') { d[i] = (d[i] * br) / 255; d[i + 1] = (d[i + 1] * bg) / 255; d[i + 2] = (d[i + 2] * bb) / 255; }
            else if (state.aritOp === 'div') { d[i] = (d[i] / (br + 1)) * 128; d[i + 1] = (d[i + 1] / (bg + 1)) * 128; d[i + 2] = (d[i + 2] / (bb + 1)) * 128; }
          } else {
            if (state.logicOp === 'and') { d[i] &= br; d[i + 1] &= bg; d[i + 2] &= bb; }
            else if (state.logicOp === 'or') { d[i] |= br; d[i + 1] |= bg; d[i + 2] |= bb; }
            else if (state.logicOp === 'xor') { d[i] ^= br; d[i + 1] ^= bg; d[i + 2] ^= bb; }
            else if (state.logicOp === 'not') { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; }
          }
        }
      }
    } else if (state.pixelCat === 'int') {
      const f = (259 * (state.contrast + 255)) / (255 * (259 - state.contrast));
      for (let i = 0; i < d.length; i += 4) {
        d[i]     = f * (d[i] - 128) + 128 + state.brightness;
        d[i + 1] = f * (d[i + 1] - 128) + 128 + state.brightness;
        d[i + 2] = f * (d[i + 2] - 128) + 128 + state.brightness;
      }
    } else {
      const gray = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      if (state.threshMode === 'global') {
        for (let i = 0; i < w * h; i++) {
          const v = gray[i] >= state.globalT ? 255 : 0;
          d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
        }
      } else {
        const half = Math.floor(state.adaptiveBlock / 2);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            let sum = 0, cnt = 0;
            for (let ky = -half; ky <= half; ky++) {
              const yy = y + ky; if (yy < 0 || yy >= h) continue;
              for (let kx = -half; kx <= half; kx++) {
                const xx = x + kx; if (xx < 0 || xx >= w) continue;
                sum += gray[yy * w + xx]; cnt++;
              }
            }
            const v = gray[y * w + x] > (sum / cnt - state.adaptiveC) ? 255 : 0;
            const idx = (y * w + x) * 4;
            d[idx] = d[idx + 1] = d[idx + 2] = v;
          }
        }
      }
    }
    rCtx.putImageData(out, 0, 0);
    document.getElementById('outInfo').textContent = state.pixelCat.toUpperCase();
  } else if (currentTab === 'hist') {
    const d = out.data;
    if (state.histMode === 'stretch') {
      let min = 255, max = 0;
      for (let i = 0; i < d.length; i += 4) {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (y < min) min = y; if (y > max) max = y;
      }
      const rng = Math.max(1, max - min);
      for (let i = 0; i < d.length; i += 4) {
        d[i] = ((d[i] - min) / rng) * 255;
        d[i + 1] = ((d[i + 1] - min) / rng) * 255;
        d[i + 2] = ((d[i + 2] - min) / rng) * 255;
      }
    } else if (state.histMode === 'match') {
      const hist = new Array(256).fill(0);
      for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
      const cdf = new Array(256).fill(0);
      let acc = 0;
      for (let i = 0; i < 256; i++) { acc += hist[i]; cdf[i] = Math.round((acc / (w * h)) * 255); }
      for (let i = 0; i < d.length; i += 4) {
        const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        const nv = cdf[y];
        d[i] = d[i + 1] = d[i + 2] = nv;
      }
    }
    rCtx.putImageData(out, 0, 0);
    drawHistogram(out, state.histMode === 'rgb' ? 'rgb' : 'gray', state.histMode === 'norm');
    histCanvas.classList.remove('hidden');
    document.getElementById('outInfo').textContent = state.histMode.toUpperCase();
  } else if (currentTab === 'geom') {
    rCtx.clearRect(0, 0, w, h);
    rCtx.save();
    rCtx.translate(w / 2 + state.tx, h / 2 + state.ty);
    rCtx.rotate(state.rot * Math.PI / 180);
    rCtx.scale((state.flipH ? -1 : 1) * state.scale / 100, (state.flipV ? -1 : 1) * state.scale / 100);
    rCtx.drawImage(origCanvas, -w / 2, -h / 2);
    rCtx.restore();
    document.getElementById('outInfo').textContent = 'Geometri';
  } else if (currentTab === 'restore') {
    const deg = cloneImgData(baseImgData);
    const dd = deg.data;
    if (state.noiseModel === 'sp') {
      const prob = state.noiseAmount / 100;
      for (let i = 0; i < dd.length; i += 4) {
        const r = Math.random();
        if (r < prob / 2) { dd[i] = dd[i + 1] = dd[i + 2] = 0; }
        else if (r < prob) { dd[i] = dd[i + 1] = dd[i + 2] = 255; }
      }
    } else if (state.noiseModel === 'gauss') {
      const sigma = state.noiseAmount * 2;
      for (let i = 0; i < dd.length; i += 4) {
        const n = ((Math.random() + Math.random() + Math.random()) / 3 - 0.5) * 4 * sigma;
        dd[i] += n; dd[i + 1] += n; dd[i + 2] += n;
      }
    } else {
      const len = Math.max(2, Math.floor(state.noiseAmount / 2));
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let sr = 0, sg = 0, sb = 0, c = 0;
          for (let k = 0; k < len; k++) {
            const xx = Math.min(w - 1, x + k);
            const idx = (y * w + xx) * 4;
            sr += baseImgData.data[idx]; sg += baseImgData.data[idx + 1]; sb += baseImgData.data[idx + 2]; c++;
          }
          const oidx = (y * w + x) * 4;
          dd[oidx] = sr / c; dd[oidx + 1] = sg / c; dd[oidx + 2] = sb / c;
        }
      }
    }
    dCtx.putImageData(deg, 0, 0);

    const k = state.kernelSize, half = Math.floor(k / 2);
    const res = cloneImgData(deg);
    const rd = res.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const rs = [], gs = [], bs = [];
        let sr = 0, sg = 0, sb = 0, c = 0;
        for (let ky = -half; ky <= half; ky++) {
          const yy = Math.min(h - 1, Math.max(0, y + ky));
          for (let kx = -half; kx <= half; kx++) {
            const xx = Math.min(w - 1, Math.max(0, x + kx));
            const idx = (yy * w + xx) * 4;
            const r = dd[idx], g = dd[idx + 1], b = dd[idx + 2];
            rs.push(r); gs.push(g); bs.push(b);
            sr += r; sg += g; sb += b; c++;
          }
        }
        const oidx = (y * w + x) * 4;
        if (state.restoreMethod === 'median') {
          rs.sort((a, b) => a - b); gs.sort((a, b) => a - b); bs.sort((a, b) => a - b);
          const m = Math.floor(rs.length / 2);
          rd[oidx] = rs[m]; rd[oidx + 1] = gs[m]; rd[oidx + 2] = bs[m];
        } else if (state.restoreMethod === 'mean') {
          rd[oidx] = sr / c; rd[oidx + 1] = sg / c; rd[oidx + 2] = sb / c;
        } else {
          const mr = sr / c, mg = sg / c, mb = sb / c;
          let vr = 0; for (let v of rs) vr += (v - mr) * (v - mr); vr /= c;
          const noiseVar = Math.pow(state.noiseAmount * 1.2, 2);
          const weight = Math.max(0, (vr - noiseVar) / Math.max(vr, 1));
          rd[oidx]     = mr + weight * (dd[oidx] - mr);
          rd[oidx + 1] = mg + weight * (dd[oidx + 1] - mg);
          rd[oidx + 2] = mb + weight * (dd[oidx + 2] - mb);
        }
      }
    }
    rCtx.putImageData(res, 0, 0);
    const mse = calcMSE(baseImgData, res);
    const psnr = mse === 0 ? '∞' : (10 * Math.log10((255 * 255) / mse)).toFixed(2);
    document.getElementById('degInfo').textContent = state.noiseModel.toUpperCase();
    document.getElementById('outInfo').textContent = state.restoreMethod.toUpperCase();
    statsHTML = `
      <div class="stat"><small>Model Degradasi</small><strong>${state.noiseModel==='sp'?'Salt & Pepper':state.noiseModel==='gauss'?'Gaussian Noise':'Motion Blur'}</strong></div>
      <div class="stat"><small>Metode Restorasi</small><strong>${state.restoreMethod.toUpperCase()} (${k}×${k})</strong></div>
      <div class="stat"><small>MSE (Error)</small><strong>${mse.toFixed(1)}</strong></div>
      <div class="stat"><small>PSNR (Kualitas)</small><strong>${psnr} dB</strong></div>`;
  } else if (currentTab === 'compress') {
    const jobId = ++compressJobSeq;
    const q = state.jpegQuality / 100;
    const refSizeKB = actualFileSizeKB > 0 ? actualFileSizeKB : fileSizeOrigKB;
    const refLabel = actualFileSizeKB > 0 ? 'Ukuran File Asli' : 'Estimasi Raw RGB';
    const rleKB = computeRleBytesRGB(baseImgData) / 1024;

    document.getElementById('outInfo').textContent = `JPEG ${state.jpegQuality}%`;
    document.getElementById('statsGrid').innerHTML = `
      <div class="stat"><small>${refLabel}</small><strong>${refSizeKB.toFixed(1)} KB</strong></div>
      <div class="stat"><small>Lossy (JPEG ${state.jpegQuality}%)</small><strong>Menghitung…</strong></div>
      <div class="stat"><small>Lossless (PNG Aktual)</small><strong>Menghitung…</strong></div>
      <div class="stat"><small>Lossless (RLE Simulasi)</small><strong>${rleKB.toFixed(1)} KB</strong></div>`;

    Promise.all([
      canvasToBlobAsync(origCanvas, 'image/jpeg', q),
      canvasToBlobAsync(origCanvas, 'image/png')
    ]).then(([jpegBlob, pngBlob]) => {
      if (jobId !== compressJobSeq || currentTab !== 'compress') return;

      lastCompressBlob = jpegBlob || null;
      lastCompressQuality = state.jpegQuality;

      const jpegKB = jpegBlob ? jpegBlob.size / 1024 : 0;
      const pngKB  = pngBlob ? pngBlob.size / 1024 : 0;
      const ratioJpeg = refSizeKB > 0 ? ((1 - (jpegKB / refSizeKB)) * 100).toFixed(1) : '0.0';
      const ratioPng  = refSizeKB > 0 ? ((1 - (pngKB / refSizeKB)) * 100).toFixed(1) : '0.0';

      if (jpegBlob) {
        const url = URL.createObjectURL(jpegBlob);
        const img = new Image();
        img.onload = () => {
          if (jobId !== compressJobSeq || currentTab !== 'compress') {
            URL.revokeObjectURL(url);
            return;
          }
          rCtx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
        };
        img.src = url;
      }

      document.getElementById('statsGrid').innerHTML = `
        <div class="stat"><small>${refLabel}</small><strong>${refSizeKB.toFixed(1)} KB</strong></div>
        <div class="stat"><small>Lossy (JPEG ${state.jpegQuality}%)</small><strong>${jpegKB.toFixed(1)} KB (${ratioJpeg}%)</strong></div>
        <div class="stat"><small>Lossless (PNG Aktual)</small><strong>${pngKB.toFixed(1)} KB (${ratioPng}%)</strong></div>
        <div class="stat"><small>Lossless (RLE Simulasi)</small><strong>${rleKB.toFixed(1)} KB</strong></div>`;
    });
    return;
  }

  document.getElementById('statsGrid').innerHTML = statsHTML;
}

function calcMSE(img1, img2) {
  let sum = 0; const n = img1.data.length / 4;
  for (let i = 0; i < img1.data.length; i += 4) {
    const dr = img1.data[i] - img2.data[i];
    const dg = img1.data[i + 1] - img2.data[i + 1];
    const db = img1.data[i + 2] - img2.data[i + 2];
    sum += (dr * dr + dg * dg + db * db) / 3;
  }
  return sum / n;
}

function drawHistogram(imgData, mode, normalized) {
  const hw = histCanvas.width, hh = histCanvas.height;
  hCtx.clearRect(0, 0, hw, hh);
  const d = imgData.data;
  const hr = new Array(256).fill(0), hg = new Array(256).fill(0), hb = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) {
    hr[d[i]]++; hg[d[i + 1]]++; hb[d[i + 2]]++;
  }
  const maxVal = Math.max(...hr, ...hg, ...hb, 1);
  const bw = hw / 256;
  if (mode === 'rgb') {
    [[hr, 'rgba(244,120,165,0.6)'], [hg, 'rgba(110,200,160,0.6)'], [hb, 'rgba(115,170,250,0.6)']].forEach(([arr, col]) => {
      hCtx.fillStyle = col;
      for (let i = 0; i < 256; i++) {
        const v = (arr[i] / maxVal) * (hh - 16);
        hCtx.fillRect(i * bw, hh - v, bw + 0.5, v);
      }
    });
  } else {
    hCtx.fillStyle = normalized ? '#7f67e8' : '#8ec5fc';
    for (let i = 0; i < 256; i++) {
      const yVal = Math.round((hr[i] + hg[i] + hb[i]) / 3);
      const v = (yVal / maxVal) * (hh - 16);
      hCtx.fillRect(i * bw, hh - v, bw + 0.5, v);
    }
  }
}

function downloadResult() {
  if (currentTab === 'compress' && lastCompressBlob) {
    const url = URL.createObjectURL(lastCompressBlob);
    const a = document.createElement('a');
    a.download = `LumaStudio_q${lastCompressQuality}.jpg`;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const a = document.createElement('a');
  a.download = `LumaStudio_${currentTab}.png`;
  a.href = outCanvas.toDataURL('image/png');
  a.click();
}

function resetAll() {
  Object.assign(state, {
    colorMode: 'gray',
    binThresh: 128,
    pixelCat: 'arit',
    aritOp: 'add',
    logicOp: 'and',
    brightness: 0,
    contrast: 0,
    threshMode: 'global',
    globalT: 128,
    adaptiveBlock: 11,
    adaptiveC: 5,
    histMode: 'rgb',
    tx: 0, ty: 0, rot: 0, scale: 100, flipH: false, flipV: false,
    noiseModel: 'sp',
    noiseAmount: 10,
    restoreMethod: 'median',
    kernelSize: 3,
    jpegQuality: 50
  });
  renderControls();
  processCurrent();
}

loadSampleImage();
renderControls();