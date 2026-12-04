// =============================================================================
// Interpretação de laudos de IMAGEM (USG, Doppler, RX, TC, RM, mamografia,
// ecocardiograma, densitometria) e de ELETROCARDIOGRAMA (laudo + medidas).
// Regras baseadas em: ACR TI-RADS 2017; ACR BI-RADS 5ª ed.; Fleischner 2017;
// Lung-RADS v2022; Bosniak 2019; O-RADS US v2022; PI-RADS v2.1; ACOG 2018
// (endométrio pós-menopausa > 4 mm); SVS 2018 (aneurisma de aorta); consenso
// SRU 2003 / ESVS 2023 (estenose carotídea); ASE/EACVI 2016 (função diastólica)
// e ESC 2021 (FEVE); Diretriz SBC de ECG 2022 / AHA-ACC-HRS 2009 (QTc, BAV, BRE).
// =============================================================================
import { stripAccents } from './refs.js';
import { toISO } from './parser.js';

const NEG = /\b(sem|nao|nem|ausencia\s+de|ausentes?|afastad[oa]s?|livre\s+de|negativ[oa]|descartad[oa]|nao\s+se\s+(observa|identifica|evidencia)m?|inexist)/;

function sentences(text) {
  return stripAccents(text)
    .replace(/\r/g, '')
    .replace(/([a-z])-\n([a-z])/g, '$1$2')
    .split(/(?<=[.;])\s+|\n(?=\s*[-•*]|\s*[a-z]+\s*:|\s*n\d)|\n{2,}/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 2);
}

// verifica negação no trecho (cláusula) anterior ao achado
function negated(sent, idx) {
  const before = sent.slice(0, idx);
  const clause = before.split(/,|\bporem\b|\bentretanto\b|\bmas\b|\bcom\s+(?=[a-z])|\bobserva-se\b|\bnota-se\b/).pop();
  return NEG.test(clause.slice(-60));
}

function intensify(sent, s) {
  if (/(acentuad|importante|sever|grave|volumos|extens|grau\s*(iii|3)|grande)/.test(sent)) return Math.min(0.95, s * 1.6);
  if (/(moderad|grau\s*(ii|2))/.test(sent)) return Math.min(0.9, s * 1.25);
  if (/(discret|leve|pequen|minim|incipiente|grau\s*(i|1)\b)/.test(sent)) return s * 0.75;
  return s;
}

const ORGAN_WORDS = [
  ['tireoide', /tireoid|tiroid|istmo|lobo (direito|esquerdo) (da tireoide)?/],
  ['figado', /figado|hepat/],
  ['vesicula', /vesicula|biliar|coledoco|colecist/],
  ['pancreas', /pancrea|wirsung/],
  ['baco', /\bbaco\b|esplen/],
  ['rins', /\brins?\b|renal|renais|pielocalic|ureter|nefr/],
  ['adrenais', /adrenal|suprarrenal/],
  ['bexiga', /bexiga|vesical|miccion/],
  ['prostata', /prostat/],
  ['testiculos', /testic|escrot|epididim|varicocele|hidrocele/],
  ['utero', /utero|uterin|endometr|miometr|\bdiu\b|d\.\s*i\.\s*u|colo uterino/],
  ['ovarios', /ovari|anex|tuba|folicul/],
  ['mamas', /\bmama|mamari|bi-?rads|axila/],
  ['pulmoes', /pulm|pleura|bronq|parenquima pulmonar|lobo (superior|inferior|medio)|mediastin/],
  ['coracao', /\bcora[cç]|cardi|ventric|atri[oa]|valva|mitral|aortica|pericard|septo/],
  ['vasos', /carotid|vertebra(l|is)\b|aorta|aort[ia]c|iliac|vascular|art(eria|erial)/],
  ['vasos_mmii', /membros? inferior|mmii|femora|poplit|safen|tibia(l|is)|venos[oa]/],
  ['coluna', /coluna|vertebr|discal|disco|lombar|cervical|toracic[ao] (coluna)?|sacr|foram/],
  ['ossos', /osse[ao]|osteo|fratura|femur|quadril|densitometria|t-?score/],
  ['articulacoes', /articula|joelho|ombro|menisc|ligament|tendin|bursit|sinovi/],
  ['cerebro', /encefal|cerebr|craniana|cranio|hipofis|sela turcica|ventriculos laterais|substancia branca/],
  ['intestino', /intestin|colon|apendic|alca|diverticul|reto\b|ileo/],
  ['estomago', /estomag|gastr/],
  ['imune', /linfonod/],
];

function organOf(sent, fallback) {
  for (const [o, re] of ORGAN_WORDS) if (re.test(sent)) return o;
  return fallback;
}

