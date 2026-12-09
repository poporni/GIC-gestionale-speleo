import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Images, Loader2, X, Download } from 'lucide-react';
import {
  creaPdfRendiconto,
  creaImmaginiRendiconto,
  scaricaUrl,
  type DatiRendiconto,
  type Immagine,
} from '@/lib/esportaRendiconto';

interface Props {
  dati: DatiRendiconto;
}

const bottone =
  'flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo disabled:opacity-60 disabled:cursor-not-allowed transition whitespace-nowrap';

export default function EsportaRendicontoButton({ dati }: Props) {
  const [lavoro, setLavoro] = useState<'pdf' | 'immagini' | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [immagini, setImmagini] = useState<Immagine[] | null>(null);

  // libera la memoria delle anteprime quando si chiude la finestra
  useEffect(() => {
    return () => { immagini?.forEach((i) => URL.revokeObjectURL(i.url)); };
  }, [immagini]);

  const pdf = async () => {
    setErrore(null);
    setLavoro('pdf');
    try { await creaPdfRendiconto(dati); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Impossibile creare il PDF.'); }
    setLavoro(null);
  };

  const img = async () => {
    setErrore(null);
    setLavoro('immagini');
    try { setImmagini(await creaImmaginiRendiconto(dati)); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Impossibile creare le immagini.'); }
    setLavoro(null);
  };

  const scaricaTutte = () => {
    (immagini ?? []).forEach((i, n) => setTimeout(() => scaricaUrl(i.url, i.nome), n * 300));
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={pdf} disabled={lavoro !== null} className={bottone}>
          {lavoro === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
          Esporta PDF
        </button>
        <button onClick={img} disabled={lavoro !== null} className={bottone}>
          {lavoro === 'immagini' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Images className="w-4 h-4" />}
          Esporta immagini
        </button>
      </div>
      {errore && <p className="text-xs text-red-600">{errore}</p>}

      {immagini && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-blu-logo/60" onClick={() => setImmagini(null)}>
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <h3 className="font-semibold text-blu-logo">Immagini della Panoramica ({immagini.length})</h3>
              <div className="flex items-center gap-2">
                <button onClick={scaricaTutte} className={bottone}>
                  <Download className="w-4 h-4" />Scarica tutte
                </button>
                <button onClick={() => setImmagini(null)} className="text-slate-400 hover:text-slate-700 transition" aria-label="Chiudi">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto min-h-0 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
              {immagini.map((i) => (
                <div key={i.nome} className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                    <span className="text-sm text-blu-logo font-medium truncate">{i.titolo}</span>
                    <button onClick={() => scaricaUrl(i.url, i.nome)} className="flex items-center gap-1.5 text-sm font-semibold text-blu-logo hover:underline shrink-0">
                      <Download className="w-4 h-4" />Scarica
                    </button>
                  </div>
                  <img src={i.url} alt={i.titolo} className="w-full block" />
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}