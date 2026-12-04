// =============================================================================
// Calculadora de insulina NPH / Regular
// Base: Diretriz da Sociedade Brasileira de Diabetes 2024-2025 (Insulinoterapia
// no DM2; Tratamento do DM1) e ADA Standards of Care 2025 – Seção 9 (Fig. 9.5:
// intensificação com insulina injetável), Seção 6 (metas), Seção 13 (idosos);
// KDIGO 2022 (DM na DRC – metformina/iSGLT2); Critérios de Beers 2023.
// ATENÇÃO: ferramenta de apoio. A prescrição final é responsabilidade médica.
// =============================================================================

const r1 = (x) => Math.max(0, Math.round(x));
const fmt = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : Number(x).toLocaleString('pt-BR', { maximumFractionDigits: d }));

export const MEDS = [
  { id: 'metformina', n: 'Metformina', u: 'mg/dia', ph: 'ex.: 1700' },
  { id: 'glibenclamida', n: 'Glibenclamida', u: 'mg/dia', ph: 'ex.: 10' },
  { id: 'gliclazida', n: 'Gliclazida MR', u: 'mg/dia', ph: 'ex.: 60' },
  { id: 'dapagliflozina', n: 'Dapagliflozina', u: 'mg/dia', ph: 'ex.: 10' },
  { id: 'empagliflozina', n: 'Empagliflozina', u: 'mg/dia', ph: 'ex.: 25' },
  { id: 'semaglutida', n: 'Semaglutida SC (Ozempic®)', u: 'mg/semana', ph: 'ex.: 1' },
  { id: 'semaglutida_vo', n: 'Semaglutida oral (Rybelsus®)', u: 'mg/dia', ph: 'ex.: 14' },
  { id: 'tirzepatida', n: 'Tirzepatida (Mounjaro®)', u: 'mg/semana', ph: 'ex.: 5' },
  { id: 'liraglutida', n: 'Liraglutida / dulaglutida', u: 'dose', ph: '' },
  { id: 'dpp4', n: 'Inibidor de DPP-4 (sitagliptina, vildagliptina…)', u: 'mg/dia', ph: '' },
  { id: 'pioglitazona', n: 'Pioglitazona', u: 'mg/dia', ph: 'ex.: 30' },
];

const MAX = { metformina: 2550, glibenclamida: 20, gliclazida: 120, dapagliflozina: 10, empagliflozina: 25, semaglutida: 2, semaglutida_vo: 14, tirzepatida: 15 };

