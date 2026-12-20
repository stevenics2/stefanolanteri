// Le chiusure del terminal per festività (ogni anno): in quelle ore le navi restano ferme e non si lavora, quindi non servono straordinari.
export type Chiusura = { nome: string; da: number; a: number }; // istanti reali (ms)

// [nome, giorno e ora d'inizio, giorno e ora di fine (anche nell'anno dopo)]
const CHIUSURE: { nome: string; da: [number, number, number]; a: [number, number, number, number] }[] = [
  { nome: "Natale", da: [12, 24, 19], a: [12, 25, 19, 0] },
  { nome: "Capodanno", da: [12, 31, 19], a: [1, 1, 13, 1] }, // finisce l'anno dopo
  { nome: "Primo maggio", da: [5, 1, 7], a: [5, 2, 7, 0] },
  { nome: "Ferragosto", da: [8, 15, 7], a: [8, 16, 7, 0] },
];

export function chiusureTra(da: number, a: number): Chiusura[] {
  const out: Chiusura[] = [];
  for (let anno = new Date(da).getFullYear() - 1; anno <= new Date(a).getFullYear(); anno++) {
    for (const c of CHIUSURE) {
      const inizio = new Date(anno, c.da[0] - 1, c.da[1], c.da[2]).getTime();
      const fine = new Date(anno + c.a[3], c.a[0] - 1, c.a[1], c.a[2]).getTime();
      if (fine > da && inizio < a) out.push({ nome: c.nome, da: inizio, a: fine });
    }
  }
  return out.sort((x, y) => x.da - y.da);
}

export const chiusuraA = (ms: number): Chiusura | null => chiusureTra(ms, ms + 1).find((c) => ms >= c.da && ms < c.a) ?? null;
