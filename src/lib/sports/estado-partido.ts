import type { Fixture, FixtureStatusShort } from "./api-football";

export const TEAM_IDS = {
  barcelona: 529,
  realMadrid: 541,
} as const;

const LIVE_STATES: FixtureStatusShort[] = [
  "1H",
  "HT",
  "2H",
  "ET",
  "BT",
  "P",
  "LIVE",
];
const FINAL_STATES: FixtureStatusShort[] = ["FT", "AET", "PEN"];

export function isLive(f: Fixture) {
  return LIVE_STATES.includes(f.fixture.status.short);
}
export function isFinal(f: Fixture) {
  return FINAL_STATES.includes(f.fixture.status.short);
}
