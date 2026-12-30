/* ==========================================================================
   Metrix · Laboratorio OCR y Cotejo — lógica de la página de pruebas
   Sin dependencias externas. Llama directamente a la API configurada.
   ========================================================================== */
'use strict';

/* ------------------------------- Constantes ------------------------------- */

const CONFIG_KEY = 'metrix.ocr.cfg.v1';
const THEME_KEY = 'metrix.ocr.theme.v1';
const LOCAL_API_URL = 'http://127.0.0.1:8099';
const VERCEL_API_URL = 'https://metrix-ocr-test.vercel.app';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_SELFIE_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
const MIN_SELFIES = 4;
const MAX_SELFIES = 12;
const DEFAULT_UMBRAL_ALTO = 85;
const DEFAULT_UMBRAL_MEDIO = 70;

/* Vercel Functions admite ~4.5 MB por solicitud. La pagina recomprime las imagenes
   en el navegador antes de enviarlas y procura quedar por debajo de este presupuesto. */
const PAYLOAD_BUDGET_BYTES = 4 * 1024 * 1024;
const PAYLOAD_HARD_LIMIT_BYTES = 4.45 * 1024 * 1024;
const API_TIMEOUT_MS = 90000;
const IMAGE_KIND_CONFIG = {
  documento: { maxSide: 1600, quality: 0.86, skipBytes: 350 * 1024, lowSide: 1400, lowQuality: 0.74 },
  selfie: { maxSide: 1280, quality: 0.82, skipBytes: 150 * 1024, lowSide: 1024, lowQuality: 0.68 },
};

const UPLOAD_RULES = {
  frente: { maxBytes: MAX_IMAGE_BYTES, maxMb: 10, label: 'frente de la credencial' },
  reverso: { maxBytes: MAX_IMAGE_BYTES, maxMb: 10, label: 'reverso de la credencial' },
  referencia: { maxBytes: MAX_IMAGE_BYTES, maxMb: 10, label: 'imagen de referencia' },
};

const CAMPOS_ORDEN = [
  'nombre',
  'apellido_paterno',
  'apellido_materno',
  'curp',
  'fecha_nacimiento',
  'sexo',
  'clave_elector',
  'anio_registro',
  'seccion',
  'domicilio',
  'vigencia',
  'emision',
];

const CAMPOS_LABELS = {
  nombre: 'Nombre(s)',
  apellido_paterno: 'Apellido paterno',
  apellido_materno: 'Apellido materno',
  curp: 'CURP',
  fecha_nacimiento: 'Fecha de nacimiento',
  sexo: 'Sexo',
  clave_elector: 'Clave de elector',
  anio_registro: 'Año de registro',
  seccion: 'Sección',
  domicilio: 'Domicilio',
  vigencia: 'Vigencia',
  emision: 'Emisión',
};

const CRED_ESTADO = {
  ok: { label: 'Lectura OK', tone: 'green' },
  ilegible: { label: 'Ilegible', tone: 'red' },
  reintentar_encuadre: { label: 'Reintentar encuadre', tone: 'amber' },
  reverso_no_reconocido: { label: 'Reverso no reconocido', tone: 'amber' },
};

const ENCUADRE_LABELS = {
  ok: 'Encuadre correcto',
  gira_telefono: 'Gira el teléfono',
  de_cabeza: 'Imagen de cabeza',
  inclinada: 'Imagen inclinada',
  muy_cerca: 'Demasiado cerca',
  muy_lejos: 'Demasiado lejos',
  fuera_de_encuadre: 'Fuera de encuadre',
  reflejo: 'Reflejo sobre la credencial',
  poca_luz: 'Poca luz',
  borrosa: 'Imagen borrosa',
};

const BLOQUEOS_LABELS = {
  menor_de_edad: 'La persona es menor de la edad mínima configurada.',
  credencial_no_vigente_dia_d: 'La credencial no está vigente en el Día D configurado.',
  curp_invalida: 'La CURP no pasó el formato o el dígito verificador.',
  fecha_nacimiento_invalida: 'La fecha de nacimiento no es válida.',
};

const ALERTAS_LABELS = {
  mrz_discrepancia: 'El frente y la MRZ del reverso no coinciden.',
  mrz_ilegible: 'No se pudo leer una MRZ válida en el reverso.',
  baja_confianza: 'Hay campos con confianza inferior al umbral.',
  sin_rostro_en_credencial: 'No se detectó rostro en el frente para el cotejo.',
};

const VALIDACIONES_LABELS = {
  curp_formato: 'Formato CURP',
  curp_digito_verificador: 'Dígito verificador CURP',
  curp_coherente_nombre: 'CURP coherente con nombre',
  curp_coherente_fecha: 'CURP coherente con fecha',
  curp_coherente_sexo: 'CURP coherente con sexo',
  fecha_nacimiento_valida: 'Fecha de nacimiento válida',
  mayor_de_edad: 'Mayor de edad',
  edad: 'Edad calculada',
  vigencia_formato: 'Formato de vigencia',
  vigencia_vigente_dia_d: 'Vigente en Día D',
  clave_elector_formato: 'Formato de clave de elector',
  clave_elector_coherente: 'Clave coherente con nombre/fecha',
  seccion_formato: 'Formato de sección',
  sexo_formato: 'Formato de sexo',
  anio_registro_formato: 'Formato de año de registro',
  domicilio_valido: 'Domicilio válido',
  nombre_valido: 'Nombre válido',
  apellido_paterno_valido: 'Apellido paterno válido',
  apellido_materno_valido: 'Apellido materno válido',
};

const MRZ_VALORES_LABELS = {
  nombre: 'Nombre',
  fecha_nacimiento: 'Fecha de nacimiento',
  sexo: 'Sexo',
  vigencia_hasta: 'Vigencia hasta',
  documento_id: 'Documento',
  nacionalidad: 'Nacionalidad',
};

const COTEJO_RESULT = {
  verificado: {
    label: 'Verificado',
    tone: 'green',
    title: 'Identidad verificada',
    desc: 'La prueba de vida y la similitud facial superaron los umbrales configurados.',
  },
  en_revision: {
    label: 'En revisión',
    tone: 'amber',
    title: 'Cotejo en revisión',
    desc: 'El resultado requiere revisión manual según la política configurada.',
  },
  impedir_alta: {
    label: 'Impedir alta',
    tone: 'red',
    title: 'Alta impedida',
    desc: 'La similitud facial quedó por debajo del umbral mínimo y la política impide el alta.',
  },
  repetir: {
    label: 'Repetir captura',
    tone: 'amber',
    title: 'Se requiere repetir la captura',
    desc: 'No se superó la prueba de vida o el rostro no es utilizable; no hay puntaje ni banda.',
  },
  omitido: {
    label: 'Omitido',
    tone: 'gray',
    title: 'Cotejo omitido',
    desc: 'El cotejo estaba desactivado (cotejo_activo=false); no se evaluó vida ni similitud.',
  },
};

const MOTIVOS_LABELS = {
  prueba_vida_no_superada: 'No se superó la prueba de vida activa. Repite el reto frente a la cámara.',
  rostro_no_detectado: 'No se detectó un rostro en la referencia o en la ráfaga de selfies.',
  rostro_no_unico: 'Se detectó más de una persona en algún frame de la ráfaga.',
  rostro_baja_calidad: 'El rostro detectado tiene baja calidad (tamaño, nitidez, luz o frontalidad).',
  desafio_invalido: 'El reto firmado no es válido, expiró, ya se usó o no coincide con el tipo solicitado.',
  desafio_requerido: 'El servicio exige un reto firmado para realizar el cotejo.',
  cotejo_inactivo: 'El cotejo está desactivado (cotejo_activo=false).',
  sin_rostro_en_credencial: 'No se encontró rostro en el frente de la credencial; el caso queda en revisión.',
};

const BANDA_LABELS = { alto: 'Alta', medio: 'Media', bajo: 'Baja' };
const BANDA_TONES = { alto: 'green', medio: 'amber', bajo: 'red' };

/* --------------------------------- Estado --------------------------------- */

const state = {
  uploads: { frente: null, reverso: null, referencia: null },
  selfies: [],
  challenge: null,
  challengeTimer: null,
  challengeLastSecs: null,
  camStream: null,
  burstActive: false,
  modal: { stream: null, target: null, lastFocus: null },
  healthBusy: false,
  results: { credencial: null, cotejo: null, verificacion: null },
};
const initialHTML = {};

/* --------------------------------- Errores -------------------------------- */

class ApiError extends Error {
  constructor(message, { status = 0, codigo = '', kind = 'http', hint = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.codigo = codigo;
    this.kind = kind;
    this.hint = hint;
  }
}

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function errorInfo(err) {
  if (err instanceof ValidationError) {
    return { title: 'Revisa los datos', message: err.message || 'Los datos no son válidos.' };
  }
  if (err instanceof ApiError) {
    if (err.kind === 'config') return { title: 'Configuración incompleta', message: err.message };
    if (err.kind === 'network') return { title: 'No se pudo conectar', message: err.message };
    if (err.kind === 'timeout') return { title: 'Tiempo de espera agotado', message: err.message };
    if (err.kind === 'validation') return { title: 'Revisa los datos', message: err.message };
    const codePart = err.codigo ? ` · ${err.codigo}` : '';
    return { title: `Error ${err.status || 'HTTP'}${codePart}`, message: err.message };
  }
  return {
    title: 'Error inesperado',
    message: err && err.message ? String(err.message) : 'Ocurrió un error inesperado.',
  };
}

function errorShort(err) {
  if (err instanceof ApiError) {
    if (err.kind === 'network') return 'Sin conexión';
    if (err.kind === 'timeout') return 'Tiempo agotado';
    if (err.kind === 'config') return 'Configuración';
    if (err.status) return `HTTP ${err.status}${err.codigo ? ' · ' + err.codigo : ''}`;
  }
  return 'Error';
}

function errorPayload(err) {
  if (err instanceof ApiError) {
    return { kind: err.kind, status: err.status || null, codigo: err.codigo || null, mensaje: err.message };
  }
  return { kind: 'unknown', mensaje: err && err.message ? String(err.message) : 'Error' };
}

/* -------------------------------- Utilidades ------------------------------- */

const $ = (id) => document.getElementById(id);
const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
}

function fmtBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtMs(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n)) return '—';
  return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`;
}

function fmtNum(value, digits = 4) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(digits) : '—';
}

function fmtBool(value) {
  if (value === true) return 'Sí';
  if (value === false) return 'No';
  return '—';
}

function campoLabel(key) {
  return CAMPOS_LABELS[key] || key;
}

function challengeTypeLabel(tipo) {
  if (tipo === 'parpadeo') return 'Parpadeo';
  if (tipo === 'giro_cabeza') return 'Giro de cabeza';
  return tipo ? String(tipo) : '—';
}

function bandaLabel(banda) {
  return BANDA_LABELS[banda] || (banda ? String(banda) : '—');
}

function pill(text, tone = 'gray', extra = '') {
  return `<span class="pill pill-${tone}${extra ? ' ' + extra : ''}">${esc(text)}</span>`;
}

function metaItem(label, value, mono = false) {
  return `<div class="meta-item"><span>${esc(label)}</span><strong class="${mono ? 'mono' : ''}">${esc(value ?? '—')}</strong></div>`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ----------------------------- Alertas y toast ---------------------------- */

function toast(message, duration = 2800) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => el.classList.add('hidden'), duration);
}

function alertHtml(kind, title, lines = [], { dismissible = false } = {}) {
  const cleanLines = (Array.isArray(lines) ? lines : [lines]).filter((l) => l !== null && l !== undefined && l !== '');
  const body = cleanLines.map((line) => `<div>${esc(line)}</div>`).join('');
  const close = dismissible
    ? '<button type="button" class="alert-close" data-dismiss-alert aria-label="Cerrar aviso">✕</button>'
    : '';
  return `<div class="alert alert-${kind}" role="${kind === 'error' ? 'alert' : 'status'}">` +
    `<div class="alert-body">${title ? `<strong>${esc(title)}</strong>` : ''}${body}</div>${close}</div>`;
}

function setAlert(container, kind, title, messageOrLines) {
  if (!container) return;
  let lines;
  if (Array.isArray(messageOrLines)) lines = messageOrLines;
  else if (messageOrLines === null || messageOrLines === undefined) lines = [];
  else lines = String(messageOrLines).split('\n');
  container.innerHTML = alertHtml(kind, title, lines, { dismissible: true });
}

function clearAlert(container) {
  if (container) container.innerHTML = '';
}

function showError(container, err) {
  const info = errorInfo(err);
  setAlert(container, 'error', info.title, info.message);
}

function rawDetails(data, title = 'Respuesta JSON completa', open = false) {
  return `<details class="raw"${open ? ' open' : ''}>` +
    `<summary>${esc(title)}</summary>` +
    `<div class="raw-tools"><button type="button" class="btn btn-ghost btn-sm" data-copy-json>Copiar JSON</button></div>` +
    `<pre>${esc(JSON.stringify(data, null, 2))}</pre>` +
    `</details>`;
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (_) {
      /* fallback abajo */
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    ta.remove();
  }
  if (!ok) throw new Error('No se pudo copiar');
}

/* --------------------- Preparación de imágenes para envío ------------------ */

async function loadImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch (_) {
      /* fallback con <img> */
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo decodificar la imagen.'));
    };
    img.src = url;
  });
}

function canvasToJpegBlob(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

async function optimizeImageFile(file, kind, { low = false } = {}) {
  const cfg = IMAGE_KIND_CONFIG[kind] || IMAGE_KIND_CONFIG.documento;
  if (!low && file.type === 'image/jpeg' && file.size <= cfg.skipBytes) return file;

  let source;
  try {
    source = await loadImageSource(file);
  } catch (_) {
    return file;
  }
  const sw = source.width || source.naturalWidth || 0;
  const sh = source.height || source.naturalHeight || 0;
  if (!sw || !sh) {
    if (typeof source.close === 'function') source.close();
    return file;
  }

  const maxSide = low ? cfg.lowSide : cfg.maxSide;
  const quality = low ? cfg.lowQuality : cfg.quality;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  if (!low && scale === 1 && file.size <= cfg.skipBytes) {
    if (typeof source.close === 'function') source.close();
    return file;
  }

  let blob = null;
  try {
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    // Fondo blanco para PNG/WebP con transparencia antes de convertir a JPEG.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    blob = await canvasToJpegBlob(canvas, quality);
  } finally {
    if (typeof source.close === 'function') source.close();
  }
  if (!blob) return file;
  if (!low && blob.size >= file.size && file.size <= cfg.skipBytes * 2) return file;
  const baseName = (file.name || 'imagen').replace(/\.[^.]+$/, '') || 'imagen';
  return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
}

async function prepareFilesForRequest(entries) {
  const firstPass = await Promise.all(entries.map(async (entry) => ({
    ...entry,
    file: await optimizeImageFile(entry.file, entry.kind, { low: false }),
  })));
  const totalSize = (items) => items.reduce((sum, item) => sum + item.file.size, 0);
  let prepared = firstPass;

  if (totalSize(prepared) > PAYLOAD_BUDGET_BYTES) {
    prepared = await Promise.all(entries.map(async (entry) => ({
      ...entry,
      file: await optimizeImageFile(entry.file, entry.kind, { low: true }),
    })));
  }
  const total = totalSize(prepared);
  if (total > PAYLOAD_HARD_LIMIT_BYTES) {
    throw new ValidationError(
      `El conjunto de imágenes pesa ${fmtBytes(total)} y el servicio en Vercel admite ~4.5 MB por solicitud. ` +
      'Reduce el número de selfies o usa imágenes más ligeras.'
    );
  }
  return prepared;
}

/* ------------------------------- API cliente ------------------------------- */

function normalizeBaseUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new ValidationError('Ingresa la URL base de la API.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(s);
    s = (isLocal ? 'http://' : 'https://') + s;
  }
  let url;
  try {
    url = new URL(s);
  } catch (_) {
    throw new ValidationError('La URL de la API no es válida.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ValidationError('La URL debe usar http:// o https://.');
  }
  if (url.username || url.password) {
    throw new ValidationError('No incluyas usuario ni contraseña en la URL de la API.');
  }
  url.hash = '';
  url.search = '';
  return url.href.replace(/\/+$/, '');
}

function currentApiBase() {
  const raw = $('cfgUrl').value.trim();
  if (!raw) throw new ApiError('Configura la URL base de la API en la pestaña Ajustes.', { kind: 'config' });
  try {
    return normalizeBaseUrl(raw);
  } catch (e) {
    throw new ApiError(e.message, { kind: 'config' });
  }
}

async function apiFetch(path, { method = 'GET', body = null, json = null, auth = true, timeoutMs = 60000, base = null } = {}) {
  const apiBase = base || currentApiBase();
  const apiKey = $('cfgKey').value.trim();
  const headers = { Accept: 'application/json' };
  if (auth && apiKey) headers['X-API-Key'] = apiKey;

  let payload = body;
  if (json !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(json);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(apiBase + path, {
      method,
      headers,
      body: payload,
      signal: controller.signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new ApiError('El servicio tardó demasiado en responder. Puedes reintentar.', { kind: 'timeout' });
    }
    const pageOrigin = location.origin && location.origin !== 'null' ? location.origin : 'de esta página (file://)';
    let message = `No se pudo conectar con ${apiBase}. Verifica que el servicio esté encendido, que la URL sea correcta y que CORS permita el origen ${pageOrigin}.`;
    if (location.protocol === 'https:' && /^http:\/\//i.test(apiBase)) {
      message += ' Esta página está en HTTPS y la API en HTTP: el navegador bloquea la petición por contenido mixto.';
    }
    message += ' Configura OCR_CORS_ORIGINS en el servicio y reinícialo.';
    throw new ApiError(message, { kind: 'network' });
  } finally {
    clearTimeout(timer);
  }

  let text = '';
  try {
    text = await res.text();
  } catch (_) {
    text = '';
  }

  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = null;
    }
  }

  if (!res.ok) {
    const codigo = data && typeof data === 'object' && data.codigo ? String(data.codigo) : '';
    const mensaje = data && typeof data === 'object' && data.mensaje ? String(data.mensaje) : '';
    let message = mensaje || `El servicio respondió HTTP ${res.status}${text && !data ? ': ' + text.slice(0, 240) : ''}`;
    if (res.status === 401) {
      message += '\nRevisa la cabecera X-API-Key en Ajustes.';
    } else if (res.status === 503 && codigo === 'servicio_ocupado') {
      message += '\nEl servicio está saturado; reintenta en unos segundos.';
    } else if (res.status === 504) {
      message += '\nEl servicio agotó su tiempo interno de procesamiento; puedes reintentar.';
    }
    throw new ApiError(message, { status: res.status, codigo, kind: 'http' });
  }

  if (data === null) {
    if (!text) return null;
    throw new ApiError('El servicio devolvió una respuesta que no es JSON válido.', { status: res.status, kind: 'http' });
  }
  return data;
}

async function withBusy(btn, spinner, task) {
  if (btn && btn.disabled) return undefined;
  if (btn) btn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');
  try {
    return await task();
  } finally {
    if (spinner) spinner.classList.add('hidden');
    if (btn) btn.disabled = false;
  }
}

/* --------------------------------- Tema ----------------------------------- */

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  const btn = $('themeToggle');
  if (btn) {
    const label = next === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch (_) {
    saved = null;
  }
  applyTheme(saved === 'dark' ? 'dark' : 'light');
  $('themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (_) {
      /* almacenamiento no disponible */
    }
  });
}

/* -------------------------------- Pestañas -------------------------------- */

const TAB_NAMES = ['credencial', 'cotejo', 'verificacion', 'ajustes'];

function activateTab(name) {
  const target = TAB_NAMES.includes(name) ? name : 'credencial';
  qsa('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === target;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
  });
  TAB_NAMES.forEach((tab) => {
    const panel = $('tab-' + tab);
    if (panel) panel.classList.toggle('hidden', tab !== target);
  });
  if (target !== 'cotejo' && state.camStream && !state.burstActive) stopSelfieCamera();
  try {
    history.replaceState(null, '', '#' + target);
  } catch (_) {
    /* file:// u otro contexto sin history */
  }
  if (target === 'verificacion') updateCompositeSummary();
}

function initTabs() {
  const buttons = qsa('.tab-btn');
  buttons.forEach((btn, index) => {
    btn.tabIndex = btn.classList.contains('is-active') ? 0 : -1;
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
    btn.addEventListener('keydown', (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % buttons.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = buttons.length - 1;
      if (nextIndex !== null) {
        event.preventDefault();
        buttons[nextIndex].focus();
        activateTab(buttons[nextIndex].dataset.tab);
      }
    });
  });

  const initialTab = location.hash.replace('#', '');
  activateTab(TAB_NAMES.includes(initialTab) ? initialTab : 'credencial');
}

/* --------------------------------- Ajustes -------------------------------- */

function loadConfig() {
  let cfg = null;
  try {
    cfg = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
  } catch (_) {
    cfg = null;
  }
  let apiUrl = cfg && typeof cfg.apiUrl === 'string' ? cfg.apiUrl : '';
  let apiKey = cfg && typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
  if (!cfg) {
    const isLocalPage = location.protocol === 'file:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    apiUrl = isLocalPage ? LOCAL_API_URL : VERCEL_API_URL;
  }
  $('cfgUrl').value = apiUrl;
  $('cfgKey').value = apiKey;
}

function saveConfigToStorage() {
  const apiUrl = normalizeBaseUrl($('cfgUrl').value);
  const apiKey = $('cfgKey').value.trim();
  $('cfgUrl').value = apiUrl;
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ apiUrl, apiKey }));
  } catch (_) {
    toast('No se pudo guardar en este navegador; la configuración solo durará esta sesión.');
  }
  return { apiUrl, apiKey };
}

function updateStatus(cls, text, title) {
  const pillEl = $('statusPill');
  if (!pillEl) return;
  pillEl.classList.remove('status-idle', 'status-ok', 'status-err', 'status-busy');
  pillEl.classList.add(cls);
  $('statusText').textContent = text;
  pillEl.title = title || text;
}

async function timedApi(path, opts = {}) {
  const t0 = performance.now();
  try {
    const data = await apiFetch(path, { auth: false, timeoutMs: 10000, ...opts });
    return { ok: true, data, ms: Math.max(0, Math.round(performance.now() - t0)) };
  } catch (error) {
    return { ok: false, error, ms: Math.max(0, Math.round(performance.now() - t0)) };
  }
}

function engineItem(label, value) {
  return `<div class="engine-item"><span>${esc(label)}</span><strong>${esc(value ?? '—')}</strong></div>`;
}

function renderConnectionResult({ base, health, ready, mixed }) {
  const connResult = $('connResult');
  if (!connResult) return;
  const parts = [];

  if (mixed) {
    parts.push(alertHtml('warn', 'Contenido mixto (HTTPS → HTTP)', [
      'Esta página está en HTTPS y la API configurada usa HTTP. El navegador bloqueará las peticiones; para GitHub Pages publica la API detrás de HTTPS.',
    ]));
  }

  if (health.ok && ready.ok) {
    const version = ready.data?.version || health.data?.version || '—';
    parts.push(alertHtml('ok', 'Servicio en línea y listo', [
      `${base} · versión ${version} · /health ${health.ms} ms · /ready ${ready.ms} ms`,
    ]));
  } else if (health.ok) {
    const info = errorInfo(ready.error);
    parts.push(alertHtml('warn', 'El proceso responde, pero el servicio no está listo', [
      `/ready: ${info.title} — ${info.message}`,
    ]));
  } else {
    const info = errorInfo(health.error);
    parts.push(alertHtml('error', 'No se pudo contactar el servicio', [info.message]));
  }

  const motores = (ready.ok && ready.data?.motores) || (health.ok && health.data?.motores) || {};
  const items = [
    engineItem('Versión', health.data?.version || ready.data?.version || '—'),
    engineItem('/health', health.ok ? `HTTP 200 · ${health.ms} ms` : `${errorShort(health.error)} · ${health.ms} ms`),
    engineItem('/ready', ready.ok ? `HTTP 200 · ${ready.ms} ms` : `${errorShort(ready.error)} · ${ready.ms} ms`),
  ];
  Object.entries(motores).forEach(([key, value]) => items.push(engineItem(key, value)));
  parts.push(`<div class="engine-grid">${items.join('')}</div>`);

  const rawPayload = {
    health: health.ok
      ? { status: 200, ms: health.ms, body: health.data }
      : { status: health.error?.status || null, ms: health.ms, error: errorPayload(health.error) },
    ready: ready.ok
      ? { status: 200, ms: ready.ms, body: ready.data }
      : { status: ready.error?.status || null, ms: ready.ms, error: errorPayload(ready.error) },
  };
  parts.push(rawDetails(rawPayload, 'Respuesta JSON de /health y /ready'));
  parts.push(
    `<div class="actions-row wrap">` +
      `<a class="btn btn-secondary btn-sm" href="${esc(base)}/docs" target="_blank" rel="noopener noreferrer">Abrir Swagger UI (/docs)</a>` +
      `<span class="hint">/health y /ready no requieren API key; la clave se valida en los endpoints /v1.</span>` +
    `</div>`
  );

  connResult.innerHTML = parts.join('');
}

async function checkConnection() {
  if (state.healthBusy) return;
  const connError = $('connError');
  const connResult = $('connResult');
  let base;
  try {
    base = normalizeBaseUrl($('cfgUrl').value);
  } catch (e) {
    updateStatus('status-idle', 'Configura la API', 'Configura la URL en Ajustes');
    showError(connError, e);
    connResult.innerHTML = '';
    return;
  }

  state.healthBusy = true;
  $('btnProbarConexion').disabled = true;
  $('spinnerConn').classList.remove('hidden');
  clearAlert(connError);
  updateStatus('status-busy', 'Comprobando…', base);

  try {
    const [health, ready] = await Promise.all([
      timedApi('/health', { base, timeoutMs: 10000 }),
      timedApi('/ready', { base, timeoutMs: 10000 }),
    ]);
    const mixed = location.protocol === 'https:' && /^http:\/\//i.test(base);

    if (health.ok && ready.ok) {
      updateStatus('status-ok', 'Servicio listo', `${base} · ${new Date().toLocaleTimeString()}`);
    } else if (health.ok) {
      updateStatus('status-busy', 'Servicio no listo', `${base} · /ready no está listo`);
    } else {
      updateStatus('status-err', 'Sin conexión', `${base} · ${new Date().toLocaleTimeString()}`);
    }
    renderConnectionResult({ base, health, ready, mixed });
  } finally {
    state.healthBusy = false;
    $('btnProbarConexion').disabled = false;
    $('spinnerConn').classList.add('hidden');
  }
}

function initSettings() {
  $('btnToggleKey').addEventListener('click', () => {
    const input = $('cfgKey');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    $('btnToggleKey').textContent = show ? 'Ocultar' : 'Mostrar';
  });

  $('btnGuardarCfg').addEventListener('click', () => {
    const connError = $('connError');
    try {
      const cfg = saveConfigToStorage();
      setAlert(connError, 'ok', 'Configuración guardada', [
        `URL base: ${cfg.apiUrl}`,
        cfg.apiKey
          ? 'X-API-Key guardada solo en este navegador.'
          : 'Sin X-API-Key (solo funciona si el servicio no la exige, p. ej. OCR_ENV=dev).',
      ]);
      updateStatus('status-idle', 'Sin comprobar', 'Configuración actualizada');
      toast('Configuración guardada');
    } catch (e) {
      showError(connError, e);
    }
  });

  $('btnProbarConexion').addEventListener('click', async () => {
    try {
      saveConfigToStorage();
    } catch (e) {
      $('connResult').innerHTML = '';
      showError($('connError'), e);
      updateStatus('status-idle', 'Configura la API', 'Revisa la URL');
      return;
    }
    await checkConnection();
  });

  ['cfgUrl', 'cfgKey'].forEach((id) => {
    $(id).addEventListener('input', () => {
      updateStatus('status-idle', 'Sin comprobar', 'Configuración modificada; pulsa Probar conexión');
    });
  });

  $('statusPill').addEventListener('click', async () => {
    if (state.healthBusy) return;
    const onSettings = !$('tab-ajustes').classList.contains('hidden');
    if (!onSettings) activateTab('ajustes');
    await checkConnection();
  });
}

/* ------------------------------ Subida de imágenes ------------------------- */

function isSupportedImage(file) {
  const type = (file.type || '').toLowerCase();
  if (['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type)) return true;
  if (!type || type === 'application/octet-stream') {
    return /\.(jpe?g|png|webp)$/i.test(file.name || '');
  }
  return false;
}

function uploadRoot(name) {
  return document.querySelector(`.upload[data-upload="${name}"]`);
}

function setUploadError(name, message) {
  const root = uploadRoot(name);
  if (!root) return;
  const el = root.querySelector('.field-error');
  if (!el) return;
  el.textContent = message || '';
  el.classList.toggle('hidden', !message);
}

function updateUploadUI(name) {
  const root = uploadRoot(name);
  if (!root) return;
  const item = state.uploads[name];
  const empty = root.querySelector('.dz-empty');
  const filled = root.querySelector('.dz-filled');
  const img = filled.querySelector('img');
  const nameEl = filled.querySelector('.dz-name');
  const detailEl = filled.querySelector('.dz-detail');
  const clearBtn = root.querySelector('[data-act="clear"]');
  const pickBtn = root.querySelector('[data-act="pick"]');

  if (item) {
    empty.classList.add('hidden');
    filled.classList.remove('hidden');
    if (img.getAttribute('src') !== item.url) img.src = item.url;
    nameEl.textContent = item.name;
    detailEl.textContent = `${fmtBytes(item.size)} · ${item.file.type ? item.file.type.replace('image/', '').toUpperCase() : 'IMAGEN'}`;
    clearBtn.classList.remove('hidden');
    pickBtn.textContent = 'Cambiar archivo';
  } else {
    empty.classList.remove('hidden');
    filled.classList.add('hidden');
    img.removeAttribute('src');
    nameEl.textContent = '';
    detailEl.textContent = '';
    clearBtn.classList.add('hidden');
    pickBtn.textContent = 'Elegir archivo';
    setUploadError(name, '');
  }
}

function setUpload(name, file) {
  const rules = UPLOAD_RULES[name];
  if (!rules || !file) return false;
  if (!isSupportedImage(file)) {
    setUploadError(name, 'Formato no compatible. Usa JPEG, PNG o WebP.');
    return false;
  }
  if (file.size === 0) {
    setUploadError(name, 'El archivo está vacío.');
    return false;
  }
  if (file.size > rules.maxBytes) {
    setUploadError(name, `La imagen excede ${rules.maxMb} MB (${fmtBytes(file.size)}).`);
    return false;
  }
  const prev = state.uploads[name];
  if (prev && prev.url) URL.revokeObjectURL(prev.url);
  const url = URL.createObjectURL(file);
  state.uploads[name] = {
    file,
    url,
    name: file.name || `captura_${name}.jpg`,
    size: file.size,
  };
  setUploadError(name, '');
  updateUploadUI(name);
  if (name === 'reverso' && $('lectLados').value !== 'frente_y_reverso') {
    $('lectLados').value = 'frente_y_reverso';
    toast('Reverso cargado: se activó «Frente y reverso».');
  }
  updateCompositeSummary();
  return true;
}

function clearUpload(name) {
  const prev = state.uploads[name];
  if (prev && prev.url) URL.revokeObjectURL(prev.url);
  state.uploads[name] = null;
  updateUploadUI(name);
  updateCompositeSummary();
}

function initUploads() {
  qsa('.upload[data-upload]').forEach((root) => {
    const name = root.dataset.upload;
    const input = root.querySelector('input[type="file"]');
    const drop = root.querySelector('[data-drop]');
    const pick = root.querySelector('[data-act="pick"]');
    const camera = root.querySelector('[data-act="camera"]');
    const clear = root.querySelector('[data-act="clear"]');

    pick.addEventListener('click', (event) => {
      event.stopPropagation();
      input.click();
    });
    clear.addEventListener('click', (event) => {
      event.stopPropagation();
      clearUpload(name);
    });
    camera.addEventListener('click', (event) => {
      event.stopPropagation();
      openCameraModal(name);
    });
    input.addEventListener('click', (event) => event.stopPropagation());
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (file) setUpload(name, file);
      input.value = '';
    });

    drop.addEventListener('click', (event) => {
      if (event.target === input) return;
      input.click();
    });
    drop.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        input.click();
      }
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      drop.addEventListener(evt, (event) => {
        event.preventDefault();
        event.stopPropagation();
        drop.classList.add('is-dragover');
      });
    });
    ['dragleave', 'dragend'].forEach((evt) => {
      drop.addEventListener(evt, (event) => {
        event.preventDefault();
        drop.classList.remove('is-dragover');
      });
    });
    drop.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      drop.classList.remove('is-dragover');
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) setUpload(name, file);
    });
  });

  window.addEventListener('dragover', (event) => {
    if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files')) {
      event.preventDefault();
    }
  });
  window.addEventListener('drop', (event) => {
    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length) {
      event.preventDefault();
    }
  });
}

/* ----------------------------- Cámara (modal) ------------------------------ */

function cameraErrorMessage(err) {
  const name = (err && err.name) || '';
  if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(name)) {
    return 'Permiso de cámara denegado. Habilita la cámara para este sitio en el navegador y vuelve a intentarlo.';
  }
  if (['NotFoundError', 'DevicesNotFoundError'].includes(name)) {
    return 'No se encontró ninguna cámara disponible en este dispositivo.';
  }
  if (['NotReadableError', 'TrackStartError'].includes(name)) {
    return 'La cámara está en uso por otra aplicación o no se puede leer. Cierra la otra app e inténtalo de nuevo.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'La cámara no admite la configuración solicitada.';
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'La cámara requiere un contexto seguro (HTTPS o localhost) y un navegador compatible. Puedes subir una imagen desde archivos.';
  }
  return 'No se pudo abrir la cámara. Revisa los permisos del navegador o sube la imagen desde archivos.';
}

function stopModalStream() {
  const video = $('cameraVideo');
  if (state.modal.stream) {
    state.modal.stream.getTracks().forEach((track) => track.stop());
    state.modal.stream = null;
  }
  if (video) {
    video.onloadedmetadata = null;
    video.onplaying = null;
    if (video.srcObject) video.srcObject = null;
  }
}

function closeCameraModal() {
  const modal = $('cameraModal');
  const target = state.modal.target;
  state.modal.target = null;
  stopModalStream();
  $('btnCapturePhoto').disabled = true;
  clearAlert($('cameraError'));
  modal.classList.add('hidden');
  document.body.style.overflow = '';
  const last = state.modal.lastFocus;
  state.modal.lastFocus = null;
  if (target && uploadRoot(target)) {
    const pickBtn = uploadRoot(target).querySelector('[data-act="pick"]');
    if (pickBtn && typeof pickBtn.focus === 'function') pickBtn.focus();
  } else if (last && typeof last.focus === 'function' && document.body.contains(last)) {
    last.focus();
  }
}

async function startModalCamera() {
  const video = $('cameraVideo');
  const target = state.modal.target;
  const isUser = target === 'referencia';
  clearAlert($('cameraError'));
  stopModalStream();
  $('btnCapturePhoto').disabled = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setAlert($('cameraError'), 'error', 'Cámara no disponible', cameraErrorMessage({}));
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: isUser ? 'user' : 'environment' },
        width: { ideal: 1600 },
        height: { ideal: 1200 },
      },
    });
    if (state.modal.target === null) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    state.modal.stream = stream;
    video.srcObject = stream;
    const enable = () => {
      if (state.modal.target !== null) $('btnCapturePhoto').disabled = false;
    };
    if (video.readyState >= 2) enable();
    video.onloadedmetadata = enable;
    video.onplaying = enable;
    try {
      await video.play();
    } catch (_) {
      /* autoplay/permiso: el video puede reproducirse al recibir datos */
    }
  } catch (err) {
    if (state.modal.target === null) return;
    setAlert($('cameraError'), 'error', 'No se pudo abrir la cámara', cameraErrorMessage(err));
    $('btnCapturePhoto').disabled = true;
  }
}

function openCameraModal(target) {
  if (!UPLOAD_RULES[target]) return;
  const modal = $('cameraModal');
  if (!modal.classList.contains('hidden')) closeCameraModal();
  state.modal.target = target;
  state.modal.lastFocus = document.activeElement;

  const isPortrait = target === 'referencia';
  const titles = {
    frente: ['Capturar frente de la credencial', 'Alinea la credencial dentro del recuadro, con buena luz y sin reflejos.'],
    reverso: ['Capturar reverso de la credencial', 'Alinea el reverso dentro del recuadro; la MRZ debe verse completa y legible.'],
    referencia: ['Tomar foto de referencia', 'Coloca tu rostro dentro del óvalo, con buena luz y sin lentes oscuros.'],
  };
  const [title, subtitle] = titles[target] || ['Tomar foto', 'Alinea el sujeto dentro del recuadro y captura.'];
  $('cameraTitle').textContent = title;
  $('cameraSubtitle').textContent = subtitle;
  $('cameraGuide').classList.toggle('is-portrait', isPortrait);
  const videoWrap = modal.querySelector('.modal-video-wrap');
  if (videoWrap) videoWrap.classList.toggle('is-user', isPortrait);
  clearAlert($('cameraError'));
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  $('btnCloseCamera').focus();
  startModalCamera();
}

function initCameraModal() {
  $('btnCloseCamera').addEventListener('click', closeCameraModal);
  $('btnCancelCamera').addEventListener('click', closeCameraModal);
  $('cameraModal').addEventListener('click', (event) => {
    if (event.target && event.target.matches && event.target.matches('[data-close-camera]')) {
      closeCameraModal();
    }
  });
  $('btnCapturePhoto').addEventListener('click', async () => {
    const target = state.modal.target;
    const video = $('cameraVideo');
    if (!target) return;
    if (!video.videoWidth || !video.videoHeight) {
      setAlert($('cameraError'), 'error', 'La cámara aún no está lista', 'Espera un momento e inténtalo de nuevo.');
      return;
    }
    const maxSide = 2000;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setAlert($('cameraError'), 'error', 'No se pudo capturar', 'El navegador no permite dibujar el video en un canvas.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) {
      setAlert($('cameraError'), 'error', 'No se pudo capturar', 'Inténtalo de nuevo.');
      return;
    }
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const file = new File([blob], `captura_${target}_${stamp}.jpg`, { type: 'image/jpeg' });
    closeCameraModal();
    if (setUpload(target, file)) {
      toast(`Foto lista: ${UPLOAD_RULES[target].label}.`);
    }
  });
}

/* ------------------------------- Credencial ------------------------------- */

function buildLecturaParams() {
  const lados = $('lectLados').value === 'frente_y_reverso' ? 'frente_y_reverso' : 'frente';
  const params = { lados };

  const umbralRaw = $('lectUmbral').value.trim();
  const umbral = Number(umbralRaw);
  if (umbralRaw === '' || !Number.isFinite(umbral) || umbral < 0 || umbral > 1) {
    throw new ValidationError('El umbral de confianza debe ser un número entre 0 y 1.');
  }
  params.umbral_confianza = umbral;

  const fechaRef = $('lectFechaRef').value.trim();
  if (fechaRef) params.fecha_referencia = fechaRef;

  const diaD = $('lectDiaD').value.trim();
  if (diaD) params.dia_d = diaD;

  const edadRaw = $('lectEdadMin').value.trim();
  if (edadRaw !== '') {
    if (!/^\d+$/.test(edadRaw)) {
      throw new ValidationError('La edad mínima debe ser un número entero entre 0 y 120.');
    }
    const edad = Number(edadRaw);
    if (edad < 0 || edad > 120) {
      throw new ValidationError('La edad mínima debe estar entre 0 y 120.');
    }
    params.edad_minima = edad;
  }
  return params;
}

function resetLecturaParams() {
  $('lectLados').value = 'frente';
  $('lectUmbral').value = '0.85';
  $('lectUmbralOut').textContent = '0.85';
  $('lectFechaRef').value = '';
  $('lectDiaD').value = '2027-06-06';
  $('lectEdadMin').value = '18';
  clearAlert($('lecturaError'));
  updateCompositeSummary();
}

function renderResult(containerId, html) {
  const container = $(containerId);
  if (!container) return;
  container.classList.remove('result-empty');
  container.innerHTML = html;
}

function resetResult(containerId) {
  const container = $(containerId);
  if (!container) return;
  container.classList.add('result-empty');
  container.innerHTML = initialHTML[containerId] || '';
}

function maybeScrollResult(containerId) {
  const container = $(containerId);
  if (!container) return;
  if (window.matchMedia && window.matchMedia('(max-width: 1080px)').matches) {
    const card = container.closest('.result-card') || container;
    setTimeout(() => {
      try {
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (_) {
        /* navegadores sin scrollIntoView options */
      }
    }, 120);
  }
}

function mrzAlterno(key, cruce) {
  if (!cruce || !cruce.valores_mrz || typeof cruce.valores_mrz !== 'object') return '';
  const vals = cruce.valores_mrz;
  if (key === 'nombre' || key === 'apellido_paterno' || key === 'apellido_materno') return vals.nombre || '';
  if (key === 'fecha_nacimiento') return vals.fecha_nacimiento || '';
  if (key === 'sexo') return vals.sexo || '';
  if (key === 'vigencia') return vals.vigencia_hasta || '';
  return '';
}

function cruceMrzPanel(data) {
  const mrz = data.cruce_mrz || {};
  let body = '';

  if (!mrz.presente) {
    if (data.estado === 'reverso_no_reconocido') {
      body = '<p class="hint">No se reconoció una MRZ legible en el reverso. Revisa la imagen del reverso o prueba con <code>lados=frente</code>.</p>';
    } else {
      body = '<p class="hint">Sin cruce MRZ. Carga el reverso y elige <code>lados=frente_y_reverso</code> para validar la MRZ contra los datos del frente.</p>';
    }
  } else if (!mrz.mrz_valida) {
    const errs = data.detalle && Array.isArray(data.detalle.mrz_errores) ? data.detalle.mrz_errores : [];
    body = '<div class="val-grid">' +
      '<div class="val-item"><span>MRZ detectada</span><span class="v-mark v-true" aria-label="Sí">✓</span></div>' +
      '<div class="val-item"><span>MRZ válida</span><span class="v-mark v-false" aria-label="No">✕</span></div>' +
      '</div>' +
      (errs.length
        ? `<p class="hint" style="margin-top:6px">Errores: ${esc(errs.join(', '))}</p>`
        : '<p class="hint" style="margin-top:6px">La MRZ del reverso no pasó los dígitos de control.</p>');
  } else {
    const items = [
      ['coincide_nombre', 'Nombre'],
      ['coincide_fecha_nacimiento', 'Fecha de nacimiento'],
      ['coincide_sexo', 'Sexo'],
      ['coincide_vigencia', 'Vigencia'],
    ].map(([key, label]) => {
      const value = mrz[key];
      if (value === true) return `<div class="cruce-item" title="${esc(key)}"><span>${esc(label)}</span><span class="badge badge-green">Coincide</span></div>`;
      if (value === false) return `<div class="cruce-item" title="${esc(key)}"><span>${esc(label)}</span><span class="badge badge-red">Discrepa</span></div>`;
      return `<div class="cruce-item" title="${esc(key)}"><span>${esc(label)}</span><span class="badge">No verificable</span></div>`;
    }).join('');

    const disc = Array.isArray(mrz.discrepancias) ? mrz.discrepancias : [];
    const chips = disc.length
      ? disc.map((d) => `<span class="chip chip-bad">Discrepancia: ${esc(d)}</span>`).join('')
      : '<span class="chip chip-ok">Sin discrepancias</span>';
    const vals = mrz.valores_mrz && typeof mrz.valores_mrz === 'object' ? mrz.valores_mrz : {};
    const valKeys = Object.keys(vals);
    const valsHtml = valKeys.length
      ? `<div class="mrz-values">${valKeys.map((k) => `<div><span>${esc(MRZ_VALORES_LABELS[k] || k)}</span><strong>${esc(vals[k])}</strong></div>`).join('')}</div>`
      : '';

    body = `<div class="cruce-list">${items}</div>` +
      `<div class="chips" style="margin-top:8px">${chips}<span class="chip chip-ok">MRZ válida</span></div>` +
      valsHtml;
  }

  let badge = '<span class="badge">Sin MRZ</span>';
  if (mrz.presente && mrz.mrz_valida) badge = '<span class="badge badge-green">MRZ válida</span>';
  else if (mrz.presente) badge = '<span class="badge badge-amber">MRZ inválida</span>';

  return `<div class="panel"><h4><span>Cruce frente ↔ MRZ</span>${badge}</h4>${body}</div>`;
}

function credencialBodyHTML(data) {
  const estado = CRED_ESTADO[data.estado] || { label: data.estado || '—', tone: 'gray' };
  const enc = data.encuadre || {};
  const encLabel = ENCUADRE_LABELS[enc.codigo] || enc.codigo || '—';
  const encMsg = enc.mensaje || encLabel;
  const bloqueos = Array.isArray(data.bloqueos) ? data.bloqueos : [];
  const alertas = Array.isArray(data.alertas) ? data.alertas : [];
  const faltantes = Array.isArray(data.campos_faltantes) ? data.campos_faltantes : [];
  const pct = Math.max(0, Math.min(100, Math.round((Number(data.progreso) || 0) * 100)));
  const progCls = pct >= 100 ? 'is-ok' : pct >= 60 ? 'is-warn' : 'is-bad';

  let html = '';

  html += `<div class="result-top">
    <div class="result-top-main">
      <div class="status-line">
        ${pill(estado.label, estado.tone)}
        ${data.requiere_completar_manual ? pill('Completar manual', 'amber') : pill('Campos completos', 'green')}
        ${bloqueos.length ? pill(`${bloqueos.length} bloqueo${bloqueos.length === 1 ? '' : 's'}`, 'red') : ''}
        ${alertas.length ? pill(`${alertas.length} alerta${alertas.length === 1 ? '' : 's'}`, 'amber') : ''}
      </div>
      <div class="result-title">${esc(encMsg)}</div>
    </div>
    <div class="progress" role="group" aria-label="Progreso de lectura">
      <div class="progress-head"><span>Progreso de lectura</span><strong>${pct}%</strong></div>
      <div class="progress-track"><div class="progress-fill ${progCls}" style="width:${pct}%"></div></div>
    </div>
  </div>`;

  const motor = data.motor || {};
  const params = data.parametros_efectivos || {};
  const meta = [];
  if (data.lectura_id) meta.push(metaItem('Lectura ID', data.lectura_id, true));
  meta.push(metaItem('Duración', fmtMs(data.duracion_ms)));
  meta.push(metaItem('Motor OCR', `${motor.ocr || '—'}${motor.version ? ' · v' + motor.version : ''}`));
  meta.push(metaItem('Encuadre', `${encLabel}${enc.codigo ? ' (' + enc.codigo + ')' : ''}`));
  if (params.lados) meta.push(metaItem('Lados', params.lados));
  if (params.umbral_confianza !== undefined && params.umbral_confianza !== null) meta.push(metaItem('Umbral', fmtNum(params.umbral_confianza, 2)));
  if (params.dia_d) meta.push(metaItem('Día D', params.dia_d));
  if (params.fecha_referencia) meta.push(metaItem('Fecha ref.', params.fecha_referencia));
  if (params.edad_minima !== undefined && params.edad_minima !== null) meta.push(metaItem('Edad mínima', String(params.edad_minima)));
  if (data.detalle && data.detalle.confianza_lectura !== undefined) meta.push(metaItem('Confianza lectura', fmtNum(data.detalle.confianza_lectura, 3)));
  html += `<div class="meta-grid">${meta.join('')}</div>`;

  const alertBlocks = [];
  if (enc.codigo && enc.codigo !== 'ok') {
    alertBlocks.push(alertHtml('warn', `Encuadre: ${encLabel}`, [enc.mensaje || 'La imagen requiere un nuevo encuadre.']));
  }
  if (bloqueos.length) {
    alertBlocks.push(alertHtml('error', 'Bloqueos', bloqueos.map((code) => `${BLOQUEOS_LABELS[code] || 'Bloqueo detectado'} (${code})`)));
  }
  if (alertas.length) {
    alertBlocks.push(alertHtml('warn', 'Alertas', alertas.map((code) => `${ALERTAS_LABELS[code] || 'Alerta'} (${code})`)));
  }
  if (data.requiere_completar_manual && faltantes.length) {
    alertBlocks.push(alertHtml('warn', 'Requiere completar manual', [
      `Campos faltantes o de baja certeza: ${faltantes.map(campoLabel).join(', ')}.`,
    ]));
  }
  if (alertBlocks.length) html += `<div class="section-block">${alertBlocks.join('')}</div>`;

  const campos = data.campos && typeof data.campos === 'object' ? data.campos : {};
  const keys = [
    ...CAMPOS_ORDEN.filter((k) => Object.prototype.hasOwnProperty.call(campos, k)),
    ...Object.keys(campos).filter((k) => !CAMPOS_ORDEN.includes(k)),
  ];
  const rows = keys.map((key) => {
    const campo = campos[key] || {};
    const value = campo.valor;
    const missing = value === null || value === undefined || value === '';
    const low = Boolean(campo.baja_certeza);
    const confRaw = Number(campo.confianza);
    const conf = Number.isFinite(confRaw) ? Math.max(0, Math.min(1, confRaw)) : 0;
    const confPct = Math.round(conf * 100);
    const rowCls = missing ? ' is-missing' : low ? ' is-low' : '';

    const badges = [];
    if (missing) badges.push('<span class="badge badge-red">Faltante</span>');
    if (low && !missing) badges.push('<span class="badge badge-amber">Baja certeza</span>');
    if (campo.confirmado_mrz) badges.push('<span class="badge badge-green">MRZ ✓</span>');
    if (campo.discrepancia_mrz) badges.push('<span class="badge badge-red">Discrepa MRZ</span>');

    const alt = campo.discrepancia_mrz ? mrzAlterno(key, data.cruce_mrz) : '';
    const valHtml = missing
      ? '<div class="field-val is-empty">Sin lectura</div>'
      : `<div class="field-val">${esc(value)}${alt ? `<span class="mrz-alt">MRZ: ${esc(alt)}</span>` : ''}</div>`;

    return `<div class="field-row${rowCls}">
      <div class="field-name"><strong>${esc(campoLabel(key))}</strong><small>${esc(key)}${campo.fuente ? ' · ' + esc(campo.fuente) : ''}</small></div>
      ${valHtml}
      <div class="conf">
        <span class="conf-num">${Number.isFinite(confRaw) ? conf.toFixed(2) : '—'}</span>
        <div class="conf-track"><div class="conf-fill ${missing ? 'is-missing' : low ? 'is-low' : ''}" style="width:${missing ? 0 : confPct}%"></div></div>
      </div>
      <div class="field-badges">${badges.join('') || '<span class="badge badge-green">OK</span>'}</div>
    </div>`;
  }).join('');

  html += `<div class="section-block">
    <div class="block-title"><span>Campos extraídos</span><small>${keys.length} campos</small></div>
    <div class="field-table">
      <div class="field-row field-head"><div>Campo</div><div>Valor</div><div>Confianza</div><div style="text-align:right">Estado</div></div>
      ${rows || '<div class="field-row"><div class="field-val is-empty">Sin campos en la respuesta</div></div>'}
    </div>
  </div>`;

  const validaciones = data.validaciones && typeof data.validaciones === 'object' ? data.validaciones : {};
  let okCount = 0;
  let boolCount = 0;
  const valItems = Object.keys(validaciones).map((key) => {
    const value = validaciones[key];
    const label = VALIDACIONES_LABELS[key] || key;
    if (typeof value === 'boolean') {
      boolCount += 1;
      if (value) okCount += 1;
      return `<div class="val-item" title="${esc(key)}"><span>${esc(label)}</span><span class="v-mark ${value ? 'v-true' : 'v-false'}" aria-label="${value ? 'Sí' : 'No'}">${value ? '✓' : '✕'}</span></div>`;
    }
    if (value === null || value === undefined) {
      boolCount += 1;
      return `<div class="val-item" title="${esc(key)}"><span>${esc(label)} <small class="muted">· no verificable</small></span><span class="v-mark v-null" aria-label="No verificable">–</span></div>`;
    }
    return `<div class="val-item" title="${esc(key)}"><span>${esc(label)}</span><span class="v-mark v-num">${esc(value)}</span></div>`;
  }).join('');

  const validPanel = `<div class="panel">
    <h4><span>Validaciones</span>${boolCount ? `<small class="muted" style="font-weight:600">${okCount}/${boolCount} OK</small>` : ''}</h4>
    <div class="val-grid">${valItems || '<p class="hint">Sin validaciones en la respuesta.</p>'}</div>
  </div>`;
  const mrzPanel = cruceMrzPanel(data);
  html += `<div class="panels-2">${validPanel}${mrzPanel}</div>`;

  const cal = data.calidad || {};
  const calItems = [
    ['ancho', 'Ancho'],
    ['alto', 'Alto'],
    ['nitidez', 'Nitidez'],
    ['brillo', 'Brillo'],
    ['contraste', 'Contraste'],
    ['reflejo', 'Reflejo'],
  ].map(([key, label]) => {
    const value = cal[key];
    return `<div class="quality-item"><span>${esc(label)}</span><strong>${value !== null && value !== undefined ? esc(value) : '—'}</strong></div>`;
  }).join('');
  html += `<div class="section-block"><div class="block-title"><span>Calidad de imagen</span></div><div class="quality-grid">${calItems}</div></div>`;

  return html;
}

function credencialHTML(data) {
  return credencialBodyHTML(data) + rawDetails(data);
}

async function handleLeer() {
  const errEl = $('lecturaError');
  clearAlert(errEl);
  setUploadError('frente', '');
  setUploadError('reverso', '');

  await withBusy($('btnLeer'), $('spinnerLeer'), async () => {
    try {
      const params = buildLecturaParams();
      const frente = state.uploads.frente;
      if (!frente) {
        setUploadError('frente', 'Carga el frente de la credencial.');
        throw new ValidationError('Carga la imagen del frente de la credencial.');
      }
      const reverso = state.uploads.reverso;
      if (params.lados === 'frente_y_reverso' && !reverso) {
        setUploadError('reverso', 'Carga el reverso o cambia a «Solo frente».');
        throw new ValidationError('Para «Frente y reverso» necesitas cargar la imagen del reverso.');
      }
      const entries = [{ key: 'frente', file: frente.file, kind: 'documento' }];
      if (params.lados === 'frente_y_reverso' && reverso) {
        entries.push({ key: 'reverso', file: reverso.file, kind: 'documento' });
      }
      const prepared = await prepareFilesForRequest(entries);

      const fd = new FormData();
      prepared.forEach((item) => fd.append(item.key, item.file, item.file.name));
      fd.append('parametros', JSON.stringify(params));

      const data = await apiFetch('/v1/credencial/leer', { method: 'POST', body: fd, timeoutMs: API_TIMEOUT_MS });
      state.results.credencial = data;
      renderResult('resultadoCredencial', credencialHTML(data));
      toast(`Lectura lista: ${(CRED_ESTADO[data.estado] && CRED_ESTADO[data.estado].label) || data.estado}`);
      maybeScrollResult('resultadoCredencial');
    } catch (e) {
      showError(errEl, e);
    }
  });
}

function handleLimpiarLectura() {
  clearUpload('frente');
  clearUpload('reverso');
  clearAlert($('lecturaError'));
  resetResult('resultadoCredencial');
  state.results.credencial = null;
  toast('Módulo de credencial limpio');
}

function initCredential() {
  $('lectUmbral').addEventListener('input', () => {
    const n = Number($('lectUmbral').value);
    $('lectUmbralOut').textContent = Number.isFinite(n) ? n.toFixed(2) : '—';
  });
  ['lectLados', 'lectUmbral', 'lectFechaRef', 'lectDiaD', 'lectEdadMin'].forEach((id) => {
    $(id).addEventListener('input', updateCompositeSummary);
    $(id).addEventListener('change', updateCompositeSummary);
  });
  $('btnResetLectura').addEventListener('click', resetLecturaParams);
  $('btnLeer').addEventListener('click', handleLeer);
  $('btnLimpiarLectura').addEventListener('click', handleLimpiarLectura);
}

/* --------------------------- Reto y cotejo facial ------------------------- */

function getValidChallenge() {
  const c = state.challenge;
  if (!c) return null;
  if (Date.now() >= c.expiresAt) return null;
  return c;
}

function getTokenToSend() {
  if (!$('cotActivo').checked) return null;
  if (!$('chkUsarToken').checked) return null;
  const c = getValidChallenge();
  if (!c) return null;
  if (c.tipo !== $('desafioTipo').value) return null;
  return c.token;
}

function countdownText(ms) {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
}

function renderChallengeBox() {
  const box = $('challengeBox');
  if (!box) return;
  const c = state.challenge;
  if (!c) {
    box.className = 'info-box muted';
    box.textContent = 'Sin reto activo. El reto firmado es opcional en el contrato, pero en producción se recomienda exigirlo (HMAC-SHA256, TTL 120 s, un solo uso por worker).';
    return;
  }

  const tipo = challengeTypeLabel(c.tipo);
  const remaining = c.expiresAt - Date.now();
  if (remaining <= 0) {
    box.className = 'info-box challenge-box is-expired';
    box.innerHTML = `<div class="challenge-row"><span class="pill pill-amber">Reto expirado</span><span class="muted">${esc(tipo)} · ${esc(c.desafio_id)}</span></div>` +
      `<p class="hint">El token ya no se enviará. Solicita un reto nuevo si quieres probar el desafío firmado.</p>`;
    return;
  }

  const willSend = $('chkUsarToken').checked && c.tipo === $('desafioTipo').value;
  box.className = 'info-box challenge-box is-active';
  box.innerHTML = `<div class="challenge-row">
      <div><span class="pill pill-green">Reto activo · ${esc(tipo)}</span> <span class="muted">vence en</span> <span class="countdown" id="challengeCountdown">${countdownText(remaining)}</span></div>
      ${willSend ? '<span class="badge badge-green">Se enviará como desafio_token</span>' : '<span class="badge">No se enviará token</span>'}
    </div>
    <div class="challenge-token">desafio_id: ${esc(c.desafio_id)}<br>token: ${esc(c.token)}</div>
    <p class="hint">Token de un solo uso por proceso. Debe coincidir con el tipo de reto seleccionado.</p>`;
}

function ensureChallengeTicker() {
  if (state.challengeTimer) return;
  state.challengeTimer = setInterval(() => {
    const c = state.challenge;
    if (!c) {
      clearInterval(state.challengeTimer);
      state.challengeTimer = null;
      return;
    }
    const remaining = c.expiresAt - Date.now();
    if (remaining <= 0) {
      clearInterval(state.challengeTimer);
      state.challengeTimer = null;
      state.challengeLastSecs = null;
      renderChallengeBox();
      updateCompositeSummary();
      return;
    }
    const text = countdownText(remaining);
    if (text !== state.challengeLastSecs) {
      state.challengeLastSecs = text;
      const cd = $('challengeCountdown');
      if (cd) cd.textContent = text;
      updateCompositeSummary();
    }
  }, 300);
}

function clearChallengeState() {
  if (state.challengeTimer) {
    clearInterval(state.challengeTimer);
    state.challengeTimer = null;
  }
  state.challenge = null;
  state.challengeLastSecs = null;
  renderChallengeBox();
  updateCompositeSummary();
}

async function handleDesafio() {
  const errEl = $('cotejoError');
  clearAlert(errEl);
  await withBusy($('btnDesafio'), null, async () => {
    try {
      const tipo = $('desafioTipo').value === 'giro_cabeza' ? 'giro_cabeza' : 'parpadeo';
      const data = await apiFetch('/v1/cotejo/desafio', { method: 'POST', json: { tipo }, timeoutMs: 10000 });
      if (!data || !data.token || !data.desafio_id) {
        throw new ApiError('El servicio devolvió un desafío incompleto.', { kind: 'http' });
      }
      if (state.challengeTimer) {
        clearInterval(state.challengeTimer);
        state.challengeTimer = null;
      }
      const expira = Number(data.expira_en) > 0 ? Number(data.expira_en) : 120;
      state.challenge = {
        desafio_id: String(data.desafio_id),
        tipo: data.tipo === 'giro_cabeza' ? 'giro_cabeza' : 'parpadeo',
        expira_en: expira,
        token: String(data.token),
        expiresAt: Date.now() + expira * 1000,
        issuedAt: Date.now(),
      };
      state.challengeLastSecs = null;
      $('desafioTipo').value = state.challenge.tipo;
      renderChallengeBox();
      ensureChallengeTicker();
      updateBurstHint();
      updateCompositeSummary();
      toast(`Reto firmado emitido: ${challengeTypeLabel(state.challenge.tipo)} (${expira} s)`);
    } catch (e) {
      showError(errEl, e);
    }
  });
}

function parseIntField(id, label, min, max, fallback) {
  const raw = $(id).value.trim();
  if (raw === '') return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new ValidationError(`${label} debe ser un número entero entre ${min} y ${max}.`);
  }
  const n = Number(raw);
  if (n < min || n > max) {
    throw new ValidationError(`${label} debe estar entre ${min} y ${max}.`);
  }
  return n;
}

function buildCotejoParams() {
  const activo = $('cotActivo').checked;
  const alto = parseIntField('cotUmbralAlto', 'El umbral alto', 0, 100, DEFAULT_UMBRAL_ALTO);
  const medio = parseIntField('cotUmbralMedio', 'El umbral medio', 0, 100, DEFAULT_UMBRAL_MEDIO);
  if (medio > alto) {
    throw new ValidationError('El umbral medio no puede ser mayor que el umbral alto.');
  }
  const params = {
    desafio: $('desafioTipo').value === 'giro_cabeza' ? 'giro_cabeza' : 'parpadeo',
    cotejo_activo: activo,
    umbral_alto: alto,
    umbral_medio: medio,
    accion_bajo: $('cotAccionBajo').value === 'impedir_alta' ? 'impedir_alta' : 'en_revision',
  };
  const token = getTokenToSend();
  if (token) params.desafio_token = token;
  return params;
}

function buildCompositeParams() {
  return { ...buildLecturaParams(), ...buildCotejoParams() };
}

/* -------------------------------- Selfies --------------------------------- */

function renderSelfies() {
  const wrap = $('selfieThumbs');
  if (!wrap) return;
  wrap.innerHTML = state.selfies.map((item, index) => (
    `<div class="thumb">` +
      `<img src="${esc(item.url)}" alt="Selfie ${index + 1}">` +
      `<span class="thumb-idx">${index + 1}</span>` +
      `<button type="button" class="thumb-remove" data-remove-selfie="${index}" aria-label="Quitar selfie ${index + 1}" title="Quitar">✕</button>` +
    `</div>`
  )).join('');

  const n = state.selfies.length;
  const badge = $('selfieCountBadge');
  if (badge) {
    badge.textContent = `${n} / ${MAX_SELFIES}`;
    badge.className = `pill mono ${n === 0 ? 'pill-gray' : n < MIN_SELFIES ? 'pill-amber' : 'pill-green'}`;
  }
}

function addSelfieFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const errs = [];
  let added = 0;
  for (const file of files) {
    if (state.selfies.length >= MAX_SELFIES) {
      errs.push(`Máximo ${MAX_SELFIES} selfies; se omitieron archivos adicionales.`);
      break;
    }
    if (!isSupportedImage(file)) {
      errs.push(`«${file.name || 'archivo'}»: formato no compatible (usa JPEG, PNG o WebP).`);
      continue;
    }
    if (file.size === 0) {
      errs.push(`«${file.name || 'archivo'}»: archivo vacío.`);
      continue;
    }
    if (file.size > MAX_SELFIE_BYTES) {
      errs.push(`«${file.name || 'archivo'}»: excede 3 MB (${fmtBytes(file.size)}).`);
      continue;
    }
    const url = URL.createObjectURL(file);
    state.selfies.push({
      file,
      url,
      name: file.name || `selfie_${state.selfies.length + 1}.jpg`,
      size: file.size,
    });
    added += 1;
  }
  renderSelfies();
  if (errs.length) setAlert($('selfieError'), 'warn', 'Algunos archivos no se agregaron', errs);
  else if (added) clearAlert($('selfieError'));
  if (added) toast(`${added} selfie${added === 1 ? '' : 's'} agregada${added === 1 ? '' : 's'} (${state.selfies.length}/${MAX_SELFIES}).`);
  updateCompositeSummary();
}

function removeSelfie(index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.selfies.length) return;
  const { [index]: removed } = state.selfies.splice(index, 1);
  if (removed && removed.url) URL.revokeObjectURL(removed.url);
  renderSelfies();
  clearAlert($('selfieError'));
  updateCompositeSummary();
}

function clearSelfies() {
  state.selfies.forEach((item) => {
    if (item.url) URL.revokeObjectURL(item.url);
  });
  state.selfies = [];
  renderSelfies();
  clearAlert($('selfieError'));
  updateCompositeSummary();
}

function updateBurstHint() {
  const hint = $('burstHint');
  if (!hint) return;
  const tipo = $('desafioTipo').value;
  if (tipo === 'giro_cabeza') {
    hint.innerHTML = 'Pulsa <em>Capturar ráfaga</em> y, tras la cuenta regresiva (3·2·1), gira la cabeza a un lado y regrésala de frente (≥ 22°). Para más tiempo usa 10–12 frames.';
  } else {
    hint.innerHTML = 'Pulsa <em>Capturar ráfaga</em> y, tras la cuenta regresiva (3·2·1), parpadea una vez manteniendo el rostro dentro del óvalo.';
  }
}

/* -------------------------- Cámara frontal / ráfaga ------------------------ */

function setCamUI(running) {
  const off = $('selfieCamOff');
  const overlay = $('selfieOverlay');
  if (off) off.classList.toggle('hidden', running);
  if (overlay) overlay.classList.toggle('hidden', !running);
  $('btnCamStart').disabled = running;
  $('btnCamStop').disabled = !running || state.burstActive;
  $('btnBurst').disabled = !running || state.burstActive;
}

function resetBurstOverlay() {
  const count = $('burstCount');
  const msg = $('burstMsg');
  const bar = $('burstProgressBar');
  if (count) count.textContent = '';
  if (msg) msg.textContent = state.camStream ? 'Cámara lista' : '';
  if (bar) bar.style.width = '0%';
  const cam = $('selfieCamWrap');
  if (cam) cam.classList.remove('is-flash');
}

async function startSelfieCamera() {
  const errEl = $('selfieCamError');
  clearAlert(errEl);
  if (state.camStream) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setAlert(errEl, 'error', 'Cámara no disponible', cameraErrorMessage({}));
    return;
  }
  $('btnCamStart').disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
    });
    state.camStream = stream;
    const video = $('selfieVideo');
    video.srcObject = stream;
    try {
      await video.play();
    } catch (_) {
      /* el navegador puede tardar en reproducir */
    }
    setCamUI(true);
    resetBurstOverlay();
  } catch (err) {
    if (state.camStream) {
      state.camStream.getTracks().forEach((track) => track.stop());
      state.camStream = null;
    }
    setAlert(errEl, 'error', 'No se pudo abrir la cámara', cameraErrorMessage(err));
    setCamUI(false);
  }
}

function stopSelfieCamera() {
  if (state.camStream) {
    state.camStream.getTracks().forEach((track) => track.stop());
    state.camStream = null;
  }
  const video = $('selfieVideo');
  if (video) {
    try {
      video.pause();
    } catch (_) {
      /* noop */
    }
    video.srcObject = null;
  }
  setCamUI(false);
  resetBurstOverlay();
}

function captureVideoFrameBlob(video, quality = 0.9) {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return Promise.resolve(null);
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

async function handleBurst() {
  if (state.burstActive || !state.camStream) return;
  const errEl = $('selfieCamError');
  clearAlert(errEl);

  const framesRaw = $('burstFrames').value.trim();
  const frames = Number(framesRaw);
  if (!/^\d+$/.test(framesRaw) || !Number.isInteger(frames) || frames < MIN_SELFIES || frames > MAX_SELFIES) {
    setAlert(errEl, 'error', 'Número de frames inválido', `Elige entre ${MIN_SELFIES} y ${MAX_SELFIES} frames.`);
    return;
  }
  if (state.selfies.length + frames > MAX_SELFIES) {
    setAlert(errEl, 'error', 'No caben más selfies', [
      `Ya tienes ${state.selfies.length} selfies; con ${frames} frames superarías el máximo de ${MAX_SELFIES}.`,
      'Reduce los frames o quita selfies antes de capturar.',
    ]);
    return;
  }

  const video = $('selfieVideo');
  if (!video.videoWidth || !video.videoHeight) {
    setAlert(errEl, 'error', 'La cámara aún no está lista', 'Espera un segundo e inténtalo de nuevo.');
    return;
  }

  const tipo = $('desafioTipo').value === 'giro_cabeza' ? 'giro_cabeza' : 'parpadeo';
  const interval = tipo === 'giro_cabeza' ? 320 : 180;
  const countEl = $('burstCount');
  const msgEl = $('burstMsg');
  const progress = $('burstProgressBar');
  const camWrap = $('selfieCamWrap');

  state.burstActive = true;
  setCamUI(true);
  $('btnCamStop').disabled = true;
  $('btnBurst').disabled = true;
  $('btnPickSelfies').disabled = true;
  $('btnClearSelfies').disabled = true;
  progress.style.width = '0%';

  try {
    for (let n = 3; n >= 1; n -= 1) {
      if (!state.camStream) throw new ValidationError('La cámara se detuvo antes de capturar.');
      countEl.textContent = String(n);
      msgEl.textContent = 'Prepárate…';
      progress.style.width = '0%';
      await sleep(700);
    }

    countEl.textContent = '';
    msgEl.textContent = tipo === 'giro_cabeza' ? 'Gira la cabeza a un lado y regresa' : '¡Parpadea ahora!';

    for (let i = 0; i < frames; i += 1) {
      if (!state.camStream) throw new ValidationError('La cámara se detuvo durante la captura.');
      const blob = await captureVideoFrameBlob(video, 0.9);
      if (!blob) throw new ValidationError(`No se pudo capturar el frame ${i + 1}.`);
      const fileName = `selfie_${String(state.selfies.length + 1).padStart(2, '0')}.jpg`;
      const file = new File([blob], fileName, { type: 'image/jpeg' });
      const url = URL.createObjectURL(file);
      state.selfies.push({ file, url, name: fileName, size: file.size });
      renderSelfies();

      countEl.textContent = `${i + 1}/${frames}`;
      progress.style.width = `${Math.round(((i + 1) / frames) * 100)}%`;
      camWrap.classList.remove('is-flash');
      void camWrap.offsetWidth;
      camWrap.classList.add('is-flash');
      if (i < frames - 1) await sleep(interval);
    }

    msgEl.textContent = 'Ráfaga completa';
    clearAlert(errEl);
    updateCompositeSummary();
    toast(`Ráfaga capturada: ${frames} frames (${state.selfies.length}/${MAX_SELFIES} en total).`);
  } catch (err) {
    setAlert(errEl, 'error', 'No se completó la ráfaga', err.message || 'Inténtalo de nuevo.');
    renderSelfies();
    updateCompositeSummary();
  } finally {
    state.burstActive = false;
    $('btnPickSelfies').disabled = false;
    $('btnClearSelfies').disabled = false;
    camWrap.classList.remove('is-flash');
    setCamUI(Boolean(state.camStream));
    setTimeout(() => {
      if (!state.burstActive) {
        countEl.textContent = '';
        progress.style.width = '0%';
        if (state.camStream && msgEl.textContent === 'Ráfaga completa') msgEl.textContent = 'Cámara lista';
      }
    }, 1600);
  }
}

/* ----------------------------- Cotejo: acciones --------------------------- */

async function handleVerificarCotejo() {
  const errEl = $('cotejoError');
  clearAlert(errEl);
  clearAlert($('selfieError'));
  setUploadError('referencia', '');

  await withBusy($('btnVerificarCotejo'), $('spinnerCotejo'), async () => {
    try {
      const params = buildCotejoParams();
      const fd = new FormData();

      if (params.cotejo_activo) {
        const ref = state.uploads.referencia;
        if (!ref) {
          setUploadError('referencia', 'Carga una imagen de referencia.');
          throw new ValidationError('Carga la imagen de referencia para el cotejo facial.');
        }
        const n = state.selfies.length;
        if (n < MIN_SELFIES || n > MAX_SELFIES) {
          throw new ValidationError(`La ráfaga debe tener entre ${MIN_SELFIES} y ${MAX_SELFIES} selfies (tienes ${n}).`);
        }
        const entries = [{ key: 'referencia', file: ref.file, kind: 'documento' }];
        state.selfies.forEach((item) => entries.push({ key: 'selfies', file: item.file, kind: 'selfie' }));
        const prepared = await prepareFilesForRequest(entries);
        prepared.forEach((item) => fd.append(item.key, item.file, item.file.name));
      }

      fd.append('parametros', JSON.stringify(params));
      const tokenEnviado = Boolean(params.desafio_token);
      const data = await apiFetch('/v1/cotejo/verificar', { method: 'POST', body: fd, timeoutMs: API_TIMEOUT_MS });
      state.results.cotejo = data;
      renderResult('resultadoCotejo', cotejoHTML(data));
      if (tokenEnviado) clearChallengeState();
      const label = (COTEJO_RESULT[data.resultado] && COTEJO_RESULT[data.resultado].label) || data.resultado;
      toast(tokenEnviado ? `Cotejo: ${label}. Reto de un solo uso consumido.` : `Cotejo: ${label}`);
      maybeScrollResult('resultadoCotejo');
    } catch (e) {
      showError(errEl, e);
    }
  });
}

function handleLimpiarCotejo() {
  stopSelfieCamera();
  clearUpload('referencia');
  clearSelfies();
  clearAlert($('cotejoError'));
  clearAlert($('selfieCamError'));
  resetResult('resultadoCotejo');
  state.results.cotejo = null;
  toast('Módulo de cotejo limpio');
}

function initCotejo() {
  $('btnDesafio').addEventListener('click', handleDesafio);
  $('btnClearChallenge').addEventListener('click', () => {
    if (!state.challenge) {
      toast('No hay reto activo.');
      return;
    }
    clearChallengeState();
    toast('Reto descartado.');
  });
  $('chkUsarToken').addEventListener('change', () => {
    renderChallengeBox();
    updateCompositeSummary();
  });
  $('desafioTipo').addEventListener('change', () => {
    updateBurstHint();
    if (state.challenge) {
      clearChallengeState();
      toast('Reto descartado porque cambió el tipo de desafío.');
    } else {
      updateCompositeSummary();
    }
  });

  $('btnUsarFrenteRef').addEventListener('click', () => {
    const frente = state.uploads.frente;
    setUploadError('referencia', '');
    if (!frente) {
      setUploadError('referencia', 'Primero carga el frente en el módulo Credencial.');
      toast('Primero carga el frente en el módulo Credencial.');
      return;
    }
    const copy = new File([frente.file], frente.name, { type: frente.file.type || 'image/jpeg' });
    if (setUpload('referencia', copy)) toast('Se usó el frente como imagen de referencia.');
  });

  $('btnPickSelfies').addEventListener('click', () => $('fileSelfies').click());
  $('fileSelfies').addEventListener('change', () => {
    addSelfieFiles($('fileSelfies').files);
    $('fileSelfies').value = '';
  });
  $('btnClearSelfies').addEventListener('click', () => {
    if (!state.selfies.length) {
      toast('No hay selfies para quitar.');
      return;
    }
    clearSelfies();
    toast('Selfies quitadas.');
  });
  $('selfieThumbs').addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const btn = target && target.closest('[data-remove-selfie]');
    if (!btn) return;
    removeSelfie(Number(btn.dataset.removeSelfie));
  });

  $('btnCamStart').addEventListener('click', startSelfieCamera);
  $('btnCamStop').addEventListener('click', stopSelfieCamera);
  $('btnBurst').addEventListener('click', handleBurst);

  $('cotActivo').addEventListener('change', updateCompositeSummary);
  ['cotUmbralAlto', 'cotUmbralMedio', 'cotAccionBajo'].forEach((id) => {
    $(id).addEventListener('input', updateCompositeSummary);
    $(id).addEventListener('change', updateCompositeSummary);
  });

  $('btnVerificarCotejo').addEventListener('click', handleVerificarCotejo);
  $('btnLimpiarCotejo').addEventListener('click', handleLimpiarCotejo);
}

/* ---------------------------- Cotejo: render ------------------------------ */

function cotejoBodyHTML(data) {
  const res = COTEJO_RESULT[data.resultado] || {
    label: data.resultado || '—',
    tone: 'gray',
    title: 'Resultado del cotejo',
    desc: 'El servicio devolvió un resultado no reconocido por esta página.',
  };
  const vida = data.prueba_vida || {};
  const rostro = data.rostro || {};
  const params = data.parametros_efectivos || {};
  const motor = data.motor || {};
  const banda = data.banda || null;
  const bandaTone = BANDA_TONES[banda] || 'gray';
  const hasScore = data.puntaje !== null && data.puntaje !== undefined && Number.isFinite(Number(data.puntaje));
  const score = hasScore ? Math.max(0, Math.min(100, Number(data.puntaje))) : 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - score / 100);
  const ringCls = banda ? `band-${banda}` : 'band-none';

  const omitido = data.resultado === 'omitido';
  const vidaLabel = omitido ? 'Vida no evaluada' : vida.superada ? 'Vida superada' : 'Vida no superada';
  const vidaTone = omitido ? 'gray' : vida.superada ? 'green' : 'amber';

  let html = '';

  html += `<div class="cotejo-top">
    <div class="score-wrap" role="img" aria-label="${hasScore ? `Puntaje de similitud ${Math.round(score)} de 100` : 'Sin puntaje'}">
      <svg class="score-ring" viewBox="0 0 120 120" aria-hidden="true">
        <circle class="score-track" cx="60" cy="60" r="${radius}"></circle>
        <circle class="score-fill ${ringCls}" cx="60" cy="60" r="${radius}" style="stroke-dasharray:${circumference.toFixed(2)};stroke-dashoffset:${(hasScore ? offset : circumference).toFixed(2)}"></circle>
      </svg>
      <div class="score-center"><strong>${hasScore ? Math.round(score) : '—'}</strong><small>${hasScore ? 'de 100' : 'sin puntaje'}</small></div>
    </div>
    <div class="cotejo-summary">
      <div class="status-line">
        ${pill(res.label, res.tone)}
        ${banda ? pill('Banda ' + bandaLabel(banda), bandaTone) : ''}
        ${pill(vidaLabel, vidaTone)}
      </div>
      <h3>${esc(res.title)}</h3>
      <p>${esc((data.motivo && MOTIVOS_LABELS[data.motivo]) || res.desc)}</p>
      ${data.motivo ? `<code class="motivo">motivo: ${esc(data.motivo)}</code>` : ''}
    </div>
  </div>`;

  const meta = [];
  if (data.verificacion_id) meta.push(metaItem('Verificación ID', data.verificacion_id, true));
  meta.push(metaItem('Duración', fmtMs(data.duracion_ms)));
  meta.push(metaItem('Resultado', data.resultado || '—'));
  meta.push(metaItem('Desafío', challengeTypeLabel(vida.desafio || params.desafio)));
  meta.push(metaItem('Frames usados', vida.frames_usados !== undefined && vida.frames_usados !== null ? vida.frames_usados : '—'));
  if (params.umbral_alto !== undefined) meta.push(metaItem('Umbral alto', params.umbral_alto));
  if (params.umbral_medio !== undefined) meta.push(metaItem('Umbral medio', params.umbral_medio));
  if (params.accion_bajo !== undefined) meta.push(metaItem('Acción bajo', params.accion_bajo));
  if (params.cotejo_activo !== undefined) meta.push(metaItem('Cotejo activo', fmtBool(params.cotejo_activo)));
  if (motor.cotejo) meta.push(metaItem('Motor cotejo', motor.cotejo));
  if (motor.vida) meta.push(metaItem('Motor vida', motor.vida));
  if (motor.version) meta.push(metaItem('Versión', motor.version));
  html += `<div class="meta-grid">${meta.join('')}</div>`;

  const vidaBadge = omitido
    ? '<span class="badge">Omitida</span>'
    : vida.superada
      ? '<span class="badge badge-green">Superada</span>'
      : '<span class="badge badge-amber">No superada</span>';
  const vidaPanel = `<div class="panel">
    <h4><span>Prueba de vida</span>${vidaBadge}</h4>
    <div class="kv-row"><span>Desafío</span><strong>${esc(challengeTypeLabel(vida.desafio || params.desafio))}</strong></div>
    <div class="kv-row"><span>Frames usados</span><strong>${esc(vida.frames_usados ?? '—')}</strong></div>
    <div class="kv-row"><span>Motivo</span><strong>${esc(vida.motivo || '—')}</strong></div>
  </div>`;

  const rostroPanel = `<div class="panel">
    <h4><span>Rostro y similitud</span></h4>
    <div class="kv-row"><span>Rostro en referencia</span><strong>${esc(fmtBool(rostro.detectado_referencia))}</strong></div>
    <div class="kv-row"><span>Rostro en selfie</span><strong>${esc(fmtBool(rostro.detectado_selfie))}</strong></div>
    <div class="kv-row"><span>Calidad del rostro</span><strong>${esc(fmtNum(rostro.calidad_rostro, 4))}</strong></div>
    <div class="kv-row"><span>Similitud coseno</span><strong>${esc(fmtNum(rostro.similitud_coseno, 4))}</strong></div>
    <div class="kv-row"><span>Puntaje / banda</span><strong>${hasScore ? `${Math.round(score)} / 100 · ${esc(bandaLabel(banda))}` : '—'}</strong></div>
  </div>`;

  let detailPanel = '';
  const detalle = data.detalle && typeof data.detalle === 'object' ? data.detalle : {};
  const detKeys = Object.keys(detalle);
  if (detKeys.length) {
    const rows = detKeys.map((key) => {
      const value = detalle[key];
      const text = value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—');
      return `<div class="kv-row"><span>${esc(key)}</span><strong>${esc(text)}</strong></div>`;
    }).join('');
    detailPanel = `<div class="panel"><h4><span>Detalle</span></h4>${rows}</div>`;
  }

  html += `<div class="panels-2">${vidaPanel}${rostroPanel}${detailPanel}</div>`;
  return html;
}

function cotejoHTML(data) {
  return cotejoBodyHTML(data) + rawDetails(data);
}

/* ------------------------- Verificación compuesta -------------------------- */

function summaryItemHTML({ icon, cls = '', title, text, sub = '', tab = null }) {
  const change = tab
    ? `<button type="button" class="link-btn" data-goto-tab="${esc(tab)}">Cambiar</button>`
    : '';
  return `<div class="summary-item">
    <span class="summary-ico ${esc(cls)}" aria-hidden="true">${esc(icon)}</span>
    <div class="summary-text">
      <strong>${esc(title)}</strong>
      <span>${esc(text)}</span>
      ${sub ? `<small>${esc(sub)}</small>` : ''}
    </div>
    ${change}
  </div>`;
}

function updateCompositeSummary() {
  const wrap = $('compositeSummary');
  const paramsEl = $('compositeParams');
  if (!wrap || !paramsEl) return;

  let params = null;
  let paramsError = '';
  try {
    params = buildCompositeParams();
  } catch (e) {
    paramsError = e && e.message ? e.message : 'Parámetros inválidos.';
  }

  const frente = state.uploads.frente;
  const reverso = state.uploads.reverso;
  const lados = $('lectLados').value === 'frente_y_reverso' ? 'frente_y_reverso' : 'frente';
  const activo = $('cotActivo').checked;
  const n = state.selfies.length;
  const items = [];

  if (frente) {
    items.push({ icon: '✓', cls: 'ok', title: 'Frente de la credencial', text: frente.name, sub: fmtBytes(frente.size), tab: 'credencial' });
  } else {
    items.push({ icon: '✕', cls: 'bad', title: 'Frente de la credencial', text: 'Falta cargar el frente (obligatorio).', tab: 'credencial' });
  }

  if (lados === 'frente_y_reverso') {
    if (reverso) {
      items.push({ icon: '✓', cls: 'ok', title: 'Reverso (MRZ)', text: reverso.name, sub: fmtBytes(reverso.size), tab: 'credencial' });
    } else {
      items.push({ icon: '✕', cls: 'bad', title: 'Reverso (MRZ)', text: 'Falta el reverso: lados="frente_y_reverso".', tab: 'credencial' });
    }
  } else {
    items.push({
      icon: reverso ? '!' : '–',
      cls: reverso ? 'warn' : '',
      title: 'Reverso (MRZ)',
      text: reverso ? 'Cargado, pero lados="frente": no se enviará.' : 'No se enviará (lados="frente").',
      tab: 'credencial',
    });
  }

  if (!activo) {
    items.push({
      icon: '–',
      cls: '',
      title: 'Cotejo facial',
      text: 'Inactivo: la respuesta será "omitido" y no se enviarán selfies.',
      tab: 'cotejo',
    });
  } else {
    const okN = n >= MIN_SELFIES && n <= MAX_SELFIES;
    items.push({
      icon: okN ? '✓' : '✕',
      cls: okN ? 'ok' : 'bad',
      title: 'Ráfaga de selfies',
      text: okN ? `${n} selfies listas para enviar.` : `Se requieren ${MIN_SELFIES}–${MAX_SELFIES} selfies (tienes ${n}).`,
      sub: 'Referencia facial: frente de la credencial (automático en la verificación compuesta).',
      tab: 'cotejo',
    });

    const c = state.challenge;
    if (c && Date.now() < c.expiresAt) {
      const willSend = $('chkUsarToken').checked && c.tipo === $('desafioTipo').value;
      items.push({
        icon: willSend ? '✓' : '•',
        cls: willSend ? 'ok' : 'warn',
        title: 'Reto firmado',
        text: `${challengeTypeLabel(c.tipo)} · ${willSend ? 'se enviará desafio_token' : 'token no se enviará'}`,
        sub: `Vence en ${countdownText(c.expiresAt - Date.now())} · ${c.desafio_id}`,
        tab: 'cotejo',
      });
    } else if (c) {
      items.push({
        icon: '!',
        cls: 'warn',
        title: 'Reto firmado',
        text: 'El reto expiró: no se enviará token; puedes solicitar uno nuevo.',
        tab: 'cotejo',
      });
    } else {
      items.push({
        icon: '–',
        cls: '',
        title: 'Reto firmado',
        text: 'Sin reto firmado (opcional): se enviará el desafío sin token.',
        tab: 'cotejo',
      });
    }
  }

  wrap.innerHTML = items.map(summaryItemHTML).join('');
  paramsEl.textContent = params ? JSON.stringify(params, null, 2) : `// ${paramsError}`;
}

