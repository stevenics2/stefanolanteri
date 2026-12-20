// Le navi confrontate con i tuoi turni: cosa trovi a lavoro, e una stima di quando possono chiederti uno straordinario.
//
// Le regole (dette da chi lavora in banchina):
//  - più una nave resta in banchina, più movimenti ci sono;
//  - se nei giorni in cui puoi fare straordinario (un turno in più senza conflitti di riposo) c'è una nave, è probabile che te lo chiedano;
//  - la domenica (e i festivi) i turni sono spesso scoperti: se c'è una nave, chiedono molto spesso;
//  - se lavori un giorno senza navi e il giorno dopo ne arriva una (il «giorno prima di un arrivo»), è un giorno da tenere d'occhio.
// Il sito non dice quanti container ci sono né quante gru servono: è una stima, non una certezza.
import { conModificaProvvisoria, extraConsentiti, giornoEffettivo, intervalloTurno, violazioni } from "./calendario";
import { chiusuraA, chiusureTra, type Chiusura } from "./chiusure";
import { dataPiù, oggiLocale } from "./date";
import type { Nave } from "./navi";
import type { Modifica } from "./tipi";

const ORA = 3_600_000;

// --- Domeniche e festivi (Pasqua e Pasquetta compresi; a Trieste anche San Giusto, il 3 novembre) ---
function pasqua(anno: number): string {
  const a = anno % 19, b = Math.floor(anno / 100), c = anno % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31), giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anno}-${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
}
const FISSI = ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "11-03", "12-08", "12-25", "12-26"];
export function motivoFesta(data: string): string | null {
  const anno = Number(data.slice(0, 4));
  if (new Date(anno, Number(data.slice(5, 7)) - 1, Number(data.slice(8))).getDay() === 0) return "domenica";
  if (FISSI.includes(data.slice(5))) return "festivo";
  const p = pasqua(anno);
  return data === dataPiù(p, 1) ? "Pasquetta" : null;
}

// --- Cosa trovi a lavoro ---
export type RuoloNave = "arriva" | "parte" | "in banchina";
export type NaveInTurno = { nave: Nave; ruolo: RuoloNave; ore: number }; // ore = quanto resta dentro il turno
export type TurnoConNavi = { data: string; codice: string; da: number; a: number; navi: NaveInTurno[]; contemporanee: number; chiusure: Chiusura[] }; // chiusure = quelle del terminal che toccano il turno

export function naviNelloIntervallo(navi: Nave[], da: number, a: number): NaveInTurno[] {
  return navi
    .filter((n) => n.arrivo < a && n.partenza > da)
    .map((nave) => ({
      nave,
      ruolo: (nave.arrivo >= da ? "arriva" : nave.partenza <= a ? "parte" : "in banchina") as RuoloNave,
      ore: (Math.min(a, nave.partenza) - Math.max(da, nave.arrivo)) / ORA,
    }))
    .sort((x, y) => x.nave.arrivo - y.nave.arrivo);
}

function massimoInsieme(navi: Nave[], da: number, a: number): number {
  let max = 0;
  for (let t = da; t < a; t += 15 * 60_000) if (!chiusuraA(t)) max = Math.max(max, navi.filter((n) => n.arrivo <= t && n.partenza > t).length);
  return max;
}

// I turni che lavori nei prossimi `giorni` giorni, con le navi che trovi.
export function turniConNavi(navi: Nave[], oggi: string, giorni = 14): TurnoConNavi[] {
  const out: TurnoConNavi[] = [];
  for (let i = 0; i < giorni; i++) {
    const data = dataPiù(oggi, i);
    const g = giornoEffettivo(data);
    if (!g || g.codici.length === 0) continue;
    for (const codice of [...g.codici].sort()) {
      const iv = intervalloTurno(data, codice);
      if (!iv) continue;
      out.push({ data, codice, da: iv.da, a: iv.a, navi: naviNelloIntervallo(navi, iv.da, iv.a), contemporanee: massimoInsieme(navi, iv.da, iv.a), chiusure: chiusureTra(iv.da, iv.a) });
    }
  }
  return out;
}

// Dal punteggio (0–100) a una percentuale: curva a «S», sempre tra 3% e 90% (non si dice mai «certo»). È una stima di partenza, non ancora tarata sui tuoi straordinari veri
// (si tarerà con l'archivio delle navi). `fattore` < 1 per i casi più difficili da prevedere (gli scambi di turno).
export const probabilita = (punteggio: number, fattore = 1): number => Math.round(Math.min(90, Math.max(3, 100 / (1 + Math.exp(-(punteggio * fattore - 60) / 16)))));

// --- Gli straordinari che potrebbero chiederti ---
export type Livello = "alta" | "media" | "bassa";
export type OpzioneExtra = { extra: string[]; da: number; a: number; punteggio: number; probabilita: number; motivi: string[] };
// Un giorno: le opzioni di turno extra (dalla più probabile), oppure solo la vigilia di un arrivo.
export type PrevisioneGiorno = { data: string; livello: Livello; punteggio: number; probabilita: number; tuoiTurni: string[]; festa: string | null; opzioni: OpzioneExtra[]; vigilia: string | null };

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const ore = (n: number) => `${Math.round(n)} h`;
const livelloDi = (p: number): Livello => (p >= 60 ? "alta" : p >= 35 ? "media" : "bassa");

