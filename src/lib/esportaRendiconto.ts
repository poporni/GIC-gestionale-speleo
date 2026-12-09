import jsPDF from 'jspdf';
import autoTable, { type UserOptions } from 'jspdf-autotable';
import { getGruppo, urlLogoStampa, etichettaApp } from '@/lib/gruppo';

/* Dati del Rendiconto così come sono mostrati a schermo (con i filtri attivi) */
export interface DatiRendiconto {
  anno: string;
  filtri: string; // testo dei filtri attivi, vuoto se nessuno
  riepilogo: { totale: number; attivita: number; uscite: number; progetti: number; partecipazioni: number; soci: number; sociAttivi: number; ospiti: number };
  perMese: { mese: string; attivita: number; uscite: number; totale: number }[];
  perTipo: { tipo: string; attivita: number; uscite: number; totale: number }[];
  perProgetto: { progetto: string; uscite: number }[];
  presenze: { partecipante: string; socio: boolean; attivita: number; uscite: number; totale: number }[];
  elenco: {
    data: string;
    origine: string;
    tipo: string;
    luogo: string;
    progetto: string;
    descrizione: string;
    organizzatore: string;
    nPartecipanti: number;
    partecipanti: string;
  }[];
}

export interface Immagine {
  nome: string;
  titolo: string;
  blob: Blob;
  url: string;
}

let BLU = '#1F3A5F';
let GIALLO = '#F5C400';
let GIALLO_SFONDO = '#FFF1A8';
let BLU_SFONDO = '#BBD6F2';
const GRIGIO = '#555555';
/* Attività singole = giallo (con bordo blu), uscite di progetto = azzurro: stessi colori della Panoramica a schermo */
let COL_ATT = GIALLO_SFONDO;
const CONTORNO = '#8FA6BF'; // bordo morbido delle barre gialle (come il bordo blu-logo/30 a schermo)
let COL_USC = BLU_SFONDO;

/* Legge i colori scelti dall'admin (pagina Configurazione) */
const aggiornaColori = () => {
  const c = getGruppo();
  BLU = c.colore_blu_logo;
  GIALLO = c.colore_giallo_logo;
  GIALLO_SFONDO = c.colore_giallo_sfondo;
  BLU_SFONDO = c.colore_blu_sfondo;
  COL_ATT = GIALLO_SFONDO;
  COL_USC = BLU_SFONDO;
};
const FONT = 'Helvetica, Arial, sans-serif';

/* Barre con angoli stondati, come nella Panoramica a schermo */
const barraVerticalePdf = (doc: jsPDF, x: number, base: number, bw: number, hA: number, hU: number) => {
  const hTot = hA + hU;
  if (hTot <= 0) return;
  const r = Math.min(1.4, bw / 2, hTot);
  const yTop = base - hTot;
  doc.setLineWidth(0.15);
  doc.setDrawColor(CONTORNO);
  doc.setFillColor(hU > 0 ? COL_USC : COL_ATT);
  doc.roundedRect(x, yTop, bw, hTot + r, r, r, 'F');
  if (hU > 0 && hA > 0) { doc.setFillColor(COL_ATT); doc.rect(x, base - hA, bw, hA + r, 'F'); }
  doc.roundedRect(x, yTop, bw, hTot + r, r, r, 'S');
  // toglie la parte che sporge sotto la linea di base
  doc.setFillColor('#FFFFFF');
  doc.rect(x - 0.5, base + 0.1, bw + 1, r + 1, 'F');
  doc.setDrawColor('#CCCCCC');
  doc.setLineWidth(0.2);
  doc.line(x - 0.5, base, x + bw + 0.5, base);
};

