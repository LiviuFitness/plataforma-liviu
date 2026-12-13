-- Testimonios: al final del informe de fin de meso, si el meso fue bien,
-- el cliente puntúa (1-5) y deja su opinión, y decide si el entrenador
-- puede usar el texto en su web y redes. Uno por cliente y meso.
-- Con 3 estrellas o menos no se pide permiso: solo lo ve el entrenador.
-- Solo AÑADE una tabla. Se puede ejecutar más de una vez.

create table if not exists public.testimonios (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.profiles (id) on delete cascade,
  rutina_id uuid references public.rutinas (id) on delete set null,
  estrellas smallint not null check (estrellas between 1 and 5),
  texto text not null default '',
  permiso_publicar boolean not null default false,
  -- resumen del meso al opinar: «Mesociclo 4 · −4,1 kg · +13 % banca»
  resumen text not null default '',
  visto_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (cliente_id, rutina_id)
);
create index if not exists idx_testimonios_creado on public.testimonios (creado_en desc);

alter table public.testimonios enable row level security;

drop policy if exists "entrenador todo testimonios" on public.testimonios;
create policy "entrenador todo testimonios" on public.testimonios for all
  using (public.es_entrenador()) with check (public.es_entrenador());

drop policy if exists "cliente ve sus testimonios" on public.testimonios;
create policy "cliente ve sus testimonios" on public.testimonios for select
  using (cliente_id = auth.uid());

drop policy if exists "cliente deja su testimonio" on public.testimonios;
create policy "cliente deja su testimonio" on public.testimonios for insert
  with check (cliente_id = auth.uid() and (estrellas > 3 or not permiso_publicar));
