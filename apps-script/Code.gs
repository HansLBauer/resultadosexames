/**
 * Apps Script do "Resultados de Exames 3D".
 *
 * Funções:
 *  - action "interpret": repassa o laudo à API Claude (a chave fica guardada
 *    nas Propriedades do Script, nunca no navegador).
 *  - action "save": grava na planilha SOMENTE quando o usuário clica em
 *    "Salvar na planilha" no app.
 *  - action "ping": teste de conexão.
 *
 * Configuração (Projeto > Configurações do projeto > Propriedades do script):
 *   ANTHROPIC_API_KEY = sua chave da API Anthropic (opcional, só para o modo IA)
 *   APP_TOKEN         = uma senha longa qualquer; a mesma vai nas Configurações do app
 *   SPREADSHEET_ID    = id da planilha (opcional; padrão abaixo)
 *
 * Implantação: Implantar > Nova implantação > Tipo "App da Web"
 *   Executar como: Eu | Quem pode acessar: Qualquer pessoa
 * Copie a URL /exec para as Configurações do app.
 */

var DEFAULT_SHEET_ID = '18YSUUocnifBPy_rUfZ0Nnx2l4orekT2aW6VyCA7RaeM';
var SHEET_NAME = 'Resultados';

function doGet() {
  return json_({ ok: true, info: 'Use POST.' });
}

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var token = props.getProperty('APP_TOKEN');
    if (!token) return json_({ error: 'APP_TOKEN não configurado nas Propriedades do Script.' });
    if (body.token !== token) return json_({ error: 'Token inválido.' });

    if (body.action === 'ping') return json_({ ok: true, ia: !!props.getProperty('ANTHROPIC_API_KEY') });
    if (body.action === 'interpret') return json_({ response: interpret_(body.request, props) });
    if (body.action === 'save') return json_(save_(body.rows || [], props));
    return json_({ error: 'Ação desconhecida.' });
  } catch (err) {
    return json_({ error: String(err && err.message || err) });
  }
}

function interpret_(request, props) {
  var key = props.getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('ANTHROPIC_API_KEY não configurada.');
  if (!request || !request.messages) throw new Error('Requisição vazia.');
  var send = function (withFallback) {
    var headers = { 'x-api-key': key, 'anthropic-version': '2026-10-21' };
    var req = JSON.parse(JSON.stringify(request));
    // o Claude Haiku 5.5 não tem fallback no servidor (o app trata a recusa lendo de novo com o Sonnet)
    if (withFallback && !/haiku/i.test(req.model || '')) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; req.fallbacks = 'default'; }
    return UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', headers: headers,
      payload: JSON.stringify(req), muteHttpExceptions: true,
    });
  };
  var res = send(true);
  if (res.getResponseCode() === 400) res = send(false);
  var data = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300) throw new Error((data.error && data.error.message) || ('HTTP ' + res.getResponseCode()));
  return data;
}

function save_(rows, props) {
  if (!rows.length) return { ok: true, saved: 0 };
  var id = props.getProperty('SPREADSHEET_ID') || DEFAULT_SHEET_ID;
  var ss = SpreadsheetApp.openById(id);
  var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  var header = ['Salvo em', 'Paciente', 'Sexo', 'Idade', 'Data do exame', 'Grupo', 'Exame', 'Valor', 'Unidade', 'Referência usada', 'Nível', 'Encaminhar', 'Interpretação', 'Órgãos'];
  if (sh.getLastRow() === 0) sh.appendRow(header);
  var now = new Date();
  var data = rows.map(function (r) {
    return [now, r.paciente || '', r.sexo || '', r.idade || '', r.data || '', r.grupo || '', r.exame || '', r.valor == null ? '' : r.valor,
      r.unidade || '', r.referencia || '', r.nivel || '', r.encaminhar || '', r.interpretacao || '', r.orgaos || ''];
  });
  sh.getRange(sh.getLastRow() + 1, 1, data.length, header.length).setValues(data);
  return { ok: true, saved: data.length };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
