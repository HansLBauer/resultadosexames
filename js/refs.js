// =============================================================================
// Base de referência de exames laboratoriais
// -----------------------------------------------------------------------------
// Valores de referência baseados em diretrizes/consensos (e NÃO nos intervalos
// impressos pelos laboratórios). Fontes (conferidas em dezembro de 2026):
//  - Hemograma: OMS 2024 (limiares de anemia; anemia grave < 8 g/dL), Wintrobe's Clinical Hematology 15ª ed.
//  - Glicemia/HbA1c: ADA Standards of Care in Diabetes 2026; Diretriz SBD 2025
//  - Lípides: Diretriz Brasileira de Dislipidemias e Prevenção da Aterosclerose – SBC 2025
//    (Arq Bras Cardiol 2025;122(9):e20250640): metas de LDL < 115/100/70/50/40; CT ≥ 310 ou LDL ≥ 190 = grave
//  - Rim: KDIGO 2024 (DRC) – estadiamento por TFG (CKD-EPI 2021) e albuminúria
//  - Potássio: UK Kidney Association 2023 (atualizada em julho de 2026): normal 3,5–5,3; ≥ 6,0 moderada; ≥ 6,5 grave
//  - Limites críticos: RCPath G158 (revisão de maio de 2026); RCPA/AACB 2025 (rascunho de 28/08/2025);
//    Campbell, Lam, Horvath (Clin Chem Lab Med 2018); Kost GJ (JAMA 1990;263:704)
//  - Sódio: Spasovski 2014 (diretriz europeia de hiponatremia). Cálcio: Minisola (BMJ 2015;350:h2723)
//  - Fígado: ACG Clinical Guideline 2017 (Kwo et al.) – LSN ALT 33 (H) / 25 (M); ≥ 5× LSN
//  - Pâncreas: Atlanta revisada 2012 (Banks et al., Gut 2013) – amilase/lipase ≥ 3× LSN
//  - Tireoide: ATA 2016/2017; ATA/AACE 2012 e ETA 2013 (TSH ≥ 10); Fontes R et al. 2013 (TSH em idosos brasileiros)
//  - Vitamina D: SBPC/SBEM 2017; Endocrine Society 2024 (sem dosagem de rotina); IOM 2011 (< 12 deficiência)
//  - Ferro: OMS 2020 (ferritina); AGA 2020 (ferritina < 45 ng/mL na investigação); EASL 2022 (ferritina > 1.000)
//  - PSA: Oesterling 1993 (faixas etárias) / SBU; EAU 2025 (PSA > 10)
//  - BNP/NT-proBNP: ESC 2021 IC; NICE NG106 (critérios de encaminhamento)
//  - Testosterona: Travison et al. 2017 (faixa harmonizada CDC) / AUA 2018
//  - Urina: IDSA (piúria ≥ 10 leuc/µL); AUA/SUFU 2020 (microhematúria ≥ 3 hem/campo)
//  - VHS: Miller 1983 (LSN = idade/2 H; (idade+10)/2 M); Fincher & Page 1986 (VHS ≥ 100)
//  - Outros limiares de "muito alterado": IDSA/ASCO 2018 (neutropenia), ICOG-EO – Valent 2012 (eosinofilia),
//    ASH 2019 (plaquetas), CHEST 2012 (INR), Bosch 2009 (CK), EAS 2022 (Lp(a)), NICE CG191 (PCR)
// =============================================================================

// p = { sex: 'F'|'M', age: anos, weight, height }
const F = (p) => p.sex === 'F';
const age = (p) => (p.age == null ? 40 : p.age);

export const ORGANS = {
  cerebro: 'Cérebro / Hipófise',
  tireoide: 'Tireoide / Paratireoides',
  pulmoes: 'Pulmões',
  coracao: 'Coração',
  vasos: 'Vasos (aorta/carótidas)',
  mamas: 'Mamas',
  figado: 'Fígado',
  vesicula: 'Vesícula / Vias biliares',
  estomago: 'Estômago',
  pancreas: 'Pâncreas (metabolismo glicídico)',
  baco: 'Baço',
  rins: 'Rins',
  adrenais: 'Adrenais',
  intestino: 'Intestinos',
  bexiga: 'Bexiga / Vias urinárias',
  utero: 'Útero / Endométrio',
  ovarios: 'Ovários / Anexos',
  prostata: 'Próstata',
  testiculos: 'Testículos',
  coluna: 'Coluna vertebral',
  ossos: 'Ossos / Metabolismo ósseo',
  sangue: 'Sangue / Medula óssea',
  musculos: 'Músculos',
  articulacoes: 'Articulações',
  imune: 'Sistema imune / Linfonodos / Infecções',
  vasos_mmii: 'Vasos dos membros inferiores',
};

// Tipos de entrada:
//  k   chave            n  nome exibido          a  aliases (regex, sem acentos, minúsculas)
//  u   unidade canônica o  órgãos               g  grupo
//  r   [lo, hi] ou fn(p) -> faixa de referência (null = sem limite)
//  sv  [lo, hi] ou fn(p) -> fim da escala de gravidade (cor mais intensa)
//  mv  limiar de "muito alterado" da literatura (tabela MUITO_ALTERADO, abaixo): só além dele a cor é vermelha
//  pl  faixa plausível (para desambiguar separadores de milhar/decimal)
//  cv  conversões de unidade -> canônica [{re, f}] (multiplica)
//  ref fn(v,p) -> {esp, motivo} se critério de encaminhamento a especialista/urgência
//  cap teto de gravidade (exames de menor impacto clínico)
//  ctx contexto do material: 'sangue' (padrão) | 'urina' | 'fezes'
//  sec regex do cabeçalho de seção exigido (desambiguação)
//  t   'q' para exames qualitativos (Reagente/Positivo etc.)
//  info true -> exibido mas sem classificação de gravidade (ex.: hormônios cíclicos)
//  bl  [lo, hi] faixa limítrofe dentro da referência (gravidade mínima)
//  txt fn(v,p) -> interpretação clínica adicional
//  src fonte principal

const ULN = (v, n) => v * n;

