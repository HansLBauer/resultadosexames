// =============================================================================
// Interpretação opcional por IA (Claude) – dois modos:
//  1) "claude": chamada direta do navegador à API da Anthropic com a chave
//     do usuário (guardada só neste navegador).
//  2) "appsscript": o pedido vai ao Google Apps Script do usuário, que guarda a
//     chave nas Propriedades do Script e repassa a chamada (ver apps-script/Code.gs).
// Modelo automático, para gastar o mínimo sem perder a leitura:
//  - texto do PDF digital (ou colado) → Claude Haiku 5.5 (menos de 1 centavo por laudo);
//  - foto ou PDF escaneado (imagens das páginas) → Claude Sonnet 5.5;
//  - se o Haiku recusar ou não achar resultados, o Sonnet lê de novo.
// O custo de cada leitura vem dos tokens que a API informa (usage).
// O resultado da IA é mesclado com a leitura local; exames conhecidos da base
// são sempre reclassificados pelas faixas e limiares da literatura do próprio app.
// =============================================================================
import { LABS, ORGANS, BY_KEY } from './refs.js';

export const TEXT_MODEL = 'claude-haiku-5-5';
export const VISION_MODEL = 'claude-sonnet-5-5';
export const DEFAULT_MODEL = 'automático (Haiku 5.5 no texto, Sonnet 5.5 na imagem)';

const MODEL_NAMES = { 'claude-haiku-5-5': 'Claude Haiku 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-opus-5-5': 'Claude Opus 5.5' };
export const modelName = (m) => MODEL_NAMES[m] || m || '';

// US$ por milhão de tokens: [entrada, saída]; Haiku 5.5 tem outra faixa acima de 100 mil tokens de entrada
const PRICES = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5, longFrom: 100000, longIn: 0.5, longOut: 2.5 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-opus-5-5': { in: 4, out: 20 },
  'claude-sonnet-5': { in: 2, out: 10 },
  'claude-opus-5': { in: 5, out: 25 },
};

/** Custo em US$ de uma resposta, pelos tokens que a API informou; null para modelo sem preço conhecido. */
export function usageCost(model, u) {
  const key = Object.keys(PRICES).find((k) => (model || '').startsWith(k));
  if (!key || !u) return null;
  const pr = PRICES[key];
  const input = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1;
  const long = pr.longFrom && (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) > pr.longFrom;
  return (input * (long ? pr.longIn : pr.in) + (u.output_tokens || 0) * (long ? pr.longOut : pr.out)) / 1e6;
}

