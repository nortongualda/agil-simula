// Ágil Simula · leitura de proforma/invoice escaneada pela Claude API.
// O navegador envia a imagem de UMA página; esta função confere o acesso ao
// Simula, confere o limite mensal de gasto, chama a IA, registra o consumo e
// devolve os itens da tabela e os dados do cabeçalho.
// A chave da Anthropic fica só no segredo ANTHROPIC_API_KEY (o mesmo do Confere).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

// US$ por milhão de tokens (entrada, saída)
const PRECOS: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.10, 0.50]
};
const custo = (m: string, e: number, s: number) => { const p = PRECOS[m] || PRECOS['claude-sonnet-5-5']; return (e * p[0] + s * p[1]) / 1e6; };

const NTXT = { type: ['string', 'null'] };
const FERRAMENTA = {
  name: 'registrar_pagina',
  description: 'Registra a transcrição fiel de uma página de proforma ou commercial invoice.',
  input_schema: {
    type: 'object',
    properties: {
      campos: {
        type: 'object',
        description: 'Dados do cabeçalho e do rodapé, como impressos. null se não aparecem na página.',
        properties: {
          numero: { ...NTXT, description: 'Número da proforma/invoice (PI No., Invoice No.).' },
          exportador: { ...NTXT, description: 'Nome da empresa vendedora/exportadora (só o nome).' },
          incoterm: { ...NTXT, description: 'Incoterm com o local, ex.: "FOB NINGBO".' },
          moeda: { ...NTXT, description: 'Moeda dos valores, ex.: USD, EUR, CNY.' },
          totalFatura: { ...NTXT, description: 'Valor total da fatura, como impresso.' },
          frete: NTXT
        }
      },
      itens: {
        type: 'array',
        description: 'Uma entrada por linha de item, na ordem do documento, sem pular nenhuma. Não inclua a linha de total.',
        items: {
          type: 'object',
          properties: { codigo: NTXT, descricao: NTXT, ncm: NTXT, qtd: NTXT, unidade: NTXT, preco: NTXT, total: NTXT, pesoLiq: NTXT },
          required: ['descricao', 'qtd']
        }
      },
      duvidas: {
        type: 'array',
        description: 'Cada valor que não está perfeitamente legível.',
        items: { type: 'object', properties: { item: NTXT, campo: { type: 'string' }, motivo: { type: 'string' } }, required: ['campo', 'motivo'] }
      }
    },
    required: ['campos', 'itens', 'duvidas']
  }
};

