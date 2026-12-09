import {
  Pencil,
  Trash2,
  PackagePlus,
  PackageMinus,
} from 'lucide-react';
import type { MovimentoArricchito } from '@/lib/types';
import { useRole } from '@/lib/RoleContext';

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

interface MovimentiTableProps {
  movimenti: MovimentoArricchito[];
  onEdit: (m: MovimentoArricchito) => void;
  onDelete: (m: MovimentoArricchito) => void;
}

export default function MovimentiTable({ movimenti, onEdit, onDelete }: MovimentiTableProps) {
  const { puo } = useRole();
  const puoModificare = puo('carico_scarico');

  if (movimenti.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-20 text-slate-400">
        <PackagePlus className="w-12 h-12 mb-3" />
        <p className="text-sm">Nessun movimento registrato per questo articolo.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
              <th className="px-4 py-3 whitespace-nowrap">Data</th>
              <th className="px-4 py-3 whitespace-nowrap">Tipo</th>
              <th className="px-4 py-3">Articolo</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Pezzi</th>
              {puoModificare && <th className="px-4 py-3 text-center whitespace-nowrap">Azioni</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {movimenti.map((m) => (
              <tr key={m.id_carico_scarico_materiale} className="hover:bg-giallo-sfondo/60 transition">
                <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                  {fmtData(m.carico_scarico === 'Carico' ? m.data_carico : m.data_scarico)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {m.carico_scarico === 'Carico' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700">
                      <PackagePlus className="w-3.5 h-3.5" /> Carico
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold bg-red-50 text-red-600">
                      <PackageMinus className="w-3.5 h-3.5" /> Scarico
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-800">
                  {m.label_articolo ?? m.codice_articolo}
                </td>
                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                  <span className={m.numero_per_giacenza >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                    {m.numero_per_giacenza >= 0 ? '+' : ''}{m.numero_per_giacenza}
                  </span>
                </td>
                {puoModificare && (
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <div className="flex items-center justify-center gap-2">
                      <button
                        onClick={() => onEdit(m)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition"
                        title="Modifica"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onDelete(m)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                        title="Elimina"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}