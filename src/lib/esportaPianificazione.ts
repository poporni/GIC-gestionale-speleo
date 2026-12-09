import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getGruppo, urlLogoStampa, etichettaApp } from '@/lib/gruppo';

/* ───────── Tipi e utilità condivise (usate anche dalla pagina Pianificazione) ───────── */

export type StatoPianificazione = 'da_pianificare' | 'programmata' | 'annullata';

export const STATO_LABEL: Record<StatoPianificazione, string> = {
  da_pianificare: 'Da pianificare',
  programmata: 'Programmata',
  annullata: 'Annullata',
};

export const PRIORITA_LABEL: Record<string, string> = {
  alta: 'Alta',
  media: 'Media',
  bassa: 'Bassa',
};

export interface VocePdf {
  data_inizio: string | null;
  data_fine: string | null;
  tipo: string | null;
  topos: string | null;
  descrizione: string | null;
  organizzatore: string | null;
  soci_partecipanti: string[] | null;
  note: string | null;
  stato: StatoPianificazione;
  priorita: string | null;
  numero_catasto: string | null;
  tipo_coordinate: string | null;
  coordinate: string | null;
  perche_interessante: string | null;
  segnalata_da: string | null;
  link_allegati: string | null;
  label_progetto: string | null;
  materiale_extra: string | null;
}

export interface RigaMatPdf {
  label_articolo: string | null;
  codice_articolo: string;
  necessario: number;
  in_loco: number;
  da_portare: number;
}

const dataLocale = (s: string) => new Date(`${s}T00:00:00`);

