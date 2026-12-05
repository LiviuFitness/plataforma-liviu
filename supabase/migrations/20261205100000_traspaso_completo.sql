-- ============================================================
-- PLATAFORMA LIVIU — Traspaso completo del Excel (5-dic-2026)
--
--  · medidas.hora: la hora de cada peso diario (REGISTRO SEMANAL).
--  · registro_semanal: una fila por cliente y semana con TODO lo del
--    REGISTRO SEMANAL del Excel que no es el peso diario (dieta de la
--    semana, ingesta media, perímetros, pliegues, cardio, RPE, PRS,
--    sensaciones, comentarios y menstruación). Cada bloque en jsonb con
--    la cabecera del Excel como clave, para no perder ni una columna.
--  · revisiones_presenciales: Tanita (% grasa y % masa muscular) y los
--    6 perímetros que mide Liviu en persona.
--  · rutinas.calentamiento / aclaraciones (hojas WARM UP y ACLARACIONES).
--  · sesiones.origen / fecha_aproximada: entrenos pasados del Excel.
--  · preguntas_revision con tipo (escala, opciones, número, texto),
--    bloque, ayuda y rotativas por turnos + rotativas_semana.
-- ============================================================

-- 1 · Peso con hora ------------------------------------------------
alter table public.medidas add column if not exists hora time;

-- 2 · Registro semanal del Excel -------------------------------------
create table if not exists public.registro_semanal (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  semana date not null,                 -- lunes de la semana
  numero integer,                       -- SEMANA (n.º) del Excel
  dieta text,                           -- hoja de dieta de esa semana (Dieta_15)
  kcal numeric(7, 1),
  prot numeric(6, 1),
  carb numeric(6, 1),
  gras numeric(6, 1),
  fibra numeric(6, 1),
  objetivo_pct numeric(7, 4),           -- ritmo objetivo semanal (−0,005 = −0,5 %)
  perimetros jsonb not null default '{}'::jsonb,
  pliegues jsonb not null default '{}'::jsonb,
  grasa_pct numeric(5, 2),
  imc numeric(5, 2),
  cardio jsonb not null default '{}'::jsonb,
  rpe numeric[] not null default '{}',
  prs numeric[] not null default '{}',
  ejercicio jsonb not null default '{}'::jsonb,
  alimentacion jsonb not null default '{}'::jsonb,
  psicologia jsonb not null default '{}'::jsonb,
  menstruacion jsonb not null default '{}'::jsonb,
  extra jsonb not null default '{}'::jsonb, -- cualquier otra celda con dato
  origen text not null default 'excel',
  creado_en timestamptz not null default now(),
  unique (cliente_id, semana)
);
create index if not exists idx_registro_semanal_cliente on public.registro_semanal (cliente_id, semana desc);
alter table public.registro_semanal enable row level security;
drop policy if exists "entrenador gestiona registro semanal" on public.registro_semanal;
create policy "entrenador gestiona registro semanal" on public.registro_semanal
  for all using (public.es_entrenador()) with check (public.es_entrenador());

-- 3 · Revisión presencial --------------------------------------------
create table if not exists public.revisiones_presenciales (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  fecha date not null default current_date,
  grasa_pct numeric(5, 2),
  musculo_pct numeric(5, 2),
  ombligo numeric(5, 2),
  cintura numeric(5, 2),
  brazo_der numeric(5, 2),
  brazo_izq numeric(5, 2),
  cuadriceps numeric(5, 2),
  gluteo numeric(5, 2),
  creado_en timestamptz not null default now()
);
create index if not exists idx_revisiones_presenciales_cliente on public.revisiones_presenciales (cliente_id, fecha desc);
alter table public.revisiones_presenciales enable row level security;
drop policy if exists "entrenador gestiona revisiones presenciales" on public.revisiones_presenciales;
create policy "entrenador gestiona revisiones presenciales" on public.revisiones_presenciales
  for all using (public.es_entrenador()) with check (public.es_entrenador());

