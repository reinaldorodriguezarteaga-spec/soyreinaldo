import { expect, it } from "vitest";
import { fusionarParcial } from "../hoy";
import type { HomeWidgetData } from "../widget-data";

const grupo = (slug: string) => ({ competition: { slug, name: slug }, live: [], finishedToday: [] });
const prev: HomeWidgetData = {
  groups: ["laliga", "premier", "champions"].map(grupo),
  actualizado: Date.parse("2026-12-15T22:58Z"), parcial: false,
  needsPolling: false, proximoSaque: null, finVentana: null,
};
const nuevo = { ...prev, parcial: true, groups: [grupo("premier"), grupo("mls")] };

it("añade al final solo los grupos ausentes, en su orden anterior", () => {
  const { groups } = fusionarParcial(prev, nuevo);
  expect(groups).toEqual([...nuevo.groups, prev.groups[0], prev.groups[2]]);
  expect(groups[0]).toBe(nuevo.groups[0]);
});

it("no arrastra grupos al cruzar la medianoche de Madrid", () => {
  const otro = { ...nuevo, actualizado: Date.parse("2026-12-15T23:01Z") };
  expect(fusionarParcial(prev, otro)).toBe(otro);
});

it("respeta una respuesta completa", () => {
  const completo = { ...nuevo, parcial: false };
  expect(fusionarParcial(prev, completo)).toBe(completo);
});
