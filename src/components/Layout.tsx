import { useState, type ReactNode } from 'react';
import {
  Package,
  ArrowLeftRight,
  FolderKanban,
  CalendarDays,
  Users,
  LogOut,
  Menu,
  X,
  Warehouse,
  UserCircle,
  ClipboardPlus,
  BarChart3,
  CalendarPlus,
  FolderPlus,
  Repeat,
  PackagePlus,
  FileDown,
  ClipboardList,
  Tags,
  Settings,
  ListChecks,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useRole } from '@/lib/RoleContext';
import { useConfigurazione } from '@/lib/ConfigurazioneContext';
import type { AzioneRapidaTipo } from '@/lib/azioniRapide';
import Notifiche, { type Notifica } from '@/components/Notifiche';
import InfoVersione from '@/components/InfoVersione';

export type PageKey = 'magazzino' | 'carico-scarico' | 'progetti' | 'attivita' | 'soci' | 'magazzinieri' | 'rendiconto' | 'pianificazione' | 'tipologie' | 'elenchi' | 'configurazione';

interface NavItem {
  key: PageKey;
  label: string;
  icon: typeof Package;
  soloAdmin?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'rendiconto',     label: 'P A N O R A M I C A',  icon: BarChart3 },
  { key: 'magazzino',      label: 'Magazzino e Giacenze', icon: Package },
  { key: 'carico-scarico', label: 'Carico/Scarico',       icon: ArrowLeftRight },
  { key: 'progetti',       label: 'Progetti',             icon: FolderKanban },
  { key: 'attivita',       label: 'Attività',             icon: CalendarDays },
  { key: 'pianificazione', label: 'Pianificazione',       icon: ClipboardList },
  { key: 'soci',           label: 'Soci',                 icon: Users },
  { key: 'magazzinieri',   label: 'Magazzinieri',         icon: Warehouse },
  { key: 'tipologie',      label: 'Tipologie articoli',   icon: Tags, soloAdmin: true },
  { key: 'elenchi',        label: 'Tipi ed elenchi',     icon: ListChecks, soloAdmin: true },
  { key: 'configurazione', label: 'Configurazione',     icon: Settings, soloAdmin: true },
];
const AZIONI_RAPIDE: { tipo: AzioneRapidaTipo; label: string; icon: typeof Package }[] = [
  { tipo: 'nuova-relazione',    label: 'Nuova relazione',           icon: CalendarPlus },
  { tipo: 'nuovo-progetto',     label: 'Nuovo progetto',            icon: FolderPlus },
  { tipo: 'nuova-pianificazione', label: 'Nuova attività pianificata', icon: ClipboardPlus },
  { tipo: 'movimenta',          label: 'Movimenta su attività/progetto', icon: Repeat },
  { tipo: 'registra-movimento', label: 'Registra movimento',        icon: PackagePlus },
  { tipo: 'stampa-pdf',         label: 'Stampa giacenza (PDF)',     icon: FileDown },
];
interface LayoutProps {
  currentPage: PageKey;
  onNavigate: (page: PageKey) => void;
  children: ReactNode;
  onAzioneRapida?: (tipo: AzioneRapidaTipo) => void;
  onProfilo?: () => void;
  onApriNotifica?: (n: Notifica) => void;
}

export default function Layout({ currentPage, onNavigate, onAzioneRapida, onProfilo, onApriNotifica, children }: LayoutProps) {
  const { user, signOut } = useAuth();
  const { isAdmin, puo } = useRole();
  const { config, logoUrl } = useConfigurazione();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.key === currentPage)?.label ?? '';

  const handleNav = (key: PageKey) => {
    onNavigate(key);
    setSidebarOpen(false);
  };
  const handleAzione = (tipo: AzioneRapidaTipo) => {
    onAzioneRapida?.(tipo);
    setSidebarOpen(false);
  };
  return (
    <div className="min-h-screen bg-blu-sfondo flex">
      {/* Overlay mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-blu-logo/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 h-screen w-72 bg-blu-logo text-white flex flex-col z-40 transform transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Header sidebar */}
        <div className="flex items-center gap-3 px-4 h-16 border-b border-white/10 shrink-0">
          <img
            src={logoUrl}
            alt="Logo"
            className="w-10 h-10 object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="font-bold text-white text-base leading-tight tracking-tight">{config.nome_app}</p>
            <p className="text-white/60 text-[11px] leading-tight">{config.sottotitolo}</p>
            <p className="text-white/40 text-[11px] leading-tight truncate mt-0.5">{user?.email}</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="ml-auto lg:hidden text-white/60 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.filter((item) => (!item.soloAdmin || isAdmin) && !(item.key === 'soci' && !isAdmin && !config.pagina_soci_utenti)).map((item) => {
            const Icon = item.icon;
            const active = item.key === currentPage;
            return (
              <button
                key={item.key}
                onClick={() => handleNav(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-giallo-logo text-blu-logo shadow-inner'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
                    <div className="pt-4 mt-3 border-t border-white/10 space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/40">
              Azioni rapide
            </p>
            {AZIONI_RAPIDE.filter((az) =>
              az.tipo === 'registra-movimento' ? puo('carico_scarico')
              : az.tipo === 'movimenta' ? puo('movimentazione')
              : true
            ).map((az) => {
              const Icon = az.icon;
              return (
                <button
                  key={az.tipo}
                  onClick={() => handleAzione(az.tipo)}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-white/75 hover:text-white hover:bg-white/10 transition"
                >
                  <Icon className="w-4 h-4 shrink-0 text-giallo-logo" />
                  <span className="truncate text-left">{az.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Footer sidebar */}
        <div className="px-3 py-4 border-t border-white/10 shrink-0 space-y-1">
          <button
            onClick={() => { onProfilo?.(); setSidebarOpen(false); }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-white/70 hover:text-white hover:bg-white/10 transition"
          >
            <UserCircle className="w-5 h-5 shrink-0" />
            Il mio profilo
          </button>
          <button
            onClick={signOut}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-white/70 hover:text-white hover:bg-white/10 transition"
          >
            <LogOut className="w-5 h-5 shrink-0" />
            Esci
          </button>
          <InfoVersione className="px-3 pt-2 text-[10px] leading-snug text-white/35" />
        </div>
      </aside>

      {/* Contenuto principale */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 h-16 bg-blu-logo border-b border-white/10 flex items-center px-4 lg:px-8 shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden mr-3 text-white/70 hover:text-white"
          >
            <Menu className="w-6 h-6" />
          </button>
          <h2 className="text-base font-semibold text-white">{activeLabel}</h2>
          <Notifiche pagina={currentPage} onApri={(n) => onApriNotifica?.(n)} />
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-8">{children}</main>
      </div>

    </div>
  );
}