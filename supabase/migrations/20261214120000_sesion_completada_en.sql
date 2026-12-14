-- «Completar lo que faltó» (14 dic 2026): cuándo se completó una sesión
-- ya guardada con los ejercicios que faltaron. Solo sirve para enseñar
-- «Completada el jueves»; sin esta columna completar funciona igual.
-- Solo AÑADE una columna. Se puede ejecutar más de una vez.

alter table public.sesiones add column if not exists completada_en timestamptz;