// ------------------------------------------------------- regras textuais genéricas
// s: gravidade base (0–1); ref: encaminhamento; org: força órgão
const RULES = [
  // malignidade / lesões suspeitas (sempre encaminhar)
  { re: /(massa|lesao expansiva|formacao expansiva|neoplas|tumor|carcinoma|metasta|suspeit[oa]s? (para|de) malignidade|lesao solida (suspeita|heterogenea)|aspecto (neoplasico|infiltrativo)|implantes? peritone)/, s: 0.85, lbl: 'Lesão suspeita de neoplasia', ref: (o) => ({ esp: SPEC[o] ? SPEC[o] + ' / Oncologia' : 'Oncologia', motivo: 'Lesão suspeita de malignidade no laudo' }) },
  { re: /(linfonodomegalia|linfonodos? (aumentad|suspeit|atipic|de aspecto patologico))/, s: 0.55, lbl: 'Linfonodomegalia', org: 'imune', ref: () => ({ esp: 'Investigação (Clínica médica / Hematologia)', motivo: 'Linfonodos aumentados/atípicos' }) },
  // tireoide (complementos – nódulos tratados à parte)
  { re: /(bocio|dimensoes aumentadas|volume aumentado)/, s: 0.25, lbl: 'Aumento de volume', ctxOrgan: true },
  { re: /(tireoidite|tireoidopatia|parenquima (difusamente )?heterogeneo|hashimoto)/, s: 0.25, lbl: 'Tireoidopatia difusa', org: 'tireoide' },
  // fígado / vias biliares / pâncreas / baço
  { re: /(esteatose|infiltracao gordurosa|figado gorduroso|doenca hepatica gordurosa)/, s: 0.3, lbl: 'Esteatose hepática', org: 'figado', grade: true },
  { re: /(hepatopatia cronica|cirrose|contornos (hepaticos )?(lobulados|irregulares|bocelados)|hipertensao portal)/, s: 0.75, lbl: 'Sinais de hepatopatia crônica', org: 'figado', ref: () => ({ esp: 'Hepatologia', motivo: 'Sinais de hepatopatia crônica/cirrose' }) },
  { re: /hepatomegalia/, s: 0.35, lbl: 'Hepatomegalia', org: 'figado' },
  { re: /hemangioma/, s: 0.15, lbl: 'Hemangioma (benigno)', org: 'figado' },
  { re: /(nodulo|lesao focal|imagem nodular)( solid[oa])?( hepatic| no figado| no lobo hepatic)/, s: 0.55, lbl: 'Nódulo hepático', org: 'figado', ref: () => ({ esp: 'Hepatologia / Gastroenterologia', motivo: 'Nódulo hepático – caracterizar (TC/RM)' }) },
  { re: /(colelitiase|calculos? (na |em |biliares?|de vesicula)|litiase biliar|vesicula (biliar )?com calculo)/, s: 0.4, lbl: 'Colelitíase', org: 'vesicula', txt: 'Encaminhar à Cirurgia geral se sintomática (cólica biliar)' },
  { re: /colecistite/, s: 0.85, lbl: 'Colecistite', org: 'vesicula', ref: () => ({ esp: 'Urgência / Cirurgia geral', motivo: 'Colecistite' }) },
  { re: /(coledocolitiase|dilatacao (das )?vias biliares|vias biliares dilatadas|coledoco dilatado|ectasia (das )?vias biliares)/, s: 0.75, lbl: 'Dilatação/obstrução de vias biliares', org: 'vesicula', ref: () => ({ esp: 'Gastroenterologia / Cirurgia', motivo: 'Dilatação de vias biliares' }) },
  { re: /polipo(s)? (na |de |da )?vesicula|polipo vesicular|lesao polipoide/, s: 0.3, lbl: 'Pólipo de vesícula', org: 'vesicula', size: { mm: 10, ref: { esp: 'Cirurgia geral', motivo: 'Pólipo vesicular ≥ 10 mm – colecistectomia indicada' } } },
  { re: /(lama biliar|barro biliar)/, s: 0.2, lbl: 'Lama biliar', org: 'vesicula' },
  { re: /(pancreatite|dilatacao do (ducto pancreatico|wirsung)|cisto pancreatic|lesao cistica (no |do )?pancrea)/, s: 0.7, lbl: 'Alteração pancreática', org: 'pancreas', ref: () => ({ esp: 'Gastroenterologia', motivo: 'Alteração pancreática (pancreatite/cisto/dilatação ductal)' }) },
  { re: /esplenomegalia/, s: 0.45, lbl: 'Esplenomegalia', org: 'baco' },
  { re: /(ascite|liquido livre (na )?cavidade (abdominal|peritoneal)|liquido livre em (moderad|grande))/, s: 0.6, lbl: 'Líquido livre/ascite', ctxOrgan: true },
  { re: /liquido livre/, s: 0.2, lbl: 'Líquido livre', ctxOrgan: true },
  // rins / vias urinárias
  { re: /(nefrolitiase|litiase renal|calculos? renal|calculo(s)? (no |em )?(rim|calice|ureter|pelve)|calcul(o|os) (no|em) (polo|terco)|ureterolitiase)/, s: 0.35, lbl: 'Litíase urinária', org: 'rins', size: { mm: 10, ref: { esp: 'Urologia', motivo: 'Cálculo ≥ 10 mm (baixa chance de eliminação espontânea – AUA)' } } },
  { re: /(hidronefrose|ectasia pielocalicinal|dilatacao (pielocalicinal|do sistema coletor)|ureterohidronefrose)/, s: 0.45, lbl: 'Dilatação do sistema coletor', org: 'rins', grade: true, refIf: /(moderad|acentuad|importante|grau (ii|iii|2|3))/, refv: { esp: 'Urologia', motivo: 'Hidronefrose moderada/acentuada' } },
  { re: /(nefropatia (parenquimatosa|cronica)|perda da diferenciacao cortico|aumento da ecogenicidade (renal|cortical)|rins? (de dimensoes )?reduzid|rins? atrofic)/, s: 0.5, lbl: 'Nefropatia parenquimatosa', org: 'rins', txt: 'Correlacionar com TFG/albuminúria' },
  { re: /bosniak\s*(i{1,3}f?|iv|[1-4]f?)/, special: 'bosniak', org: 'rins' },
  { re: /(cisto(s)? (renal|simples|cortical)|cistos? (no |em )?(rim|renal))/, s: 0.1, lbl: 'Cisto renal simples', org: 'rins', skipIf: /bosniak|complex|septa|solid/ },
  { re: /(cisto complexo|cisto (com )?septa|componente solido|vegetac|projecoes papilares|septacoes espessas)/, s: 0.75, lbl: 'Lesão cística complexa', ctxOrgan: true, ref: (o) => ({ esp: SPEC[o] || 'Especialista', motivo: 'Lesão cística complexa (componente sólido/septos)' }) },
  { re: /(residuo pos[- ]?miccional|volume residual)/, special: 'residuo', org: 'bexiga' },
  { re: /(espessamento (parietal|da parede) (vesical|da bexiga)|bexiga (de esforco|trabeculada)|paredes vesicais espessad)/, s: 0.35, lbl: 'Espessamento vesical', org: 'bexiga' },
  { re: /(lesao vegetante|vegetacao (vesical|na bexiga))/, s: 0.85, lbl: 'Lesão vegetante vesical', org: 'bexiga', ref: () => ({ esp: 'Urologia', motivo: 'Lesão vegetante vesical' }) },
  // próstata / testículos
  { re: /pi-?rads\s*(v?2\.?1?)?\s*:?\s*([1-5])/, special: 'pirads', org: 'prostata' },
  { re: /(nodulo prostatic|nodulo (na|em) (zona periferica|prostata)|lesao (na )?zona periferica)/, s: 0.75, lbl: 'Nódulo prostático', org: 'prostata', ref: () => ({ esp: 'Urologia', motivo: 'Nódulo prostático' }) },
  { re: /(varicocele)/, s: 0.25, lbl: 'Varicocele', org: 'testiculos', grade: true },
  { re: /(hidrocele)/, s: 0.2, lbl: 'Hidrocele', org: 'testiculos' },
  { re: /(nodulo testicular|lesao (solida )?testicular|massa testicular)/, s: 0.9, lbl: 'Nódulo testicular', org: 'testiculos', ref: () => ({ esp: 'Urologia (prioritário)', motivo: 'Lesão sólida testicular' }) },
  // útero / ovários
  { re: /(mioma|leiomioma|nodulo(s)? miomatos|nodulo(s)? (hipoecogenico(s)? )?(no )?miometr)/, s: 0.3, lbl: 'Mioma(s) uterino(s)', org: 'utero', size: { mm: 50, s: 0.5 }, refIf: /submucos|figo\s*[0-2]\b|intracavit/, refv: { esp: 'Ginecologia', motivo: 'Mioma submucoso (sangramento/infertilidade)' } },
  { re: /adenomiose/, s: 0.3, lbl: 'Adenomiose', org: 'utero' },
  { re: /(polipo endometrial|lesao polipoide (endometrial|na cavidade))/, s: 0.5, lbl: 'Pólipo endometrial', org: 'utero', ref: () => ({ esp: 'Ginecologia', motivo: 'Pólipo endometrial – histeroscopia' }) },
  { re: /(diu|d\.\s*i\.\s*u\.?)\s*(.{0,25})(mal posicionad|desposicionad|deslocad|baixo|no (canal|colo)|cervical|rodado|parcialmente expulso|nao (visualizado|caracterizado))/, s: 0.6, lbl: 'DIU mal posicionado', org: 'utero', ref: () => ({ esp: 'Ginecologia', motivo: 'DIU mal posicionado – risco de falha contraceptiva' }) },
  { re: /o-?rads\s*(us)?\s*:?\s*([0-5])/, special: 'orads', org: 'ovarios' },
  { re: /(endometrioma|cisto endometriotic)/, s: 0.45, lbl: 'Endometrioma', org: 'ovarios', ref: () => ({ esp: 'Ginecologia', motivo: 'Endometrioma ovariano' }) },
  { re: /(morfologia policistica|ovarios? policistic|policistose ovariana|padrao policistico)/, s: 0.25, lbl: 'Ovários de morfologia policística', org: 'ovarios' },
  { re: /(cisto (ovariano|simples|de ovario|funcional|folicular|anexial)|cisto no ovario|imagem cistica (no|em) (ovario|anexo))/, s: 0.15, lbl: 'Cisto ovariano simples', org: 'ovarios', size: { mm: 50, s: 0.35 }, skipIf: /complex|septa|solid|vegeta|o-?rads/ },
  { re: /cisto hemorragico|corpo luteo hemorragico/, s: 0.2, lbl: 'Cisto hemorrágico (funcional)', org: 'ovarios' },
  { re: /hidrossalpinge/, s: 0.4, lbl: 'Hidrossalpinge', org: 'ovarios', ref: () => ({ esp: 'Ginecologia', motivo: 'Hidrossalpinge' }) },
  // mamas
  { re: /bi-?rads\s*(categoria|cat\.?)?\s*:?\s*([0-6])/, special: 'birads', org: 'mamas' },
  // tórax
  { re: /(consolidacao|pneumonia|opacidade (alveolar|com broncograma)|processo pneumonico|broncopneumonia)/, s: 0.55, lbl: 'Consolidação/pneumonia', org: 'pulmoes' },
  { re: /derrame pleural/, s: 0.45, lbl: 'Derrame pleural', org: 'pulmoes', grade: true, refIf: /(volumos|moderad|grande|importante|bilateral)/, refv: { esp: 'Pneumologia / Urgência', motivo: 'Derrame pleural significativo' } },
  { re: /pneumotorax/, s: 0.9, lbl: 'Pneumotórax', org: 'pulmoes', ref: () => ({ esp: 'Urgência', motivo: 'Pneumotórax' }) },
  { re: /(tromboembolismo pulmonar|\btep\b|embolia pulmonar|falha de enchimento (na|em) arteria pulmonar)/, s: 0.95, lbl: 'Tromboembolismo pulmonar', org: 'pulmoes', ref: () => ({ esp: 'Urgência', motivo: 'TEP' }) },
  { re: /(cardiomegalia|aumento (global )?da area cardiaca|indice cardiotoracico (aumentado|> ?0[,.]5))/, s: 0.45, lbl: 'Cardiomegalia', org: 'coracao', txt: 'Solicitar ecocardiograma' },
  { re: /(enfisema|hiperinsuflacao|dpoc|doenca pulmonar obstrutiva)/, s: 0.4, lbl: 'Enfisema/hiperinsuflação', org: 'pulmoes', grade: true },
  { re: /(atelectasia|estrias atelectasicas)/, s: 0.25, lbl: 'Atelectasia', org: 'pulmoes' },
  { re: /bronquiectasia/, s: 0.4, lbl: 'Bronquiectasias', org: 'pulmoes' },
  { re: /(fibrose|padrao intersticial|doenca intersticial|faveolamento|vidro fosco)/, s: 0.5, lbl: 'Alteração intersticial', org: 'pulmoes', refIf: /fibrose|faveolamento|intersticial/, refv: { esp: 'Pneumologia', motivo: 'Doença pulmonar intersticial/fibrose' } },
  { re: /(granuloma(s)? calcificad|calcificacao residual|sequela de (tb|tuberculose))/, s: 0.08, lbl: 'Granuloma/sequela calcificada', org: 'pulmoes' },
  { re: /lung-?rads\s*:?\s*(4x|4b|4a|[0-4])/, special: 'lungrads', org: 'pulmoes' },
  { re: /(nodulo|micronodulo)(s)? pulmonar|nodulo (no |em )?(lobo|segmento|parenquima pulmonar)/, special: 'lungnod', org: 'pulmoes' },
  { re: /(alargamento (do )?mediastin|massa mediastinal)/, s: 0.8, lbl: 'Alargamento mediastinal', org: 'pulmoes', ref: () => ({ esp: 'Pneumologia / Cirurgia torácica', motivo: 'Alargamento/massa mediastinal' }) },
  // coluna / ossos / articulações
  { re: /(hernia discal|extrusao discal)/, s: 0.4, lbl: 'Hérnia discal', org: 'coluna', refIf: /(compressao|compressiva|deslocamento) (radicular|da raiz|medular)|mielopatia|cauda equina/, refv: { esp: 'Neurocirurgia / Ortopedia (coluna)', motivo: 'Compressão radicular/medular' } },
  { re: /(protrusao discal|abaulamento discal)/, s: 0.2, lbl: 'Protrusão/abaulamento discal', org: 'coluna' },
  { re: /(estenose (do )?canal (vertebral|raquiano|medular)|canal (vertebral )?estreitado)/, s: 0.45, lbl: 'Estenose do canal vertebral', org: 'coluna', grade: true, refIf: /(acentuad|importante|grave|sever)/, refv: { esp: 'Neurocirurgia / Ortopedia (coluna)', motivo: 'Estenose acentuada do canal' } },
  { re: /(espondilolistese|listese)/, s: 0.35, lbl: 'Espondilolistese', org: 'coluna', grade: true },
  { re: /(osteofit|espondiloartrose|espondilose|discopatia degenerativa|uncoartrose|artrose interapofis)/, s: 0.18, lbl: 'Alterações degenerativas', org: 'coluna' },
  { re: /escoliose/, s: 0.15, lbl: 'Escoliose', org: 'coluna', grade: true },
  { re: /(fratura|traco de fratura)/, s: 0.65, lbl: 'Fratura', ctxOrgan: true, ref: () => ({ esp: 'Ortopedia', motivo: 'Fratura' }) },
  { re: /t-?score\s*(de|:|=)?\s*(-|–|menos)?\s*(\d[.,]\d)/, special: 'tscore', org: 'ossos' },
  { re: /(osteoporose)/, s: 0.5, lbl: 'Osteoporose', org: 'ossos', skipIf: /t-?score/ },
  { re: /(osteopenia|baixa massa ossea)/, s: 0.25, lbl: 'Osteopenia', org: 'ossos', skipIf: /t-?score/ },
  { re: /(ruptura (completa|total) (do |de )?(tendao|ligamento|menisco|manguito))/, s: 0.6, lbl: 'Ruptura tendínea/ligamentar', org: 'articulacoes', ref: () => ({ esp: 'Ortopedia', motivo: 'Ruptura completa' }) },
  { re: /(tendinopatia|tendinose|tendinite|bursite|ruptura parcial|lesao meniscal|condropatia|artrose|derrame articular|sinovite)/, s: 0.25, lbl: 'Alteração musculoesquelética', org: 'articulacoes' },
  // vasos
  { re: /(trombose venosa profunda|\btvp\b|trombo (oclusivo|parcialmente oclusivo|no interior|recente)|veia (nao|pouco) compressivel|ausencia de compressibilidade)/, s: 0.95, lbl: 'Trombose venosa profunda', org: 'vasos_mmii', ref: () => ({ esp: 'Urgência / Cirurgia vascular', motivo: 'TVP – anticoagulação imediata' }) },
  { re: /(trombose venosa superficial|tromboflebite)/, s: 0.5, lbl: 'Trombose venosa superficial', org: 'vasos_mmii' },
  { re: /(insuficiencia venosa|refluxo (na |em |da )?(safena|venoso|juncao)|varizes|veias varicosas|incompetencia (valvar|da juncao))/, s: 0.25, lbl: 'Insuficiência venosa/varizes', org: 'vasos_mmii', grade: true },
  { re: /(oclusao arterial|ocluida|ausencia de fluxo arterial)/, s: 0.85, lbl: 'Oclusão arterial', ctxOrgan: true, ref: () => ({ esp: 'Cirurgia vascular', motivo: 'Oclusão arterial' }) },
  { re: /(estenose|reducao luminal|reducao do lumen)\D{0,40}(\d{1,3})\s*%/, special: 'estenose' },
  { re: /(placa(s)? (de ateroma|ateromatosa|calcificada|fibrocalcificada|mista|aterosclerot)|ateromatose|doenca ateromatosa|ateroscleros)/, s: 0.3, lbl: 'Placas ateroscleróticas', ctxOrgan: true },
  { re: /(espessamento (do complexo )?medio[- ]?intimal|emi\b|cimt)/, s: 0.15, lbl: 'Espessamento médio-intimal', org: 'vasos', skipIf: /(normal|preservad|habitual|nao)/ },
  { re: /(aneurisma)/, s: 0.6, lbl: 'Aneurisma', ctxOrgan: true, ref: (o) => ({ esp: o === 'cerebro' ? 'Neurocirurgia' : 'Cirurgia vascular', motivo: 'Aneurisma' }) },
  { re: /(aorta|aortico)\D{0,60}(\d{1,2}[.,]?\d?)\s*(cm|mm)/, special: 'aorta', org: 'vasos' },
  { re: /(ectasia aortica|aorta ectasica|dilatacao (da )?aorta)/, s: 0.3, lbl: 'Ectasia aórtica', org: 'vasos' },
  // ecocardiograma
  { re: /(fe(ve)?|fracao de ejecao)( do ventriculo esquerdo)?( \(?(teichholz|simpson)\)?)?\D{0,20}(\d{2})\s*%/, special: 'feve', org: 'coracao' },
  { re: /disfuncao diastolica/, special: 'diast', org: 'coracao' },
  { re: /(psap|pressao sistolica (da arteria pulmonar|pulmonar))\D{0,30}(\d{2,3})\s*mm\s*hg/, special: 'psap', org: 'coracao' },
  { re: /(hipertrofia (ventricular esquerda|concentrica|excentrica|do ventriculo esquerdo|septal)|remodelamento concentrico)/, s: 0.4, lbl: 'Hipertrofia/remodelamento do VE', org: 'coracao' },
  { re: /(estenose (valvar )?(aortica|mitral|pulmonar|tricuspide))/, s: 0.45, lbl: 'Estenose valvar', org: 'coracao', grade: true, refIf: /(moderad|importante|grave|sever|acentuad)/, refv: { esp: 'Cardiologia', motivo: 'Valvopatia estenótica moderada/importante' } },
  { re: /(insuficiencia|regurgitacao|refluxo) (valvar )?(aortic|mitral|tricusp|pulmonar)/, s: 0.25, lbl: 'Insuficiência valvar', org: 'coracao', grade: true, refIf: /(moderad[ao]|importante|grave|sever|acentuad)/, refv: { esp: 'Cardiologia', motivo: 'Insuficiência valvar moderada/importante' } },
  { re: /(derrame pericardico)/, s: 0.4, lbl: 'Derrame pericárdico', org: 'coracao', grade: true, refIf: /(importante|volumos|tamponamento|moderad)/, refv: { esp: 'Cardiologia / Urgência', motivo: 'Derrame pericárdico significativo' } },
  { re: /(acinesia|hipocinesia|discinesia|alteracao (da )?contratilidade segmentar)/, s: 0.6, lbl: 'Alteração segmentar de contratilidade', org: 'coracao', ref: () => ({ esp: 'Cardiologia', motivo: 'Déficit segmentar (isquemia/infarto prévio?)' }) },
  { re: /(aumento|dilatacao|sobrecarga) (do |de )?(atrio esquerdo|ae\b)/, s: 0.3, lbl: 'Aumento do átrio esquerdo', org: 'coracao' },
  { re: /(dilatacao|aumento) (do |de )?(ventriculo esquerdo|ve\b)/, s: 0.5, lbl: 'Dilatação do VE', org: 'coracao', ref: () => ({ esp: 'Cardiologia', motivo: 'Dilatação ventricular esquerda' }) },
  // neuro
  { re: /(avc|acidente vascular|isquemia aguda|infarto (cerebral|lacunar agudo)|hemorragia (intra|subaracn|cerebral)|hematoma (sub|extra)dural)/, s: 0.95, lbl: 'Evento cerebrovascular/hemorragia', org: 'cerebro', ref: () => ({ esp: 'Urgência / Neurologia', motivo: 'Lesão cerebrovascular aguda' }) },
  { re: /(microangiopatia|leucoaraiose|gliose|focos de hipersinal na substancia branca|lacunas? (antig|cronic))/, s: 0.25, lbl: 'Microangiopatia/gliose', org: 'cerebro' },
  { re: /(atrofia (cerebral|cortical|encefalica)|redução volumetrica encefalica|reducao volumetrica encefalica)/, s: 0.3, lbl: 'Redução volumétrica encefálica', org: 'cerebro' },
  { re: /(macroadenoma|microadenoma|adenoma hipofisario|lesao selar)/, s: 0.7, lbl: 'Lesão hipofisária', org: 'cerebro', ref: () => ({ esp: 'Endocrinologia / Neurocirurgia', motivo: 'Adenoma hipofisário' }) },
  { re: /(sinusopatia|sinusite|espessamento mucoso (dos )?seios)/, s: 0.12, lbl: 'Sinusopatia', org: 'cerebro' },
  // intestino / estômago
  { re: /(apendicite)/, s: 0.95, lbl: 'Apendicite', org: 'intestino', ref: () => ({ esp: 'Urgência / Cirurgia geral', motivo: 'Apendicite' }) },
  { re: /(diverticulite)/, s: 0.7, lbl: 'Diverticulite', org: 'intestino', ref: () => ({ esp: 'Cirurgia geral / Gastro', motivo: 'Diverticulite' }) },
  { re: /(diverticulose|divertículos|diverticulos)/, s: 0.15, lbl: 'Diverticulose', org: 'intestino' },
  { re: /(hernia (umbilical|inguinal|incisional|epigastrica|de hiato|hiatal))/, s: 0.3, lbl: 'Hérnia de parede/hiato', ctxOrgan: true, txt: 'Avaliação cirúrgica eletiva se sintomática' },
];

