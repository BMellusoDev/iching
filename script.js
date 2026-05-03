const HISTORY_KEY = "iching-history-v2";
const HEXAGRAM_CACHE_KEY = "iching-hexagrams-cache-v1";
const HISTORY_LIMIT = 24;

let hexagrams = {};
let cargado = false;
let historial = [];
let tirando = false;
let lecturaActual = null;
let compareSelection = [];

const throwBtn = document.getElementById("throwBtn");
const shareBtn = document.getElementById("shareBtn");
const compareBtn = document.getElementById("compareBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const statusEl = document.getElementById("status");
const resultadoDiv = document.getElementById("resultado");
const historyListEl = document.getElementById("historyList");
const insightsEl = document.getElementById("insights");
const questionInput = document.getElementById("questionInput");
const shareTemplate = document.getElementById("shareTemplate");
const shareLongText = document.getElementById("shareLongText");

throwBtn.disabled = true;
shareBtn.disabled = true;

function setStatus(texto, tipo = "") {
  if (!statusEl) {
    return;
  }
  statusEl.textContent = texto;
  statusEl.className = `status ${tipo}`.trim();
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function cargarHexagramas() {
  setStatus("Cargando interpretaciones...");

  try {
    const resp = await fetch("hexagrams.json", { cache: "no-store" });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const data = await resp.json();
    usarHexagramas(data, "archivo");
    localStorage.setItem(HEXAGRAM_CACHE_KEY, JSON.stringify(data));
    return;
  } catch (err) {
    console.warn("No se pudo cargar con fetch, probando respaldo:", err);
  }

  if (window.HEXAGRAMS_DATA && typeof window.HEXAGRAMS_DATA === "object") {
    usarHexagramas(window.HEXAGRAMS_DATA, "respaldo local");
    return;
  }

  try {
    const cache = JSON.parse(localStorage.getItem(HEXAGRAM_CACHE_KEY) || "{}");
    if (Object.keys(cache).length) {
      usarHexagramas(cache, "cache local");
      return;
    }
  } catch (err) {
    console.warn("No se pudo leer cache local:", err);
  }

  setStatus("No se pudieron cargar interpretaciones.", "error");
  throwBtn.disabled = true;
}

function usarHexagramas(data, fuente) {
  hexagrams = data;
  cargado = Object.keys(hexagrams).length > 0;

  if (cargado) {
    throwBtn.disabled = false;
    setStatus(`Interpretaciones listas (${fuente}).`, "ok");
  } else {
    setStatus("No se encontraron interpretaciones validas.", "error");
  }
}

function lanzarMoneda() {
  return Math.random() < 0.5 ? 2 : 3;
}

function simbolo(valor) {
  return valor === 3 ? "✦" : "◉";
}

function esYang(sum) {
  return sum === 7 || sum === 9;
}

function esMutante(sum) {
  return sum === 6 || sum === 9;
}

function lineaTransformada(sum) {
  if (sum === 6) return 7;
  if (sum === 9) return 8;
  return sum;
}

function descripcionLinea(sum) {
  if (sum === 6) return "⚋ Yin vieja (mutante)";
  if (sum === 7) return "⚊ Yang joven";
  if (sum === 8) return "⚋ Yin joven";
  return "⚊ Yang viejo (mutante)";
}

function generarLinea() {
  const coins = [lanzarMoneda(), lanzarMoneda(), lanzarMoneda()];
  const sum = coins.reduce((a, b) => a + b, 0);
  return { coins, sum };
}

function lookupHexagram(lines) {
  const binary = lines
    .map((l) => (esYang(l.sum) ? 1 : 0))
    .reverse()
    .join("");

  const fuXiTable = [
    1, 44, 13, 33, 10, 58, 34, 5,
    25, 17, 21, 51, 14, 46, 9, 62,
    11, 54, 38, 22, 36, 7, 64, 6,
    40, 59, 32, 50, 31, 56, 30, 49,
    12, 45, 15, 35, 16, 47, 8, 57,
    26, 18, 20, 41, 29, 60, 55, 3,
    37, 63, 24, 4, 27, 48, 19, 42,
    39, 61, 52, 53, 28, 2, 23, 43,
  ];

  const idx = parseInt(binary, 2);
  const hexNum = fuXiTable[idx];

  return (
    hexagrams[hexNum] || {
      num: hexNum,
      pinyin: "Desconocido",
      es: "Desconocido",
      desc: "Interpretacion no disponible.",
    }
  );
}

function renderRitual() {
  resultadoDiv.innerHTML = `
    <div class="ritual">
      <p class="ritual-title">Modo ritual</p>
      <div class="ritual-coins">
        <div class="coin coin-yin coin-anim" data-ritual="1">◉</div>
        <div class="coin coin-yang coin-anim" data-ritual="1">✦</div>
        <div class="coin coin-yin coin-anim" data-ritual="1">◉</div>
      </div>
      <p class="ritual-note">Barajando monedas...</p>
    </div>
  `;
}

async function animarRitual() {
  renderRitual();
  const ritualCoins = Array.from(document.querySelectorAll("[data-ritual='1']"));

  for (let i = 0; i < 13; i++) {
    ritualCoins.forEach((coinEl) => {
      const val = lanzarMoneda();
      coinEl.textContent = simbolo(val);
      coinEl.className = `coin ${val === 3 ? "coin-yang" : "coin-yin"} coin-anim`;
    });
    await esperar(110);
  }
}

function construirLectura(lines, pregunta = "") {
  const yang = lines.filter((l) => esYang(l.sum)).length;
  const yin = 6 - yang;
  const hexagrama = lookupHexagram(lines);
  const mutableLines = lines
    .map((linea, idx) => (esMutante(linea.sum) ? 6 - idx : null))
    .filter((n) => n !== null);
  const transformedLines = lines.map((l) => ({ ...l, sum: lineaTransformada(l.sum) }));
  const hexagramaResultante = mutableLines.length ? lookupHexagram(transformedLines) : null;

  return {
    id: Date.now(),
    fechaIso: new Date().toISOString(),
    pregunta,
    hexagrama,
    hexagramaResultante,
    mutableLines,
    yin,
    yang,
    lines,
  };
}

function renderLectura(lectura, opts = {}) {
  const showComparison = opts.showComparison !== false;
  resultadoDiv.innerHTML = "";

  if (lectura.pregunta) {
    const questionCard = document.createElement("div");
    questionCard.className = "comparison";
    questionCard.innerHTML = `
      <h4>Pregunta</h4>
      <p>${lectura.pregunta}</p>
    `;
    resultadoDiv.appendChild(questionCard);
  }

  (lectura.lines || []).forEach((linea, i) => {
    const coinsDiv = document.createElement("div");
    coinsDiv.className = "coins-line";
    coinsDiv.style.animationDelay = `${i * 0.08}s`;

    const indexEl = document.createElement("div");
    indexEl.className = "line-index";
    indexEl.textContent = `Linea ${6 - i}`;
    coinsDiv.appendChild(indexEl);

    (linea.coins || []).forEach((v, j) => {
      const coinEl = document.createElement("div");
      coinEl.className = `coin ${v === 3 ? "coin-yang" : "coin-yin"} coin-anim`;
      coinEl.textContent = simbolo(v);
      coinEl.style.animationDelay = `${j * 0.14}s`;
      coinsDiv.appendChild(coinEl);
    });

    const lineEl = document.createElement("div");
    lineEl.className = "line";
    lineEl.textContent = descripcionLinea(linea.sum);
    coinsDiv.appendChild(lineEl);
    resultadoDiv.appendChild(coinsDiv);
  });

  const interpDiv = document.createElement("div");
  interpDiv.className = "interpretacion";
  interpDiv.innerHTML = `
    <h2>Hexagrama principal</h2>
    <h3>Hexagrama ${lectura.hexagrama.num} - ${lectura.hexagrama.es} (${lectura.hexagrama.pinyin})</h3>
    <p>${lectura.hexagrama.desc}</p>
    <div class="meta">
      <span class="chip">Yin: ${lectura.yin}</span>
      <span class="chip">Yang: ${lectura.yang}</span>
      <span class="chip">Mutantes: ${lectura.mutableLines.length}</span>
      <span class="chip">${new Date(lectura.fechaIso).toLocaleString()}</span>
    </div>
  `;
  resultadoDiv.appendChild(interpDiv);

  if (lectura.hexagramaResultante && lectura.mutableLines.length && showComparison) {
    const resultDiv = document.createElement("div");
    resultDiv.className = "interpretacion";
    resultDiv.innerHTML = `
      <h2>Hexagrama resultante</h2>
      <h3>Hexagrama ${lectura.hexagramaResultante.num} - ${lectura.hexagramaResultante.es} (${lectura.hexagramaResultante.pinyin})</h3>
      <p>${lectura.hexagramaResultante.desc}</p>
      <div class="meta">
        <span class="chip">Lineas mutantes: ${lectura.mutableLines.join(", ")}</span>
      </div>
    `;
    resultadoDiv.appendChild(resultDiv);
  }
}

function normalizarLectura(item) {
  const safeHex = item.hexagrama || {
    num: item.num || 0,
    es: item.es || "Desconocido",
    pinyin: item.pinyin || "Desconocido",
    desc: item.desc || "Interpretacion no disponible.",
  };
  const safeResult = item.hexagramaResultante || null;
  const safeLines = Array.isArray(item.lines) ? item.lines : [];
  const safeMutable = Array.isArray(item.mutableLines) ? item.mutableLines : [];

  return {
    id: item.id || Date.now(),
    fechaIso: item.fechaIso || new Date().toISOString(),
    pregunta: item.pregunta || "",
    hexagrama: safeHex,
    hexagramaResultante: safeResult,
    mutableLines: safeMutable,
    yin: Number.isFinite(item.yin) ? item.yin : 0,
    yang: Number.isFinite(item.yang) ? item.yang : 0,
    lines: safeLines,
  };
}

function cargarHistorial() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    historial = Array.isArray(raw) ? raw.map(normalizarLectura) : [];
  } catch (err) {
    historial = [];
    console.warn("No se pudo leer historial:", err);
  }
}

