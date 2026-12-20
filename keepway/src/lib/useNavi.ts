"use client";

import { useEffect, useState } from "react";
import { naviInCache, scaricaNavi, type ElencoNavi } from "./navi";

// L'elenco delle navi: si mostra subito quello dell'ultima volta e si chiede al server (che lo tiene un'ora). `aggiorna` rilegge, ma il server non rilegge il sito
// più di una volta ogni 5 minuti.
export function useNavi(): { elenco: ElencoNavi | null; caricamento: boolean; errore: boolean; aggiorna: () => void } {
  const [elenco, setElenco] = useState<ElencoNavi | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState(false);
  const [giro, setGiro] = useState(0);
  useEffect(() => {
    let spento = false;
    const manuale = giro > 0;
    scaricaNavi(manuale)
      .then((e) => { if (!spento) { setElenco(e ?? naviInCache()); setErrore(false); } })
      .catch(() => { if (!spento) { setElenco((prec) => prec ?? naviInCache()); setErrore(true); } })
      .finally(() => !spento && setCaricamento(false));
    return () => { spento = true; };
  }, [giro]);
  return { elenco, caricamento, errore, aggiorna: () => { setCaricamento(true); setGiro((g) => g + 1); } };
}
