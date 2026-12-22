/* Evento con cui le altre parti dell'app chiedono di rileggere le notifiche (es. dopo aver letto i commenti) */
export const EVENTO_NOTIFICHE = 'gic:notifiche-aggiorna';
export const aggiornaNotifiche = () => window.dispatchEvent(new Event(EVENTO_NOTIFICHE));
