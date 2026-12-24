import { CONTACTO_LEGAL, TITULAR } from "@/lib/legal";

export const metadata = {
  alternates: { canonical: "/lienzo/privacidad" },
  title: "Política de Privacidad de Lienzo | Soy Reinaldo",
  description:
    "Lienzo, el editor de diseños por capas, funciona sin cuenta y sin enviar datos. Si entras con tu cuenta de Soy Reinaldo, guarda una copia de tus diseños en la nube.",
};

const lastUpdated = "20 de diciembre de 2026";

export default function LienzoPrivacidadPage() {
  const correo = <a href={`mailto:${CONTACTO_LEGAL}`}>{CONTACTO_LEGAL}</a>;
  return (
    <main className="page">
      <section className="phero">
        <div className="wrap">
          <p className="eyebrow">Lienzo · Legal</p>
          <h1 className="phero__title">
            Política de Privacidad de Lienzo<span className="dot">.</span>
          </h1>
          <p className="phero__lede">Última actualización: {lastUpdated}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap" style={{ maxWidth: 760 }}>
          <div className="legal">
            <section>
              <h2>1. Resumen</h2>
              <p>
                <strong>Lienzo funciona sin cuenta y, así, no recoge ningún dato</strong>: todo lo
                que haces se queda en tu dispositivo. No tiene anuncios, ni analíticas, ni
                rastreadores. Si tú decides <strong>entrar con tu cuenta de Soy Reinaldo</strong>,
                la app guarda una copia de tus diseños en esa cuenta para que no los pierdas (punto
                4). Además, la app comprueba si hay una versión nueva (punto 5).
              </p>
            </section>

            <section>
              <h2>2. Responsable</h2>
              <p>
                La app Lienzo la publica <strong>{TITULAR.nombre}</strong>, NIF {TITULAR.nif},
                con domicilio en {TITULAR.domicilio}. Contacto: {correo}.
              </p>
            </section>

            <section>
              <h2>3. Tus fotos y tus proyectos</h2>
              <ul>
                <li>
                  Las fotos que añades y los diseños que creas se guardan en el almacenamiento de la
                  app, dentro de tu dispositivo. Sin cuenta, no se suben a ningún sitio.
                </li>
                <li>
                  <strong>Quitar el fondo con IA</strong> usa el recorte de sujetos que trae iOS
                  (iOS 17 o posterior) y se hace dentro del dispositivo: la foto nunca sale de tu
                  iPhone o iPad.
                </li>
                <li>
                  Si borras la app, se borran con ella los proyectos del dispositivo. Para no
                  perderlos, entra con tu cuenta o usa «Exportar todo».
                </li>
              </ul>
            </section>

            <section>
              <h2>4. Cuenta y copia en la nube (opcional)</h2>
              <ul>
                <li>
                  <strong>Qué se guarda</strong>: tu email (para enviarte el código de acceso y
                  reconocer tu cuenta) y tus diseños y plantillas, con las fotos y vídeos que
                  contienen.
                </li>
                <li>
                  <strong>Para qué</strong>: solo para guardar la copia y devolvértela en otro
                  dispositivo o si reinstalas la app. No se usa para publicidad ni se comparte con
                  nadie, y yo no miro tus diseños.
                </li>
                <li>
                  <strong>Dónde</strong>: en la base de datos y el almacenamiento de Soy Reinaldo
                  (Supabase, servidores en la Unión Europea). El código de acceso se envía por email
                  con Resend. Cada cuenta solo puede leer sus propios archivos.
                </li>
                <li>
                  <strong>La cuenta es la de soyreinaldo.com</strong>: si no la tenías, se crea al
                  entrar por primera vez, y vale también para la web. Allí se aplica además la{" "}
                  <a href="/privacidad">política de privacidad de la web</a>.
                </li>
                <li>
                  <strong>Borrar la cuenta</strong>: en Lienzo, «Cuenta» → «Borrar mi cuenta». Se
                  borran la cuenta de Soy Reinaldo y todos los diseños, fotos y vídeos guardados en la
                  nube, al momento. Los diseños que tengas en el dispositivo se quedan allí. Si solo
                  cierras sesión, la copia en la nube se conserva.
                </li>
              </ul>
            </section>

            <section>
              <h2>5. Actualizaciones</h2>
              <p>
                Cuando abres Lienzo, la app consulta en un servidor público (alojado en Vercel) si
                hay una versión más nueva del editor y, si la hay, la descarga para usarla la próxima
                vez que la abras. Esa consulta solo pide un archivo: no lleva tus fotos, tus diseños,
                ningún identificador tuyo ni ningún otro dato de la app. Como cualquier servidor web,
                el proveedor puede registrar de forma técnica y temporal la dirección IP desde la que
                llega la petición; yo no uso esos registros para nada.
              </p>
            </section>

            <section>
              <h2>6. Permisos que pide la app</h2>
              <ul>
                <li>
                  <strong>Fotos</strong>: para elegir las fotos que quieres usar y para guardar en tu
                  carrete las imágenes que descargas. Solo se lee lo que eliges tú.
                </li>
                <li>
                  <strong>Cámara</strong>: solo si eliges hacer una foto para añadirla a tu diseño. La
                  foto se queda en la app, como cualquier otra.
                </li>
                <li>
                  <strong>Compartir</strong>: cuando exportas una copia de un proyecto (.json), se
                  abre el menú de compartir de iOS y eres tú quien decide a dónde va.
                </li>
              </ul>
            </section>

            <section>
              <h2>7. Menores</h2>
              <p>
                Sin cuenta, la app no recoge datos de nadie. La cuenta de Soy Reinaldo sigue las
                condiciones de edad de la web.
              </p>
            </section>

            <section>
              <h2>8. Cambios y contacto</h2>
              <p>
                Si cambia lo que la app hace con tus datos, actualizaré esta página antes de
                publicar esa versión. Para cualquier duda o para ejercer tus derechos (acceso,
                rectificación, supresión…): {correo}.
              </p>
            </section>
          </div>
        </div>
      </section>
    </main>
  );
}