// Si può aggiungere questo turno extra senza rompere le 12 ore di riposo né i doppi consentiti?
function senzaConflitti(data: string, codici: string[], extra: string[]): boolean {
  const mod: Modifica = { id: "prova", data, tipo: "straordinario", codici, ex: "", mostraEx: false, extra, creato: 0 };
  const tocca = (v: { primo: { data: string }; secondo: { data: string } }) => [dataPiù(data, -1), data, dataPiù(data, 1)].some((d) => d === v.primo.data || d === v.secondo.data);
  const prima = violazioni().filter(tocca).length;
  const dopo = conModificaProvvisoria(mod, () => violazioni().filter(tocca).length);
  return dopo <= prima;
}

function punteggioExtra(navi: Nave[], da: number, a: number, festa: string | null): { punteggio: number; motivi: string[] } {
  const dentro = naviNelloIntervallo(navi, da, a);
  let coperti = 0, campioni = 0;
  for (let t = da; t < a; t += 15 * 60_000) { campioni++; if (!chiusuraA(t) && navi.some((n) => n.arrivo <= t && n.partenza > t)) coperti++; } // con il terminal chiuso le navi non lavorano
  const copertura = campioni ? coperti / campioni : 0;
  if (copertura === 0) return { punteggio: 0, motivi: [] };
  const insieme = massimoInsieme(navi, da, a);
  const lunga = dentro.reduce((m, x) => Math.max(m, (x.nave.partenza - x.nave.arrivo) / ORA), 0); // più resta in banchina, più movimenti
  const evento = dentro.find((x) => x.ruolo !== "in banchina");
  const nomi = dentro.slice(0, 2).map((x) => x.nave.nome).join(" e ") + (dentro.length > 2 ? ` +${dentro.length - 2}` : "");
  const motivi = [`${nomi} in banchina per ${ore((copertura * (a - da)) / ORA)} del turno`];
  let punteggio = 55 * copertura;
  if (insieme >= 2) { punteggio += Math.min(24, 12 * (insieme - 1)); motivi.push(`${insieme} navi insieme`); }
  if (lunga >= 12) { punteggio += 15 * Math.min(1, lunga / 36); motivi.push(`si ferma a lungo (${ore(lunga)} in banchina)`); }
  if (evento) { punteggio += 8; motivi.push(`${evento.ruolo === "arriva" ? "arriva" : "parte"} ${evento.nave.nome} alle ${hhmm(evento.ruolo === "arriva" ? evento.nave.arrivo : evento.nave.partenza)}`); }
  if (festa) { punteggio = punteggio * 1.5 + 15; motivi.push(`${festa}: turno spesso scoperto`); }
  return { punteggio: Math.min(100, Math.round(punteggio)), motivi };
}

export function previsioneStraordinari(navi: Nave[], oggi: string, adesso: number, giorni = 14): PrevisioneGiorno[] {
  const out: PrevisioneGiorno[] = [];
  for (let i = 0; i < giorni; i++) {
    const data = dataPiù(oggi, i);
    const g = giornoEffettivo(data);
    if (!g || (g.modifica?.tipo === "assenza" && g.riposo)) continue; // niente straordinari in ferie o malattia
    const festa = motivoFesta(data);
    const riposo = g.codici.length === 0;
    // i turni extra possibili: uno solo su un giorno di lavoro (forma un doppio consentito); su un giorno libero anche due attaccati
    const scelte: string[][] = riposo ? [["1"], ["2"], ["3"], ["4"], ["2", "3"], ["3", "4"]] : extraConsentiti(g.codici).map((c) => [c]);
    const opzioni: OpzioneExtra[] = [];
    for (const extra of scelte) {
      const iv = extra.map((c) => intervalloTurno(data, c)!);
      const da = Math.min(...iv.map((x) => x.da)), a = Math.max(...iv.map((x) => x.a));
      if (a <= adesso) continue; // già passato
      if (!senzaConflitti(data, [...new Set([...g.codici, ...extra])], extra)) continue;
      const { punteggio, motivi } = punteggioExtra(navi, da, a, festa);
      if (punteggio >= 20) opzioni.push({ extra, da, a, punteggio, probabilita: probabilita(punteggio), motivi });
    }
    opzioni.sort((x, y) => y.punteggio - x.punteggio || x.extra.length - y.extra.length);

    // il giorno prima di un arrivo: lavori, nei tuoi turni non c'è nessuna nave, e il giorno dopo ne arriva una
    let vigilia: string | null = null;
    if (!riposo && opzioni.length === 0) {
      const mieNavi = g.codici.some((c) => { const iv = intervalloTurno(data, c)!; return naviNelloIntervallo(navi, iv.da, iv.a).length > 0; });
      const domani = dataPiù(data, 1);
      const inizioLavoro = (n: Nave) => { const c = chiusuraA(n.arrivo); return c ? c.a : n.arrivo; }; // se arriva a terminal chiuso, comincia alla riapertura
      const arriva = navi.filter((n) => oggiLocale(new Date(inizioLavoro(n))) === domani).sort((x, y) => inizioLavoro(x) - inizioLavoro(y))[0];
      if (!mieNavi && arriva) vigilia = `domani alle ${hhmm(inizioLavoro(arriva))} ${inizioLavoro(arriva) !== arriva.arrivo ? "(dopo la chiusura) " : ""}arriva ${arriva.nome}`;
    }
    const punteggio = opzioni[0]?.punteggio ?? (vigilia ? (festa ? 40 : 30) : 0);
    if (punteggio < 20) continue;
    out.push({ data, livello: livelloDi(punteggio), punteggio, probabilita: probabilita(punteggio), tuoiTurni: g.codici, festa, opzioni: opzioni.slice(0, 3), vigilia });
  }
  return out;
}

