import Image from "next/image";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { inicioClave, textoClave } from "@/lib/clave-partido";
import { EditorClave, TextoClave } from "./ClavePartidoCliente";
import Hora from "@/components/Hora";

type Partido = { fixtureId: number; slug: string };

async function leer(fixtureId: number) {
  const db = await createClient();
  return db.from("claves_partido").select("texto, publicado_at, editado_at")
    .eq("fixture_id", fixtureId).maybeSingle();
}

export async function AvanceClave({ fixtureId, slug }: Partido) {
  const { data } = await leer(fixtureId);
  if (!data) return null;
  return (
    <Link className="block min-w-0 truncate text-sm" href={`/liga/${slug}/partido/${fixtureId}#clave`}>
      <strong>La clave de Reinaldo</strong> · {inicioClave(data.texto)}
    </Link>
  );
}

export async function ClavePartido({ fixtureId, slug }: Partido) {
  const [{ data, error }, admin] = await Promise.all([leer(fixtureId), requireAdmin()]);
  if (error || (!data && !admin)) return null;
  const fecha = data?.editado_at ?? data?.publicado_at;
  const editar = !!data;

  async function guardar(_: string, datos: FormData) {
    "use server";
    const usuario = await requireAdmin();
    if (!usuario) return "Solo el administrador puede publicar la clave.";
    const texto = textoClave(datos.get("texto"));
    if (!texto) return "Escribe entre 20 y 600 caracteres.";
    const db = await createClient();
    const tabla = db.from("claves_partido");
    const campos = { texto, autor: usuario.id };
    const consulta = editar
      ? tabla.update({ ...campos, editado_at: new Date().toISOString() }).eq("fixture_id", fixtureId)
      : tabla.insert({ ...campos, fixture_id: fixtureId });
    const { error } = await consulta.select("fixture_id").single();
    if (error) return "No se pudo guardar la clave. Vuelve a intentarlo.";
    revalidatePath(`/liga/${slug}/partido/${fixtureId}`);
    revalidatePath("/");
    return "";
  }

  if (!data) {
    return (
      <details id="clave" key={fixtureId} className="mx-auto mt-2 max-w-2xl text-left">
        <summary className="w-fit cursor-pointer list-none text-sm text-text-dim hover:underline">
          ＋ Añadir la clave de Reinaldo (opcional)
        </summary>
        <EditorClave guardar={guardar} />
      </details>
    );
  }

  return (
    // 15-dic (dueño): «se ve muy grande». Ahora es una cita compacta: avatar
    // pequeño, título en una línea y el texto cortado a 3 líneas con «Leer más».
    <aside id="clave" className="clave">
      <header className="clave__cab">
        <Image src="/branding/avatar.jpg" width={28} height={28} alt="" className="rounded-full" />
        <h2>La clave de Reinaldo</h2>
        {fecha && <time dateTime={fecha}>
          {data?.editado_at && "Editada · "}
          <Hora fecha={fecha} opciones={{ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }} />
        </time>}
      </header>
      <TextoClave key={fixtureId} texto={data.texto} />
      {admin && <EditorClave key={fecha} texto={data.texto} guardar={guardar} />}
    </aside>
  );
}
