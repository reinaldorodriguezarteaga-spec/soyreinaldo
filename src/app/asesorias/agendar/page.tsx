import { estadoAgenda } from "@/lib/cal/reserva";
import { clienteServicio } from "@/lib/quiniela-liga/jornada-datos";
import Link from "next/link";
import { stripe } from "@/lib/stripe/server";
import { esAsesoriaPagada } from "@/lib/stripe/compra";

export const metadata = {
  title: "Agendar tu asesoría | Soy Reinaldo",
};

const CAL_USERNAME = "reinaldo-rodriguez-gv2402";

export default async function AgendarPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id } = await searchParams;

  if (!session_id) {
    return <Invalid reason="Falta la referencia de pago." />;
  }

  let paid = false;
  let customerEmail: string | null = null;
  try {
    const session = await stripe.checkout.sessions.retrieve(session_id, {
      expand: ["line_items"],
    });
    // Solo una asesoría cobrada con su precio: una donación u otro pago
    // pagado NO abre el calendario (auditoría del 15-dic).
    paid = esAsesoriaPagada(session, process.env.STRIPE_ASESORIA_PRICE_ID);
    customerEmail = session.customer_details?.email ?? null;
  } catch {
    return <Invalid reason="No encontramos esa sesión de pago." />;
  }

  if (!paid) {
    return (
      <Invalid reason="El pago aún no se ha confirmado. Si lo acabas de hacer, recarga la página en unos segundos." />
    );
  }

  // Esperamos al registro de Stripe para que el webhook de Cal tenga una fila que actualizar.
  const configurada = Boolean(process.env.CAL_WEBHOOK_SECRET);
  const db = clienteServicio();
  const resultado = db ? await db.from("consultations")
    .select("booked_at, scheduled_at, refunded_at")
    .eq("stripe_checkout_session_id", session_id)
    .maybeSingle() : null;
  if (!resultado || resultado.error) {
    return <Invalid reason="No hemos podido comprobar el estado del pago. Recarga en unos segundos." />;
  }
  const consulta = resultado.data;
  const estado = estadoAgenda(configurada, consulta);
  if (estado === "reembolsada") {
    return <Invalid reason="El pago de esta asesoría se reembolsó. Esta compra ya no permite reservar una cita." />;
  }
  if (estado === "pendiente") {
    return <Invalid reason="Pago confirmado. Aún no hemos podido comprobar tu reserva. Recarga en unos segundos." />;
  }
  if (estado === "reservada") {
    const fecha = consulta?.scheduled_at && new Intl.DateTimeFormat("es-ES", {
      dateStyle: "long", timeStyle: "short", timeZone: "Europe/Madrid",
    }).format(new Date(consulta.scheduled_at));
    return (
      <main className="page">
        <section className="phero">
          <div className="wrap">
            <h1 className="phero__title">Ya tienes tu cita{fecha && ` (${fecha}, hora de Madrid)`}.</h1>
            <p className="phero__lede">Para cambiarla usa el enlace del correo de confirmación.</p>
          </div>
        </section>
      </main>
    );
  }

  const embedUrl = new URL(`https://cal.com/${CAL_USERNAME}`);
  if (configurada) embedUrl.searchParams.set("metadata[session_id]", session_id);
  if (customerEmail) embedUrl.searchParams.set("email", customerEmail);
  embedUrl.searchParams.set("embed", "true");

  return (
    <main className="page">
      <section className="phero">
        <div className="wrap">
          <p className="eyebrow">✓ Pago confirmado</p>
          <h1 className="phero__title">
            Elige <span style={{ color: "var(--accent)" }}>día y hora</span>
            <span className="dot">.</span>
          </h1>
          <p className="phero__lede">
            Selecciona un hueco que te encaje. Recibirás email de confirmación
            con el link de la videollamada y podrás cambiar la cita hasta 24h
            antes.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap" style={{ maxWidth: 880 }}>
          <div
            className="panel"
            style={{ overflow: "hidden" }}
          >
            <iframe
              src={embedUrl.toString()}
              title="Calendario de reserva"
              className="h-[700px] w-full bg-white"
              allow="camera; microphone; fullscreen; clipboard-write"
            />
          </div>

          <p className="hint" style={{ marginTop: 24 }}>
            ¿Problemas con el calendario?{" "}
            <Link href="/contacto" style={{ color: "var(--accent)" }}>
              Escríbeme con tu referencia de pago
            </Link>{" "}
            y lo agendamos a mano.
          </p>
          <p className="mono" style={{ marginTop: 8, color: "var(--text-dim)" }}>
            Referencia: {session_id.slice(0, 20)}…
          </p>
        </div>
      </section>
    </main>
  );
}

function Invalid({ reason }: { reason: string }) {
  return (
    <main className="page">
      <div className="wrap">
        <div className="statewrap">
          <div className="statecard" style={{ textAlign: "left" }}>
            <div className="notice notice--err">
              <p style={{ fontWeight: 700, margin: 0 }}>
                No se puede agendar.
              </p>
              <p style={{ margin: "8px 0 0" }}>{reason}</p>
            </div>
            <Link
              href="/asesorias"
              className="mono"
              style={{
                display: "inline-block",
                marginTop: 24,
                color: "var(--text-dim)",
              }}
            >
              ← Volver a la asesoría
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
