-- ============================================================
-- Avance automático de microciclo (29-nov-2026)
--
-- Como en el Excel de Liviu: cuando el cliente ha hecho tantas sesiones
-- como días obligatorios tiene su semana (los opcionales, como el MMA,
-- no cuentan), pasa solo a la semana siguiente. Antes había que pulsar «Avanzar a
-- semana X» en la ficha y, si no, se quedaba en la semana 1 para
-- siempre (Daniela: 20 sesiones y seguía en la 1).
--
-- Cuenta las sesiones registradas en los días de la semana EN CURSO
-- (cada semana tiene sus propios días): al llegar a tantas como días
-- obligatorios, avanza. En la última semana no avanza: ahí sale el
-- aviso de fin de mesociclo de siempre.
-- ============================================================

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
begin
  if new.dia_id is null then
    return new;
  end if;

  select rd.rutina_id, rd.semana, r.semana_actual, r.activa
    into v_rutina, v_semana_dia, v_actual, v_activa
  from public.rutina_dias rd
  join public.rutinas r on r.id = rd.rutina_id
  where rd.id = new.dia_id;

  -- Solo una sesión de la semana en curso de la rutina activa
  if v_rutina is null or not v_activa or v_semana_dia <> v_actual then
    return new;
  end if;

  -- Como en el Excel: tantas sesiones como días obligatorios tiene la
  -- semana (4 días → 4 sesiones), sean del día que sean. Si se repite un
  -- día y se salta otro, también cuenta: lo que manda es haber entrenado.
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

  -- Y que exista la semana siguiente
  if exists (select 1 from public.rutina_dias where rutina_id = v_rutina and semana = v_actual + 1) then
    update public.rutinas set semana_actual = v_actual + 1 where id = v_rutina and semana_actual = v_actual;
  end if;
  return new;
end;
$$;

revoke all on function public.avanzar_microciclo() from public, anon, authenticated;

drop trigger if exists sesiones_avanzar_microciclo on public.sesiones;
create trigger sesiones_avanzar_microciclo
  after insert on public.sesiones
  for each row execute function public.avanzar_microciclo();

-- Pasar de semana no es "un cambio en tu rutina": sin esto, al cliente
-- le saldría el aviso de rutina actualizada cada vez que avanza.
create or replace function public.tocar_rutina()
returns trigger
language plpgsql
as $$
begin
  if (to_jsonb(new) - 'semana_actual' - 'actualizada_en') = (to_jsonb(old) - 'semana_actual' - 'actualizada_en') then
    return new;
  end if;
  new.actualizada_en = now();
  return new;
end;
$$;

drop trigger if exists trg_rutinas_tocar on public.rutinas;
create trigger trg_rutinas_tocar
before update on public.rutinas
for each row execute function public.tocar_rutina();