const SPEC = {
  tireoide: 'Endocrinologia', figado: 'Hepatologia', vesicula: 'Cirurgia geral', pancreas: 'Gastroenterologia', rins: 'Urologia / Nefrologia', bexiga: 'Urologia',
  prostata: 'Urologia', testiculos: 'Urologia', utero: 'Ginecologia', ovarios: 'Ginecologia', mamas: 'Mastologia', pulmoes: 'Pneumologia', coracao: 'Cardiologia',
  vasos: 'Cirurgia vascular', vasos_mmii: 'Cirurgia vascular', cerebro: 'Neurologia', coluna: 'Ortopedia/Neurocirurgia', ossos: 'Ortopedia', intestino: 'Gastroenterologia',
  estomago: 'Gastroenterologia', baco: 'Hematologia', adrenais: 'Endocrinologia', imune: 'Hematologia', articulacoes: 'Ortopedia/Reumatologia',
};

function maxSizeMm(sent) {
  let max = 0;
  const re = /(\d{1,3}(?:[.,]\d{1,2})?)(?:\s*x\s*(\d{1,3}(?:[.,]\d{1,2})?))?(?:\s*x\s*(\d{1,3}(?:[.,]\d{1,2})?))?\s*(cm|mm)\b/g;
  let m;
  while ((m = re.exec(sent))) {
    const f = m[4] === 'cm' ? 10 : 1;
    for (const g of [m[1], m[2], m[3]]) if (g) max = Math.max(max, parseFloat(g.replace(',', '.')) * f);
  }
  return max;
}

