/* Ágil Simula: leitura de proforma em PDF ou imagem, no mesmo esquema do Ágil Confere.
   PDF com texto: o pdf.js lê as palavras e as posições no navegador (sem custo) e a
   tabela é montada como uma planilha, que segue para o mesmo leitor do Excel.
   PDF escaneado ou foto: a imagem da página vai para a IA pela função simula-leitura,
   com limite de gasto mensal definido pelo master. */
(function () {
  'use strict';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const MIN_CARACTERES = 40;          // abaixo disso a página é tratada como escaneada
  const ESTIMATIVA_PAGINA = 0.07;     // US$ por página (Sonnet)
  const P = () => window.__planilhaInterna;

  /* ---------------- pdf.js (carregado só quando precisa) ---------------- */
  let libP = null;
  function pdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!libP) libP = new Promise((ok, erro) => {
      const s = document.createElement('script'); s.src = PDFJS;
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER; ok(window.pdfjsLib); };
      s.onerror = () => { libP = null; erro(new Error('Não foi possível carregar o leitor de PDF. Confira a internet e tente de novo.')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  /* ---------------- IA (função simula-leitura no Supabase) ---------------- */
  async function chamarIA(corpo) {
    const sb = window.SB;
    if (!sb) throw new Error('Sem conexão com o servidor.');
    const { data: s } = await sb.auth.getSession();
    const token = s && s.session ? s.session.access_token : '';
    const r = await fetch(`${window.AGIL_CONFIG.url}/functions/v1/simula-leitura`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: window.AGIL_CONFIG.key },
      body: JSON.stringify(corpo)
    });
    const txt = await r.text();
    let j = null;
    try { j = JSON.parse(txt); } catch (e) { throw new Error(`Resposta inválida do servidor (${r.status}).`); }
    if (!r.ok || j.erro) { const e = new Error(j.erro || `Erro ${r.status}`); e.codigo = j.codigo; throw e; }
    return j;
  }
  async function statusIA() {
    try { return await chamarIA({ acao: 'status' }); } catch (e) { return { configurada: false, ativa: false, erro: e.message }; }
  }
  const iaDisponivel = st => !!(st && st.configurada && st.ativa && st.gasto + ESTIMATIVA_PAGINA <= st.limite);
  function motivoSemIA(st) {
    if (!st || !st.configurada) return 'a leitura por IA ainda não está configurada no servidor';
    if (!st.ativa) return 'a leitura por IA está desligada no painel de usuários';
    return `o limite mensal da leitura por IA foi atingido (US$ ${Number(st.gasto).toFixed(2).replace('.', ',')} de US$ ${Number(st.limite).toFixed(2).replace('.', ',')})`;
  }
  // imagem no maior tamanho que a IA aproveita sem reduzir (lado maior até 2.576 px)
  function imagemDoCanvas(cv) {
    const w = cv.width, h = cv.height;
    let s = Math.sqrt(4600 * 784 / (w * h));
    s = Math.min(s, 2576 / Math.max(w, h), 1);
    const o = document.createElement('canvas');
    o.width = Math.round(w * s); o.height = Math.round(h * s);
    const ctx = o.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, o.width, o.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cv, 0, 0, o.width, o.height);
    const url = o.toDataURL('image/jpeg', 0.9);
    o.width = o.height = 0;
    return url.slice(url.indexOf(',') + 1);
  }
  async function lerPaginaIA(imagem, arquivo, pagina) {
    let ultimo;
    for (let t = 0; t < 2; t++) {
      try { return await chamarIA({ imagem, tipo: 'image/jpeg', arquivo, pagina, estimativa: ESTIMATIVA_PAGINA }); }
      catch (e) { ultimo = e; if (['limite', 'sem_chave', 'desligada', 'api'].includes(e.codigo)) throw e; }
    }
    throw ultimo;
  }

  /* ---------------- PDF com texto: linhas e colunas pela posição ---------------- */
  function linhasDaPagina(tc, vp) {
    const itens = tc.items.filter(i => i.str && i.str.trim()).map(i => {
      const x = i.transform[4], y = vp.height - i.transform[5], h = Math.abs(i.transform[3]) || i.height || 8;
      return { s: i.str, x0: x, x1: x + (i.width || i.str.length * h * 0.5), y, h };
    });
    const larg = itens.filter(i => i.s.length >= 3 && i.x1 > i.x0).map(i => (i.x1 - i.x0) / i.s.length).sort((a, b) => a - b);
    const cw = larg.length ? larg[Math.floor(larg.length / 2)] : 4;
    itens.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const linhas = [];
    itens.forEach(i => {
      const l = linhas.find(l => Math.abs(l.y - i.y) <= Math.max(2, Math.min(l.h, i.h) * 0.45));
      if (l) l.it.push(i); else linhas.push({ y: i.y, h: i.h, it: [i] });
    });
    linhas.sort((a, b) => a.y - b.y);
    return linhas.map(l => {
      l.it.sort((a, b) => a.x0 - b.x0);
      const cel = [];
      l.it.forEach(i => {
        const ult = cel[cel.length - 1];
        if (ult && i.x0 - ult.x1 < cw * 1.3) { ult.t += (i.x0 - ult.x1 > cw * 0.2 && !/\s$/.test(ult.t) ? ' ' : '') + i.s; ult.x1 = Math.max(ult.x1, i.x1); }
        else cel.push({ t: i.s, x0: i.x0, x1: i.x1 });
      });
      cel.forEach(c => { c.t = c.t.replace(/\s+/g, ' ').trim(); });
      return { y: l.y, cel: cel.filter(c => c.t) };
    }).filter(l => l.cel.length);
  }
  const numerico = t => /^[\s$€¥R]*-?[\d.,]+\s*(%|kg|kgs|pcs|pc|un|set|sets|m|m2|m3)?$/i.test(String(t || '').trim());

  // acha a linha de títulos e devolve as linhas como uma planilha (lista de listas)
  function gradeDoTexto(linhas) {
    const { classificar } = P();
    const PRINC = ['desc', 'qtd', 'unit', 'total', 'ref', 'ncm', 'peso'];
    const avaliar = cels => {
      const vistos = new Set();
      cels.forEach(c => { const k = classificar(c.t); if (k) vistos.add(k); });
      const ok = (vistos.has('qtd') || vistos.has('total') || vistos.has('unit')) && (vistos.has('desc') || vistos.has('ref'));
      return ok ? PRINC.filter(k => vistos.has(k)).length : 0;
    };
    let melhor = null;
    linhas.forEach((l, i) => {
      let cels = l.cel, pontos = avaliar(cels), duas = false;
      // títulos em duas linhas ("Unit price" em cima de "(USD)"): junta células que se sobrepõem
      const prox = linhas[i + 1];
      if (prox && Math.abs(prox.y - l.y) < 30 && !prox.cel.some(c => numerico(c.t))) {
        const junt = l.cel.map(c => ({ ...c }));
        prox.cel.forEach(c => {
          const alvo = junt.find(j => Math.min(j.x1, c.x1) - Math.max(j.x0, c.x0) > 0);
          if (alvo) { alvo.t += ' ' + c.t; alvo.x0 = Math.min(alvo.x0, c.x0); alvo.x1 = Math.max(alvo.x1, c.x1); } else junt.push({ ...c });
        });
        const p2 = avaliar(junt);
        if (p2 && p2 >= pontos) { cels = junt.sort((a, b) => a.x0 - b.x0); pontos = p2; duas = true; }
      }
      if (pontos && (!melhor || pontos > melhor.pontos)) melhor = { cels, pontos, linha: i, duas };
    });
    if (!melhor) return null;
    // todas as colunas do título entram (as sem nome conhecido separam o que não interessa, ex.: observações)
    const cols = melhor.cels.map(c => ({ t: c.t, k: classificar(c.t), x0: c.x0, x1: c.x1 }));
    const centro = c => (c.x0 + c.x1) / 2;
    const colDe = c => {
      // célula que encosta em uma coluna vai para ela; senão, para a de centro mais próximo
      let melhorJ = -1, sobre = 0;
      cols.forEach((k, j) => { const o = Math.min(k.x1, c.x1) - Math.max(k.x0, c.x0); if (o > sobre) { sobre = o; melhorJ = j; } });
      if (melhorJ >= 0) return melhorJ;
      let d = Infinity; cols.forEach((k, j) => { const dd = Math.abs(centro(k) - centro(c)); if (dd < d) { d = dd; melhorJ = j; } });
      return melhorJ;
    };
    const iDesc = cols.findIndex(c => c.k === 'desc' && !/^items?$/i.test(c.t.trim()));
    const iDescF = iDesc >= 0 ? iDesc : cols.findIndex(c => c.k === 'desc');
    const iRef = cols.findIndex(c => c.k === 'ref');
    const numCols = cols.map((c, j) => ['qtd', 'unit', 'total', 'peso'].includes(c.k) ? j : -1).filter(j => j >= 0);
    const grade = [];
    linhas.slice(0, melhor.linha).forEach(l => grade.push([l.cel.map(c => c.t).join('  ')]));
    grade.push(cols.map(c => c.t));
    const corpo = [];
    for (const l of linhas.slice(melhor.linha + (melhor.duas ? 2 : 1))) {
      const row = cols.map(() => '');
      l.cel.forEach(c => { const j = colDe(c); row[j] = row[j] ? row[j] + ' ' + c.t : c.t; });
      const temNumero = numCols.some(j => row[j] && numerico(row[j]));
      const ehTotal = /\b(total|subtotal|sub-total|say\b)/i.test(row.join(' '));
      corpo.push({ y: l.y, h: Math.max(...l.cel.map(() => 10)), row, temNumero, ehTotal, texto: !temNumero && !ehTotal && iDescF >= 0 && !!row[iDescF] });
    }
    // descrição em várias linhas (acima, no meio ou abaixo dos números) vai para o item mais próximo
    const itens = corpo.filter(e => e.temNumero && !e.ehTotal);
    const partes = new Map(itens.map(e => [e, [{ y: e.y, t: iDescF >= 0 ? e.row[iDescF] : '' }]]));
    corpo.filter(e => e.texto).forEach(e => {
      let alvo = null, d = Infinity;
      itens.forEach(it => {
        const dd = Math.abs(it.y - e.y);
        const barrado = corpo.some(x => x.ehTotal && Math.min(it.y, e.y) < x.y && x.y < Math.max(it.y, e.y));
        if (!barrado && dd < d) { d = dd; alvo = it; }
      });
      if (alvo && d <= 60) {
        partes.get(alvo).push({ y: e.y, t: e.row[iDescF] });
        if (iRef >= 0 && e.row[iRef] && !alvo.row[iRef]) alvo.row[iRef] = e.row[iRef];
        e.usada = true;
      }
    });
    partes.forEach((ps, it) => { if (iDescF >= 0) it.row[iDescF] = ps.filter(p => p.t).sort((a, b) => a.y - b.y).map(p => p.t).join(' ').replace(/\s+/g, ' ').trim(); });
    corpo.forEach(e => { if (!e.usada) grade.push(e.row); });
    return { grade, cabecalho: linhas.slice(0, melhor.linha) };
  }

  // número da fatura e exportador pelo desenho da página: valor ao lado ou logo abaixo do rótulo
  function camposDoCabecalho(linhas) {
    const out = {};
    const ROT = /(invoice|proforma|p\.?\s?i\.?|fatura|contract)\s*(no\.?|n[ºo°]\.?|number|#)\s*[:：]?/i;
    for (let i = 0; i < linhas.length && !out.fatura; i++) {
      for (const c of linhas[i].cel) {
        const m = ROT.exec(c.t); if (!m) continue;
        const resto = c.t.slice(m.index + m[0].length).replace(/^[\s:：.#]+/, '').trim();
        if (/^[A-Z0-9][A-Z0-9\-\/_.]{2,}/i.test(resto)) { out.fatura = resto.split(/\s{2,}|\s(?=date)/i)[0].trim(); break; }
        const prox = linhas.slice(i + 1, i + 3).flatMap(l => l.cel).find(v => Math.min(v.x1, c.x1 + 40) - Math.max(v.x0, c.x0 - 40) > 0 && /^[A-Z0-9][A-Z0-9\-\/_.]{2,}$/i.test(v.t.split(' ')[0]) && /\d/.test(v.t));
        if (prox) { out.fatura = prox.t.split(' ')[0]; break; }
      }
    }
    const EMP = /\b(co\.?,?\s*ltd|co\.?,?\s*limited|limited|ltd\.?|company|inc\.?|gmbh|s\.?\s?a\.?|corp\.?|corporation|llc|ltda)\b/i;
    const comprador = /(buyer|consignee|importer|bill\s*to|sold\s*to|^to\s*:|comprador|importador|cliente)/i;
    for (const l of linhas.slice(0, 12)) {
      const c = l.cel.find(x => EMP.test(x.t) && !comprador.test(x.t) && x.t.length < 90);
      if (c && !comprador.test(l.cel.map(x => x.t).join(' '))) { out.exportador = c.t.replace(/^(seller|exporter|shipper|vendedor|exportador)\s*[:：]?\s*/i, '').split(/[\u2E80-\u9FFF\uFF00-\uFFEF（]/)[0].trim(); break; }
    }
    return out;
  }

  /* ---------------- leitura completa ---------------- */
  async function lerDocumentoLocal(arquivo, progresso) {
    progresso = progresso || (() => {});
    const P0 = P();
    const ehImagem = /\.(png|jpe?g|webp)$/i.test(arquivo.name) || /^image\//.test(arquivo.type);
    const saida = { fatura: '', exportador: '', moeda: '', incoterm: '', total_fatura: 0, itens: [], avisos: [], ia: { paginas: 0, custo: 0 }, modo: '' };
    const filaIA = [];
    let linhasTexto = [], paginasTexto = 0, total = 1;

    if (ehImagem) {
      const bmp = await createImageBitmap(arquivo);
      const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
      cv.getContext('2d').drawImage(bmp, 0, 0);
      filaIA.push({ numero: 1, imagem: imagemDoCanvas(cv) }); cv.width = cv.height = 0;
    } else {
      progresso('Abrindo o PDF...');
      const lib = await pdfjs();
      let doc;
      try { doc = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false }).promise; }
      catch (e) {
        if (e && e.name === 'PasswordException') throw new Error('O PDF está protegido por senha. Peça ao fornecedor uma versão sem senha.');
        throw new Error('Não consegui abrir o PDF.');
      }
      total = Math.min(doc.numPages, 30);
      if (doc.numPages > 30) saida.avisos.push(`PDF com ${doc.numPages} páginas: li as 30 primeiras.`);
      for (let n = 1; n <= total; n++) {
        progresso(`Lendo a página ${n} de ${total}...`);
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        const chars = tc.items.reduce((s, i) => s + String(i.str || '').replace(/\s/g, '').length, 0);
        if (chars >= MIN_CARACTERES) { linhasTexto = linhasTexto.concat(linhasDaPagina(tc, vp).map(l => ({ ...l, y: l.y + n * 10000 }))); paginasTexto++; }
        else {
          const esc = Math.min(4, 2600 / Math.max(vp.width, vp.height));
          const cv = document.createElement('canvas'); cv.width = Math.round(vp.width * esc); cv.height = Math.round(vp.height * esc);
          await page.render({ canvasContext: cv.getContext('2d'), viewport: page.getViewport({ scale: esc }) }).promise;
          filaIA.push({ numero: n, imagem: imagemDoCanvas(cv) }); cv.width = cv.height = 0;
        }
        page.cleanup();
      }
    }

    // páginas com texto: tabela montada como planilha e lida pelo mesmo leitor do Excel
    if (linhasTexto.length) {
      const g = gradeDoTexto(linhasTexto);
      if (g) {
        const r = P0.lerLinhas(g.grade);
        const cab = camposDoCabecalho(g.cabecalho.length ? g.cabecalho : linhasTexto.slice(0, 15));
        if (r) Object.assign(saida, { fatura: cab.fatura || r.fatura, exportador: cab.exportador || r.exportador, moeda: r.moeda, incoterm: r.incoterm, total_fatura: r.total_fatura, itens: r.itens });
      }
      saida.modo = 'texto';
    }

    // páginas escaneadas ou foto: IA, se estiver liberada
    if (filaIA.length) {
      const st = await statusIA();
      if (!iaDisponivel(st)) {
        saida.avisos.push(`${ehImagem ? 'A foto não foi lida' : filaIA.length === 1 ? `A página ${filaIA[0].numero} do PDF é escaneada e não foi lida` : `${filaIA.length} páginas do PDF são escaneadas e não foram lidas`}: ${motivoSemIA(st)}. Digite esses itens na tabela.`);
      } else {
        for (const pg of filaIA) {
          progresso(`Leitura por IA da página ${pg.numero}${ehImagem ? '' : ' de ' + total}...`);
          try {
            const r = await lerPaginaIA(pg.imagem, arquivo.name, pg.numero);
            saida.ia.paginas++; saida.ia.custo += r.custo || 0;
            const c = (r.pagina && r.pagina.campos) || {};
            if (!saida.fatura && c.numero) saida.fatura = String(c.numero);
            if (!saida.exportador && c.exportador) saida.exportador = String(c.exportador);
            if (!saida.moeda && c.moeda) saida.moeda = /RMB/i.test(c.moeda) ? 'CNY' : String(c.moeda).replace(/US\$/i, 'USD').trim().slice(0, 3).toUpperCase();
            if (!saida.incoterm && c.incoterm) { const m = /\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/i.exec(c.incoterm); if (m) saida.incoterm = m[1].toUpperCase(); }
            if (!saida.total_fatura && c.totalFatura) saida.total_fatura = P0.numero(c.totalFatura);
            ((r.pagina && r.pagina.itens) || []).forEach(x => saida.itens.push({
              ref: x.codigo || '', desc: x.descricao || '', ncm: String(x.ncm || '').replace(/[^\d.]/g, ''),
              qtd: P0.numero(x.qtd), unit: P0.numero(x.preco), total: P0.numero(x.total), peso: P0.numero(x.pesoLiq)
            }));
            const d = (r.pagina && r.pagina.duvidas) || [];
            if (d.length) saida.avisos.push(`Página ${pg.numero}: ${d.length} valor(es) com leitura duvidosa (${d.slice(0, 3).map(x => [x.item && 'item ' + x.item, x.campo].filter(Boolean).join(' ')).join('; ')}${d.length > 3 ? '...' : ''}). Confira no documento.`);
          } catch (e) {
            saida.avisos.push(`Página ${pg.numero}: ${e.message}`);
            if (['limite', 'sem_chave', 'desligada', 'api'].includes(e.codigo)) break;
          }
        }
        saida.modo = saida.modo ? 'misto' : 'ia';
      }
    }
    if (!saida.itens.length && paginasTexto && !filaIA.length) saida.avisos.push('Não encontrei a linha de títulos das colunas (descrição, quantidade, valor) no PDF. Confira o documento ou digite os itens.');
    return saida;
  }

  window.lerDocumentoLocal = lerDocumentoLocal;
  window.SimulaIA = { status: statusIA, disponivel: iaDisponivel, ESTIMATIVA_PAGINA };
  window.__leitorPdfInterno = { linhasDaPagina, gradeDoTexto, camposDoCabecalho, numerico };
})();
