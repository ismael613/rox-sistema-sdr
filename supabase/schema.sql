-- Rox City Sistema SDR — banco de dados (Supabase / Postgres)
-- JÁ APLICADO no projeto vdvfpjijnhdnuzljyzvh em 11/12/2026 (migrações rox_sistema_sdr_inicial e fechar_funcoes_internas).
-- Versão aplicada: dias, agendamentos, equipe e config NÃO têm regra de exclusão (ninguém apaga, só inclui e corrige).
-- Tudo o que é preenchido fica salvo aqui, com histórico de alterações.

-- ============================================================
-- 1. Quem pode entrar
-- ============================================================
create table if not exists public.permitidos (
  email      text primary key check (email = lower(email)),
  papel      text not null default 'leitor' check (papel in ('admin', 'leitor')),
  criado_em  timestamptz not null default now()
);

-- Primeiro acesso liberado (admin). Troque se o e-mail for outro.
insert into public.permitidos (email, papel)
values ('ismael@roxcomunidade.com', 'admin')
on conflict (email) do update set papel = 'admin';

-- E-mail da sessão atual
create or replace function public.email_atual() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.eh_permitido() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.permitidos where email = public.email_atual())
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.permitidos where email = public.email_atual() and papel = 'admin')
$$;

-- Usada na tela de login, antes de enviar o link: só responde sim ou não.
create or replace function public.email_permitido(e text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.permitidos where email = lower(trim(e)))
$$;
revoke all on function public.email_permitido(text) from public;
grant execute on function public.email_permitido(text) to anon, authenticated;

-- ============================================================
-- 2. Dados do painel
-- ============================================================
create table if not exists public.dias (
  data           date primary key,
  leads          integer not null default 0 check (leads >= 0),
  mql            integer not null default 0 check (mql >= 0),
  closers        integer,
  atualizado_em  timestamptz not null default now(),
  atualizado_por text default public.email_atual()
);

create table if not exists public.agendamentos (
  id             text primary key,               -- AAAA-MM-DD_nome
  data           date not null,
  sdr            text not null,
  qtd            integer not null default 0 check (qtd >= 0),
  obs            text not null default '',
  atualizado_em  timestamptz not null default now(),
  atualizado_por text default public.email_atual()
);
create index if not exists agendamentos_data_idx on public.agendamentos (data);

