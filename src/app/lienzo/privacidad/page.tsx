import { CONTACTO_LEGAL, TITULAR } from "@/lib/legal";

export const metadata = {
  alternates: { canonical: "/lienzo/privacidad" },
  title: "Política de Privacidad de Lienzo | Soy Reinaldo",
  description:
    "Lienzo, el editor de diseños por capas para iPhone y iPad, no recoge ni envía ningún dato: tus fotos y proyectos se quedan en tu dispositivo.",
};

const lastUpdated = "9 de diciembre de 2026";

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
                <strong>Lienzo no recoge ningún dato.</strong> No tiene cuentas, ni anuncios, ni
                analíticas, ni rastreadores. Lo único que hace por internet es comprobar si hay una
                versión nueva de la app, y todo lo que haces se queda en tu iPhone o iPad.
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
                  Las fotos que añades y los diseños que creas se guardan solo en el almacenamiento
                  de la app, dentro de tu dispositivo. No se suben a ningún sitio y yo no tengo
                  acceso a ellos.
                </li>
                <li>
                  <strong>Quitar el fondo con IA</strong> usa el recorte de sujetos que trae iOS
                  (iOS 17 o posterior) y se hace dentro del dispositivo: la foto nunca sale de tu
                  iPhone o iPad.
                </li>
                <li>
                  Si borras la app, se borran con ella todos tus proyectos.
                </li>
              </ul>
            </section>

            <section>
              <h2>4. Actualizaciones</h2>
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
              <h2>5. Permisos que pide la app</h2>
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
              <h2>6. Menores</h2>
              <p>
                Como la app no recoge datos de nadie, tampoco recoge datos de menores.
              </p>
            </section>

            <section>
              <h2>7. Cambios y contacto</h2>
              <p>
                Si alguna vez la app empezara a tratar datos, actualizaré esta página antes de
                publicar esa versión. Para cualquier duda: {correo}.
              </p>
            </section>
          </div>
        </div>
      </section>
    </main>
  );
}
