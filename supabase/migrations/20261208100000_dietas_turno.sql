-- ============================================================
-- PLATAFORMA LIVIU — Dietas por turno (Óscar: Dieta 1 · Mañanas · Noches)
--  · dietas.variante: null = su dieta de siempre (la que usan Inicio,
--    Hoy, revisiones, ajustes y «Nuevo meso»). Con texto = una dieta
--    extra que el cliente elige en Mi dieta según su turno.
--  · Las de turno se guardan con activa = false para que nada de lo
--    que busca «la dieta activa» las coja por error.
-- ============================================================

alter table public.dietas add column if not exists variante text;

create index if not exists idx_dietas_variante
  on public.dietas (cliente_id) where variante is not null;