// --- Scambi di turno (più difficili da prevedere) ---
// Es. «un 3+4 oggi al posto del 3 di domani» (anticipo) o «oggi libero e domani 3+4 al posto del 3 di oggi» (posticipo):
// succede quando in un giorno c'è molto lavoro e nell'altro poco. Si propongono solo se i riposi e i doppi restano in regola.
export type ScambioTurno = { tipo: "anticipo" | "posticipo"; data: string; altraData: string; extra: string; perso: string; punteggio: number; probabilita: number; motivi: string[] };

function unico(g: ReturnType<typeof giornoEffettivo>): string | null {
  return g && !g.modifica && g.codici.length === 1 ? g.codici[0] : null; // giorni normali con un solo turno
}

export function scambiPossibili(navi: Nave[], oggi: string, adesso: number, giorni = 14): ScambioTurno[] {
  const out: ScambioTurno[] = [];
  for (let i = 0; i < giorni; i++) {
    const d1 = dataPiù(oggi, i), d2 = dataPiù(oggi, i + 1);
    const g1 = giornoEffettivo(d1), g2 = giornoEffettivo(d2);
    const a = unico(g1), b = unico(g2);
    if (!a || !b) continue;
    const pressione = (data: string, codici: string[]) => { const iv = codici.map((c) => intervalloTurno(data, c)!); return punteggioExtra(navi, Math.min(...iv.map((x) => x.da)), Math.max(...iv.map((x) => x.a)), motivoFesta(data)); };
    // una direzione: `piu` prende il turno extra, `meno` lo perde
    const prova = (tipo: "anticipo" | "posticipo", piu: string, codPiu: string, meno: string, codMeno: string) => {
      for (const e of extraConsentiti([codPiu])) {
        const ivE = intervalloTurno(piu, e)!;
        if (ivE.a <= adesso) continue;
        const ps = pressione(piu, [e]), pm = pressione(meno, [codMeno]);
        if (ps.punteggio < 35 || pm.punteggio > 25) continue;
        const mods: Modifica[] = [
          { id: "p1", data: piu, tipo: "cambio_azienda", codici: [codPiu, e].sort(), ex: codPiu, mostraEx: false, creato: 0 },
          { id: "p2", data: meno, tipo: "cambio_azienda", codici: [], ex: codMeno, mostraEx: false, creato: 0 },
        ];
        const tocca = (v: { primo: { data: string }; secondo: { data: string } }) => [dataPiù(piu, -1), piu, meno, dataPiù(meno, 1)].some((d) => d === v.primo.data || d === v.secondo.data);
        const prima = violazioni().filter(tocca).length;
        if (conModificaProvvisoria(mods, () => violazioni().filter(tocca).length) > prima) continue;
        const punteggio = Math.round(Math.min(70, ps.punteggio * 0.6 + (25 - pm.punteggio) * 0.4));
        out.push({ tipo, data: piu, altraData: meno, extra: e, perso: codMeno, punteggio, probabilita: probabilita(punteggio, 0.75), motivi: [...ps.motivi.slice(0, 2), pm.punteggio === 0 ? `il turno ${codMeno} di ${meno.slice(8)}/${meno.slice(5, 7)} è senza navi` : `il turno ${codMeno} di ${meno.slice(8)}/${meno.slice(5, 7)} è leggero`] });
      }
    };
    prova("anticipo", d1, a, d2, b); // oggi più lavoro, domani libero
    prova("posticipo", d2, b, d1, a); // domani più lavoro, oggi libero
  }
  // per ogni coppia di giorni, la proposta più forte
  const migliori = new Map<string, ScambioTurno>();
  for (const x of out) { const k = [x.data, x.altraData].sort().join("|"); if (!migliori.has(k) || migliori.get(k)!.punteggio < x.punteggio) migliori.set(k, x); }
  return [...migliori.values()].sort((x, y) => x.data.localeCompare(y.data)).slice(0, 5);
}
