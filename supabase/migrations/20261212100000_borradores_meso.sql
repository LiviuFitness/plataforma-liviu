-- Borradores de mesociclo guardados en la cuenta del entrenador (12 dic 2026)
--
-- El creador de mesociclo guardaba el borrador solo en el navegador donde
-- se empezaba. Con esta tabla se guarda en la cuenta: se puede empezar en
-- el ordenador y seguir en el móvil, y no se pierde al cambiar de
-- navegador. Uno por cliente; se borra al crear el mesociclo.
-- Solo AÑADE una tabla nueva: no cambia ni borra nada de lo que hay.
-- El cliente no lo ve (solo el entrenador). Se puede ejecutar más de una
-- vez sin romper nada.

create table if not exists public.borradores_meso (
  cliente_id uuid primary key references public.profiles (id) on delete cascade,
  datos jsonb not null,
  actualizado_en timestamptz not null default now()
);
alter table public.borradores_meso enable row level security;
drop policy if exists "entrenador gestiona borradores de meso" on public.borradores_meso;
create policy "entrenador gestiona borradores de meso" on public.borradores_meso
  for all using (public.es_entrenador()) with check (public.es_entrenador());
