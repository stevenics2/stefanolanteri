// Le navi confrontate con i tuoi turni: cosa trovi a lavoro, e una stima di quando possono chiederti uno straordinario.
//
// Le regole (dette da chi lavora in banchina):
//  - più una nave resta in banchina, più movimenti ci sono;
//  - se nei giorni in cui puoi fare straordinario (un turno in più senza conflitti di riposo) c'è una nave, è probabile che te lo chiedano;
//  - la domenica (e i festivi) i turni sono spesso scoperti: se c'è una nave, chiedono molto spesso;
//  - se lavori un giorno senza navi e il giorno dopo ne arriva una (il «giorno prima di un arrivo»), è un giorno da tenere d'occhio.
// Il sito non dice quanti container ci sono né quante gru servono: è una stima, non una certezza.
import { combinazioneValida, conModificaProvvisoria, extraConsentiti, giornoEffettivo, intervalloTurno, violazioni } from "./calendario";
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
export type TurnoConNavi = { data: string; codice: string; da: number; a: number; navi: NaveInTurno[]; contemporanee: number; chiusure: Chiusura[]; carico: number }; // chiusure = quelle del terminal che toccano il turno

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
      out.push({ data, codice, da: iv.da, a: iv.a, navi: naviNelloIntervallo(navi, iv.da, iv.a), contemporanee: massimoInsieme(navi, iv.da, iv.a), chiusure: chiusureTra(iv.da, iv.a), carico: caricoIntervallo(navi, iv.da, iv.a).punteggio });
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
const livelloDi = (p: number): Livello => (p >= 60 ? "alta" : p >= 35 ? "media" : "bassa");

// Si può aggiungere questo turno extra senza rompere le 12 ore di riposo né i doppi consentiti?
function senzaConflitti(data: string, codici: string[], extra: string[]): boolean {
  const mod: Modifica = { id: "prova", data, tipo: "straordinario", codici, ex: "", mostraEx: false, extra, creato: 0 };
  const tocca = (v: { primo: { data: string }; secondo: { data: string } }) => [dataPiù(data, -1), data, dataPiù(data, 1)].some((d) => d === v.primo.data || d === v.secondo.data);
  const prima = violazioni().filter(tocca).length;
  const dopo = conModificaProvvisoria(mod, () => violazioni().filter(tocca).length);
  return dopo <= prima;
}

// --- Il carico di un turno ---
// Si ragiona a turni, non a ore: una nave pesa quanto copre il turno. Se arriva a metà turno o verso la fine, o se finisce entro metà turno, vale molto meno
// (peso = copertura al quadrato: 100% → 1, 50% → 0,25, 25% → 0,06). Inoltre il lavoro si spalma sulla sosta: una nave che resta tanto in banchina ha meno
// lavoro per ora (volume ~ ore^0,6), quindi una nave sola ferma 4 giorni è un turno leggero; più navi insieme sommano il carico.
const TURNO_MS = 6 * ORA;
const intensita = (ore: number) => Math.pow(ore, 0.6) / ore;

type RigaCarico = { nave: Nave; copertura: number; peso: number };
function caricoSegmento(navi: Nave[], da: number, a: number): { P: number; righe: RigaCarico[] } {
  const righe: RigaCarico[] = [];
  for (const nave of navi) {
    if (nave.arrivo >= a || nave.partenza <= da) continue;
    let campioni = 0, presenti = 0;
    for (let t = da; t < a; t += 15 * 60_000) { campioni++; if (nave.arrivo <= t && nave.partenza > t && !chiusuraA(t)) presenti++; } // a terminal chiuso le navi non lavorano
    if (!presenti || !campioni) continue;
    const copertura = presenti / campioni;
    const sosta = (nave.partenza - nave.arrivo) / ORA;
    // nelle ultime 36 ore prima della partenza si chiude il lavoro (carico/scarico finale): la nave pesa di più
    const allaPartenza = (nave.partenza - (da + a) / 2) / ORA;
    const finale = allaPartenza > 0 && allaPartenza <= 36 ? 1.6 : 1;
    righe.push({ nave, copertura, peso: copertura * copertura * intensita(Math.max(sosta, 1)) * finale });
  }
  return { P: righe.reduce((t, x) => t + x.peso, 0), righe };
}
// Dal carico (≈ 0–1,2) a un punteggio 0–100.
const puntiDaCarico = (P: number) => 100 * (1 - Math.exp(-P / 0.45));

// Il carico di un intervallo fatto di uno o più turni (si fa la media dei turni).
export function caricoIntervallo(navi: Nave[], da: number, a: number): { punteggio: number; righe: RigaCarico[] } {
  const n = Math.max(1, Math.round((a - da) / TURNO_MS));
  let somma = 0;
  const per = new Map<Nave, RigaCarico>();
  for (let k = 0; k < n; k++) {
    const seg = caricoSegmento(navi, da + k * TURNO_MS, da + (k + 1) * TURNO_MS);
    somma += seg.P;
    for (const r of seg.righe) { const prec = per.get(r.nave); if (!prec || prec.copertura < r.copertura) per.set(r.nave, r); }
  }
  return { punteggio: Math.round(puntiDaCarico(somma / n)), righe: [...per.values()].sort((x, y) => y.peso - x.peso) };
}

