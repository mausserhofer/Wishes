import { randomInt } from "node:crypto";

/** Zwei Personen, die sich gegenseitig nicht ziehen dürfen (z. B. ein Paar). */
export interface Exclusion {
  a: string;
  b: string;
}

export class DrawError extends Error {}

/** Fisher-Yates-Mischen mit kryptografisch sicherem Zufall. */
function shuffle<T>(items: T[], rand: (max: number) => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Zieht einen großen Kreis: Jede Person beschenkt die nächste in einer
 * zufälligen Reihenfolge. Dadurch ist garantiert:
 *  - niemand zieht sich selbst,
 *  - es gibt keine Paare, die sich gegenseitig beschenken (ab 3 Personen),
 *  - fällt jemand aus, übernimmt sein Schenker einfach dessen Wünscher.
 *
 * Ausschlüsse gelten in beide Richtungen. Es wird so lange neu gemischt,
 * bis kein Ausschluss verletzt ist (Rejection Sampling => alle gültigen
 * Kreise sind gleich wahrscheinlich).
 *
 * @returns Map Schenker-UID -> Wünscher-UID
 */
export function drawCycle(
  uids: string[],
  exclusions: Exclusion[] = [],
  rand: (max: number) => number = randomInt,
  maxTries = 20000,
): Map<string, string> {
  const unique = [...new Set(uids)];
  if (unique.length !== uids.length) {
    throw new DrawError("Doppelte Teilnehmer in der Liste.");
  }
  if (unique.length < 3) {
    throw new DrawError("Für die Ziehung braucht es mindestens 3 Teilnehmer.");
  }

  const forbidden = new Set<string>();
  for (const { a, b } of exclusions) {
    forbidden.add(`${a}>${b}`);
    forbidden.add(`${b}>${a}`);
  }

  for (let attempt = 0; attempt < maxTries; attempt++) {
    const order = shuffle(unique, rand);
    const valid = order.every(
      (santa, i) => !forbidden.has(`${santa}>${order[(i + 1) % order.length]}`),
    );
    if (valid) {
      return new Map(order.map((santa, i) => [santa, order[(i + 1) % order.length]]));
    }
  }

  throw new DrawError(
    "Mit diesen Ausschlüssen (Paaren) ist keine Ziehung möglich. Bitte die Paare anpassen.",
  );
}
