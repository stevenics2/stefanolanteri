import { blocchiEffettivi, giornoEffettivo, versioneCalendario, type BloccoLavoro } from "./calendario";

// --- Abitudini di sonno (modificabili: poi le portiamo nelle Impostazioni) ---
const SONNO_IDEALE_MIN = 8 * 60;
const SONNO_PRIMA_DEL_TERZO_MIN = 9 * 60; // prima dei turni 3 e 4 (sveglia 9:30) si dorme volentieri 9 ore: a letto al massimo alle 00:30
const SONNO_MINIMO_MIN = 7 * 60;
const PREPARAZIONE_MIN = 60; // dalla sveglia all'inizio del turno (turno 7:00 -> sveglia 6:00)
const SVEGLIA_TARDA = 9 * 60 + 30; // prima di un turno 13:00 o 19:00 ci si sveglia verso le 9:30
const DOPO_TURNO_MIN = 90; // dopo un turno: rientro e tempo per staccare (un 4 che finisce all'1:00 -> a letto alle 2:30)
const DOPO_NOTTE_MIN = 60; // dopo una notte (finisce alle 7:00) si va a letto alle 8:00
const SVEGLIA_DOPO_NOTTE = 14 * 60 + 30; // dopo la notte ci si sveglia verso le 14:30
const NOTTE_PRIMA_ORE = 7 * 60; // riposino prima di una notte: sveglia 7 ore prima dell'inizio (01:00 -> 18:00)

const MIN_GIORNO = 24 * 60;

// Minuti assoluti (dall'1/1/1970) della mezzanotte di una data: serve per i conti a cavallo della mezzanotte.
const mezzanotte = (d: string) => {
  const [a, m, g] = d.split("-").map(Number);
  return Date.UTC(a, m - 1, g) / 60000;
};

