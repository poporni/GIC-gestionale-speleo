export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined | Date;
}

const fmtData = (d: Date) =>
  d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });

const cellValue = (v: string | number | boolean | null | undefined | Date): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return fmtData(v);
  return String(v);
};

const needsQuotes = (s: string) =>
  s.includes(';') || s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes("'");

const escapeCell = (s: string) => (needsQuotes(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function esportaCsv<T>(righe: T[], colonne: CsvColumn<T>[], nomeFile: string): void {
  const lines: string[] = [];

  lines.push(colonne.map((c) => escapeCell(c.header)).join(';'));

  for (const riga of righe) {
    lines.push(colonne.map((c) => escapeCell(cellValue(c.value(riga)))).join(';'));
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeFile;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const csvFileDate = (d: Date = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
};