/** "US$ 0,004", "< US$ 0,001". */
export function fmtUsd(usd) {
  if (usd == null) return '';
  if (usd > 0 && usd < 0.001) return '< US$ 0,001';
  const d = usd < 0.1 ? 3 : 2;
  return `US$ ${usd.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

const ORGAN_IDS = Object.keys(ORGANS);

function schema() {
  const S = (t) => ({ type: [t, 'null'] });
  return {
    type: 'object', additionalProperties: false, required: ['documento', 'paciente', 'achados'],
    properties: {
      documento: { type: 'string', enum: ['laudo', 'nao_e_exame', 'texto_ilegivel'] },
      paciente: { type: 'object', additionalProperties: false, required: ['sexo', 'idade', 'peso_kg', 'altura_cm', 'data_exame', 'nome'],
        properties: { sexo: { type: 'string', enum: ['F', 'M', '?'] }, idade: S('number'), peso_kg: S('number'), altura_cm: S('number'), data_exame: S('string'), nome: S('string') } },
      achados: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['exame', 'chave', 'valor', 'unidade', 'texto', 'data', 'categoria', 'orgaos', 'gravidade', 'encaminhar', 'especialidade', 'motivo', 'interpretacao', 'referencia'],
        properties: {
          exame: { type: 'string' }, chave: S('string'), valor: S('number'), unidade: S('string'), texto: S('string'), data: S('string'),
          categoria: { type: 'string', enum: ['lab', 'imagem', 'ecg'] }, orgaos: { type: 'array', items: { type: 'string', enum: ORGAN_IDS } },
          gravidade: { type: 'number' }, encaminhar: { type: 'boolean' }, especialidade: S('string'), motivo: S('string'), interpretacao: { type: 'string' }, referencia: S('string'),
        } } },
    },
  };
}

function systemPrompt() {
  const keys = LABS.map((d) => `${d.k}=${d.n}${d.u ? ' [' + d.u + ']' : ''}`).join('; ');
  return `Você é um assistente de interpretação de exames para médicos (português do Brasil).
Extraia TODOS os resultados do laudo recebido (laboratoriais, imagem, ECG) e devolva JSON no esquema fornecido.
O laudo vem como texto (extraído do PDF, com as colunas separadas por espaços) ou como imagens das páginas (foto ou PDF escaneado): nas imagens, leia cada número com cuidado, com a vírgula decimal, e nunca adivinhe um dígito ilegível (deixe de fora).
Regras:
- "documento": "laudo" quando há resultados de exame; "nao_e_exame" para receita, atestado, encaminhamento, pedido de exame, relatório de consulta ou de contrarreferência (achados vazio); "texto_ilegivel" quando o texto extraído vem embaralhado ou sem os resultados (achados vazio).
- "paciente": sexo (F/M/? ), idade em anos (só com a data de nascimento, a idade na data do exame), peso/altura se constarem, data do exame/coleta (AAAA-MM-DD), nome.
- Para cada resultado laboratorial, se corresponder a uma chave da lista abaixo, preencha "chave" e converta "valor" para a unidade indicada entre colchetes (ex.: PCR em mg/L, leucócitos/plaquetas em /µL). Caso contrário, chave=null.
- Use só o resultado desta coleta: ignore colunas de resultados anteriores e históricos. Tempo do controle (plasma padrão), tempo de jejum e horário da coleta não são resultados.
- Material que não é sangue (urina de 24 horas, urina isolada, líquidos): chave só se for a do próprio material (ex.: prot24); cálcio, sódio ou creatinina da urina não são os do sangue (chave=null, com o material no nome do exame).
- Resultados qualitativos (reagente, positivo, +, etc.): valor=null e "texto" com o resultado.
- Laudos de imagem/ECG: um achado por alteração relevante (e um achado "sem alterações" por órgão avaliado normal), com o trecho do laudo em "texto".
- "gravidade": 0 = normal; 0,15–0,34 = alteração leve (próxima da referência); 0,35–0,64 = moderada; 0,65–1 = muito alterado (além dos limiares de diretrizes).
- "encaminhar": true SOMENTE se houver critério de encaminhamento a especialista ou urgência segundo diretrizes (ex.: ACR TI-RADS com indicação de PAAF, BI-RADS ≥ 4, TFG < 30 (KDIGO), FA no ECG, Hb < 7, K ≥ 6, PSA acima do limite para a idade). Indique especialidade e motivo.
- Use valores de referência das melhores evidências (diretrizes: ADA 2026/SBD 2025, KDIGO 2024, ACG, ATA, SBC 2025, OMS 2024, ACR, ESC/AHA), NÃO os do laboratório; informe a faixa usada em "referencia". Os exames da lista abaixo são reclassificados pelo próprio app.
- "orgaos": órgãos do boneco 3D afetados (use apenas os ids permitidos). Hemograma/coagulação → sangue; glicemia/HbA1c → pancreas; lipídios → vasos; função renal/eletrólitos → rins; enzimas hepáticas → figado; tireoide → tireoide; sorologias infecciosas → imune (hepatites → figado); urina → bexiga/rins; fezes → intestino.
- Não invente valores ausentes. Seja conciso em "interpretacao" (1–2 frases).
Chaves conhecidas: ${keys}`;
}

function request(content, model) {
  return {
    model,
    max_tokens: 16000,
    system: systemPrompt(),
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema() } },
    messages: [{ role: 'user', content }],
  };
}

// O Haiku 5.5 não tem fallback no servidor: a recusa é tratada aqui (o Sonnet lê de novo)
const hasFallback = (model) => !/haiku/i.test(model);

async function callClaude(body, settings) {
  const send = async (withFallback) => {
    const headers = {
      'content-type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    };
    const b = { ...body };
    if (withFallback) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; b.fallbacks = 'default'; }
    return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(b) });
  };
  const fb = hasFallback(body.model);
  let res = await send(fb);
  if (fb && res.status === 400) res = await send(false);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`API Claude: ${data?.error?.message || res.status}`);
  return data;
}

async function callAppsScript(body, settings) {
  if (!settings.scriptUrl) throw new Error('Informe a URL do Apps Script nas Configurações.');
  const payload = { action: 'interpret', token: settings.scriptToken || '', request: body };
  // text/plain evita a pré-verificação CORS (o Apps Script não responde a OPTIONS)
  const res = await fetch(settings.scriptUrl, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' });
  const data = await res.json();
  if (data.error) throw new Error('Apps Script: ' + data.error);
  return data.response || data;
}

class Refusal extends Error {}

function extract(data) {
  if (data.stop_reason === 'refusal') throw new Refusal('A IA recusou processar este documento.');
  if (data.stop_reason === 'max_tokens') throw new Error('Resposta da IA truncada (documento muito longo).');
  const txt = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  return JSON.parse(txt);
}

/**
 * Lê o laudo com a IA. `input`: { text } (PDF digital, texto colado) ou { images: [{ media_type, data }] } (base64).
 * Devolve { meta, items, model, cost } – cost em US$ (soma de todas as chamadas), ou null se o preço do modelo é desconhecido.
 */
export async function aiInterpret(input, settings) {
  const images = input.images || [];
  const content = images.length
    ? [...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.media_type, data: im.data } })), { type: 'text', text: `Laudo nas ${images.length > 1 ? `${images.length} imagens acima (páginas em ordem)` : 'imagem acima'}.` }]
    : `Laudo:\n\n${input.text.slice(0, 180000)}`;
  const auto = !settings.model;
  let model = settings.model || (images.length ? VISION_MODEL : TEXT_MODEL);
  let cost = 0;
  let known = true;
  const ask = async () => {
    const body = request(content, model);
    const data = settings.mode === 'appsscript' ? await callAppsScript(body, settings) : await callClaude(body, settings);
    const c = usageCost(data.model || model, data.usage);
    if (c == null) known = false; else cost += c;
    try {
      return { out: extract(data), used: data.model || model };
    } catch (e) {
      // Haiku recusou: o Sonnet lê o mesmo laudo
      if (e instanceof Refusal && auto && model === TEXT_MODEL) { model = VISION_MODEL; return ask(); }
      throw e;
    }
  };
  let { out, used } = await ask();
  if (auto && model === TEXT_MODEL && !(out.achados || []).length && out.documento !== 'nao_e_exame') {
    // nada achado no texto (colunas embaralhadas?): o Sonnet confere; documento que não é exame não é lido de novo
    model = VISION_MODEL;
    ({ out, used } = await ask());
  }
  const meta = {};
  const pc = out.paciente || {};
  // dates come from a document read by the AI: only AAAA-MM-DD goes on (they end up in the page's HTML)
  const isoDate = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()) ? d.trim() : null);
  if (pc.sexo === 'F' || pc.sexo === 'M') meta.sex = pc.sexo;
  if (pc.idade) meta.age = Math.round(pc.idade);
  if (pc.peso_kg) meta.weight = pc.peso_kg;
  if (pc.altura_cm) meta.height = pc.altura_cm;
  if (isoDate(pc.data_exame)) meta.date = isoDate(pc.data_exame);
  if (pc.nome) meta.name = pc.nome;
  const items = (out.achados || []).map((a) => {
    const def = a.chave && BY_KEY[a.chave];
    const date = isoDate(a.data) || meta.date || null;
    if (def && (a.valor != null || def.t === 'q')) {
      return { key: def.k, name: def.n, value: a.valor ?? undefined, text: a.valor == null ? a.texto || '' : undefined, unit: def.u, date, category: 'lab', group: def.g, organs: def.o, line: `IA: ${a.exame} ${a.valor ?? a.texto ?? ''} ${a.unidade || ''}`, src: 'IA' };
    }
    const organs = (a.orgaos || []).filter((o) => ORGANS[o]);
    return {
      key: `ai:${a.categoria}:${a.exame}`.slice(0, 120), name: a.exame, value: a.valor ?? undefined, unit: a.unidade || '', text: a.texto || '', date,
      category: a.categoria, group: a.categoria === 'lab' ? 'Outros' : a.categoria === 'ecg' ? 'Eletrocardiograma' : 'Imagem', organs: organs.length ? organs : ['imune'], src: 'IA',
      ai: { s: Math.max(0, Math.min(1, a.gravidade || 0)), ref: a.encaminhar ? { esp: a.especialidade || 'Especialista', motivo: a.motivo || '' } : null, txt: a.interpretacao, refText: a.referencia || '' },
    };
  });
  return { meta, items, model: used, cost: known ? cost : null };
}

export async function saveToSheet(rows, settings) {
  if (!settings.scriptUrl) throw new Error('Informe a URL do Apps Script nas Configurações.');
  const res = await fetch(settings.scriptUrl, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'save', token: settings.scriptToken || '', rows }), redirect: 'follow' });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

export async function pingScript(settings) {
  const res = await fetch(settings.scriptUrl, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'ping', token: settings.scriptToken || '' }), redirect: 'follow' });
  return res.json();
}
