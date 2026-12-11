// =============================================================================
// Interface principal: carrega laudos, interpreta, pinta o boneco 3D,
// lista resultados, evolução temporal, calculadora de insulina e configurações.
// Nenhum dado de exame é persistido: tudo fica em memória até fechar a página.
// =============================================================================
import { ORGANS, BY_KEY, GROUP_ORDER, stripAccents } from './refs.js';
import { pdfToText, pdfToImages, imageToJpeg, imageToText, usableText, parseMeta, parseLabs } from './parser.js';
import { isImagingOrEcg, parseImaging } from './imaging.js';
import { evaluate, addDerived, fmtNum, LEVEL_LABEL, colorOf } from './engine.js';
import { createBody } from './body3d.js';
import { renderInsulin, syncInsulin } from './insulin.js';
import { aiInterpret, saveToSheet, pingScript, DEFAULT_MODEL, fmtUsd, modelName } from './ai.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => (!d ? 's/ data' : /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : esc(d));
const RANK = (ev) => (ev.refer ? 2 + ev.s : ev.info ? -0.5 : ev.s);

// ------------------------------------------------------------------ ESTADO
const SKEY = 'rx3d.settings';
const settings = Object.assign({ mode: 'local', apiKey: '', model: '', scriptUrl: '', scriptToken: '', merge: true, strip: true }, JSON.parse(localStorage.getItem(SKEY) || '{}'));
const saveSettings = () => localStorage.setItem(SKEY, JSON.stringify(settings));

const state = {
  docs: [], // {id, name, meta, items, via}
  patient: { sex: '', age: null, weight: null, height: null },
  touched: {}, // campos do paciente editados à mão
  organ: null, // órgão selecionado (filtro)
  rows: [], // itens avaliados (visão atual)
  all: [], // todos os itens avaliados (todas as datas)
};
let docSeq = 0;

// ------------------------------------------------------------------ BONECO
const body = createBody($('#body3d'), {
  onHover(id, ev) { showOrganTip(id, ev); },
  onSelect(id) { selectOrgan(id && id === state.organ ? null : id); },
});
body.setSkin(+$('#skin').value);

// ------------------------------------------------------------------ ABAS
$$('.tab').forEach((b) => b.addEventListener('click', () => {
  $$('.tab').forEach((x) => x.classList.toggle('active', x === b));
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + b.dataset.tab));
  if (b.dataset.tab === 'exames') window.dispatchEvent(new Event('resize'));
  if (b.dataset.tab === 'insulina') syncInsulin($('#insulin'), insulinPatient());
}));

// ------------------------------------------------------------------ PACIENTE
const PF = { sex: '#p-sex', age: '#p-age', weight: '#p-weight', height: '#p-height' };
for (const [k, sel] of Object.entries(PF)) {
  $(sel).addEventListener('input', () => {
    const v = $(sel).value;
    state.touched[k] = v !== '';
    state.patient[k] = k === 'sex' ? v : v === '' ? null : parseFloat(v.replace(',', '.'));
    patientChanged();
  });
}
function fillPatientFromDocs() {
  const metas = [...state.docs].sort((a, b) => (a.meta.date || '').localeCompare(b.meta.date || '')).map((d) => d.meta);
  for (const k of Object.keys(PF)) {
    if (state.touched[k]) continue;
    let v = null;
    for (const m of metas) if (m[k] != null && m[k] !== '') v = m[k]; // o mais recente vence
    state.patient[k] = v ?? (k === 'sex' ? '' : null);
    $(PF[k]).value = v ?? '';
  }
  // nomes divergentes?
  const names = [...new Set(state.docs.map((d) => d.meta.name).filter(Boolean).map((n) => stripAccents(n).replace(/\s+/g, ' ').trim()))];
  const pn = $('#p-name');
  if (names.length > 1) { pn.textContent = '⚠ Laudos de pacientes com nomes diferentes'; pn.className = 'pname warn'; }
  else { pn.textContent = ''; pn.className = 'pname'; }
}
function bmiText() {
  const { weight: w, height: h } = state.patient;
  if (!w || !h) return '';
  const b = w / (h / 100) ** 2;
  const c = b < 18.5 ? 'baixo peso' : b < 25 ? 'eutrofia' : b < 30 ? 'sobrepeso' : b < 35 ? 'obesidade I' : b < 40 ? 'obesidade II' : 'obesidade III';
  return `IMC ${b.toFixed(1).replace('.', ',')} kg/m² (${c})`;
}
function patientChanged() {
  $('#p-bmi').textContent = bmiText();
  body.setPatient({ sex: state.patient.sex || 'F', weight: state.patient.weight, height: state.patient.height });
  refresh();
}