/* "ven 28/11/2026" */
export const fmtDataBreve = (s: string | null): string => {
  if (!s) return '';
  return dataLocale(s).toLocaleDateString('it-IT', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

/* "ven 28/11/2026" oppure "sab 28/11 – dom 29/11/2026"; senza data: "Da definire" */
export const fmtPeriodo = (inizio: string | null, fine: string | null): string => {
  if (!inizio) return 'Da definire';
  if (!fine || fine === inizio) return fmtDataBreve(inizio);
  const corto = dataLocale(inizio).toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit' });
  return `${corto} – ${fmtDataBreve(fine)}`;
};

export const fmtDataSemplice = (s: string | null): string =>
  s ? dataLocale(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

/* ───────── PDF ───────── */

let BLU = '#1F3A5F';
const GRIGIO = '#555555';
const BLU_CHIARO = '#EAF3FF';
const BORDO = '#BFD9F5';

const dataOggi = () => {
  const d = new Date();
  return {
    leggibile: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`,
    file: `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`,
  };
};

const caricaLogo = async (): Promise<string | null> => {
  try {
    BLU = getGruppo().colore_blu_logo;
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

const nomeFile = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

const numeraPagine = (doc: jsPDF) => {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(GRIGIO);
    doc.text(`Pagina ${i} di ${n}`, W - 15, H - 8, { align: 'right' });
    doc.text(etichettaApp(), 15, H - 8);
  }
};

const intestazione = (doc: jsPDF, logo: string | null, titolo: string, sotto: string) => {
  const W = doc.internal.pageSize.getWidth();
  const M = 15;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(BLU);
  const righeTitolo = doc.splitTextToSize(titolo, W - 2 * M - 24) as string[];
  doc.text(righeTitolo, M, 20);
  const yS = 20 + righeTitolo.length * 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(GRIGIO);
  const righeSotto = doc.splitTextToSize(sotto, W - 2 * M - 24) as string[];
  doc.text(righeSotto, M, yS);
  if (logo) {
    try { doc.addImage(logo, 'PNG', W - M - 19, 10, 19, 19); } catch { /* PDF valido anche senza logo */ }
  }
  const yLinea = Math.max(yS + righeSotto.length * 4.5, 32) + 2;
  doc.setDrawColor(BLU);
  doc.setLineWidth(0.7);
  doc.line(M, yLinea, W - M, yLinea);
  return yLinea + 6;
};

/* ═══════════ PDF del programma di un periodo ═══════════ */

export async function creaPdfProgramma(
  voci: VocePdf[],
  descrizionePeriodo: string,
  nota?: string
): Promise<void> {
  const oggi = dataOggi();
  const logo = await caricaLogo();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const M = 15;

  const y = intestazione(
    doc,
    logo,
    'Programma attività',
    `${descrizionePeriodo}${nota ? ` — ${nota}` : ''} · generato il ${oggi.leggibile}`
  );

  const body = voci.map((v) => [
    fmtPeriodo(v.data_inizio, v.data_fine),
    v.tipo ?? '',
    v.topos ?? '',
    v.descrizione ?? '',
    v.organizzatore ?? '',
    (v.soci_partecipanti ?? []).join('; '),
    v.note ?? '',
    STATO_LABEL[v.stato],
  ]);

  if (body.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(GRIGIO);
    doc.text('Nessuna uscita in programma nel periodo scelto.', M, y + 4);
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: 18 },
      head: [['Data', 'Tipo', 'Luogo', 'Descrizione', 'Organizzatore', 'Partecipanti previsti', 'Note', 'Stato']],
      body,
      theme: 'striped',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.8, textColor: '#222222', overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: BLU, textColor: '#FFFFFF', fontStyle: 'bold' },
      alternateRowStyles: { fillColor: BLU_CHIARO },
      columnStyles: {
        0: { cellWidth: 30 },
        1: { cellWidth: 32 },
        2: { cellWidth: 42 },
        3: { cellWidth: 40 },
        4: { cellWidth: 27 },
        5: { cellWidth: 33 },
        6: { cellWidth: 38 },
        7: { cellWidth: 25 },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && voci[data.row.index]?.stato === 'annullata') {
          data.cell.styles.textColor = '#999999';
          data.cell.styles.fontStyle = 'italic';
        }
      },
    });
  }

  numeraPagine(doc);
  doc.save(`Gic_Programma_${oggi.file}.pdf`);
}

/* ═══════════ PDF di dettaglio della singola uscita ═══════════ */

export async function creaPdfScheda(voce: VocePdf, righe: RigaMatPdf[]): Promise<void> {
  const oggi = dataOggi();
  const logo = await caricaLogo();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 15;

  const titolo = voce.topos || voce.descrizione || voce.tipo || 'Uscita';
  let y = intestazione(
    doc,
    logo,
    titolo,
    `${fmtPeriodo(voce.data_inizio, voce.data_fine)} · ${STATO_LABEL[voce.stato]} · generato il ${oggi.leggibile}`
  );

  const campi: [string, string][] = [
    ['Tipo', voce.tipo ?? ''],
    ['Descrizione', voce.descrizione ?? ''],
    ['Organizzatore', voce.organizzatore ?? ''],
    ['Partecipanti previsti', (voce.soci_partecipanti ?? []).join('; ')],
    ['Progetto collegato', voce.label_progetto ?? ''],
    ['Priorità', voce.priorita ? PRIORITA_LABEL[voce.priorita] ?? voce.priorita : ''],
    ['N. catasto', voce.numero_catasto ?? ''],
    [
      'Coordinate',
      voce.coordinate ? `${voce.coordinate}${voce.tipo_coordinate ? ` (${voce.tipo_coordinate})` : ''}` : '',
    ],
    ['Perché è interessante', voce.perche_interessante ?? ''],
    ['Note', voce.note ?? ''],
    ['Segnalata da', voce.segnalata_da ?? ''],
    ['Allegati', voce.link_allegati ?? ''],
  ].filter(([, v]) => v !== '') as [string, string][];

  if (campi.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: 18 },
      body: campi,
      theme: 'plain',
      styles: { font: 'helvetica', fontSize: 10, cellPadding: { top: 1.6, bottom: 1.6, left: 1.5, right: 1.5 }, textColor: '#222222', overflow: 'linebreak', valign: 'top' },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: 'bold', textColor: BLU },
        1: { cellWidth: W - 2 * M - 44 },
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 1) {
          doc.setDrawColor(BORDO);
          doc.setLineWidth(0.2);
          doc.line(M, data.cell.y + data.cell.height, W - M, data.cell.y + data.cell.height);
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  /* Materiale da preparare */
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(BLU);
  if (y > doc.internal.pageSize.getHeight() - 50) { doc.addPage(); y = 20; }
  doc.text('Materiale da preparare', M, y);
  y += 3;

  if (righe.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(GRIGIO);
    doc.text('Nessun articolo di magazzino indicato.', M, y + 6);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: 18 },
      head: [['', 'Articolo', 'Serve', 'Già in loco', 'Da portare']],
      body: righe.map((r) => ['', r.label_articolo?.trim() || r.codice_articolo, r.necessario, r.in_loco, r.da_portare]),
      theme: 'striped',
      styles: { font: 'helvetica', fontSize: 10, cellPadding: 2, textColor: '#222222', valign: 'middle' },
      headStyles: { fillColor: BLU, textColor: '#FFFFFF', fontStyle: 'bold' },
      alternateRowStyles: { fillColor: BLU_CHIARO },
      columnStyles: {
        0: { cellWidth: 9 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 24, halign: 'center' },
        4: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      },
      didDrawCell: (data) => {
        // casella da spuntare a mano
        if (data.section === 'body' && data.column.index === 0) {
          doc.setDrawColor(BLU);
          doc.setLineWidth(0.3);
          doc.rect(data.cell.x + 2, data.cell.y + data.cell.height / 2 - 2, 4, 4);
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  if (voce.materiale_extra && voce.materiale_extra.trim()) {
    if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(BLU);
    doc.text('Altro materiale (non a magazzino)', M, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor('#222222');
    const righeTesto = doc.splitTextToSize(voce.materiale_extra.trim(), W - 2 * M) as string[];
    doc.text(righeTesto, M, y + 7);
  }

  numeraPagine(doc);
  doc.save(`Gic_Uscita_${voce.data_inizio ?? 'senza_data'}_${nomeFile(titolo)}.pdf`);
}