-- 4 · Calentamiento y aclaraciones del mesociclo -----------------------
alter table public.rutinas add column if not exists calentamiento text;
alter table public.rutinas add column if not exists aclaraciones text;

-- 5 · Entrenos pasados traídos del Excel -------------------------------
alter table public.sesiones add column if not exists origen text;
alter table public.sesiones add column if not exists fecha_aproximada boolean not null default false;
-- Lo que el Excel apunta por sesión (PRS antes y RPE después, del 1 al
-- 10; calentamiento elegido) y por serie (notas)
alter table public.sesiones add column if not exists prs_excel numeric(4, 1);
alter table public.sesiones add column if not exists rpe_excel numeric(4, 1);
alter table public.sesiones add column if not exists calentamiento text;
alter table public.series_realizadas add column if not exists notas text;

-- 6 · Preguntas de la revisión semanal ---------------------------------
alter table public.preguntas_revision add column if not exists clave text;
alter table public.preguntas_revision add column if not exists tipo text not null default 'texto';
alter table public.preguntas_revision add column if not exists titulo_corto text;
alter table public.preguntas_revision add column if not exists bloque text;
alter table public.preguntas_revision add column if not exists ayuda text;
alter table public.preguntas_revision add column if not exists bajo text;
alter table public.preguntas_revision add column if not exists alto text;
alter table public.preguntas_revision add column if not exists opciones jsonb;
alter table public.preguntas_revision add column if not exists rotativa boolean not null default false;
alter table public.preguntas_revision add column if not exists usada_en date;
alter table public.preguntas_revision drop constraint if exists preguntas_revision_tipo_check;
alter table public.preguntas_revision add constraint preguntas_revision_tipo_check
  check (tipo in ('escala', 'opciones', 'numero', 'texto'));

-- Las 4 preguntas genéricas de antes quedan apagadas (nadie las ha respondido)
update public.preguntas_revision set activa = false where clave is null and not rotativa;

