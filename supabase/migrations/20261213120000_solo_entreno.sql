-- «Solo entrenamiento»: clientes sin servicio de nutrición. No ven nada
-- de dieta en su app. Se marca al invitar (pasa solo a su perfil al
-- darse de alta) o en su ficha.

alter table public.invitaciones add column if not exists solo_entreno boolean not null default false;
alter table public.profiles add column if not exists solo_entreno boolean not null default false;

-- Al crear el perfil de un cliente, se copia de su invitación. Va en un
-- disparador aparte para no tocar gestionar_nuevo_usuario().
create or replace function public.copiar_solo_entreno()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.rol = 'cliente' and not new.solo_entreno then
    select coalesce(i.solo_entreno, false) into new.solo_entreno
    from public.invitaciones i
    where lower(i.email) = lower(new.email)
    order by i.creada_en desc
    limit 1;
    new.solo_entreno := coalesce(new.solo_entreno, false);
  end if;
  return new;
end;
$$;

drop trigger if exists al_crear_perfil_solo_entreno on public.profiles;
create trigger al_crear_perfil_solo_entreno
  before insert on public.profiles
  for each row execute function public.copiar_solo_entreno();
