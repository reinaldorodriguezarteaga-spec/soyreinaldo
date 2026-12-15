import { it, expect } from "vitest";
import { evolucion } from "../evolucion";
import { enlaceInvitacion, type ClubLeague } from "../league-utils";

it("ordena las jornadas jugadas y conserva los puntos sin recalcular el baremo", () => {
  const filas = [{ matchday: 7, puntos: 6 }, { matchday: 2, puntos: 3 }];
  const { barras } = evolucion(filas);
  expect(barras.map(b => [b.jornada, b.puntos, b.alto])).toEqual([[2, 3, 45], [7, 6, 90]]);
  expect(filas[0].matchday).toBe(7);
});

it("admite jornadas sin puntos y valores bajo el eje", () => {
  expect(evolucion([]).barras).toEqual([]);
  expect(evolucion([{ matchday: 1, puntos: 0 }]).barras[0].alto).toBe(0);
  const { barras, base } = evolucion([{ matchday: 1, puntos: -3 }]);
  expect(barras[0].y).toBeGreaterThan(base);
});

it("reserva la invitación al admin de la liga, también en la pública", () => {
  const liga: ClubLeague = { id: "1", name: "Liga", description: null, code: "A/B", role: "member", isPublic: false };
  expect(enlaceInvitacion(null)).toBeNull();
  for (const isPublic of [true, false]) {
    expect(enlaceInvitacion({ ...liga, isPublic })).toBeNull();
    expect(enlaceInvitacion({ ...liga, isPublic, role: "admin" })).toBe("/unirse/A%2FB");
  }
});
