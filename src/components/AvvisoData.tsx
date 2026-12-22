import { AlertTriangle } from 'lucide-react';
import { dataVecchia, MSG_DATA_VECCHIA } from '@/lib/date';

/* Nota gialla sotto il campo data di una relazione: segnala una data lontana nel passato, senza bloccare */
export default function AvvisoData({ data }: { data: string }) {
  if (!dataVecchia(data)) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <span>{MSG_DATA_VECCHIA}</span>
    </p>
  );
}
