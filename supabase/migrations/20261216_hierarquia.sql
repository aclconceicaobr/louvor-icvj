-- Hierarquia do ministério (2026-12-16)
--   Administrador (members.is_leader): faz tudo, inclusive o repertório de qualquer ministro.
--   Pode montar escala (members.can_schedule, dado pelo administrador): cria, edita, publica e exclui cultos e escalas.
--   Ministro (função "ministro" no perfil): mexe no próprio repertório e no repertório dos cultos em que está como ministro.
--   Demais membros: veem tudo, confirmam a própria escala e marcam indisponibilidade.
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo sem problema.

alter table public.members add column if not exists can_schedule boolean not null default false;

create or replace function public.louvor_is_member() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.members where id = auth.uid()) $$;

create or replace function public.louvor_is_admin() returns boolean
  language sql stable security definer set search_path = public as
$$ select coalesce((select is_leader from public.members where id = auth.uid()), false) $$;

create or replace function public.louvor_can_schedule() returns boolean
  language sql stable security definer set search_path = public as
$$ select coalesce((select is_leader or can_schedule from public.members where id = auth.uid()), false) $$;

create or replace function public.louvor_is_minister() returns boolean
  language sql stable security definer set search_path = public as
$$ select coalesce((select position('ministro' in skills::text) > 0 from public.members where id = auth.uid()), false) $$;

grant execute on function public.louvor_is_member(), public.louvor_is_admin(), public.louvor_can_schedule(), public.louvor_is_minister() to authenticated;

-- Só o administrador muda quem pode montar escala
create or replace function public.louvor_guard_can_schedule() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  if auth.uid() is not null and new.can_schedule is distinct from old.can_schedule and not public.louvor_is_admin() then
    raise exception 'Só o administrador muda quem pode montar escala.';
  end if;
  return new;
end $$;
drop trigger if exists louvor_guard_can_schedule on public.members;
create trigger louvor_guard_can_schedule before update on public.members
  for each row execute function public.louvor_guard_can_schedule();

-- Troca as regras de acesso de cultos, escalas e repertório pelas novas
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('events', 'assignments', 'repertoire') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

alter table public.events enable row level security;
alter table public.assignments enable row level security;
alter table public.repertoire enable row level security;

-- Cultos
create policy "cultos: membros veem" on public.events for select to authenticated using (public.louvor_is_member());
create policy "cultos: quem monta escala cria" on public.events for insert to authenticated with check (public.louvor_can_schedule());
create policy "cultos: quem monta escala edita" on public.events for update to authenticated using (public.louvor_can_schedule()) with check (public.louvor_can_schedule());
create policy "cultos: quem monta escala exclui" on public.events for delete to authenticated using (public.louvor_can_schedule());

-- Escalas (quem serve em cada função)
create policy "escalas: membros veem" on public.assignments for select to authenticated using (public.louvor_is_member());
create policy "escalas: quem monta escala cria" on public.assignments for insert to authenticated with check (public.louvor_can_schedule());
create policy "escalas: quem monta escala edita" on public.assignments for update to authenticated using (public.louvor_can_schedule()) with check (public.louvor_can_schedule());
create policy "escalas: cada um responde a sua" on public.assignments for update to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
create policy "escalas: quem monta escala exclui" on public.assignments for delete to authenticated using (public.louvor_can_schedule());

-- Repertório de cada ministro
create policy "repertorio: membros veem" on public.repertoire for select to authenticated using (public.louvor_is_member());
create policy "repertorio: administrador mexe em todos" on public.repertoire for all to authenticated using (public.louvor_is_admin()) with check (public.louvor_is_admin());
create policy "repertorio: ministro cria o seu" on public.repertoire for insert to authenticated with check (member_id = auth.uid() and public.louvor_is_minister());
create policy "repertorio: ministro edita o seu" on public.repertoire for update to authenticated using (member_id = auth.uid() and public.louvor_is_minister()) with check (member_id = auth.uid() and public.louvor_is_minister());
create policy "repertorio: ministro apaga o seu" on public.repertoire for delete to authenticated using (member_id = auth.uid() and public.louvor_is_minister());

-- Repertório (músicas) de um culto: quem monta escala, ou o ministro escalado naquele culto
create or replace function public.set_setlist(p_event public.events.id%type, p_setlist public.events.setlist%type) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  if not (public.louvor_can_schedule() or exists (
    select 1 from public.assignments a where a.event_id = p_event and a.role_key = 'ministro' and a.member_id = auth.uid()
  )) then
    raise exception 'Só quem monta a escala ou o ministro deste culto muda o repertório.';
  end if;
  update public.events set setlist = p_setlist where id = p_event;
end $$;
grant execute on function public.set_setlist(public.events.id%type, public.events.setlist%type) to authenticated;