create table if not exists public.equipe (
  id     text primary key,                        -- closer-nome / sdr-nome
  nome   text not null,
  papel  text not null check (papel in ('closer', 'sdr')),
  ativo  boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.config (
  id           integer primary key default 1 check (id = 1),
  meta_closer  integer not null default 5 check (meta_closer > 0),
  super_closer integer not null default 7 check (super_closer > 0),
  atualizado_em timestamptz not null default now()
);

-- Texto original colado em cada registro de dia (nada se perde)
create table if not exists public.registros_texto (
  id     bigserial primary key,
  data   date not null,
  texto  text not null,
  por    text default public.email_atual(),
  em     timestamptz not null default now()
);

-- Histórico de toda alteração (inclusão, edição, exclusão)
create table if not exists public.log_alteracoes (
  id        bigserial primary key,
  tabela    text not null,
  acao      text not null,
  registro  jsonb,
  anterior  jsonb,
  por       text,
  em        timestamptz not null default now()
);

create or replace function public.registrar_alteracao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.log_alteracoes (tabela, acao, registro, anterior, por)
  values (
    tg_table_name, tg_op,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    public.email_atual()
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['permitidos', 'dias', 'agendamentos', 'equipe', 'config'] loop
    execute format('drop trigger if exists log_%1$s on public.%1$s', t);
    execute format('create trigger log_%1$s after insert or update or delete on public.%1$s
                    for each row execute function public.registrar_alteracao()', t);
  end loop;
end $$;

-- ============================================================
-- 3. Permissões (RLS): só e-mails liberados leem; só admin inclui/corrige; NINGUÉM apaga dados
-- ============================================================
alter table public.permitidos      enable row level security;
alter table public.dias            enable row level security;
alter table public.agendamentos    enable row level security;
alter table public.equipe          enable row level security;
alter table public.config          enable row level security;
alter table public.registros_texto enable row level security;
alter table public.log_alteracoes  enable row level security;

create policy ler_proprio on public.permitidos for select to authenticated using (email = public.email_atual() or public.eh_admin());
create policy admin_inclui on public.permitidos for insert to authenticated with check (public.eh_admin());
create policy admin_muda   on public.permitidos for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy admin_remove on public.permitidos for delete to authenticated using (public.eh_admin());

create policy ler on public.dias         for select to authenticated using (public.eh_permitido());
create policy ler on public.agendamentos for select to authenticated using (public.eh_permitido());
create policy ler on public.equipe       for select to authenticated using (public.eh_permitido());
create policy ler on public.config       for select to authenticated using (public.eh_permitido());
create policy admin_inclui on public.dias         for insert to authenticated with check (public.eh_admin());
create policy admin_inclui on public.agendamentos for insert to authenticated with check (public.eh_admin());
create policy admin_inclui on public.equipe       for insert to authenticated with check (public.eh_admin());
create policy admin_inclui on public.config       for insert to authenticated with check (public.eh_admin());
create policy admin_corrige on public.dias         for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy admin_corrige on public.agendamentos for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy admin_corrige on public.equipe       for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy admin_corrige on public.config       for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

create policy admin_le     on public.registros_texto for select to authenticated using (public.eh_admin());
create policy admin_inclui on public.registros_texto for insert to authenticated with check (public.eh_admin());
create policy admin_le     on public.log_alteracoes  for select to authenticated using (public.eh_admin());

revoke execute on function public.eh_admin() from public, anon;
revoke execute on function public.eh_permitido() from public, anon;
grant execute on function public.eh_admin() to authenticated;
grant execute on function public.eh_permitido() to authenticated;

-- Atualização ao vivo entre telas abertas
do $$
declare t text;
begin
  foreach t in array array['dias', 'agendamentos', 'equipe', 'config', 'permitidos'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ============================================================
-- 4. Dados já registrados no painel anterior
-- ============================================================
insert into public.config (id, meta_closer, super_closer) values (1, 5, 7)
on conflict (id) do nothing;

insert into public.equipe (id, nome, papel, ativo) values
  ('closer-closer-1', 'Closer 1', 'closer', true),
  ('closer-closer-2', 'Closer 2', 'closer', true),
  ('closer-closer-3', 'Closer 3', 'closer', true),
  ('closer-closer-4', 'Closer 4', 'closer', true),
  ('sdr-lenize',      'Lenize',   'sdr',    true),
  ('sdr-breno',       'Breno',    'sdr',    true),
  ('sdr-fernando',    'Fernando', 'sdr',    true)
on conflict (id) do nothing;

insert into public.dias (data, leads, mql, closers) values
  ('2026-12-01', 20,  8, 4),
  ('2026-12-02', 35, 25, 4),
  ('2026-12-09', 35, 16, 4)
on conflict (data) do nothing;

insert into public.agendamentos (id, data, sdr, qtd, obs) values
  ('2026-12-01_lenize',   '2026-12-01', 'Lenize',   1, ''),
  ('2026-12-01_breno',    '2026-12-01', 'Breno',    2, ''),
  ('2026-12-01_fernando', '2026-12-01', 'Fernando', 5, ''),
  ('2026-12-02_lenize',   '2026-12-02', 'Lenize',   4, ''),
  ('2026-12-02_breno',    '2026-12-02', 'Breno',    3, ''),
  ('2026-12-02_fernando', '2026-12-02', 'Fernando', 4, ''),
  ('2026-12-09_lenize',   '2026-12-09', 'Lenize',   5, '1 para janeiro'),
  ('2026-12-09_breno',    '2026-12-09', 'Breno',    3, ''),
  ('2026-12-09_fernando', '2026-12-09', 'Fernando', 5, '')
on conflict (id) do nothing;