function guardarHistorial() {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(historial));
}

function agregarAlHistorial(lectura) {
  historial.unshift(normalizarLectura(lectura));
  historial = historial.slice(0, HISTORY_LIMIT);
  guardarHistorial();
  renderHistorial();
  renderInsights();
}

function renderHistorial() {
  if (!historial.length) {
    historyListEl.innerHTML = '<p class="placeholder">Aun no hay tiradas guardadas.</p>';
    compareSelection = [];
    return;
  }

  historyListEl.innerHTML = historial
    .map((item) => {
      const isActive = lecturaActual && Number(lecturaActual.id) === Number(item.id);
      const selected = compareSelection.includes(Number(item.id));
      return `
      <article class="history-item ${isActive ? "active" : ""}" data-id="${item.id}">
        <div class="history-check">
          <input type="checkbox" data-compare-id="${item.id}" ${selected ? "checked" : ""}>
          <strong>Hexagrama ${item.hexagrama.num} - ${item.hexagrama.es}</strong>
        </div>
        <span>${item.hexagrama.pinyin} · Yin ${item.yin} · Yang ${item.yang}</span>
        <span>${item.pregunta ? `Pregunta: ${item.pregunta}` : "Sin pregunta"}</span>
        <span>${new Date(item.fechaIso).toLocaleString()}</span>
      </article>
    `;
    })
    .join("");
}