export const hhmm = (assoluti: number) => {
  const m = ((assoluti % MIN_GIORNO) + MIN_GIORNO) % MIN_GIORNO;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

// --- Blocchi di lavoro: vengono da calendario.ts (turni importati + modifiche) ---
type Blocco = BloccoLavoro;

// --- Sonni calcolati ---
export type TipoSonno = "dopo_notte" | "riposino" | "notte";
export type Sonno = {
  tipo: TipoSonno;
  turno: string; // il turno a cui si riferisce (precede o segue)
  inizio?: number; // solo "notte" e "riposino": quando inizia quel turno (minuti assoluti)
  aLetto: number; // minuti assoluti
  sveglia: number;
  ultimoLetto?: number; // solo per "notte": l'ultimo orario che garantisce le 7 ore
  ore: number;
  corto: boolean; // meno di 7 ore (previsto: dopo la notte o prima di una notte)
};

// Sonno "normale" prima del blocco q, tenendo conto che il turno precedente finisce a `fineP` (se c'è).
function sonnoRegolare(q: Blocco, fineP: number | null): Sonno {
  const base = Math.floor(q.inizio / MIN_GIORNO) * MIN_GIORNO;
  const limite = q.inizio - PREPARAZIONE_MIN; // più tardi di così arrivo in ritardo
  const svegliaAbituale = Math.min(limite, base + SVEGLIA_TARDA);

  const vincolo = fineP === null ? -Infinity : fineP + DOPO_TURNO_MIN;
  const dalle = q.inizio - base;
  const prima3 = dalle === 13 * 60 || dalle === 19 * 60; // turni che iniziano alle 13:00 (3) o alle 19:00 (4)
  const turno2 = dalle === 7 * 60; // turno che inizia alle 7:00: sveglia alle 6:00, a letto alle 23:00 (7 ore: 22:00 è troppo presto per riuscirci)
  const ideale = prima3 ? SONNO_PRIMA_DEL_TERZO_MIN : turno2 ? SONNO_MINIMO_MIN : SONNO_IDEALE_MIN;
  const aLetto = Math.max(svegliaAbituale - ideale, vincolo);
  // Se si va a letto tardi, la sveglia slitta (fino al limite) per arrivare almeno a 7 ore.
  const sveglia = Math.min(limite, Math.max(svegliaAbituale, aLetto + SONNO_MINIMO_MIN));
  const ore = sveglia - aLetto;
  return {
    tipo: "notte",
    turno: q.turno,
    inizio: q.inizio,
    aLetto,
    sveglia,
    ultimoLetto: aLetto === svegliaAbituale - ideale ? sveglia - SONNO_MINIMO_MIN : undefined,
    ore,
    corto: ore < SONNO_MINIMO_MIN,
  };
}

function costruisciSonni(blocchi: Blocco[]): Sonno[] {
  const out: Sonno[] = [];
  blocchi.forEach((q, i) => {
    const p = i > 0 ? blocchi[i - 1] : null;
    const distanza = p ? q.inizio - p.fine : Infinity;

    // Dopo una notte: a letto alle 8:00, sveglia verso le 14:30 (meno delle 7 ore, ma è la tua abitudine).
    if (p?.notte) {
      const aLetto = p.fine + DOPO_NOTTE_MIN;
      const base = Math.floor(p.fine / MIN_GIORNO) * MIN_GIORNO;
      const sveglia = Math.min(base + SVEGLIA_DOPO_NOTTE, q.inizio - PREPARAZIONE_MIN);
      out.push({ tipo: "dopo_notte", turno: p.turno, aLetto, sveglia, ore: sveglia - aLetto, corto: sveglia - aLetto < SONNO_MINIMO_MIN });
      if (distanza < 20 * 60) return; // il prossimo blocco è lo stesso giorno: questo è l'unico sonno
    }

    // Mattina e poi notte: riposino dalle 14:30 alle 18:00 prima del turno che inizia all'1:00.
    if (q.notte && p && distanza <= 16 * 60) {
      const aLetto = p.fine + DOPO_TURNO_MIN;
      const sveglia = q.inizio - NOTTE_PRIMA_ORE;
      out.push({ tipo: "riposino", turno: q.turno, inizio: q.inizio, aLetto, sveglia, ore: sveglia - aLetto, corto: sveglia - aLetto < SONNO_MINIMO_MIN });
      return;
    }

    // Tutti gli altri casi: notte normale prima del turno.
    out.push(sonnoRegolare(q, p?.notte ? null : p ? p.fine : null));
  });
  return out.sort((a, b) => a.aLetto - b.aLetto);
}

// I sonni si ricalcolano quando cambiano i turni (una modifica, un'importazione).
let sonniVersione = -1;
let sonniCache: Sonno[] = [];
const elencoSonni = (): Sonno[] => {
  const v = versioneCalendario();
  if (v !== sonniVersione) {
    sonniCache = costruisciSonni(blocchiEffettivi());
    sonniVersione = v;
  }
  return sonniCache;
};

// I prossimi sonni (da `adessoMs` e per `giorni` giorni) con gli orari già in istanti reali, per le notifiche «è ora di andare a letto».
export type SonnoPrevisto = { tipo: TipoSonno; turno: string; aLettoMs: number; aLettoMin: number; svegliaMs: number; ore: number };
const assolutiAMs = (m: number) => {
  const d = new Date(m * 60000); // i minuti "assoluti" sono l'ora locale scritta come se fosse UTC
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()).getTime();
};
export function sonniPrevisti(adessoMs: number, giorni: number): SonnoPrevisto[] {
  const limite = adessoMs + giorni * 86_400_000;
  return elencoSonni()
    .map((s) => ({ tipo: s.tipo, turno: s.turno, aLettoMs: assolutiAMs(s.aLetto), aLettoMin: s.aLetto, svegliaMs: assolutiAMs(s.sveglia), ore: s.ore }))
    .filter((s) => s.aLettoMs > adessoMs - 12 * 3600_000 && s.aLettoMs < limite);
}
export const istanteDaMinutiAssoluti = assolutiAMs;

