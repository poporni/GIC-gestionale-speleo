const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });

export const confrontaTesto = (a: string | null | undefined, b: string | null | undefined) =>
  collator.compare(a ?? '', b ?? '');

/* Per ordinare gli articoli: Corda statica 20, 40, 200 (numeri in ordine naturale) */
export const perEtichettaArticolo = <T extends { label_articolo?: string | null; codice_articolo?: string | null }>(
  a: T,
  b: T
) => confrontaTesto(a.label_articolo ?? a.codice_articolo, b.label_articolo ?? b.codice_articolo);