// ------------------------------------------------------------------ CONFIG
const modeSel = $('#mode');
function syncModeUI() {
  modeSel.value = settings.mode;
  $$('input[name=cfg-mode]').forEach((r) => (r.checked = r.value === settings.mode));
}
modeSel.addEventListener('change', () => { settings.mode = modeSel.value; saveSettings(); syncModeUI(); checkModeReady(); });
$$('input[name=cfg-mode]').forEach((r) => r.addEventListener('change', () => { settings.mode = r.value; saveSettings(); syncModeUI(); }));
const CFG = { '#cfg-key': 'apiKey', '#cfg-model': 'model', '#cfg-url': 'scriptUrl', '#cfg-token': 'scriptToken' };
for (const [sel, k] of Object.entries(CFG)) { $(sel).value = settings[k] || ''; $(sel).addEventListener('change', () => { settings[k] = $(sel).value.trim(); saveSettings(); }); }
$('#cfg-model').placeholder = DEFAULT_MODEL;
$('#cfg-merge').checked = settings.merge; $('#cfg-merge').addEventListener('change', (e) => { settings.merge = e.target.checked; saveSettings(); });
$('#cfg-strip').checked = settings.strip; $('#cfg-strip').addEventListener('change', (e) => { settings.strip = e.target.checked; saveSettings(); });
$('#cfg-forget').addEventListener('click', () => { localStorage.removeItem(SKEY); location.reload(); });
$('#cfg-test').addEventListener('click', async () => {
  const out = $('#cfg-test-out'); out.textContent = 'Testando…';
  try { const r = await pingScript(settings); out.textContent = r.ok ? `Conectado ✓ ${r.ia ? '(IA disponível)' : '(sem chave da IA – só salvar)'}` : 'Erro: ' + (r.error || '?'); }
  catch (e) { out.textContent = 'Falhou: ' + e.message; }
});
function checkModeReady() {
  if (settings.mode === 'claude' && !settings.apiKey) setStatus('Modo IA: informe a chave da API em ⚙︎ Configurações (enquanto isso, a leitura local é usada).', true);
  else if (settings.mode === 'appsscript' && (!settings.scriptUrl || !settings.scriptToken)) setStatus('Modo Apps Script: informe URL e token em ⚙︎ Configurações (enquanto isso, a leitura local é usada).', true);
  else setStatus('');
}
syncModeUI();

// ------------------------------------------------------------------ ARQUIVOS
const drop = $('#drop');
$('#files').addEventListener('change', (e) => { handleFiles([...e.target.files]); e.target.value = ''; });
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
drop.addEventListener('drop', (e) => handleFiles([...e.dataTransfer.files]));
document.addEventListener('paste', (e) => {
  if (e.target.closest('input,textarea')) return;
  const f = [...(e.clipboardData?.files || [])];
  if (f.length) handleFiles(f);
});
$('#btn-paste').addEventListener('click', async () => {
  const t = await reviewText('', 'Colar texto do laudo', 'Cole aqui o texto do laudo (laboratório, imagem ou ECG).');
  if (t && t.trim()) await interpret(t, 'Texto colado');
});
$('#btn-clear').addEventListener('click', () => {
  if (!state.docs.length || !confirm('Remover todos os exames carregados?')) return;
  state.docs = []; state.touched = {}; state.organ = null; fillPatientFromDocs(); renderDocs(); patientChanged();
});

function setStatus(msg, err = false) { const s = $('#status'); s.textContent = msg; s.classList.toggle('err', !!err); }

const aiReady = () => (settings.mode === 'claude' && settings.apiKey) || (settings.mode === 'appsscript' && settings.scriptUrl && settings.scriptToken);
const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp|gif|heic)$/i.test(f.name || '');

