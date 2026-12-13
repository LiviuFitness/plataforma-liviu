/* ============================================================
   Tipos del modelo de datos (espejo del esquema de Supabase)
   ============================================================ */

export type Rol = "entrenador" | "cliente";
export type Plan = "mensual" | "trimestral";
export type Estado = "activo" | "pausado" | "baja";
export type TipoSerie = "calentamiento" | "efectiva" | "dropset" | "fallo";

export interface Perfil {
  id: string;
  rol: Rol;
  nombre: string;
  email: string;
  fecha_alta: string;
  objetivo: string | null;
  plan: Plan | null;
  estado: Estado;
  notas_entrenador: string | null;
  consentimiento_salud: string | null;
  avatar_url: string | null;
  rutina_vista_en: string | null;
  dieta_vista_en: string | null;
  chat_visto_en: string | null;
  // Datos físicos (para el auto-cálculo de macros)
  fecha_nacimiento: string | null;
  altura_cm: number | null;
  sexo: "hombre" | "mujer" | "otro" | null;
  factor_actividad: number;
  objetivo_ritmo_semanal_pct: number | null;
  visible_en_comunidad: boolean;
  /** Agenda de revisiones del entrenador (el cliente no lo ve) */
  proxima_revision?: string | null;
  revision_cada_semanas?: number;
  /** Renovación puesta a mano; desde ella se repite según el plan */
  renovacion_base?: string | null;
  /** Lo que paga en cada renovación (€); vacío = el importe de su último cobro */
  cuota_importe?: number | null;
  pausa_motivo?: string | null;
  pausa_hasta?: string | null;
}

export interface Invitacion {
  id: string;
  token: string;
  email: string;
  nombre: string;
  objetivo: string | null;
  plan: Plan | null;
  usada: boolean;
  creada_en: string;
  expira: string;
}

export interface Ejercicio {
  id: string;
  nombre: string;
  nombre_en: string | null;
  grupo_muscular: string;
  material: string | null;
  instrucciones: string | null;
  video_url: string | null;
  creado_por: string | null;
}

export interface Medida {
  id: string;
  cliente_id: string;
  fecha: string;
  peso: number | null;
  cuello: number | null;
  hombros: number | null;
  pecho: number | null;
  brazo: number | null;
  cintura: number | null;
  cadera: number | null;
  pierna: number | null;
  gemelo: number | null;
  foto_frontal_url: string | null;
  foto_lateral_url: string | null;
  foto_espalda_url: string | null;
}

/* ---- Fotos de progreso (bucket privado, URLs firmadas) ---- */

export interface FotoProgreso {
  path: string;
  url: string;
}

export interface EntradaFotosProgreso {
  id: string;
  fecha: string;
  frontal: FotoProgreso | null;
  lateral: FotoProgreso | null;
  espalda: FotoProgreso | null;
}

export interface Habito {
  id: string;
  cliente_id: string;
  nombre: string;
  icono: string;
  orden: number;
  activo: boolean;
  creado_en: string;
}

export interface HabitoRegistro {
  id: string;
  habito_id: string;
  cliente_id: string;
  fecha: string;
  completado: boolean;
}

/** Hábitos sugeridos al cliente que aún no tiene ninguno configurado. */
export const HABITOS_SUGERIDOS: { nombre: string; icono: string }[] = [
  { nombre: "Pasos", icono: "footprints" },
  { nombre: "Agua", icono: "glass-water" },
  { nombre: "Sueño", icono: "moon" },
];

/** Color por icono de hábito, para que no todos se vean del mismo azul. */
export const COLOR_ICONO_HABITO: Record<string, string> = {
  footprints: "#F2B84B",
  "glass-water": "#29ABE2",
  moon: "#9B8CF2",
  "circle-check": "#4ECB8D",
};

export interface Mensaje {
  id: string;
  cliente_id: string;
  remitente: "cliente" | "entrenador";
  texto: string;
  /** Ruta de la foto en el bucket "chat", si el mensaje lleva foto. */
  imagen?: string | null;
  creado_en: string;
}

/** Historial de ajustes de kcal aplicados en la revisión semanal. */
export interface RevisionKcal {
  id: string;
  cliente_id: string;
  dieta_id: string | null;
  kcal_anterior: number;
  kcal_nuevo: number;
  delta: number;
  motivo: string | null;
  creado_en: string;
  /** Alimentos que cambiaron (ajustes en gramos, desde oct 2026) */
  cambios?: {
    tipo: "entreno" | "descanso";
    comida: string;
    alimento: string;
    opcion: 0 | 1;
    antes: number;
    despues: number;
  }[] | null;
}

/** Pregunta del cuestionario semanal (configurable por el entrenador). */
export interface PreguntaRevision {
  id: string;
  texto: string;
  orden: number;
  activa: boolean;
}

/** Respuesta del cliente a una pregunta, para la semana (lunes) indicada. */
export interface RespuestaRevision {
  id: string;
  cliente_id: string;
  pregunta_id: string;
  semana: string;
  respuesta: string;
  creado_en: string;
}

/** Respuesta con el texto de la pregunta embebido (vista del entrenador). */
export interface RespuestaRevisionConPregunta {
  id: string;
  semana: string;
  respuesta: string;
  creado_en: string;
  preguntas_revision: { texto: string } | null;
}

