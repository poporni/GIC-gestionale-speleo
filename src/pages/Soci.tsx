import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  Users,
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  Mail,
  Phone,
  KeyRound,
  Copy,
  Check,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import type { SocioConRiservati, SocioRiservato, ProfiloUtente } from '@/lib/types';
import PageLoader from '@/components/PageLoader';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';
import SchedaSocio from '@/components/SchedaSocio';

type AttivoFilter = 'attivi' | 'non-attivi' | 'tutti';

interface FormState {
  nome: string;
  cognome: string;
  anno_di_associazione: string;
  attivo: boolean;
  email: string;
  numero_telefono: string;
  data_di_nascita: string;
}

const emptyForm = (): FormState => ({
  nome: '',
  cognome: '',
  anno_di_associazione: '',
  attivo: true,
  email: '',
  numero_telefono: '',
  data_di_nascita: '',
});

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const riservato = (s: SocioConRiservati): SocioRiservato | null => {
  const r = s.soci_riservati;
  if (!r) return null;
  return Array.isArray(r) ? (r[0] ?? null) : r;
};

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

interface SociProps {
  onApriDettaglio?: (tipo: 'attivita' | 'progetto', id: string, tab?: 'uscite' | 'materiale') => void;
  /* Richiesta dal menu "Il mio profilo": apre la scheda di questo socio */
  socioRichiesto?: { id: number; ts: number } | null;
  onConsumaSocio?: () => void;
}