async function handleFiles(files) {
  // fotos escolhidas juntas são páginas do mesmo laudo: com IA vão numa leitura só (Claude Sonnet 5.5)
  const photos = files.filter(isImage);
  if (photos.length && aiReady()) {
    const name = photos.length > 1 ? `${photos.length} fotos (${photos[0].name || 'foto'}…)` : photos[0].name || 'foto';
    try {
      setStatus(`Preparando ${name}…`);
      await interpretImages(await Promise.all(photos.map(imageToJpeg)), name);
    } catch (e) {
      console.error(e);
      setStatus(`IA indisponível para a foto (${e.message}). Usando o OCR local…`, true);
      for (const f of photos) await ocrFile(f);
    }
  } else for (const f of photos) await ocrFile(f);

  for (const f of files.filter((x) => !isImage(x))) {
    try {
      const name = f.name || 'arquivo';
      if (/\.pdf$/i.test(name) || f.type === 'application/pdf') {
        setStatus(`Lendo ${name}…`);
        const buf = await f.arrayBuffer();
        const text = await pdfToText(buf.slice(0));
        if (usableText(text)) { await interpret(text, name); continue; }
        // PDF escaneado (ou com fonte sem mapa de caracteres): as páginas vão como imagem para o Claude Sonnet 5.5
        if (!aiReady()) { setStatus(`${name}: PDF sem texto legível (escaneado). Ative um modo de IA em ⚙︎ Configurações para ler as páginas como imagem, ou envie fotos das páginas para o OCR.`, true); continue; }
        setStatus(`${name}: PDF escaneado – preparando as páginas…`);
        await interpretImages(await pdfToImages(buf), name);
      } else {
        await interpret(await f.text(), name);
      }
    } catch (e) {
      console.error(e);
      setStatus(`Erro ao ler ${f.name}: ${e.message}`, true);
    }
  }
}

async function ocrFile(f) {
  const name = f.name || 'foto';
  try {
    setStatus(`Reconhecendo texto (OCR) de ${name}… a 1ª vez baixa o modelo de português (~10 MB).`);
    const text = await imageToText(f, (st, p) => setStatus(`OCR ${name}: ${st} ${Math.round(p * 100)}%`));
    setStatus('');
    const rev = await reviewText(text, `Revisar OCR – ${name}`, 'Confira e corrija o texto reconhecido antes de interpretar (principalmente números, vírgulas e unidades).');
    if (rev && rev.trim()) await interpret(rev, name);
  } catch (e) {
    console.error(e);
    setStatus(`Erro ao ler ${name}: ${e.message}`, true);
  }
}

// foto ou PDF escaneado: só a IA lê (o leitor local precisa de texto)
async function interpretImages(images, name) {
  setStatus(`Lendo ${name} com ${modelName(settings.model) || 'Claude Sonnet 5.5'} (imagem)…`);
  const out = await aiInterpret({ images }, settings);
  const meta = { ...out.meta };
  const items = out.items.map((i) => ({ ...i, date: i.date || meta.date || null }));
  const ai = { model: out.model, cost: out.cost };
  setStatus(items.length ? `${name}: ${items.length} resultados lidos (${aiLabel(ai)}). Confira os números com o laudo.` : `${name}: a IA não achou resultados nas imagens.`, !items.length);
  state.docs.push({ id: ++docSeq, name, meta, items, via: 'IA (imagem)', img: false, ai });
  fillPatientFromDocs();
  renderDocs();
  patientChanged();
}

const aiLabel = (ai) => [modelName(ai.model), ai.cost != null ? fmtUsd(ai.cost) : ''].filter(Boolean).join(' · ');

function reviewText(text, title, sub) {
  const d = $('#dlg-text');
  $('#dlg-title').textContent = title; $('#dlg-sub').textContent = sub; $('#dlg-ta').value = text;
  d.showModal();
  return new Promise((res) => d.addEventListener('close', () => res(d.returnValue === 'ok' ? $('#dlg-ta').value : null), { once: true }));
}

// remove identificadores antes de enviar à IA
function scrub(text, meta) {
  let t = text.replace(/^.*\b(paciente|nome|cpf|rg|cns|cart[aã]o\s*sus|prontu[aá]rio|atendimento|requisi[cç][aã]o|ordem|protocolo|endere[cç]o|telefone|m[eé]dico|solicitante|conv[eê]nio)\b\s*[:.].*$/gim, (l) => {
    const keep = l.match(/(sexo|idade|data\s*de\s*nascimento|nascimento|peso|altura)\s*:?\s*[^\s]+(\s*(anos|kg|cm|m))?/gi);
    return keep ? keep.join('   ') : '';
  });
  t = t.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf]');
  if (meta.name) for (const part of [meta.name, ...meta.name.split(/\s+/).filter((w) => w.length > 3)]) t = t.split(part).join('[nome]');
  return t;
}