// ------------------------------------------------------------------ TIPOS DE EXAME
const EXAM_TYPES = [
  ['ECG', /(eletrocardiograma|\becg\b|eletrocardiografia)/],
  ['Ecocardiograma', /ecocardiograma|ecocardiografia/],
  ['Mamografia', /mamografia/],
  ['Densitometria óssea', /densitometria/],
  ['Ecodoppler', /(doppler|duplex|ecodoppler|ultrassonografia vascular)/],
  ['Ultrassonografia', /(ultrassonografia|ultra-?sonografia|ultrassom|ecografia|\busg\b|\bus\b)/],
  ['Tomografia', /(tomografia|\btc\b|angiotomografia)/],
  ['Ressonância', /(ressonancia|\brm\b|angiorressonancia)/],
  ['Radiografia', /(radiografia|raio[- ]?x|\brx\b|teleradiografia)/],
];
const REGION = [
  ['tireoide', /tireoide|cervical anterior/], ['mamas', /mama|mamari/], ['utero', /pelvic|transvaginal|endovaginal|utero/], ['prostata', /prostat|transretal/],
  ['figado', /abdom(e|inal) superior|abdome total|abdominal|hepat|figado/], ['rins', /rins|vias urinarias|aparelho urinario|renal/], ['pulmoes', /torax|torac|pulm/],
  ['coracao', /ecocardio|coracao|cardiac/], ['vasos', /carotid|aorta|vertebrais/], ['vasos_mmii', /membros? inferior|mmii|venoso|arterial de/], ['coluna', /coluna/],
  ['cerebro', /cranio|encefalo|cerebr/], ['articulacoes', /joelho|ombro|quadril|punho|tornozelo/], ['testiculos', /bolsa escrotal|testic/], ['ossos', /densitometria/],
];

