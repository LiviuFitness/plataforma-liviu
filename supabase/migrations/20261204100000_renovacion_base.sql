-- Fecha de renovación que pones tú a mano (clientes traspasados, o si
-- cambia el día de cobro). Desde ella se repite cada 1 o 3 meses según
-- el plan. Sin ella, se cuenta desde fecha_alta como hasta ahora.
alter table public.profiles add column if not exists renovacion_base date;