async function interpret(text, name) {
  const meta = parseMeta(text);
  const img = isImagingOrEcg(text);
  let items = img ? parseImaging(text, meta) : parseLabs(text, meta);
  let via = 'local'; let aiErr = false; let ai = null;
  if (aiReady()) {
    setStatus(`Interpretando ${name} com ${modelName(settings.model) || 'Claude Haiku 5.5'}…`);
    try {
      const out = await aiInterpret({ text: settings.strip ? scrub(text, meta) : text }, settings);
      ai = { model: out.model, cost: out.cost };
      for (const [k, v] of Object.entries(out.meta)) if (meta[k] == null && k !== 'name') meta[k] = v;
      const aiItems = out.items.map((i) => ({ ...i, date: i.date || meta.date || null }));
      if (settings.merge) {
        const have = new Set(items.map((i) => `${i.key}|${i.date}`));
        const organCat = new Set(items.filter((i) => i.category !== 'lab').flatMap((i) => i.organs.map((o) => `${i.category}|${o}`)));
        const map = { imagem: 'imaging', ecg: 'ecg' };
        for (const a of aiItems) {
          if (a.key.startsWith('ai:')) {
            if (a.category !== 'lab' && a.organs.some((o) => organCat.has(`${map[a.category] || a.category}|${o}`) || organCat.has(`${a.category}|${o}`))) continue;
          } else if (have.has(`${a.key}|${a.date}`)) continue;
          items.push(a);
        }
        via = 'local+IA';
      } else { items = aiItems; via = 'IA'; }
      setStatus('');
    } catch (e) {
      console.error(e);
      aiErr = true;
      setStatus(`IA indisponível (${e.message}). Usada a leitura local.`, true);
    }
  } else if (settings.mode !== 'local') checkModeReady();
  if (!items.length) setStatus(`${name}: nenhum resultado reconhecido. Tente “Colar texto” e revisar, ou o modo IA.`, true);
  else if (!aiErr) setStatus(`${name}: ${items.length} resultados lidos${ai ? ` (${aiLabel(ai)})` : ''}.`);
  for (const it of items) if (!it.date) it.date = meta.date || null;
  state.docs.push({ id: ++docSeq, name, meta, items, via, img, ai });
  fillPatientFromDocs();
  renderDocs();
  patientChanged();
}

function renderDocs() {
  const paid = state.docs.filter((d) => d.ai);
  const total = paid.reduce((t, d) => t + (d.ai.cost || 0), 0);
  const unknown = paid.some((d) => d.ai.cost == null);
  $('#docs').innerHTML = state.docs.map((d) => `<div class="doc"><span>${d.img ? '🩻' : '🧪'}</span><span class="nm" title="${esc(d.name)}">${esc(d.name)}</span><span class="muted">${fmtDate(d.meta.date)} · ${d.items.length} itens${d.via !== 'local' ? ' · ' + d.via : ''}${d.ai ? ` · <span title="${esc(modelName(d.ai.model))} – custo pelos tokens que a API cobrou">${d.ai.cost != null ? fmtUsd(d.ai.cost) : esc(modelName(d.ai.model))}</span>` : ''}</span><button data-rm="${d.id}" title="Remover">✕</button></div>`).join('')
    + (paid.length ? `<div class="doc-cost muted small" title="Soma do custo de IA dos laudos carregados (pelos tokens que a API cobrou)">Custo de IA dos laudos: <b>${fmtUsd(total)}</b>${unknown ? ' + modelo sem preço conhecido' : ''}</div>` : '');
  $$('#docs [data-rm]').forEach((b) => b.addEventListener('click', () => {
    state.docs = state.docs.filter((d) => d.id !== +b.dataset.rm); fillPatientFromDocs(); renderDocs(); patientChanged();
  }));
}

// ------------------------------------------------------------------ AVALIAÇÃO
function patientCtx() { return { sex: state.patient.sex || null, age: state.patient.age || null, weight: state.patient.weight, height: state.patient.height }; }