export function renderInsulin(root, getPatient) {
  const p = getPatient();
  root.innerHTML = `
  <div class="ins-grid">
    <section class="card">
      <h3>Paciente</h3>
      <div class="frm">
        <label>Tipo de diabetes<select id="i-tipo"><option value="2">DM tipo 2</option><option value="1">DM tipo 1</option></select></label>
        <label>Sexo<select id="i-sexo"><option value="F">Feminino</option><option value="M">Masculino</option></select></label>
        <label>Idade (anos)<input id="i-idade" type="number" min="1" max="120"></label>
        <label>Peso (kg)<input id="i-peso" type="number" step="0.1"></label>
        <label>Altura (cm)<input id="i-altura" type="number"></label>
        <label>HbA1c (%)<input id="i-a1c" type="number" step="0.1"></label>
        <label>TFG (mL/min/1,73m²)<input id="i-tfg" type="number" placeholder="opcional"></label>
        <label>Perfil / meta
          <select id="i-meta">
            <option value="geral">Adulto – HbA1c &lt; 7%</option>
            <option value="idoso">Idoso saudável – &lt; 7,5%</option>
            <option value="fragil">Idoso frágil/comorbidades – &lt; 8%</option>
            <option value="estrita">Jovem sem risco de hipo – &lt; 6,5%</option>
          </select></label>
      </div>
      <div class="chk">
        <label><input type="checkbox" id="i-catab"> Sintomas catabólicos (perda de peso, poliúria/polidipsia)</label>
        <label><input type="checkbox" id="i-hipo"> Hipoglicemias (&lt; 70 mg/dL) recentes</label>
        <label><input type="checkbox" id="i-gest"> Gestante</label>
      </div>
    </section>
    <section class="card">
      <h3>Glicemias capilares (média dos últimos 3–7 dias, mg/dL)</h3>
      <div class="frm">
        <label>Jejum<input id="g-jejum" type="number"></label>
        <label>2 h após café<input id="g-pcafe" type="number" placeholder="opcional"></label>
        <label>Antes do almoço<input id="g-palm" type="number" placeholder="opcional"></label>
        <label>2 h após almoço<input id="g-ppalm" type="number"></label>
        <label>Antes do jantar<input id="g-pjan" type="number" placeholder="opcional"></label>
        <label>2 h após jantar<input id="g-ppjan" type="number"></label>
        <label>Ao deitar<input id="g-deitar" type="number" placeholder="opcional"></label>
        <label>Madrugada (3 h)<input id="g-madr" type="number" placeholder="opcional"></label>
      </div>
      <h3>Insulina em uso (U)</h3>
      <div class="frm">
        <label>NPH antes do café<input id="n-man" type="number" min="0"></label>
        <label>NPH antes do almoço<input id="n-alm" type="number" min="0"></label>
        <label>NPH ao deitar (22 h)<input id="n-not" type="number" min="0"></label>
        <label>Regular café<input id="r-caf" type="number" min="0"></label>
        <label>Regular almoço<input id="r-alm" type="number" min="0"></label>
        <label>Regular jantar<input id="r-jan" type="number" min="0"></label>
      </div>
    </section>
    <section class="card">
      <h3>Outros antidiabéticos em uso</h3>
      <div class="meds">${MEDS.map((m) => `<label class="med"><input type="checkbox" data-med="${m.id}"><span>${m.n}</span><input type="number" step="any" data-dose="${m.id}" placeholder="${m.ph || m.u}" title="${m.u}"><small>${m.u}</small></label>`).join('')}</div>
    </section>
  </div>
  <section class="card result" id="i-out"></section>`;

  const $ = (id) => root.querySelector('#' + id);
  $('i-sexo').value = p.sex || 'F';
  if (p.age) $('i-idade').value = p.age;
  if (p.weight) $('i-peso').value = p.weight;
  if (p.height) $('i-altura').value = p.height;
  if (p.a1c) $('i-a1c').value = p.a1c;
  if (p.egfr) $('i-tfg').value = p.egfr;
  if (p.age >= 65) $('i-meta').value = 'idoso';
  root.querySelectorAll('input,select').forEach((e) => e.addEventListener('input', () => (e.dataset.touched = 1), { once: true }));
  root.addEventListener('input', () => compute(root));
  root.addEventListener('change', () => compute(root));
  compute(root);
}

export function syncInsulin(root, p) {
  const $ = (id) => root.querySelector('#' + id);
  if (!$('i-sexo')) return;
  const setIf = (id, v) => { if (v != null && v !== '' && !$(id).dataset.touched) $(id).value = v; };
  setIf('i-sexo', p.sex); setIf('i-idade', p.age); setIf('i-peso', p.weight); setIf('i-altura', p.height); setIf('i-a1c', p.a1c); setIf('i-tfg', p.egfr);
  compute(root);
}

