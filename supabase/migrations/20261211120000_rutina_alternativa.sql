-- Rutina alternativa: el cliente tiene su rutina activa (p. ej. gimnasio)
-- y otra que puede elegir cualquier día (p. ej. en casa). La alternativa
-- NO está activa (todo lo demás de la app sigue leyendo una sola rutina
-- activa) pero el cliente la ve en «Mi entreno» y en Inicio, y sus
-- semanas avanzan igual que las de la activa.

alter table public.rutinas add column if not exists alternativa boolean not null default false;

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
  v_alternativa boolean;
  v_obligatorios int;
  v_hechas int;
  v_siguiente uuid;
begin
  if new.dia_id is null then
    return new;
  end if;

  select rd.rutina_id, rd.semana, r.semana_actual, r.activa, r.alternativa
    into v_rutina, v_semana_dia, v_actual, v_activa, v_alternativa
  from public.rutina_dias rd
  join public.rutinas r on r.id = rd.rutina_id
  where rd.id = new.dia_id;

  if v_rutina is null or not (v_activa or coalesce(v_alternativa, false)) or v_semana_dia <> v_actual then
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

  -- La alternativa no arranca mesociclos en espera: eso solo lo hace la activa
  if not v_activa then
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
        alternativa = false,
        empieza_tras = null,
        semana_actual = coalesce((select min(semana) from public.rutina_dias where rutina_id = v_siguiente), 1)
    where id = v_siguiente;
  end if;
  return new;
end;
$$;

revoke all on function public.avanzar_microciclo() from public, anon, authenticated;
