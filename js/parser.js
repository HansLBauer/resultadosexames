// =============================================================================
// Extração de texto (PDF / imagem com OCR / texto) e leitura de exames
// laboratoriais a partir do texto.
// =============================================================================
import { LABS, stripAccents } from './refs.js';

// ----------------------------------------------------------------- PDF -> texto
let pdfjs = null;
async function loadPdf() {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

// Reconstrói as linhas com cada coluna na sua posição da página (uma coluna de texto = largura média de um caractere),
// o que separa "nome | resultado | referência" e deixa o resultado embaixo do título "Resultado".
export function layoutLines(items) {
  const rows = [];
  const widths = [];
  let x0 = Infinity;
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || it.height || 8;
    let row = rows.find((r) => Math.abs(r.y - y) < Math.max(2, h * 0.45));
    if (!row) { row = { y, items: [] }; rows.push(row); }
    row.items.push({ x, w: it.width, s: it.str, h });
    if (it.width > 0) widths.push(it.width / it.str.length);
    x0 = Math.min(x0, x);
  }
  widths.sort((a, b) => a - b);
  const col = widths[Math.floor(widths.length / 2)] || 5;
  rows.sort((a, b) => b.y - a.y);
  const lines = rows.map((r) => {
    r.items.sort((a, b) => a.x - b.x);
    let out = '';
    let end = null;
    for (const it of r.items) {
      const cw = it.s.length ? Math.max(it.w / it.s.length, it.h * 0.35) : it.h * 0.5;
      let sep = 0;
      if (end != null) {
        const gap = it.x - end;
        if (gap > cw * 2.2) sep = 3;
        else if (gap > cw * 0.25 && !out.endsWith(' ') && !it.s.startsWith(' ')) sep = 1;
      }
      if (end == null || sep === 3) sep = Math.max(sep, Math.round((it.x - x0) / col) - out.length);
      out += ' '.repeat(Math.max(0, sep)) + it.s;
      end = it.x + it.w;
    }
    return out.replace(/\s+$/, '');
  });
  const filled = lines.filter(Boolean);
  const indent = filled.length ? Math.min(...filled.map((l) => l.length - l.trimStart().length)) : 0;
  return indent > 0 ? lines.map((l) => l.slice(indent)) : lines;
}

const EDGE = 15;
const HASH = /\b[0-9a-f]{24,}\b/gi;
// material e método pertencem ao exame de baixo: nunca saem como cabeçalho repetido
const KEEP = /^(material|amostra|m[eé]todo|metodologia)\b/i;

/**
 * Cabeçalho e rodapé que se repetem em toda página (laboratório, paciente, endereço) saem a partir da segunda vez:
 * a linha sai quando está nas 15 primeiras ou últimas linhas da página, aparece em pelo menos 3 páginas e já estava
 * na borda da página anterior. Códigos de verificação longos viram "…".
 */
export function dropRepeats(pages) {
  const norm = (l) => l.trim().replace(/\s+/g, ' ');
  const edges = pages.map((p) => new Set([...p.slice(0, EDGE), ...p.slice(-EDGE)].map(norm).filter(Boolean)));
  const count = new Map();
  for (const e of edges) for (const l of e) count.set(l, (count.get(l) || 0) + 1);
  return pages.map((p, i) =>
    p
      .filter((l, j) => {
        const k = norm(l);
        const edge = j < EDGE || j >= p.length - EDGE;
        return !(i > 0 && edge && k && !KEEP.test(k) && (count.get(k) || 0) >= 3 && edges[i - 1].has(k));
      })
      .map((l) => l.replace(HASH, '…')),
  );
}

export async function pdfToText(arrayBuffer) {
  const lib = await loadPdf();
  const doc = await lib.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    pages.push(layoutLines(tc.items));
  }
  return dropRepeats(pages).map((p) => p.join('\n')).join('\n\n');
}

/** Palavras que todo laudo tem: texto sem nenhuma delas é lixo (fonte sem mapa de caracteres). */
const REPORT_WORDS = /(^|[^a-zà-ú])(de|da|do|e|em|para|com|resultado|refer[eê]ncia|valor(es)?|exame|material|m[eé]todo|coleta|paciente|data|mg|dl|ml)(?=[^a-zà-ú]|$)/gi;

/** true quando o texto do PDF dá para ler (e não é PDF escaneado ou com fonte sem mapa). */
export function usableText(text) {
  return text.replace(/\s/g, '').length >= 40 && (text.match(REPORT_WORDS) || []).length >= 3;
}