function read(root) {
  const v = (id) => { const e = root.querySelector('#' + id); if (!e) return null; const x = parseFloat(String(e.value).replace(',', '.')); return Number.isNaN(x) ? null : x; };
  const c = (id) => root.querySelector('#' + id).checked;
  const meds = {};
  root.querySelectorAll('[data-med]').forEach((cb) => { if (cb.checked) { const d = parseFloat(root.querySelector(`[data-dose="${cb.dataset.med}"]`).value.replace(',', '.')); meds[cb.dataset.med] = Number.isNaN(d) ? true : d; } });
  return {
    tipo: root.querySelector('#i-tipo').value, sexo: root.querySelector('#i-sexo').value, idade: v('i-idade'), peso: v('i-peso'), altura: v('i-altura'), a1c: v('i-a1c'), tfg: v('i-tfg'),
    meta: root.querySelector('#i-meta').value, catab: c('i-catab'), hipo: c('i-hipo'), gest: c('i-gest'),
    g: { jejum: v('g-jejum'), pcafe: v('g-pcafe'), palm: v('g-palm'), ppalm: v('g-ppalm'), pjan: v('g-pjan'), ppjan: v('g-ppjan'), deitar: v('g-deitar'), madr: v('g-madr') },
    nph: { man: v('n-man') || 0, alm: v('n-alm') || 0, not: v('n-not') || 0 }, reg: { caf: v('r-caf') || 0, alm: v('r-alm') || 0, jan: v('r-jan') || 0 }, meds,
  };
}

const TARGETS = {
  geral: { a1c: 7, pre: [80, 130], pos: 180 },
  idoso: { a1c: 7.5, pre: [80, 130], pos: 180 },
  fragil: { a1c: 8, pre: [100, 180], pos: 200 },
  estrita: { a1c: 6.5, pre: [80, 120], pos: 160 },
};

// ajuste de dose basal pela glicemia de referência (SBD/ADA: a cada 3 dias)
function titrBasal(dose, g, tg, hypo) {
  if (g == null) return { d: dose, why: 'sem glicemia de referência – manter' };
  if (hypo || g < 70) return { d: r1(dose * 0.8), why: `glicemia ${g} < 70 / hipoglicemia → reduzir 20%` };
  if (g < tg.pre[0]) return { d: r1(dose * 0.9), why: `glicemia ${g} abaixo da meta → reduzir 10%` };
  if (g <= tg.pre[1]) return { d: dose, why: `glicemia ${g} na meta (${tg.pre[0]}–${tg.pre[1]}) → manter` };
  if (g <= 180) return { d: r1(dose + Math.max(2, dose * 0.1)), why: `glicemia ${g} entre ${tg.pre[1] + 1}–180 → +2 U (≈10%)` };
  if (g <= 250) return { d: r1(dose + Math.max(4, dose * 0.15)), why: `glicemia ${g} entre 181–250 → +4 U (≈15%)` };
  return { d: r1(dose + Math.max(6, dose * 0.2)), why: `glicemia ${g} > 250 → +6 U (≈20%)` };
}

function titrPrandial(dose, pp, tg, basal) {
  if (pp == null) return { d: dose, why: '' };
  if (pp < 100 || pp < 70) return { d: r1(dose * 0.8), why: `pós-prandial ${pp} baixo → reduzir 10–20%` };
  if (pp <= tg.pos) return { d: dose, why: `pós-prandial ${pp} na meta (< ${tg.pos}) → manter` };
  if (!dose) {
    const start = Math.max(4, r1(basal * 0.1));
    return { d: start, why: `pós-prandial ${pp} > ${tg.pos} → iniciar 4 U (ou 10% da basal = ${r1(basal * 0.1)} U) 30 min antes da refeição`, start: true };
  }
  const inc = pp > 250 ? Math.max(2, r1(dose * 0.15)) : Math.max(1, r1(dose * 0.1));
  return { d: dose + inc, why: `pós-prandial ${pp} > ${tg.pos} → +${inc} U (10–15%, 2×/semana)` };
}

