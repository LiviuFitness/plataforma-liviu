-- Cuestionario de alta de Liviu (el de su Google Doc «CUESTIONARIO
-- INICIAL LIVFIT», adaptado a la app): sin lo que la app ya pide en el
-- alta (nombre, email, nacimiento, sexo, altura, peso), con preguntas
-- pequeñas juntas para que no sean 55 pantallas en el móvil, y las de
-- dieta marcadas «solo con nutrición»: quien es «Solo entrenamiento» no
-- las ve. Aplicar DESPUÉS de 20261213120000_solo_entreno.sql.
-- Se puede ejecutar más de una vez: si ya están cargadas, no hace nada.

alter table public.preguntas_alta add column if not exists solo_nutricion boolean not null default false;

-- Solo la primera vez (si ya están, no se repiten ni se desactivan).
do $$
begin
  if exists (select 1 from public.preguntas_alta
             where texto = '¿A qué te dedicas y cuál es tu horario de trabajo o estudios (días y horas)?') then
    return;
  end if;
  -- Las preguntas que hubiera se desactivan (no se borran: se conservan
  -- con sus respuestas y se pueden volver a activar en el panel); van al
  -- final de la lista para que las nuevas salgan primero.
  update public.preguntas_alta set activa = false, orden = orden + 1000 where activa;

  insert into public.preguntas_alta (texto, orden, solo_nutricion) values
  ('¿A qué te dedicas y cuál es tu horario de trabajo o estudios (días y horas)?', 0, false),
  ('Describe un día normal en tu vida. ¿Cambia mucho un día libre?', 1, false),
  ('¿Tienes alguna lesión, actual o pasada, que te siga molestando?', 2, false),
  ('¿Tienes alguna enfermedad o tomas alguna medicación?', 3, false),
  ('¿Tienes alergias o intolerancias?', 4, false),
  ('¿Cuál es tu objetivo principal: perder grasa, ganar músculo, recomposición corporal, salud y energía o rendimiento deportivo?', 5, false),
  ('Cuéntamelo con tus palabras: ¿qué quieres conseguir y para cuándo?', 6, false),
  ('¿Cuántos días a la semana podrías entrenar y cuánto tiempo por sesión?', 7, false),
  ('¿Cuánto tiempo llevas entrenando fuerza? Si nunca lo has hecho, dímelo sin problema.', 8, false),
  ('¿Dónde vas a entrenar (gimnasio o casa) y de qué material dispones (báscula, mancuernas, bici…)?', 9, false),
  ('Describe tu rutina actual: ejercicios, días y series. Si la tienes escrita, mándame fotos por el chat.', 10, false),
  ('¿Cuántos pasos das al día de media (si lo sabes) y, del 1 al 10, cuánto te mueves en tu día a día?', 11, false),
  ('¿Usas pulsómetro o pulsera de actividad? ¿Qué modelo?', 12, false),
  ('¿Cómo te recuperas? Del 1 al 10 tras un esfuerzo muy intenso, y si sueles tener agujetas o llegas cansado/a a la siguiente sesión.', 13, false),
  ('¿A qué hora te acuestas y te levantas, cuántas horas duermes y cuánto tardas en dormirte? ¿Duermes siesta?', 14, false),
  ('¿Cómo es tu calidad de sueño (alta, normal, baja o muy fragmentada)? Antes de dormir, ¿usas pantallas o haces algo más tranquilo como leer?', 15, false),
  ('¿Cuántas comidas haces al día, a qué horas, y cuántas te gustaría hacer?', 16, true),
  ('¿Qué sueles comer en cada comida? Si no lo pesas, da una referencia (por ejemplo: un plato sopero de macarrones).', 17, true),
  ('¿Qué cambia el fin de semana? Y cuando comes fuera, ¿a dónde sueles ir y qué pides?', 18, true),
  ('¿Sigues alguna dieta ahora? ¿Te han hecho seguimiento nutricional antes?', 19, true),
  ('¿Eres goloso/a? ¿Picas entre horas? ¿En qué momento del día tienes más hambre?', 20, true),
  ('¿Cocinas y haces la compra tú? ¿Cómo cocinas normalmente (plancha, horno, freidora de aire, frito…)? ¿Tienes báscula de cocina?', 21, true),
  ('¿Qué alimentos no te gustan y cuáles no puedes comer?', 22, true),
  ('¿Qué bebes en las comidas y cuánto?', 23, true),
  ('¿Qué esperas de tu dieta (que sea estricta, que te dé libertad…)? ¿Tu trabajo o ritmo de vida te limita? Del 1 al 10, ¿cuánta variedad quieres? (1: pauta fija y sencilla · 10: elegir tú los alimentos)', 24, true),
  ('¿Tomas o has tomado suplementos? ¿Te gustaría tomar alguno, con un presupuesto razonable?', 25, true),
  ('¿Qué es lo que más valoras de un entrenador? Si has tenido antes, ¿qué echaste en falta?', 26, false),
  ('¿Qué esperas de mí en estos primeros meses?', 27, false),
  ('¿Algo más que deba saber y no te haya preguntado?', 28, false);
end $$;
