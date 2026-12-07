-- «Hoy» como bandeja, etiquetas y pausa (7 dic 2026)
--
-- 1. Pausa con motivo y fecha de vuelta. El estado sigue siendo
--    profiles.estado = 'pausado' (lo que ya existía); esto solo añade
--    por qué y hasta cuándo. El aviso diario lo reactiva ese día.
-- 2. Etiquetas por cliente («Lesión hombro», «De viaje»…). Van en su
--    propia tabla porque son notas tuyas: el cliente no las ve.
-- 3. Tareas de «Hoy» que marcas con ✓ o apartas a mañana.
-- Se puede ejecutar más de una vez sin romper nada.

alter table public.profiles add column if not exists pausa_motivo text;
alter table public.profiles add column if not exists pausa_hasta date;

create table if not exists public.cliente_etiquetas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  texto text not null,
  color text not null default 'azul',
  creado_en timestamptz not null default now(),
  unique (cliente_id, texto)
);
alter table public.cliente_etiquetas enable row level security;
drop policy if exists "entrenador gestiona etiquetas" on public.cliente_etiquetas;
create policy "entrenador gestiona etiquetas" on public.cliente_etiquetas
  for all using (public.es_entrenador()) with check (public.es_entrenador());

create table if not exists public.tareas_hoy (
  clave text not null,
  fecha date not null,
  estado text not null check (estado in ('hecha', 'manana')),
  creado_en timestamptz not null default now(),
  primary key (clave, fecha)
);
alter table public.tareas_hoy enable row level security;
drop policy if exists "entrenador gestiona tareas de hoy" on public.tareas_hoy;
create policy "entrenador gestiona tareas de hoy" on public.tareas_hoy
  for all using (public.es_entrenador()) with check (public.es_entrenador());
