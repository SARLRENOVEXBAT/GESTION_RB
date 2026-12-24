import { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'settings';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 dark:text-gold-400">
          <Check size={14} />
          Installée
        </span>
      );
    }
    return null;
  }

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  // In header and sidebar, only render when native prompt is ready or on iOS Safari
  if (variant !== 'settings' && !isInstallable && !isIOS) {
    return null;
  }

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/50 dark:hover:bg-brand-800/60 text-brand-700 dark:text-gold-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer'
      : variant === 'settings'
        ? 'min-h-[40px] px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer'
        : 'min-h-[36px] px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer';

  const label = isInstallable
    ? variant === 'header'
      ? 'Installer'
      : "Installer l'app"
    : isIOS
      ? 'Installer (iOS)'
      : 'Installer sur mobile';

  return (
    <>
      <button type="button" onClick={handleAction} className={buttonClasses}>
        {isInstallable ? <Download size={14} /> : <Smartphone size={14} />}
        <span className="whitespace-nowrap">{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Installer Gestion_RB sur téléphone"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone size={18} />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Installer Gestion_RB
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Application plein écran sur Android & iPhone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-gold-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Appuyez sur le bouton{' '}
                    <strong className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                      Partager <Share size={13} />
                    </strong>{' '}
                    dans la barre Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-gold-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Faites défiler vers le bas et choisissez{' '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      Sur l’écran d’accueil
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-gold-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Appuyez sur <strong className="font-semibold">Ajouter</strong> pour ouvrir
                    Gestion_RB comme une application native.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <div className="p-3.5 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Sur Android (Chrome)
                  </p>
                  <p>
                    Ouvrez l’application dans <strong>Chrome</strong>, appuyez sur le menu{' '}
                    <strong>⋮</strong> en haut à droite puis sélectionnez{' '}
                    <strong>Installer l’application</strong> (ou <em>Ajouter à l’écran d’accueil</em>).
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Sur iPhone / iPad (Safari)
                  </p>
                  <p>
                    Ouvrez dans <strong>Safari</strong>, touchez <strong>Partager</strong> puis{' '}
                    <strong>Sur l’écran d’accueil</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {copied ? <Check size={14} className="text-brand-600 dark:text-gold-400" /> : <Copy size={14} />}
                  {copied ? 'Lien copié !' : 'Copier le lien pour l’ouvrir sur téléphone'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
}