function renderInsights() {
  if (!historial.length) {
    insightsEl.innerHTML = '<p class="placeholder">Aun no hay datos suficientes.</p>';
    return;
  }

  const total = historial.length;
  const yinTotal = historial.reduce((acc, l) => acc + (l.yin || 0), 0);
  const yangTotal = historial.reduce((acc, l) => acc + (l.yang || 0), 0);
  const mutantes = historial.reduce((acc, l) => acc + (l.mutableLines ? l.mutableLines.length : 0), 0);

  const freq = {};
  historial.forEach((l) => {
    const key = `${l.hexagrama.num} - ${l.hexagrama.es}`;
    freq[key] = (freq[key] || 0) + 1;
  });

  const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
  const topText = top ? `${top[0]} (${top[1]})` : "-";

  const percentYang = ((yangTotal / Math.max(1, yinTotal + yangTotal)) * 100).toFixed(1);
  const percentMutantes = ((mutantes / Math.max(1, total * 6)) * 100).toFixed(1);

  insightsEl.innerHTML = `
    <article class="insight-card">
      <small>Tiradas guardadas</small>
      <strong>${total}</strong>
    </article>
    <article class="insight-card">
      <small>Balance Yang</small>
      <strong>${percentYang}%</strong>
    </article>
    <article class="insight-card">
      <small>Lineas mutantes</small>
      <strong>${percentMutantes}% del total</strong>
    </article>
    <article class="insight-card">
      <small>Hexagrama frecuente</small>
      <strong>${topText}</strong>
    </article>
  `;
}

