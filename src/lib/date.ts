/* Date "di oggi" secondo l'orologio del dispositivo (non in UTC: evita lo scarto di un giorno vicino alla mezzanotte) */
export const oggiLocale = (): string => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const gg = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${gg}`;
};

/* Oltre questi giorni dal presente, la data di una relazione viene segnalata (senza bloccare) */
export const GIORNI_AVVISO_DATA_VECCHIA = 30;

/* Giorni trascorsi da una data (AAAA-MM-GG) fino a oggi */
export const giorniDa = (data: string): number => {
  const [a, m, g] = data.split('-').map(Number);
  if (!a || !m || !g) return 0;
  const inizio = Date.UTC(a, m - 1, g);
  const [oa, om, og] = oggiLocale().split('-').map(Number);
  return Math.round((Date.UTC(oa, om - 1, og) - inizio) / 86400000);
};

export const dataFutura = (data: string): boolean => !!data && data > oggiLocale();
export const dataVecchia = (data: string): boolean => !!data && giorniDa(data) > GIORNI_AVVISO_DATA_VECCHIA;

export const MSG_DATA_FUTURA =
  'Non puoi registrare una relazione con data futura. Per un\'uscita ancora da fare usa la Pianificazione.';
export const MSG_DATA_VECCHIA = 'La data è di più di 30 giorni fa. Controlla che sia quella giusta.';
export const MSG_SENZA_SOCIO =
  'Il tuo utente non è collegato a nessun socio, quindi non puoi registrare relazioni. Chiedi a un amministratore di collegarlo dalla scheda del socio.';
export const MSG_ADMIN_SENZA_SOCIO =
  'Il tuo account non è collegato al tuo socio. Collegalo dall\'Avvio guidato, in Configurazione.';