function evaluateAll() {
  const p = patientCtx();
  // último documento carregado vence em caso de mesma chave+data
  const m = new Map();
  for (const d of state.docs) for (const it of d.items) m.set(`${it.key}|${it.date}`, { ...it, doc: d.name });
  const items = addDerived([...m.values()], p);
  state.all = items.map((it) => ({ ...it, ev: evaluate(it, p) }));
  // histórico por chave
  state.hist = {};
  for (const r of state.all) (state.hist[r.key] ||= []).push(r);
  for (const k in state.hist) state.hist[k].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

function currentRows() {
  const f = $('#f-date').value || 'latest';
  if (f === 'latest') return Object.values(state.hist).map((h) => h[h.length - 1]);
  return state.all.filter((r) => (r.date || 's/d') === f);
}

function refresh() {
  evaluateAll();
  // datas
  const dates = [...new Set(state.all.map((r) => r.date || 's/d'))].sort().reverse();
  const sel = $('#f-date'); const cur = sel.value;
  sel.innerHTML = `<option value="latest">Mais recente de cada exame</option>` + dates.map((d) => `<option value="${esc(d)}">${d === 's/d' ? 'Sem data' : fmtDate(d)}</option>`).join('');
  if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
  state.rows = currentRows();
  paintBody();
  renderSummary();
  renderList();
  renderEvo();
  syncInsulin($('#insulin'), insulinPatient());
}

function organStates(rows) {
  const st = {};
  for (const r of rows) for (const o of r.organs || []) {
    const cur = st[o];
    if (!cur || RANK(r.ev) > RANK(cur.ev)) st[o] = { ev: r.ev, color: r.ev.color };
  }
  return st;
}
function paintBody() {
  body.setStates(organStates(state.rows));
  body.highlight(state.organ ? [state.organ] : null);
  $('#organ-title').textContent = state.organ ? ORGANS[state.organ] : '';
}

// ------------------------------------------------------------------ RESUMO
function renderSummary() {
  const el = $('#summary');
  if (!state.rows.length) { el.hidden = true; return; }
  el.hidden = false;
  const cnt = {}; for (const r of state.rows) cnt[r.ev.level] = (cnt[r.ev.level] || 0) + 1;
  const col = { normal: '#2fae63', leve: 'hsl(70,88%,50%)', moderada: 'hsl(35,88%,50%)', grave: 'hsl(2,88%,47%)', encaminhar: '#8b2fd6', info: '#7f8c99' };
  const refs = state.rows.filter((r) => r.ev.refer);
  const byEsp = {}; for (const r of refs) (byEsp[r.ev.refer.esp] ||= []).push(r);
  el.innerHTML = ['encaminhar', 'grave', 'moderada', 'leve', 'normal', 'info'].filter((l) => cnt[l]).map((l) => `<span class="pill" data-lv="${l}"><i style="background:${col[l]}"></i>${LEVEL_LABEL[l]}: <b>${cnt[l]}</b></span>`).join('')
    + (refs.length ? `<div class="refs"><b>Encaminhamentos sugeridos</b><ul>${Object.entries(byEsp).map(([e, rs]) => `<li><b>${esc(e)}</b>: ${rs.map((r) => esc(r.name) + (r.ev.refer.motivo ? ` – ${esc(r.ev.refer.motivo)}` : '')).join('; ')}</li>`).join('')}</ul></div>` : '');
  $$('.pill', el).forEach((p) => p.addEventListener('click', () => {
    $('#f-show').value = p.dataset.lv === 'encaminhar' ? 'ref' : p.dataset.lv === 'normal' || p.dataset.lv === 'info' ? 'all' : 'alt'; renderList();
  }));
}

// ------------------------------------------------------------------ LISTA
function valueHTML(r) {
  if (r.value != null && !Number.isNaN(r.value)) {
    const arrow = r.ev.dir === 'alto' ? ' ↑' : r.ev.dir === 'baixo' ? ' ↓' : '';
    return `${r.cmp ? esc(r.cmp) + ' ' : ''}${fmtNum(r.value)} <small>${esc(r.unit || '')}</small>${arrow}`;
  }
  return `<small>${esc((r.text || '').slice(0, 40))}</small>`;
}

function sparkline(h) {
  const pts = h.filter((x) => x.value != null && !Number.isNaN(x.value));
  if (pts.length < 2) return '';
  const vs = pts.map((x) => x.value); const lo = Math.min(...vs); const hi = Math.max(...vs); const W = 64; const H = 18;
  const xy = pts.map((x, i) => [3 + (i * (W - 6)) / (pts.length - 1), H - 3 - ((x.value - lo) / (hi - lo || 1)) * (H - 6)]);
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.3" points="${xy.map((p) => p.join(',')).join(' ')}"/>${xy.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.3" fill="${pts[i].ev.color}"/>`).join('')}</svg>`;
}

function trendHTML(r) {
  const h = (state.hist[r.key] || []).filter((x) => x.value != null && (x.date || '') <= (r.date || '') && x !== r);
  const prev = h[h.length - 1];
  if (!prev || r.value == null) return '';
  const d = r.value - prev.value;
  const pct = prev.value ? Math.round((d / Math.abs(prev.value)) * 100) : 0;
  const better = RANK(r.ev) < RANK(prev.ev) ? ' (melhorou)' : RANK(r.ev) > RANK(prev.ev) ? ' (piorou)' : '';
  const ar = Math.abs(pct) < 3 ? '→' : d > 0 ? '↗' : '↘';
  return `<span class="trend" title="Anterior: ${fmtNum(prev.value)} em ${fmtDate(prev.date)}">${ar} ${pct > 0 ? '+' : ''}${pct}% vs ${fmtDate(prev.date)}${better}</span>${sparkline([...(state.hist[r.key] || []).filter((x) => (x.date || '') <= (r.date || ''))])}`;
}

function renderList() {
  const list = $('#list');
  const show = $('#f-show').value; const q = stripAccents($('#f-q').value.trim());
  let rows = state.rows;
  if (state.organ) rows = rows.filter((r) => (r.organs || []).includes(state.organ));
  if (show === 'alt') rows = rows.filter((r) => r.ev.s > 0 || r.ev.refer);
  if (show === 'ref') rows = rows.filter((r) => r.ev.refer);
  if (q) rows = rows.filter((r) => stripAccents(r.name + ' ' + (r.group || '') + ' ' + (r.organs || []).map((o) => ORGANS[o]).join(' ')).includes(q));
  const chip = state.organ ? `<div class="grp-h"><span>Órgão: <b>${esc(ORGANS[state.organ])}</b></span><button class="btn ghost" id="clr-organ">mostrar todos ✕</button></div>` : '';
  if (!state.all.length) { list.innerHTML = '<div class="empty">Carregue os laudos para ver os resultados no boneco.</div>'; return; }
  if (!rows.length) {
    list.innerHTML = chip + `<div class="empty">${show !== 'all' ? 'Nenhuma alteração neste filtro. <a href="#" id="show-all">Mostrar todos</a>' : 'Nada encontrado.'}</div>`;
    $('#show-all')?.addEventListener('click', (e) => { e.preventDefault(); $('#f-show').value = 'all'; renderList(); });
    $('#clr-organ')?.addEventListener('click', () => selectOrgan(null));
    return;
  }
  const groups = {};
  for (const r of rows) (groups[r.group || 'Outros'] ||= []).push(r);
  const order = Object.keys(groups).sort((a, b) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99));
  state.listRows = [];
  let html = chip;
  for (const g of order) {
    const rs = groups[g].sort((a, b) => RANK(b.ev) - RANK(a.ev));
    html += `<div class="grp"><div class="grp-h"><span>${esc(g)}</span><span>${rs.length}</span></div>`;
    for (const r of rs) {
      const i = state.listRows.push(r) - 1;
      const lvl = r.ev.refer ? `<span class="badge ref" title="${esc(r.ev.refer.motivo || '')}">Encaminhar: ${esc(r.ev.refer.esp)}</span>` : `<span>${LEVEL_LABEL[r.ev.level]}</span>`;
      html += `<div class="it" data-i="${i}">
        <span class="dot" style="background:${r.ev.color}"></span>
        <span class="nm">${esc(r.name)} ${r.src === 'IA' ? '<span class="ai-tag">IA</span>' : ''}</span>
        <span class="val">${valueHTML(r)}</span>
        <div class="sub">${lvl}${r.ev.ref ? `<span>Ref.: ${esc(r.ev.ref)}</span>` : ''}<span>${fmtDate(r.date)}</span>${trendHTML(r)}</div>
        ${r.ev.crit ? `<div class="crit">Muito ${r.ev.crit.dir}: ${esc(r.ev.crit.limit)} <small>Fonte: ${esc(r.ev.crit.src)}</small></div>` : ''}
        ${r.ev.txt ? `<div class="txt">${esc(r.ev.txt)}</div>` : ''}
        <div class="detail">${r.category !== 'lab' && r.text ? `<div>Laudo: “${esc(r.text)}”</div>` : ''}<div>Lido: ${esc(r.line || '')}</div>${BY_KEY[r.key]?.src ? `<div>Fonte da referência: ${esc(BY_KEY[r.key].src)}</div>` : ''}<div>Órgão(s): ${(r.organs || []).map((o) => esc(ORGANS[o] || o)).join(', ')} · Documento: ${esc(r.doc || '')}</div>${historyHTML(r)}</div>
      </div>`;
    }
    html += '</div>';
  }
  list.innerHTML = html;
  $('#clr-organ')?.addEventListener('click', () => selectOrgan(null));
}

