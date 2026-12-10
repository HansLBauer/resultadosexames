# Resultados de Exames 3D

Web app estático (GitHub Pages) que lê laudos de exames, como sangue, urina, fezes, imagem (USG, Doppler, RX, TC, RM, mamografia, densitometria, ecocardiograma) e ECG. Cada resultado aparece no órgão correspondente de um **boneco 3D**, colorido pela gravidade:

| Cor | Significado |
|---|---|
| 🟢 verde | normal |
| 🟡 amarelo-esverdeado → 🟠 laranja → 🔴 vermelho | alteração leve → moderada → importante (escala contínua) |
| 🟣 roxo | critério de **encaminhamento** a especialista |
| ⚪ cinza | informativo (sem faixa única, depende do contexto) |

## Funcionalidades

- **Upload** de PDF, foto (JPG/PNG) ou texto colado. As fotos passam por OCR em português (Tesseract.js) e o texto reconhecido abre numa **caixa de revisão** antes da interpretação.
- **Dados do paciente** (sexo, idade, peso, altura, IMC) preenchidos automaticamente a partir de “Sexo:”, “Idade:”, “Data de nascimento:” etc., e editáveis. O app avisa se os laudos tiverem nomes diferentes.
- **Boneco 3D** (Three.js, procedural):
  - Gire para ver frente, costas, lados, cima e baixo. Há zoom e opacidade da pele.
  - Passe o mouse ou o dedo sobre um órgão para ver as alterações. Com “👆 Explorar com o dedo”, arrastar sobre o boneco mostra os achados em vez de girar.
  - Toque num órgão para filtrar a lista.
- **Lista de resultados** por sistema, com valor, referência usada, nível, motivo do encaminhamento e tendência em relação ao exame anterior (com minigráfico). Passar sobre um item destaca o órgão no boneco.
- **Evolução**: tabela exame × data com cores e variação percentual. Exporta CSV ou grava na planilha Google (só quando você clica em **Salvar na planilha**).
- **Calculadora de insulina NPH/Regular** (SBD 2024-2025 + ADA Standards of Care 2025):
  - Início, titulação e intensificação, com alerta de “overbasalização”.
  - Ajuste dos outros antidiabéticos: metformina, glibenclamida, gliclazida, iSGLT2, semaglutida, tirzepatida, iDPP-4, pioglitazona.
  - Recebe HbA1c e TFG dos exames carregados.
- **Valores de referência baseados em diretrizes** (e não nos impressos pelos laboratórios): ADA 2026/SBD 2025, KDIGO 2024, SBC 2025/ESC, ATA, ACR (TI-RADS, BI-RADS, PI-RADS, O-RADS, Lung-RADS), Fleischner, Bosniak, ACG, OMS 2024, NICE, AASLD, entre outras. Cada exame mostra a fonte usada.
- **"Muito alterado" pela literatura**: cerca de 35 exames têm um limiar de gravidade de diretrizes e estudos (OMS 2024, ADA 2026, SBC 2025, KDIGO 2024, RCPath G158 2026, UK Kidney Association 2026, RCPA/AACB 2025, Spasovski 2014, Minisola 2015, ACG 2017, Atlanta 2012, Kost 1990, entre outros; tabela `MUITO_ALTERADO` em `js/refs.js`). Só além desse limiar o resultado fica vermelho, com uma linha "Muito alto/baixo: limiar · Fonte"; antes dele, no máximo laranja.
- Cálculos automáticos: TFG (CKD-EPI 2021, sem raça), não-HDL, HOMA-IR, saturação de transferrina e diferencial absoluto a partir do percentual.

## Modos de leitura (escolha em ⚙︎ Configurações)

1. **Local**: tudo roda no navegador e nada é enviado. Usa um leitor por regras e um catálogo de cerca de 150 analitos e achados de imagem/ECG.
2. **IA – chave Claude no navegador**: o laudo vai direto para a API da Anthropic. A chave fica salva só no `localStorage` deste navegador. Modelo automático, o mais barato sem perder a leitura: o texto do PDF digital vai ao **Claude Haiku 5.5** (menos de 1 centavo de dólar por laudo); foto ou PDF escaneado vão como imagem ao **Claude Sonnet 5.5** (alguns centavos); se o Haiku recusar ou não achar resultados, o Sonnet lê de novo. O custo de cada laudo, pelos tokens que a API cobrou, aparece na lista de exames, com a soma. Por padrão o app remove nome, CPF e documentos do texto antes do envio (nas imagens isso não é possível) e mescla o resultado com a leitura local. Exames conhecidos são sempre reclassificados pelas faixas do app.
3. **IA – Apps Script**: o mesmo, mas a chave fica guardada no seu Google Apps Script (`apps-script/Code.gs`), e o navegador só conhece a URL e um token.

Os três modos estão disponíveis para comparação, e um ou dois podem ser removidos depois.

## Privacidade

- Os exames **não são armazenados**: ficam na memória da página e somem ao fechar.
- A planilha só recebe dados quando você clica em **Salvar na planilha** e confirma.
- Nenhum dado de paciente faz parte do código-fonte.

## Publicar no GitHub Pages

1. No repositório: **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
2. Escolha o branch (ex.: `main`) e a pasta `/ (root)`, depois clique em **Save**.
3. Em cerca de 1 minuto o app fica disponível em `https://<usuário>.github.io/<repositório>/`.

Não há etapa de build: as bibliotecas (Three.js 0.170, pdf.js 4.10) estão em `vendor/`. Só o OCR (Tesseract.js) é baixado de um CDN na primeira foto. Para testar localmente, rode `python3 -m http.server` na pasta e abra `http://localhost:8000`.

## Configurar o Apps Script (opcional)

1. Abra a planilha → **Extensões → Apps Script** e cole o conteúdo de `apps-script/Code.gs`.
2. Em **Configurações do projeto → Propriedades do script**, crie:
   - `APP_TOKEN`: uma senha longa (obrigatória).
   - `ANTHROPIC_API_KEY`: só se for usar o modo IA via Apps Script.
   - `SPREADSHEET_ID`: opcional; o padrão está no código.
3. **Implantar → Nova implantação → App da Web**, com “Executar como: Eu” e “Quem pode acessar: Qualquer pessoa”. Autorize o acesso.
4. No app, em ⚙︎ Configurações, informe a URL `/exec` e o token. Depois clique em **Testar conexão**.

Ao mudar o código, gere uma **nova versão** da implantação (Gerenciar implantações → editar → Nova versão).

## Estrutura

```
index.html          interface
css/style.css       estilos (responsivo: computador, tablet, celular)
js/app.js           orquestração da interface
js/parser.js        PDF→texto, OCR, metadados e leitura de laudos laboratoriais
js/imaging.js       regras de laudos de imagem e ECG (TI-RADS, BI-RADS, etc.)
js/refs.js          catálogo de exames, faixas de referência e critérios de encaminhamento
js/engine.js        gravidade, cores, encaminhamento e cálculos derivados
js/body3d.js        boneco 3D procedural
js/insulin.js       calculadora de insulina NPH/Regular
js/ai.js            integração opcional com Claude / Apps Script
apps-script/Code.gs backend opcional (IA + planilha)
```

> **Aviso:** ferramenta de apoio à decisão clínica. Não substitui o julgamento médico. Sempre confira os valores com o laudo original.
