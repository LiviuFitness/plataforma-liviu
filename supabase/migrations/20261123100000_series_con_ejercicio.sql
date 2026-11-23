-- ============================================================
-- Cada serie apuntada guarda QUÉ EJERCICIO era.
--
-- Hasta ahora una serie realizada solo sabía de qué "fila de la rutina"
-- venía (rutina_ejercicio_id). Al editar un día, el editor borra y
-- vuelve a crear esas filas, y la referencia pasa a NULL (on delete set
-- null): los kilos seguían guardados, pero ya no se sabía de qué
-- ejercicio eran, y desaparecían el "Hace 4 días", el historial y los
-- récords. Le pasó a Liviu el 23-nov-2026 al quitar series y reordenar.
--
-- Ahora la serie lleva su propio ejercicio_id, que no depende de la
-- rutina: edites lo que edites, el historial se queda.
-- ============================================================

alter table public.series_realizadas
  add column if not exists ejercicio_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'series_realizadas_ejercicio_fk'
  ) then
    alter table public.series_realizadas
      add constraint series_realizadas_ejercicio_fk
      foreign key (ejercicio_id) references public.ejercicios (id) on delete set null;
  end if;
end $$;

create index if not exists series_realizadas_ejercicio_idx
  on public.series_realizadas (ejercicio_id);

-- Las que aún conservan su fila de rutina se rellenan ya
update public.series_realizadas sr
set ejercicio_id = re.ejercicio_id
from public.rutina_ejercicios re
where re.id = sr.rutina_ejercicio_id
  and sr.ejercicio_id is null;

-- Y las nuevas se rellenan solas si la app no lo manda (sesiones que
-- estaban en la cola del móvil desde antes de este cambio)
create or replace function public.rellenar_ejercicio_serie()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.ejercicio_id is null and new.rutina_ejercicio_id is not null then
    select ejercicio_id into new.ejercicio_id
    from public.rutina_ejercicios
    where id = new.rutina_ejercicio_id;
  end if;
  return new;
end;
$$;

revoke all on function public.rellenar_ejercicio_serie() from public, anon, authenticated;

drop trigger if exists series_realizadas_rellenar_ejercicio on public.series_realizadas;
create trigger series_realizadas_rellenar_ejercicio
  before insert or update of rutina_ejercicio_id on public.series_realizadas
  for each row execute function public.rellenar_ejercicio_serie();

-- Récords de la semana: con el ejercicio de la propia serie
create or replace view public.v_records_semana
with (security_invoker = true) as
with realizadas as (
  select s.cliente_id, sr.ejercicio_id, sr.kg, s.fecha_inicio
  from public.series_realizadas sr
  join public.sesiones s on s.id = sr.sesion_id
  where sr.completada
    and sr.tipo <> 'calentamiento'
    and sr.kg is not null
    and sr.ejercicio_sustituto_id is null
    and sr.ejercicio_id is not null
),
recientes as (
  select cliente_id, ejercicio_id, max(kg) as kg_nuevo
  from realizadas
  where fecha_inicio > now() - interval '7 days'
  group by cliente_id, ejercicio_id
),
previos as (
  select cliente_id, ejercicio_id, max(kg) as kg_previo
  from realizadas
  where fecha_inicio <= now() - interval '7 days'
  group by cliente_id, ejercicio_id
)
select
  r.cliente_id,
  p.nombre,
  e.nombre as ejercicio,
  r.kg_nuevo,
  pv.kg_previo
from recientes r
join previos pv
  on pv.cliente_id = r.cliente_id and pv.ejercicio_id = r.ejercicio_id
join public.profiles p on p.id = r.cliente_id
join public.ejercicios e on e.id = r.ejercicio_id
where r.kg_nuevo > pv.kg_previo
  and p.estado = 'activo';
