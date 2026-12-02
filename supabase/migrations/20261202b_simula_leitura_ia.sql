-- Ágil Simula: leitura de proforma escaneada pela IA, com limite de gasto mensal
create table if not exists public.simula_config (
  chave text primary key,
  valor jsonb not null,
  atualizado_por text,
  atualizado_em timestamptz not null default now()
);
alter table public.simula_config enable row level security;
revoke all on table public.simula_config from anon;
create policy simula_config_leitura on public.simula_config for select to authenticated using (public.simula_usuario());
create policy simula_config_gestao on public.simula_config for all to authenticated using (public.simula_master()) with check (public.simula_master());
insert into public.simula_config (chave, valor)
values ('leitura_ia', '{"ativa": true, "limite_mensal_usd": 5, "modelo": "claude-sonnet-5-5"}'::jsonb)
on conflict (chave) do nothing;

create table if not exists public.simula_ia_uso (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  usuario text not null,
  arquivo text,
  pagina int,
  modelo text not null,
  tokens_entrada int not null default 0,
  tokens_saida int not null default 0,
  custo_usd numeric(10,5) not null default 0,
  ok boolean not null default true,
  erro text
);
create index if not exists simula_ia_uso_mes on public.simula_ia_uso (criado_em);
alter table public.simula_ia_uso enable row level security;
revoke all on table public.simula_ia_uso from anon;
-- master vê o consumo; gravação só pela função do servidor
create policy simula_ia_uso_leitura on public.simula_ia_uso for select to authenticated using (public.simula_master());

create or replace function public.simula_ia_gasto_mes() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(custo_usd), 0) from public.simula_ia_uso
  where criado_em >= date_trunc('month', now() at time zone 'America/Fortaleza') at time zone 'America/Fortaleza';
$$;
revoke all on function public.simula_ia_gasto_mes() from public, anon, authenticated;
grant execute on function public.simula_ia_gasto_mes() to service_role;
