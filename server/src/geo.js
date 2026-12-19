// Approximate locations. Exact coordinates never leave the server for map display: they are snapped to a ~330 m grid
// cell and nudged by a fixed per-person offset inside that cell, so neighbours don't stack on one point
// and the real spot can't be recovered by watching the dot move.
import { createHash } from "node:crypto";
const CELL = 0.003;   // degrees, about 330 m
export function approx(lat, lng, seed) {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const snap = (v) => Math.floor(v / CELL) * CELL + CELL / 2;
  const h = createHash("sha256").update(String(seed)).digest();
  const nudge = (b) => (b / 255 - 0.5) * CELL * 0.5;
  return { lat: +(snap(lat) + nudge(h[0])).toFixed(5), lng: +(snap(lng) + nudge(h[1])).toFixed(5) };
}
