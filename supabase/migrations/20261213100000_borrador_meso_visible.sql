-- El cliente puede ver el meso que se le está preparando (13 dic 2026)
--
-- Hasta ahora el borrador del creador de mesociclo solo lo veía el
-- entrenador. Con esta columna, el entrenador decide (interruptor
-- «Enseñar a …» en el creador) si el cliente lo ve en su Inicio como
-- «Tu próximo meso», solo para mirar: no se puede entrenar hasta que se
-- crea de verdad.
-- Solo AÑADE una columna (apagada por defecto) y un permiso de lectura:
-- no cambia ni borra nada. Se puede ejecutar más de una vez.

alter table public.borradores_meso
  add column if not exists visible_cliente boolean not null default false;

drop policy if exists "cliente ve su borrador de meso si se lo enseñan" on public.borradores_meso;
create policy "cliente ve su borrador de meso si se lo enseñan" on public.borradores_meso
  for select using (cliente_id = auth.uid() and visible_cliente);