function verificacionHTML(data) {
  const cred = data.credencial || {};
  const cot = data.cotejo || {};
  const ce = CRED_ESTADO[cred.estado] || { label: cred.estado || '—', tone: 'gray' };
  const cr = COTEJO_RESULT[cot.resultado] || { label: cot.resultado || '—', tone: 'gray' };
  const bandaTone = BANDA_TONES[cot.banda] || 'gray';
  let html = '';
  html += `<div class="result-top">
    <div class="result-top-main">
      <div class="status-line">
        ${pill('Credencial: ' + ce.label, ce.tone)}
        ${pill('Cotejo: ' + cr.label, cr.tone)}
        ${cot.banda ? pill('Banda ' + bandaLabel(cot.banda), bandaTone) : ''}
      </div>
      <div class="result-title">Verificación compuesta</div>
    </div>
  </div>`;

  const meta = [];
  if (data.verificacion_id) meta.push(metaItem('Verificación ID', data.verificacion_id, true));
  meta.push(metaItem('Duración total', fmtMs(data.duracion_ms)));
  meta.push(metaItem('Duración credencial', fmtMs(cred.duracion_ms)));
  meta.push(metaItem('Duración cotejo', fmtMs(cot.duracion_ms)));
  if (cred.lectura_id && cred.lectura_id !== data.verificacion_id) {
    meta.push(metaItem('Lectura ID', cred.lectura_id, true));
  }
  if (cot.verificacion_id && cot.verificacion_id !== data.verificacion_id) {
    meta.push(metaItem('Cotejo ID', cot.verificacion_id, true));
  }
  html += `<div class="meta-grid">${meta.join('')}</div>`;

  html += '<div class="result-subhead"><span class="pill pill-blue">Credencial</span><h3>Lectura OCR y validaciones</h3></div>';
  html += credencialBodyHTML(cred);
  html += '<hr class="divider">';
  html += '<div class="result-subhead"><span class="pill pill-green">Cotejo</span><h3>Prueba de vida y similitud facial</h3></div>';
  html += cotejoBodyHTML(cot);
  html += rawDetails(data);
  return html;
}