/** Pregunta del cuestionario de alta (una sola vez, en el onboarding). */
export interface PreguntaAlta {
  id: string;
  texto: string;
  orden: number;
  activa: boolean;
  /** Solo para clientes con nutrición: «Solo entrenamiento» no la ve
   * (falta si no se ha aplicado la migración del 13-dic) */
  solo_nutricion?: boolean;
}

/** Respuesta del cliente a una pregunta de alta. */
export interface RespuestaAlta {
  id: string;
  cliente_id: string;
  pregunta_id: string;
  respuesta: string;
  creado_en: string;
}

/** Respuesta de alta con el texto de la pregunta embebido (vista del entrenador). */
export interface RespuestaAltaConPregunta {
  id: string;
  respuesta: string;
  creado_en: string;
  preguntas_alta: { texto: string } | null;
}

export interface Alerta {
  cliente_id: string;
  nombre: string;
  tipo: string;
  mensaje: string;
  rutina_id: string | null;
  semana_destino: number | null;
}

export interface DietaComida {
  id: string;
  dieta_id: string;
  orden: number;
  nombre: string;
  descripcion_libre: string | null;
}

export interface Dieta {
  id: string;
  cliente_id: string | null;
  es_plantilla: boolean;
  nombre: string | null;
  kcal_obj: number;
  prot_obj: number;
  carb_obj: number;
  gras_obj: number;
  activa: boolean;
  tipo: "entreno" | "descanso";
  /** Dieta 01, 02… (como sus pestañas Dieta_XX) */
  numero?: number | null;
  motivo?: string | null;
  /** null = su dieta de siempre; con texto = dieta por turno (Mañanas, Noches…) */
  variante?: string | null;
  dieta_comidas?: DietaComida[];
}

/* ---- Estructura de rutina en la interfaz (editor) ---- */

export interface SerieUI {
  tipo: TipoSerie;
  kg: string; // texto en el editor; se convierte a número al guardar
  reps: string;
  rir: string;
}

export interface EjercicioUI {
  ejercicio_id: string;
  nombre: string;
  grupo_muscular: string;
  /** Gif propio o vídeo de YouTube. Opcional: el editor del entrenador
   * construye estos objetos sin él. */
  video_url?: string | null;
  descanso_seg: number;
  notas: string;
  series: SerieUI[];
  grupoSuperserie: string | null;
}

export interface DiaUI {
  id: string;
  orden: number;
  nombre: string;
  semana: number;
  /** Día extra (cardio, MMA…): no cuenta en el objetivo semanal ni entra
   * en la rotación de "el que toca"; si se hace, suma como entreno. */
  opcional?: boolean;
  ejercicios: EjercicioUI[];
}

export interface RutinaUI {
  id: string;
  nombre: string;
  notas: string | null;
  /** Objetivo del mesociclo (cabecera de su Excel) */
  objetivo?: string | null;
  semana_actual: number;
  dias: DiaUI[];
}

/* Etiquetas y colores de los tipos de serie (estilo Hevy del prototipo v2) */
export const INFO_TIPO_SERIE: Record<
  TipoSerie,
  { etiqueta: string; color: string }
> = {
  // "Efectiva" es la inmensa mayoría de las series de cualquier sesión:
  // si llevara el mismo cian que el resto de acciones de la pantalla
  // (el check, los enlaces...), ese color deja de significar nada y todo
  // se ve "del mismo azul". Un gris neutro para lo normal deja el cian
  // reservado para lo que de verdad importa.
  calentamiento: { etiqueta: "Calent.", color: "#6B7680" },
  efectiva: { etiqueta: "Efectiva", color: "#8FA6B3" },
  dropset: { etiqueta: "Dropset", color: "#E2B429" },
  fallo: { etiqueta: "Al fallo", color: "#E25529" },
};

/** Colores fijos de cada macronutriente, para reconocerlos de un
 * vistazo (dieta del cliente, editor del entrenador, plantillas…). */
export const INFO_MACRO = {
  proteina: { etiqueta: "Proteína", color: "#F2617A" },
  carbohidratos: { etiqueta: "Carbohidratos", color: "#F5C24C" },
  grasas: { etiqueta: "Grasas", color: "#4ECB8D" },
} as const;

export const ORDEN_TIPOS: TipoSerie[] = [
  "calentamiento",
  "efectiva",
  "dropset",
  "fallo",
];

export const OBJETIVOS = [
  "Pérdida de grasa",
  "Ganancia muscular",
  "Recomposición",
  "Salud general",
];

/* Grupos musculares del método de Liviu (como en su SUMMARY_MESO) */
export const GRUPOS_MUSCULARES = [
  "Pectoral",
  "Dorsales",
  "Trapecio",
  "Lumbares",
  "Deltoides Lateral",
  "Deltoides Posterior",
  "Deltoides Anterior",
  "Bíceps",
  "Tríceps",
  "Antebrazo",
  "Abdomen",
  "Cuádriceps",
  "Isquiosurales",
  "Glúteos",
  "Aductores",
  "Gemelos",
];

/** Una dieta del cliente en su historial (Dieta 01, 02… como sus pestañas) */
export interface DietaHistorial {
  id: string;
  numero: number | null;
  tipo: "entreno" | "descanso";
  kcal_obj: number;
  prot_obj: number;
  carb_obj: number;
  gras_obj: number;
  activa: boolean;
  creada_en: string;
  motivo: string | null;
}

/** Suplemento pautado al cliente: pasa solo a cada dieta nueva */
export interface Suplemento {
  id: string;
  cliente_id: string;
  nombre: string;
  pauta: string | null;
  orden: number;
}
