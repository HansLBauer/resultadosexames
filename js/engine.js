// =============================================================================
// Motor de avaliação: gravidade (0–1), nível, cor e encaminhamento.
// =============================================================================
import { BY_KEY, stripAccents } from './refs.js';

const resolve = (x, p) => (typeof x === 'function' ? x(p) : x) || [null, null];
const clamp = (x) => Math.max(0, Math.min(1, x));

export function levelOf(s, refer, info) {
  if (refer) return 'encaminhar';
  if (info) return 'info';
  if (!s) return 'normal';
  if (s < 0.35) return 'leve';
  if (s < 0.65) return 'moderada';
  return 'grave';
}

export const LEVEL_LABEL = { normal: 'Normal', info: 'Informativo', leve: 'Alteração leve', moderada: 'Alteração moderada', grave: 'Muito alterado', encaminhar: 'Encaminhar' };

// limiar de "muito alterado" da literatura de um lado ('lo' | 'hi'), ou null
function critOf(def, side, p) {
  const t = def.mv?.[side];
  return typeof t === 'function' ? t(p) : t || null;
}
const beyond = ([op, c], v) => (op === '<' ? v < c : op === '<=' ? v <= c : op === '>' ? v > c : v >= c);
const OP = { '<': '<', '<=': '≤', '>': '>', '>=': '≥' };

// cor contínua: verde (normal) -> amarelo-esverdeado (leve) -> laranja -> vermelho; roxo = encaminhar
export function colorOf(ev) {
  if (!ev) return '#9aa3ad';
  if (ev.refer) return '#8b2fd6';
  if (ev.info) return '#7f8c99';
  if (!ev.s) return '#2fae63';
  const hue = 78 - 78 * clamp((ev.s - 0.12) / 0.88);
  return `hsl(${hue.toFixed(0)}, 88%, ${ev.s > 0.7 ? 47 : 50}%)`;
}

function fmtNum(v) {
  if (v == null || Number.isNaN(v)) return '';
  const a = Math.abs(v);
  const d = a >= 1000 ? 0 : a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  return v.toLocaleString('pt-BR', { maximumFractionDigits: d });
}
export { fmtNum };

export function refText(def, p) {
  if (def.info) return def.infoTxt || 'Sem faixa única (depende do contexto)';
  if (def.t === 'q') return def.normalRe ? 'Negativo/ausente' : 'Não reagente / negativo';
  const [lo, hi] = resolve(def.r, p);
  const u = def.u ? ' ' + def.u : '';
  if (lo != null && hi != null) return `${fmtNum(lo)} – ${fmtNum(hi)}${u}`;
  if (hi != null) return `< ${fmtNum(hi)}${u}`;
  if (lo != null) return `≥ ${fmtNum(lo)}${u}`;
  return '';
}

const NEG_Q = /(nao\s*reagente|negativ|ausentes?|ausencia|nao\s*detect|indetect|nao\s*(foram\s*)?(encontrad|observad|visualizad)|^normal|inferior a)/;
const IND_Q = /indetermin|inconclusiv|limitrofe/;