function renderComparacionDos(a, b) {
  renderLectura(a, { showComparison: true });
  const compareBox = document.createElement("div");
  compareBox.className = "comparison";

  const deltaYang = (a.yang || 0) - (b.yang || 0);
  const deltaText = deltaYang === 0 ? "Igual balance Yang" : deltaYang > 0 ? `+${deltaYang} Yang en lectura A` : `${deltaYang} Yang en lectura A`;

  compareBox.innerHTML = `
    <h4>Comparacion A vs B</h4>
    <p>A: Hexagrama ${a.hexagrama.num} - ${a.hexagrama.es}</p>
    <p>B: Hexagrama ${b.hexagrama.num} - ${b.hexagrama.es}</p>
    <p>${deltaText}</p>
  `;
  resultadoDiv.appendChild(compareBox);
}

function tamanoTemplate(template) {
  if (template === "story") return { width: 1080, height: 1920, name: "story" };
  if (template === "square") return { width: 1080, height: 1080, name: "square" };
  return { width: 1080, height: 1350, name: "post" };
}

function crearImagenLectura(lectura, opts = {}) {
  const tpl = tamanoTemplate(opts.template || "post");
  const canvas = document.createElement("canvas");
  canvas.width = tpl.width;
  canvas.height = tpl.height;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, tpl.width, tpl.height);
  grad.addColorStop(0, "#0f1729");
  grad.addColorStop(0.52, "#1a2f4d");
  grad.addColorStop(1, "#29456f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, tpl.width, tpl.height);

  const pad = Math.round(tpl.width * 0.08);
  ctx.fillStyle = "rgba(231, 201, 151, 0.12)";
  ctx.beginPath();
  ctx.arc(pad * 1.1, pad * 1.2, tpl.width * 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#e7cf9f";
  ctx.font = "700 64px serif";
  ctx.fillText("I Ching", pad, pad + 40);

  ctx.fillStyle = "#f4ebd8";
  ctx.font = "600 44px sans-serif";
  ctx.fillText(`Hexagrama ${lectura.hexagrama.num}`, pad, pad + 145);

  ctx.font = "700 52px serif";
  ctx.fillText(`${lectura.hexagrama.es}`, pad, pad + 220);

  ctx.font = "500 30px sans-serif";
  ctx.fillStyle = "#d6dde8";
  ctx.fillText(`${lectura.hexagrama.pinyin}`, pad, pad + 265);

  if (lectura.pregunta) {
    ctx.font = "500 28px sans-serif";
    ctx.fillStyle = "#d8cfbc";
    wrapText(ctx, `Pregunta: ${lectura.pregunta}`, pad, pad + 330, tpl.width - pad * 2, 38);
  }

  let yCursor = pad + 410;
  if (opts.includeDesc !== false) {
    ctx.font = "500 30px sans-serif";
    ctx.fillStyle = "#f4f1ea";
    yCursor = wrapText(ctx, lectura.hexagrama.desc, pad, yCursor, tpl.width - pad * 2, 42) + 20;
  }

  ctx.fillStyle = "#d5be8f";
  ctx.font = "600 26px sans-serif";
  ctx.fillText(`Yin ${lectura.yin} · Yang ${lectura.yang}`, pad, yCursor + 20);
  ctx.fillText(new Date(lectura.fechaIso).toLocaleString(), pad, yCursor + 60);

  const startY = tpl.height - Math.round(tpl.height * 0.22);
  (lectura.lines || []).forEach((linea, i) => {
    const y = startY - i * Math.round(tpl.height * 0.028);
    const lineStart = tpl.width - pad - 300;
    const lineEnd = tpl.width - pad;
    ctx.strokeStyle = "#f6edd8";
    ctx.lineWidth = 8;
    if (esYang(linea.sum)) {
      ctx.beginPath();
      ctx.moveTo(lineStart, y);
      ctx.lineTo(lineEnd, y);
      ctx.stroke();
    } else {
      const middle = Math.round((lineStart + lineEnd) / 2);
      ctx.beginPath();
      ctx.moveTo(lineStart, y);
      ctx.lineTo(middle - 16, y);
      ctx.moveTo(middle + 16, y);
      ctx.lineTo(lineEnd, y);
      ctx.stroke();
    }
  });

  ctx.font = "500 22px sans-serif";
  ctx.fillStyle = "#c4d1e3";
  ctx.fillText("iching premium reading", pad, tpl.height - 32);

  return { canvas, name: tpl.name };
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text).split(" ");
  let line = "";

  for (let i = 0; i < words.length; i++) {
    const testLine = `${line}${words[i]} `;
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && i > 0) {
      ctx.fillText(line, x, y);
      line = `${words[i]} `;
      y += lineHeight;
    } else {
      line = testLine;
    }
  }

  ctx.fillText(line, x, y);
  return y;
}

