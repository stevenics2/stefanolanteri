// Le navi del Trieste Marine Terminal (arrivi e partenze): le legge il server di Keepway dal sito del terminal, qui si chiede l'elenco.
export type Nave = {
  nome: string;
  viaggio: string | null;
  agente: string;
  arrivo: number; // ETB: quando attracca (ms)
  partenza: number; // ETD: quando riparte (ms)
  ricezione: number | null; // da quando si ricevono i container
  consegna: number | null; // da quando si consegnano
};
export type ElencoNavi = { navi: Nave[]; controllato: number; fallito: number | null };

const CHIAVE = "keepway.navi";

export function naviInCache(): ElencoNavi | null {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE) ?? "null") as ElencoNavi | null;
  } catch {
    return null;
  }
}

export async function scaricaNavi(aggiorna = false): Promise<ElencoNavi | null> {
  const r = await fetch(aggiorna ? "/api/navi?aggiorna=1" : "/api/navi", { cache: "no-store" });
  if (!r.ok) throw new Error("Navi non raggiungibili");
  const d = (await r.json()) as Partial<ElencoNavi> & { vuoto?: boolean };
  if (d.vuoto || !Array.isArray(d.navi)) return null;
  const e: ElencoNavi = { navi: d.navi, controllato: d.controllato ?? Date.now(), fallito: d.fallito ?? null };
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(e));
  } catch {
    // pazienza
  }
  return e;
}