function evalQual(def, txt) {
  const t = stripAccents(txt || '').trim();
  if (def.normalRe && def.normalRe.test(t)) return { s: 0 };
  if (NEG_Q.test(t) && !/^(reagente|positiv)/.test(t)) return { s: 0 };
  if (IND_Q.test(t)) return { s: 0.3, txt: 'Indeterminado – repetir/confirmar' };
  if (def.semi) {
    const plus = (t.match(/\+/g) || []).length;
    let s = def.pos?.s ?? 0.4;
    if (/tracos/.test(t)) s = 0.2; else if (plus >= 4) s = 0.9; else if (plus === 3) s = 0.75; else if (plus === 2) s = 0.55; else if (plus === 1) s = 0.35;
    else { const n = parseFloat(t.replace(',', '.')); if (!Number.isNaN(n)) s = n >= 300 ? 0.75 : n >= 100 ? 0.55 : n >= 30 ? 0.35 : n > 0 ? 0.2 : 0; }
    return s ? { s, txt: def.pos?.txt } : { s: 0 };
  }
  if (/^\d+([.,]\d+)?(\s|$)/.test(t) && !/^1\s*[:/]/.test(t)) { const n = parseFloat(t.replace(',', '.')); return n < 0.9 ? { s: 0, txt: `Índice ${t.split(' ')[0]} (não reagente)` } : n < 1 ? { s: 0.3, txt: 'Índice indeterminado' } : { ...(def.pos || { s: 0.5 }), txt: `Índice ${t.split(' ')[0]} – reagente` }; }
  if (def.posFn) return def.posFn(t);
  if (/(reagente|positiv|presentes?|detectad|\+|raros?|algun|frequente|numeros|incontave|isolad|^1\s*[:/]\s*\d)/.test(t)) return { ...def.pos };
  return { s: 0, unknown: true };
}

// Avalia um item (laboratorial ou de imagem) para o paciente p
export function evaluate(item, p) {
  if (item.fixed) {
    const ev = { s: item.fixed.s, refer: item.fixed.ref || null, txt: item.fixed.txt || '', info: item.fixed.info, ref: '' };
    ev.level = levelOf(ev.s, ev.refer, ev.info);
    ev.color = colorOf(ev);
    return ev;
  }
  if (item.ai && !BY_KEY[item.key]) {
    const ev = { s: item.ai.s || 0, refer: item.ai.ref || null, txt: item.ai.txt || '', ref: item.ai.refText || '', info: false };
    ev.level = levelOf(ev.s, ev.refer); ev.color = colorOf(ev); return ev;
  }
  const def = BY_KEY[item.key];
  if (!def) return { s: 0, level: 'info', color: colorOf({ info: true }), info: true };
  const ev = { s: 0, refer: null, txt: '', ref: refText(def, p), dir: null };
  if (def.t === 'q' || (item.value == null && item.text)) {
    if (def.t !== 'q') { ev.info = true; ev.txt = 'Resultado textual: ' + item.text; }
    else { const q = evalQual(def, item.text); ev.s = q.s || 0; ev.txt = q.txt || ''; ev.refer = q.ref || null; }
  } else if (def.info) {
    ev.info = true; ev.txt = def.infoTxt || '';
  } else if (item.pctOnly) {
    ev.info = true; ev.txt = 'Somente percentual informado (sem contagem absoluta)';
  } else {
    let v = item.value;
    if (item.cmp === '<') v = v * 0.999; else if (item.cmp === '>') v = v * 1.001;
    const [lo, hi] = resolve(def.r, p);
    const [slo, shi] = resolve(def.sv, p);
    if (def.sf) ev.s = def.sf(v, p);
    else if (hi != null && v > hi) {
      ev.dir = 'alto';
      const m = critOf(def, 'hi', p);
      if (item.cmp === '<') ev.s = 0;
      else if (m && m[1] > hi) {
        // literatura: até o limiar no máximo laranja; além dele, vermelho
        const c = m[1];
        const top = shi != null && shi > c ? shi : c + (c - hi);
        ev.s = beyond(m, v) ? 0.7 + 0.3 * clamp((v - c) / Math.max(1e-9, top - c)) : 0.15 + 0.47 * clamp((v - hi) / Math.max(1e-9, c - hi));
      } else {
        const top = shi != null ? shi : hi * 3;
        ev.s = 0.15 + 0.85 * clamp((v - hi) / Math.max(1e-9, top - hi));
      }
    } else if (lo != null && v < lo) {
      ev.dir = 'baixo';
      const m = critOf(def, 'lo', p);
      if (item.cmp === '>') ev.s = 0;
      else if (m && m[1] < lo) {
        const c = m[1];
        const bot = slo != null && slo < c ? slo : c - (lo - c);
        ev.s = beyond(m, v) ? 0.7 + 0.3 * clamp((c - v) / Math.max(1e-9, c - bot)) : 0.15 + 0.47 * clamp((lo - v) / Math.max(1e-9, lo - c));
      } else {
        const bot = slo != null ? slo : lo / 3;
        ev.s = 0.15 + 0.85 * clamp((lo - v) / Math.max(1e-9, lo - bot));
      }
    } else if (def.bl && v >= def.bl[0] && v < def.bl[1]) { ev.s = 0.12; ev.dir = 'limítrofe'; }
    if (def.cap) ev.s = Math.min(ev.s, def.cap);
    // "muito alterado" pela literatura: vermelho, com o limiar e a fonte; sem ele, no máximo laranja
    if (def.mv) {
      for (const side of ['lo', 'hi']) {
        const m = critOf(def, side, p);
        if (!m || (side === 'lo' && item.cmp === '>') || (side === 'hi' && item.cmp === '<') || !beyond(m, v)) continue;
        ev.crit = { dir: side === 'lo' ? 'baixo' : 'alto', limit: `${OP[m[0]]} ${fmtNum(m[1])}${def.u ? ' ' + def.u : ''}`, src: def.mv.src };
        ev.s = Math.max(ev.s, 0.7);
      }
      if (!ev.crit) ev.s = Math.min(ev.s, 0.62);
    }
    if (def.ref) ev.refer = def.ref(v, p) || null;
    if (def.txt) ev.txt = def.txt(v, p) || '';
  }
  ev.level = levelOf(ev.s, ev.refer, ev.info);
  ev.color = colorOf(ev);
  return ev;
}

