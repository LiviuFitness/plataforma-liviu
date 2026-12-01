-- ============================================================
-- Nuevo mesociclo y ajuste de dieta «a la manera de Liviu» (1-dic-2026)
--
--  · rutinas.objetivo: el «objetivo del mesociclo» de la cabecera de su
--    Excel (los comentarios para el cliente van en rutinas.notas).
--  · rutinas.empieza_tras: mesociclo preparado que espera a que el
--    cliente termine su semana 12. El trigger de avance de microciclo lo
--    activa solo al completar la última semana del anterior.
--  · dietas.numero y dietas.motivo: Dieta 01, 02, 03… como sus pestañas
--    Dieta_01, Dieta_02. Cada ajuste crea la siguiente y la anterior se
--    queda guardada (inactiva) en el historial.
--  · suplementos: del cliente (pasan solos a cada dieta nueva). Los edita
--    el entrenador en la ficha › Dieta y el cliente los ve en «Mi dieta».
-- ============================================================

-- 1 · Cabecera del mesociclo y mesociclo en espera ---------------
alter table public.rutinas add column if not exists objetivo text;
alter table public.rutinas
  add column if not exists empieza_tras uuid references public.rutinas (id) on delete set null;

-- 2 · Número y motivo de cada dieta --------------------------------
alter table public.dietas add column if not exists numero integer;
alter table public.dietas add column if not exists motivo text;

-- Las que ya hay: las de entreno, por orden de creación; las de
-- descanso llevan el número de la de entreno que había al crearlas.
update public.dietas d
set numero = x.n
from (
  select id, row_number() over (partition by cliente_id order by creada_en) as n
  from public.dietas
  where cliente_id is not null and not es_plantilla and tipo = 'entreno'
) x
where d.id = x.id and d.numero is null;

update public.dietas d
set numero = coalesce((
  select e.numero from public.dietas e
  where e.cliente_id = d.cliente_id and not e.es_plantilla and e.tipo = 'entreno'
    and e.creada_en <= d.creada_en
  order by e.creada_en desc limit 1
), 1)
where d.cliente_id is not null and not d.es_plantilla and d.tipo = 'descanso' and d.numero is null;

-- Las que se creen sin número (plantilla asignada, descanso copiado…):
-- una de entreno es la siguiente; una de descanso va con la de entreno activa.
create or replace function public.numerar_dieta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.numero is not null or new.cliente_id is null or new.es_plantilla then
    return new;
  end if;
  if new.tipo = 'descanso' then
    select numero into new.numero from public.dietas
    where cliente_id = new.cliente_id and tipo = 'entreno' and activa and not es_plantilla
    order by creada_en desc limit 1;
  end if;
  if new.numero is null then
    select coalesce(max(numero), 0) + 1 into new.numero from public.dietas
    where cliente_id = new.cliente_id and tipo = new.tipo and not es_plantilla;
  end if;
  return new;
end;
$$;

revoke all on function public.numerar_dieta() from public, anon, authenticated;

drop trigger if exists dietas_numerar on public.dietas;
create trigger dietas_numerar
  before insert on public.dietas
  for each row execute function public.numerar_dieta();

-- 3 · Suplementos del cliente ---------------------------------------
create table if not exists public.suplementos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  nombre text not null,
  pauta text,
  orden integer not null default 0,
  creado_en timestamptz not null default now()
);

create index if not exists idx_suplementos_cliente on public.suplementos (cliente_id, orden);

alter table public.suplementos enable row level security;

drop policy if exists "entrenador todo" on public.suplementos;
create policy "entrenador todo" on public.suplementos for all
  using (es_entrenador()) with check (es_entrenador());

drop policy if exists "cliente lee sus suplementos" on public.suplementos;
create policy "cliente lee sus suplementos" on public.suplementos for select
  using (cliente_id = auth.uid());

-- 4 · Avance de microciclo: al terminar la última semana, arranca el
--     mesociclo que esperaba («al terminar su semana 12»)
create or replace function public.avanzar_microciclo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rutina uuid;
  v_semana_dia int;
  v_actual int;
  v_activa boolean;
  v_obligatorios int;
  v_hechas int;
  v_siguiente uuid;
begin
  if new.dia_id is null then
    return new;
  end if;

  select rd.rutina_id, rd.semana, r.semana_actual, r.activa
    into v_rutina, v_semana_dia, v_actual, v_activa
  from public.rutina_dias rd
  join public.rutinas r on r.id = rd.rutina_id
  where rd.id = new.dia_id;

  if v_rutina is null or not v_activa or v_semana_dia <> v_actual then
    return new;
  end if;

  select count(*) into v_obligatorios
  from public.rutina_dias
  where rutina_id = v_rutina and semana = v_actual and not coalesce(opcional, false);
  if v_obligatorios = 0 then
    return new;
  end if;
  select count(*) into v_hechas
  from public.sesiones s
  join public.rutina_dias rd on rd.id = s.dia_id
  where rd.rutina_id = v_rutina and rd.semana = v_actual and not coalesce(rd.opcional, false);
  if v_hechas < v_obligatorios then
    return new;
  end if;

  if exists (select 1 from public.rutina_dias where rutina_id = v_rutina and semana = v_actual + 1) then
    update public.rutinas set semana_actual = v_actual + 1 where id = v_rutina and semana_actual = v_actual;
    return new;
  end if;

  -- Última semana completada: si hay un mesociclo esperando, empieza ya
  select id into v_siguiente from public.rutinas
  where empieza_tras = v_rutina and not activa and not es_plantilla
  order by creada_en desc limit 1;
  if v_siguiente is not null then
    update public.rutinas set activa = false where id = v_rutina;
    update public.rutinas
    set activa = true,
        empieza_tras = null,
        semana_actual = coalesce((select min(semana) from public.rutina_dias where rutina_id = v_siguiente), 1)
    where id = v_siguiente;
  end if;
  return new;
end;
$$;

revoke all on function public.avanzar_microciclo() from public, anon, authenticated;
