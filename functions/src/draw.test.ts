import { test } from "node:test";
import assert from "node:assert/strict";
import { drawCycle, DrawError } from "./draw.js";

const six = ["anna", "ben", "clara", "david", "eva", "felix"];
const couples = [
  { a: "anna", b: "ben" },
  { a: "clara", b: "david" },
  { a: "eva", b: "felix" },
];

function assertSingleCycle(map: Map<string, string>, uids: string[]) {
  assert.equal(map.size, uids.length);
  assert.deepEqual([...map.values()].sort(), [...uids].sort(), "jeder wird genau einmal beschenkt");
  // Vom ersten aus durchlaufen: muss alle besuchen, bevor er zurückkommt.
  const seen = new Set<string>();
  let cur = uids[0];
  while (!seen.has(cur)) {
    seen.add(cur);
    cur = map.get(cur)!;
  }
  assert.equal(cur, uids[0]);
  assert.equal(seen.size, uids.length, "ein einziger großer Kreis");
}

test("jeder ist genau einmal Schenker und einmal Wünscher, niemand zieht sich selbst", () => {
  for (let i = 0; i < 500; i++) {
    const map = drawCycle(six);
    assertSingleCycle(map, six);
    for (const [santa, recipient] of map) assert.notEqual(santa, recipient);
  }
});

test("keine gegenseitigen Paare (A->B und B->A)", () => {
  for (let i = 0; i < 500; i++) {
    const map = drawCycle(six);
    for (const [santa, recipient] of map) assert.notEqual(map.get(recipient), santa);
  }
});

test("Paare ziehen sich nie gegenseitig", () => {
  for (let i = 0; i < 2000; i++) {
    const map = drawCycle(six, couples);
    assertSingleCycle(map, six);
    for (const { a, b } of couples) {
      assert.notEqual(map.get(a), b);
      assert.notEqual(map.get(b), a);
    }
  }
});

test("alle erlaubten Zuordnungen kommen vor (Zufall ist nicht festgefahren)", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 3000; i++) {
    const map = drawCycle(six, couples);
    for (const [s, r] of map) seen.add(`${s}>${r}`);
  }
  // 6 Personen * 4 mögliche Empfänger (nicht sich selbst, nicht Partner)
  assert.equal(seen.size, 24);
});

test("weniger als 3 Teilnehmer -> Fehler", () => {
  assert.throws(() => drawCycle(["a", "b"]), DrawError);
});

test("unmögliche Ausschlüsse -> verständlicher Fehler", () => {
  assert.throws(() => drawCycle(["a", "b", "c"], [{ a: "a", b: "b" }]), DrawError);
});
