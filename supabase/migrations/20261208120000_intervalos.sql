-- ============================================================
--   Días por tiempo (tabata / intervalos y circuito por vueltas).
--   rutina_dias.intervalos: el protocolo del día (null = series
--   normales). Vale para ese día en todas las semanas (misma posición)
--   y los días nuevos en esa posición lo heredan, como «opcional».
--   sesiones.intervalos: lo hecho (protocolo + vueltas hechas).
--   Se puede ejecutar más de una vez sin romper nada.
-- ============================================================
alter table public.rutina_dias add column if not exists intervalos jsonb;
alter table public.sesiones add column if not exists intervalos jsonb;

create or replace function public.dia_hereda_intervalos() returns trigger
language plpgsql as $$
begin
  if new.intervalos is null then
    select d.intervalos into new.intervalos
    from public.rutina_dias d
    where d.rutina_id = new.rutina_id and d.orden = new.orden and d.intervalos is not null
    limit 1;
  end if;
  return new;
end $$;

drop trigger if exists rutina_dias_hereda_intervalos on public.rutina_dias;
create trigger rutina_dias_hereda_intervalos
  before insert on public.rutina_dias
  for each row execute function public.dia_hereda_intervalos();

notify pgrst, 'reload schema';