export default function Soci({ onApriDettaglio, socioRichiesto, onConsumaSocio }: SociProps) {
  const { isAdmin, idSocio } = useRole();
  const idSocioCorrente = idSocio;
  const [socioApertoId, setSocioApertoId] = useState<number | null>(null);

  const [soci, setSoci] = useState<SocioConRiservati[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filtroAttivo, setFiltroAttivo] = useState<AttivoFilter>('attivi');
  const [filtroAnno, setFiltroAnno] = useState('tutti');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteSocio, setDeleteSocio] = useState<SocioConRiservati | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  /* Utenze */
  const [profili, setProfili] = useState<ProfiloUtente[]>([]);
  const [utenzaSocio, setUtenzaSocio] = useState<SocioConRiservati | null>(null);
  const [utenzaMode, setUtenzaMode] = useState<'crea' | 'reimposta' | 'revoca'>('crea');
  const [utenzaOpen, setUtenzaOpen] = useState(false);
  const [utenzaEmail, setUtenzaEmail] = useState('');
  const [utenzaRuolo, setUtenzaRuolo] = useState<'utente' | 'admin'>('utente');
  const [utenzaWorking, setUtenzaWorking] = useState(false);
  const [utenzaError, setUtenzaError] = useState<string | null>(null);
  const [passwordTemporanea, setPasswordTemporanea] = useState<string | null>(null);
  const [copiata, setCopiata] = useState(false);
  const [offriUtenza, setOffriUtenza] = useState<SocioConRiservati | null>(null);
  const [avvisoMagazziniere, setAvvisoMagazziniere] = useState(false);

  useEffect(() => {
    if (!avvisoMagazziniere) return;
    const t = setTimeout(() => setAvvisoMagazziniere(false), 8000);
    return () => clearTimeout(t);
  }, [avvisoMagazziniere]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = supabase.from('soci').select('id_socio, nome, cognome, anno_di_associazione, attivo, label_socio');
    if (isAdmin) query.select('id_socio, nome, cognome, anno_di_associazione, attivo, label_socio, soci_riservati(id_socio, email, numero_telefono, data_di_nascita)');
    const { data, error: err } = await query;
    if (err) setError(err.message);
    else setSoci((data ?? []) as SocioConRiservati[]);
    if (isAdmin) {
      const { data: profiliData } = await supabase.from('profili_utenti').select('user_id, id_socio, ruolo');
      if (!profiliData) setProfili([]);
      else setProfili(profiliData as ProfiloUtente[]);
    } else {
      setProfili([]);
    }
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!socioRichiesto) return;
    setSocioApertoId(socioRichiesto.id);
    onConsumaSocio?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socioRichiesto]);

  const socioAperto = useMemo(
    () => (socioApertoId == null ? null : soci.find((x) => x.id_socio === socioApertoId) ?? null),
    [soci, socioApertoId]
  );

  const profiloDi = (id_socio: number) => profili.find((p) => p.id_socio === id_socio) ?? null;

  const anni = useMemo(() => {
    const set = new Set<number>();
    soci.forEach((s) => { if (s.anno_di_associazione != null) set.add(s.anno_di_associazione); });
    return Array.from(set).sort((a, b) => b - a);
  }, [soci]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return soci
      .filter((s) => {
        if (filtroAttivo === 'attivi' && !s.attivo) return false;
        if (filtroAttivo === 'non-attivi' && s.attivo) return false;
        if (filtroAnno !== 'tutti' && String(s.anno_di_associazione) !== filtroAnno) return false;
        if (q) {
          const r = riservato(s);
          const hay = [s.label_socio, s.nome, s.cognome, r?.email, r?.numero_telefono]
            .filter(Boolean).join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        (a.label_socio ?? '').localeCompare(b.label_socio ?? '', 'it', { numeric: false })
      );
  }, [soci, query, filtroAttivo, filtroAnno]);

  const colonne: CsvColumn<SocioConRiservati>[] = useMemo(() => {
    const base: CsvColumn<SocioConRiservati>[] = [
      { header: 'Cognome', value: (s) => s.cognome ?? '' },
      { header: 'Nome', value: (s) => s.nome ?? '' },
      { header: 'Anno di associazione', value: (s) => s.anno_di_associazione ?? '' },
      { header: 'Attivo', value: (s) => (s.attivo ? 'Sì' : 'No') },
    ];
    if (!isAdmin) return base;
    return [
      ...base,
      { header: 'Email', value: (s) => riservato(s)?.email ?? '' },
      { header: 'Telefono', value: (s) => riservato(s)?.numero_telefono ?? '' },
      { header: 'Data di nascita', value: (s) => fmtData(riservato(s)?.data_di_nascita ?? null) },
    ];
  }, [isAdmin]);

  const openNew = () => {
    setEditingId(null);
    setForm(emptyForm());
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (s: SocioConRiservati) => {
    setEditingId(s.id_socio);
    const r = riservato(s);
    setForm({
      nome: s.nome ?? '',
      cognome: s.cognome ?? '',
      anno_di_associazione: s.anno_di_associazione == null ? '' : String(s.anno_di_associazione),
      attivo: s.attivo,
      email: r?.email ?? '',
      numero_telefono: r?.numero_telefono ?? '',
      data_di_nascita: r?.data_di_nascita ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setFormError(null);
    if (!form.nome.trim()) { setFormError('Il nome è obbligatorio.'); return; }
    if (!form.cognome.trim()) { setFormError('Il cognome è obbligatorio.'); return; }

    let anno: number | null = null;
    if (form.anno_di_associazione.trim()) {
      anno = parseInt(form.anno_di_associazione, 10);
      if (isNaN(anno) || anno < 1950) {
        setFormError("L'anno di associazione deve essere un intero di almeno 1950.");
        return;
      }
    }

    setSaving(true);
    const socioPayload = {
      nome: form.nome.trim(),
      cognome: form.cognome.trim(),
      anno_di_associazione: anno,
      /* Nuovo socio senza anno di associazione: non attivo (e il database non crea il periodo di attività) */
      attivo: !editingId && anno == null ? false : form.attivo,
    };

    let socioError: string | null = null;
    let idSocio = editingId;

    if (editingId) {
      const { error } = await supabase.from('soci').update(socioPayload).eq('id_socio', editingId);
      socioError = error?.message ?? null;
    } else {
      const { data, error } = await supabase
        .from('soci')
        .insert(socioPayload)
        .select('id_socio')
        .single();
      socioError = error?.message ?? null;
      if (!error && data) idSocio = (data as { id_socio: number }).id_socio;
    }

    if (socioError) { setSaving(false); setFormError(socioError); return; }

    if (isAdmin) {
      const { error: risError } = await supabase
        .from('soci_riservati')
        .upsert({
          id_socio: idSocio,
          email: form.email.trim() || null,
          numero_telefono: form.numero_telefono.trim() || null,
          data_di_nascita: form.data_di_nascita || null,
        });
      if (risError) { setSaving(false); setFormError(risError.message); return; }
    }

    setSaving(false);
    setModalOpen(false);
    await load();

    if (!form.attivo) setAvvisoMagazziniere(true);

    /* Solo per i nuovi soci: proponi la creazione dell'utenza */
    if (!editingId && idSocio != null) {
      const { data: nuovoSocio } = await supabase
        .from('soci')
        .select('id_socio, nome, cognome, anno_di_associazione, attivo, label_socio, soci_riservati(id_socio, email, numero_telefono, data_di_nascita)')
        .eq('id_socio', idSocio)
        .maybeSingle();
      if (nuovoSocio) setOffriUtenza(nuovoSocio as unknown as SocioConRiservati);
    }
  };

  const handleDelete = async () => {
    if (!deleteSocio) return;
    setDeleting(true);
    setDeleteError(null);
    const { error } = await supabase.from('soci').delete().eq('id_socio', deleteSocio.id_socio);
    setDeleting(false);
    if (error) {
      setDeleteError(
        error.code === '23503' || error.message.includes('foreign key')
          ? 'Il socio è collegato a progetti, attività o al ruolo di magazziniere: segnalo come non attivo invece di eliminarlo'
          : error.message
      );
      return;
    }
    setDeleteSocio(null);
    setSocioApertoId(null);
    await load();
  };

  const segnaNonAttivo = async () => {
    if (!deleteSocio) return;
    setDeleting(true);
    await supabase.from('soci').update({ attivo: false }).eq('id_socio', deleteSocio.id_socio);
    setDeleting(false);
    setDeleteSocio(null);
    await load();
    setAvvisoMagazziniere(true);
  };

  /* ── Utenze ── */
  const openUtenza = (s: SocioConRiservati, mode: 'crea' | 'reimposta' | 'revoca' = 'crea') => {
    setUtenzaSocio(s);
    setUtenzaMode(mode);
    setUtenzaEmail(riservato(s)?.email ?? '');
    setUtenzaRuolo('utente');
    setUtenzaError(null);
    setUtenzaOpen(true);
  };

  const chiudiUtenza = () => {
    setUtenzaOpen(false);
    setUtenzaSocio(null);
    setPasswordTemporanea(null);
    setCopiata(false);
  };

  const chiamaUtenze = async (body: Record<string, unknown>): Promise<{ ok?: boolean; password_temporanea?: string; errore?: string }> => {
    const { data, error } = await supabase.functions.invoke('gestione-utenze', { body });
    if (error) return { errore: error.message };
    if (!data || typeof data !== 'object') return { errore: 'Risposta inattesa dal server.' };
    return data as { ok?: boolean; password_temporanea?: string; errore?: string };
  };

  const confermaUtenza = async () => {
    if (!utenzaSocio) return;
    setUtenzaError(null);

    if (utenzaMode === 'crea') {
      if (!utenzaEmail.trim()) { setUtenzaError('L\'email è obbligatoria.'); return; }
      setUtenzaWorking(true);
      const res = await chiamaUtenze({
        azione: 'crea',
        id_socio: utenzaSocio.id_socio,
        email: utenzaEmail.trim(),
        ruolo: utenzaRuolo,
      });
      setUtenzaWorking(false);
      if (res.errore) { setUtenzaError(res.errore); return; }
      setPasswordTemporanea(res.password_temporanea ?? null);
      await load();
      return;
    }

    if (utenzaMode === 'reimposta') {
      setUtenzaWorking(true);
      const res = await chiamaUtenze({ azione: 'reimposta_password', id_socio: utenzaSocio.id_socio });
      setUtenzaWorking(false);
      if (res.errore) { setUtenzaError(res.errore); return; }
      setPasswordTemporanea(res.password_temporanea ?? null);
      return;
    }

    if (utenzaMode === 'revoca') {
      setUtenzaWorking(true);
      const res = await chiamaUtenze({ azione: 'revoca', id_socio: utenzaSocio.id_socio });
      setUtenzaWorking(false);
      if (res.errore) { setUtenzaError(res.errore); return; }
      chiudiUtenza();
      await load();
    }
  };

  const copiaPassword = async () => {
    if (!passwordTemporanea) return;
    try {
      await navigator.clipboard.writeText(passwordTemporanea);
      setCopiata(true);
      setTimeout(() => setCopiata(false), 2000);
    } catch {
      setCopiata(false);
    }
  };

  const modali = (
    <>
      {/* Modale modulo socio */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
  <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-2 sm:my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">
                {editingId ? 'Modifica socio' : 'Nuovo socio'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-5 space-y-4">
              <div>
                <label className={labelClass}>Nome <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={form.nome}
                  onChange={(e) => setForm(f => ({ ...f, nome: e.target.value }))}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Cognome <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={form.cognome}
                  onChange={(e) => setForm(f => ({ ...f, cognome: e.target.value }))}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Anno di associazione</label>
                <input
                  type="number"
                  min={1950}
                  value={form.anno_di_associazione}
                  onChange={(e) => setForm(f => ({ ...f, anno_di_associazione: e.target.value }))}
                  placeholder="Es. 2015"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Attivo</label>
                {!editingId && !form.anno_di_associazione.trim() && (
                  <p className="text-xs text-slate-500 mb-2">
                    Senza anno di associazione il socio viene creato come non attivo e senza periodo di attività.
                  </p>
                )}
                <div className="flex gap-2">
                  {([
                    { label: 'Sì', value: true },
                    { label: 'No', value: false },
                  ] as const).map(opt => (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={!editingId && !form.anno_di_associazione.trim()}
                      onClick={() => setForm(f => ({ ...f, attivo: opt.value }))}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition disabled:cursor-not-allowed ${
                        (!editingId && !form.anno_di_associazione.trim() ? !opt.value : form.attivo === opt.value)
                          ? 'bg-giallo-logo text-blu-logo shadow'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className={labelClass}>Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm(f => ({ ...f, email: e.target.value }))}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Numero di telefono</label>
                <input
                  type="tel"
                  value={form.numero_telefono}
                  onChange={(e) => setForm(f => ({ ...f, numero_telefono: e.target.value }))}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Data di nascita</label>
                <input
                  type="date"
                  value={form.data_di_nascita}
                  onChange={(e) => setForm(f => ({ ...f, data_di_nascita: e.target.value }))}
                  className={inputClass}
                />
              </div>

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {formError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingId ? 'Salva modifiche' : 'Crea socio'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale conferma eliminazione */}
      {deleteSocio && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm my-4 sm:my-0 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Elimina socio</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Vuoi eliminare <strong>{deleteSocio.label_socio}</strong>? Questa azione è irreversibile.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo">
                {deleteError}
              </div>
            )}
            {deleteError && deleteError.startsWith('Il socio è collegato') && (
              <p className="text-xs text-slate-400 px-1">
                Se il socio è anche magazziniere, il suo profilo da magazziniere è stato disattivato.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteSocio(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              {deleteError && deleteError.startsWith('Il socio è collegato') ? (
                <button
                  onClick={segnaNonAttivo}
                  disabled={deleting}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blu-logo text-white text-sm font-semibold hover:brightness-125 disabled:opacity-60 transition"
                >
                  {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Segna come non attivo
                </button>
              ) : (
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition"
                >
                  {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Elimina
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Modale offri utenza dopo creazione socio */}
      {offriUtenza && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm my-4 sm:my-0 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-giallo-sfondo flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5 text-blu-logo" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Socio creato</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Vuoi creare un'utenza per accedere all'app per <strong>{offriUtenza.label_socio}</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setOffriUtenza(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                No, più tardi
              </button>
              <button
                onClick={() => {
                  const s = offriUtenza;
                  setOffriUtenza(null);
                  openUtenza(s, 'crea');
                }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 transition"
              >
                <KeyRound className="w-4 h-4" />
                Sì, crea utenza
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale utenza (crea / reimposta / revoca) */}
      {utenzaOpen && utenzaSocio && !passwordTemporanea && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm my-4 sm:my-0">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">
                {utenzaMode === 'crea' ? 'Crea utenza' : utenzaMode === 'reimposta' ? 'Reimposta password' : 'Revoca accesso'}
              </h2>
              <button onClick={chiudiUtenza} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              {utenzaMode === 'crea' && (
                <>
                  <div>
                    <label className={labelClass}>Email <span className="text-red-500">*</span></label>
                    <input
                      type="email"
                      value={utenzaEmail}
                      onChange={(e) => setUtenzaEmail(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Ruolo</label>
                    <div className="flex gap-2">
                      {([
                        { label: 'Utente', value: 'utente' },
                        { label: 'Admin', value: 'admin' },
                      ] as const).map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setUtenzaRuolo(opt.value)}
                          className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
                            utenzaRuolo === opt.value
                              ? 'bg-giallo-logo text-blu-logo shadow'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {utenzaMode === 'reimposta' && (
                <p className="text-sm text-slate-600">
                  Verrà generata una nuova password temporanea per <strong>{utenzaSocio.label_socio}</strong>.
                  L'utente dovrà sceglierne una nuova al primo accesso.
                </p>
              )}

              {utenzaMode === 'revoca' && (
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5 text-red-600" />
                  </div>
                  <p className="text-sm text-slate-600">
                    L'accesso di <strong>{utenzaSocio.label_socio}</strong> verrà revocato e non potrà più accedere
                    all'app. Questa azione è irreversibile.
                  </p>
                </div>
              )}

              {utenzaError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {utenzaError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={chiudiUtenza}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={confermaUtenza}
                disabled={utenzaWorking}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed transition ${
                  utenzaMode === 'revoca'
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-giallo-logo text-blu-logo hover:brightness-95'
                }`}
              >
                {utenzaWorking && <Loader2 className="w-4 h-4 animate-spin" />}
                {utenzaMode === 'crea' ? 'Crea utenza' : utenzaMode === 'reimposta' ? 'Reimposta' : 'Revoca accesso'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale password temporanea */}
      {utenzaOpen && utenzaSocio && passwordTemporanea && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm my-4 sm:my-0 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                <Check className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">
                  {utenzaMode === 'crea' ? 'Utenza creata' : 'Password reimpostata'}
                </p>
                <p className="text-sm text-slate-500 mt-0.5">Password temporanea:</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm text-blu-logo select-all">
                {passwordTemporanea}
              </code>
              <button
                onClick={copiaPassword}
                className="flex items-center gap-1.5 px-3 py-3 rounded-xl bg-blu-logo text-white text-sm font-semibold hover:brightness-125 transition"
              >
                {copiata ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiata ? 'Copiata' : 'Copia'}
              </button>
            </div>
            <p className="text-sm text-slate-500">
              Comunicala al socio: al primo accesso dovrà scegliere una nuova password. Non verrà più mostrata.
            </p>
            <div className="flex justify-end">
              <button
                onClick={chiudiUtenza}
                className="px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 transition"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  /* Scheda del socio selezionato */
  if (socioApertoId != null) {
    if (!socioAperto) {
      return loading ? <PageLoader text="Caricamento socio…" /> : (
        <div className="space-y-4">
          <button onClick={() => setSocioApertoId(null)} className="text-sm font-medium text-blu-logo">← Torna all'elenco</button>
          <p className="text-sm text-slate-500">Socio non trovato.</p>
        </div>
      );
    }
    const pos = filtered.findIndex((x) => x.id_socio === socioAperto.id_socio);
    const prec = pos > 0 ? filtered[pos - 1] : null;
    const succ = pos >= 0 && pos < filtered.length - 1 ? filtered[pos + 1] : null;
    const prof = profiloDi(socioAperto.id_socio);
    return (
      <>
        <SchedaSocio
          key={socioAperto.id_socio}
          socio={socioAperto}
          ruoloUtenza={isAdmin ? ((prof?.ruolo as 'utente' | 'admin' | null | undefined) ?? null) : undefined}
          onIndietro={() => { setSocioApertoId(null); load(); }}
          onApri={(tipo, id, tab) => onApriDettaglio?.(tipo, id, tab)}
          posizione={pos >= 0 ? `${pos + 1} / ${filtered.length}` : undefined}
          onPrecedente={prec ? () => setSocioApertoId(prec.id_socio) : undefined}
          onSuccessivo={succ ? () => setSocioApertoId(succ.id_socio) : undefined}
          onRiservatiSalvati={load}
          azioniAdmin={isAdmin ? {
            onModifica: () => openEdit(socioAperto),
            onUtenza: (mode) => openUtenza(socioAperto, mode),
            onElimina: () => { setDeleteSocio(socioAperto); setDeleteError(null); },
            puoRevocare: socioAperto.id_socio !== idSocioCorrente,
          } : undefined}
        />
        {modali}
      </>
    );
  }

  return (
    <div className="space-y-5">
      {/* Barra superiore */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Elenco soci</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={filtered} colonne={colonne} nomePagina="soci" disabled={loading || !!error} />
          {isAdmin && (
            <button
              onClick={openNew}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nuovo socio
            </button>
          )}
        </div>
      </div>

      {/* Ricerca + filtro */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAdmin ? 'Cerca per nome, cognome, email o telefono…' : 'Cerca per nome o cognome…'}
              className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
            />
          </div>
          <select
            value={filtroAnno}
            onChange={(e) => setFiltroAnno(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer"
          >
            <option value="tutti">Tutti gli anni</option>
            {anni.map((a) => <option key={a} value={String(a)}>{a}</option>)}
          </select>
          <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200">
          {(['attivi', 'non-attivi', 'tutti'] as AttivoFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFiltroAttivo(f)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                filtroAttivo === f
                  ? 'bg-giallo-logo text-blu-logo shadow-sm'
                  : 'text-slate-500 hover:text-blu-logo'
              }`}
            >
              {f === 'attivi' ? 'Attivi' : f === 'non-attivi' ? 'Non attivi' : 'Tutti'}
            </button>
          ))}
        </div>
      </div>

      {avvisoMagazziniere && (
        <div className="flex items-start gap-3 rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>Se il socio è anche magazziniere, il suo profilo da magazziniere è stato disattivato.</span>
        </div>
      )}

      {loading && <PageLoader text="Caricamento soci…" />}

      {!loading && error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Errore nel caricamento</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-20 text-slate-400">
          <Users className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessun socio trovato{(query || filtroAnno !== 'tutti' || filtroAttivo !== 'attivi') && ' con i filtri attivi'}.</p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Socio</th>
                  <th className="px-4 py-3 whitespace-nowrap">Anno di associazione</th>
                  <th className="px-4 py-3 whitespace-nowrap">Attivo</th>
                  {isAdmin && <th className="px-4 py-3">Email</th>}
                  {isAdmin && <th className="px-4 py-3">Telefono</th>}
                  {isAdmin && <th className="px-4 py-3 whitespace-nowrap">Data di nascita</th>}
                  {isAdmin && <th className="px-4 py-3 whitespace-nowrap">Utenza</th>}
                  {isAdmin && <th className="px-4 py-3 text-center whitespace-nowrap">Azioni</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const r = riservato(s);
                  return (
                    <tr
                      key={s.id_socio}
                      onClick={() => setSocioApertoId(s.id_socio)}
                      className="hover:bg-giallo-sfondo/60 transition cursor-pointer"
                    >
                      <td className="px-4 py-3 text-slate-800 font-medium">{s.label_socio ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{s.anno_di_associazione ?? '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${
                          s.attivo ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                        }`}>
                          {s.attivo ? 'Sì' : 'No'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          {r?.email ? (
                            <a href={`mailto:${r.email}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5 text-blu-logo hover:underline">
                              <Mail className="w-4 h-4 text-slate-400" />
                              {r.email}
                            </a>
                          ) : '—'}
                        </td>
                      )}
                      {isAdmin && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          {r?.numero_telefono ? (
                            <a href={`tel:${r.numero_telefono}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5 text-blu-logo hover:underline">
                              <Phone className="w-4 h-4 text-slate-400" />
                              {r.numero_telefono}
                            </a>
                          ) : '—'}
                        </td>
                      )}
                      {isAdmin && <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtData(r?.data_di_nascita ?? null)}</td>}
                      {isAdmin && (() => {
                        const prof = profiloDi(s.id_socio);
                        return (
                          <td className="px-4 py-3 whitespace-nowrap">
                            {prof ? (
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold ${
                                prof.ruolo === 'admin' ? 'bg-blu-logo text-white' : 'bg-emerald-50 text-emerald-700'
                              }`}>
                                {prof.ruolo === 'admin' && <ShieldCheck className="w-3.5 h-3.5" />}
                                {prof.ruolo === 'admin' ? 'Admin' : 'Utente'}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-sm">Nessuna</span>
                            )}
                          </td>
                        );
                      })()}
                      {isAdmin && (
                        <td className="px-4 py-3 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-2">
                            {!profiloDi(s.id_socio) ? (
                              <button
                                onClick={() => openUtenza(s)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                                title="Crea utenza"
                              >
                                <KeyRound className="w-4 h-4" />
                              </button>
                            ) : (
                              <>
                                <button
                                  onClick={() => openUtenza(s, 'reimposta')}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition"
                                  title="Reimposta password"
                                >
                                  <KeyRound className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => openUtenza(s, 'revoca')}
                                  disabled={s.id_socio === idSocioCorrente}
                                  title={s.id_socio === idSocioCorrente ? 'Non puoi revocare il tuo stesso accesso' : 'Revoca accesso'}
                                  className={`p-1.5 rounded-lg transition ${
                                    s.id_socio === idSocioCorrente
                                      ? 'text-slate-300 cursor-not-allowed'
                                      : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                                  }`}
                                >
                                  <UserX className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => openEdit(s)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition"
                              title="Modifica"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => { setDeleteSocio(s); setDeleteError(null); }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                              title="Elimina"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modali}
    </div>
  );
}