// --- Cosa mostrare ---
export type ConsiglioSonno = {
  sonno: Sonno;
  quando: string; // "oggi", "stanotte", "domani"
  aLetto: string;
  sveglia: string;
  ultimoLetto?: string;
  oreTxt: string;
  riga1: string; // "Domani hai il 3° turno"
  riga2: string; // "Dovresti addormentarti entro le 01:30"
  dettaglio: string; // sveglia e ore di sonno
};

const MAX_ANTICIPO_MIN = 24 * 60; // non mostrare sonni oltre le prossime 24 ore

// "oggi", "stanotte", "domani"... per un turno che inizia a `inizio` (minuti assoluti), visto da `ora`.
function giornoTurno(inizio: number, ora: number): string {
  const diff = Math.floor(inizio / MIN_GIORNO) - Math.floor(ora / MIN_GIORNO);
  const oraInizio = ((inizio % MIN_GIORNO) + MIN_GIORNO) % MIN_GIORNO;
  if (diff <= 0) return "oggi";
  if (diff === 1) return oraInizio < 5 * 60 ? "stanotte" : "domani"; // il turno 1 inizia all'1:00 della data indicata
  return diff === 2 ? "dopodomani" : `tra ${diff} giorni`;
}

const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const nomeTurno = (codice: string) => (codice.includes("+") ? `il doppio turno ${codice}` : `il ${codice}° turno`);

export function consiglioSonno(adesso: Date): ConsiglioSonno | null {
  const p = (x: number) => String(x).padStart(2, "0");
  const oggi = `${adesso.getFullYear()}-${p(adesso.getMonth() + 1)}-${p(adesso.getDate())}`;
  const ora = mezzanotte(oggi) + adesso.getHours() * 60 + adesso.getMinutes();

  const s = elencoSonni().find((x) => x.sveglia > ora);
  if (!s || s.aLetto - ora > MAX_ANTICIPO_MIN) return null;

  const giorniDiff = Math.floor(s.aLetto / MIN_GIORNO) - Math.floor(ora / MIN_GIORNO);
  const oraLetto = ((s.aLetto % MIN_GIORNO) + MIN_GIORNO) % MIN_GIORNO;
  const quando = giorniDiff <= 0 ? "oggi" : oraLetto < 6 * 60 ? "stanotte" : "domani";

  const ore = s.ore / 60;
  const oreTxt = (Math.round(ore * 2) / 2).toString().replace(".", ",");
  const aLetto = hhmm(s.aLetto);
  const sveglia = hhmm(s.sveglia);
  const turnoRiga = s.inizio !== undefined ? `${maiuscola(giornoTurno(s.inizio, ora))} hai ${nomeTurno(s.turno)}` : "";

  let riga1: string;
  let riga2: string;
  let dettaglio: string;
  if (s.tipo === "dopo_notte") {
    riga1 = "Dopo il turno di notte, riposati";
    riga2 = `Dovresti addormentarti entro le ${aLetto}`;
    dettaglio = `Sveglia verso le ${sveglia}: circa ${oreTxt} ore di sonno. Stasera non fare tardi.`;
  } else if (s.tipo === "riposino") {
    riga1 = turnoRiga;
    riga2 = `Dovresti riposare dalle ${aLetto} alle ${sveglia}`;
    dettaglio = `Circa ${oreTxt} ore di sonno, poi preparati.`;
  } else if (s.corto) {
    riga1 = turnoRiga;
    riga2 = `Puoi addormentarti alle ${aLetto}`;
    dettaglio = `Sveglia alle ${sveglia}: dormi solo circa ${oreTxt} ore. Giornata leggera.`;
  } else {
    riga1 = turnoRiga;
    riga2 = `Dovresti addormentarti entro le ${aLetto}`;
    dettaglio = s.ultimoLetto
      ? `Sveglia alle ${sveglia}: ${oreTxt} ore di sonno. Al più tardi alle ${hhmm(s.ultimoLetto)}, per arrivare a 7 ore.`
      : `Sveglia alle ${sveglia}: ${oreTxt} ore di sonno.`;
  }

  return { sonno: s, quando, aLetto, sveglia, ultimoLetto: s.ultimoLetto ? hhmm(s.ultimoLetto) : undefined, oreTxt, riga1, riga2, dettaglio };
}

