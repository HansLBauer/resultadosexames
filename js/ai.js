// =============================================================================
// Interpretação opcional por IA (Claude) – dois modos:
//  1) "claude": chamada direta do navegador à API da Anthropic com a chave
//     do usuário (guardada só neste navegador).
//  2) "appsscript": o texto vai ao Google Apps Script do usuário, que guarda a
//     chave nas Propriedades do Script e repassa a chamada (ver apps-script/Code.gs).
// O resultado da IA é mesclado com a leitura local; exames conhecidos da base
// são sempre reclassificados pelas faixas de referência do próprio app.
// =============================================================================
import { LABS, ORGANS, BY_KEY } from './refs.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';

const ORGAN_IDS = Object.keys(ORGANS);

function schema() {
  const S = (t) => ({ type: [t, 'null'] });
  return {
    type: 'object', additionalProperties: false, required: ['paciente', 'achados'],
    properties: {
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
Regras:
- "paciente": sexo (F/M/? ), idade em anos, peso/altura se constarem, data do exame/coleta (AAAA-MM-DD), nome.
- Para cada resultado laboratorial, se corresponder a uma chave da lista abaixo, preencha "chave" e converta "valor" para a unidade indicada entre colchetes (ex.: PCR em mg/L, leucócitos/plaquetas em /µL). Caso contrário, chave=null.
- Resultados qualitativos (reagente, positivo, +, etc.): valor=null e "texto" com o resultado.
- Laudos de imagem/ECG: um achado por alteração relevante (e um achado "sem alterações" por órgão avaliado normal), com o trecho do laudo em "texto".
- "gravidade": 0 = normal; 0,15–0,34 = alteração leve (próxima da referência); 0,35–0,64 = moderada; 0,65–1 = importante.
- "encaminhar": true SOMENTE se houver critério de encaminhamento a especialista ou urgência segundo diretrizes (ex.: ACR TI-RADS com indicação de PAAF, BI-RADS ≥ 4, TFG < 30 (KDIGO), FA no ECG, Hb < 7, K ≥ 6, PSA acima do limite para a idade). Indique especialidade e motivo.
- Use valores de referência das melhores evidências (diretrizes: ADA/SBD, KDIGO, ACG, ATA, SBC, OMS, ACR, ESC/AHA), NÃO necessariamente os do laboratório; informe a faixa usada em "referencia".
- "orgaos": órgãos do boneco 3D afetados (use apenas os ids permitidos). Hemograma/coagulação → sangue; glicemia/HbA1c → pancreas; lipídios → vasos; função renal/eletrólitos → rins; enzimas hepáticas → figado; tireoide → tireoide; sorologias infecciosas → imune (hepatites → figado); urina → bexiga/rins; fezes → intestino.
- Não invente valores ausentes. Seja conciso em "interpretacao" (1–2 frases).
Chaves conhecidas: ${keys}`;
}

async function callClaude(text, settings) {
  const body = {
    model: settings.model || DEFAULT_MODEL,
    max_tokens: 16000,
    system: systemPrompt(),
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema() } },
    messages: [{ role: 'user', content: `Laudo:\n\n${text.slice(0, 180000)}` }],
  };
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
  let res = await send(true);
  if (res.status === 400) res = await send(false);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`API Claude: ${data?.error?.message || res.status}`);
  return extract(data);
}

function extract(data) {
  if (data.stop_reason === 'refusal') throw new Error('A IA recusou processar este documento.');
  if (data.stop_reason === 'max_tokens') throw new Error('Resposta da IA truncada (documento muito longo).');
  const txt = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  return JSON.parse(txt);
}

async function callAppsScript(text, settings) {
  if (!settings.scriptUrl) throw new Error('Informe a URL do Apps Script nas Configurações.');
  const payload = {
    action: 'interpret', token: settings.scriptToken || '',
    request: { model: settings.model || DEFAULT_MODEL, max_tokens: 16000, system: systemPrompt(),
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema() } },
      messages: [{ role: 'user', content: `Laudo:\n\n${text.slice(0, 180000)}` }] },
  };
  // text/plain evita a pré-verificação CORS (o Apps Script não responde a OPTIONS)
  const res = await fetch(settings.scriptUrl, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' });
  const data = await res.json();
  if (data.error) throw new Error('Apps Script: ' + data.error);
  return extract(data.response || data);
}

export async function aiInterpret(text, settings) {
  const out = settings.mode === 'appsscript' ? await callAppsScript(text, settings) : await callClaude(text, settings);
  const meta = {};
  const pc = out.paciente || {};
  if (pc.sexo === 'F' || pc.sexo === 'M') meta.sex = pc.sexo;
  if (pc.idade) meta.age = Math.round(pc.idade);
  if (pc.peso_kg) meta.weight = pc.peso_kg;
  if (pc.altura_cm) meta.height = pc.altura_cm;
  if (pc.data_exame) meta.date = pc.data_exame;
  if (pc.nome) meta.name = pc.nome;
  const items = (out.achados || []).map((a) => {
    const def = a.chave && BY_KEY[a.chave];
    const date = a.data || meta.date || null;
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
  return { meta, items };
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