function motiviCarico(righe: RigaCarico[], da: number, a: number): string[] {
  const out: string[] = [];
  for (const r of righe.slice(0, 2)) {
    const pct = Math.round(r.copertura * 100);
    const nome = r.nave.nome;
    if (r.copertura >= 0.9) out.push(`${nome} copre tutto il turno`);
    else if (r.nave.arrivo > da) out.push(`${nome} arriva alle ${hhmm(r.nave.arrivo)} (copre il ${pct}% del turno)`);
    else if (r.nave.partenza < a) out.push(`${nome} parte alle ${hhmm(r.nave.partenza)} (copre il ${pct}% del turno)`);
    else out.push(`${nome} copre il ${pct}% del turno`);
  }
  const forti = righe.filter((r) => r.copertura >= 0.5).length;
  if (forti >= 2) out.push(`${forti} navi insieme`);
  const sola = righe.length === 1 && (righe[0].nave.partenza - righe[0].nave.arrivo) / ORA >= 48;
  if (sola) out.push(`ferma da ${Math.round((righe[0].nave.partenza - righe[0].nave.arrivo) / ORA)} h: poco lavoro per ora`);
  return out;
}

function punteggioExtra(navi: Nave[], da: number, a: number, festa: string | null): { punteggio: number; motivi: string[] } {
  const { punteggio: base, righe } = caricoIntervallo(navi, da, a);
  if (base === 0) return { punteggio: 0, motivi: [] };
  const motivi = motiviCarico(righe, da, a);
  let punteggio = base;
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
    if (opzioni.length > 3) { // si mostrano le migliori singole e le coppie attaccate (2+3, 3+4)
      const coppie = opzioni.filter((o) => o.extra.length > 1 && o.punteggio >= 45).slice(0, 2);
      const singole = opzioni.filter((o) => o.extra.length === 1).slice(0, 2);
      opzioni.splice(0, opzioni.length, ...[...singole, ...coppie].sort((x, y) => y.punteggio - x.punteggio || x.extra.length - y.extra.length));
    }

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
    out.push({ data, livello: livelloDi(punteggio), punteggio, probabilita: probabilita(punteggio), tuoiTurni: g.codici, festa, opzioni: opzioni.slice(0, 4), vigilia });
  }
  return out;
}


// --- «Oppure»: le ripartizioni (cambi turno) ---
// Se tolgono un turno, te lo devono rimpiazzare: quindi sempre tanti turni in meno quanti in più. Succede quando alcuni tuoi turni cadono in giorni leggeri
// (poco lavoro) e più avanti ci sono giorni pesanti: il lavoro si sposta dai primi ai secondi.
export type Ripartizione = { turniDaSpostare: number; toglie: { data: string; codice: string; carico: number; motivi: string[] }[]; mette: { data: string; extra: string[]; punteggio: number; motivi: string[] }[]; punteggio: number; probabilita: number };

const CARICO_LEGGERO = 35; // sotto questo punteggio un turno è «leggero»
const CARICO_PESANTE = 50; // sopra questo un turno in più è un buon candidato

export function ripartizioniPossibili(navi: Nave[], oggi: string, adesso: number, giorni = 14): Ripartizione[] {
  const leggeri = turniConNavi(navi, oggi, giorni)
    .filter((t) => t.a > adesso && t.carico <= CARICO_LEGGERO && !giornoEffettivo(t.data)?.modifica)
    .map((t) => ({ data: t.data, codice: t.codice, carico: t.carico, motivi: motiviCarico(caricoIntervallo(navi, t.da, t.a).righe, t.da, t.a) }));
  // per ogni giorno pesante, l'opzione più forte (a parità, quella con più turni, es. 3+4 su un giorno libero)
  const perGiorno = previsioneStraordinari(navi, oggi, adesso, giorni)
    .map((g) => ({ g, o: [...g.opzioni].sort((x, y) => y.punteggio - x.punteggio || y.extra.length - x.extra.length)[0] }))
    .filter((x) => x.o && x.o.punteggio >= CARICO_PESANTE)
    .map((x) => ({ data: x.g.data, extra: x.o.extra, punteggio: x.o.punteggio, motivi: x.o.motivi }));
  if (!leggeri.length || !perGiorno.length) return [];
  const giorniTra = (a: string, b: string) => Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));

  // i giorni pesanti vicini (a meno di 2 giorni l'uno dall'altro) fanno un gruppo
  const gruppi: (typeof perGiorno)[] = [];
  for (const p of perGiorno) { const g = gruppi[gruppi.length - 1]; if (g && giorniTra(p.data, g[g.length - 1].data) <= 2) g.push(p); else gruppi.push([p]); }

  const out: Ripartizione[] = [];
  for (const mette of gruppi) {
    const giorniGruppo = new Set(mette.map((x) => x.data));
    // i turni leggeri entro 7 giorni dal gruppo, non negli stessi giorni
    const pool = leggeri.filter((l) => !giorniGruppo.has(l.data) && mette.some((p) => giorniTra(l.data, p.data) <= 7)).sort((x, y) => x.data.localeCompare(y.data));
    if (!pool.length) continue;
    const K = mette.reduce((t, x) => t + x.extra.length, 0);
    // tanti turni leggeri quanti ne servono sui giorni pesanti: i più leggeri, poi i più vicini
    const vicinanza = (l: { data: string }) => Math.min(...mette.map((p) => giorniTra(l.data, p.data)));
    const toglie = [...pool].sort((x, y) => x.carico - y.carico || vicinanza(x) - vicinanza(y)).slice(0, K).sort((x, y) => x.data.localeCompare(y.data));
    const mediaPicco = mette.reduce((t, x) => t + x.punteggio * x.extra.length, 0) / K;
    const mediaLeggero = toglie.reduce((t, x) => t + x.carico, 0) / toglie.length;
    const punteggio = Math.round(Math.min(70, Math.max(0, (mediaPicco - mediaLeggero) * 0.85)));
    if (punteggio < 20) continue;
    out.push({ toglie, mette, turniDaSpostare: K, punteggio, probabilita: probabilita(punteggio, 0.8) });
  }
  return out.sort((x, y) => x.mette[0].data.localeCompare(y.mette[0].data)).slice(0, 4);
}
