import type { RigaMovimento } from '@/components/RigaMaterialeModal';

/* "In giro in questa destinazione" per un articolo: destinazione = progetto
   (tutte le righe di dettaglio dei suoi trasferimenti) o attività (tutte le sue righe).
   excludeId = id della riga in modifica, da escludere dal calcolo. */
export function calcolaInGiroDestinazione(
  movimenti: RigaMovimento[],
  codice: string | null,
  excludeId?: string
): number {
  return movimenti
    .filter(
      (m) =>
        m.codice_articolo === codice &&
        (excludeId == null || m.id !== excludeId)
    )
    .reduce((s, m) => s + (m.numero_per_in_giro ?? 0), 0);
}

/* Progetti e attività gestiscono il materiale allo stesso modo: ogni destinazione ha dei "trasferimenti"
   (socio che preleva + magazziniere) e ogni trasferimento ha le sue righe di movimento. */
export type TipoDest = 'progetto' | 'attivita';

export interface ConfigDest {
  tabTrasf: string;      // tabella dei trasferimenti
  colPadre: string;      // colonna che collega il trasferimento al progetto/attività
  colIdTrasf: string;    // chiave del trasferimento (e colonna nelle righe di dettaglio)
  tabDett: string;       // tabella delle righe di movimento
  colIdDett: string;     // chiave della riga di movimento
  nome: string;          // "progetto" / "attività", per i messaggi
}

export const CFG_DEST: Record<TipoDest, ConfigDest> = {
  progetto: {
    tabTrasf: 'trasferimento_materiale_progetto',
    colPadre: 'id_progetto',
    colIdTrasf: 'id_trasferimento_materiale_progetto',
    tabDett: 'dettaglio_trasferimento_progetti',
    colIdDett: 'id_dettaglio_progetto',
    nome: 'progetto',
  },
  attivita: {
    tabTrasf: 'trasferimento_materiale_attivita',
    colPadre: 'id_attivita',
    colIdTrasf: 'id_trasferimento_materiale_attivita',
    tabDett: 'dettaglio_trasferimento_attivita',
    colIdDett: 'id_dettaglio_attivita',
    nome: 'attività',
  },
};

/* Trasferimento come lo usano i moduli (indipendente da progetto/attività) */
export interface TrasferimentoMateriale {
  id: string;
  id_socio: number | null;
  id_magazziniere: number | null;
  /* Etichetta del socio che preleva */
  etichetta: string;
}
