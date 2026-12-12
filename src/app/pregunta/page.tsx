import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import ChatPanel from "@/components/chat/ChatPanel";

export const metadata: Metadata = {
  title: "Pregúntale a Reinaldo",
  description:
    "Pregunta lo que quieras de fútbol: resultados, calendario, clasificaciones y los análisis de Reinaldo. Respuestas al momento.",
  alternates: { canonical: "/pregunta" },
};

export default async function PreguntaPage() {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();

  return (
    <main className="page">
      <ChatPanel conSesion={!!user} pagina />
    </main>
  );
}
