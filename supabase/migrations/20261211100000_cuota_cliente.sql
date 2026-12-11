-- ============================================================
-- Cuota de cada cliente (la columna «Cuota» de la tabla de clientes,
-- como en la hoja INGRESOS / CLIENTES). Solo AÑADE una columna vacía:
-- no cambia ni borra nada. Mientras esté vacía, la tabla usa el importe
-- del último cobro apuntado. El tipo (mensual / trimestral) ya existe
-- en profiles.plan y las fechas salen de fecha_alta / renovacion_base.
-- Se puede ejecutar más de una vez sin romper nada.
-- ============================================================
alter table public.profiles
  add column if not exists cuota_importe numeric(8, 2) check (cuota_importe is null or cuota_importe > 0);

comment on column public.profiles.cuota_importe is
  'Lo que paga en cada renovación (€). Vacío = el importe de su último cobro.';