function compute(root) {
  const x = read(root);
  const out = root.querySelector('#i-out');
  const tg = TARGETS[x.meta] || TARGETS.geral;
  const W = []; // alertas
  const M = []; // ajustes de medicação
  const steps = [];
  const kg = x.peso;
  if (!kg) { out.innerHTML = '<p class="muted">Informe ao menos o peso para calcular.</p>'; return; }
  const bmi = x.altura ? kg / Math.pow(x.altura / 100, 2) : null;
  const idoso = (x.idade || 0) >= 65;
  const tfg = x.tfg;
  const su = x.meds.glibenclamida || x.meds.gliclazida;
  const glp1 = x.meds.semaglutida || x.meds.semaglutida_vo || x.meds.tirzepatida || x.meds.liraglutida;
  const sglt2 = x.meds.dapagliflozina || x.meds.empagliflozina;
  const g = x.g;
  const lows = Object.entries(g).filter(([, v]) => v != null && v < 70).map(([k]) => k);
  const hypo = x.hipo || lows.length > 0;
  const hypoRisk = idoso || (tfg != null && tfg < 45) || su || hypo || x.meta === 'fragil';

  if (x.gest) W.push(['roxo', 'Gestação: metas e esquemas próprios (jejum < 95, 1 h < 140, 2 h < 120). Encaminhar ao pré-natal de alto risco. Cálculo abaixo NÃO se aplica.']);
  if (x.tipo === '1') W.push(['roxo', 'DM1: insulinoterapia plena obrigatória (basal + bolus). Recomendado acompanhamento com Endocrinologia; análogos de insulina são preferíveis (SBD 2024).']);
  if ((g.jejum ?? 0) >= 300 || Object.values(g).some((v) => v >= 300) || (x.a1c ?? 0) > 10 || x.catab) W.push(['red', 'HbA1c > 10%, glicemias ≥ 300 mg/dL ou sintomas catabólicos: insulinização indicada (ADA/SBD). Avaliar cetose; se cetonúria/ hálito cetônico/ vômitos → urgência.']);
  if (hypo) W.push(['orange', `Hipoglicemia registrada${lows.length ? ' (' + lows.join(', ') + ')' : ''}: priorizar redução da dose responsável (10–20%) antes de qualquer aumento.`]);

  const basalNow = x.nph.man + x.nph.alm + x.nph.not;
  const regNow = x.reg.caf + x.reg.alm + x.reg.jan;
  let rec = { nph: { man: x.nph.man, alm: x.nph.alm, not: x.nph.not }, reg: { ...x.reg } };

  if (x.tipo === '1') {
    // ---------------------------------------------------------------- DM1
    const fator = x.catab || (x.a1c ?? 0) > 10 ? 0.6 : 0.5;
    if (!basalNow && !regNow) {
      const dtd = kg * fator;
      const basal = dtd * 0.5; const bol = dtd * 0.5;
      rec = { nph: { man: r1(basal * 0.5), alm: 0, not: r1(basal * 0.5) }, reg: { caf: r1(bol * 0.3), alm: r1(bol * 0.4), jan: r1(bol * 0.3) } };
      steps.push(`Dose total diária inicial = ${fator} U/kg × ${fmt(kg)} kg = ${fmt(dtd)} U (SBD: 0,4–0,6 U/kg; até 1 U/kg na puberdade/descompensação).`);
      steps.push(`50% basal (NPH) = ${fmt(basal)} U → dividida em 2 doses (antes do café e ao deitar). Pode-se usar 3 doses (café, almoço, deitar) se hiperglicemia vespertina.`);
      steps.push(`50% bolus (Regular, 30 min antes das refeições) = ${fmt(bol)} U → café 30%, almoço 40%, jantar 30%.`);
    } else {
      const tn = titrBasal(x.nph.not, g.jejum ?? g.madr, tg, lows.includes('madr') || lows.includes('jejum'));
      const tm = titrBasal(x.nph.man, g.pjan ?? g.palm, tg, lows.includes('pjan') || lows.includes('palm'));
      rec.nph.not = tn.d; rec.nph.man = tm.d;
      steps.push(`NPH ao deitar: ${tn.why}.`); steps.push(`NPH da manhã (guiada pela glicemia pré-jantar/pré-almoço): ${tm.why}.`);
      for (const [k, ppk, nm] of [['caf', 'pcafe', 'café'], ['alm', 'ppalm', 'almoço'], ['jan', 'ppjan', 'jantar']]) {
        const t = titrPrandial(x.reg[k], g[ppk], tg, basalNow); rec.reg[k] = t.d; if (t.why) steps.push(`Regular ${nm}: ${t.why}.`);
      }
    }
  } else {
    // ---------------------------------------------------------------- DM2
    const a1cAlvo = tg.a1c;
    const acimaMeta = (x.a1c != null && x.a1c > a1cAlvo) || (g.jejum != null && g.jejum > tg.pre[1]);
    if (!basalNow && !regNow) {
      if (!acimaMeta && !x.catab) {
        steps.push(`HbA1c ${x.a1c != null ? fmt(x.a1c) + '%' : '–'} e jejum ${g.jejum ?? '–'} dentro da meta (HbA1c < ${String(a1cAlvo).replace('.', ',')}%): insulina não indicada no momento.`);
        rec = null;
      } else {
        let uKg = 0.1;
        if ((x.a1c ?? 0) >= 8 || (g.jejum ?? 0) > 180) uKg = 0.2;
        if (bmi && bmi >= 30 && uKg < 0.2 && !hypoRisk) uKg = 0.15;
        if (hypoRisk) uKg = Math.min(uKg, 0.1);
        let basal = kg * uKg;
        steps.push(`Início de insulina basal NPH (SBD/ADA): 10 U ou 0,1–0,2 U/kg/dia. Escolhido ${uKg} U/kg${hypoRisk ? ' (risco de hipoglicemia: idade ≥ 65, TFG < 45, sulfonilureia ou hipoglicemia prévia)' : ''} × ${fmt(kg)} kg = ${fmt(basal)} U.`);
        if (!x.catab && (x.a1c ?? 0) <= 10) basal = Math.max(basal, 6);
        const diurna = (g.ppalm ?? 0) > tg.pos || (g.pjan ?? 0) > tg.pre[1];
        if ((x.a1c ?? 0) > 10 || x.catab) {
          const tot = kg * 0.3;
          rec = { nph: { man: r1(tot * 0.6 * 2 / 3), alm: 0, not: r1(tot * 0.6 / 3) }, reg: {} };
          const bol = tot * 0.4;
          rec.reg = { caf: (g.pcafe ?? 999) > tg.pos ? r1(bol * 0.3) : 0, alm: r1(bol * 0.4), jan: (g.ppjan ?? 999) > tg.pos ? r1(bol * 0.3) : 0 };
          steps.push(`Hiperglicemia grave/catabolismo: esquema basal-bolus com dose total ≈ 0,3 U/kg = ${fmt(tot)} U (ADA: 0,3–0,5 U/kg/dia), 60% NPH (2/3 manhã + 1/3 ao deitar) e 40% Regular nas refeições com pós-prandial elevado.`);
        } else if (diurna && basal > 10) {
          rec = { nph: { man: r1(basal * 2 / 3), alm: 0, not: r1(basal / 3) }, reg: { caf: 0, alm: 0, jan: 0 } };
          steps.push('Hiperglicemia também diurna (pós-almoço/pré-jantar): NPH dividida em 2/3 antes do café e 1/3 ao deitar (SBD).');
        } else {
          rec = { nph: { man: 0, alm: 0, not: r1(basal) }, reg: { caf: 0, alm: 0, jan: 0 } };
          steps.push('NPH em dose única ao deitar (~22 h), para controlar a glicemia de jejum.');
        }
        steps.push('Titular a NPH noturna a cada 3 dias pela glicemia de jejum: +2 U se 131–180; +4 U se > 180; reduzir 10–20% se < 80 ou hipoglicemia.');
        if (glp1 == null || !glp1) M.push(['info', 'ADA 2025: para a maioria dos pacientes com DM2 sem catabolismo, considerar GLP-1 RA ou tirzepatida antes (ou junto) da insulina – menor ganho de peso e hipoglicemia.']);
      }
    } else {
      // já usa insulina: titulação
      const hypoNoite = lows.includes('madr') || lows.includes('jejum');
      const tn = titrBasal(x.nph.not, g.jejum ?? g.madr, tg, hypoNoite);
      rec.nph.not = tn.d;
      steps.push(`NPH ao deitar ${x.nph.not} U: ${tn.why}.`);
      if (x.nph.man || (g.pjan ?? g.palm) > tg.pre[1] || (g.ppalm ?? 0) > tg.pos + 40) {
        const ref = g.pjan ?? g.palm;
        if (ref != null) {
          const tm = titrBasal(x.nph.man, ref, tg, lows.includes('pjan') || lows.includes('palm'));
          if (!x.nph.man && tm.d > 0 && ref > tg.pre[1]) { tm.d = Math.max(4, r1(kg * 0.1)); tm.why = `pré-jantar/pré-almoço ${ref} > ${tg.pre[1]} → iniciar NPH antes do café ${tm.d} U (0,1 U/kg ou 4 U)`; }
          rec.nph.man = tm.d; steps.push(`NPH da manhã: ${tm.why}.`);
        } else steps.push('NPH da manhã: informe a glicemia pré-jantar (ou pré-almoço) para titular – mantida.');
      }
      const basalNew = rec.nph.man + rec.nph.alm + rec.nph.not;
      const overbasal = basalNew > 0.5 * kg || (g.deitar != null && g.jejum != null && g.deitar - g.jejum >= 50) || (hypoNoite && (g.ppjan ?? 0) > tg.pos);
      if (overbasal) {
        W.push(['orange', `Possível "overbasalização" (basal ${fmt(basalNew)} U = ${fmt(basalNew / kg, 2)} U/kg; ADA: > 0,5 U/kg, diferencial deitar–jejum ≥ 50 mg/dL ou hipoglicemia). Não aumentar mais a NPH: intensificar com insulina prandial (Regular) e/ou GLP-1 RA/tirzepatida.`]);
        if (basalNew > x.nph.man + x.nph.alm + x.nph.not) { rec.nph = { ...x.nph }; steps.push('Aumento da NPH bloqueado por overbasalização.'); }
      }
      // prandial
      const jejumOk = g.jejum != null && g.jejum <= tg.pre[1];
      const preprandOk = jejumOk || overbasal || basalNew > 0.5 * kg;
      let addedPrand = 0;
      for (const [k, ppk, nm] of [['alm', 'ppalm', 'almoço'], ['jan', 'ppjan', 'jantar'], ['caf', 'pcafe', 'café']]) {
        const pp = g[ppk];
        if (!x.reg[k] && !(preprandOk || (x.a1c ?? 0) > a1cAlvo + 1)) { if (pp > tg.pos) steps.push(`Regular ${nm}: pós-prandial ${pp} elevado, mas primeiro corrigir o jejum com a NPH (ADA: basal antes da prandial).`); continue; }
        const t = titrPrandial(x.reg[k], pp, tg, basalNew);
        rec.reg[k] = t.d; if (t.why) steps.push(`Regular ${nm}: ${t.why}.`);
        if (t.start) addedPrand += t.d;
      }
      if (addedPrand && (x.a1c ?? 99) < 8) {
        rec.nph.not = Math.max(0, rec.nph.not - addedPrand);
        steps.push(`HbA1c < 8%: ao iniciar prandial, reduzir a basal na mesma quantidade (−${addedPrand} U na NPH noturna) – ADA 2025.`);
      }
      if (addedPrand) steps.push('Iniciar a Regular pela refeição com maior excursão glicêmica (geralmente o almoço no Brasil); expandir para outras refeições se necessário (basal-plus → basal-bolus).');
    }
  }

  // ---------------------------------------------------------- medicações
  const temPrandial = rec && (rec.reg.caf + rec.reg.alm + rec.reg.jan) > 0;
  if (x.meds.metformina) {
    const d = typeof x.meds.metformina === 'number' ? x.meds.metformina : null;
    if (tfg != null && tfg < 30) M.push(['red', 'Metformina: SUSPENDER (TFG < 30) – KDIGO/SBD.']);
    else if (tfg != null && tfg < 45) M.push(['orange', `Metformina: TFG 30–44 → dose máxima 1.000 mg/dia${d && d > 1000 ? ` (atual ${d} mg – reduzir)` : ''}.`]);
    else if (d && d < 2000) M.push(['info', `Metformina ${d} mg/dia: manter com a insulina e otimizar até 2.000–2.550 mg/dia se tolerada (XR melhora tolerância).`]);
    else M.push(['ok', 'Metformina: manter junto com a insulina (reduz necessidade de insulina e ganho de peso).']);
    if (tfg != null && tfg >= 45 && tfg < 60) M.push(['info', 'Metformina: TFG 45–59 → monitorar TFG a cada 3–6 meses; dosar B12 periodicamente.']);
  }
  if (x.meds.glibenclamida) {
    if (idoso || (tfg != null && tfg < 60)) M.push(['red', 'Glibenclamida: EVITAR (idade ≥ 65 e/ou TFG < 60 – Beers 2023/SBD): alto risco de hipoglicemia prolongada. Trocar por gliclazida MR ou suspender.']);
    if (temPrandial) M.push(['orange', 'Glibenclamida: suspender ao iniciar insulina prandial (Regular) – ADA/SBD.']);
    else if (rec && (rec.nph.man + rec.nph.not) > 0) M.push(['info', 'Glibenclamida com NPH: possível manter inicialmente, mas reduzir/suspender se hipoglicemia. Preferir gliclazida MR.']);
  }
  if (x.meds.gliclazida) {
    if (temPrandial) M.push(['orange', 'Gliclazida: suspender (ou reduzir) ao iniciar insulina prandial – ADA/SBD.']);
    else M.push(['info', `Gliclazida MR${typeof x.meds.gliclazida === 'number' ? ' ' + x.meds.gliclazida + ' mg' : ''}: pode ser mantida com NPH; reduzir 50% ou suspender se hipoglicemia.${tfg != null && tfg < 30 ? ' TFG < 30: usar com cautela.' : ''}`]);
  }
  if (sglt2) {
    const nm = x.meds.dapagliflozina ? 'Dapagliflozina' : 'Empagliflozina';
    M.push(['ok', `${nm}: manter (benefício cardiorrenal independente da glicemia – KDIGO/SBD).${tfg != null && tfg < 45 ? ' Com TFG < 45 o efeito hipoglicemiante é pequeno, mas o benefício renal/cardíaco persiste (manter até diálise).' : ''}`]);
    M.push(['orange', `${nm}: risco de cetoacidose euglicêmica – não reduzir a insulina de forma abrupta; suspender 3 dias antes de cirurgias e em doença aguda/jejum. Glicosúria no EAS é esperada.`]);
  }
  if (x.meds.semaglutida || x.meds.semaglutida_vo || x.meds.tirzepatida || x.meds.liraglutida) {
    const which = x.meds.tirzepatida ? 'tirzepatida' : x.meds.semaglutida ? 'semaglutida SC' : x.meds.semaglutida_vo ? 'semaglutida oral' : 'GLP-1 RA';
    const d = x.meds.tirzepatida || x.meds.semaglutida || x.meds.semaglutida_vo;
    const mx = x.meds.tirzepatida ? MAX.tirzepatida : x.meds.semaglutida ? MAX.semaglutida : MAX.semaglutida_vo;
    M.push(['ok', `Manter ${which}. Associação basal + GLP-1/GIP reduz necessidade de insulina prandial e hipoglicemia (ADA 2025).`]);
    if (typeof d === 'number' && d < mx) M.push(['info', `${which} ${d} mg: dose ainda não máxima (${mx} mg). Considerar escalonar ANTES de adicionar insulina prandial; ao escalonar com HbA1c < 8%, reduzir a basal em 10–20% para evitar hipoglicemia.`]);
    if (x.meds.dpp4) M.push(['orange', 'Inibidor de DPP-4 + GLP-1 RA/tirzepatida: sem benefício adicional – suspender o DPP-4.']);
  } else if (x.meds.dpp4) M.push(['ok', 'Inibidor de DPP-4: pode ser mantido com insulina basal (neutro em peso, baixo risco de hipo).']);
  if (x.meds.pioglitazona) M.push(['orange', 'Pioglitazona + insulina: maior risco de edema, ganho de peso e IC – reavaliar (contraindicada se IC).']);

  // ---------------------------------------------------------- saída
  let html = '';
  html += `<div class="ins-head"><div><b>IMC</b> ${bmi ? fmt(bmi) + ' kg/m²' : '–'}</div><div><b>Meta</b> HbA1c &lt; ${String(tg.a1c).replace('.', ',')}% · jejum/pré ${tg.pre[0]}–${tg.pre[1]} · 2 h pós &lt; ${tg.pos} mg/dL</div><div><b>Risco de hipoglicemia</b> ${hypoRisk ? '<span class="tag orange">aumentado</span>' : '<span class="tag green">habitual</span>'}</div></div>`;
  if (W.length) html += W.map(([c, t]) => `<div class="alert ${c}">${t}</div>`).join('');
  if (rec) {
    const tot = rec.nph.man + rec.nph.alm + rec.nph.not + rec.reg.caf + rec.reg.alm + rec.reg.jan;
    const cell = (a, b) => (a !== b && b != null ? `<b>${a} U</b><small> (antes ${b})</small>` : `<b>${a} U</b>`);
    html += `<h3>Prescrição sugerida</h3>
    <table class="rx"><thead><tr><th></th><th>Antes do café</th><th>Antes do almoço</th><th>Antes do jantar</th><th>Ao deitar (22 h)</th></tr></thead><tbody>
      <tr><th>NPH (SC)</th><td>${cell(rec.nph.man, x.nph.man)}</td><td>${cell(rec.nph.alm, x.nph.alm)}</td><td>–</td><td>${cell(rec.nph.not, x.nph.not)}</td></tr>
      <tr><th>Regular (SC, 30 min antes)</th><td>${cell(rec.reg.caf, x.reg.caf)}</td><td>${cell(rec.reg.alm, x.reg.alm)}</td><td>${cell(rec.reg.jan, x.reg.jan)}</td><td>–</td></tr>
    </tbody></table>
    <p class="muted">Dose total diária: <b>${tot} U</b> (${fmt(tot / kg, 2)} U/kg) · basal ${rec.nph.man + rec.nph.alm + rec.nph.not} U · prandial ${rec.reg.caf + rec.reg.alm + rec.reg.jan} U</p>`;
  }
  html += `<h3>Raciocínio</h3><ol class="steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>`;
  if (M.length) html += `<h3>Outros antidiabéticos</h3>${M.map(([c, t]) => `<div class="alert ${c}">${t}</div>`).join('')}`;
  html += `<h3>Orientações</h3><ul class="steps">
    <li>Automonitorização: jejum diário durante a titulação da basal; perfil de 6 pontos (pré e 2 h pós-refeições) 1–2×/semana ao usar Regular.</li>
    <li>Regular 30 min antes das refeições; NPH ao deitar às ~22 h (reduz hipoglicemia noturna vs. no jantar). Homogeneizar a NPH (rolar 20×).</li>
    <li>Hipoglicemia (&lt; 70): regra dos 15 – 15 g de carboidrato, reavaliar em 15 min. Educar o paciente e familiares.</li>
    <li>Reavaliar HbA1c em 3 meses.</li>
  </ul>
  <p class="disclaimer">Ferramenta de apoio à decisão baseada em SBD 2024-2025 e ADA Standards of Care 2025 (Seções 6, 9 e 13), KDIGO 2022 e Beers 2023. Não substitui o julgamento clínico; confira doses antes de prescrever.</p>`;
  out.innerHTML = html;
}
