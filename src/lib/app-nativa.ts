/**
 * Plugin propio de la app 1.4 (`AppNativa`, iOS y Android): le pasa al widget
 * el equipo favorito y pide la valoración nativa de la tienda. Va por
 * `window.Capacitor`, sin dependencias: en el navegador y en las apps
 * anteriores a la 1.4 no hace nada.
 */
type PluginAppNativa = {
  guardarEquipo(o: { equipo: number | null }): Promise<void>;
  pedirValoracion(): Promise<void>;
  /** Solo Android: «Iniciar sesión con Google» nativo (Credential Manager). */
  entrarConGoogle?: (o: { nonce: string }) => Promise<{ idToken?: string; cancelado?: boolean }>;
};
type CapacitorGlobal = {
  isPluginAvailable?: (n: string) => boolean;
  getPlatform?: () => string;
  Plugins?: Record<string, unknown>;
};

/** El plugin, solo en la app de Android 1.4+ (para el login con Google). */
export function appNativaAndroid(): PluginAppNativa | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (cap?.getPlatform?.() !== "android") return null;
  return appNativa();
}

export function appNativa(): PluginAppNativa | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isPluginAvailable?.("AppNativa")) return null;
  return (cap.Plugins?.AppNativa as PluginAppNativa | undefined) ?? null;
}

const CLAVE = "app-valoracion";
/** Momentos buenos antes de pedirla la primera vez. */
const MOMENTOS = 3;
/** Días mínimos entre una petición y la siguiente. */
const ESPERA_DIAS = 60;

type Registro = { momentos: number; ultima: number | null };

/**
 * Apunta un momento bueno (reto del día con puntos, acierto…) y, al tercero,
 * pide la valoración. Como mucho una vez cada 60 días; además Apple la enseña
 * solo 3 veces al año y decide él si sale o no. Nunca tras un fallo.
 */
export function momentoBueno(): void {
  const plugin = appNativa();
  if (!plugin) return;
  let r: Registro = { momentos: 0, ultima: null };
  try {
    r = { ...r, ...(JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as Partial<Registro>) };
  } catch {}
  r.momentos += 1;
  const ahora = Date.now();
  const toca = r.momentos >= MOMENTOS && (r.ultima == null || ahora - r.ultima > ESPERA_DIAS * 86_400_000);
  if (toca) {
    r = { momentos: 0, ultima: ahora };
    // Un respiro: que se vea antes el resultado.
    setTimeout(() => void plugin.pedirValoracion().catch(() => {}), 1500);
  }
  try {
    localStorage.setItem(CLAVE, JSON.stringify(r));
  } catch {}
}
