-- Revisiones hechas (11 nov 2026)
--
-- Deja constancia de cada revisión que cierra el entrenador en la pestaña
-- Revisiones, también las que acaban "sin cambios" (antes solo se
-- recordaban en el móvil donde se marcaban). Una fila por cliente y
-- semana (el lunes de esa semana). El cliente no la ve.
-- Se puede ejecutar más de una vez sin romper nada.

create table if not exists public.revisiones_hechas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  semana date not null,
  delta_kcal integer not null default 0,
  subidas integer not null default 0,
  mensaje boolean not null default false,
  nota text,
  creado_en timestamptz not null default now(),
  unique (cliente_id, semana)
);

alter table public.revisiones_hechas enable row level security;

drop policy if exists "entrenador gestiona revisiones hechas" on public.revisiones_hechas;
create policy "entrenador gestiona revisiones hechas" on public.revisiones_hechas
  for all using (public.es_entrenador()) with check (public.es_entrenador());
