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