// ----------------------------------------------------------------- IMAGENS PARA A IA
// Maior tamanho que o Claude lê sem reduzir: lado maior até 2576 px e até 4784 blocos de 28×28 px.
function visionSize(w, h) {
  const k = Math.min(1, 2576 / Math.max(w, h), Math.sqrt((4784 * 28 * 28) / (w * h)));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) };
}

function canvasToJpeg(canvas) {
  const url = canvas.toDataURL('image/jpeg', 0.9);
  return { media_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
}

/** Páginas do PDF (escaneado) como JPEG em base64, até `max` páginas. */
export async function pdfToImages(arrayBuffer, max = 20) {
  const lib = await loadPdf();
  const doc = await lib.getDocument({ data: arrayBuffer }).promise;
  const out = [];
  for (let n = 1; n <= Math.min(doc.numPages, max); n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const { w } = visionSize(base.width * 4, base.height * 4);
    const viewport = page.getViewport({ scale: w / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    out.push(canvasToJpeg(canvas));
  }
  return out;
}

/** Foto do laudo como JPEG em base64, no tamanho que o Claude lê sem reduzir (já endireitada pela orientação EXIF). */
export async function imageToJpeg(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const { w, h } = visionSize(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return canvasToJpeg(canvas);
}

// ----------------------------------------------------------------- OCR
let tesseractPromise = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error('Não foi possível carregar o OCR (Tesseract.js). Verifique a conexão.'));
      document.head.appendChild(s);
    });
  }
  return tesseractPromise;
}

export async function imageToText(file, onProgress) {
  const T = await loadTesseract();
  const { data } = await T.recognize(file, 'por', {
    logger: (m) => onProgress && m.status && onProgress(m.status, m.progress || 0),
  });
  return data.text;
}

