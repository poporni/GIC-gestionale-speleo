import type { ProgettoV } from '@/lib/types';
import MaterialeTrasferimentiTab from '@/components/MaterialeTrasferimentiTab';

interface MaterialeProgettoTabProps {
  progetto: ProgettoV;
  idSocioUtente: number | null;
  onChanged: () => void;
  /* Apre il modulo di nuovo trasferimento da fuori (pulsante nell'intestazione del dettaglio progetto) */
  apriNuovoTrasferimento?: number | null;
}

export default function MaterialeProgettoTab({ progetto, idSocioUtente, onChanged, apriNuovoTrasferimento }: MaterialeProgettoTabProps) {
  return (
    <MaterialeTrasferimentiTab
      tipo="progetto"
      idDestinazione={progetto.id_progetto}
      idSocioUtente={idSocioUtente}
      onChanged={onChanged}
      apriNuovoTrasferimento={apriNuovoTrasferimento}
    />
  );
}
