import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  Package,
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  RotateCcw,
  FileDown,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/lib/supabase';
import type { MaterialeV, Tipologia, ArticoloOption } from '@/lib/types';
import PageLoader from '@/components/PageLoader';
import ArticoloDetail from '@/components/ArticoloDetail';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';
import type { MovimentoArticolo } from '@/components/MaterialeArticoloTab';
import type { PageKey } from '@/components/Layout';
import type { AzioneRapida } from '@/lib/azioniRapide';
import { confrontaTesto } from '@/lib/ordinamento';
import { urlLogoStampa, getGruppo } from '@/lib/gruppo';

type RottamatoFilter = 'tutti' | 'non-rottamati' | 'rottamati';
type SortDir = 'asc' | 'desc';

const COLUMNS = [
  { key: 'codice_articolo', label: 'Codice',        numeric: false },
  { key: 'label_articolo',  label: 'Etichetta',     numeric: false },
  { key: 'marca',           label: 'Marca',         numeric: false },
  { key: 'modello',         label: 'Modello',       numeric: false },
  { key: 'giacenza',        label: 'Giacenza',      numeric: true  },
  { key: 'in_giro',         label: 'In giro',       numeric: true  },
  { key: 'disponibilita',   label: 'Disponibilità', numeric: true  },
] as const;

type SortKey = (typeof COLUMNS)[number]['key'];

const formatDate = (date: Date) =>
  date.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });

const formatFileDate = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
};

