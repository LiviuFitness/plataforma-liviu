-- ============================================================
-- Gimnasios del cliente y aviso de fin de descanso (26-nov-2026)
--
-- 1. gimnasios: cada cliente puede entrenar en varios (Inlinia,
--    Synergym…). Cada uno guarda los agujeros de su banco por grados
--    ({"30": 3, "45": 4}), porque cada banco es distinto.
-- 2. sesiones.gimnasio_id: dónde se hizo cada entreno. Con él, los
--    kilos de referencia ("Hace 4 días…") salen del mismo gimnasio.
-- 3. avisos_descanso: el descanso que está corriendo con el móvil
--    bloqueado. El servidor espera y, si la fila sigue igual (no ha
--    vuelto a la app), manda el aviso. Solo la toca el servidor.
-- ============================================================

create table if not exists public.gimnasios (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 40),
  agujeros jsonb not null default '{}'::jsonb,
  orden integer not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists gimnasios_cliente_idx on public.gimnasios (cliente_id);

alter table public.gimnasios enable row level security;

drop policy if exists "cliente gestiona sus gimnasios" on public.gimnasios;
create policy "cliente gestiona sus gimnasios" on public.gimnasios for all
  using (cliente_id = auth.uid()) with check (cliente_id = auth.uid());

drop policy if exists "entrenador todo gimnasios" on public.gimnasios;
create policy "entrenador todo gimnasios" on public.gimnasios for all
  using (public.es_entrenador()) with check (public.es_entrenador());

alter table public.sesiones
  add column if not exists gimnasio_id uuid references public.gimnasios (id) on delete set null;

create table if not exists public.avisos_descanso (
  cliente_id uuid primary key references public.profiles (id) on delete cascade,
  token uuid not null,
  fin timestamptz not null,
  creado_en timestamptz not null default now()
);
-- Sin políticas: nadie la lee ni la escribe desde la app, solo el servidor
alter table public.avisos_descanso enable row level security;