const INSTRUCOES = `Você transcreve proformas e commercial invoices de importação escaneadas ou fotografadas, para um estudo de custo de importação.

Regras:
1. Copie cada valor EXATAMENTE como impresso: mesmos dígitos e separadores ("1,234.50" continua "1,234.50"). Não arredonde, não converta, não corrija.
2. Nunca invente. Campo ausente = null. Valor ilegível ou ambíguo: registre a melhor leitura e inclua uma entrada em "duvidas".
3. Itens: uma entrada por linha da tabela, na ordem, sem pular nenhuma. Descrição em várias linhas vira um texto só. A linha de total não é item.
4. codigo = referência, modelo ou part no.; ncm = HS code/NCM se houver; qtd = quantidade; preco = preço unitário; total = valor total da linha; pesoLiq = peso líquido da linha (N.W.), se houver.
Responda sempre e somente chamando a ferramenta registrar_pagina.`;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const chave = Deno.env.get('ANTHROPIC_API_KEY') || '';
  try {
    const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
    const { data: u } = await comoUsuario.auth.getUser();
    if (!u || !u.user) return json({ erro: 'Sessão inválida. Entre novamente.' }, 401);
    const { data: ok } = await comoUsuario.rpc('simula_usuario');
    if (!ok) return json({ erro: 'Sem acesso ao Ágil Simula.' }, 403);
    const email = String(u.user.email || '').toLowerCase();
    const admin = createClient(url, service, { auth: { persistSession: false } });

    const { data: cfgRow } = await admin.from('simula_config').select('valor').eq('chave', 'leitura_ia').maybeSingle();
    const cfg = Object.assign({ ativa: true, limite_mensal_usd: 5, modelo: 'claude-sonnet-5-5' }, (cfgRow && cfgRow.valor) || {});
    const { data: gasto, error: eGasto } = await admin.rpc('simula_ia_gasto_mes');
    const gastoMes = Number(gasto || 0);
    const body = await req.json().catch(() => ({}));
    if (body.acao === 'status') return json({ configurada: !!chave && !eGasto, ativa: !!cfg.ativa, limite: Number(cfg.limite_mensal_usd), gasto: gastoMes, modelo: cfg.modelo });
    // sem o controle de gasto no banco, nada de leitura paga
    if (eGasto) return json({ erro: 'Controle de gasto da leitura por IA indisponível no banco.', codigo: 'desligada' }, 503);
    if (!chave) return json({ erro: 'A leitura por IA ainda não foi configurada (falta a chave da API).', codigo: 'sem_chave' }, 503);
    if (!cfg.ativa) return json({ erro: 'A leitura por IA está desligada.', codigo: 'desligada' }, 503);
    const estimativa = Number(body.estimativa || 0.07);
    if (gastoMes + estimativa > Number(cfg.limite_mensal_usd)) return json({ erro: `Limite mensal da leitura por IA atingido (US$ ${gastoMes.toFixed(2)} de US$ ${Number(cfg.limite_mensal_usd).toFixed(2)}).`, codigo: 'limite', gasto: gastoMes }, 402);

    const imagem = String(body.imagem || '');
    const tipoImg = /^image\/(jpeg|png|webp)$/.test(body.tipo) ? body.tipo : 'image/jpeg';
    if (!imagem || imagem.length > 9_500_000) return json({ erro: 'Imagem da página ausente ou grande demais.' }, 400);
    const modelo = PRECOS[cfg.modelo] ? cfg.modelo : 'claude-sonnet-5-5';

    // mantém a conexão viva enquanto a IA trabalha (espaços antes do JSON final não atrapalham o JSON.parse)
    const enc = new TextEncoder();
    const corpo = new ReadableStream({
      async start(ctrl) {
        const pulso = setInterval(() => { try { ctrl.enqueue(enc.encode(' ')); } catch (_) { /* fechado */ } }, 8000);
        let resp: any = null, erro: string | null = null, codigo: string | null = null, tIn = 0, tOut = 0;
        try {
          const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
            body: JSON.stringify({
              model: modelo,
              max_tokens: 16000,
              system: INSTRUCOES,
              tools: [FERRAMENTA],
              tool_choice: { type: 'auto' },
              messages: [{
                role: 'user',
                content: [
                  { type: 'image', source: { type: 'base64', media_type: tipoImg, data: imagem } },
                  { type: 'text', text: `Arquivo: ${String(body.arquivo || '').slice(0, 200)} · página ${Number(body.pagina) || 1}.\nTranscreva esta página.` }
                ]
              }]
            })
          });
          const j = await r.json();
          if (!r.ok) { erro = (j && j.error && j.error.message) || `Erro ${r.status} da API`; if (r.status === 400 || r.status === 401 || r.status === 403) codigo = 'api'; }
          else {
            tIn = (j.usage && (j.usage.input_tokens + (j.usage.cache_read_input_tokens || 0) + (j.usage.cache_creation_input_tokens || 0))) || 0;
            tOut = (j.usage && j.usage.output_tokens) || 0;
            const uso = (j.content || []).find((c: any) => c.type === 'tool_use' && c.name === 'registrar_pagina');
            let pagina: any = uso ? uso.input : null;
            if (!pagina) {
              const t = (j.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
              const a = t.indexOf('{'), b = t.lastIndexOf('}');
              if (a >= 0 && b > a) { try { pagina = JSON.parse(t.slice(a, b + 1)); } catch (_) { pagina = null; } }
              if (pagina && !Array.isArray(pagina.itens)) pagina = null;
            }
            if (!pagina) erro = 'A IA não devolveu a transcrição.';
            else resp = { ok: true, pagina };
            if (j.stop_reason === 'max_tokens') erro = 'Página longa demais para uma leitura (resposta cortada).';
          }
        } catch (e) { erro = String((e && (e as Error).message) || e); }
        const c = custo(modelo, tIn, tOut);
        await admin.from('simula_ia_uso').insert({ usuario: email, arquivo: String(body.arquivo || '').slice(0, 300), pagina: Number(body.pagina) || null, modelo, tokens_entrada: tIn, tokens_saida: tOut, custo_usd: c, ok: !erro, erro });
        clearInterval(pulso);
        ctrl.enqueue(enc.encode(JSON.stringify(erro ? { erro, codigo, custo: c } : Object.assign(resp, { custo: c }))));
        ctrl.close();
      }
    });
    return new Response(corpo, { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (e) {
    return json({ erro: String((e && (e as Error).message) || e) }, 500);
  }
});
