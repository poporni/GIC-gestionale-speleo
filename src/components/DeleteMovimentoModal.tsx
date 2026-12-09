import { Loader2, Trash2 } from 'lucide-react';

interface DeleteMovimentoModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export default function DeleteMovimentoModal({ open, onClose, onConfirm }: DeleteMovimentoModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <p className="font-semibold text-slate-800">Elimina movimento</p>
            <p className="text-sm text-slate-500 mt-0.5">
              Questa azione è irreversibile. Il movimento verrà rimosso e la giacenza si aggiornerà di conseguenza.
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            Annulla
          </button>
          <button
            onClick={onConfirm}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed transition"
          >
            <Loader2 className="w-4 h-4 animate-spin" />
            Elimina
          </button>
        </div>
      </div>
    </div>
  );
}