const barraOrizzontalePdf = (doc: jsPDF, x: number, y: number, wA: number, wU: number, h: number) => {
  const w = wA + wU;
  if (w <= 0) return;
  const r = Math.min(1.4, h / 2, w / 2);
  doc.setLineWidth(0.15);
  doc.setDrawColor(CONTORNO);
  doc.setFillColor(wU > 0 ? COL_USC : COL_ATT);
  doc.roundedRect(x, y, w, h, r, r, 'F');
  if (wA > 0 && wU > 0) {
    doc.setFillColor(COL_ATT);
    doc.roundedRect(x, y, wA + r, h, r, r, 'F');
    doc.setFillColor(COL_USC);
    doc.rect(x + wA, y, Math.max(wU - r, 0), h, 'F');
  }
  doc.roundedRect(x, y, w, h, r, r, 'S');
};


const dataOggi = () => {
  const d = new Date();
  return {
    leggibile: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`,
    file: `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`,
  };
};

const caricaLogo = async (): Promise<string | null> => {
  aggiornaColori();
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

const caricaImmagine = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/* ═════════════════════════ PDF ═════════════════════════ */

export async function creaPdfRendiconto(dati: DatiRendiconto): Promise<void> {
  const oggi = dataOggi();
  const logo = await caricaLogo();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 15;

  /* Intestazione */
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(BLU);
  doc.text(`P A N O R A M I C A ${dati.anno}`, M, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(GRIGIO);
  doc.text(`${etichettaApp()} — generato il ${oggi.leggibile}`, M, 27);
  if (dati.filtri) {
    const righeFiltri = doc.splitTextToSize(`Filtri: ${dati.filtri}`, W - 2 * M - 30) as string[];
    doc.text(righeFiltri, M, 33);
  }
  if (logo) {
    try { doc.addImage(logo, 'PNG', W - M - 19, 10, 19, 19); } catch { /* il PDF resta valido anche senza logo */ }
  }
  doc.setDrawColor(BLU);
  doc.setLineWidth(0.7);
  doc.line(M, 38, W - M, 38);

  /* Riquadri riepilogo */
  const tessere: [string, number][] = [
    ['Totale attività e uscite', dati.riepilogo.totale],
    ['Attività singole', dati.riepilogo.attivita],
    ['Uscite di progetto', dati.riepilogo.uscite],
    ['Progetti con uscite', dati.riepilogo.progetti],
    ['Partecipazioni totali', dati.riepilogo.partecipazioni],
    ['Soci diversi coinvolti', dati.riepilogo.soci],
    [`Soci attivi nel ${dati.anno}`, dati.riepilogo.sociAttivi],
    [`Ospiti esterni nel ${dati.anno}`, dati.riepilogo.ospiti],
  ];
  const gap = 3;
  const wT = (W - 2 * M - 7 * gap) / 8;
  tessere.forEach(([label, valore], i) => {
    const x = M + i * (wT + gap);
    doc.setFillColor('#EAF3FF');
    doc.setDrawColor('#BFD9F5');
    doc.setLineWidth(0.3);
    doc.roundedRect(x, 44, wT, 20, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(BLU);
    doc.text(String(valore), x + 4, 54);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(GRIGIO);
    doc.text(label, x + 4, 60.5, { maxWidth: wT - 6 });
  });

  /* Grafico per mese */
  let y = 74;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(BLU);
  doc.text('Attività per mese', M, y);
  // legenda
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(GRIGIO);
  doc.setFillColor(COL_ATT);
  doc.setDrawColor(CONTORNO);
  doc.setLineWidth(0.2);
  doc.rect(W - M - 62, y - 3, 3, 3, 'FD');
  doc.text('Attività singole', W - M - 58, y - 0.5);
  doc.setFillColor(COL_USC);
  doc.rect(W - M - 30, y - 3, 3, 3, 'F');
  doc.text('Uscite di progetto', W - M - 26, y - 0.5);

  const chartTop = y + 8;
  const chartH = 42;
  const base = chartTop + chartH;
  const wMese = (W - 2 * M) / 12;
  const maxM = Math.max(...dati.perMese.map((m) => m.totale), 1);
  doc.setDrawColor('#CCCCCC');
  doc.setLineWidth(0.2);
  doc.line(M, base, W - M, base);
  dati.perMese.forEach((m, i) => {
    const x = M + i * wMese + wMese * 0.2;
    const bw = wMese * 0.6;
    const hA = (m.attivita / maxM) * chartH;
    const hU = (m.uscite / maxM) * chartH;
    barraVerticalePdf(doc, x, base, bw, hA, hU);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(BLU);
    if (m.totale > 0) doc.text(String(m.totale), x + bw / 2, base - hA - hU - 1.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(GRIGIO);
    doc.text(m.mese.slice(0, 3), x + bw / 2, base + 4.5, { align: 'center' });
  });
  y = base + 14;

  /* Tabelle */
  const ultimaY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;

  const sezione = (
    titolo: string,
    head: string[],
    body: (string | number)[][],
    larghezze: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>,
    fontSize = 8.5,
    ospiti: boolean[] | null = null
  ) => {
    const opzioniTabella = (startY: number): UserOptions => ({
      startY,
      margin: { left: M, right: M, bottom: 18 },
      rowPageBreak: 'avoid', // una riga non si divide mai tra due pagine
      head: [head],
      body,
      theme: 'striped',
      styles: { font: 'helvetica', fontSize, cellPadding: 1.8, textColor: '#222222', overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: BLU, textColor: '#FFFFFF', fontStyle: 'bold' },
      alternateRowStyles: { fillColor: '#F3F8FF' },
      columnStyles: larghezze,
      didParseCell: (d) => {
        if (!ospiti || d.section !== 'body' || d.column.index !== 0) return;
        if (ospiti[d.row.index]) { d.cell.styles.fontStyle = 'italic'; d.cell.styles.textColor = '#777777'; }
        else { d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = BLU; d.cell.styles.fillColor = GIALLO_SFONDO; }
      },
    });
    /* Una tabella che si dividerebbe tra due pagine parte da una pagina nuova (insieme al titolo).
       Si misura su un documento di prova identico, per non lasciare residui sulla pagina. */
    if (body.length > 0 && y > 25) {
      const prova = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      prova.setFont('helvetica', 'normal');
      autoTable(prova, opzioniTabella(y + 3));
      if (prova.getNumberOfPages() > 1) { doc.addPage(); y = 20; }
    }
    if (y > H - 45) { doc.addPage(); y = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(BLU);
    doc.text(titolo, M, y);
    if (body.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(GRIGIO);
      doc.text('Nessun dato nel periodo.', M, y + 7);
      y += 16;
      return;
    }


    autoTable(doc, opzioniTabella(y + 3));
    y = ultimaY() + 12;

  };

  /* Per tipo: grafico a barre orizzontali impilate (come nella Panoramica) */
  {
    /* Il grafico non si spezza tra due pagine: se non entra nello spazio rimasto, passa alla pagina successiva
       (solo se entra in una pagina intera; altrimenti si accetta la divisione) */
    const altezzaGrafico = 12 + Math.max(dati.perTipo.length, 1) * 6.5;
    if (y + altezzaGrafico > H - 18 && altezzaGrafico <= H - 38) { doc.addPage(); y = 20; }
    else if (y > H - 45) { doc.addPage(); y = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(BLU);
    doc.text('Per tipo', M, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(GRIGIO);
    doc.setFillColor(COL_ATT);
    doc.setDrawColor(CONTORNO);
    doc.setLineWidth(0.2);
    doc.rect(W - M - 62, y - 3, 3, 3, 'FD');
    doc.text('Attività singole', W - M - 58, y - 0.5);
    doc.setFillColor(COL_USC);
    doc.rect(W - M - 30, y - 3, 3, 3, 'F');
    doc.text('Uscite di progetto', W - M - 26, y - 0.5);
    y += 6;
    if (dati.perTipo.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.text('Nessun dato nel periodo.', M, y + 2);
      y += 12;
    } else {
      const maxT = Math.max(...dati.perTipo.map((t) => t.totale), 1);
      const hRiga = 6.5;
      const xB = M + 62;
      const wMaxB = W - M - xB - 14;
      dati.perTipo.forEach((t) => {
        if (y + hRiga > H - 18) { doc.addPage(); y = 20; }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(BLU);
        let lab = t.tipo;
        while (lab.length > 1 && doc.getTextWidth(lab) > 58) lab = lab.slice(0, -1);
        if (lab !== t.tipo) lab += '…';
        doc.text(lab, xB - 3, y + 4.2, { align: 'right' });
        const wA = (t.attivita / maxT) * wMaxB;
        const wU = (t.uscite / maxT) * wMaxB;
        barraOrizzontalePdf(doc, xB, y + 0.8, wA, wU, hRiga - 2);
        doc.setFont('helvetica', 'bold');
        doc.text(String(t.totale), xB + wA + wU + 2, y + 4.2);
        y += hRiga;
      });
      y += 8;
    }
  }
  sezione(
    'Per progetto (solo uscite di progetto)',
    ['Progetto', 'Uscite nel periodo'],
    dati.perProgetto.map((p) => [p.progetto, p.uscite]),
    { 1: { cellWidth: 45, halign: 'center' } }
  );
  sezione(
    'Presenze (in giallo i soci, in corsivo gli ospiti esterni)',
    ['Partecipante', 'Partecipazioni totali', 'In attività singole', 'In uscite di progetto'],
    dati.presenze.map((p) => [p.partecipante, p.totale, p.attivita || '—', p.uscite || '—']),
    { 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' } },
    8.5,
    dati.presenze.map((p) => !p.socio)
  );
  sezione(
    `Elenco completo (${dati.elenco.length})`,
    ['Data', 'Origine', 'Tipo', 'Luogo', 'Progetto', 'Descrizione', 'Organizzatore', 'N.', 'Partecipanti'],
    dati.elenco.map((r) => [
      r.data,
      r.origine,
      r.tipo || '—',
      r.luogo || '—',
      r.progetto || '—',
      r.descrizione.length > 90 ? `${r.descrizione.slice(0, 90)}…` : r.descrizione || '—',
      r.organizzatore || '—',
      r.nPartecipanti,
      r.partecipanti || '—',
    ]),
    {
      0: { cellWidth: 19 },
      1: { cellWidth: 22 },
      2: { cellWidth: 24 },
      3: { cellWidth: 32 },
      4: { cellWidth: 32 },
      5: { cellWidth: 48 },
      6: { cellWidth: 27 },
      7: { cellWidth: 7, halign: 'center' },
    },
    7.5
  );

  /* Numero di pagina */
  const totale = doc.getNumberOfPages();
  for (let p = 1; p <= totale; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor('#777777');
    doc.text(`${p}/${totale}`, W - M, H - 8, { align: 'right' });
  }

  doc.save(`Gic_Panoramica_${dati.anno}_${oggi.file}.pdf`);
}

/* ═════════════════════ IMMAGINI PNG (16:9) ═════════════════════ */

const LARG = 1920;
const ALT = 1080;

const rettArrotondato = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
};

const troncaTesto = (ctx: CanvasRenderingContext2D, testo: string, maxLarg: number) => {
  if (ctx.measureText(testo).width <= maxLarg) return testo;
  let t = testo;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxLarg) t = t.slice(0, -1);
  return `${t}…`;
};

const nuovaSlide = (titolo: string, sottotitolo: string, logo: HTMLImageElement | null, dataLeggibile: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = LARG;
  canvas.height = ALT;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, LARG, ALT);

  // fascia titolo
  ctx.fillStyle = BLU;
  ctx.fillRect(0, 0, LARG, 170);
  ctx.fillStyle = GIALLO;
  ctx.fillRect(0, 170, LARG, 10);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `bold 66px ${FONT}`;
  ctx.fillText(troncaTesto(ctx, titolo, LARG - 360), 80, 96);
  if (sottotitolo) {
    ctx.fillStyle = GIALLO_SFONDO;
    ctx.font = `28px ${FONT}`;
    ctx.fillText(troncaTesto(ctx, sottotitolo, LARG - 360), 80, 142);
  }
  // logo
  ctx.fillStyle = '#FFFFFF';
  rettArrotondato(ctx, LARG - 80 - 120, 25, 120, 120, 24);
  ctx.fill();
  if (logo) {
    const lato = 96;
    ctx.drawImage(logo, LARG - 80 - 120 + 12, 25 + 12, lato, lato);
  }

  // piè di pagina
  ctx.fillStyle = '#888888';
  ctx.font = `22px ${FONT}`;
  ctx.fillText(etichettaApp(), 80, ALT - 28);
  ctx.textAlign = 'right';
  ctx.fillText(dataLeggibile, LARG - 80, ALT - 28);
  ctx.textAlign = 'left';

  return { canvas, ctx };
};

const inBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Impossibile creare l\'immagine.'))), 'image/png')
  );

const legenda = (ctx: CanvasRenderingContext2D, xFine: number, y: number) => {
  ctx.font = `26px ${FONT}`;
  ctx.textAlign = 'left';
  const voci: [string, string, boolean][] = [
    ['Attività singole', COL_ATT, true],
    ['Uscite di progetto', COL_USC, false],
  ];
  let x = xFine;
  for (let i = voci.length - 1; i >= 0; i--) {
    const [testo, colore, bordo] = voci[i];
    const larg = ctx.measureText(testo).width;
    x -= larg;
    ctx.fillStyle = '#444444';
    ctx.fillText(testo, x, y);
    x -= 40;
    ctx.fillStyle = colore;
    ctx.fillRect(x, y - 24, 28, 28);
    if (bordo) { ctx.strokeStyle = CONTORNO; ctx.lineWidth = 2; ctx.strokeRect(x, y - 24, 28, 28); }
    x -= 50;
  }
};

const barraImpilata = (
  ctx: CanvasRenderingContext2D,
  x: number, y: number, wA: number, wU: number, h: number
) => {
  const w = wA + wU;
  if (w <= 0) return;
  const r = Math.min(h / 2, w / 2, 14);
  const tracciato = () => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  ctx.save();
  tracciato();
  ctx.clip();
  if (wA > 0) { ctx.fillStyle = COL_ATT; ctx.fillRect(x, y, wA, h); }
  if (wU > 0) { ctx.fillStyle = COL_USC; ctx.fillRect(x + wA, y, wU, h); }
  ctx.restore();
  tracciato();
  ctx.strokeStyle = CONTORNO;
  ctx.lineWidth = 2;
  ctx.stroke();
};

export async function creaImmaginiRendiconto(dati: DatiRendiconto): Promise<Immagine[]> {
  const oggi = dataOggi();
  const logoSrc = await caricaLogo();
  const logo = logoSrc ? await caricaImmagine(logoSrc) : null;
  const sottotitoloBase = dati.filtri ? `Filtri: ${dati.filtri}` : 'Attività singole e uscite di progetto';
  const slide: { slug: string; titolo: string; canvas: HTMLCanvasElement }[] = [];

  /* 1. Riepilogo */
  {
    const { canvas, ctx } = nuovaSlide(`P A N O R A M I C A ${dati.anno}`, sottotitoloBase, logo, oggi.leggibile);
    const tessere: [string, number][] = [
      ['Totale attività e uscite', dati.riepilogo.totale],
      ['Attività singole', dati.riepilogo.attivita],
      ['Uscite di progetto', dati.riepilogo.uscite],
      ['Progetti con uscite', dati.riepilogo.progetti],
      ['Partecipazioni totali', dati.riepilogo.partecipazioni],
      ['Soci diversi coinvolti', dati.riepilogo.soci],
      [`Soci attivi nel ${dati.anno}`, dati.riepilogo.sociAttivi],
      [`Ospiti esterni nel ${dati.anno}`, dati.riepilogo.ospiti],
    ];
    const wT = 410, hT = 270, gap = 40;
    tessere.forEach(([label, valore], i) => {
      const col = i % 4, riga = Math.floor(i / 4);
      const x = 80 + col * (wT + gap);
      const y = 250 + riga * (hT + gap);
      ctx.fillStyle = '#EAF3FF';
      rettArrotondato(ctx, x, y, wT, hT, 28);
      ctx.fill();
      ctx.fillStyle = i === 1 ? COL_ATT : i === 2 ? COL_USC : GIALLO;
      ctx.fillRect(x, y + 40, 14, hT - 80);
      ctx.fillStyle = BLU;
      ctx.font = `bold 130px ${FONT}`;
      ctx.fillText(String(valore), x + 50, y + 150);
      ctx.fillStyle = GRIGIO;
      ctx.font = `28px ${FONT}`;
      ctx.fillText(troncaTesto(ctx, label, wT - 70), x + 50, y + 215);
    });
    slide.push({ slug: 'riepilogo', titolo: 'Riepilogo', canvas });
  }

  /* 2. Attività per mese */
  {
    const { canvas, ctx } = nuovaSlide(`Attività per mese · ${dati.anno}`, sottotitoloBase, logo, oggi.leggibile);
    legenda(ctx, LARG - 80, 245);
    const x0 = 170, x1 = LARG - 80;
    const yTop = 290, yBase = 900;
    const maxM = Math.max(...dati.perMese.map((m) => m.totale), 1);
    const passo = maxM <= 5 ? 1 : maxM <= 20 ? 5 : maxM <= 50 ? 10 : 20;
    const maxGriglia = Math.ceil(maxM / passo) * passo;
    ctx.font = `24px ${FONT}`;
    for (let v = 0; v <= maxGriglia; v += passo) {
      const yy = yBase - (v / maxGriglia) * (yBase - yTop);
      ctx.strokeStyle = v === 0 ? '#888888' : '#E3E8EE';
      ctx.lineWidth = v === 0 ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke();
      ctx.fillStyle = '#777777';
      ctx.textAlign = 'right';
      ctx.fillText(String(v), x0 - 18, yy + 8);
    }
    ctx.textAlign = 'left';
    const wMese = (x1 - x0) / 12;
    dati.perMese.forEach((m, i) => {
      const bx = x0 + i * wMese + wMese * 0.18;
      const bw = wMese * 0.64;
      const hA = (m.attivita / maxGriglia) * (yBase - yTop);
      const hU = (m.uscite / maxGriglia) * (yBase - yTop);
      if (hA + hU > 0) {
        const hTot = hA + hU, yT = yBase - hTot, r = Math.min(12, bw / 2, hTot);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx, yBase);
        ctx.lineTo(bx, yT + r);
        ctx.arcTo(bx, yT, bx + r, yT, r);
        ctx.lineTo(bx + bw - r, yT);
        ctx.arcTo(bx + bw, yT, bx + bw, yT + r, r);
        ctx.lineTo(bx + bw, yBase);
        ctx.closePath();
        ctx.clip();
        if (hA > 0) { ctx.fillStyle = COL_ATT; ctx.fillRect(bx, yBase - hA, bw, hA); }
        if (hU > 0) { ctx.fillStyle = COL_USC; ctx.fillRect(bx, yT, bw, hU); }
        ctx.restore();
        // contorno unico su tutta la barra (cima stondata)
        ctx.beginPath();
        ctx.moveTo(bx, yBase);
        ctx.lineTo(bx, yT + r);
        ctx.arcTo(bx, yT, bx + r, yT, r);
        ctx.lineTo(bx + bw - r, yT);
        ctx.arcTo(bx + bw, yT, bx + bw, yT + r, r);
        ctx.lineTo(bx + bw, yBase);
        ctx.strokeStyle = CONTORNO; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.textAlign = 'center';
      if (m.totale > 0) {
        ctx.fillStyle = BLU;
        ctx.font = `bold 34px ${FONT}`;
        ctx.fillText(String(m.totale), bx + bw / 2, yBase - hA - hU - 14);
      }
      ctx.fillStyle = GRIGIO;
      ctx.font = `28px ${FONT}`;
      ctx.fillText(m.mese.slice(0, 3), bx + bw / 2, yBase + 44);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = BLU;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(`Totale: ${dati.perMese.reduce((s, m) => s + m.totale, 0)}`, 80, 245);
    slide.push({ slug: 'per-mese', titolo: 'Attività per mese', canvas });
  }

  /* Barre orizzontali (tipo, progetti, presenze) */
  const slideBarre = (
    slug: string,
    titolo: string,
    righe: { label: string; a: number; u: number }[],
    max: number,
    mostraLegenda: boolean
  ) => {
    if (righe.length === 0) return;
    const { canvas, ctx } = nuovaSlide(`${titolo} · ${dati.anno}`, sottotitoloBase, logo, oggi.leggibile);
    if (mostraLegenda) legenda(ctx, LARG - 80, 245);
    const visibili = righe.slice(0, max);
    const yTop = 280;
    const yFine = righe.length > max ? 980 : 1010;
    const hRiga = Math.min(64, (yFine - yTop) / visibili.length);
    const xLabel = 80, wLabel = 720;
    const xBarra = xLabel + wLabel + 20;
    const wMax = LARG - 80 - xBarra - 110;
    const maxVal = Math.max(...visibili.map((r) => r.a + r.u), 1);
    const dimFont = Math.max(22, Math.min(32, Math.round(hRiga * 0.5)));
    visibili.forEach((r, i) => {
      const y = yTop + i * hRiga;
      ctx.font = `${dimFont}px ${FONT}`;
      ctx.fillStyle = BLU;
      ctx.textAlign = 'right';
      ctx.fillText(troncaTesto(ctx, r.label, wLabel), xLabel + wLabel, y + hRiga * 0.64);
      ctx.textAlign = 'left';
      const hB = hRiga * 0.66;
      const wA = (r.a / maxVal) * wMax;
      const wU = (r.u / maxVal) * wMax;
      barraImpilata(ctx, xBarra, y + (hRiga - hB) / 2, wA, wU, hB);
      ctx.fillStyle = BLU;
      ctx.font = `bold ${dimFont}px ${FONT}`;
      ctx.fillText(String(r.a + r.u), xBarra + wA + wU + 16, y + hRiga * 0.64);
    });
    if (righe.length > max) {
      ctx.fillStyle = '#777777';
      ctx.font = `italic 24px ${FONT}`;
      ctx.fillText(`… e altri ${righe.length - max}`, xBarra, 1030);
    }
    slide.push({ slug, titolo, canvas });
  };

  slideBarre('per-tipo', 'Per tipo', dati.perTipo.map((t) => ({ label: t.tipo, a: t.attivita, u: t.uscite })), 10, true);
  slideBarre('per-progetto', 'Uscite per progetto', dati.perProgetto.map((p) => ({ label: p.progetto, a: 0, u: p.uscite })), 10, false);
  slideBarre('presenze', 'Presenze', dati.presenze.map((p) => ({ label: p.socio ? p.partecipante : `${p.partecipante} (ospite)`, a: p.attivita, u: p.uscite })), 15, true);

  const risultato: Immagine[] = [];
  for (let i = 0; i < slide.length; i++) {
    const s = slide[i];
    const blob = await inBlob(s.canvas);
    risultato.push({
      nome: `Gic_Panoramica_${dati.anno}_${i + 1}_${s.slug}.png`,
      titolo: s.titolo,
      blob,
      url: URL.createObjectURL(blob),
    });
  }
  return risultato;
}

export const scaricaUrl = (url: string, nome: string) => {
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
};