async function handleVerificacion() {
  const errEl = $('verificacionError');
  clearAlert(errEl);

  await withBusy($('btnVerificacion'), $('spinnerVerif'), async () => {
    try {
      const params = buildCompositeParams();
      const frente = state.uploads.frente;
      if (!frente) {
        throw new ValidationError('Carga el frente de la credencial en el módulo Credencial.');
      }
      const reverso = state.uploads.reverso;
      if (params.lados === 'frente_y_reverso' && !reverso) {
        throw new ValidationError('Para lados="frente_y_reverso" carga el reverso de la credencial.');
      }

      const entries = [{ key: 'frente', file: frente.file, kind: 'documento' }];
      if (params.lados === 'frente_y_reverso' && reverso) {
        entries.push({ key: 'reverso', file: reverso.file, kind: 'documento' });
      }
      if (params.cotejo_activo) {
        const n = state.selfies.length;
        if (n < MIN_SELFIES || n > MAX_SELFIES) {
          throw new ValidationError(`El cotejo está activo y la ráfaga debe tener entre ${MIN_SELFIES} y ${MAX_SELFIES} selfies (tienes ${n}). Ajusta la ráfaga en Cotejo facial o desactiva el cotejo.`);
        }
        state.selfies.forEach((item) => entries.push({ key: 'selfies', file: item.file, kind: 'selfie' }));
      }
      const prepared = await prepareFilesForRequest(entries);
      const fd = new FormData();
      prepared.forEach((item) => fd.append(item.key, item.file, item.file.name));

      fd.append('parametros', JSON.stringify(params));
      const tokenEnviado = Boolean(params.desafio_token);
      const data = await apiFetch('/v1/verificacion', { method: 'POST', body: fd, timeoutMs: API_TIMEOUT_MS });
      state.results.verificacion = data;
      renderResult('resultadoVerificacion', verificacionHTML(data));
      if (tokenEnviado) clearChallengeState();

      const cLabel = (COTEJO_RESULT[data.cotejo?.resultado] && COTEJO_RESULT[data.cotejo.resultado].label) || data.cotejo?.resultado || '—';
      const eLabel = (CRED_ESTADO[data.credencial?.estado] && CRED_ESTADO[data.credencial.estado].label) || data.credencial?.estado || '—';
      toast(`Verificación completa: credencial ${eLabel} · cotejo ${cLabel}`);
      maybeScrollResult('resultadoVerificacion');
    } catch (e) {
      showError(errEl, e);
    }
  });
}