-- Las 14 fijas de su Google Forms
insert into public.preguntas_revision (clave, orden, bloque, tipo, titulo_corto, texto, ayuda, bajo, alto, opciones)
select * from (values
  ('dieta', 10, 'Dieta', 'escala', 'Cumplimiento de la dieta',
   'Del 1 al 10, ¿qué nota le pones a tu cumplimiento de la dieta esta semana?', null,
   'Ha sido un desastre', 'Lo he clavado al 100 %', null::jsonb),
  ('fuera_plan', 11, 'Dieta', 'texto', 'Comidas fuera de plan, alcohol o antojos',
   'Hablemos de «saltarse» el plan: ¿has tenido alguna comida fuera de dieta, alcohol o antojos extra que no estuvieran pautados?',
   '¡Cuéntamelo sin culpa! Necesito saberlo para cuadrar los macros y el ritmo del peso. Dime qué comiste y si te sentiste bien o con remordimientos.',
   null, null, null),
  ('hambre', 12, 'Dieta', 'escala', 'Hambre',
   'Del 1 al 10, ¿cuánta hambre has pasado esta semana?', null,
   'Nada de hambre', 'Hambre o ansiedad por comer constante', null),
  ('digestiones', 13, 'Dieta', 'escala', 'Digestiones',
   'Del 1 al 10, ¿cómo han ido tus digestiones esta semana?', null,
   'Hinchado/a, digestiones pesadas', 'Todo perfecto', null),
  ('entrenos', 20, 'Entreno', 'opciones', 'Entrenos de fuerza cumplidos',
   'De los entrenamientos de fuerza que tenías, ¿cuántos has cumplido?', null, null, null,
   '["He hecho todos los que me tocaban. ¡Cumplido!", "Me he saltado 1 día.", "Me he saltado 2 o más días."]'::jsonb),
  ('sobrecarga', 21, 'Entreno', 'opciones', 'Sobrecarga progresiva',
   '¿Has logrado aplicar la sobrecarga progresiva? (Subir algún peso, hacer alguna repetición más o mejorar la técnica).', null, null, null,
   '["¡Sí! He superado marcas o subido pesos en varios ejercicios.", "Me he mantenido en los mismos pesos de la semana pasada.", "He notado un bajón de fuerza y me ha costado más."]'::jsonb),
  ('pasos', 22, 'Entreno', 'numero', 'Media de pasos diarios',
   '¿Cuál ha sido tu media de pasos diarios esta semana?', 'Solo el número, sin puntos. Ejemplo: 8500', null, null, null),
  ('cardio', 23, 'Entreno', 'opciones', 'Cardio pautado',
   '¿Has cumplido con el cardio pautado?', null, null, null,
   '["Sí, todo.", "Una parte.", "No.", "No tenía cardio pautado."]'::jsonb),
  ('sueno', 30, 'Descanso', 'escala', 'Sueño',
   'Del 1 al 10, ¿cómo has dormido esta semana?', null,
   'He dormido poco o mal', 'Del tirón y me levanto como nuevo/a', null),
  ('energia', 31, 'Descanso', 'escala', 'Energía',
   'Del 1 al 10, ¿cómo de bien de energía has ido en tu día a día?', null,
   'Arrastrándome', 'A tope todo el día', null),
  ('estres', 32, 'Descanso', 'escala', 'Estrés',
   'Del 1 al 10, ¿cómo de estresado/a has estado esta semana a nivel personal o laboral?', null,
   'Cero estrés, relax total.', 'Subiéndome por las paredes, semana muy dura.', null),
  ('motivacion', 33, 'Descanso', 'escala', 'Motivación',
   'Del 1 al 10, ¿cómo de motivado/a estás en este preciso instante para seguir dándolo todo?', null,
   'Con la energía por los suelos.', '¡Con ganas de comerme el mundo!', null),
  ('obstaculos', 40, 'Tu espacio', 'texto', 'Obstáculos de la semana',
   '¿Qué te ha costado más o qué obstáculos te has encontrado?',
   '¿Te ha faltado tiempo? ¿Algún dolor? ¿Desmotivación?', null, null, null),
  ('necesitas', 50, 'Tu espacio', 'texto', 'Qué necesitas de mí',
   'Por último, ¿hay algo que necesites de mí como tu entrenador para la próxima semana?',
   'Dudas, revisar la técnica de algún vídeo, cambiar un día de entreno, más variedad de cenas… Si está todo OK, dime «Todo listo, a darle duro».',
   null, null, null)
) as v(clave, orden, bloque, tipo, titulo_corto, texto, ayuda, bajo, alto, opciones)
where not exists (select 1 from public.preguntas_revision p where p.clave = v.clave);