async function compartirLectura() {
  if (!lecturaActual) {
    return;
  }

  const { canvas, name } = crearImagenLectura(lecturaActual, {
    template: shareTemplate.value,
    includeDesc: shareLongText.checked,
  });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) {
    alert("No se pudo generar la imagen.");
    return;
  }

  const fileName = `iching-hexagrama-${lecturaActual.hexagrama.num}-${name}.png`;
  const file = new File([blob], fileName, { type: "image/png" });

  if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: `Hexagrama ${lecturaActual.hexagrama.num}`,
        text: `${lecturaActual.hexagrama.es} (${lecturaActual.hexagrama.pinyin})`,
        files: [file],
      });
      return;
    } catch (err) {
      console.warn("Compartir cancelado o no disponible:", err);
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function hacerTirada() {
  if (tirando || !cargado) {
    return;
  }

  tirando = true;
  throwBtn.disabled = true;
  shareBtn.disabled = true;

  await animarRitual();

  const lines = [];
  for (let i = 0; i < 6; i++) {
    lines.push(generarLinea());
  }

  lecturaActual = construirLectura(lines, questionInput.value.trim());
  renderLectura(lecturaActual);
  agregarAlHistorial(lecturaActual);
  compareSelection = [];
  renderHistorial();

  throwBtn.disabled = false;
  shareBtn.disabled = false;
  tirando = false;
}

function toggleCompareSelection(id, checked) {
  const numericId = Number(id);
  if (checked) {
    if (compareSelection.length >= 2) {
      return false;
    }
    if (!compareSelection.includes(numericId)) {
      compareSelection.push(numericId);
    }
    return true;
  }

  compareSelection = compareSelection.filter((v) => v !== numericId);
  return true;
}

function loadFromHistory(id) {
  const found = historial.find((h) => Number(h.id) === Number(id));
  if (!found) {
    return;
  }
  lecturaActual = found;
  renderLectura(found);
  shareBtn.disabled = false;
  renderHistorial();
}

historyListEl.addEventListener("click", (evt) => {
  const checkbox = evt.target.closest("input[data-compare-id]");
  if (checkbox) {
    return;
  }

  const item = evt.target.closest(".history-item");
  if (!item) {
    return;
  }
  loadFromHistory(item.dataset.id);
});

historyListEl.addEventListener("change", (evt) => {
  const checkbox = evt.target.closest("input[data-compare-id]");
  if (!checkbox) {
    return;
  }

  const ok = toggleCompareSelection(checkbox.dataset.compareId, checkbox.checked);
  if (!ok) {
    checkbox.checked = false;
    alert("Solo puedes seleccionar 2 tiradas para comparar.");
  }
  renderHistorial();
});

throwBtn.addEventListener("click", hacerTirada);
shareBtn.addEventListener("click", compartirLectura);
compareBtn.addEventListener("click", () => {
  if (compareSelection.length !== 2) {
    alert("Selecciona exactamente 2 tiradas en el historial.");
    return;
  }

  const lecturaA = historial.find((h) => Number(h.id) === Number(compareSelection[0]));
  const lecturaB = historial.find((h) => Number(h.id) === Number(compareSelection[1]));

  if (!lecturaA || !lecturaB) {
    alert("No se pudieron cargar esas tiradas para comparar.");
    return;
  }

  renderComparacionDos(lecturaA, lecturaB);
});

clearHistoryBtn.addEventListener("click", () => {
  historial = [];
  compareSelection = [];
  guardarHistorial();
  renderHistorial();
  renderInsights();
});

cargarHistorial();
renderHistorial();
renderInsights();
cargarHexagramas();