// ----------------------------------------------------------------- METADADOS
const DATE_RE = /(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/;
export function toISO(d, m, y) {
  y = +y; if (y < 100) y += 2000;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseMeta(text) {
  const meta = {};
  const t = text;
  const sx = t.match(/(sexo|g[eê]nero)\s*:?\s*(fem|masc|f\b|m\b)/i);
  if (sx) meta.sex = /^f/i.test(sx[2]) ? 'F' : 'M';
  const dob = t.match(/(data\s*(de\s*)?nascimento|nascimento|d\.?\s*n\.?|dn)\s*:?\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/i);
  if (dob) meta.dob = toISO(dob[3], dob[4], dob[5]);
  const ag = t.match(/idade\s*:\s*(\d{1,3})\s*(a\b|anos?)?/i) || t.match(/\|\s*(\d{1,3})\s*anos/i);
  if (ag) meta.age = +ag[1];
  const nm = t.match(/paciente\s*:\s*([A-ZÀ-Ý][A-ZÀ-Ý' ]{3,60})/);
  if (nm) meta.name = nm[1].trim().replace(/\s{2,}.*$/, '');
  const pw = t.match(/\bpeso\s*:?\s*(\d{2,3}(?:[.,]\d)?)\s*kg/i);
  if (pw) meta.weight = parseFloat(pw[1].replace(',', '.'));
  const ht = t.match(/\baltura\s*:?\s*(\d[.,]\d{2})\s*(m|cm)?/i);
  if (ht) meta.height = Math.round(parseFloat(ht[1].replace(',', '.')) * 100);
  const dc = t.match(/(data\s*((\/|e)\s*hora\s*)?(da\s*|de\s*)?coleta|coleta\s*\/\s*recebimento|data\s*do\s*exame|data\s*de\s*realiza[cç][aã]o|data\s*do\s*laudo|realizado\s*em|data\s*:)[^0-9\n]{0,25}(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/i);
  if (dc) meta.date = toISO(dc[5], dc[6], dc[7]);
  if (!meta.age && meta.dob) {
    const ref = meta.date ? new Date(meta.date) : new Date();
    const b = new Date(meta.dob);
    meta.age = ref.getFullYear() - b.getFullYear() - (ref < new Date(ref.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
  }
  return meta;
}

// ----------------------------------------------------------------- NÚMEROS
const QUAL_START = /^(n[aã]o\s*reagente|reagente|negativ|positiv|ausentes?|aus[eê]ncia|presentes?|tra[cç]os|normal|indetect|detectad|n[aã]o\s*detect|raras?|raros|numeros|inumer|incont|algumas|frequentes|amostra|indeterminado|\+|amarel|limpid|turv|n[aã]o\s*foram|vide|inferior|superior|menor|maior|<|>|≤|≥)/i;
const NUM_TOKEN = /^([<>≤≥]|inferior\s*a|superior\s*a|menor\s*(que|do\s*que)|maior\s*(que|do\s*que)|at[eé])?\s*(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(.*)$/i;

function numCandidates(s) {
  if (s.includes(',')) return [parseFloat(s.replace(/\./g, '').replace(',', '.'))];
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return [parseFloat(s.replace(/\./g, '')), parseFloat(s)];
  return [parseFloat(s)];
}

function tokenize(cell) {
  const c = cell.trim().replace(/^resultado\s*:?\s*/i, '');
  const m = c.match(NUM_TOKEN);
  if (!m) return null;
  let cmp = null;
  if (m[1]) cmp = /^(<|≤|inferior|menor|at)/i.test(m[1]) ? '<' : '>';
  return { nums: numCandidates(m[4]), unit: (m[5] || '').replace(/\s+\d.*$/, '').trim(), cmp, raw: c };
}

const RANGE_RE = /\d\s*(a|-|–|at[eé])\s*\d/i;

function convert(def, v, unit) {
  if (def.cv) for (const c of def.cv) if (c.re.test(unit)) return c.fn ? c.fn(v) : v * c.f;
  if (def.scale) for (const s of def.scale) {
    if (s.max != null && v <= s.max) return v * s.f;
    if (s.min != null && v >= s.min) return v * s.f;
  }
  return v;
}

function pickNumber(def, cells) {
  const toks = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (def.urineCount) {
      const nc = stripAccents(c);
      if (/^(raros?|raras?|ausentes?|nao\s*(foram|se)|negativ)/.test(nc)) return { v: 0, unit: def.u, raw: c };
      if (/^(numeros|inumer|incont|campo\s*repleto|maci)/.test(nc)) return { v: 200000, unit: def.u, raw: c };
      const r = nc.match(/(\d+)\s*(a|-|–)\s*(\d+)\s*(.*)/);
      if (r) { const per = /campo|p\/c|hpf/.test(r[4]); return { v: +r[3] * (per ? (def.k === 'u_leuco' ? 2000 : 3333) : 1), unit: def.u, raw: c }; }
    } else if (i > 0 && RANGE_RE.test(c)) continue;
    const t = tokenize(c);
    if (t) toks.push(t);
    if (toks.length >= 3) break;
  }
  if (!toks.length) return null;
  let tok = toks[0];
  let pctOnly = false;
  if (def.pref) {
    const abs = toks.find((t) => !/%/.test(t.unit) && def.pref.test(' ' + t.unit));
    if (abs) tok = abs; else if (/%/.test(toks[0].unit)) pctOnly = true;
  } else if (def.u !== '%' && /%/.test(toks[0].unit) && toks.find((t) => !/%/.test(t.unit))) {
    tok = toks.find((t) => !/%/.test(t.unit));
  } else if (def.u === '%') {
    tok = toks.find((t) => /%/.test(t.unit)) || toks[0];
  }
  let unit = tok.unit;
  let best = null;
  for (const n of tok.nums) {
    let v = pctOnly ? n : convert(def, n, unit);
    if (def.urineCount && /campo|p\/c|hpf/i.test(unit)) v = n * (def.k === 'u_leuco' ? 2000 : 3333);
    if (!def.pl || (v >= def.pl[0] && v <= def.pl[1])) { best = v; break; }
    if (best == null) best = v;
  }
  if (best == null || Number.isNaN(best)) return null;
  return { v: best, unit, cmp: tok.cmp, pctOnly, raw: tok.raw };
}

// ----------------------------------------------------------------- LABS
const HEADER_URINA = /(urina\s*tipo|urina\s*(i|1)\b|^\s*eas\b|sumario\s*de\s*urina|urinalise|elementos\s*anormais|sedimento(scopia| urinario| quantitativo)?|exame\s*(fisico|quimico)\s*(da urina)?|caracteres\s*fisicos)/i;
const HEADER_FEZES = /(parasitolog|^\s*fezes|coprolog|coprocult|sangue oculto)/i;
const HEADER_SANGUE = /(hemograma|eritrograma|leucograma|bioquimic|perfil\s*lipidico|coagulograma)/i;

function matCtx(m) { return /urina/.test(m) ? 'urina' : /fezes/.test(m) ? 'fezes' : 'sangue'; }
function looksQual(s) { return QUAL_START.test(stripAccents(s).trim()); }
function urineLike(s) { return /campo|p\/c|\/ml\b|^\s*(\+|negativ|ausente|tracos|positiv|raros?|numeros)/i.test(stripAccents(s)); }

function splitLabel(line) {
  const trimmed = line.trim().replace(/^[-–•*·]\s*/, '');
  let cells = trimmed.split(/\s{2,}|\t/).map((c) => c.trim()).filter(Boolean);
  let label = cells[0] || '';
  let rest = cells.slice(1);
  // rótulo e valor na mesma célula ("Hemoglobina: 12,6 g/dL") ou texto com espaço simples
  const VAL = String.raw`((?:[<>≤≥]\s*)?\d[\d.,]*(?![\/\d])\s*.*|(?:n[aã]o\s+reagente|reagente|negativ|positiv|ausente|presente|tra[cç]os|normal|inferior a|superior a|\++(?=\s|$)).*)$`;
  const can = cells.length === 1 || /:\s*\S/.test(label);
  // prioridade para "Rótulo: valor" (ex.: "CA 125: 118,70 U/mL")
  const m = can && (label.match(new RegExp(String.raw`^([^:]{2,80}?[a-zA-ZÀ-ÿ0-9)\]%.])\s*:\s*` + VAL, 'i')) || label.match(/^(.*?[a-zA-ZÀ-ÿ)\]%.])\s*[:.…]*\s+((?:[<>≤≥]\s*)?\d[\d.,]*(?![\/\d])\s*.*|(?:n[aã]o\s+reagente|reagente|negativ|positiv|ausente|presente|tra[cç]os|normal|inferior a|superior a|\++(?=\s|$)).*)$/i));
  if (m && (!/\d\s*$/.test(m[1]) || /:/.test(label.slice(m[1].length, m[1].length + 3)))) {
    label = m[1];
    rest = [m[2], ...rest];
  }
  // remove o sufixo ':' e reticências
  label = label.replace(/[:.…]+\s*$/, '').trim();
  return { label, rest };
}

function matchDefs(label) {
  const nl = stripAccents(label).replace(/\s+/g, ' ').trim();
  if (!nl || nl.length > 90) return [];
  if (nl.split(' ').length > 10) return [];
  if ((nl.match(/,/g) || []).length > 2) return [];
  const out = [];
  for (const d of LABS) {
    let best = null;
    for (const re of d.re) {
      const m = nl.match(re);
      if (m && m.index <= 28 && (!best || m.index < best.pos || (m.index === best.pos && m[0].length > best.len))) best = { d, len: m[0].length, pos: m.index };
    }
    if (best) out.push(best);
  }
  // prefere aliases que começam mais cedo e são mais longos
  out.sort((a, b) => a.pos - b.pos || b.len - a.len);
  return out;
}

export function parseLabs(text, fileMeta = {}) {
  // "35,70 % 1864 µL" (percentual e absoluto na mesma célula) -> duas células
  const lines = text.split(/\r?\n/).map((l) => l.replace(/(\d\s*%)[ \t]+(?=\d)/g, '$1   '));
  const items = [];
  let ctx = 'sangue';
  let curDate = fileMeta.date || null;
  const headers = [];
  const seen = new Set();

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    const n = stripAccents(raw).trim();

    const mat = n.match(/^material\s*:?\s*(.+)/);
    if (mat) { ctx = matCtx(mat[1]); continue; }
    const dm = n.match(/(data\s*((\/|e)\s*hora\s*)?(da\s*|de\s*)?coleta|coleta\s*\/\s*recebimento|data\s*do\s*exame|data\s*de\s*realizacao)[^0-9]{0,25}(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (dm) { curDate = toISO(dm[5], dm[6], dm[7]); continue; }
    const nc = n.replace(/\s+/g, ' ');
    if (HEADER_URINA.test(nc) && nc.length < 90) ctx = 'urina';
    else if (HEADER_FEZES.test(nc) && nc.length < 90) ctx = 'fezes';
    else if (HEADER_SANGUE.test(nc) && nc.length < 90) ctx = 'sangue';
    if (!/\d/.test(raw) && raw.trim().length < 80 && raw.trim() === raw.trim().toUpperCase() && /[A-Z]/.test(raw)) {
      headers.push(n); if (headers.length > 3) headers.shift();
    }

    const { label, rest } = splitLabel(raw);
    let cands = matchDefs(label);
    if (!cands.length) continue;

    // encontra o(s) valor(es)
    let valCells = rest.filter(Boolean);
    let consumed = false;
    // "Material: Urina 24 horas" logo abaixo do nome: o exame é desse material (não o do sangue de mesmo nome)
    let material = null;
    if (!valCells.length || !(tokenize(valCells[0]) || looksQual(valCells[0]))) {
      // rótulo isolado: valor nas linhas seguintes ("Resultado: ...") ou na anterior (layout em coluna)
      valCells = [];
      for (let j = i + 1; j <= Math.min(i + 6, lines.length - 1); j++) {
        const lj = lines[j].trim();
        if (!lj) continue;
        const isRes = /^(resultado|[ií]ndice)/i.test(lj);
        const lc = lj.replace(/^(resultado|[ií]ndice( da amostra)?)\s*:?\s*/i, '').split(/\s{2,}|\t/).filter(Boolean);
        if (!isRes && (/^(inferior|superior|at[eé]|de\s*\d|maior|menor|vide|confira)/i.test(lc[0] || '') || /^\s{90,}/.test(lines[j]))) continue;
        if (lc.length && (tokenize(lc[0]) || looksQual(lc[0])) && !matchDefs(splitLabel(lj).label).length) { valCells = lc; consumed = j === i + 1; break; }
        const mj = stripAccents(lj).match(/^material\s*:?\s*(.+)/i);
        if (mj) { material = matCtx(mj[1]); continue; }
        if (/^(resultado|m[eé]todo|r\s?e\s?s\s?u|data d)/i.test(lj)) continue;
        if (matchDefs(splitLabel(lj).label).length) break;
        break;
      }
      if (!valCells.length && i > 0) {
        const lp = lines[i - 1].trim();
        const lc = lp.split(/\s{2,}|\t/).filter(Boolean);
        const tk = lc.length && tokenize(lc[0]);
        if (tk && /[a-zµ%\/]/i.test(tk.unit) && !RANGE_RE.test(lc[0]) && !/:/.test(lc[0])) valCells = lc;
      }
    }
    if (!valCells.length) continue;
    const firstVal = valCells[0];
    const isQual = looksQual(firstVal) && !tokenize(firstVal);
    const here = material || ctx;
    const uLike = urineLike(firstVal) || here === 'urina';
    // resultado por 24 horas só vale para exame de 24 horas (cálcio de urina de 24 h não é cálcio do sangue)
    const per24 = /\/\s*24\s*h/i.test(valCells.filter((c) => !RANGE_RE.test(c)).join(' '));

    // desambiguação por contexto (sangue x urina x fezes)
    cands = cands.filter(({ d }) => {
      if (d.sec && !d.sec.test(headers.join(' | ') + ' ' + stripAccents(lines.slice(Math.max(0, i - 4), i).join(' ')))) return false;
      if (per24 && !/24\s*h/i.test(d.u || '') && d.t !== 'q') return false;
      if (d.ctx === 'any' || d.uOnly) return true;
      if (d.ctx === 'urina') return uLike;
      if (d.ctx === 'fezes') return here === 'fezes';
      // exame de sangue
      if (material && material !== 'sangue') return false;
      if (ctx === 'urina' && (isQual || urineLike(firstVal))) return false;
      return true;
    });
    if (!cands.length) continue;
    const def = cands[0].d;

    const item = { key: def.k, name: def.n, date: curDate, category: 'lab', group: def.g, organs: def.o, line: raw.trim(), src: fileMeta.source };
    const labRef = valCells.slice(1).find((c) => RANGE_RE.test(c) || /inferior|superior|ate\b|até/i.test(c));
    if (labRef) item.labRef = labRef;

    if (def.t === 'q') {
      item.text = valCells[0].slice(0, 120);
    } else {
      if (isQual && def.qualMap) {
        item.value = /n[aã]o\s*reagente|negativ/i.test(firstVal) ? def.qualMap.neg : def.qualMap.pos; item.unit = def.u;
      } else {
        const pk = pickNumber(def, valCells);
        if (!pk) { if (isQual) { item.text = firstVal; } else continue; }
        else {
          item.value = pk.v; item.unit = pk.pctOnly ? '%' : def.u; item.rawUnit = pk.unit; item.cmp = pk.cmp; item.pctOnly = pk.pctOnly;
        }
      }
    }
    const sig = `${item.key}|${item.date}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    items.push(item);
    if (consumed) i++;
  }
  return items;
}
