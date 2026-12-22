-- Ágil Simula: últimas alíquotas usadas por NCM (memória da equipe).
-- Só NCM, benefício, alíquotas e data; nenhum dado de cliente ou de estudo.
-- (A carga inicial, com as NCMs dos estudos já salvos, foi feita direto no banco.)
create table if not exists public.simula_ncm (
  ncm text not null check (ncm ~ '^[0-9]{4}\.[0-9]{2}\.[0-9]{2}$'),
  ben text not null default '' check (char_length(ben) <= 160),
  ii numeric(7,4) not null default 0 check (ii between 0 and 200),
  ipi numeric(7,4) not null default 0 check (ipi between 0 and 400),
  pis numeric(7,4) not null default 0 check (pis between 0 and 100),
  cofins numeric(7,4) not null default 0 check (cofins between 0 and 100),
  atualizado_em timestamptz not null default now(),
  primary key (ncm, ben)
);
alter table public.simula_ncm enable row level security;
revoke all on table public.simula_ncm from anon;
create policy simula_ncm_leitura on public.simula_ncm for select to authenticated using (public.simula_usuario());
create policy simula_ncm_insercao on public.simula_ncm for insert to authenticated with check (public.simula_usuario());
create policy simula_ncm_alteracao on public.simula_ncm for update to authenticated using (public.simula_usuario()) with check (public.simula_usuario());
create policy simula_ncm_exclusao on public.simula_ncm for delete to authenticated using (public.simula_master());

create or replace function public.simula_ncm_data() returns trigger
language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end $$;
create trigger simula_ncm_data before insert or update on public.simula_ncm
  for each row execute function public.simula_ncm_data();