// --- Silenzio per le notifiche: durante i turni (mezz'ora prima compresa) e durante il sonno ---
// `m` = minuti assoluti "locali" (come nel resto del calendario).
// Dopo un turno non sei subito a casa: strada, doccia, un po' di calma. Per un'ora (RIENTRO_DOPO_TURNO_MIN) niente notifiche e niente task proposte.
export const RIENTRO_DOPO_TURNO_MIN = 60;
const silenzioMin = (m: number) =>
  blocchiEffettivi().some((b) => m >= b.inizio - 30 && m < b.fine + RIENTRO_DOPO_TURNO_MIN) || // in turno, o in procinto di andarci, o appena uscito
  elencoSonni().some((x) => m >= x.aLetto && m < x.sveglia);

// `ms` = istante reale (ms dal 1970): si converte l'ora locale del telefono.
export function èInSilenzio(ms: number): boolean {
  const d = new Date(ms);
  return silenzioMin(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 60000 + d.getHours() * 60 + d.getMinutes());
}

// Cosa stai facendo in un istante: in turno, tra poco in turno (mezz'ora prima), a dormire, o libero.
export function situazioneAdesso(ms: number): "turno" | "prima_turno" | "sonno" | null {
  const d = new Date(ms);
  const m = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 60000 + d.getHours() * 60 + d.getMinutes();
  const blocchi = blocchiEffettivi();
  if (blocchi.some((b) => m >= b.inizio && m < b.fine)) return "turno";
  if (blocchi.some((b) => m >= b.inizio - 30 && m < b.inizio)) return "prima_turno";
  if (elencoSonni().some((x) => m >= x.aLetto && m < x.sveglia)) return "sonno";
  return null;
}

// Solo il sonno (non il turno): per i promemoria che hanno senso anche a lavoro, come la lettura.
export function èADormire(ms: number): boolean {
  const d = new Date(ms);
  const m = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 60000 + d.getHours() * 60 + d.getMinutes();
  return elencoSonni().some((x) => m >= x.aLetto && m < x.sveglia);
}

// --- Momenti liberi della giornata (né in turno, né a dormire) ---
export type Finestra = { da: number; a: number }; // minuti dalla mezzanotte

export function finestreLibere(data: string, da = 8 * 60, a = 22 * 60 + 30, minDurata = 30): Finestra[] {
  const base = mezzanotte(data);
  const out: Finestra[] = [];
  let inizio: number | null = null;
  for (let t = da; t <= a; t += 15) {
    const libero = t < a && !silenzioMin(base + t);
    if (libero && inizio === null) inizio = t;
    if (!libero && inizio !== null) {
      if (t - inizio >= minDurata) out.push({ da: inizio, a: t });
      inizio = null;
    }
  }
  return out;
}

// Quanto si dorme (minuti) prima della mattina di `data`: il sonno che finisce tra mezzanotte e mezzogiorno di quel giorno.
export function oreSonnoPrima(data: string): number | null {
  const base = mezzanotte(data);
  const s = elencoSonni().find((x) => x.sveglia >= base && x.sveglia < base + 12 * 60);
  return s ? s.ore : null;
}

// Turni e sonno di un giorno, in minuti dalla mezzanotte di quel giorno (ritagliati a 0–1440), per la timeline.
export type ImpegnoGiorno = { tipo: "turno" | "sonno"; da: number; a: number; etichetta: string; daIeri: boolean; fineDopo: boolean };
export function impegniGiorno(data: string): ImpegnoGiorno[] {
  const base = mezzanotte(data);
  const fineGiorno = base + MIN_GIORNO;
  const out: ImpegnoGiorno[] = [];
  for (const b of blocchiEffettivi()) {
    if (b.fine <= base || b.inizio >= fineGiorno) continue;
    out.push({ tipo: "turno", da: Math.max(0, b.inizio - base), a: Math.min(MIN_GIORNO, b.fine - base), etichetta: b.turno.includes("+") ? `Doppio turno ${b.turno}` : `Turno ${b.turno}`, daIeri: b.inizio < base, fineDopo: b.fine > fineGiorno });
  }
  for (const s of elencoSonni()) {
    if (s.sveglia <= base || s.aLetto >= fineGiorno) continue;
    out.push({ tipo: "sonno", da: Math.max(0, s.aLetto - base), a: Math.min(MIN_GIORNO, s.sveglia - base), etichetta: s.tipo === "riposino" ? "Riposino" : "Sonno", daIeri: s.aLetto < base, fineDopo: s.sveglia > fineGiorno });
  }
  return out.sort((x, y) => x.da - y.da);
}

