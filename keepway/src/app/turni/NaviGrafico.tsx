"use client";

import { useEffect, useRef } from "react";
import type { Nave } from "@/lib/navi";
import { motivoFesta, type Livello, type PrevisioneGiorno, type TurnoConNavi } from "@/lib/naviTurni";
import { GIORNI_BREVI, dataPiù } from "@/lib/date";
import { intervalloTurno } from "@/lib/calendario";
import { chiusureTra } from "@/lib/chiusure";

const ORA = 3_600_000;
const PX_ORA = 3.6; // 1 giorno = ~86 px
const PX_GIORNO = PX_ORA * 24;
const RIGA = 22;

// Il colore della nave dalla linea: MSC (e MED, la stessa compagnia), CMA CGM, Evergreen, altre.
const coloreNave = (nome: string) => (/^(MSC|MED)\b/.test(nome) ? "#3b82f6" : /^CMA/.test(nome) ? "#ec4899" : /^EVER/.test(nome) ? "#10b981" : "#a78bfa");
const COLORE_LIVELLO: Record<Livello, string> = { alta: "#ef4444", media: "#f59e0b", bassa: "#38bdf8" };
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

// La linea del tempo delle navi: una barra per nave sui prossimi giorni, i tuoi turni in blu, i turni in overtime possibili in rosso/ambra.
export default function NaviGrafico({ navi, turni, giorni, oggi, adesso, scorriA, ripartiDa }: { navi: Nave[]; turni: TurnoConNavi[]; giorni: PrevisioneGiorno[]; oggi: string; adesso: number; scorriA: string | null; ripartiDa: number }) {
  const inizio = intervalloTurno(oggi, "1")!.da - ORA; // la mezzanotte di oggi
  const N = 14;
  const fine = inizio + N * 24 * ORA;
  const x = (ms: number) => Math.max(0, Math.min(N * PX_GIORNO, ((ms - inizio) / ORA) * PX_ORA));
  const visibili = navi.filter((n) => n.partenza > inizio && n.arrivo < fine).sort((a, b) => a.arrivo - b.arrivo);
  // corsie: le navi che non si sovrappongono stanno sulla stessa riga (così il grafico resta basso)
  const corsie: number[] = [];
  const corsiaDi = new Map<Nave, number>();
  for (const n of visibili) {
    let c = corsie.findIndex((fineCorsia) => fineCorsia + 2 * ORA <= n.arrivo);
    if (c < 0) { c = corsie.length; corsie.push(0); }
    corsie[c] = n.partenza;
    corsiaDi.set(n, c);
  }
  const rif = useRef<HTMLDivElement>(null);

  // all'apertura e quando tocchi un giorno nella striscia, il grafico scorre lì
  useEffect(() => {
    const el = rif.current;
    if (!el) return;
    const dest = scorriA ? ((new Date(`${scorriA}T00:00:00`).getTime() - inizio) / ORA) * PX_ORA : Math.max(0, x(adesso) - 40);
    el.scrollTo({ left: Math.max(0, dest - 8), behavior: scorriA ? "smooth" : "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scorriA, ripartiDa]);

  const giorniCol = Array.from({ length: N }, (_, i) => dataPiù(oggi, i));
  const alto = 26 + 2 * RIGA + 8 + Math.max(1, corsie.length) * RIGA + 6;

  return (
    <div ref={rif} className="overflow-x-auto rounded-2xl bg-card" style={{ scrollbarWidth: "thin" }}>
      <div className="relative" style={{ width: N * PX_GIORNO + 56, height: alto }}>
        {/* colonne dei giorni: domeniche e festivi più chiari */}
        {giorniCol.map((d, i) => {
          const festa = motivoFesta(d);
          const dt = new Date(`${d}T12:00:00`);
          return (
            <div key={d} className="absolute top-0" style={{ left: 56 + i * PX_GIORNO, width: PX_GIORNO, height: alto, background: festa ? "rgba(245,158,11,0.07)" : i % 2 ? "rgba(255,255,255,0.025)" : "transparent", borderLeft: "1px solid rgba(255,255,255,0.07)" }}>
              <div className={`px-1.5 pt-1 text-[10px] font-bold uppercase tracking-wide ${festa ? "text-amber-300" : "text-muted"}`}>{GIORNI_BREVI[dt.getDay()]} {dt.getDate()}</div>
            </div>
          );
        })}
        {/* etichette di riga, ferme a sinistra */}
        <div className="sticky left-0 z-20 float-left h-full w-14 bg-card/95 backdrop-blur-sm" style={{ borderRight: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="absolute text-[10px] font-extrabold uppercase tracking-wide text-sky-300" style={{ top: 26 + 4 }}>Tu</div>
          <div className="absolute text-[8.5px] font-extrabold uppercase tracking-tight text-amber-300" style={{ top: 26 + RIGA + 5 }}>Overtime</div>
          <div className="absolute text-[10px] font-extrabold uppercase tracking-wide text-muted" style={{ top: 26 + 2 * RIGA + 12 }}>Navi</div>
        </div>
        <div className="absolute" style={{ left: 56, top: 0, width: N * PX_GIORNO, height: alto }}>
          {/* le chiusure del terminal per festività: a righe, su tutte le righe */}
          {chiusureTra(inizio, fine).map((c) => (
            <div key={c.da} className="absolute top-0 z-[5] overflow-hidden" style={{ left: x(c.da), width: x(c.a) - x(c.da), height: alto, background: "repeating-linear-gradient(135deg, rgba(148,163,184,0.20) 0 6px, rgba(148,163,184,0.06) 6px 12px)", borderLeft: "1px solid rgba(148,163,184,0.5)", borderRight: "1px solid rgba(148,163,184,0.5)" }}>
              <span className="absolute bottom-1 left-1 rounded bg-background/80 px-1 text-[9px] font-extrabold uppercase tracking-wide text-slate-300">{c.nome}: chiuso</span>
            </div>
          ))}
          {/* i tuoi turni */}
          {turni.map((t) => (
            <div key={`${t.data}-${t.codice}`} className="absolute z-[6] flex items-center justify-center rounded-md text-[10px] font-extrabold text-white" style={{ left: x(t.da), width: x(t.a) - x(t.da), top: 26 + 3, height: RIGA - 6, background: "#2563eb" }}>{t.codice}</div>
          ))}
          {/* i turni in overtime più probabili, per giorno */}
          {giorni.map((g) => {
            const o = g.opzioni[0];
            const c = COLORE_LIVELLO[g.livello];
            return o ? (
              <div key={g.data} className="absolute flex items-center justify-center rounded-md text-[10px] font-extrabold" style={{ left: x(o.da), width: x(o.a) - x(o.da), top: 26 + RIGA + 3, height: RIGA - 6, background: `${c}33`, border: `1.5px dashed ${c}`, color: c }}>+{o.extra.join("+")}</div>
            ) : g.vigilia ? (
              <div key={g.data} className="absolute rounded-full" title="giorno prima di un arrivo" style={{ left: x(new Date(`${g.data}T12:00:00`).getTime()) - 5, top: 26 + RIGA + 6, width: 10, height: 10, background: `${c}55`, border: `1.5px solid ${c}` }} />
            ) : null;
          })}
          {/* le navi */}
          {visibili.map((n) => {
            const i = corsiaDi.get(n) ?? 0;
            const l = x(n.arrivo), w = Math.max(14, x(n.partenza) - l);
            const c = coloreNave(n.nome);
            return (
              <div key={n.nome + n.arrivo} className="absolute flex items-center overflow-hidden rounded-md px-1.5 text-[10px] font-bold text-white" title={`${n.nome}: ${hhmm(n.arrivo)} → ${hhmm(n.partenza)}`} style={{ left: l, width: w, top: 26 + 2 * RIGA + 8 + i * RIGA, height: RIGA - 4, background: `linear-gradient(90deg, ${c}, ${c}cc)`, boxShadow: `0 0 10px ${c}55` }}>
                <span className="truncate">{n.nome}</span>
              </div>
            );
          })}
          {/* adesso */}
          {adesso >= inizio && adesso < fine && (
            <div className="absolute top-0 z-10 w-px bg-red-500" style={{ left: x(adesso), height: alto }}>
              <span className="absolute -top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-red-500" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