export const LABS = [
  // ---------------------------------------------------------------- HEMOGRAMA
  { k: 'hemacias', n: 'Hemácias (eritrócitos)', a: ['hemacias', 'eritrocitos', 'globulos vermelhos'], u: 'milhões/µL', o: ['sangue'], g: 'Hemograma',
    r: (p) => (F(p) ? [3.9, 5.2] : [4.3, 5.8]), sv: [2.5, 7.0], pl: [0.5, 10], src: 'Wintrobe 15ª ed.' },
  { k: 'hb', n: 'Hemoglobina', a: ['hemoglobina(?!\\s*(glic|a1|corpuscular|globular|media))', '^hb$', '^hgb'], u: 'g/dL', o: ['sangue'], g: 'Hemograma',
    r: (p) => (F(p) ? [12.0, 15.5] : [13.0, 17.5]), sv: [7.0, 20.5], pl: [2, 25], cv: [{ re: /g\/l/i, f: 0.1 }],
    ref: (v, p) => (v < 7 ? { esp: 'Urgência / Hematologia', motivo: 'Hb < 7 g/dL – avaliar necessidade de transfusão e causa' }
      : (!F(p) && v > 18.5) || (F(p) && v > 16.5) ? { esp: 'Hematologia', motivo: 'Eritrocitose (critério OMS para investigar policitemia vera)' } : null),
    txt: (v, p) => { const lo = F(p) ? 12 : 13; if (v < lo) return v < 8 ? 'Anemia grave (OMS < 8 g/dL)' : v < (F(p) ? 11 : 11) ? 'Anemia moderada (OMS)' : 'Anemia leve (OMS)'; return ''; },
    src: 'OMS 2024 – limiares de anemia' },
  { k: 'ht', n: 'Hematócrito', a: ['hematocrito', '^ht$', '^hct'], u: '%', o: ['sangue'], g: 'Hemograma',
    r: (p) => (F(p) ? [36, 46] : [40, 52]), sv: [21, 60], pl: [5, 80] },
  { k: 'vcm', n: 'VCM', a: ['vcm', 'v\\.?g\\.?m', 'volume (corpuscular|globular) medio', '^mcv'], u: 'fL', o: ['sangue'], g: 'Hemograma',
    r: [80, 100], sv: [60, 120], pl: [40, 160], txt: (v) => (v < 80 ? 'Microcitose (ferropenia? talassemia?)' : v > 100 ? 'Macrocitose (B12/folato, álcool, hipotireoidismo, fármacos)' : '') },
  { k: 'hcm', n: 'HCM', a: ['^hcm', 'h\\.?g\\.?m', 'hemoglobina (corpuscular|globular) media(?!.*concentra)', '^mch$'], u: 'pg', o: ['sangue'], g: 'Hemograma', r: [27, 33], sv: [18, 40], pl: [10, 60], cap: 0.4 },
  { k: 'chcm', n: 'CHCM', a: ['chcm', 'c\\.?h\\.?g\\.?m', 'concentracao (de )?hemoglobina', '^mchc'], u: 'g/dL', o: ['sangue'], g: 'Hemograma', r: [32, 36], sv: [27, 39], pl: [20, 45], cap: 0.4 },
  { k: 'rdw', n: 'RDW', a: ['rdw', 'amplitude de distribuicao dos eritrocitos'], u: '%', o: ['sangue'], g: 'Hemograma', r: [11.5, 14.5], sv: [null, 22], pl: [5, 40], cap: 0.4 },
  { k: 'reticulocitos', n: 'Reticulócitos', a: ['reticulocitos'], u: '%', o: ['sangue'], g: 'Hemograma', r: [0.5, 2.5], sv: [0.1, 10], pl: [0, 50], cap: 0.5 },
  { k: 'leuco', n: 'Leucócitos', a: ['leucocitos(?!\\s*fec)', 'leucograma', 'globulos brancos', '^wbc'], u: '/µL', o: ['sangue', 'imune'], g: 'Hemograma',
    r: [4000, 11000], sv: [1500, 30000], pl: [300, 500000], scale: [{ max: 300, f: 1000 }],
    ref: (v) => (v < 2000 || v > 50000 ? { esp: 'Hematologia (urgência se febre)', motivo: v < 2000 ? 'Leucopenia acentuada' : 'Leucocitose extrema – excluir leucemia' } : null) },
  { k: 'neutro', n: 'Neutrófilos (absoluto)', a: ['neutrofilos(?!\\s*(bast|segm))', 'segmentados', '^neut'], u: '/µL', o: ['sangue', 'imune'], g: 'Hemograma', pref: /(\/|\s)(µ|u|m)?l|mm/i,
    r: [1800, 7700], sv: [500, 20000], pl: [0, 400000],
    ref: (v) => (v < 500 ? { esp: 'Urgência / Hematologia', motivo: 'Neutropenia grave (< 500/µL) – risco infeccioso elevado' } : null),
    txt: (v) => (v < 1500 ? (v < 1000 ? 'Neutropenia moderada' : 'Neutropenia leve (considerar neutropenia étnica benigna)') : '') },
  { k: 'bastoes', n: 'Bastonetes', a: ['bastonetes', 'bastoes'], u: '%', o: ['sangue', 'imune'], g: 'Hemograma', r: [0, 5], sv: [null, 20], pl: [0, 100], pref: /%/ },
  { k: 'linfo', n: 'Linfócitos (absoluto)', a: ['linfocitos(?!\\s*(atip|reat))', '^linf'], u: '/µL', o: ['sangue', 'imune'], g: 'Hemograma', pref: /(\/|\s)(µ|u|m)?l|mm/i,
    r: [1000, 4800], sv: [300, 15000], pl: [0, 400000],
    ref: (v, p) => (v > 10000 || (v > 5000 && age(p) > 50) ? { esp: 'Hematologia', motivo: 'Linfocitose persistente – excluir doença linfoproliferativa (iwCLL: ≥ 5.000 linf. B)' } : null) },
  { k: 'mono', n: 'Monócitos (absoluto)', a: ['monocitos'], u: '/µL', o: ['sangue', 'imune'], g: 'Hemograma', pref: /(\/|\s)(µ|u|m)?l|mm/i, r: [200, 1000], sv: [null, 3000], pl: [0, 100000], cap: 0.55 },
  { k: 'eos', n: 'Eosinófilos (absoluto)', a: ['eosinofilos'], u: '/µL', o: ['sangue', 'imune'], g: 'Hemograma', pref: /(\/|\s)(µ|u|m)?l|mm/i, r: [0, 500], sv: [null, 3000], pl: [0, 100000],
    ref: (v) => (v >= 1500 ? { esp: 'Hematologia / Alergia', motivo: 'Hipereosinofilia (≥ 1.500/µL) – excluir parasitoses e investigar' } : null),
    txt: (v) => (v > 500 ? 'Eosinofilia: considerar parasitoses (Strongyloides), atopia, fármacos' : '') },
  { k: 'baso', n: 'Basófilos (absoluto)', a: ['basofilos'], u: '/µL', o: ['sangue'], g: 'Hemograma', pref: /(\/|\s)(µ|u|m)?l|mm/i, r: [0, 200], sv: [null, 1000], pl: [0, 50000], cap: 0.5 },
  { k: 'plaq', n: 'Plaquetas', a: ['plaquetas', 'contagem de plaquetas', '^plt'], u: '/µL', o: ['sangue'], g: 'Hemograma',
    r: [150000, 450000], sv: [20000, 1000000], pl: [1000, 3000000], scale: [{ max: 3000, f: 1000 }],
    ref: (v) => (v < 50000 ? { esp: 'Hematologia (urgência se sangramento)', motivo: 'Plaquetopenia < 50.000/µL' } : v > 1000000 ? { esp: 'Hematologia', motivo: 'Trombocitose extrema (> 1 milhão) – excluir neoplasia mieloproliferativa' } : null),
    txt: (v) => (v > 450000 && v <= 1000000 ? 'Trombocitose: reativa (ferropenia, inflamação) vs. primária se persistente' : '') },
  { k: 'vpm', n: 'VPM', a: ['vpm', 'volume plaquetario medio', '^mpv'], u: 'fL', o: ['sangue'], g: 'Hemograma', r: [7.5, 12.5], sv: [5, 16], pl: [3, 25], cap: 0.25 },
  { k: 'vhs', n: 'VHS', a: ['vhs', 'hemossedimentacao( \\(vhs\\))?( 1[ao]? hora)?', 'velocidade de hemossedimentacao( 1[ao]? hora)?'], u: 'mm/h', o: ['sangue', 'imune'], g: 'Inflamação',
    r: (p) => [0, Math.round(F(p) ? (age(p) + 10) / 2 : Math.max(15, age(p) / 2))], sv: [null, 100], pl: [0, 160],
    txt: (v) => (v >= 100 ? 'VHS ≥ 100: investigar infecção, neoplasia (mieloma), arterite' : ''), src: 'Miller 1983' },
  // ------------------------------------------------------------- COAGULAÇÃO
  { k: 'inr', n: 'TP – RNI (INR)', a: ['rni', 'inr', 'r\\.n\\.i'], u: '', o: ['sangue', 'figado'], g: 'Coagulação', r: [0.8, 1.2], sv: [null, 4.5], pl: [0.5, 20],
    txt: () => 'Se em uso de varfarina, o alvo habitual é 2,0–3,0', ref: (v) => (v > 5 ? { esp: 'Urgência', motivo: 'INR > 5 – risco de sangramento' } : null) },
  { k: 'tap', n: 'Atividade de protrombina', a: ['atividade( de protrombina)?$', 'atividade de protrombina', 'tap'], u: '%', o: ['sangue', 'figado'], g: 'Coagulação', r: [70, 130], sv: [20, null], pl: [1, 200], cap: 0.6 },
  { k: 'ttpa_r', n: 'TTPa – relação', a: ['relacao( teste\\s*/\\s*padrao| paciente\\s*/\\s*normal|)?', 'r(azao|elacao) ttpa', 'ttpa.*relacao'], u: '', o: ['sangue'], g: 'Coagulação', sec: /tromboplastina|ttpa|kttp/i, r: [0.8, 1.25], sv: [null, 2.5], pl: [0.5, 10],
    txt: (v) => (v > 1.25 ? 'TTPa prolongado: heparina, deficiência de fatores, anticoagulante lúpico' : '') },
  { k: 'fibrinogenio', n: 'Fibrinogênio', a: ['fibrinogenio'], u: 'mg/dL', o: ['sangue'], g: 'Coagulação', r: [200, 400], sv: [100, 800], pl: [20, 2000] },
  { k: 'ddimero', n: 'D-dímero', a: ['d[- ]?dimero'], u: 'ng/mL FEU', o: ['sangue', 'vasos_mmii'], g: 'Coagulação',
    r: (p) => [0, age(p) > 50 ? age(p) * 10 : 500], sv: [null, 4000], pl: [0, 100000], cv: [{ re: /(µ|u|m)g\/m?l|mg\/l/i, f: 1000 }],
    txt: () => 'D-dímero ajustado à idade (idade×10 se > 50 anos). Valor elevado não confirma TEV – correlacionar com probabilidade clínica.' },
  { k: 'coombs', n: 'Coombs direto', a: ['coombs direto', 'antiglobulina direta'], t: 'q', o: ['sangue'], g: 'Hemograma',
    pos: { s: 0.5, txt: 'Positivo: avaliar hemólise autoimune', ref: { esp: 'Hematologia', motivo: 'Coombs direto positivo – investigar anemia hemolítica autoimune' } } },
  // -------------------------------------------------------------- GLICÍDICO
  { k: 'glicose', n: 'Glicemia de jejum', a: ['glicemia(?!\\s*(media|estimada|pos|2\\s*h|apos))( de jejum| jejum)?', 'glicose(?!\\s*(media|estimada|pos|2\\s*h|apos|urin|6))( de jejum| jejum| plasmatica| serica)?'], u: 'mg/dL', o: ['pancreas'], g: 'Metabolismo glicídico',
    r: [70, 99], sv: [45, 300], pl: [10, 1500], cv: [{ re: /mmol/i, f: 18 }],
    ref: (v) => (v < 54 ? { esp: 'Urgência', motivo: 'Hipoglicemia nível 2 (< 54 mg/dL)' } : v >= 400 ? { esp: 'Urgência', motivo: 'Hiperglicemia ≥ 400 mg/dL – avaliar cetoacidose/estado hiperosmolar' } : null),
    txt: (v) => (v >= 126 ? 'Compatível com diabetes (ADA/SBD: ≥ 126 mg/dL, confirmar)' : v >= 100 ? 'Glicemia de jejum alterada / pré-diabetes (100–125)' : v < 70 ? 'Hipoglicemia' : ''), src: 'ADA 2026 / SBD 2025' },
  { k: 'glicose_pp', n: 'Glicemia 2 h (TOTG / pós-prandial)', a: ['glicose\\s*(apos|pos|2\\s*h|120)', 'glicemia\\s*(apos|pos|2\\s*h|120)', 'totg.*120', '120 min'], u: 'mg/dL', o: ['pancreas'], g: 'Metabolismo glicídico',
    r: [0, 139], sv: [null, 350], pl: [20, 1500], cv: [{ re: /mmol/i, f: 18 }], txt: (v) => (v >= 200 ? 'Compatível com diabetes (TOTG 2 h ≥ 200)' : v >= 140 ? 'Tolerância diminuída à glicose (140–199)' : ''), src: 'ADA 2026 / SBD 2025 (SBD: TOTG 1 h ≥ 209 também diagnostica)' },
  { k: 'hba1c', n: 'Hemoglobina glicada (HbA1c)', a: ['hb\\s*s?\\s*a1c', 'hba1c', 'hemoglobina glica', 'a1c', 'glicohemoglobina'], u: '%', o: ['pancreas'], g: 'Metabolismo glicídico',
    r: [null, 5.6], sv: [null, 12], pl: [2.5, 20], cv: [{ re: /mmol\/mol/i, fn: (v) => v / 10.929 + 2.15 }],
    txt: (v) => (v >= 6.5 ? 'Compatível com diabetes (≥ 6,5%). Meta terapêutica usual < 7% (individualizar)' : v >= 5.7 ? 'Pré-diabetes (5,7–6,4%)' : ''), src: 'ADA 2026 / SBD 2025' },
  { k: 'gme', n: 'Glicose média estimada', a: ['glicose media estimada', 'glicemia media estimada', 'gme', 'eag'], u: 'mg/dL', o: ['pancreas'], g: 'Metabolismo glicídico', info: true },
  { k: 'insulina', n: 'Insulina de jejum', a: ['insulina(?!.*(anti|homa))( basal| de jejum| jejum)?$', 'insulina(?!.*(anti|homa))'], u: 'µUI/mL', o: ['pancreas'], g: 'Metabolismo glicídico', r: [2, 25], sv: [null, 60], pl: [0.1, 500], cap: 0.45 },
  { k: 'homa', n: 'HOMA-IR', a: ['homa[- ]?ir', 'indice homa', 'homa 1'], u: '', o: ['pancreas'], g: 'Metabolismo glicídico', r: [0, 2.7], sv: [null, 8], pl: [0, 60], cap: 0.5, src: 'BRAMS – Geloneze 2009' },
  { k: 'frutosamina', n: 'Frutosamina', a: ['frutosamina'], u: 'µmol/L', o: ['pancreas'], g: 'Metabolismo glicídico', r: [205, 285], sv: [null, 500], pl: [50, 1500] },
  { k: 'peptideoc', n: 'Peptídeo C', a: ['peptideo c'], u: 'ng/mL', o: ['pancreas'], g: 'Metabolismo glicídico', r: [0.8, 3.8], sv: [0.2, 10], pl: [0, 50], cap: 0.5 },
  // ------------------------------------------------------------------ LÍPIDES
  { k: 'ct', n: 'Colesterol total', a: ['colesterol total', '^colesterol$'], u: 'mg/dL', o: ['vasos', 'coracao'], g: 'Lípides', r: [0, 189], sv: [null, 500], pl: [30, 1500], cv: [{ re: /mmol/i, f: 38.67 }],
    txt: (v) => (v >= 310 ? 'CT ≥ 310: hipercolesterolemia grave – considerar hipercolesterolemia familiar (SBC 2025)' : ''), src: 'SBC 2025' },
  { k: 'ldl', n: 'LDL-colesterol', a: ['ldl', 'colesterol ldl', 'ldl[- ]colesterol'], u: 'mg/dL', o: ['vasos', 'coracao'], g: 'Lípides', r: [0, 114], sv: [null, 300], pl: [5, 1000], cv: [{ re: /mmol/i, f: 38.67 }], src: 'SBC 2025 (meta do risco baixo)',
    txt: (v) => 'Meta conforme risco CV (SBC 2025): baixo < 115; intermediário < 100; alto < 70; muito alto < 50; extremo < 40.' + (v >= 190 ? ' LDL ≥ 190: hipercolesterolemia grave – suspeitar de hipercolesterolemia familiar; risco alto por definição.' : ''),
    ref: (v) => (v >= 190 ? { esp: 'Cardiologia / Lipidologia (se HF provável)', motivo: 'LDL ≥ 190 mg/dL – rastrear hipercolesterolemia familiar (critérios Dutch Lipid Clinic)' } : null) },
  { k: 'hdl', n: 'HDL-colesterol', a: ['hdl(?!.*nao)', 'colesterol hdl', 'hdl[- ]colesterol'], u: 'mg/dL', o: ['vasos', 'coracao'], g: 'Lípides', r: (p) => [F(p) ? 50 : 40, null], sv: [20, null], pl: [5, 200], cv: [{ re: /mmol/i, f: 38.67 }], cap: 0.5 },
  { k: 'naohdl', n: 'Não-HDL colesterol', a: ['nao[- ]?hdl'], u: 'mg/dL', o: ['vasos', 'coracao'], g: 'Lípides', r: [0, 144], sv: [null, 280], pl: [10, 1500], src: 'SBC 2025 (metas: < 145 baixo, < 130 intermediário, < 100 alto, < 80 muito alto, < 70 extremo)' },
  { k: 'tg', n: 'Triglicérides', a: ['triglicer', 'triglicerideos', 'triacilglicer'], u: 'mg/dL', o: ['vasos', 'pancreas'], g: 'Lípides', r: [0, 149], sv: [null, 1000], pl: [10, 10000], cv: [{ re: /mmol/i, f: 88.57 }], src: 'SBC 2025 (< 150 em jejum; < 175 sem jejum)',
    ref: (v) => (v >= 1000 ? { esp: 'Endocrinologia / Urgência se dor abdominal', motivo: 'TG ≥ 1.000 mg/dL – alto risco de pancreatite (quilomicronemia)' } : null),
    txt: (v) => (v >= 500 ? 'TG ≥ 500: tratar para reduzir risco de pancreatite' : '') },
  { k: 'vldl', n: 'VLDL-colesterol', a: ['vldl'], u: 'mg/dL', o: ['vasos'], g: 'Lípides', r: [0, 30], sv: [null, 100], pl: [1, 1000], cap: 0.3 },
  { k: 'lpa', n: 'Lipoproteína(a)', a: ['lipoproteina\\s*\\(?a\\)?', 'lp\\s*\\(a\\)'], u: 'mg/dL', o: ['vasos', 'coracao'], g: 'Lípides', r: [0, 49], sv: [null, 300], pl: [0, 500], cv: [{ re: /nmol/i, f: 0.4 }], src: 'SBC 2025 / EAS 2022' },
  { k: 'apob', n: 'Apolipoproteína B', a: ['apolipoproteina b', 'apo\\s*b'], u: 'mg/dL', o: ['vasos'], g: 'Lípides', r: [0, 100], sv: [null, 200], pl: [10, 500] },
  // --------------------------------------------------------------------- RIM
  { k: 'creat', n: 'Creatinina', a: ['creatinina(?!\\s*(urin|na urina|em urina|.*clearance))( serica| no sangue| plasmatica)?'], u: 'mg/dL', o: ['rins'], g: 'Função renal',
    r: (p) => (F(p) ? [0.5, 1.1] : [0.7, 1.3]), sv: [null, 4], pl: [0.1, 25], cv: [{ re: /(µ|u)mol/i, f: 1 / 88.4 }] },
  { k: 'egfr', n: 'TFG estimada (CKD-EPI 2021)', a: ['\\*?e?tfg', '\\*?egfr', '(estimativa|taxa)( do)? (ritmo|taxa)? ?de filtracao glomerular', 'filtracao glomerular estimada', 'taxa de filtracao glomerular'], u: 'mL/min/1,73m²', o: ['rins'], g: 'Função renal',
    r: [60, null], sv: [15, null], pl: [1, 200],
    sf: (v) => (v >= 60 ? 0 : v >= 45 ? 0.3 : v >= 30 ? 0.55 : v >= 15 ? 0.8 : 1),
    ref: (v) => (v < 30 ? { esp: 'Nefrologia', motivo: `TFG < 30 (KDIGO G${v < 15 ? 5 : 4})` } : null),
    txt: (v) => (v >= 90 ? 'G1' : v >= 60 ? 'G2 (só é DRC se houver albuminúria/lesão)' : v >= 45 ? 'DRC G3a' : v >= 30 ? 'DRC G3b' : v >= 15 ? 'DRC G4' : 'DRC G5 (falência renal)'), src: 'KDIGO 2024' },
  { k: 'clcr', n: 'Clearance de creatinina', a: ['clearance (corrigido|de creatinina)(?!.*s\\/)', 'depuracao de creatinina'], u: 'mL/min/1,73m²', o: ['rins'], g: 'Função renal', r: [60, null], sv: [15, null], pl: [1, 250],
    sf: (v) => (v >= 60 ? 0 : v >= 45 ? 0.3 : v >= 30 ? 0.55 : v >= 15 ? 0.8 : 1),
    ref: (v) => (v < 30 ? { esp: 'Nefrologia', motivo: 'Clearance < 30 mL/min' } : null), src: 'KDIGO 2024' },
  { k: 'ureia', n: 'Ureia', a: ['ureia', 'uréia'], u: 'mg/dL', o: ['rins'], g: 'Função renal', r: [10, 50], sv: [null, 150], pl: [2, 600], cv: [{ re: /mmol/i, f: 6.006 }] },
  { k: 'bun', n: 'BUN (nitrogênio ureico)', a: ['bun', 'nitrogenio ureico'], u: 'mg/dL', o: ['rins'], g: 'Função renal', r: [6, 23], sv: [null, 70], pl: [1, 300] },
  { k: 'cistatina', n: 'Cistatina C', a: ['cistatina'], u: 'mg/L', o: ['rins'], g: 'Função renal', r: [0.6, 1.0], sv: [null, 3], pl: [0.2, 10] },
  { k: 'acurico', n: 'Ácido úrico', a: ['acido urico', 'urato'], u: 'mg/dL', o: ['rins', 'articulacoes'], g: 'Função renal', r: (p) => (F(p) ? [2.4, 6.0] : [3.4, 7.0]), sv: [null, 12], pl: [0.3, 30],
    cv: [{ re: /(µ|u)mol/i, f: 1 / 59.48 }], txt: (v) => (v > 6.8 ? 'Hiperuricemia (> 6,8 = saturação do urato). Em gota, alvo < 6 (ACR 2020)' : '') },
  { k: 'na', n: 'Sódio', a: ['sodio', '^na\\+?$'], u: 'mmol/L', o: ['rins'], g: 'Eletrólitos', r: [135, 145], sv: [120, 160], pl: [90, 200],
    ref: (v) => (v < 125 || v > 155 ? { esp: 'Urgência', motivo: v < 125 ? 'Hiponatremia grave (< 125)' : 'Hipernatremia grave (> 155)' } : null) },
  { k: 'k', n: 'Potássio', a: ['potassio', '^k\\+?$'], u: 'mmol/L', o: ['rins', 'coracao'], g: 'Eletrólitos', r: [3.5, 5.3], sv: [2.0, 7.0], pl: [1, 12], src: 'UK Kidney Association 2026',
    ref: (v) => (v < 2.8 || v >= 6.0 ? { esp: 'Urgência (ECG imediato)', motivo: v < 2.8 ? 'Hipocalemia grave' : 'Hipercalemia ≥ 6,0 mmol/L' } : null) },
  { k: 'cl', n: 'Cloro', a: ['cloro', 'cloreto'], u: 'mmol/L', o: ['rins'], g: 'Eletrólitos', r: [98, 107], sv: [85, 120], pl: [60, 150], cap: 0.5 },
  { k: 'ca', n: 'Cálcio total', a: ['calcio(?!\\s*(ion|urin))( total| serico)?'], u: 'mg/dL', o: ['ossos', 'tireoide'], g: 'Eletrólitos', r: [8.6, 10.2], sv: [6.5, 13], pl: [3, 20], cv: [{ re: /mmol/i, f: 4.008 }],
    ref: (v) => (v >= 12 || v < 7 ? { esp: 'Urgência', motivo: v >= 12 ? 'Hipercalcemia ≥ 12 mg/dL' : 'Hipocalcemia grave' } : v > 10.5 ? { esp: 'Endocrinologia', motivo: 'Hipercalcemia – investigar hiperparatireoidismo/neoplasia (dosar PTH)' } : null) },
  { k: 'caion', n: 'Cálcio iônico', a: ['calcio ionico', 'calcio ionizado', '^ca\\s*\\+\\+'], u: 'mmol/L', o: ['ossos', 'tireoide'], g: 'Eletrólitos', r: [1.12, 1.32], sv: [0.8, 1.6], pl: [0.3, 3], scale: [{ min: 2.5, f: 1 / 4.008 }] },
  { k: 'mg', n: 'Magnésio', a: ['magnesio'], u: 'mg/dL', o: ['rins'], g: 'Eletrólitos', r: [1.6, 2.4], sv: [0.9, 4.5], pl: [0.2, 10], cv: [{ re: /mmol/i, f: 2.43 }] },
  { k: 'p', n: 'Fósforo', a: ['fosforo', 'fosfato'], u: 'mg/dL', o: ['ossos', 'rins'], g: 'Eletrólitos', r: [2.5, 4.5], sv: [1.0, 7.5], pl: [0.3, 20], cv: [{ re: /mmol/i, f: 3.097 }] },
  { k: 'bic', n: 'Bicarbonato', a: ['bicarbonato', 'hco3'], u: 'mmol/L', o: ['rins'], g: 'Eletrólitos', r: [22, 29], sv: [12, 40], pl: [3, 60] },
  { k: 'acr', n: 'Albuminúria (relação albumina/creatinina)', a: ['relacao albumina\\s*/?\\s*creatinina', 'rac\\b', 'albumina\\s*/\\s*creatinina'], u: 'mg/g', o: ['rins'], g: 'Função renal', ctx: 'any', r: [0, 29], sv: [null, 1000], pl: [0, 20000], scale: [{ max: 5, f: 1000 }],
    ref: (v) => (v >= 300 ? { esp: 'Nefrologia', motivo: 'Albuminúria A3 (≥ 300 mg/g) – critério KDIGO de encaminhamento' } : null), txt: (v) => (v >= 300 ? 'A3 (gravemente aumentada)' : v >= 30 ? 'A2 (moderadamente aumentada)' : 'A1'), src: 'KDIGO 2024' },
  { k: 'malb24', n: 'Albuminúria de 24 h', a: ['albumina urinaria', 'microalbuminuria( 24 horas)?', 'albuminuria( de)? 24'], u: 'mg/24h', o: ['rins'], g: 'Função renal', ctx: 'any', r: [0, 29], sv: [null, 1000], pl: [0, 20000],
    ref: (v) => (v >= 300 ? { esp: 'Nefrologia', motivo: 'Albuminúria ≥ 300 mg/24 h (A3)' } : null), src: 'KDIGO 2024' },
  { k: 'prot24', n: 'Proteinúria de 24 h', a: ['proteinuria( de)? 24', 'proteinas? (totais )?(na )?urina (de )?24'], u: 'mg/24h', o: ['rins'], g: 'Função renal', ctx: 'any', r: [0, 149], sv: [null, 3500], pl: [0, 30000], scale: [{ max: 30, f: 1000 }],
    ref: (v) => (v >= 500 ? { esp: 'Nefrologia', motivo: 'Proteinúria ≥ 500 mg/24 h' } : null), txt: (v) => (v >= 3500 ? 'Proteinúria nefrótica' : '') },
  { k: 'rpc', n: 'Relação proteína/creatinina urinária', a: ['relacao proteina\\s*/?\\s*creatinina', 'proteina\\s*/\\s*creatinina'], u: 'mg/g', o: ['rins'], g: 'Função renal', ctx: 'any', r: [0, 149], sv: [null, 3500], pl: [0, 30000], scale: [{ max: 30, f: 1000 }],
    ref: (v) => (v >= 500 ? { esp: 'Nefrologia', motivo: 'RPC ≥ 500 mg/g (KDIGO)' } : null) },
  // ------------------------------------------------------------------ FÍGADO
  { k: 'ast', n: 'AST / TGO', a: ['tgo', 'ast\\b', 'aspartato', 'transaminase oxal'], u: 'U/L', o: ['figado', 'musculos'], g: 'Fígado', r: (p) => [0, F(p) ? 32 : 40], sv: (p) => [null, (F(p) ? 32 : 40) * 10], pl: [1, 30000],
    ref: (v, p) => (v >= (F(p) ? 32 : 40) * 5 ? { esp: 'Gastroenterologia / Hepatologia', motivo: 'AST ≥ 5× LSN (ACG 2017: avaliação prioritária)' } : null) },
  { k: 'alt', n: 'ALT / TGP', a: ['tgp', 'alt\\b', 'alanina', 'transaminase piru'], u: 'U/L', o: ['figado'], g: 'Fígado', r: (p) => [0, F(p) ? 25 : 33], sv: (p) => [null, (F(p) ? 25 : 33) * 10], pl: [1, 30000],
    ref: (v, p) => (v >= (F(p) ? 25 : 33) * 5 ? { esp: 'Gastroenterologia / Hepatologia', motivo: 'ALT ≥ 5× LSN (ACG 2017)' } : null),
    txt: () => 'LSN baseado em população saudável (ACG 2017): 33 U/L homens, 25 U/L mulheres', src: 'ACG 2017 – Kwo et al.' },
  { k: 'ggt', n: 'Gama-GT', a: ['gama[- ]?gt', 'ggt', 'gama glutamil', 'gamaglutamil'], u: 'U/L', o: ['figado', 'vesicula'], g: 'Fígado', r: (p) => [0, F(p) ? 40 : 60], sv: (p) => [null, F(p) ? 400 : 600], pl: [1, 10000] },
  { k: 'fa', n: 'Fosfatase alcalina', a: ['fosfatase alcalina', '^fal?$'], u: 'U/L', o: ['figado', 'ossos'], g: 'Fígado', r: (p) => (age(p) < 18 ? [40, 500] : [35, 129]), sv: [null, 600], pl: [5, 5000], txt: (v) => (v > 129 ? 'Origem hepática (colestase – ver GGT) ou óssea' : '') },
  { k: 'bt', n: 'Bilirrubina total', a: ['bilirrubina total'], u: 'mg/dL', o: ['figado', 'vesicula'], g: 'Fígado', r: [0.2, 1.2], sv: [null, 6], pl: [0.01, 60], cv: [{ re: /(µ|u)mol/i, f: 1 / 17.1 }] },
  { k: 'bd', n: 'Bilirrubina direta', a: ['bilirrubina direta', 'bilirrubina conjugada'], u: 'mg/dL', o: ['figado', 'vesicula'], g: 'Fígado', r: [0, 0.3], sv: [null, 4], pl: [0, 40],
    ref: (v) => (v >= 2 ? { esp: 'Gastroenterologia / Cirurgia (conforme USG)', motivo: 'Hiperbilirrubinemia direta ≥ 2 mg/dL – colestase/icterícia obstrutiva?' } : null) },
  { k: 'bi', n: 'Bilirrubina indireta', a: ['bilirrubina indireta', 'bilirrubina nao conjugada'], u: 'mg/dL', o: ['figado', 'sangue'], g: 'Fígado', r: [0, 0.9], sv: [null, 5], pl: [0, 40], cap: 0.55,
    txt: (v) => (v > 0.9 ? 'Predomínio indireto: Gilbert (benigno) ou hemólise' : '') },
  { k: 'albumina', n: 'Albumina', a: ['albumina(?!\\s*(urin|\\/|creat))( serica)?'], u: 'g/dL', o: ['figado'], g: 'Fígado', r: [3.5, 5.2], sv: [2.0, null], pl: [0.5, 8], cv: [{ re: /g\/l/i, f: 0.1 }] },
  { k: 'pt', n: 'Proteínas totais', a: ['proteinas totais(?!.*urina)'], u: 'g/dL', o: ['figado'], g: 'Fígado', r: [6.0, 8.3], sv: [4, 10.5], pl: [2, 15], cap: 0.5 },
  { k: 'globulina', n: 'Globulinas', a: ['globulinas?$', 'globulina(?!.*(sex|tirox|shbg))'], u: 'g/dL', o: ['imune'], g: 'Fígado', r: [2.0, 3.5], sv: [1, 6], pl: [0.3, 12],
    ref: (v) => (v > 4.5 ? { esp: 'Hematologia', motivo: 'Hiperglobulinemia – solicitar eletroforese (excluir gamopatia monoclonal)' } : null) },
  { k: 'amilase', n: 'Amilase', a: ['amilase'], u: 'U/L', o: ['pancreas'], g: 'Pâncreas', r: [28, 100], sv: [null, 600], pl: [2, 20000],
    ref: (v) => (v >= 300 ? { esp: 'Urgência', motivo: 'Amilase ≥ 3× LSN – critério para pancreatite aguda (com dor)' } : null) },
  { k: 'lipase', n: 'Lipase', a: ['lipase'], u: 'U/L', o: ['pancreas'], g: 'Pâncreas', r: [0, 60], sv: [null, 600], pl: [1, 20000],
    ref: (v) => (v >= 180 ? { esp: 'Urgência', motivo: 'Lipase ≥ 3× LSN – critério para pancreatite aguda (com dor)' } : null), txt: () => 'LSN varia por método (60–160 U/L). Elevações < 3× LSN são inespecíficas.' },
  { k: 'ldh', n: 'LDH (desidrogenase láctica)', a: ['ldh', 'lactato desidrogenase', 'desidrogenase lat'], u: 'U/L', o: ['sangue'], g: 'Inflamação', r: [135, 225], sv: [null, 1000], pl: [20, 20000] },
  // ------------------------------------------------------------------- FERRO
  { k: 'ferritina', n: 'Ferritina', a: ['ferritina'], u: 'ng/mL', o: ['sangue', 'figado'], g: 'Ferro e vitaminas',
    r: (p) => [30, F(p) ? 150 : 200], sv: [-10, 2000], pl: [0.5, 100000],
    ref: (v) => (v >= 1000 ? { esp: 'Hematologia / Hepatologia', motivo: 'Ferritina ≥ 1.000 ng/mL – investigar sobrecarga de ferro (hemocromatose), hepatopatia, inflamação' } : null),
    txt: (v, p) => (v < 15 ? 'Depleção de ferro (OMS < 15)' : v < 30 ? 'Provável ferropenia (< 30; AGA: < 45 na investigação de anemia)' : v > (F(p) ? 150 : 200) ? 'Hiperferritinemia (OMS 2020: > 150 M, > 200 H): inflamação, esteatose, álcool, sobrecarga de ferro (ver saturação de transferrina)' : ''), src: 'OMS 2020 / AGA 2020' },
  { k: 'ferro', n: 'Ferro sérico', a: ['ferro serico', '^ferro$', 'ferro(?!.*(capac|ligac|transf))'], u: 'µg/dL', o: ['sangue'], g: 'Ferro e vitaminas', r: [60, 170], sv: [20, 300], pl: [2, 1000], cap: 0.5 },
  { k: 'ist', n: 'Saturação de transferrina', a: ['saturacao (da |de )?transferrina', 'indice de saturacao', 'ist\\b'], u: '%', o: ['sangue'], g: 'Ferro e vitaminas', r: [20, 45], sv: [8, 85], pl: [1, 100],
    txt: (v) => (v < 20 ? 'Baixa: ferropenia' : v > 45 ? 'Elevada: rastrear hemocromatose (HFE) se ferritina alta' : '') },
  { k: 'transferrina', n: 'Transferrina', a: ['^transferrina'], u: 'mg/dL', o: ['sangue'], g: 'Ferro e vitaminas', r: [200, 360], sv: [100, 500], pl: [30, 1000], cap: 0.4 },
  { k: 'ctlf', n: 'Capacidade total de ligação do ferro', a: ['capacidade total', 'ctlf', 'tibc'], u: 'µg/dL', o: ['sangue'], g: 'Ferro e vitaminas', r: [250, 450], sv: [100, 600], pl: [50, 1000], cap: 0.4 },
  { k: 'b12', n: 'Vitamina B12', a: ['vitamina b[- ]?12', 'cobalamina', '^b12'], u: 'pg/mL', o: ['sangue'], g: 'Ferro e vitaminas', r: [200, null], bl: [200, 300], sv: [100, null], pl: [20, 20000], cv: [{ re: /pmol/i, f: 1.355 }],
    txt: (v) => (v < 300 && v >= 200 ? 'Limítrofe (200–300): dosar ácido metilmalônico/homocisteína se sintomas' : v < 200 ? 'Deficiência de B12' : '') },
  { k: 'folato', n: 'Ácido fólico (folato)', a: ['acido folico', 'folato'], u: 'ng/mL', o: ['sangue'], g: 'Ferro e vitaminas', r: [4, null], sv: [1.5, null], pl: [0.3, 100] },
  { k: 'vitd', n: 'Vitamina D (25-OH)', a: ['vitamina d(\\s*[-–]?\\s*25\\s*[-–]?\\s*hidroxi)?', '25\\s*[-–]?\\s*hidroxi\\s*-?\\s*vitamina d', '25[- ]?hidroxivitamina d', '25\\s*\\(?oh\\)?\\s*(vitamina )?d', 'calcidiol'], u: 'ng/mL', o: ['ossos'], g: 'Ferro e vitaminas',
    r: (p) => [age(p) >= 60 ? 30 : 20, 100], sv: [8, 150], pl: [1, 400], cv: [{ re: /nmol/i, f: 0.4 }],
    txt: (v, p) => (v < 12 ? 'Deficiência grave (< 12)' : v < 20 ? 'Deficiência (< 20 ng/mL)' : v < 30 && age(p) >= 60 ? 'Insuficiente para grupos de risco/≥ 60 anos (alvo 30–60)' : v > 100 ? 'Risco de toxicidade/hipercalcemia' : ''), src: 'SBPC/SBEM 2017; Endocrine Society 2024 (não dosar de rotina)' },
  { k: 'zinco', n: 'Zinco', a: ['zinco'], u: 'µg/dL', o: ['sangue'], g: 'Ferro e vitaminas', r: [70, 120], sv: [30, 200], pl: [5, 500], cap: 0.4 },
  { k: 'vitc', n: 'Vitamina C', a: ['vitamina c', 'acido ascorbico'], u: 'mg/dL', o: ['sangue'], g: 'Ferro e vitaminas', r: [0.2, 2.1], sv: [0.05, null], pl: [0, 10], cap: 0.4 },
  { k: 'homocisteina', n: 'Homocisteína', a: ['homocisteina'], u: 'µmol/L', o: ['vasos'], g: 'Ferro e vitaminas', r: [5, 15], sv: [null, 50], pl: [1, 300], cap: 0.55 },
  // ------------------------------------------------------------- INFLAMAÇÃO
  { k: 'pcr', n: 'Proteína C reativa', a: ['proteina c reativa(?!.*(ultra|alta sens))', '^pcr(?!.*us)'], u: 'mg/L', o: ['imune'], g: 'Inflamação', r: [0, 5], sv: [null, 100], pl: [0, 700], cv: [{ re: /mg\/dl/i, f: 10 }],
    txt: (v) => (v > 100 ? 'PCR > 100 mg/L: sugere infecção bacteriana/inflamação importante' : '') },
  { k: 'pcrus', n: 'PCR ultrassensível', a: ['pcr[- ]?(us|ultra)', 'proteina c reativa (ultra|alta) ?sens'], u: 'mg/L', o: ['vasos', 'imune'], g: 'Inflamação', r: [0, 3], sv: [null, 20], pl: [0, 300], cv: [{ re: /mg\/dl/i, f: 10 }], cap: 0.5,
    txt: () => 'Risco CV (AHA): < 1 baixo; 1–3 intermediário; > 3 alto (repetir se > 10)' },
  { k: 'procalcitonina', n: 'Procalcitonina', a: ['procalcitonina'], u: 'ng/mL', o: ['imune'], g: 'Inflamação', r: [0, 0.5], sv: [null, 10], pl: [0, 1000],
    ref: (v) => (v >= 2 ? { esp: 'Urgência', motivo: 'Procalcitonina ≥ 2 – alta probabilidade de sepse bacteriana' } : null) },
  { k: 'fr', n: 'Fator reumatoide', a: ['fator reumatoide', 'latex.*fator', '^fr$'], u: 'UI/mL', o: ['articulacoes'], g: 'Reumatologia', r: [0, 14], sv: [null, 150], pl: [0, 5000], cap: 0.5 },
  { k: 'aslo', n: 'ASLO (antiestreptolisina O)', a: ['aslo', 'antiestreptolisina'], u: 'UI/mL', o: ['imune'], g: 'Reumatologia', r: [0, 200], sv: [null, 800], pl: [0, 5000], cap: 0.4 },
  { k: 'anticcp', n: 'Anti-CCP', a: ['anti[- ]?ccp', 'peptideo citrulinado'], u: 'U/mL', o: ['articulacoes'], g: 'Reumatologia', r: [0, 20], sv: [null, 200], pl: [0, 5000],
    ref: (v) => (v > 20 ? { esp: 'Reumatologia', motivo: 'Anti-CCP positivo – alta especificidade para artrite reumatoide' } : null) },
  { k: 'dsdna', n: 'Anti-DNA nativo (dsDNA)', a: ['anti[- ]?dsdna', 'anti[- ]?dna'], u: 'UI/mL', o: ['imune'], g: 'Reumatologia', r: [0, 10], sv: [null, 100], pl: [0, 5000],
    ref: (v) => (v > 15 ? { esp: 'Reumatologia', motivo: 'Anti-dsDNA reagente – sugere LES' } : null) },
  { k: 'antiro', n: 'Anti-Ro (SS-A)', a: ['anti\\W*ss\\W*a\\b', 'anti[- ]?ro\\b'], u: 'U/mL', o: ['imune'], g: 'Reumatologia', r: [0, 7], sv: [null, 50], pl: [0, 5000],
    ref: (v) => (v > 10 ? { esp: 'Reumatologia', motivo: 'Anti-Ro reagente (Sjögren/LES; atenção em gestantes)' } : null) },
  { k: 'antila', n: 'Anti-La (SS-B)', a: ['anti\\W*ss\\W*b\\b', 'anti[- ]?la\\b'], u: 'U/mL', o: ['imune'], g: 'Reumatologia', r: [0, 7], sv: [null, 50], pl: [0, 5000],
    ref: (v) => (v > 10 ? { esp: 'Reumatologia', motivo: 'Anti-La reagente' } : null) },
  { k: 'antirnp', n: 'Anti-RNP', a: ['anti[- ]?rnp', 'anticorpos quantitativo'], u: 'U/mL', o: ['imune'], g: 'Reumatologia', sec: /rnp/i, r: [0, 5], sv: [null, 50], pl: [0, 5000],
    ref: (v) => (v > 10 ? { esp: 'Reumatologia', motivo: 'Anti-RNP reagente (DMTC/LES)' } : null) },
  { k: 'antism', n: 'Anti-Sm', a: ['anti[- ]?sm\\b'], u: 'U/mL', o: ['imune'], g: 'Reumatologia', r: [0, 7], sv: [null, 50], pl: [0, 5000],
    ref: (v) => (v > 10 ? { esp: 'Reumatologia', motivo: 'Anti-Sm reagente – específico de LES' } : null) },
  { k: 'c3', n: 'Complemento C3', a: ['complemento( serico)? c3', '^c3\\b'], u: 'mg/dL', o: ['imune'], g: 'Reumatologia', r: [90, 180], sv: [40, null], pl: [5, 500], cap: 0.55 },
  { k: 'c4', n: 'Complemento C4', a: ['complemento( serico)? c4', '^c4\\b', 'c4 - complemento'], u: 'mg/dL', o: ['imune'], g: 'Reumatologia', r: [10, 40], sv: [3, null], pl: [0.5, 200], cap: 0.55 },
  { k: 'acl_igm', n: 'Anticardiolipina IgM', a: ['cardiolipina igm', 'anticardiolipina igm'], u: 'MPL', o: ['sangue', 'imune'], g: 'Reumatologia', r: [0, 10], sv: [null, 80], pl: [0, 1000],
    ref: (v) => (v > 40 ? { esp: 'Reumatologia / Hematologia', motivo: 'Anticardiolipina em título médio/alto (> 40) – critério laboratorial de SAF (repetir em 12 semanas)' } : null), txt: (v) => (v > 10 && v <= 40 ? 'Fracamente positivo (10–40)' : '') },
  { k: 'acl_igg', n: 'Anticardiolipina IgG', a: ['cardiolipina igg', 'anticardiolipina igg'], u: 'GPL', o: ['sangue', 'imune'], g: 'Reumatologia', r: [0, 10], sv: [null, 80], pl: [0, 1000],
    ref: (v) => (v > 40 ? { esp: 'Reumatologia / Hematologia', motivo: 'Anticardiolipina IgG > 40 – critério laboratorial de SAF' } : null) },
  { k: 'fan', n: 'FAN (anticorpos antinúcleo)', a: ['fan\\b', 'fator antinuclear', 'anticorpos? anti[- ]?nucleo', 'pesquisa de anticorpos antinucleo'], t: 'q', o: ['imune'], g: 'Reumatologia', titer: true,
    posFn: (txt) => { const t = titer(txt); const dfs = /pontilhado fino denso|ac-2/i.test(txt); if (dfs) return { s: 0.15, txt: 'Padrão pontilhado fino denso (AC-2) – geralmente não associado a doença autoimune' };
      if (t >= 640) return { s: 0.6, txt: `Título 1/${t}`, ref: { esp: 'Reumatologia', motivo: 'FAN em título alto (≥ 1/640) – correlacionar com clínica' } };
      if (t >= 160) return { s: 0.45, txt: `Título 1/${t} – significado depende da clínica` }; return { s: 0.2, txt: t ? `Título baixo 1/${t} (comum em saudáveis)` : 'Reagente' }; } },
  // ------------------------------------------------------------------ CORAÇÃO / MÚSCULO
  { k: 'ck', n: 'CK (creatinofosfoquinase)', a: ['^ck\\b', 'cpk', 'creatinofosfoquinase', 'creatina quinase', 'creatinoquinase'], u: 'U/L', o: ['musculos', 'coracao'], g: 'Músculo / Coração', r: (p) => [0, F(p) ? 192 : 308], sv: [null, 5000], pl: [2, 500000],
    ref: (v, p) => (v >= (F(p) ? 192 : 308) * 10 ? { esp: 'Urgência', motivo: 'CK ≥ 10× LSN – rabdomiólise? (hidratar, avaliar função renal)' } : null) },
  { k: 'cmb', n: 'CK-MB massa', a: ['ck[- ]?mb'], u: 'ng/mL', o: ['coracao'], g: 'Músculo / Coração', r: [0, 5], sv: [null, 25], pl: [0, 1000],
    ref: (v) => (v > 5 ? { esp: 'Urgência / Cardiologia', motivo: 'CK-MB elevada – excluir síndrome coronariana aguda' } : null) },
  { k: 'tropo', n: 'Troponina', a: ['troponina'], u: 'ng/L', o: ['coracao'], g: 'Músculo / Coração', r: [0, 14], sv: [null, 100], pl: [0, 100000], cv: [{ re: /ng\/ml/i, f: 1000 }, { re: /pg\/ml/i, f: 1 }],
    ref: (v) => (v > 14 ? { esp: 'Urgência / Cardiologia', motivo: 'Troponina acima do percentil 99 – excluir lesão miocárdica/IAM' } : null), txt: () => 'Percentil 99 depende do ensaio (hs-cTnT 14 ng/L; hs-cTnI ~16–34 ng/L)' },
  { k: 'bnp', n: 'BNP', a: ['^bnp', 'peptideo natriuretico tipo b(?!.*pro)'], u: 'pg/mL', o: ['coracao'], g: 'Músculo / Coração', r: [0, 35], sv: [null, 1000], pl: [0, 50000],
    ref: (v) => (v > 100 ? { esp: 'Cardiologia', motivo: 'BNP > 100 pg/mL – ecocardiograma e avaliação especializada (NICE NG106)' } : null), txt: () => 'ESC 2021 (não agudo): BNP ≥ 35 sugere IC – solicitar ecocardiograma' },
  { k: 'ntprobnp', n: 'NT-proBNP', a: ['nt[- ]?pro[- ]?bnp', 'porcao n[- ]terminal'], u: 'pg/mL', o: ['coracao'], g: 'Músculo / Coração', r: (p) => [0, age(p) >= 75 ? 450 : 125], sv: [null, 5000], pl: [0, 100000],
    ref: (v) => (v >= 400 ? { esp: 'Cardiologia', motivo: `NT-proBNP ${v >= 2000 ? '> 2.000 (avaliação em até 2 semanas)' : '400–2.000 (avaliação em até 6 semanas)'} – NICE NG106` } : null), src: 'ESC 2021 / NICE NG106' },
  // --------------------------------------------------------------- TIREOIDE
  { k: 'tsh', n: 'TSH', a: ['tsh', 'hormonio tireoestimulante', 'tireotrofina'], u: 'µUI/mL', o: ['tireoide'], g: 'Tireoide',
    r: (p) => [0.4, age(p) >= 80 ? 6.7 : age(p) >= 60 ? 5.8 : 4.5], sv: [0.01, 20], pl: [0.001, 500],
    ref: (v) => (v < 0.1 ? { esp: 'Endocrinologia', motivo: 'TSH suprimido (< 0,1) – hipertireoidismo? (dosar T4L/T3; TRAb)' } : null),
    txt: (v) => (v > 10 ? 'Hipotireoidismo (TSH > 10: tratamento indicado)' : v > 4.5 ? 'Possível hipotireoidismo subclínico (repetir com T4L e anti-TPO)' : v < 0.4 ? 'TSH baixo – hipertireoidismo subclínico/clínico?' : ''), src: 'ATA / Fontes 2013' },
  { k: 't4l', n: 'T4 livre', a: ['t4 livre', 'tiroxina livre', 't4l', 'ft4'], u: 'ng/dL', o: ['tireoide'], g: 'Tireoide', r: [0.9, 1.7], sv: [0.3, 4], pl: [0.05, 10], cv: [{ re: /pmol/i, f: 1 / 12.87 }],
    ref: (v) => (v > 2.0 ? { esp: 'Endocrinologia', motivo: 'T4 livre elevado – hipertireoidismo clínico?' } : null) },
  { k: 't4', n: 'T4 total', a: ['t4 total', 'tiroxina total', '^t4$'], u: 'µg/dL', o: ['tireoide'], g: 'Tireoide', r: [5, 12], sv: [2, 20], pl: [0.5, 40], cap: 0.5 },
  { k: 't3', n: 'T3 total', a: ['t3 total', 'triiodotironina(?!.*livre)', '^t3$'], u: 'ng/dL', o: ['tireoide'], g: 'Tireoide', r: [80, 200], sv: [40, 400], pl: [10, 1500], cap: 0.55 },
  { k: 't3l', n: 'T3 livre', a: ['t3 livre', 'ft3', 'triiodotironina livre'], u: 'pg/mL', o: ['tireoide'], g: 'Tireoide', r: [2.3, 4.2], sv: [1, 10], pl: [0.3, 40], cap: 0.55 },
  { k: 'antitpo', n: 'Anti-TPO', a: ['anti[- ]?tpo', 'antiperoxidase', 'anticorpos? anti[- ]?peroxidase', 'anti[- ]?tireoperoxidase'], u: 'UI/mL', o: ['tireoide'], g: 'Tireoide', r: [0, 34], sv: [null, 600], pl: [0, 10000], cap: 0.4, txt: (v) => (v > 34 ? 'Autoimunidade tireoidiana (Hashimoto) – risco de evolução para hipotireoidismo' : '') },
  { k: 'trab', n: 'TRAb', a: ['trab', 'anti[- ]?receptor de tsh', 'anticorpo anti-receptor'], u: 'UI/L', o: ['tireoide'], g: 'Tireoide', r: [0, 1.75], sv: [null, 20], pl: [0, 500],
    ref: (v) => (v > 1.75 ? { esp: 'Endocrinologia', motivo: 'TRAb positivo – doença de Graves' } : null) },
  { k: 'calcitonina', n: 'Calcitonina', a: ['calcitonina'], u: 'pg/mL', o: ['tireoide'], g: 'Tireoide', r: (p) => [0, F(p) ? 5 : 8.4], sv: [null, 100], pl: [0, 100000],
    ref: (v) => (v >= 20 ? { esp: 'Endocrinologia / Cirurgia de cabeça e pescoço', motivo: 'Calcitonina elevada – excluir carcinoma medular de tireoide' } : null) },
  { k: 'pth', n: 'PTH (paratormônio)', a: ['pth', 'paratormonio', 'paratohormonio'], u: 'pg/mL', o: ['tireoide', 'ossos'], g: 'Tireoide', r: [15, 65], sv: [5, 300], pl: [1, 5000],
    txt: (v) => (v > 65 ? 'PTH alto: hiperparatireoidismo primário (Ca alto) ou secundário (vit. D baixa/DRC)' : '') },
  // ------------------------------------------------------------- HORMÔNIOS
  { k: 'prolactina', n: 'Prolactina', a: ['prolactina'], u: 'ng/mL', o: ['cerebro'], g: 'Hormônios', r: (p) => [0, F(p) ? 25 : 15], sv: [null, 200], pl: [0.1, 20000],
    ref: (v) => (v >= 100 ? { esp: 'Endocrinologia', motivo: 'Prolactina ≥ 100 ng/mL – investigar prolactinoma (RM de sela)' } : null),
    txt: (v, p) => (v > (F(p) ? 25 : 15) ? 'Excluir fármacos, hipotireoidismo, gestação e macroprolactina' : '') },
  { k: 'cortisol', n: 'Cortisol (manhã)', a: ['cortisol(?!.*(livre|urin|saliv|noturn|23|24))'], u: 'µg/dL', o: ['adrenais'], g: 'Hormônios', r: [6, 23], sv: [2, 40], pl: [0.1, 200],
    ref: (v) => (v < 3 ? { esp: 'Endocrinologia (urgência se instável)', motivo: 'Cortisol matinal < 3 µg/dL – insuficiência adrenal provável' } : null) },
  { k: 'testo', n: 'Testosterona total', a: ['testosterona(?!.*(livre|biodisp))( total)?'], u: 'ng/dL', o: ['testiculos', 'ovarios'], g: 'Hormônios', r: (p) => (F(p) ? [8, 60] : [264, 916]), sv: (p) => (F(p) ? [null, 200] : [100, null]), pl: [1, 3000],
    cv: [{ re: /nmol/i, f: 28.84 }, { re: /ng\/ml/i, f: 100 }],
    ref: (v, p) => (F(p) && v >= 150 ? { esp: 'Endocrinologia / Ginecologia', motivo: 'Testosterona ≥ 150 ng/dL em mulher – excluir tumor produtor de andrógenos' } : null),
    txt: (v, p) => (!F(p) && v < 264 ? 'Baixa (AUA 2018: < 300; CDC harmonizado: < 264). Confirmar com 2ª coleta matinal' : ''), src: 'Travison 2017 / AUA 2018' },
  { k: 'testol', n: 'Testosterona livre', a: ['testosterona livre'], u: 'ng/dL', o: ['testiculos', 'ovarios'], g: 'Hormônios', r: (p) => (F(p) ? [0.1, 0.85] : [4.6, 22.4]), sv: (p) => (F(p) ? [null, 3] : [1.5, null]), pl: [0, 100], cap: 0.5 },
  { k: 'estradiol', n: 'Estradiol', a: ['estradiol'], u: 'pg/mL', o: ['ovarios', 'testiculos'], g: 'Hormônios', info: true, infoTxt: 'Interpretar conforme fase do ciclo/menopausa' },
  { k: 'fsh', n: 'FSH', a: ['fsh', 'hormonio foliculo'], u: 'mUI/mL', o: ['ovarios', 'testiculos', 'cerebro'], g: 'Hormônios', info: true, infoTxt: 'Interpretar conforme fase do ciclo/menopausa (FSH > 25–30 sugere menopausa)' },
  { k: 'lh', n: 'LH', a: ['^lh\\b', 'hormonio luteinizante'], u: 'mUI/mL', o: ['ovarios', 'testiculos', 'cerebro'], g: 'Hormônios', info: true, infoTxt: 'Interpretar conforme fase do ciclo' },
  { k: 'progesterona', n: 'Progesterona', a: ['progesterona(?!.*17)'], u: 'ng/mL', o: ['ovarios'], g: 'Hormônios', info: true, infoTxt: 'Fase lútea > 3 ng/mL sugere ovulação' },
  { k: 'shbg', n: 'SHBG', a: ['shbg', 'globulina (ligadora|transportadora) de hormonios sexuais'], u: 'nmol/L', o: ['testiculos', 'ovarios'], g: 'Hormônios', info: true },
  { k: 'dheas', n: 'DHEA-S', a: ['dhea[- ]?s', 'sulfato de dehidroepiandrosterona'], u: 'µg/dL', o: ['adrenais'], g: 'Hormônios', info: true, infoTxt: 'Varia com idade/sexo' },
  { k: 'androstenediona', n: 'Androstenediona', a: ['androstenediona'], u: 'ng/dL', cv: [{ re: /ng\/ml/i, f: 100 }], o: ['adrenais', 'ovarios'], g: 'Hormônios', info: true },
  { k: 'igf1', n: 'IGF-1', a: ['igf[- ]?1', 'somatomedina'], u: 'ng/mL', o: ['cerebro'], g: 'Hormônios', info: true, infoTxt: 'Referência varia fortemente com a idade (escore Z)' },
  { k: 'bhcg', n: 'Beta-hCG', a: ['beta[- ]?hcg', 'gonadotrofina corionica'], u: 'mUI/mL', o: ['utero'], g: 'Hormônios', r: [0, 5], sv: [null, 1e9], pl: [0, 1e7], cap: 0.35, txt: (v) => (v > 5 ? 'Positivo – gestação? Iniciar pré-natal / correlacionar' : '') },
  // ------------------------------------------------------------ MARCADORES
  { k: 'psa', n: 'PSA total', a: ['psa total', '^psa(?!.*livre)', 'antigeno prostatico especifico(?!.*livre)'], u: 'ng/mL', o: ['prostata'], g: 'Próstata',
    r: (p) => [0, age(p) < 50 ? 2.5 : age(p) < 60 ? 3.5 : age(p) < 70 ? 4.5 : 6.5], sv: [null, 20], pl: [0, 10000],
    ref: (v, p) => (v > (age(p) < 50 ? 2.5 : age(p) < 60 ? 3.5 : age(p) < 70 ? 4.5 : 6.5) || v >= 4 ? { esp: 'Urologia', motivo: 'PSA acima do limite para a idade – avaliação urológica' } : null), src: 'Oesterling 1993 / SBU; EAU 2025' },
  { k: 'psal', n: 'PSA livre', a: ['psa livre(?!.*relacao)'], u: 'ng/mL', o: ['prostata'], g: 'Próstata', info: true },
  { k: 'psarel', n: 'Relação PSA livre/total', a: ['relacao psa', 'psa livre\\s*/\\s*(psa )?total', 'relacao livre\\s*/\\s*total'], u: '%', o: ['prostata'], g: 'Próstata', r: [25, null], sv: [8, null], pl: [0, 100], scale: [{ max: 1, f: 100 }], cap: 0.45,
    txt: () => 'Relação < 25% aumenta probabilidade de câncer quando PSA 4–10' },
  { k: 'cea', n: 'CEA', a: ['cea\\b', 'antigeno carcinoembrionario'], u: 'ng/mL', o: ['intestino'], g: 'Marcadores tumorais', r: [0, 5], sv: [null, 50], pl: [0, 100000],
    ref: (v) => (v >= 10 ? { esp: 'Oncologia / Gastroenterologia', motivo: 'CEA ≥ 10 ng/mL – investigar neoplasia' } : null), txt: () => 'Tabagistas podem ter até 5 ng/mL' },
  { k: 'ca125', n: 'CA 125', a: ['ca[- ]?125'], u: 'U/mL', o: ['ovarios'], g: 'Marcadores tumorais', r: [0, 35], sv: [null, 500], pl: [0, 100000],
    ref: (v, p) => ((age(p) >= 50 && v >= 35) || v >= 200 ? { esp: 'Ginecologia oncológica', motivo: 'CA-125 elevado (NICE: ≥ 35 U/mL em ≥ 50 anos → USG e avaliação especializada)' } : null) },
  { k: 'ca199', n: 'CA 19-9', a: ['ca[- ]?19[- .]?9'], u: 'U/mL', o: ['pancreas', 'vesicula'], g: 'Marcadores tumorais', r: [0, 37], sv: [null, 1000], pl: [0, 1e6],
    ref: (v) => (v >= 100 ? { esp: 'Gastroenterologia / Oncologia', motivo: 'CA 19-9 ≥ 100 – investigar neoplasia pancreatobiliar' } : null) },
  { k: 'ca153', n: 'CA 15-3', a: ['ca[- ]?15[- .]?3'], u: 'U/mL', o: ['mamas'], g: 'Marcadores tumorais', r: [0, 30], sv: [null, 200], pl: [0, 1e5], cap: 0.6 },
  { k: 'afp', n: 'Alfafetoproteína', a: ['alfa[- ]?feto', 'afp\\b'], u: 'ng/mL', o: ['figado'], g: 'Marcadores tumorais', r: [0, 10], sv: [null, 400], pl: [0, 1e6],
    ref: (v) => (v >= 20 ? { esp: 'Hepatologia', motivo: 'AFP ≥ 20 ng/mL – investigar carcinoma hepatocelular' } : null) },
  // ---------------------------------------------------------- SOROLOGIAS
  { k: 'hiv', n: 'HIV 1/2 (Ag/Ac)', a: ['hiv', 'pesquisa do hiv', 'imunoensaio.*hiv'], t: 'q', o: ['imune'], g: 'Sorologias',
    pos: { s: 0.9, txt: 'Reagente – confirmar conforme fluxograma do MS', ref: { esp: 'Infectologia (SAE)', motivo: 'HIV reagente – confirmação e início de TARV' } } },
  { k: 'hbsag', n: 'HBsAg (hepatite B)', a: ['hbs\\s*ag', 'hbsag', 'antigeno de superficie'], t: 'q', o: ['figado'], g: 'Sorologias',
    pos: { s: 0.85, txt: 'Reagente – infecção pelo HBV', ref: { esp: 'Hepatologia / Infectologia', motivo: 'HBsAg reagente – estadiar hepatite B' } } },
  { k: 'antihbs', n: 'Anti-HBs', a: ['anti[- ]?hbs(?!\\s*ag)'], u: 'mUI/mL', o: ['imune'], g: 'Sorologias', r: [10, null], sv: [0, null], pl: [0, 100000], cap: 0.25,
    qualMap: { pos: 100, neg: 0 }, txt: (v) => (v < 10 ? 'Sem imunidade para hepatite B – vacinar' : 'Imune (vacinal ou infecção prévia)') },
  { k: 'antihbc', n: 'Anti-HBc total', a: ['anti[- ]?hbc(?!.*igm)'], t: 'q', o: ['figado'], g: 'Sorologias', pos: { s: 0.3, txt: 'Contato prévio com HBV – interpretar com HBsAg e anti-HBs' } },
  { k: 'antihbcigm', n: 'Anti-HBc IgM', a: ['anti[- ]?hbc igm'], t: 'q', o: ['figado'], g: 'Sorologias', pos: { s: 0.8, txt: 'Hepatite B aguda', ref: { esp: 'Hepatologia / Infectologia', motivo: 'Hepatite B aguda' } } },
  { k: 'hcv', n: 'Anti-HCV (hepatite C)', a: ['anti[- ]?hcv', 'hepatite c'], t: 'q', o: ['figado'], g: 'Sorologias',
    pos: { s: 0.8, txt: 'Reagente – solicitar HCV-RNA', ref: { esp: 'Hepatologia / Infectologia', motivo: 'Anti-HCV reagente – confirmar viremia e tratar' } } },
  { k: 'hav_igm', n: 'Hepatite A IgM', a: ['hepatite a.*igm', 'anti[- ]?hav igm'], t: 'q', o: ['figado'], g: 'Sorologias', pos: { s: 0.6, txt: 'Hepatite A aguda' } },
  { k: 'vdrl', n: 'VDRL (sífilis – não treponêmico)', a: ['vdrl', 'rpr\\b'], t: 'q', o: ['imune'], g: 'Sorologias',
    posFn: (txt) => { const t = titer(txt); return t >= 8 ? { s: 0.75, txt: `Reagente 1/${t} – sífilis ativa provável: tratar (penicilina benzatina) e notificar` } : { s: 0.5, txt: `Reagente${t ? ' 1/' + t : ''} – baixo título: sífilis recente/tratada (cicatriz)? Correlacionar com teste treponêmico` }; } },
  { k: 'trep', n: 'Teste treponêmico (sífilis)', a: ['fta[- ]?abs', 'treponem', 'anticorpos totais especificos anti[- ]?t', 'sifilis[- ]?anticorpos', 'tpha', 'quimioluminescencia.*sifilis'], t: 'q', o: ['imune'], g: 'Sorologias',
    pos: { s: 0.5, txt: 'Treponêmico reagente – infecção atual ou passada (correlacionar com VDRL e tratamento prévio)' } },
  { k: 'toxo_igg', n: 'Toxoplasmose IgG', a: ['toxoplasm.*igg'], t: 'q', o: ['imune'], g: 'Sorologias', pos: { s: 0.05, txt: 'Infecção prévia (imune)' } },
  { k: 'toxo_igm', n: 'Toxoplasmose IgM', a: ['toxoplasm.*igm'], t: 'q', o: ['imune'], g: 'Sorologias', pos: { s: 0.55, txt: 'IgM reagente – infecção recente? (avidez de IgG; prioridade em gestantes)' } },
  { k: 'rubeola_igm', n: 'Rubéola IgM', a: ['rubeola.*igm'], t: 'q', o: ['imune'], g: 'Sorologias', pos: { s: 0.55, txt: 'Infecção recente?' } },
  { k: 'cmv_igm', n: 'CMV IgM', a: ['citomegalovirus.*igm', 'cmv.*igm'], t: 'q', o: ['imune'], g: 'Sorologias', pos: { s: 0.5, txt: 'Infecção recente?' } },
  { k: 'htlv', n: 'HTLV I/II', a: ['htlv'], t: 'q', o: ['imune'], g: 'Sorologias', pos: { s: 0.75, txt: 'Reagente – confirmar (Western blot/PCR)', ref: { esp: 'Infectologia', motivo: 'HTLV reagente' } } },
  { k: 'chagas', n: 'Doença de Chagas (T. cruzi)', a: ['chagas', 'trypanosoma cruzi', 't\\. cruzi'], t: 'q', o: ['coracao'], g: 'Sorologias', pos: { s: 0.75, txt: 'Reagente – confirmar com 2º método', ref: { esp: 'Cardiologia / Infectologia', motivo: 'Sorologia para Chagas reagente – ECG/eco e avaliação' } } },
  { k: 'hpylori', n: 'H. pylori', a: ['h\\.? pylori', 'helicobacter'], t: 'q', o: ['estomago'], g: 'Sorologias', pos: { s: 0.45, txt: 'Positivo – erradicação indicada (Maastricht VI)' } },
  { k: 'dengue', n: 'Dengue (NS1/IgM)', a: ['dengue'], t: 'q', o: ['imune'], g: 'Sorologias', pos: { s: 0.55, txt: 'Reagente – avaliar sinais de alarme e hidratação' } },
  // ------------------------------------------------------------- URINA (EAS)
  { k: 'u_dens', n: 'Densidade urinária', a: ['densidade'], u: '', o: ['rins'], g: 'Urina tipo I', ctx: 'urina', r: [1.005, 1.030], sv: [1.000, 1.045], pl: [1.0, 1.06], scale: [{ min: 900, f: 0.001 }], cap: 0.25, uOnly: true },
  { k: 'u_ph', n: 'pH urinário', a: ['^ph\\b'], u: '', o: ['rins'], g: 'Urina tipo I', ctx: 'urina', r: [4.5, 8.0], sv: [4, 9], pl: [3, 10], cap: 0.25, uOnly: true },
  { k: 'u_prot', n: 'Proteína (urina)', a: ['proteinas?(?!.*(24|totais|creat))'], t: 'q', o: ['rins'], g: 'Urina tipo I', ctx: 'urina', semi: true,
    pos: { s: 0.45, txt: 'Proteinúria em fita – quantificar (RPC/RAC)' } },
  { k: 'u_glic', n: 'Glicose (urina)', a: ['glicose', 'glicosuria'], t: 'q', o: ['rins', 'pancreas'], g: 'Urina tipo I', ctx: 'urina', semi: true,
    pos: { s: 0.4, txt: 'Glicosúria – hiperglicemia? (esperado se em uso de iSGLT2: dapagliflozina/empagliflozina)' } },
  { k: 'u_cet', n: 'Corpos cetônicos (urina)', a: ['corpos cetonicos', 'cetonas?'], t: 'q', o: ['pancreas'], g: 'Urina tipo I', ctx: 'any', uOnly: true, semi: true, pos: { s: 0.45, txt: 'Cetonúria – jejum prolongado, cetoacidose?' } },
  { k: 'u_hb', n: 'Hemoglobina/sangue (urina)', a: ['hemoglobina', 'sangue', 'hemacias \\(fita\\)'], t: 'q', o: ['rins', 'bexiga'], g: 'Urina tipo I', ctx: 'urina', semi: true, pos: { s: 0.35, txt: 'Hemoglobinúria/hematúria em fita – confirmar no sedimento' } },
  { k: 'u_bili', n: 'Bilirrubina (urina)', a: ['bilirrubina', 'pigmentos biliares'], t: 'q', o: ['figado'], g: 'Urina tipo I', ctx: 'urina', semi: true, pos: { s: 0.5, txt: 'Bilirrubinúria – colestase/hepatopatia' } },
  { k: 'u_urob', n: 'Urobilinogênio', a: ['urobilinogenio'], t: 'q', o: ['figado'], g: 'Urina tipo I', ctx: 'any', uOnly: true, normalRe: /normal|ate 1|< ?1|inferior a 1|0[,.]2/, pos: { s: 0.2, txt: 'Aumentado' } },
  { k: 'u_nitrito', n: 'Nitrito', a: ['nitrito'], t: 'q', o: ['bexiga'], g: 'Urina tipo I', ctx: 'any', uOnly: true, pos: { s: 0.45, txt: 'Nitrito positivo – bacteriúria (Enterobactérias). Correlacionar com sintomas/urocultura' } },
  { k: 'u_leuco', n: 'Leucócitos (urina)', a: ['leucocitos', 'piocitos', 'esterase leucocitaria'], u: '/mL', o: ['bexiga', 'rins'], g: 'Urina tipo I', ctx: 'urina', r: [0, 10000], sv: [null, 100000], pl: [0, 1e8], urineCount: true,
    txt: (v) => (v > 10000 ? 'Piúria (≥ 10 leuc/µL – IDSA)' : '') },
  { k: 'u_hem', n: 'Hemácias (urina)', a: ['hemacias', 'eritrocitos'], u: '/mL', o: ['rins', 'bexiga'], g: 'Urina tipo I', ctx: 'urina', r: [0, 10000], sv: [null, 100000], pl: [0, 1e8], urineCount: true,
    txt: (v) => (v > 10000 ? 'Hematúria microscópica (≥ 3 hemácias/campo – AUA 2020): repetir; se persistente, investigar (risco: idade > 35, tabagismo)' : '') },
  { k: 'u_cil', n: 'Cilindros', a: ['cilindros'], t: 'q', o: ['rins'], g: 'Urina tipo I', ctx: 'any', uOnly: true,
    posFn: (txt) => (/hemat|eritroc/.test(txt) ? { s: 0.8, txt: 'Cilindros hemáticos – glomerulonefrite', ref: { esp: 'Nefrologia', motivo: 'Cilindros hemáticos – sugere glomerulonefrite' } }
      : /granul|leucoc|cerei/.test(txt) ? { s: 0.45, txt: 'Cilindros patológicos – lesão renal/inflamação' } : { s: 0.1, txt: 'Cilindros hialinos (geralmente sem significado)' }) },
  { k: 'u_bact', n: 'Bactérias (urina)', a: ['bacterias', 'flora bacteriana'], t: 'q', o: ['bexiga'], g: 'Urina tipo I', ctx: 'any', uOnly: true, normalRe: /ausente|raras?|escassa|discreta|negativ|nao (observ|encontr)/,
    pos: { s: 0.25, txt: 'Bacteriúria – só tem significado com sintomas/piúria (não tratar bacteriúria assintomática, exceto gestantes)' } },
  { k: 'u_lev', n: 'Leveduras (urina)', a: ['leveduras', 'hifas', 'fungos'], t: 'q', o: ['bexiga'], g: 'Urina tipo I', ctx: 'any', uOnly: true, pos: { s: 0.2, txt: 'Presença de leveduras' } },
  { k: 'urocult', n: 'Urocultura', a: ['urocultura', 'cultura de urina'], t: 'q', o: ['bexiga', 'rins'], g: 'Urina tipo I', ctx: 'any',
    normalRe: /negativ|sem crescimento|nao houve crescimento|ausencia de crescimento|inferior a 100|< ?10/, pos: { s: 0.5, txt: 'Urocultura positiva – tratar se sintomática/gestante' } },
  // ----------------------------------------------------------------- FEZES
  { k: 'epf', n: 'Parasitológico de fezes', a: ['parasitologico', 'pesquisa de (ovos|parasitas|protozoarios)', '^epf', 'exame parasitologico'], t: 'q', o: ['intestino'], g: 'Fezes', ctx: 'any',
    normalRe: /nao foram (encontrad|observad|detectad|visualizad)|negativo|ausencia|nao se observ/,
    posFn: (txt) => {
      if (/strongyl/.test(txt)) return { s: 0.6, txt: 'Strongyloides stercoralis – tratar (ivermectina); risco de hiperinfecção em imunossuprimidos' };
      if (/schistos/.test(txt)) return { s: 0.6, txt: 'Schistosoma mansoni – tratar (praziquantel); avaliar hepatoesplenomegalia' };
      if (/histolytica|giardia|ascaris|ancylost|necator|trichur|enterobius|taenia|hymenolepis|cryptospor|blastocystis/.test(txt)) return { s: 0.4, txt: 'Parasita patogênico identificado – tratar' };
      if (/entamoeba coli|endolimax|iodamoeba|chilomastix|comensal/.test(txt)) return { s: 0.1, txt: 'Protozoário comensal (não patogênico) – indica exposição fecal-oral' };
      return { s: 0.35, txt: 'Parasitológico positivo' }; } },
  { k: 'sof', n: 'Sangue oculto nas fezes', a: ['sangue oculto', 'pesquisa de sangue', 'fit\\b', 'imunoquimico fecal'], t: 'q', o: ['intestino'], g: 'Fezes', ctx: 'any',
    pos: { s: 0.8, txt: 'Positivo – indicação de colonoscopia', ref: { esp: 'Gastroenterologia / Coloproctologia', motivo: 'Sangue oculto positivo – colonoscopia' } } },
  { k: 'calpro', n: 'Calprotectina fecal', a: ['calprotectina'], u: 'µg/g', o: ['intestino'], g: 'Fezes', ctx: 'any', r: [0, 50], sv: [null, 600], pl: [0, 10000],
    ref: (v) => (v > 200 ? { esp: 'Gastroenterologia', motivo: 'Calprotectina > 200 µg/g – suspeita de doença inflamatória intestinal (colonoscopia)' } : null) },
  { k: 'elastase', n: 'Elastase fecal', a: ['elastase'], u: 'µg/g', o: ['pancreas'], g: 'Fezes', ctx: 'any', r: [200, null], sv: [50, null], pl: [0, 2000],
    ref: (v) => (v < 100 ? { esp: 'Gastroenterologia', motivo: 'Insuficiência pancreática exócrina grave (elastase < 100)' } : null) },
  { k: 'leucofec', n: 'Leucócitos fecais', a: ['leucocitos fecais', 'pesquisa de leucocitos'], t: 'q', o: ['intestino'], g: 'Fezes', ctx: 'any', pos: { s: 0.35, txt: 'Processo inflamatório/infeccioso intestinal' } },
  { k: 'coprocult', n: 'Coprocultura', a: ['coprocultura'], t: 'q', o: ['intestino'], g: 'Fezes', ctx: 'any', normalRe: /negativ|flora (normal|habitual)|nao (houve|foram)/, pos: { s: 0.5, txt: 'Patógeno entérico isolado' } },
];


