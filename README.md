# Ágil Simula

Estudos de viabilidade de importação da Ágil Aduaneira: custos reais da operação (tributos, despesas locais e rateio por item), histórico de versões e exportação em PDF e Excel.

- Login e dados no Supabase (projeto agil-desk, tabelas `simula_acesso` e `simula_docs`).
- Cada estudo pertence ao login que o criou; usuários master veem todos.
- Alíquotas por NCM: preenchidas uma vez por NCM + benefício em "Dados da carga"; as últimas usadas ficam em `simula_ncm` (sem dado de cliente).
- Proformas em Excel/CSV são lidas no navegador (`js/planilha.js`).
- Antes de publicar: `python3 ferramentas/versao.py` (carimba a versão; as páginas abertas avisam que há versão nova).
