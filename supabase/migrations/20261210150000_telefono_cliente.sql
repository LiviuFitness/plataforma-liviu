-- ============================================================
-- PLATAFORMA LIVIU — Teléfono del cliente
--
-- Para que «Mensaje» abra su chat de WhatsApp directamente
-- (wa.me/34…) en vez de tener que buscar el contacto. Se guarda
-- solo con cifras y prefijo de país (34612345678). Lo edita el
-- entrenador desde la ficha (política «entrenador todo» de profiles).
-- ============================================================

alter table public.profiles add column if not exists telefono text;