// ------------------------------------------------- "MUITO ALTERADO" (literatura)
// Limiar além do qual o resultado é "muito alterado" segundo diretrizes e estudos (não segundo o laudo).
// lo/hi: [operador, valor] na unidade canônica do exame; fn(p) quando depende do sexo/idade.
// Só além desse limiar a alteração fica vermelha ("Muito alterado"); antes dele, no máximo laranja.
const uln = (f, m) => (p) => (F(p) ? f : m);
export const MUITO_ALTERADO = {
  hb: { lo: ['<', 8], hi: ['>=', 20], src: 'OMS 2024 (anemia grave < 8 g/dL); Kost 1990 (≥ 20 g/dL)' },
  ht: { lo: ['<', 18], hi: ['>=', 61], src: 'Kost 1990 (limites críticos)' },
  leuco: { lo: ['<', 2000], hi: ['>=', 37000], src: 'Kost 1990 (limites críticos)' },
  neutro: { lo: ['<', 500], src: 'IDSA/ASCO 2018 (neutropenia grave < 500/µL)' },
  eos: { hi: ['>=', 1500], src: 'ICOG-EO – Valent 2012 (hipereosinofilia ≥ 1.500/µL)' },
  plaq: { lo: ['<=', 30000], hi: ['>=', 1000000], src: 'RCPath G158 2026 (≤ 30 mil e ≥ 1 milhão/µL); ASH 2019 (PTI: tratar < 30 mil)' },
  vhs: { hi: ['>=', 100], src: 'Fincher & Page 1986 (VHS ≥ 100: infecção, neoplasia, arterite)' },
  inr: { hi: ['>', 4.5], src: 'CHEST 2012 – Holbrook (INR > 4,5)' },
  glicose: { lo: ['<', 54], hi: ['>=', 300], src: 'ADA 2026 (hipoglicemia nível 2 < 54; ≥ 300: considerar insulina)' },
  glicose_pp: { lo: ['<', 54], hi: ['>=', 300], src: 'ADA 2026 (hipoglicemia nível 2 < 54; ≥ 300: considerar insulina)' },
  hba1c: { hi: ['>', 10], src: 'ADA 2026 (A1C > 10%: considerar insulina)' },
  ct: { hi: ['>=', 310], src: 'SBC 2025 (CT ≥ 310: hipercolesterolemia grave, suspeitar de HF)' },
  ldl: { hi: ['>=', 190], src: 'SBC 2025 (LDL ≥ 190: hipercolesterolemia grave, suspeitar de HF)' },
  tg: { hi: ['>=', 500], src: 'ADA 2026 / ACC-AHA 2018 (≥ 500: risco de pancreatite)' },
  lpa: { hi: ['>', 180], src: 'EAS 2022 (> 180 mg/dL: risco equivalente à HF)' },
  creat: { hi: ['>=', 4], src: 'RCPath G158 2026 (≥ 354 µmol/L = 4,0 mg/dL)' },
  egfr: { lo: ['<', 30], src: 'KDIGO 2024 (< 30: DRC G4–G5, encaminhar à nefrologia)' },
  clcr: { lo: ['<', 30], src: 'KDIGO 2024 (< 30 mL/min)' },
  ureia: { hi: ['>=', 180], src: 'RCPath G158 2026 (ureia ≥ 30 mmol/L ≈ 180 mg/dL)' },
  acr: { hi: ['>=', 300], src: 'KDIGO 2024 (A3 ≥ 300 mg/g: encaminhar)' },
  na: { lo: ['<', 125], hi: ['>', 155], src: 'Spasovski 2014 (hiponatremia profunda < 125); RCPA/AACB 2025 (> 155)' },
  k: { lo: ['<=', 2.5], hi: ['>=', 6], src: 'RCPath G158 2026 (≤ 2,5); UKKA 2026 (≥ 6,0 moderada: repetir em 1 dia útil; ≥ 6,5 grave)' },
  ca: { lo: ['<', 7], hi: ['>=', 12], src: 'RCPA/AACB 2025 (< 1,70–1,80 mmol/L ≈ 7 mg/dL); Minisola 2015 (≥ 12: hipercalcemia moderada/grave)' },
  caion: { lo: ['<', 0.78], hi: ['>', 1.58], src: 'Kost 1990 (limites críticos)' },
  mg: { lo: ['<', 0.97], hi: ['>', 4.86], src: 'RCPA/AACB 2025 (< 0,40 e > 2,00 mmol/L)' },
  p: { lo: ['<', 0.99], src: 'RCPA/AACB 2025 (adultos < 0,32 mmol/L)' },
  ast: { hi: (p) => ['>=', 5 * uln(32, 40)(p)], src: 'ACG 2017 – Kwo (≥ 5× LSN: elevação moderada a grave)' },
  alt: { hi: (p) => ['>=', 5 * uln(25, 33)(p)], src: 'ACG 2017 – Kwo (≥ 5× LSN: elevação moderada a grave)' },
  amilase: { hi: ['>=', 300], src: 'Atlanta revisada 2012 (≥ 3× LSN)' },
  lipase: { hi: ['>=', 180], src: 'Atlanta revisada 2012 (≥ 3× LSN)' },
  ck: { hi: (p) => ['>=', 5 * uln(192, 308)(p)], src: 'Bosch 2009 (rabdomiólise: > 5× LSN)' },
  ferritina: { hi: ['>', 1000], src: 'EASL 2022 (> 1.000: risco de lesão hepática na sobrecarga de ferro)' },
  vitd: { lo: ['<', 12], hi: ['>', 100], src: 'IOM 2011 / consenso global 2016 (< 12: deficiência); SBPC/SBEM 2017 (> 100: risco de toxicidade)' },
  pcr: { hi: ['>', 100], src: 'NICE CG191 (PCR > 100 mg/L)' },
  tsh: { lo: ['<', 0.1], hi: ['>=', 10], src: 'ATA 2016 (< 0,1: suprimido); ATA/AACE 2012 e ETA 2013 (≥ 10: tratar)' },
  psa: { hi: ['>', 10], src: 'EAU 2025 (PSA > 10: risco intermediário/alto)' },
};

// ---- utilidades exportadas
export function titer(txt) {
  const m = String(txt).match(/1\s*[:/]\s*(\d{1,5})/);
  return m ? parseInt(m[1], 10) : 0;
}

export function stripAccents(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// compila aliases
for (const d of LABS) {
  d.re = d.a.map((s) => new RegExp(s.startsWith('^') ? s : '(^|[^a-z0-9])' + s, 'i'));
  d.ctx = d.ctx || 'sangue';
}

export const BY_KEY = Object.fromEntries(LABS.map((d) => [d.k, d]));
for (const [k, m] of Object.entries(MUITO_ALTERADO)) { BY_KEY[k].mv = m; }

export const GROUP_ORDER = ['Hemograma', 'Coagulação', 'Metabolismo glicídico', 'Lípides', 'Função renal', 'Eletrólitos', 'Fígado', 'Pâncreas', 'Ferro e vitaminas',
  'Inflamação', 'Reumatologia', 'Músculo / Coração', 'Tireoide', 'Hormônios', 'Próstata', 'Marcadores tumorais', 'Sorologias', 'Urina tipo I', 'Fezes', 'Imagem', 'Eletrocardiograma', 'Outros'];
