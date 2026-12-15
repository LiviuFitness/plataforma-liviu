-- ============================================================
-- Reacciones (🔥 💪 👏): ningún cliente podía reaccionar.
-- La regla comprobaba que el entreno fuese de otro mirando la tabla
-- entrenos_compartidos, pero un cliente solo puede leer SUS entrenos
-- en esa tabla (el muro se ve por una vista), así que la comprobación
-- nunca se cumplía y la base de datos rechazaba la reacción.
-- Ahora lo comprueba una función con permisos de sistema.
-- Se puede ejecutar más de una vez sin romper nada.
-- ============================================================
create or replace function public.puedo_reaccionar_a(p_entreno uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (select 1 from profiles yo where yo.id = auth.uid() and yo.visible_en_comunidad)
    and exists (
      select 1
      from entrenos_compartidos e
      join profiles autor on autor.id = e.cliente_id
      where e.id = p_entreno
        and e.cliente_id <> auth.uid()
        and autor.visible_en_comunidad
    );
$$;

revoke all on function public.puedo_reaccionar_a(uuid) from public, anon;
grant execute on function public.puedo_reaccionar_a(uuid) to authenticated;

drop policy if exists "cliente sus reacciones" on public.reacciones_entreno;
create policy "cliente sus reacciones" on public.reacciones_entreno for all
  using (cliente_id = auth.uid())
  with check (cliente_id = auth.uid() and public.puedo_reaccionar_a(entreno_id));