function historyHTML(r) {
  const h = state.hist[r.key] || [];
  if (h.length < 2) return '';
  return `<div>Histórico: ${h.map((x) => `<span style="color:${x.ev.color}">●</span> ${fmtDate(x.date)}: ${x.value != null ? fmtNum(x.value) : esc(x.text || '')}`).join(' · ')}</div>`;
}

// eventos da lista (delegação)
const listEl = $('#list');
listEl.addEventListener('pointerover', (e) => {
  const it = e.target.closest('.it'); if (!it) return;
  const r = state.listRows[+it.dataset.i];
  body.highlight(r.organs || null);
});
listEl.addEventListener('pointerleave', () => body.highlight(state.organ ? [state.organ] : null));
listEl.addEventListener('click', (e) => {
  const it = e.target.closest('.it'); if (!it) return;
  it.classList.toggle('open');
  const r = state.listRows[+it.dataset.i];
  body.highlight(r.organs || null);
  if (r.organs?.[0] && !['sangue', 'imune', 'musculos', 'ossos', 'vasos'].includes(r.organs[0])) body.focus(r.organs[0]);
});
$('#f-date').addEventListener('change', () => { state.rows = currentRows(); paintBody(); renderSummary(); renderList(); });
$('#f-show').addEventListener('change', renderList);
$('#f-q').addEventListener('input', renderList);

