-- ------------------------------------------------------------
-- Mensajes guardados (WhatsApp): los textos que el entrenador manda
-- a menudo, con huecos que se rellenan con lo de cada cliente
-- ({nombre}, {días sin apuntar}, {meso}…). Salen al tocar «Mensaje»
-- en Hoy y en la ficha, y se editan en Ajustes.
--
-- `clave` marca los cuatro que la app elige sola según cómo va el
-- cliente (bienvenida, renovacion, no_apunta, fin_meso); los que añade
-- el entrenador van sin clave. Si la tabla no existe o está vacía, la
-- app usa los cuatro de partida que lleva en el código.
-- ------------------------------------------------------------

create table if not exists public.mensajes_guardados (
  id uuid primary key default gen_random_uuid(),
  clave text unique check (clave in ('bienvenida', 'renovacion', 'no_apunta', 'fin_meso')),
  titulo text not null check (length(trim(titulo)) > 0),
  texto text not null check (length(trim(texto)) > 0),
  orden integer not null default 0,
  creado_en timestamptz not null default now()
);

alter table public.mensajes_guardados enable row level security;

drop policy if exists "entrenador todo" on public.mensajes_guardados;
create policy "entrenador todo" on public.mensajes_guardados for all
  using (es_entrenador()) with check (es_entrenador());

-- Los cuatro de partida, solo si faltan (se puede volver a ejecutar).
insert into public.mensajes_guardados (clave, titulo, texto, orden)
values
  ('bienvenida', 'Bienvenida',
   '¡Hola {nombre}, ya estás dentro de LIVIU! 🙌 Ya tienes en la app tu rutina y tu dieta: échale un ojo y apunta tu primer entreno. Cualquier duda, me escribes 💪', 0),
  ('renovacion', 'Renovación',
   'Hola {nombre}, te recuerdo que el {fecha de renovación} renuevas tu plan {plan} 📅. Si seguimos igual, no tienes que hacer nada; si quieres cambiar algo, dímelo antes 🙌', 1),
  ('no_apunta', 'No apunta',
   'Hola {nombre}, ¿todo bien? Llevas {días sin apuntar} días sin apuntar entreno en la app. Si te cuesta encajarlo o hay que ajustar algo, dímelo y lo cambiamos 💪', 2),
  ('fin_meso', 'Fin de meso',
   '{nombre}, estás en la semana {semana} de {total} del {meso}: ¡ya casi lo tienes! 🔥 Te voy preparando el siguiente. ¿Cómo te has notado? ¿Algún ejercicio que quieras cambiar?', 3)
on conflict (clave) do nothing;