const loadLogo = async (): Promise<string | null> => {
  try {
    const response = await fetch(urlLogoStampa());
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

interface MagazzinoProps {
  onNavigate: (page: PageKey, dettaglio: { tipo: 'attivita' | 'progetto'; id: string }) => void;
  azione?: AzioneRapida | null;
  onConsumaAzione?: () => void;
}

export default function Magazzino({ onNavigate, azione, onConsumaAzione }: MagazzinoProps) {
  const [items, setItems] = useState<MaterialeV[]>([]);
  const [tipologie, setTipologie] = useState<Tipologia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filtroTipologia, setFiltroTipologia] = useState<string>('tutte');
  const [filtroMarca, setFiltroMarca] = useState<string>('tutte');
  const [filtroRottamato, setFiltroRottamato] = useState<RottamatoFilter>('tutti');
  const [soloInGiro, setSoloInGiro] = useState(false);
  const [soloDisponibili, setSoloDisponibili] = useState(false);

  const [sortKey, setSortKey] = useState<SortKey>('label_articolo');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const [selectedArticolo, setSelectedArticolo] = useState<MaterialeV | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      const [matRes, tipRes] = await Promise.all([
        supabase
          .from('materiale_v')
          .select('*')
          .order('label_articolo', { ascending: true }),
        supabase
          .from('tipologia_materiale')
          .select('codice_tipologia, tipologia')
          .order('tipologia', { ascending: true }),
      ]);
      if (matRes.error) setError(matRes.error.message);
      else setItems((matRes.data ?? []) as MaterialeV[]);
      if (!tipRes.error) setTipologie((tipRes.data ?? []) as Tipologia[]);
      setLoading(false);
    };
    load();
  }, []);

  const articoloOptions: ArticoloOption[] = useMemo(() =>
    items.map((i) => ({
      codice_articolo: i.codice_articolo,
      label_articolo: i.label_articolo,
      giacenza: i.giacenza,
      marca: i.marca,
    })), [items]);

  const reloadMagazzino = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('materiale_v')
      .select('*')
      .order('label_articolo', { ascending: true });
    if (!err && data) {
      setItems(data as MaterialeV[]);
      if (selectedArticolo) {
        const updated = (data as MaterialeV[]).find((i) => i.codice_articolo === selectedArticolo.codice_articolo);
        if (updated) setSelectedArticolo(updated);
      }
    }
  }, [selectedArticolo]);

  const marche = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => { if (i.marca) set.add(i.marca); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const hay = [item.codice_articolo, item.label_articolo, item.marca, item.modello]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filtroTipologia !== 'tutte' && item.codice_tipologia !== filtroTipologia) return false;
      if (filtroMarca !== 'tutte' && item.marca !== filtroMarca) return false;
      if (filtroRottamato === 'rottamati' && !item.rottamato) return false;
      if (filtroRottamato === 'non-rottamati' && item.rottamato) return false;
      if (soloInGiro && item.in_giro <= 0) return false;
      if (soloDisponibili && item.disponibilita <= 0) return false;
      return true;
    });
  }, [items, query, filtroTipologia, filtroMarca, filtroRottamato, soloInGiro, soloDisponibili]);

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return confrontaTesto((av ?? '').toString(), (bv ?? '').toString()) * dir;
    });
  }, [filtered, sortKey, sortDir]);

  const filtersActive =
    !!query.trim() ||
    filtroTipologia !== 'tutte' ||
    filtroMarca !== 'tutte' ||
    filtroRottamato !== 'tutti' ||
    soloInGiro ||
    soloDisponibili;

  const azzeraFiltri = useCallback(() => {
    setQuery('');
    setFiltroTipologia('tutte');
    setFiltroMarca('tutte');
    setFiltroRottamato('tutti');
    setSoloInGiro(false);
    setSoloDisponibili(false);
  }, []);

  const handlePrintPdf = async () => {
    const today = new Date();
    const logo = await loadLogo();
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const leftMargin = 15;
    const rightMargin = 15;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(getGruppo().colore_blu_logo);
    doc.text('Giacenza Materiale Speleo', leftMargin, 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor('#555555');
    doc.text(`Generato il: ${formatDate(today)}`, leftMargin, 27);

    if (logo) {
      try {
        doc.addImage(logo, 'PNG', pageWidth - rightMargin - 19, 10, 19, 19);
      } catch {
        // il PDF resta valido anche senza logo
      }
    }

    doc.setDrawColor('#2E75B6');
    doc.setLineWidth(0.7);
    doc.line(leftMargin, 35, pageWidth - rightMargin, 35);

    const pdfItems = [...items].sort((a, b) => confrontaTesto(a.label_articolo, b.label_articolo));

    autoTable(doc, {
      startY: 41,
      margin: { left: leftMargin, right: rightMargin, bottom: 20 },
      head: [['Codice articolo', 'Articolo', 'Marca', 'Modello', 'Q.tà in giacenza']],
      body: pdfItems.map((item) => [
        item.codice_articolo ?? '',
        item.label_articolo ?? '',
        item.marca ?? '',
        item.modello ?? '',
        item.giacenza == null ? '' : String(item.giacenza),
      ]),
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2,
        textColor: '#222222',
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        font: 'helvetica',
        fontStyle: 'bold',
        fontSize: 8.5,
        textColor: '#999999',
        fillColor: false,
        lineWidth: 0,
      },
      bodyStyles: { lineWidth: 0 },
      columnStyles: {
        0: { cellWidth: 34 },
        1: { cellWidth: 94 },
        2: { cellWidth: 43 },
        3: { cellWidth: 61 },
        4: { cellWidth: 35, halign: 'center' },
      },
      didDrawCell: (data) => {
        if (data.section === 'body') {
          doc.setDrawColor('#DDDDDD');
          doc.setLineWidth(0.2);
          doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
        }
      },
    });

    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor('#777777');
      doc.text(`${page}/${totalPages}`, pageWidth - rightMargin, pageHeight - 8, { align: 'right' });
    }

    doc.save(`Gic_GiacenzaMateriale_${formatFileDate(today)}.pdf`);
  };
  /* Azione rapida dal menu: scarica il PDF della giacenza appena i dati sono caricati */
  useEffect(() => {
    if (azione?.tipo !== 'stampa-pdf' || loading) return;
    onConsumaAzione?.();
    if (!error) handlePrintPdf();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azione, loading]);
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ChevronsUpDown className="w-4 h-4 text-slate-300" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-4 h-4 text-blu-logo" />
      : <ChevronDown className="w-4 h-4 text-blu-logo" />;
  };

  const selectClass =
    'px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer';
  const checkboxClass =
    'w-4 h-4 rounded border-slate-300 accent-blu-logo cursor-pointer';

  const colonne: CsvColumn<MaterialeV>[] = useMemo(() => [
    { header: 'Codice', value: (i) => i.codice_articolo },
    { header: 'Etichetta', value: (i) => i.label_articolo ?? '' },
    { header: 'Marca', value: (i) => i.marca ?? '' },
    { header: 'Modello', value: (i) => i.modello ?? '' },
    { header: 'Giacenza', value: (i) => i.giacenza },
    { header: 'In giro', value: (i) => i.in_giro },
    { header: 'Disponibilità', value: (i) => i.disponibilita },
  ], []);

  if (selectedArticolo) {
    return (
      <ArticoloDetail
        articolo={selectedArticolo}
        tipologie={tipologie}
        articoli={articoloOptions}
        onBack={() => setSelectedArticolo(null)}
        onMovimentiChanged={reloadMagazzino}
        onApriDestinazione={(m: MovimentoArticolo) => {
          onNavigate(
            m.destinazione_tipo === 'Attività' ? 'attivita' : 'progetti',
            { tipo: m.destinazione_tipo === 'Attività' ? 'attivita' : 'progetto', id: m.id_destinazione }
          );
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Barra superiore: titolo + PDF */}
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-base font-semibold text-blu-logo">Inventario materiale</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={sorted} colonne={colonne} nomePagina="magazzino" disabled={loading || !!error || sorted.length === 0} />
          <button
            onClick={handlePrintPdf}
            disabled={loading || !!error}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed transition whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            Stampa giacenza (PDF)
          </button>
        </div>
      </div>

      {/* Ricerca + contatore */}
      <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per codice, etichetta, marca o modello…"
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
          />
        </div>
        <div className="text-sm text-slate-600 whitespace-nowrap">
          {filtersActive ? (
            <>
              <span className="font-semibold text-blu-logo">{filtered.length}</span>
              {' di '}
              <span className="font-semibold text-blu-logo">{items.length}</span>
              {' articoli'}
            </>
          ) : (
            <>
              <span className="font-semibold text-blu-logo">{items.length}</span>
              {' articoli'}
            </>
          )}
        </div>
      </div>

      {/* Filtri */}
      <div className="flex flex-wrap items-center gap-3">
        <select value={filtroTipologia} onChange={(e) => setFiltroTipologia(e.target.value)} className={selectClass}>
          <option value="tutte">Tutte le tipologie</option>
          {tipologie.map((t) => (
            <option key={t.codice_tipologia} value={t.codice_tipologia}>{t.tipologia}</option>
          ))}
        </select>

        <select value={filtroMarca} onChange={(e) => setFiltroMarca(e.target.value)} className={selectClass}>
          <option value="tutte">Tutte le marche</option>
          {marche.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>

        <select
          value={filtroRottamato}
          onChange={(e) => setFiltroRottamato(e.target.value as RottamatoFilter)}
          className={selectClass}
        >
          <option value="tutti">Tutti (rottamati incl.)</option>
          <option value="non-rottamati">Solo non rottamati</option>
          <option value="rottamati">Solo rottamati</option>
        </select>

        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none px-3 py-2.5 rounded-xl bg-white border border-slate-200">
          <input type="checkbox" checked={soloInGiro} onChange={(e) => setSoloInGiro(e.target.checked)} className={checkboxClass} />
          Solo in giro
        </label>

        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none px-3 py-2.5 rounded-xl bg-white border border-slate-200">
          <input type="checkbox" checked={soloDisponibili} onChange={(e) => setSoloDisponibili(e.target.checked)} className={checkboxClass} />
          Solo disponibili
        </label>

        <button
          onClick={azzeraFiltri}
          disabled={!filtersActive}
          className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 bg-white border border-slate-200 hover:bg-giallo-sfondo hover:text-blu-logo disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          <RotateCcw className="w-4 h-4" />
          Azzera filtri
        </button>
      </div>

      {/* Stato: caricamento */}
      {loading && <PageLoader text="Caricamento magazzino…" />}

      {/* Stato: errore */}
      {!loading && error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Errore nel caricamento</p>
            <p className="text-red-600 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Stato: vuoto */}
      {!loading && !error && sorted.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <Package className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessun articolo trovato{filtersActive && ' con i filtri attivi'}.</p>
        </div>
      )}

      {/* Tabella */}
      {!loading && !error && sorted.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  {COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      onClick={() => toggleSort(col.key)}
                      className={`px-4 py-3 whitespace-nowrap cursor-pointer select-none hover:bg-giallo-sfondo transition ${
                        col.numeric ? 'text-center' : 'text-left'
                      }`}
                    >
                      <span className={`inline-flex items-center gap-1.5 ${col.numeric ? 'justify-center' : ''}`}>
                        {col.label}
                        {sortIcon(col.key)}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((item) => (
                  <tr
                    key={item.codice_articolo}
                    onClick={() => setSelectedArticolo(item)}
                    className="hover:bg-giallo-sfondo/60 transition cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {item.codice_articolo}
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {item.label_articolo ?? '—'}
                      {item.rottamato && (
                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-600 uppercase tracking-wide">
                          Rottamato
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{item.marca ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{item.modello ?? '—'}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
                        {item.giacenza}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <ArrowUpFromLine className="w-4 h-4 text-orange-500" />
                        {item.in_giro}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-lg text-xs ${
                        item.disponibilita > 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-600'
                      }`}>
                        {item.disponibilita > 0 && <Check className="w-3.5 h-3.5" />}
                        {item.disponibilita}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}