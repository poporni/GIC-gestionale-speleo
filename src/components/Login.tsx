import { useState, type FormEvent } from 'react';
import { Lock, Mail, Loader2, LogIn } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useConfigurazione } from '@/lib/ConfigurazioneContext';
import InfoVersione from '@/components/InfoVersione';

export default function Login() {
  const { signIn } = useAuth();
  const { config, logoUrl } = useConfigurazione();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const { error } = await signIn(email.trim(), password);
    setSubmitting(false);
    if (error) setError(error);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-blu-sfondo px-4">
      <div className="w-full max-w-sm">
        {/* Logo + titolo */}
        <div className="flex flex-col items-center mb-8 gap-3">
          <img
            src={logoUrl}
            alt={`Logo ${config.nome_gruppo || config.nome_app}`}
            className="w-24 h-24 object-contain drop-shadow-lg"
          />
          <div className="text-center">
            <h1 className="text-3xl font-bold text-blu-logo tracking-tight">{config.nome_app}</h1>
            <p className="text-blu-logo/80 text-sm font-medium mt-0.5">{config.sottotitolo}</p>
            {config.nome_gruppo && <p className="text-blu-logo/70 text-xs mt-0.5">{config.nome_gruppo}</p>}
            <p className="text-blu-logo/60 text-xs mt-2">Accedi al sistema di gestione</p>
          </div>
        </div>

        {/* Card form */}
        <div className="bg-white rounded-2xl shadow-xl shadow-blu-logo/15 p-8 border border-blu-logo/10">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-blu-logo mb-1.5">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-blu-logo/40" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  disabled={submitting}
                  placeholder="nome@email.it"
                  className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-blu-logo placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-blu-logo mb-1.5">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-blu-logo/40" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={submitting}
                  placeholder="••••••••"
                  className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-blu-logo placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-giallo-logo text-blu-logo font-semibold shadow-md hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 disabled:opacity-60 disabled:cursor-not-allowed transition"
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <LogIn className="w-5 h-5" />
              )}
              {submitting ? 'Accesso…' : 'Accedi'}
            </button>
          </form>
        </div>

        <p className="text-center text-blu-logo/50 text-xs mt-6">
          Solo membri autorizzati. Nessuna registrazione pubblica.
        </p>
        <InfoVersione className="text-center text-blu-logo/40 text-[11px] mt-2" />
      </div>
    </div>
  );
}