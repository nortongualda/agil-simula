/* Ágil Simula: painel de usuários (somente master), no padrão do Ágil Confere.
   Criar login com senha provisória e redefinir senha passam pela função
   simula-usuarios no Supabase; papel e ativo são gravados direto na tabela
   simula_acesso (as regras do banco só deixam master alterar). */
(function () {
  if (!window.agilPronto) return;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = `
  #usrPainel{position:fixed;inset:0;z-index:60;background:rgba(12,43,68,.55);display:flex;align-items:flex-start;justify-content:center;padding:28px 16px;overflow:auto}
  #usrPainel .cx{background:var(--surface,#fff);color:var(--ink,#0C2B44);border-radius:12px;width:min(980px,100%);padding:22px 24px;box-shadow:0 18px 50px rgba(6,24,42,.35);position:relative}
  #usrPainel h2{margin:0 0 4px;font-size:21px}
  #usrPainel .sub{color:var(--muted,#6a7886);font-size:13.5px;margin:0 0 16px}
  #usrPainel .fechar{position:absolute;right:14px;top:10px;border:0;background:none;font-size:26px;color:var(--muted,#6a7886);padding:2px 8px;cursor:pointer}
  #usrPainel .bloco{border:1px solid var(--line,#dde3ea);border-radius:10px;padding:14px 16px;margin-bottom:14px}
  #usrPainel h3{margin:0 0 10px;font-size:15px}
  #usrPainel .linha{display:grid;grid-template-columns:1.2fr 1.5fr 140px 1fr;gap:10px}
  #usrPainel label.f{display:flex;flex-direction:column;gap:4px;min-width:0}
  #usrPainel label.f>span{font-size:11.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted,#6a7886);font-weight:700}
  #usrPainel .acoes{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}
  #usrPainel .dica{font-size:12.5px;color:var(--muted,#6a7886)}
  #usrPainel table{width:100%;border-collapse:collapse;font-size:14px}
  #usrPainel th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted,#6a7886);text-align:left;padding:8px;border-bottom:2px solid var(--line,#dde3ea);white-space:nowrap}
  #usrPainel td{padding:8px;border-bottom:1px solid var(--line,#dde3ea);vertical-align:middle}
  #usrPainel td select{width:auto;min-width:110px}
  #usrPainel td.dt{white-space:nowrap;color:var(--muted,#6a7886);font-size:13px}
  #usrPainel tr.off td{opacity:.55}
  #usrPainel .tbl{overflow-x:auto}
  #usrPainel .sen{display:flex;gap:8px;align-items:center;margin-top:10px}
  @media (max-width:760px){#usrPainel .linha{grid-template-columns:1fr}}`;
  let EU = null, LISTA = [];

  const chamar = async corpo => {
    const { data, error } = await window.SB.functions.invoke('simula-usuarios', { body: corpo });
    if (error) { let m = error.message; try { const j = await error.context.json(); m = j.erro || m; } catch (x) { /* sem corpo */ } throw new Error(m); }
    if (data && data.erro) throw new Error(data.erro);
    return data;
  };
  const aviso = (t, erro) => {
    document.querySelectorAll('.toast').forEach(x => x.remove());
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
    if (erro) d.style.background = '#c0392b';
    document.body.appendChild(d); setTimeout(() => d.remove(), erro ? 6000 : 3500);
  };
  const quando = v => v ? new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Nunca entrou';

  async function carregar() {
    const sb = window.SB;
    const [{ data: a, error: e1 }, { data: u }] = await Promise.all([
      sb.from('simula_acesso').select('email,nome,papel,ativo').order('nome'),
      sb.rpc('simula_ultimos_acessos')
    ]);
    if (e1) throw new Error(e1.message);
    const ult = {}; (u || []).forEach(x => { ult[String(x.email).toLowerCase()] = x; });
    LISTA = (a || []).map(x => ({ ...x, ultimo: ult[String(x.email).toLowerCase()] && ult[String(x.email).toLowerCase()].ultimo_acesso, temLogin: !!(ult[String(x.email).toLowerCase()] && ult[String(x.email).toLowerCase()].tem_login) }));
  }

  function pintar() {
    const el = $('#usrPainel .lista'); if (!el) return;
    el.innerHTML = `<table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Ativo</th><th>Último acesso</th><th></th></tr></thead><tbody>${LISTA.map(u => `<tr data-u="${esc(u.email)}" class="${u.ativo ? '' : 'off'}">
      <td><b>${esc(u.nome || '')}</b></td><td>${esc(u.email)}</td>
      <td><select data-k="papel" aria-label="Papel de ${esc(u.email)}"><option value="equipe" ${u.papel === 'equipe' ? 'selected' : ''}>Equipe</option><option value="master" ${u.papel === 'master' ? 'selected' : ''}>Master</option></select></td>
      <td><input type="checkbox" data-k="ativo" ${u.ativo ? 'checked' : ''} aria-label="Acesso ativo de ${esc(u.email)}"></td>
      <td class="dt">${u.temLogin ? esc(quando(u.ultimo)) : 'Sem login'}</td>
      <td><button class="link" data-sen="${esc(u.email)}">Redefinir senha</button></td></tr>`).join('')}</tbody></table>`;
  }

  async function abrir() {
    let p = $('#usrPainel');
    if (!p) {
      p = document.createElement('div'); p.id = 'usrPainel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Usuários e acessos');
      p.innerHTML = `<div class="cx"><button class="fechar" aria-label="Fechar">×</button>
        <h2>Usuários e acessos</h2>
        <p class="sub">Master vê e edita todos os estudos. Equipe vê só os estudos feitos com o próprio login. Quem já usa o Ágil Desk ou o Ágil Confere mantém o mesmo login e senha.</p>
        <div class="bloco"><h3>Adicionar usuário</h3>
          <div class="linha">
            <label class="f"><span>Nome</span><input id="uNo" placeholder="Nome da pessoa"></label>
            <label class="f"><span>E-mail</span><input id="uEm" type="email" placeholder="nome@agiladuaneira.com.br"></label>
            <label class="f"><span>Papel</span><select id="uPa"><option value="equipe">Equipe</option><option value="master">Master</option></select></label>
            <label class="f"><span>Senha provisória</span><input id="uSe" placeholder="mín. 8 caracteres" autocomplete="off"></label>
          </div>
          <div class="acoes"><button class="primary" id="uAdd">Liberar acesso</button><span class="dica">A pessoa troca a senha no primeiro acesso. Se o e-mail já tiver login em outro sistema da Ágil, a senha dele não muda.</span></div>
        </div>
        <div class="bloco"><h3>Usuários</h3><div class="tbl lista"><p class="dica">Carregando…</p></div><div class="sen" id="uSenBox" hidden></div></div>
        <div class="bloco" id="iaBloco"><h3>Leitura por IA de proforma escaneada</h3><p class="dica">Carregando…</p></div>
      </div>`;
      document.body.appendChild(p);
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      p.addEventListener('click', e => { if (e.target === p || e.target.closest('.fechar')) fechar(); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !p.hidden) fechar(); });
      $('#uAdd').onclick = async () => {
        const b = $('#uAdd'); b.disabled = true;
        try {
          const r = await chamar({ acao: 'criar', nome: $('#uNo').value.trim(), email: $('#uEm').value.trim(), papel: $('#uPa').value, senha: $('#uSe').value });
          aviso(r.contaExistente ? 'Acesso liberado. O login já existia, então a senha não mudou.' : 'Usuário criado. Passe a senha provisória para a pessoa.');
          ['#uNo', '#uEm', '#uSe'].forEach(s => { $(s).value = ''; });
          await carregar(); pintar();
        } catch (er) { aviso(er.message, true); } finally { b.disabled = false; }
      };
      p.addEventListener('change', async e => {
        const tr = e.target.closest('tr[data-u]'); const k = e.target.dataset.k; if (!tr || !k) return;
        const v = k === 'ativo' ? e.target.checked : e.target.value;
        if (tr.dataset.u === EU.email && ((k === 'ativo' && !v) || (k === 'papel' && v !== 'master'))) {
          aviso('Você não pode remover o seu próprio acesso master.', true);
          if (k === 'ativo') e.target.checked = true; else e.target.value = 'master'; return;
        }
        const { error } = await window.SB.from('simula_acesso').update({ [k]: v }).eq('email', tr.dataset.u);
        if (error) { aviso(error.message, true); await carregar(); pintar(); return; }
        const u = LISTA.find(x => x.email === tr.dataset.u); if (u) u[k] = v;
        tr.classList.toggle('off', k === 'ativo' ? !v : !(u && u.ativo));
        aviso(k === 'ativo' ? (v ? 'Acesso reativado.' : 'Acesso desativado. A pessoa não entra mais no Simula.') : 'Papel atualizado.');
      });
      p.addEventListener('click', e => {
        const b = e.target.closest('[data-sen]'); if (!b) return;
        const box = $('#uSenBox'); box.hidden = false;
        box.innerHTML = `<span>Nova senha provisória para <b>${esc(b.dataset.sen)}</b>:</span><input id="nsP" placeholder="mín. 8 caracteres" autocomplete="off" style="max-width:200px"><button class="primary" id="nsOk">Redefinir</button><button id="nsNao">Cancelar</button>`;
        $('#nsP').focus();
        $('#nsNao').onclick = () => { box.hidden = true; box.innerHTML = ''; };
        $('#nsOk').onclick = async () => {
          try { await chamar({ acao: 'redefinir', email: b.dataset.sen, senha: $('#nsP').value }); aviso('Senha redefinida. A pessoa troca no próximo acesso.'); box.hidden = true; box.innerHTML = ''; }
          catch (er) { aviso(er.message, true); }
        };
      });
    }
    p.hidden = false;
    try { await carregar(); pintar(); } catch (er) { $('#usrPainel .lista').innerHTML = `<p class="dica">${esc(er.message)}</p>`; }
    cartaoIA();
  }

  async function cartaoIA() {
    const el = $('#iaBloco'); if (!el) return;
    const sb = window.SB;
    const st = window.SimulaIA ? await window.SimulaIA.status() : {};
    const ini = new Date(); ini.setDate(1); ini.setHours(0, 0, 0, 0);
    const [{ data: c }, { data: usos, error: eU }] = await Promise.all([
      sb.from('simula_config').select('valor').eq('chave', 'leitura_ia').maybeSingle(),
      sb.from('simula_ia_uso').select('criado_em,usuario,arquivo,pagina,custo_usd,ok,erro').gte('criado_em', ini.toISOString()).order('criado_em', { ascending: false }).limit(200)
    ]);
    if (eU) { el.innerHTML = '<h3>Leitura por IA de proforma escaneada</h3><p class="dica">Não foi possível carregar o controle de gasto.</p>'; return; }
    const cfg = Object.assign({ ativa: true, limite_mensal_usd: 5, modelo: 'claude-sonnet-5-5' }, (c && c.valor) || {});
    const gasto = (usos || []).reduce((a, u) => a + Number(u.custo_usd || 0), 0), pags = (usos || []).filter(u => u.ok).length;
    const pct = cfg.limite_mensal_usd ? Math.min(100, gasto / cfg.limite_mensal_usd * 100) : 0;
    el.innerHTML = `<h3>Leitura por IA de proforma escaneada</h3>
      <p class="dica">PDF com texto e planilha são lidos de graça no navegador. Só a página escaneada ou a foto vai para a IA (Claude, da Anthropic). Custo médio: cerca de US$ 0,05 por página com o modelo Sonnet. Ao atingir o limite, a pessoa digita os itens até o mês virar ou o limite subir.</p>
      <p class="dica" style="margin-top:6px">${st.configurada ? '✓ Chave da API configurada no servidor (a mesma do Ágil Confere).' : '⚠ A chave da API da Anthropic não está configurada no servidor. Enquanto isso, documento escaneado precisa ser digitado.'}</p>
      <div class="linha" style="margin-top:10px">
        <label class="f"><span>Leitura por IA</span><select id="iaAt"><option value="1" ${cfg.ativa ? 'selected' : ''}>Ligada</option><option value="0" ${cfg.ativa ? '' : 'selected'}>Desligada</option></select></label>
        <label class="f"><span>Limite por mês (US$)</span><input id="iaLim" type="number" min="0" step="1" value="${esc(cfg.limite_mensal_usd)}"></label>
        <label class="f"><span>Modelo</span><select id="iaMod"><option value="claude-sonnet-5-5" ${cfg.modelo === 'claude-sonnet-5-5' ? 'selected' : ''}>Sonnet 5.5 (recomendado)</option><option value="claude-haiku-5-5" ${cfg.modelo === 'claude-haiku-5-5' ? 'selected' : ''}>Haiku 5.5 (mais barato, menos preciso)</option></select></label>
        <label class="f"><span>&nbsp;</span><button class="primary" id="iaSalvar">Salvar</button></label>
      </div>
      <div style="margin-top:12px"><b>Este mês:</b> US$ ${gasto.toFixed(2).replace('.', ',')} de US$ ${Number(cfg.limite_mensal_usd).toFixed(2).replace('.', ',')} · ${pags} página(s) lida(s)
        <div style="height:8px;background:var(--line,#dde3ea);border-radius:4px;margin-top:5px"><div style="height:8px;width:${pct}%;background:${pct > 85 ? '#c0392b' : 'var(--ok,#22703a)'};border-radius:4px"></div></div></div>
      ${(usos || []).length ? `<details style="margin-top:10px"><summary class="dica">Últimas leituras</summary><div class="tbl"><table><thead><tr><th>Quando</th><th>Usuário</th><th>Arquivo</th><th>Pág.</th><th>US$</th><th></th></tr></thead><tbody>${usos.slice(0, 50).map(u => `<tr><td class="dt">${esc(quando(u.criado_em))}</td><td>${esc(u.usuario)}</td><td>${esc(u.arquivo || '')}</td><td>${esc(u.pagina || '')}</td><td>${Number(u.custo_usd || 0).toFixed(3).replace('.', ',')}</td><td>${u.ok ? '' : esc('Erro: ' + (u.erro || ''))}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`;
    $('#iaSalvar').onclick = async () => {
      const lim = Number($('#iaLim').value);
      if (!(lim >= 0)) { aviso('Informe um limite válido.', true); return; }
      const { error } = await sb.from('simula_config').upsert({ chave: 'leitura_ia', valor: { ativa: $('#iaAt').value === '1', limite_mensal_usd: lim, modelo: $('#iaMod').value }, atualizado_por: EU.email, atualizado_em: new Date().toISOString() });
      if (error) { aviso(error.message, true); return; }
      aviso('Configuração da leitura por IA salva.'); cartaoIA();
    };
  }
  function fechar() { const p = $('#usrPainel'); if (p) p.hidden = true; }

  window.agilPronto.then(() => {
    EU = window.AGIL_USUARIO || null;
    if (!EU || EU.papel !== 'master') return;
    const b = $('#btnUsuarios'), g = $('#grpConfig');
    if (b) { b.hidden = false; b.onclick = abrir; }
    if (g) g.hidden = false;
  });
})();