-- Las 10 del Banco_Preguntas, por turnos. usada_en reproduce dónde lo
-- dejó Google Forms: el sábado 5-dic salen «hábito» y «objetivo
-- pequeño», así que el 12-dic tocan las dos primeras del banco.
insert into public.preguntas_revision (clave, orden, bloque, tipo, rotativa, texto, ayuda, usada_en)
select * from (values
  ('rot_victoria', 101, 'Tu espacio', 'texto', true,
   '¿Cuál ha sido tu MAYOR VICTORIA esta semana?',
   'Ese momento en el que dijiste: «Qué bien lo he hecho». Puede ser un récord en el gym, haber dicho «no» a un dulce en la oficina, o simplemente haber ido a entrenar lloviendo.',
   date '2026-11-07'),
  ('rot_amor_odio', 102, 'Tu espacio', 'texto', true,
   'El momento «Amor / Odio»: ¿qué ejercicio te hace sentir invencible ahora mismo y cuál quitarías del plan si pudieras?',
   'Dime cuál es tu favorito y cuál es tu peor pesadilla actualmente.', date '2026-11-07'),
  ('rot_sintiendo', 103, 'Tu espacio', 'texto', true,
   'Llegamos a la parte importante: ¿cómo te estás viendo y sintiendo en este proceso?',
   'Olvídate de la báscula un momento. Cuéntame qué ves en el espejo, cómo te queda la ropa, si te sientes más ágil, con mejor postura o si hay días que te cuesta más verte bien. ¡Suéltalo todo por aquí, quiero saber cómo te sientes por dentro y por fuera!',
   date '2026-11-14'),
  ('rot_comentario', 104, 'Tu espacio', 'texto', true,
   'Comentario negativo/positivo sobre el proceso.', null, date '2026-11-14'),
  ('rot_momento_dieta', 105, 'Tu espacio', 'texto', true,
   '¿En qué momento del día o de la semana te cuesta más seguir la dieta?',
   'Tardes, fines de semana, cenas fuera… Así vemos dónde ajustar.', date '2026-11-21'),
  ('rot_comida_menos', 106, 'Tu espacio', 'texto', true,
   '¿Qué comida de tu plan te está gustando menos o te cuesta más preparar?', null, date '2026-11-21'),
  ('rot_sociales', 107, 'Tu espacio', 'texto', true,
   '¿Cómo llevas las comidas sociales? (cenas, cumpleaños, comidas de trabajo…)', null, date '2026-11-28'),
  ('rot_molestia', 108, 'Tu espacio', 'texto', true,
   '¿Has notado alguna molestia o dolor al entrenar? ¿En qué ejercicio?',
   'Si todo bien, dime «Nada, todo perfecto».', date '2026-11-28'),
  ('rot_habito', 109, 'Tu espacio', 'texto', true,
   '¿Qué hábito nuevo sientes que ya tienes automatizado desde que empezamos?', null, date '2026-12-05'),
  ('rot_objetivo', 110, 'Tu espacio', 'texto', true,
   'Si tuvieras que ponerte un objetivo pequeño para la semana que viene, ¿cuál sería?', null, date '2026-12-05')
) as v(clave, orden, bloque, tipo, rotativa, texto, ayuda, usada_en)
where not exists (select 1 from public.preguntas_revision p where p.clave = v.clave);

-- Qué 2 rotativas salen cada semana (lunes): se elige una vez y vale
-- para todos los clientes.
create table if not exists public.rotativas_semana (
  semana date primary key,
  preguntas uuid[] not null,
  creada_en timestamptz not null default now()
);
alter table public.rotativas_semana enable row level security;
drop policy if exists "lectura autenticados" on public.rotativas_semana;
create policy "lectura autenticados" on public.rotativas_semana for select using (auth.uid() is not null);
drop policy if exists "entrenador gestiona rotativas" on public.rotativas_semana;
create policy "entrenador gestiona rotativas" on public.rotativas_semana
  for all using (public.es_entrenador()) with check (public.es_entrenador());

-- La semana del 30-nov ya la eligió Google Forms
insert into public.rotativas_semana (semana, preguntas)
select date '2026-11-30', array_agg(id order by orden)
from public.preguntas_revision where clave in ('rot_habito', 'rot_objetivo')
on conflict (semana) do nothing;

-- Devuelve las rotativas de la semana; si aún no se han elegido, coge
-- las 2 activas que hace más tiempo que no salen (las nunca usadas
-- primero; en empate, por orden), como hacía el script de Forms.
create or replace function public.rotativas_de_semana(p_semana date)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  select preguntas into v_ids from public.rotativas_semana where semana = p_semana;
  if v_ids is not null then
    return v_ids;
  end if;
  select coalesce(array_agg(id), '{}') into v_ids from (
    select id from public.preguntas_revision
    where rotativa and activa
    order by usada_en asc nulls first, orden asc
    limit 2
  ) t;
  insert into public.rotativas_semana (semana, preguntas) values (p_semana, v_ids)
  on conflict (semana) do nothing;
  select preguntas into v_ids from public.rotativas_semana where semana = p_semana;
  update public.preguntas_revision set usada_en = p_semana + 5 where id = any (v_ids);
  return v_ids;
end;
$$;
revoke all on function public.rotativas_de_semana(date) from public, anon;
grant execute on function public.rotativas_de_semana(date) to authenticated;