function initVerification() {
  $('btnVerificacion').addEventListener('click', handleVerificacion);
}

/* ------------------------------- Global / init ----------------------------- */

function initGlobal() {
  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const dismiss = target.closest('[data-dismiss-alert]');
    if (dismiss) {
      const alert = dismiss.closest('.alert');
      if (alert) alert.remove();
      return;
    }

    const goto = target.closest('[data-goto-tab]');
    if (goto) {
      event.preventDefault();
      activateTab(goto.dataset.gotoTab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const copyBtn = target.closest('[data-copy-json]');
    if (copyBtn) {
      const pre = copyBtn.closest('.raw')?.querySelector('pre');
      if (!pre) return;
      try {
        await copyText(pre.textContent || '');
        toast('JSON copiado al portapapeles');
      } catch (_) {
        toast('No se pudo copiar el JSON; selecciónalo manualmente.');
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('cameraModal').classList.contains('hidden')) {
      closeCameraModal();
    }
  });

  window.addEventListener('pagehide', () => {
    if (state.camStream) {
      state.camStream.getTracks().forEach((track) => track.stop());
      state.camStream = null;
    }
    if (state.modal.stream) {
      state.modal.stream.getTracks().forEach((track) => track.stop());
      state.modal.stream = null;
    }
  });
}

function init() {
  ['resultadoCredencial', 'resultadoCotejo', 'resultadoVerificacion'].forEach((id) => {
    initialHTML[id] = $(id).innerHTML;
  });

  initTheme();
  loadConfig();
  initTabs();
  initUploads();
  initCameraModal();
  initCredential();
  initCotejo();
  initVerification();
  initSettings();
  initGlobal();

  renderSelfies();
  renderChallengeBox();
  const challengeBox = $('challengeBox');
  if (challengeBox) challengeBox.setAttribute('aria-live', 'polite');
  updateBurstHint();
  updateCompositeSummary();

  const hasUrl = Boolean($('cfgUrl').value.trim());
  if (hasUrl) {
    checkConnection();
  } else {
    updateStatus('status-idle', 'Configura la API', 'Configura la URL en Ajustes');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