// Fino a che ora, la sera, si può fare una cosa tranquilla (lettura, meditazione): fino a quando vai a letto, anche dopo la mezzanotte
// (minuti dalla mezzanotte di `data`, può superare 1440). Se non c'è un sonno previsto in serata, le 23:30.
export function limiteSerale(data: string): number {
  const base = mezzanotte(data);
  const s = elencoSonni().find((x) => x.aLetto >= base + 18 * 60 && x.aLetto <= base + 26 * 60);
  return s ? s.aLetto - base : 23 * 60 + 30;
}

// --- Quando si può cominciare una task: un'ora dopo la sveglia (mezz'ora per la meditazione) ---
export const ATTESA_DOPO_SVEGLIA_MIN = 60;
export const ATTESA_MEDITAZIONE_MIN = 30;
const SVEGLIA_RIPOSO_MIN = 9 * 60 + 30; // nei giorni senza un sonno previsto (riposo) ci si sveglia verso le 9:30

// A che ora ti svegli il giorno `data` (minuti dalla mezzanotte): la prima sveglia calcolata di quel giorno (6:00 prima del turno 2,
// 9:30 prima del 3 e del 4, 14:30 dopo la notte); nei giorni di riposo 9:30.
export function svegliaDelGiorno(data: string): number {
  const base = mezzanotte(data);
  const fine = elencoSonni()
    .filter((s) => s.sveglia > base && s.sveglia <= base + MIN_GIORNO)
    .map((s) => s.sveglia - base)
    .sort((a, b) => a - b)[0];
  return fine ?? SVEGLIA_RIPOSO_MIN;
}
export const attesaPerTask = (t: { id: string; titolo: string }) => (t.id === "meditazione" || /medit/i.test(t.titolo) ? ATTESA_MEDITAZIONE_MIN : ATTESA_DOPO_SVEGLIA_MIN);
// La prima ora in cui una task può essere suggerita quel giorno.
export const inizioUtile = (data: string, attesa = ATTESA_DOPO_SVEGLIA_MIN) => svegliaDelGiorno(data) + attesa;

// Dove finisce la giornata utile: la fine dell'ultimo momento libero (tra turni e sonno, entro le 22:30). Minuti dalla mezzanotte.
export function fineGiornataMin(data: string): number | null {
  const f = finestreLibere(data, 8 * 60, 22 * 60 + 30, 15);
  return f.length ? f[f.length - 1].a : null;
}

// Il momento libero più lungo della giornata (almeno 45 minuti): quello giusto per una task che richiede tempo.
export function finestraMigliore(data: string, minimo = 45): Finestra | null {
  const tutte = finestreLibere(data, Math.max(8 * 60, inizioUtile(data)), 22 * 60 + 30, Math.max(30, minimo));
  return tutte.reduce<Finestra | null>((m, f) => (!m || f.a - f.da > m.a - m.da ? f : m), null);
}

// --- Conflitti: un appuntamento che cade in un turno o nel sonno ---
export type Conflitto = { tipo: "turno" | "sonno" | "dati"; testo: string };

const PREPARAZIONE_TURNO_MIN = 40; // prima di un turno servono ancora un po' di tempo per mangiare e prepararsi (con 20 min di rientro: finire 1 ora prima)