export function isImagingOrEcg(text) {
  const t = stripAccents(text);
  return EXAM_TYPES.some(([, re]) => re.test(t.slice(0, 3000))) && !/hemograma|eritrograma|leucograma/.test(t.slice(0, 4000));
}

// ------------------------------------------------------------------ PRINCIPAL
export function parseImaging(text, meta = {}) {
  const t = stripAccents(text);
  let type = 'Laudo de imagem';
  for (const [name, re] of EXAM_TYPES) if (re.test(t)) { type = name; break; }
  if (type === 'ECG') return parseECG(text, meta);
  let region = null;
  const head = t.slice(0, 1500);
  for (const [o, re] of REGION) if (re.test(head)) { region = o; break; }
  if (type === 'Ecocardiograma') region = 'coracao';
  if (type === 'Densitometria óssea') region = 'ossos';
  if (type === 'Mamografia') region = 'mamas';
  const dm = t.match(/(data\s*(do\s*exame|da\s*realizacao|de\s*realizacao|do\s*laudo|da\s*coleta)|realizado\s*em)\s*:?\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  const date = dm ? toISO(dm[3], dm[4], dm[5]) : meta.date || null;
  const sents = sentences(text);
  const findings = [];
  const mentioned = new Set();
  const age = meta.age ?? null;
  const postmeno = /pos-?menopausa|menopausa|climaterio/.test(t) || (age != null && age >= 52);

  const add = (f) => {
    f.organs = [f.organ]; delete f.organ;
    const prev = findings.find((x) => x.organs[0] === f.organs[0] && x.label === f.label);
    if (prev) { if (f.s > prev.s) Object.assign(prev, f); return; }
    findings.push(f);
  };

  // ---- tireoide: TI-RADS por nódulo
  if (region === 'tireoide' || /tireoid/.test(t)) handleThyroid(sents, add);

  for (const sent of sents) {
    if (/^(opiniao|conclusao|impressao( diagnostica)?)\s*:?$/.test(sent)) continue;
    const org0 = organOf(sent, region);
    if (org0) mentioned.add(org0);
    // faixa normal citada no próprio laudo: "volume X (normal de A a B / normal até B)"
    const nr = sent.match(/(\d+(?:[.,]\d+)?)\s*(cm3|cm³|ml|g|mm|cm)\s*\(?\s*(normal|vr|valor de referencia|referencia)\s*:?\s*(de|ate|entre|<|inferior a)?\s*(\d+(?:[.,]\d+)?)\s*(a|e|-)?\s*(\d+(?:[.,]\d+)?)?/);
    if (nr) {
      const v = parseFloat(nr[1].replace(',', '.'));
      const a = parseFloat(nr[5].replace(',', '.'));
      const b = nr[7] ? parseFloat(nr[7].replace(',', '.')) : null;
      const lo = b != null ? a : null;
      const hi = b != null ? b : a;
      if (v > hi || (lo != null && v < lo)) {
        const dev = v > hi ? (v - hi) / hi : (lo - v) / lo;
        add({ organ: org0 || region || 'imune', label: `Medida fora da faixa (${nr[1]} ${nr[2]}; ref. ${lo != null ? lo + '–' : 'até '}${hi})`, s: Math.min(0.85, 0.15 + dev * 1.2), sent });
      }
    }
    // endométrio
    const em = sent.match(/endometrio.{0,60}?(espessura|medindo|mede)\D{0,15}(\d{1,2}(?:[.,]\d)?)\s*(mm|cm)/);
    if (em) {
      const mm = parseFloat(em[2].replace(',', '.')) * (em[3] === 'cm' ? 10 : 1);
      if (postmeno && mm > 4 && !/terapia hormonal|reposicao hormonal|tamoxifeno/.test(t)) add({ organ: 'utero', label: `Endométrio espessado na pós-menopausa (${mm} mm)`, s: 0.75, sent, ref: { esp: 'Ginecologia', motivo: 'Endométrio > 4 mm na pós-menopausa – investigar (ACOG 2018)' } });
      else if (!postmeno && mm > 16) add({ organ: 'utero', label: `Endométrio espesso (${mm} mm)`, s: 0.35, sent, txt: 'Correlacionar com fase do ciclo' });
    }
    // próstata (volume)
    const pv = sent.match(/prostat.{0,80}?(volume|peso)\D{0,25}(\d{1,3}(?:[.,]\d)?)\s*(cm3|cm³|ml|g|gramas)/);
    if (pv) {
      const vol = parseFloat(pv[2].replace(',', '.'));
      if (vol > 30) add({ organ: 'prostata', label: `Próstata aumentada (${vol} cm³)`, s: vol > 80 ? 0.6 : vol > 50 ? 0.4 : 0.2, sent, ref: vol > 80 ? { esp: 'Urologia', motivo: 'Próstata > 80 cm³ (HPB volumosa)' } : null });
    }

    for (const r of RULES) {
      const m = sent.match(r.re);
      if (!m) continue;
      if (negated(sent, m.index)) continue;
      if (r.skipIf && r.skipIf.test(sent)) continue;
      const organ = r.org || (r.ctxOrgan ? org0 || region : org0 || region) || 'imune';
      if (organ === 'tireoide' && /nodulo/.test(sent)) continue; // tratado no TI-RADS
      if (r.special) { special(r.special, m, sent, organ, add, meta); continue; }
      let s = r.grade ? intensify(sent, r.s) : r.s;
      let ref = r.ref ? r.ref(organ) : null;
      if (r.refIf && r.refIf.test(sent)) { ref = r.refv; s = Math.max(s, 0.6); }
      if (r.size) {
        const mm = maxSizeMm(sent);
        if (mm >= r.size.mm) { if (r.size.ref) ref = r.size.ref; s = Math.max(s, r.size.s || 0.6); }
      }
      add({ organ, label: r.lbl, s, sent, ref, txt: r.txt });
    }
  }

  // órgãos citados sem achados -> normal (verde)
  for (const o of mentioned) {
    if (findings.some((f) => f.organs.includes(o))) continue;
    const nc = sents.some((s) => organOf(s, null) === o && /nao (caracterizad|visualizad|individualizad)/.test(s));
    findings.push({ organs: [o], label: nc ? 'Não caracterizado no exame' : 'Sem alterações relevantes', s: 0, info: nc, sent: '' });
  }
  if (!findings.length && region) findings.push({ organs: [region], label: 'Sem alterações relevantes', s: 0, sent: '' });

  return findings.map((f) => toItem(f, type, date, 'imagem'));
}

function toItem(f, type, date, category) {
  return {
    key: `${category}:${type}:${f.organs[0]}:${f.label}`.slice(0, 120),
    name: `${type}: ${f.label}`,
    category, group: category === 'ecg' ? 'Eletrocardiograma' : 'Imagem', date,
    organs: f.organs, text: f.sent ? f.sent.slice(0, 260) : '', fixed: { s: f.s, ref: f.ref || null, txt: f.txt || '', info: !!f.info },
  };
}

// --------------------------------------------------------------- casos especiais
function special(kind, m, sent, organ, add, meta) {
  const num = (x) => parseFloat(String(x).replace(',', '.'));
  switch (kind) {
    case 'birads': {
      const c = +m[2];
      const map = { 0: [0.45, 'BI-RADS 0 – exame inconclusivo, complementar'], 1: [0, 'BI-RADS 1 – negativo'], 2: [0.08, 'BI-RADS 2 – achado benigno'],
        3: [0.4, 'BI-RADS 3 – provavelmente benigno (controle em 6 meses)'], 4: [0.85, 'BI-RADS 4 – suspeito (biópsia)'], 5: [0.95, 'BI-RADS 5 – altamente suspeito'], 6: [0.95, 'BI-RADS 6 – malignidade comprovada'] };
      const [s, lbl] = map[c];
      add({ organ: 'mamas', label: lbl, s, sent, ref: c >= 4 ? { esp: 'Mastologia', motivo: `${lbl}` } : null });
      break;
    }
    case 'pirads': {
      const c = +m[2];
      add({ organ: 'prostata', label: `PI-RADS ${c}`, s: [0, 0.05, 0.15, 0.5, 0.8, 0.9][c], sent, ref: c >= 3 ? { esp: 'Urologia', motivo: `PI-RADS ${c} – considerar biópsia` } : null });
      break;
    }
    case 'orads': {
      const c = +m[2];
      add({ organ: 'ovarios', label: `O-RADS ${c}`, s: [0.3, 0, 0.12, 0.45, 0.8, 0.9][c], sent, ref: c >= 4 ? { esp: 'Ginecologia oncológica', motivo: `O-RADS ${c} – risco intermediário/alto de malignidade` } : c === 3 ? { esp: 'Ginecologia', motivo: 'O-RADS 3 – baixo risco; avaliação ginecológica' } : null });
      break;
    }
    case 'bosniak': {
      const c = m[1].toUpperCase().replace('1', 'I').replace('2', 'II').replace('3', 'III').replace('4', 'IV');
      const s = { I: 0.08, II: 0.12, IIF: 0.4, III: 0.8, IV: 0.9 }[c] ?? 0.3;
      add({ organ: 'rins', label: `Cisto renal Bosniak ${c}`, s, sent, ref: s >= 0.8 ? { esp: 'Urologia', motivo: `Bosniak ${c} – lesão cística cirúrgica` } : c === 'IIF' ? { esp: 'Urologia', motivo: 'Bosniak IIF – seguimento por imagem' } : null });
      break;
    }
    case 'lungrads': {
      const c = m[1].toUpperCase();
      const s = { 0: 0.3, 1: 0, 2: 0.1, 3: 0.45, '4A': 0.7, '4B': 0.85, '4X': 0.9 }[c] ?? 0.3;
      add({ organ: 'pulmoes', label: `Lung-RADS ${c}`, s, sent, ref: s >= 0.7 ? { esp: 'Pneumologia / Cirurgia torácica', motivo: `Lung-RADS ${c}` } : null });
      break;
    }
    case 'lungnod': {
      const mm = maxSizeMm(sent);
      let s = 0.3; let ref = null; let lbl = 'Nódulo pulmonar';
      if (/calcificad/.test(sent)) { s = 0.08; lbl = 'Nódulo pulmonar calcificado (benigno)'; }
      else if (mm >= 8 || /espiculad|irregular/.test(sent)) { s = 0.75; ref = { esp: 'Pneumologia', motivo: `Nódulo pulmonar ${mm ? mm + ' mm' : 'suspeito'} (Fleischner: > 8 mm → TC/PET/biópsia)` }; lbl = `Nódulo pulmonar ${mm ? mm + ' mm' : ''}`; }
      else if (mm >= 6) { s = 0.45; lbl = `Nódulo pulmonar ${mm} mm (Fleischner: TC em 6–12 meses)`; }
      else if (mm > 0) { s = 0.15; lbl = `Nódulo pulmonar < 6 mm (${mm} mm)`; }
      add({ organ: 'pulmoes', label: lbl, s, sent, ref });
      break;
    }
    case 'tscore': {
      const neg = m[2] || /-\s*\d/.test(m[0]);
      const v = (neg ? -1 : 1) * num(m[3]);
      if (v <= -2.5) add({ organ: 'ossos', label: `Osteoporose (T-score ${v})`, s: v <= -3.5 ? 0.7 : 0.55, sent, txt: 'Tratamento indicado; avaliar risco de fratura (FRAX)' });
      else if (v < -1) add({ organ: 'ossos', label: `Osteopenia (T-score ${v})`, s: 0.25, sent, txt: 'Calcular FRAX' });
      break;
    }
    case 'estenose': {
      const p = +m[2];
      const org = /carotid|vertebr/.test(sent) ? 'vasos' : /femor|poplit|tibia|iliac/.test(sent) ? 'vasos_mmii' : /renal/.test(sent) ? 'rins' : organ;
      const s = p >= 70 ? 0.85 : p >= 50 ? 0.55 : 0.25;
      add({ organ: org, label: `Estenose arterial ${p}%`, s, sent, ref: p >= 70 || (p >= 50 && org === 'vasos') ? { esp: 'Cirurgia vascular', motivo: `Estenose de ${p}%` } : null });
      break;
    }
    case 'aorta': {
      let d = num(m[2]); if (m[3] === 'mm') d /= 10;
      if (!/abdom|infrarrenal|aorta abdominal/.test(sent) && !/ascendente|toracica/.test(sent)) break;
      if (d >= 5.5) add({ organ: 'vasos', label: `Aneurisma de aorta ${d} cm`, s: 0.95, sent, ref: { esp: 'Cirurgia vascular (prioritário)', motivo: 'Aorta ≥ 5,5 cm – indicação de correção (SVS 2018)' } });
      else if (d >= 4.5) add({ organ: 'vasos', label: `Aneurisma de aorta ${d} cm`, s: 0.75, sent, ref: { esp: 'Cirurgia vascular', motivo: 'Aneurisma 4,5–5,4 cm' } });
      else if (d >= 3.0 && /abdom|infrarrenal/.test(sent)) add({ organ: 'vasos', label: `Aneurisma de aorta abdominal ${d} cm`, s: 0.5, sent, txt: 'Seguimento por USG (SVS 2018)' });
      break;
    }
    case 'feve': {
      const fe = +m[5];
      if (fe >= 50) add({ organ: 'coracao', label: `FEVE preservada (${fe}%)`, s: 0, sent });
      else if (fe >= 41) add({ organ: 'coracao', label: `FEVE levemente reduzida (${fe}%)`, s: 0.6, sent, ref: { esp: 'Cardiologia', motivo: 'IC com FE levemente reduzida (41–49%)' } });
      else add({ organ: 'coracao', label: `FEVE reduzida (${fe}%)`, s: 0.85, sent, ref: { esp: 'Cardiologia', motivo: 'FEVE ≤ 40% – ICFEr (terapia quádrupla)' } });
      break;
    }
    case 'diast': {
      if (negated(sent, m.index)) break;
      const g = /grau\s*(iii|3)/.test(sent) ? 3 : /grau\s*(ii|2)/.test(sent) ? 2 : 1;
      add({ organ: 'coracao', label: `Disfunção diastólica grau ${g}`, s: [0, 0.2, 0.45, 0.75][g], sent, ref: g >= 2 ? { esp: 'Cardiologia', motivo: `Disfunção diastólica grau ${g}` } : null });
      break;
    }
    case 'psap': {
      const v = +m[3];
      if (v >= 50) add({ organ: 'coracao', label: `PSAP ${v} mmHg`, s: 0.75, sent, ref: { esp: 'Cardiologia / Pneumologia', motivo: 'Provável hipertensão pulmonar' } });
      else if (v > 35) add({ organ: 'coracao', label: `PSAP ${v} mmHg (limítrofe/elevada)`, s: 0.4, sent });
      break;
    }
    case 'residuo': {
      const vm = sent.match(/(\d{1,4})\s*(ml|cm3|cm³)/);
      if (vm) { const v = +vm[1]; if (v > 100) add({ organ: 'bexiga', label: `Resíduo pós-miccional ${v} mL`, s: v > 200 ? 0.6 : 0.35, sent, ref: v > 200 ? { esp: 'Urologia', motivo: 'Resíduo > 200 mL (retenção urinária)' } : null }); }
      break;
    }
  }
}

// ---------------------------------------------------------- TIREOIDE (ACR TI-RADS)
function handleThyroid(sents, add) {
  const blocks = [];
  let cur = null;
  for (const s of sents) {
    const lab = s.match(/^[-–•]?\s*(n\s?\d{1,2})\s*[:.)-]/);
    if (lab || /^[-–•]?\s*nodulo/.test(s)) {
      if (/^(classificacao ti-?rads dos nodulos|opiniao|conclusao)/.test(s)) continue;
      cur = { id: lab ? lab[1].replace(/\s/, '').toUpperCase() : null, text: s };
      blocks.push(cur);
    } else if (cur && /^(classificacao\s+)?(acr\s+)?ti-?rads|^tr\s*\d/.test(s)) cur.text += ' ' + s;
    else if (/ti-?rads/.test(s) && /\bn\d/.test(s)) {
      const id = s.match(/\b(n\d{1,2})\b/)[1].toUpperCase();
      const b = blocks.find((x) => x.id === id);
      if (b && !/ti-?rads/.test(b.text)) b.text += ' ' + s;
    }
  }
  const done = new Set();
  for (const b of blocks) {
    if (b.id && done.has(b.id)) continue;
    if (b.id) done.add(b.id);
    if (negated(b.text, b.text.indexOf('nodulo') >= 0 ? b.text.indexOf('nodulo') : 0)) continue;
    let tr = null;
    const tm = b.text.match(/ti-?rads\s*:?\s*(tr)?\s*([1-5])|\btr\s*([1-5])\b/);
    if (tm) tr = +(tm[2] || tm[3]);
    if (!tr && /espongiform/.test(b.text)) tr = 1;
    if (!tr && /(puramente )?cistic|anecoic/.test(b.text) && !/solid/.test(b.text)) tr = 1;
    const cm = maxSizeMm(b.text) / 10;
    const tag = b.id ? `${b.id} ` : '';
    let s = 0.15; let ref = null; let lbl;
    if (!tr) { lbl = `Nódulo ${tag}${cm ? cm + ' cm ' : ''}(TI-RADS não informado)`; s = 0.35; }
    else {
      lbl = `Nódulo ${tag}TI-RADS ${tr}${cm ? ' – ' + cm.toFixed(1).replace('.', ',') + ' cm' : ''}`;
      const fna = { 3: 2.5, 4: 1.5, 5: 1.0 }[tr];
      const fu = { 3: 1.5, 4: 1.0, 5: 0.5 }[tr];
      if (tr <= 2) s = 0.08;
      else if (cm && cm >= fna) { s = tr === 5 ? 0.9 : 0.8; ref = { esp: 'Endocrinologia / PAAF', motivo: `TI-RADS ${tr} ≥ ${String(fna).replace('.', ',')} cm – PAAF indicada (ACR 2017)` }; }
      else if (cm && cm >= fu) { s = 0.4 + (tr - 3) * 0.1; lbl += ' – seguimento por USG'; }
      else s = 0.15 + (tr - 3) * 0.1;
    }
    add({ organ: 'tireoide', label: lbl, s, sent: b.text, ref });
  }
}

// ------------------------------------------------------------------------ ECG
export function parseECG(text, meta = {}) {
  const t = stripAccents(text);
  const sex = meta.sex;
  const f = [];
  const dm = t.match(/(data\s*(do\s*exame|de\s*realizacao|do\s*laudo)?|realizado\s*em)\s*:?\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  const date = dm ? toISO(dm[3], dm[4], dm[5]) : meta.date || null;
  const num = (re) => { const m = t.match(re); return m ? parseFloat(m.groups.v.replace(/\s/g, '').replace(',', '.')) : null; };
  const fc = num(/(fc|frequencia cardiaca|freq\.?\s*card\.?)\s*:?\s*(?<v>\d{2,3})/);
  const pr = num(/(\bpr\b|intervalo pr|\bpri?\b)\s*:?\s*(?<v>\d{2,3})\s*ms/);
  const qrs = num(/(\bqrs\b|duracao do qrs)\s*:?\s*(?<v>\d{2,3})\s*ms/);
  const qt = num(/(\bqt\b(?!c)|intervalo qt(?!c))\s*:?\s*(?<v>\d{3})\s*ms/);
  let qtc = num(/(qtc|qt corrigido)\s*(\(bazett\))?\s*:?\s*(?<v>\d{3})/);
  const axis = num(/(eixo|aqrs|saqrs)\s*(eletrico)?\s*(do qrs)?\s*(no plano frontal)?\s*:?\s*(em\s*)?(?<v>[+-]?\s?\d{1,3})\s*(°|graus|o\b)/);
  const add = (lbl, s, ref, txt) => f.push({ organs: ['coracao'], label: lbl, s, ref, txt, sent: '' });

  // medidas
  if (fc != null) {
    if (fc < 40) add(`Bradicardia acentuada (FC ${fc})`, 0.75, { esp: 'Cardiologia / Urgência se sintomas', motivo: 'FC < 40 bpm' });
    else if (fc < 50) add(`Bradicardia (FC ${fc})`, 0.3);
    else if (fc > 150) add(`Taquicardia acentuada (FC ${fc})`, 0.8, { esp: 'Urgência', motivo: 'FC > 150 bpm' });
    else if (fc > 100) add(`Taquicardia (FC ${fc})`, 0.35);
  }
  if (pr != null) {
    if (pr > 300) add(`BAV 1º grau acentuado (PR ${pr} ms)`, 0.45);
    else if (pr > 200) add(`BAV 1º grau (PR ${pr} ms)`, 0.2);
    else if (pr < 120 && !/fibrilacao|flutter/.test(t)) add(`PR curto (${pr} ms) – avaliar pré-excitação`, 0.3);
  }
  if (qrs != null && qrs >= 120) add(`QRS alargado (${qrs} ms)`, 0.5, null, 'Bloqueio de ramo / distúrbio de condução');
  if (qtc == null && qt && fc) {
    const rr = 60 / fc;
    qtc = Math.round(qt / Math.sqrt(rr));
    const qtcf = Math.round(qt / Math.cbrt(rr));
    f.push({ organs: ['coracao'], label: `QTc calculado: Bazett ${qtc} ms; Fridericia ${qtcf} ms`, s: 0, sent: '', info: true });
    if (fc > 90 || fc < 60) qtc = qtcf; // Fridericia mais fidedigno fora de 60–90 bpm
  }
  if (qtc != null) {
    const lim = sex === 'F' ? 460 : 450;
    if (qtc >= 500) add(`QTc prolongado (${qtc} ms)`, 0.9, { esp: 'Cardiologia / Urgência', motivo: 'QTc ≥ 500 ms – risco de torsades (rever fármacos, K, Mg)' });
    else if (qtc > lim + 20) add(`QTc prolongado (${qtc} ms)`, 0.55, null, 'Rever fármacos que prolongam QT; corrigir K/Mg');
    else if (qtc > lim) add(`QTc limítrofe (${qtc} ms)`, 0.25);
    else if (qtc < 340) add(`QTc curto (${qtc} ms)`, 0.5, { esp: 'Cardiologia', motivo: 'Síndrome do QT curto?' });
  }
  if (axis != null) {
    if (axis < -30) add(`Desvio do eixo para a esquerda (${axis}°)`, 0.2, null, 'Considerar BDAS');
    else if (axis > 90) add(`Desvio do eixo para a direita (${axis}°)`, 0.25, null, 'Considerar sobrecarga de VD / BDPI');
  }

  // laudo textual
  const R = [
    [/(supradesnivelamento|supra(desnivel)?\s*(do segmento )?st|elevacao do (segmento )?st|iam(cst)?\b|infarto agudo)/, 'Supradesnivelamento de ST / IAM', 0.98, { esp: 'Urgência (protocolo de dor torácica)', motivo: 'Supra de ST – possível IAM' }],
    [/(fibrilacao atrial|\bfa\b(?! ?=)|flutter atrial)/, 'Fibrilação/flutter atrial', 0.8, { esp: 'Cardiologia', motivo: 'FA/flutter – anticoagulação (CHA₂DS₂-VA) e controle de FC/ritmo' }],
    [/(bav (de )?(3|terceiro|iii) ?(o|º)? ?grau|bav total|bavt|bloqueio atrioventricular total)/, 'BAV total (3º grau)', 0.98, { esp: 'Urgência (marca-passo)', motivo: 'BAV total' }],
    [/(mobitz (ii|2|tipo ii)|bav (de )?(2|segundo|ii) ?(o|º)? ?grau (tipo )?(ii|2|mobitz ii)|bav 2:1|bav avancado)/, 'BAV 2º grau Mobitz II/avançado', 0.9, { esp: 'Cardiologia / Urgência', motivo: 'BAV 2º grau Mobitz II – indicação de marca-passo' }],
    [/(mobitz (i|1|tipo i)\b|wenckebach)/, 'BAV 2º grau Mobitz I', 0.45, null],
    [/(bav (de )?(1|primeiro|i) ?(o|º)? ?grau)/, 'BAV 1º grau', 0.2, null],
    [/(taquicardia ventricular|\btv\b sustentada|fibrilacao ventricular)/, 'Taquicardia/fibrilação ventricular', 0.98, { esp: 'Urgência', motivo: 'Arritmia ventricular maligna' }],
    [/(pre-?excitacao|wolff|wpw|onda delta)/, 'Pré-excitação ventricular (WPW)', 0.75, { esp: 'Cardiologia (eletrofisiologia)', motivo: 'Padrão de pré-excitação' }],
    [/brugada/, 'Padrão de Brugada', 0.85, { esp: 'Cardiologia (eletrofisiologia)', motivo: 'Padrão de Brugada' }],
    [/(bloqueio (completo )?(do )?ramo esquerdo|\bbre\b|bcre)/, 'Bloqueio de ramo esquerdo', 0.6, { esp: 'Cardiologia', motivo: 'BRE – investigar cardiopatia estrutural (ecocardiograma)' }],
    [/(bloqueio (completo )?(do )?ramo direito|\bbrd\b|bcrd)/, 'Bloqueio de ramo direito', 0.2, null],
    [/(bloqueio (divisional )?antero-?s?superior|\bbdas\b|hemibloqueio anterior)/, 'Bloqueio divisional anterossuperior', 0.15, null],
    [/(bloqueio (divisional )?postero-?inferior|posteroinferior|\bbdpi\b)/, 'Bloqueio divisional posteroinferior', 0.3, null],
    [/(area eletricamente inativa|zona inativa|onda q patologica|necrose|infarto (antigo|previo))/, 'Área eletricamente inativa (IAM prévio?)', 0.6, { esp: 'Cardiologia', motivo: 'Possível infarto prévio – estratificação' }],
    [/(infradesnivelamento|infra(desnivel)?\s*(do segmento )?st|depressao do (segmento )?st)/, 'Infradesnivelamento de ST', 0.65, { esp: 'Cardiologia', motivo: 'Alteração isquêmica de ST' }],
    [/(sobrecarga ventricular esquerda|\bsve\b|hipertrofia ventricular esquerda|\bhve\b)/, 'Sobrecarga ventricular esquerda', 0.4, null, 'Solicitar ecocardiograma; controlar PA'],
    [/(sobrecarga ventricular direita|\bsvd\b)/, 'Sobrecarga ventricular direita', 0.45, { esp: 'Cardiologia', motivo: 'Sobrecarga de VD' }],
    [/(sobrecarga atrial (esquerda|direita)|\bsae\b|\bsad\b)/, 'Sobrecarga atrial', 0.2, null],
    [/(extrassistoles? ventriculares?|\besv\b|\bev\b)/, 'Extrassístoles ventriculares', 0.2, null, 'Se frequentes/pareadas: Holter e ecocardiograma'],
    [/(extrassistoles? (supraventriculares?|atriais?)|\bessv\b)/, 'Extrassístoles supraventriculares', 0.1, null],
    [/(taquicardia supraventricular|\btsv\b|taquicardia paroxistica)/, 'Taquicardia supraventricular', 0.6, { esp: 'Cardiologia', motivo: 'TSV' }],
    [/(qt longo|qtc? prolongado|aumento do (intervalo )?qt)/, 'QT longo (laudo)', 0.6, { esp: 'Cardiologia', motivo: 'QT longo' }],
    [/(alteracao (difusa |inespecifica )?(da )?repolarizacao|alteracoes (difusas |inespecificas )?(da )?repolarizacao|alteracao primaria|onda t (invertida|apiculada|achatada))/, 'Alteração da repolarização ventricular', 0.25, null],
    [/repolarizacao precoce/, 'Repolarização precoce', 0.08, null],
    [/(baixa voltagem)/, 'Baixa voltagem', 0.3, null, 'Considerar derrame pericárdico, obesidade, DPOC, hipotireoidismo'],
    [/(ritmo juncional|ritmo de escape)/, 'Ritmo juncional/escape', 0.5, { esp: 'Cardiologia', motivo: 'Ritmo não sinusal' }],
    [/(marca-?passo|ritmo de mp|estimulacao artificial)/, 'Ritmo de marca-passo', 0.15, null],
  ];
  for (const sent of sentences(text)) {
    for (const [re, lbl, s, ref, txt] of R) {
      const m = sent.match(re);
      if (!m || negated(sent, m.index)) continue;
      if (f.some((x) => x.label === lbl)) continue;
      f.push({ organs: ['coracao'], label: lbl, s, ref, txt, sent });
    }
  }
  if (!f.filter((x) => x.s > 0).length) {
    const normal = /(dentro dos limites|ecg normal|eletrocardiograma normal|sem alteracoes|ritmo sinusal)/.test(t);
    f.push({ organs: ['coracao'], label: normal ? 'ECG sem alterações significativas' : 'ECG sem achados reconhecidos', s: 0, sent: '' });
  }
  return f.map((x) => toItem(x, 'ECG', date, 'ecg'));
}
