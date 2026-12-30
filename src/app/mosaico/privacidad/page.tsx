import { CONTACTO_LEGAL, TITULAR } from "@/lib/legal";

export const metadata = {
  alternates: { canonical: "/mosaico/privacidad" },
  title: "Política de Privacidad de Mosaico 360 | Soy Reinaldo",
  description:
    "Mosaico 360, la cámara de fotos panorámicas y 360 para iPhone, no recoge datos: tus fotos se quedan en tu iPhone y, si tú lo activas, se copian en tu propio iCloud.",
};

const lastUpdated = "30 de diciembre de 2026";

const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

export default function MosaicoPrivacidadPage() {
  const correo = <a href={`mailto:${CONTACTO_LEGAL}`}>{CONTACTO_LEGAL}</a>;
  return (
    <main className="page">
      <section className="phero">
        <div className="wrap">
          <p className="eyebrow">Mosaico 360 · Legal</p>
          <h1 className="phero__title">
            Política de Privacidad de Mosaico 360<span className="dot">.</span>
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
                <strong>Tus fotos son tuyas.</strong> Se quedan en tu iPhone y, solo si tú lo
                activas, se copian en tu propio iCloud. Yo no las recibo ni puedo verlas. La app no
                tiene cuentas, publicidad ni seguimiento.
              </p>
            </section>

            <section>
              <h2>2. Responsable</h2>
              <p>
                La app Mosaico 360 la publica <strong>{TITULAR.nombre}</strong>, NIF {TITULAR.nif},
                con domicilio en {TITULAR.domicilio}. Contacto: {correo}.
              </p>
              <p>
                Esta política es solo para Mosaico 360. La web soyreinaldo.com y sus otras apps
                tienen la suya.
              </p>
            </section>

            <section>
              <h2>3. Qué datos recojo</h2>
              <p>
                Ninguno. La app no envía tus fotos ni ningún otro dato a mis servidores, y no usa
                herramientas de estadísticas ni de publicidad.
              </p>
            </section>

            <section>
              <h2>4. Qué usa la app en tu iPhone</h2>
              <ul>
                <li>
                  <strong>Cámara</strong>: para hacer las fotos que forman la imagen.
                </li>
                <li>
                  <strong>Sensores de movimiento</strong>: para saber hacia dónde apuntas y colocar
                  cada foto en su sitio.
                </li>
                <li>
                  <strong>Fotos</strong>: solo si guardas una imagen en tu carrete. La app puede
                  añadir imágenes, pero no ver las que ya tienes.
                </li>
                <li>
                  <strong>Ajustes de la app</strong>: por ejemplo, el modo o la lente que elegiste la
                  última vez. Se guardan en tu iPhone.
                </li>
              </ul>
              <p>
                La app no pide tu ubicación. Junto a cada foto guarda la dirección a la que apuntaba
                el móvil, porque la necesita para montar la imagen. Puedes cambiar los permisos
                cuando quieras en los Ajustes del iPhone.
              </p>
            </section>

            <section>
              <h2>5. Copia en iCloud (opcional)</h2>
              <p>
                Si activas la copia, la foto montada y sus originales se guardan en tu cuenta de
                iCloud y ocupan tu espacio. Yo no tengo acceso a ella. Apple trata esos datos según{" "}
                <a href="https://www.apple.com/es/legal/privacy/" {...ext}>
                  su propia política de privacidad
                </a>
                .
              </p>
              <p>
                Si desactivas la copia, dejan de copiarse fotos nuevas, y las que ya estaban en
                iCloud se conservan hasta que las borres.
              </p>
            </section>

            <section>
              <h2>6. Cuando compartes una foto</h2>
              <p>
                Si compartes o exportas una imagen, la recibe la persona o la app que tú elijas. A
                partir de ahí se aplican sus propias condiciones.
              </p>
            </section>

            <section>
              <h2>7. Informes de Apple</h2>
              <p>
                Si en los ajustes de tu iPhone aceptaste compartir datos con los desarrolladores,
                Apple puede enviarme informes de fallos y estadísticas de uso de la app. No incluyen
                tus fotos ni me dicen quién eres. Puedes desactivarlo en Ajustes, en el apartado de
                privacidad y seguridad.
              </p>
            </section>

            <section>
              <h2>8. Cuánto tiempo se guardan y cómo borrarlas</h2>
              <p>
                Tus fotos se guardan hasta que tú las borras. Al borrar una foto en la app, si tiene
                copia, puedes elegir entre quitarla solo del iPhone o también de iCloud. Si borras la
                app, desaparecen las fotos guardadas en el iPhone; las copias de iCloud se conservan.
              </p>
            </section>

            <section>
              <h2>9. Tus derechos</h2>
              <p>
                Como no recibo tus datos, no tengo ninguno que consultar, corregir o borrar: lo
                controlas todo desde tu iPhone y tu iCloud. Si me escribes, usaré tu correo solo para
                responderte. Si crees que algo no se ha hecho bien, puedes reclamar ante la{" "}
                <a href="https://www.aepd.es" {...ext}>
                  Agencia Española de Protección de Datos
                </a>
                .
              </p>
            </section>

            <section>
              <h2>10. Cambios</h2>
              <p>
                Si cambia lo que la app hace con tus datos, por ejemplo si añade cuentas de usuario,
                actualizaré esta página antes de publicar esa versión.
              </p>
            </section>
          </div>
        </div>
      </section>
    </main>
  );
}