// `da`/`a` = minuti dalla mezzanotte di `data` (a può superare le 24:00). `spostamento` = minuti per andare (e altrettanti per tornare).
export function conflittiAgenda(data: string, da: number, a: number, spostamento = 0): Conflitto[] {
  if (!giornoEffettivo(data)) return [{ tipo: "dati", testo: "Per quel giorno non ho i turni: non posso controllare i conflitti." }];
  const base = mezzanotte(data);
  const inizioOcc = base + da - spostamento; // partenza da casa
  const fineOcc = base + a + spostamento; // rientro a casa
  const out: Conflitto[] = [];
  for (const b of blocchiEffettivi()) {
    if (!(inizioOcc < b.fine && fineOcc > b.inizio - PREPARAZIONE_TURNO_MIN)) continue;
    const turno = `turno ${b.turno} (${hhmm(b.inizio)}–${hhmm(b.fine)})`;
    if (base + da < b.fine && base + a > b.inizio) out.push({ tipo: "turno", testo: `Cade durante il ${turno}` });
    else if (base + da >= b.fine) out.push({ tipo: "turno", testo: `Inizia troppo a ridosso del ${turno}: con ${spostamento} min di spostamento parti prima che finisca` });
    else out.push({ tipo: "turno", testo: `Finisce troppo a ridosso del ${turno}: con ${spostamento} min di rientro e il tempo per prepararti non ci arrivi` });
  }
  for (const x of elencoSonni()) {
    if (inizioOcc < x.sveglia && fineOcc > x.aLetto) {
      const nome =
        x.tipo === "dopo_notte" ? "il sonno dopo la notte" : x.tipo === "riposino" ? "il riposino prima della notte" : `il sonno prima del turno ${x.turno}`;
      out.push({ tipo: "sonno", testo: `Cade durante ${nome} (${hhmm(x.aLetto)}–${hhmm(x.sveglia)})` });
    }
  }
  return out;
}

// --- Il momento giusto per le abitudini che dipendono dal turno (minuti dalla mezzanotte di `data`) ---
const INIZIO_TURNO: Record<string, number> = { "1": 60, "2": 7 * 60, "3": 13 * 60, "4": 19 * 60 }; // il turno 1 inizia all'1:00
const MAX_FINESTRA_MIN = 120;
const accorcia = (f: Finestra | undefined): Finestra | null => (f ? { da: f.da, a: Math.min(f.a, f.da + MAX_FINESTRA_MIN) } : null);

// Meditazione: la mattina se il turno non è il 2; con il turno 2 la sera; con 2 + notte, prima del riposino pomeridiano.
export function momentoMeditazione(data: string): Finestra | null {
  const g = giornoEffettivo(data);
  if (!g) return null;
  const base = mezzanotte(data);
  const riposino = elencoSonni().find((s) => s.tipo === "riposino" && s.aLetto >= base && s.aLetto < base + MIN_GIORNO);
  if (riposino) {
    const prima = finestreLibere(data, Math.max(8 * 60, inizioUtile(data, ATTESA_MEDITAZIONE_MIN)), riposino.aLetto - base, 15).pop();
    if (prima) return { da: Math.max(prima.da, prima.a - 60), a: prima.a };
  }
  if (g.codici.includes("2")) return accorcia(finestreLibere(data, 18 * 60, 22 * 60 + 30, 15)[0]);
  return accorcia(finestreLibere(data, Math.max(8 * 60, inizioUtile(data, ATTESA_MEDITAZIONE_MIN)), 12 * 60, 15)[0]);
}

// Lettura: se lavori, nelle prime ore del turno (dalle 13:00 -> 13:30–15:00); nei giorni liberi la sera.
export function momentoLettura(data: string): Finestra | null {
  const g = giornoEffettivo(data);
  if (!g) return null;
  const turno = ["3", "4", "2", "1"].find((c) => g.codici.includes(c));
  if (turno) return { da: INIZIO_TURNO[turno] + 30, a: INIZIO_TURNO[turno] + 120 };
  return accorcia(finestreLibere(data, 19 * 60, 22 * 60 + 30, 15)[0]);
}
