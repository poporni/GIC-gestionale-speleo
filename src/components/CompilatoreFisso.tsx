import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface Props {
  idSocio: number | null;
}

/* Mostra il socio compilatore: sola lettura, non modificabile. */
export default function CompilatoreFisso({ idSocio }: Props) {
  const [etichetta, setEtichetta] = useState<string | null>(null);

  useEffect(() => {
    let attivo = true;
    if (idSocio == null) {
      setEtichetta(null);
      return;
    }
    supabase
      .from('soci')
      .select('label_socio')
      .eq('id_socio', idSocio)
      .maybeSingle()
      .then(({ data }) => {
        if (attivo) setEtichetta((data as { label_socio: string | null } | null)?.label_socio ?? null);
      });
    return () => {
      attivo = false;
    };
  }, [idSocio]);

  return (
    <div className="flex items-center justify-between gap-2 w-full px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-sm text-slate-600">
      <span className="truncate">{etichetta ?? (idSocio == null ? 'Nessun socio associato al tuo utente' : '…')}</span>
      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
    </div>
  );
}