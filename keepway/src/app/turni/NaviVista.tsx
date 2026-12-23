"use client";

import { Anchor, CalendarClock, RefreshCw, Repeat, Ship, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { GIORNI_BREVI, dataPiù, giornoSettimana } from "@/lib/date";
import { previsioneStraordinari, ripartizioniPossibili, turniConNavi, type Livello, type RuoloNave } from "@/lib/naviTurni";
import NaviGrafico from "./NaviGrafico";
import { giornoEffettivo, intervalloTurno, versioneCalendario } from "@/lib/calendario";
import { chiusureTra } from "@/lib/chiusure";
import { useStore } from "@/lib/store";
import { useNavi } from "@/lib/useNavi";

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const giornoBreve = (data: string) => `${GIORNI_BREVI[giornoSettimana(data)]} ${data.slice(8)}/${data.slice(5, 7)}`;
const giornoOra = (ms: number) => { const d = new Date(ms); return `${GIORNI_BREVI[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${hhmm(ms)}`; };
const COLORE: Record<Livello, string> = { alta: "bg-red-500/20 text-red-300", media: "bg-amber-500/20 text-amber-300", bassa: "bg-sky-500/20 text-sky-300" };
const ETICHETTA_RUOLO: Record<RuoloNave, string> = { arriva: "arriva", parte: "parte", "in banchina": "in banchina" };
const turnoOrario = (data: string, c: string) => { const iv = intervalloTurno(data, c); return iv ? `${hhmm(iv.da)}–${hhmm(iv.a)}` : ""; };

// La scheda «Navi»: arrivi e partenze del terminal, cosa trovi nei tuoi turni e quando potrebbero chiederti uno straordinario.
export default function NaviVista() {
  const { oggi, adesso, stato } = useStore();
  const { elenco, caricamento, errore, aggiorna } = useNavi();
  const [giornoScelto, setGiornoScelto] = useState<string | null>(null);
  const [giro, setGiro] = useState(0);
  const navi = elenco?.navi ?? [];
  // si ricalcola quando cambiano le navi, il giorno o i turni (modifiche comprese)
  const chiaveCal = versioneCalendario() + stato.modifiche.length;
  const turni = useMemo(() => (navi.length && oggi ? turniConNavi(navi, oggi, 10) : []), [navi, oggi, chiaveCal]); // eslint-disable-line react-hooks/exhaustive-deps
  const giorni = useMemo(() => (navi.length && oggi && adesso > 0 ? previsioneStraordinari(navi, oggi, adesso, 14).filter((p) => p.livello !== "bassa") : []), [navi, oggi, adesso, chiaveCal]); // eslint-disable-line react-hooks/exhaustive-deps
  const tutteLeGiornate = useMemo(() => (navi.length && oggi && adesso > 0 ? previsioneStraordinari(navi, oggi, adesso, 14) : []), [navi, oggi, adesso, chiaveCal]); // eslint-disable-line react-hooks/exhaustive-deps
  const ripartizioni = useMemo(() => (navi.length && oggi && adesso > 0 ? ripartizioniPossibili(navi, oggi, adesso, 14) : []), [navi, oggi, adesso, chiaveCal]); // eslint-disable-line react-hooks/exhaustive-deps
  const turni14 = useMemo(() => (navi.length && oggi ? turniConNavi(navi, oggi, 14) : []), [navi, oggi, chiaveCal]); // eslint-disable-line react-hooks/exhaustive-deps
  // i turni del roster che saltano perché il terminal è chiuso (Natale, Capodanno...)
  const saltati = useMemo(() => (oggi ? Array.from({ length: 14 }, (_, i) => dataPiù(oggi, i)).map((d) => ({ d, g: giornoEffettivo(d) })).filter((x) => x.g?.chiusura).map((x) => ({ data: x.d, nome: x.g!.chiusura!.nome, turni: x.g!.chiusura!.saltati, fine: chiusureTra(intervalloTurno(x.d, x.g!.chiusura!.saltati[0])!.da, intervalloTurno(x.d, x.g!.chiusura!.saltati[0])!.a)[0].a })) : []), [oggi, chiaveCal]); // eslint-disable-line react-hooks/exhaustive-deps
  const giorniStriscia = Array.from({ length: 14 }, (_, i) => (oggi ? dataPiù(oggi, i) : ""));
  const futuri = navi.filter((n) => n.partenza > adesso).sort((a, b) => a.arrivo - b.arrivo);

  return (
    <div className="space-y-5 px-4 pb-4 pt-4">
      <div className="flex items-center justify-between">
        <div className="text-xs text-muted">{elenco ? `Aggiornato alle ${hhmm(elenco.controllato)}${elenco.fallito ? " · il sito non risponde, dato vecchio" : ""}` : caricamento ? "Controllo il terminal…" : "Navi non disponibili"}</div>
        <button data-suono="via" onClick={aggiorna} disabled={caricamento} className="inline-flex items-center gap-1.5 rounded-full bg-ov/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
          <RefreshCw size={13} className={caricamento ? "animate-spin" : ""} /> Aggiorna
        </button>
      </div>
      {errore && !elenco && <p className="text-sm text-amber-300">Non riesco a leggere le navi adesso. Riprova tra poco.</p>}

      {elenco && (
        <>
          <section className="space-y-2.5">
            <div className="flex gap-1">
              {giorniStriscia.map((d) => {
                const p = tutteLeGiornate.find((x) => x.data === d);
                const lav = turni14.some((t) => t.data === d);
                const livello = p && p.livello !== "bassa" ? p.livello : null;
                const dt = new Date(`${d}T12:00:00`);
                const scelto = giornoScelto === d;
                return (
                  <button key={d} onClick={() => { setGiornoScelto(d); setGiro((g) => g + 1); }} aria-label={`Vai al ${giornoBreve(d)}`} className={`flex min-w-0 flex-1 flex-col items-center rounded-lg py-1 ${scelto ? "ring-2 ring-foreground/70" : ""}`} style={{ background: livello === "alta" ? "rgba(239,68,68,0.28)" : livello === "media" ? "rgba(245,158,11,0.25)" : "rgba(255,255,255,0.06)" }}>
                    <span className="text-[8px] font-semibold uppercase text-muted">{GIORNI_BREVI[dt.getDay()].slice(0, 1)}</span>
                    <span className="text-[11px] font-extrabold tabular-nums">{dt.getDate()}</span>
                    <span className="mt-0.5 h-1 w-1 rounded-full" style={{ background: lav ? "#3b82f6" : "transparent" }} />
                  </button>
                );
              })}
            </div>
            <NaviGrafico navi={navi} turni={turni14} giorni={tutteLeGiornate.filter((g) => g.livello !== "bassa")} oggi={oggi} adesso={adesso} scorriA={giornoScelto} ripartiDa={giro} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
              <span><span className="mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "#2563eb" }} />i tuoi turni</span>
              <span><span className="mr-1 inline-block h-2 w-3 rounded-sm border border-dashed border-red-400 bg-red-500/20" />overtime probabile</span>
              <span><span className="mr-1 inline-block h-2 w-3 rounded-sm border border-dashed border-amber-400 bg-amber-500/20" />overtime possibile</span>
              <span><span className="mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "#3b82f6" }} />MSC <span className="ml-1.5 mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "#ec4899" }} />CMA <span className="ml-1.5 mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "#10b981" }} />Evergreen</span>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted"><TriangleAlert size={15} /> Possibili straordinari</h2>
            {giorni.length === 0 && <p className="rounded-2xl bg-card p-4 text-sm text-muted">Nei prossimi 14 giorni non vedo giorni particolarmente a rischio.</p>}
            {giorni.map((g) => (
              <div key={g.data} className="rounded-2xl bg-card p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold">{giornoBreve(g.data)}{g.festa ? <span className="ml-2 text-xs font-semibold text-muted">{g.festa}</span> : null}</div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-extrabold tabular-nums ${COLORE[g.livello]}`}>{g.probabilita}%</span>
                </div>
                <div className="mt-0.5 text-xs text-muted">Tu: {g.tuoiTurni.length ? `turno ${g.tuoiTurni.join("+")}` : "riposo"}</div>
                {g.opzioni.length > 0 ? (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {g.opzioni.map((o) => (
                        <span key={o.extra.join("+")} className="rounded-lg bg-ov/10 px-2 py-1 text-xs font-semibold">
                          +{o.extra.length > 1 ? `turni ${o.extra.join("+")}` : `turno ${o.extra[0]}`} <span className="font-normal text-muted">{turnoOrario(g.data, o.extra[0]).slice(0, 5)}–{turnoOrario(g.data, o.extra[o.extra.length - 1]).slice(6)}</span> <span className="tabular-nums text-foreground/80">· {o.probabilita}%</span>
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-[13px] leading-snug text-muted">{g.opzioni[0].motivi.join(" · ")}</p>
                  </>
                ) : (
                  <p className="mt-2 text-[13px] leading-snug text-muted"><CalendarClock size={12} className="mr-1 inline" />Giorno prima di un arrivo: {g.vigilia}</p>
                )}
              </div>
            ))}
            <p className="text-[11px] leading-snug text-muted">È una stima: si ragiona per turni (una nave che arriva a metà turno o parte entro metà turno pesa molto meno), conta il lavoro per ora (una nave ferma a lungo ne ha poco), le navi insieme, domeniche e festivi e il giorno prima dell&apos;arrivo di una nave, e a terminal chiuso (festività) le navi non contano; considera solo turni in overtime senza conflitti di riposo. Le percentuali sono indicative: nascono da queste regole e non sono ancora tarate sui tuoi straordinari veri (il sito non dice quanti container ci sono). Non sono una certezza.</p>
          </section>

          {ripartizioni.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted"><Repeat size={15} /> Oppure: ripartizione dei turni</h2>
              {ripartizioni.map((r) => (
                <div key={r.mette.map((m) => m.data).join("")} className="rounded-2xl bg-card p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted">fino a {r.turniDaSpostare} {r.turniDaSpostare === 1 ? "turno" : "turni"} spostat{r.turniDaSpostare === 1 ? "o" : "i"}</div>
                    <span className="shrink-0 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[12px] font-extrabold tabular-nums text-amber-300">{r.probabilita}%</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-slate-500/15 p-2.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wide text-slate-300">Possono toglierti · R</div>
                      <ul className="mt-1 space-y-1 text-[13px]">
                        {r.toglie.map((t) => <li key={t.data + t.codice}><b>{giornoBreve(t.data)}</b> <span className="text-muted">turno {t.codice}</span></li>)}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-red-500/10 p-2.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wide text-red-300">E metterti</div>
                      <ul className="mt-1 space-y-1 text-[13px]">
                        {r.mette.map((m) => <li key={m.data}><b>{giornoBreve(m.data)}</b> <span className="text-muted">+turno {m.extra.join("+")}</span></li>)}
                      </ul>
                    </div>
                  </div>
                  <p className="mt-2 text-[13px] leading-snug text-muted">Leggeri: {r.toglie.map((t) => t.motivi[0]).filter(Boolean).slice(0, 2).join("; ")}. Pesanti: {r.mette[0].motivi.slice(0, 2).join("; ")}.</p>
                </div>
              ))}
              <p className="text-[11px] leading-snug text-muted">Se ti tolgono un turno devono rimpiazzarlo: ne tolgono tanti quanti ne aggiungono. Più difficile da prevedere dello straordinario.</p>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted"><Anchor size={15} /> Cosa trovi nei tuoi turni</h2>
            {saltati.map((x) => (
              <div key={x.data} className="rounded-2xl bg-slate-500/15 p-3.5">
                <div className="font-bold">{giornoBreve(x.data)} <span className="font-semibold text-muted">· turno {x.turni.join("+")} saltato</span></div>
                <p className="mt-1 text-sm text-slate-300">Terminal chiuso per {x.nome} fino a {giornoOra(x.fine)}: non lavori.</p>
              </div>
            ))}
            {turni.length === 0 && <p className="rounded-2xl bg-card p-4 text-sm text-muted">Nei prossimi giorni non hai turni.</p>}
            {turni.map((t) => (
              <div key={`${t.data}-${t.codice}`} className="rounded-2xl bg-card p-3.5">
                <div className="flex items-baseline justify-between">
                  <div className="font-bold">{giornoBreve(t.data)} <span className="font-semibold text-muted">· turno {t.codice}</span></div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${t.carico >= 60 ? "bg-red-500/20 text-red-300" : t.carico >= 35 ? "bg-amber-500/20 text-amber-300" : "bg-emerald-500/15 text-emerald-300"}`}>{t.carico >= 60 ? "carico pesante" : t.carico >= 35 ? "carico medio" : "carico leggero"}</span>
                    <span className="text-xs tabular-nums text-muted">{hhmm(t.da)}–{hhmm(t.a)}</span>
                  </div>
                </div>
                {t.chiusure.map((c) => (
                  <p key={c.da} className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-500/15 px-2 py-1 text-xs font-semibold text-slate-300">Terminal chiuso per {c.nome}: {giornoOra(c.da)} → {giornoOra(c.a)}</p>
                ))}
                {t.navi.length === 0 ? (
                  <p className="mt-1 text-sm text-muted">Nessuna nave in banchina.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {t.navi.map((x) => (
                      <li key={x.nave.nome + x.nave.arrivo} className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate font-semibold">{x.nave.nome}</span>
                        <span className={`shrink-0 text-xs ${x.ruolo === "in banchina" ? "text-muted" : "font-semibold text-sky-300"}`}>
                          {ETICHETTA_RUOLO[x.ruolo]}{x.ruolo === "arriva" ? ` ${hhmm(x.nave.arrivo)}` : x.ruolo === "parte" ? ` ${hhmm(x.nave.partenza)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>

          <details className="group space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted"><Ship size={15} /> Tutte le navi <span className="text-xs font-normal normal-case">({futuri.length})</span></summary>
            <div className="mt-2 overflow-hidden rounded-2xl bg-card">
              {futuri.map((n, i) => (
                <div key={n.nome + n.arrivo} className={`px-3.5 py-2.5 ${i ? "border-t border-ov/10" : ""}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold">{n.nome}</span>
                    <span className="shrink-0 text-xs text-muted">{Math.round((n.partenza - n.arrivo) / 3_600_000)} h</span>
                  </div>
                  <div className="text-xs tabular-nums text-muted">{giornoOra(n.arrivo)} → {giornoOra(n.partenza)} · {n.agente}</div>
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