function selectOrgan(id) {
  state.organ = id || null;
  paintBody();
  renderList();
  if (id) body.focus(id);
}

// ------------------------------------------------------------------ TOOLTIP DO ÓRGÃO
const tip = $('#tip');
function showOrganTip(id, ev) {
  $$('.it.hl').forEach((x) => x.classList.remove('hl'));
  if (!id) { tip.hidden = true; return; }
  const rows = state.rows.filter((r) => (r.organs || []).includes(id)).sort((a, b) => RANK(b.ev) - RANK(a.ev));
  const alt = rows.filter((r) => r.ev.s > 0 || r.ev.refer);
  const shown = (alt.length ? alt : rows).slice(0, 8);
  tip.innerHTML = `<h4>${esc(ORGANS[id] || id)}</h4>` + (rows.length
    ? shown.map((r) => `<div class="tr"><i style="background:${r.ev.color}"></i><span>${esc(r.name)}${r.ev.refer ? ` <span class="badge ref">${esc(r.ev.refer.esp)}</span>` : ''}${r.ev.txt && r.category !== 'lab' ? `<br><small class="muted">${esc(r.ev.txt.slice(0, 110))}</small>` : ''}</span><b>${r.value != null ? fmtNum(r.value) + ' ' + esc(r.unit || '') : ''}</b></div>`).join('')
      + (rows.length > shown.length ? `<div class="more">${alt.length ? `+ ${rows.length - shown.length} outros (${rows.length - alt.length} normais)` : `+ ${rows.length - shown.length}`} · toque para filtrar</div>` : `<div class="more">${alt.length ? '' : 'Sem alterações · '}toque para filtrar</div>`)
    : '<div class="more">Sem exames para este órgão</div>');
  tip.hidden = false;
  const x = ev?.clientX ?? innerWidth / 2; const y = ev?.clientY ?? innerHeight / 2;
  const w = tip.offsetWidth; const h = tip.offsetHeight;
  const touch = ev?.pointerType === 'touch' || ev?.pointerType === 'pen';
  let left = x + 16; let top = touch ? y - h - 40 : y + 14;
  if (left + w > innerWidth - 8) left = x - w - 16;
  if (left < 8) left = 8;
  if (top + h > innerHeight - 8) top = innerHeight - h - 8;
  if (top < 8) top = Math.min(y + 40, innerHeight - h - 8);
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
  // destaca as linhas correspondentes na lista
  $$('.it').forEach((el) => { const r = state.listRows?.[+el.dataset.i]; if (r && (r.organs || []).includes(id)) el.classList.add('hl'); });
}
document.addEventListener('scroll', () => (tip.hidden = true), { passive: true });

// ------------------------------------------------------------------ CONTROLES DO BONECO
$$('.viewbar [data-view]').forEach((b) => b.addEventListener('click', () => body.view(b.dataset.view)));
$('#explore').addEventListener('change', (e) => body.setExplore(e.target.checked));
$('#skin').addEventListener('input', (e) => body.setSkin(+e.target.value));

