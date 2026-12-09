import { Download } from 'lucide-react';
import { esportaCsv, csvFileDate, type CsvColumn } from '@/lib/csv';

interface EsportaCsvButtonProps<T> {
  righe: T[];
  colonne: CsvColumn<T>[];
  nomePagina: string;
  disabled?: boolean;
}

export default function EsportaCsvButton<T>({ righe, colonne, nomePagina, disabled }: EsportaCsvButtonProps<T>) {
  return (
    <button
      onClick={() => esportaCsv(righe, colonne, `Gic_${nomePagina}_${csvFileDate()}.csv`)}
      disabled={disabled || righe.length === 0}
      className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo disabled:opacity-50 disabled:cursor-not-allowed transition whitespace-nowrap"
    >
      <Download className="w-4 h-4" />
      Esporta CSV
    </button>
  );
}
