-- Ágil Simula: painel de usuários (somente master gerencia)
alter table public.simula_acesso add column if not exists ativo boolean not null default true;

create or replace function public.simula_usuario() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.simula_acesso a where lower(a.email) = public.simula_email() and a.ativo)
$$;

create or replace function public.simula_master() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.simula_acesso a where lower(a.email) = public.simula_email() and a.ativo and a.papel = 'master')
$$;

create policy simula_acesso_gestao on public.simula_acesso for all to authenticated
  using (public.simula_master()) with check (public.simula_master());

-- último acesso de cada login do Simula, só para master
create or replace function public.simula_ultimos_acessos()
returns table (email text, ultimo_acesso timestamptz, tem_login boolean)
language sql stable security definer set search_path = public as $$
  select a.email, u.last_sign_in_at, (u.id is not null)
  from public.simula_acesso a
  left join auth.users u on lower(u.email) = lower(a.email)
  where public.simula_master()
$$;
revoke execute on function public.simula_ultimos_acessos() from public, anon;
grant execute on function public.simula_ultimos_acessos() to authenticated;