// ------------------------------------------------------------------ DERIVADOS
export function ckdEpi2021(scr, age, sex) {
  if (!scr || !age || !sex) return null;
  const k = sex === 'F' ? 0.7 : 0.9;
  const a = sex === 'F' ? -0.241 : -0.302;
  return Math.round(142 * Math.pow(Math.min(scr / k, 1), a) * Math.pow(Math.max(scr / k, 1), -1.2) * Math.pow(0.9938, age) * (sex === 'F' ? 1.012 : 1));
}

// adiciona itens calculados quando o laudo não os traz
export function addDerived(items, p) {
  const out = items.filter((i) => !i.derived);
  const byDate = {};
  for (const it of out) (byDate[it.date || 's/d'] ||= {})[it.key] = it;
  for (const [date, m] of Object.entries(byDate)) {
    const d = date === 's/d' ? null : date;
    const mk = (key, name, value, how) => out.push({ key, name, value, unit: BY_KEY[key]?.u, date: d, category: 'lab', group: BY_KEY[key]?.g, organs: BY_KEY[key]?.o, derived: true, line: how });
    if (m.creat && !m.egfr && p.age && p.sex) {
      const e = ckdEpi2021(m.creat.value, p.age, p.sex);
      if (e) mk('egfr', 'TFG estimada (CKD-EPI 2021)', e, 'Calculado pelo app (CKD-EPI 2021, sem raça)');
    }
    if (m.ct && m.hdl && !m.naohdl) mk('naohdl', 'Não-HDL colesterol', m.ct.value - m.hdl.value, 'Calculado: CT − HDL');
    if (m.glicose && m.insulina && !m.homa && m.insulina.value) mk('homa', 'HOMA-IR', +(m.glicose.value * m.insulina.value / 405).toFixed(2), 'Calculado: glicose × insulina / 405');
    if (m.ferro && m.ctlf && !m.ist) mk('ist', 'Saturação de transferrina', Math.round((m.ferro.value / m.ctlf.value) * 100), 'Calculado: ferro / CTLF');
    // diferencial absoluto a partir do percentual
    if (m.leuco) for (const k of ['neutro', 'linfo', 'mono', 'eos', 'baso']) {
      const it = m[k];
      if (it && it.pctOnly) { it.value = Math.round((it.value / 100) * m.leuco.value); it.pctOnly = false; it.unit = '/µL'; it.line += ' (absoluto calculado a partir do %)'; }
    }
  }
  return out;
}
