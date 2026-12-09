import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  PackagePlus,
  AlertCircle,
  Loader2,
  FolderKanban,
  PackageMinus,
  ArrowRightLeft,
  Pencil,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { MaterialeV, MovimentoArricchito, ArticoloOption, Tipologia, CaricoScarico as CaricoScaricoType } from '@/lib/types';
import MovimentoModal from '@/components/MovimentoModal';
import DeleteMovimentoModal from '@/components/DeleteMovimentoModal';
import MovimentiTable from '@/components/MovimentiTable';
import MaterialeArticoloTab, { type MovimentoArticolo } from '@/components/MaterialeArticoloTab';
import WizardMovimenta from '@/components/WizardMovimenta';
import { useRole } from '@/lib/RoleContext';
import ModificaArticoloModal from '@/components/ModificaArticoloModal';

type Tab = 'carico-scarico' | 'attivita';

interface ArticoloDetailProps {
  articolo: MaterialeV;
  tipologie: Tipologia[];
  articoli: ArticoloOption[];
  onBack: () => void;
  onMovimentiChanged: () => void;
  onApriDestinazione: (m: MovimentoArticolo) => void;
}

export default function ArticoloDetail({
  articolo,
  tipologie,
  articoli,
  onBack,
  onMovimentiChanged,
  onApriDestinazione,
}: ArticoloDetailProps) {
  const { puo } = useRole();
  const puoMovimenti = puo('carico_scarico');
  const puoMovimentare = puo('movimentazione');
  const puoArticoli = puo('articoli');
  const [modificaOpen, setModificaOpen] = useState(false);
  const [eliminaOpen, setEliminaOpen] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [eliminaError, setEliminaError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('carico-scarico');
  const [movimenti, setMovimenti] = useState<MovimentoArricchito[]>([]);
  const [loadingMov, setLoadingMov] = useState(true);
  const [movError, setMovError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMov, setEditingMov] = useState<MovimentoArricchito | null>(null);
  const [deleteMov, setDeleteMov] = useState<MovimentoArricchito | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadMovimenti = useCallback(async () => {
    setLoadingMov(true);
    setMovError(null);
    const { data, error } = await supabase
      .from('carico_scarico_magazzino')
      .select('id_carico_scarico_materiale, carico_scarico, codice_articolo, pezzi_nuovi, pezzi_rottamati, data_carico, data_scarico, numero_per_giacenza')
      .eq('codice_articolo', articolo.codice_articolo)
      .order('data_carico', { ascending: false, nullsFirst: false });

    if (error) { setMovError(error.message); setLoadingMov(false); return; }

    const raw = (data ?? []) as CaricoScaricoType[];
    const arricchiti: MovimentoArricchito[] = raw
      .map((m) => ({
        ...m,
        label_articolo: articolo.label_articolo,
        giacenza: articolo.giacenza,
      }))
      .sort((a, b) => {
        const da = a.data_carico ?? a.data_scarico ?? '';
        const db = b.data_carico ?? b.data_scarico ?? '';
        return db.localeCompare(da);
      });

    setMovimenti(arricchiti);
    setLoadingMov(false);
  }, [articolo.codice_articolo, articolo.label_articolo, articolo.giacenza]);

  useEffect(() => {
    loadMovimenti();
  }, [loadMovimenti]);

  const handleSaved = async () => {
    setModalOpen(false);
    setEditingMov(null);
    await loadMovimenti();
    onMovimentiChanged();
  };

  const handleDelete = async () => {
    if (!deleteMov) return;
    const { error: delErr } = await supabase.from('carico_scarico_magazzino').delete().eq('id_carico_scarico_materiale', deleteMov.id_carico_scarico_materiale);
    setDeleteMov(null);
    if (delErr) { setMovError(delErr.message); return; }
    await loadMovimenti();
    onMovimentiChanged();
  };

  const eliminaArticolo = async () => {
    setEliminando(true);
    setEliminaError(null);
    const { data, error } = await supabase
      .from('materiale')
      .delete()
      .eq('codice_articolo', articolo.codice_articolo)
      .select('codice_articolo');
    setEliminando(false);
    if (error) { setEliminaError(error.message); return; }
    if (!data || data.length === 0) { setEliminaError('Eliminazione non riuscita: non hai il permesso o l\'articolo non esiste più.'); return; }
    setEliminaOpen(false);
    onMovimentiChanged();
    onBack();
  };

  const tipologiaLabel = tipologie.find((t) => t.codice_tipologia === articolo.codice_tipologia)?.tipologia ?? articolo.codice_tipologia ?? '—';

  const indicatorClass = (positive: boolean) =>
    `inline-flex items-center gap-1.5 font-semibold px-3 py-2 rounded-xl text-sm ${
      positive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
    }`;

  return (
    <div className="space-y-5">
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm font-medium text-blu-logo hover:gap-3 transition-all"
      >
        <ArrowLeft className="w-4 h-4" />
        Indietro
      </button>

      {/* Intestazione */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-blu-logo">{articolo.label_articolo ?? '—'}</h2>
            <p className="text-sm text-slate-500 font-mono mt-0.5">{articolo.codice_articolo}</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {puoMovimenti && <button
              onClick={() => { setEditingMov(null); setModalOpen(true); }}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              Registra movimento
            </button>}
            {puoArticoli && <button
              onClick={() => setModificaOpen(true)}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-blu-logo/20 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" />
              Modifica articolo
            </button>}
            {puoArticoli && <button
              onClick={() => { setEliminaError(null); setEliminaOpen(true); }}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold shadow-sm hover:bg-red-50 transition whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              Elimina articolo
            </button>}
            {puoMovimentare && <button
              onClick={() => setWizardOpen(true)}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Movimenta su attività/progetto
            </button>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
          <div><span className="text-slate-400">Marca:</span> <span className="text-slate-700">{articolo.marca ?? '—'}</span></div>
          <div><span className="text-slate-400">Modello:</span> <span className="text-slate-700">{articolo.modello ?? '—'}</span></div>
          <div><span className="text-slate-400">Tipologia:</span> <span className="text-slate-700">{tipologiaLabel}</span></div>
          <div><span className="text-slate-400">Anno fabbricazione:</span> <span className="text-slate-700">{articolo.anno_fabbricazione ?? '—'}</span></div>
          <div><span className="text-slate-400">Note:</span> <span className="text-slate-700">{articolo.note ?? '—'}</span></div>
        </div>

        {/* Indicatori */}
        <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100">
          <span className={indicatorClass(articolo.giacenza > 0)}>
            <PackagePlus className="w-4 h-4" />
            Giacenza: {articolo.giacenza}
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold px-3 py-2 rounded-xl text-sm bg-orange-50 text-orange-600">
            <PackageMinus className="w-4 h-4" />
            In giro: {articolo.in_giro}
          </span>
          <span className={indicatorClass(articolo.disponibilita > 0)}>
            Disponibilità: {articolo.disponibilita}
          </span>
        </div>
      </div>

      {/* Schede */}
      <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200 w-fit">
        <button
          onClick={() => setTab('carico-scarico')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
            tab === 'carico-scarico' ? 'bg-giallo-logo text-blu-logo shadow-sm' : 'text-slate-500 hover:text-blu-logo'
          }`}
        >
          <PackagePlus className="w-4 h-4" />
          Carico/Scarico
        </button>
        <button
          onClick={() => setTab('attivita')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
            tab === 'attivita' ? 'bg-giallo-logo text-blu-logo shadow-sm' : 'text-slate-500 hover:text-blu-logo'
          }`}
        >
          <FolderKanban className="w-4 h-4" />
          Attività e progetti
        </button>
      </div>

      {/* Contenuto schede */}
      {tab === 'carico-scarico' && (
        <>
          {loadingMov && (
            <div className="flex items-center justify-center py-12 gap-3 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-sm">Caricamento movimenti…</span>
            </div>
          )}

          {!loadingMov && movError && (
            <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Errore nel caricamento</p>
                <p className="mt-0.5">{movError}</p>
              </div>
            </div>
          )}

          {!loadingMov && !movError && (
            <MovimentiTable
              movimenti={movimenti}
              onEdit={(m) => { setEditingMov(m); setModalOpen(true); }}
              onDelete={(m) => setDeleteMov(m)}
            />
          )}
        </>
      )}

      {tab === 'attivita' && (
        <MaterialeArticoloTab
          codiceArticolo={articolo.codice_articolo}
          onApriDestinazione={onApriDestinazione}
        />
      )}

      {/* Procedura guidata di movimentazione */}
      <WizardMovimenta
        open={wizardOpen}
        articolo={articolo}
        onClose={() => setWizardOpen(false)}
        onSaved={() => {
          setWizardOpen(false);
          loadMovimenti();
          onMovimentiChanged();
        }}
      />

      {/* Modale movimento */}
      <MovimentoModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditingMov(null); }}
        articoli={articoli}
        editing={editingMov}
        fixedArticolo={editingMov ? undefined : articolo.codice_articolo}
        onSaved={handleSaved}
      />

      <ModificaArticoloModal
        open={modificaOpen}
        articolo={articolo}
        tipologie={tipologie}
        onClose={() => setModificaOpen(false)}
        onSaved={() => { setModificaOpen(false); onMovimentiChanged(); }}
      />

      {eliminaOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Elimina articolo</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Eliminare <strong>{articolo.label_articolo ?? articolo.codice_articolo}</strong>? Si può fare solo se non ha alcun movimento registrato. L'azione è irreversibile.
                </p>
              </div>
            </div>
            {eliminaError && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{eliminaError}</div>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setEliminaOpen(false)} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Annulla</button>
              <button onClick={eliminaArticolo} disabled={eliminando}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed transition">
                {eliminando && <Loader2 className="w-4 h-4 animate-spin" />}
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale eliminazione */}
      <DeleteMovimentoModal
        open={!!deleteMov}
        onClose={() => setDeleteMov(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}