// ------------------------------------------------------------------ EVOLUÇÃO
function evoData() {
  const dates = [...new Set(state.all.map((r) => r.date || 's/d'))].sort();
  const keys = Object.keys(state.hist);
  const onlyAlt = $('#evo-alt').checked;
  const rows = keys.map((k) => ({ k, h: state.hist[k], last: state.hist[k][state.hist[k].length - 1] }))
    .filter((x) => !onlyAlt || x.h.some((r) => r.ev.s > 0 || r.ev.refer));
  return { dates, rows };
}
function renderEvo() {
  const el = $('#evo');
  if (!state.all.length) { el.innerHTML = '<div class="empty">Carregue exames de datas diferentes para ver a evolução.</div>'; return; }
  const { dates, rows } = evoData();
  const groups = {};
  for (const r of rows) (groups[r.last.group || 'Outros'] ||= []).push(r);
  const order = Object.keys(groups).sort((a, b) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99));
  let html = `<table><thead><tr><th>Exame</th>${dates.map((d) => `<th>${d === 's/d' ? 's/ data' : fmtDate(d)}</th>`).join('')}<th>Referência</th></tr></thead><tbody>`;
  for (const g of order) {
    html += `<tr class="g"><td colspan="${dates.length + 2}">${esc(g)}</td></tr>`;
    for (const { h, last } of groups[g].sort((a, b) => a.last.name.localeCompare(b.last.name))) {
      html += `<tr><td>${esc(last.name)} <small class="muted">${esc(last.unit || '')}</small></td>`;
      let prev = null;
      for (const d of dates) {
        const r = h.find((x) => (x.date || 's/d') === d);
        if (!r) { html += '<td></td>'; continue; }
        const v = r.value != null ? fmtNum(r.value) : esc((r.text || '').slice(0, 22));
        let delta = '';
        if (prev && prev.value != null && r.value != null && prev.value !== 0) {
          const p = Math.round(((r.value - prev.value) / Math.abs(prev.value)) * 100);
          if (p) delta = `<span class="delta ${p > 0 ? 'up' : 'down'}">${p > 0 ? '+' : ''}${p}%</span>`;
        }
        html += `<td title="${esc(LEVEL_LABEL[r.ev.level])}${r.ev.refer ? ' – ' + esc(r.ev.refer.esp) : ''}"><span class="cell"><i style="background:${r.ev.color}"></i>${v} ${delta}</span></td>`;
        prev = r;
      }
      html += `<td class="muted">${esc(last.ev.ref || '')}</td></tr>`;
    }
  }
  el.innerHTML = html + '</tbody></table>';
}
$('#evo-alt').addEventListener('change', renderEvo);

function exportRows() {
  const p = state.patient;
  const name = state.docs.map((d) => d.meta.name).find(Boolean) || '';
  return state.all.map((r) => ({
    paciente: name, sexo: p.sex || '', idade: p.age || '', data: r.date || '', grupo: r.group || '', exame: r.name,
    valor: r.value != null ? r.value : r.text || '', unidade: r.unit || '', referencia: r.ev.ref || '', nivel: LEVEL_LABEL[r.ev.level],
    encaminhar: r.ev.refer ? `${r.ev.refer.esp}${r.ev.refer.motivo ? ': ' + r.ev.refer.motivo : ''}` : '', interpretacao: [r.ev.crit ? `Muito ${r.ev.crit.dir} (${r.ev.crit.limit}; fonte: ${r.ev.crit.src})` : '', r.ev.txt || ''].filter(Boolean).join(' – '),
    orgaos: (r.organs || []).map((o) => ORGANS[o] || o).join(', '),
  }));
}
$('#btn-csv').addEventListener('click', () => {
  const rows = exportRows(); if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const csv = '﻿' + [cols.join(';'), ...rows.map((r) => cols.map((c) => `"${String(r[c]).replace(/"/g, '""')}"`).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `exames_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('#btn-save').addEventListener('click', async () => {
  const rows = exportRows();
  if (!rows.length) return alert('Nenhum exame carregado.');
  if (!settings.scriptUrl || !settings.scriptToken) return alert('Configure a URL e o token do Apps Script em ⚙︎ Configurações.');
  if (!confirm(`Gravar ${rows.length} resultados na planilha do Google?`)) return;
  const b = $('#btn-save'); b.disabled = true; b.textContent = 'Salvando…';
  try { const r = await saveToSheet(rows, settings); alert(`Salvo: ${r.saved} linhas.`); }
  catch (e) { alert('Erro ao salvar: ' + e.message); }
  finally { b.disabled = false; b.textContent = 'Salvar na planilha'; }
});

// ------------------------------------------------------------------ INSULINA
function latestValue(key) { const h = state.hist?.[key]; return h && h.length ? h[h.length - 1].value : null; }
function insulinPatient() {
  return { sex: state.patient.sex || null, age: state.patient.age, weight: state.patient.weight, height: state.patient.height, a1c: latestValue('hba1c'), egfr: latestValue('egfr') };
}
renderInsulin($('#insulin'), insulinPatient);

// ------------------------------------------------------------------ INÍCIO
patientChanged();
checkModeReady();
window.__app = { state, body, interpret }; // para depuração/testes
