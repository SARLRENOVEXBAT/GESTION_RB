import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Play, RotateCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { BrandLogo, RENOVEX_INTRO_VIDEO_SRC } from './BrandLogo';

interface LandingPageProps {
  isAuthenticated: boolean;
  userName?: string | null;
  loading?: boolean;
  error?: string | null;
  onEnterApp: () => void;
}

export function LandingPage({
  isAuthenticated,
  userName,
  loading = false,
  error = null,
  onEnterApp,
}: LandingPageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const autoEnterTimerRef = useRef<number | null>(null);

  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const [exiting, setExiting] = useState(false);

  const primaryCtaLabel = loading ? 'Connexion...' : 'Accéder à l’application';

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        setAutoplayBlocked(true);
      });
    }

    return () => {
      if (autoEnterTimerRef.current !== null) {
        window.clearTimeout(autoEnterTimerRef.current);
      }
    };
  }, []);

  const handleVideoEnded = () => {
    setProgress(100);
    setVideoEnded(true);
    if (isAuthenticated) {
      setExiting(true);
      autoEnterTimerRef.current = window.setTimeout(() => {
        onEnterApp();
      }, 280);
    }
  };

  const handleManualPlay = () => {
    const video = videoRef.current;
    if (!video) return;
    setAutoplayBlocked(false);
    setVideoEnded(false);
    video.currentTime = 0;
    video.play().catch(() => {
      setAutoplayBlocked(true);
    });
  };

  const toggleMute = () => {
    const video = videoRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
    }
  };

  return (
    <div
      className={`relative min-h-[100dvh] bg-brand-900 text-white flex flex-col overflow-hidden transition-opacity duration-300 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Layer 1: Blurred Current Home Presentation Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="w-full h-full bg-brand-800 blur-md scale-[1.04] opacity-75 flex flex-col">
          {/* Blurred header replica */}
          <div className="h-16 bg-white/95 border-b border-slate-200/80 px-6 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <BrandLogo size="sm" />
              <span className="font-display text-lg font-extrabold tracking-tight text-brand-700">
                RENOVEX <span className="text-gold-500">BAT</span>
              </span>
            </div>
          </div>

          {/* Blurred blueprint hero replica */}
          <div className="relative flex-1 flex flex-col justify-center">
            <div
              className="absolute inset-0 opacity-[0.08]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
                backgroundSize: '40px 40px',
              }}
            />
            <div className="relative w-full max-w-3xl mx-auto px-6 sm:px-8 py-12 space-y-6">
              <div className="flex items-center gap-3">
                <span className="h-[2px] w-10 bg-gold-400 shrink-0" />
                <p className="text-sm font-semibold tracking-wide text-gold-300">
                  Bâtir avec précision, livrer avec passion
                </p>
              </div>
              <p className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-white">
                RENOVEX BAT, votre partenaire construction &amp; projets clé en main.
              </p>
              <p className="text-base sm:text-lg text-brand-100/90 leading-relaxed max-w-2xl">
                Entreprise spécialisée dans la construction et la rénovation de bâtiments, RENOVEX
                BAT accompagne vos projets depuis les études techniques et plans jusqu’à la
                livraison complète : gros œuvre, second œuvre et coordination de chantier.
              </p>
            </div>
          </div>
        </div>

        {/* Soft architectural navy scrim so the foreground video stands out sharply */}
        <div className="absolute inset-0 bg-brand-950/55" />
      </div>

      {/* Layer 2: Top Bar with "Accéder à l'application" button at top-right */}
      <header className="relative z-30 w-full px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo size="sm" className="shadow-md shadow-black/30" />
          <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap drop-shadow-xs">
            RENOVEX <span className="text-gold-400">BAT</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onEnterApp}
          disabled={loading}
          className="min-h-[42px] px-3.5 sm:px-5 py-2 rounded-2xl bg-gold-500 hover:bg-gold-600 active:scale-[0.98] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 shadow-lg shadow-black/30 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{primaryCtaLabel}</span>
          <ArrowRight size={15} className="shrink-0" />
        </button>
      </header>

      {/* Layer 3: Foreground Intro Video centered over the blurred backdrop */}
      <main className="relative z-20 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        <div className="w-full max-w-4xl space-y-4">
          <div className="relative w-full aspect-video rounded-2xl sm:rounded-3xl overflow-hidden bg-black shadow-2xl shadow-black/70 ring-1 ring-gold-400/40">
            <video
              ref={videoRef}
              src={RENOVEX_INTRO_VIDEO_SRC}
              autoPlay
              muted={muted}
              playsInline
              preload="auto"
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                if (el.duration > 0) {
                  setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
                }
              }}
              onEnded={handleVideoEnded}
              onError={() => {
                setVideoEnded(true);
              }}
              className="w-full h-full object-cover"
            />

            {/* Mute / Unmute toggle while playing */}
            {!videoEnded && !autoplayBlocked && (
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Activer le son' : 'Couper le son'}
                className="absolute bottom-4 right-4 z-20 min-h-[40px] min-w-[40px] px-3 rounded-xl bg-brand-950/75 hover:bg-brand-900/90 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} className="text-gold-400" />}
                <span className="hidden sm:inline">{muted ? 'Son coupé' : 'Son activé'}</span>
              </button>
            )}

            {/* Fallback Play overlay if browser blocks muted autoplay */}
            {autoplayBlocked && !videoEnded && (
              <div className="absolute inset-0 z-20 bg-brand-950/60 backdrop-blur-xs flex flex-col items-center justify-center gap-3 p-4 text-center">
                <button
                  type="button"
                  onClick={handleManualPlay}
                  className="min-h-[54px] px-6 py-3 rounded-2xl bg-gold-500 hover:bg-gold-600 text-white text-sm font-semibold inline-flex items-center gap-2.5 shadow-xl shadow-black/40 transition-colors cursor-pointer"
                >
                  <Play size={18} fill="currentColor" />
                  Lancer la vidéo
                </button>
              </div>
            )}

            {/* When video ends for an unauthenticated user: smooth Sign-In overlay */}
            {videoEnded && !isAuthenticated && (
              <div className="absolute inset-0 z-20 bg-brand-950/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-5">
                <BrandLogo size="md" className="shadow-lg shadow-black/40" />
                <div className="space-y-1.5 max-w-md">
                  <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                    Bienvenue sur RENOVEX <span className="text-gold-400">BAT</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-brand-100/85">
                    Connectez-vous pour accéder à votre espace de gestion Gestion_RB.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={onEnterApp}
                    disabled={loading}
                    className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-2xl bg-gold-500 hover:bg-gold-600 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-lg shadow-black/30 transition-colors cursor-pointer"
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.38-1.58 4.05-5.27 4.05-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 3.88 14.69 3 12.17 3 7.1 3 3 7.1 3 12.27s4.1 9.27 9.17 9.27c5.3 0 8.81-3.72 8.81-8.97 0-.6-.06-1.06-.15-1.47z"
                      />
                    </svg>
                    <span>{loading ? 'Connexion en cours...' : 'Continuer avec Google'}</span>
                    <ArrowRight size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={handleManualPlay}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-brand-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={14} />
                    Revoir la vidéo
                  </button>
                </div>

                {error && (
                  <p className="text-xs text-rose-300" role="alert">
                    {error}
                  </p>
                )}
              </div>
            )}

            {/* Golden playback progress bar along bottom edge */}
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
              <div
                className="h-full bg-gradient-to-r from-gold-500 to-gold-300 transition-[width] duration-150 ease-linear"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          {error && !videoEnded && (
            <p className="text-center text-xs text-rose-300" role="alert">
              {error}
            </p>
          )}

          {/* Quiet caption beneath the video */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-1 text-xs text-brand-100/80">
            <span className="font-medium text-gold-300">
              Bâtir avec précision, livrer avec passion
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-gold-400 shrink-0" />
              {isAuthenticated && userName
                ? `Ouverture automatique de Gestion_RB pour ${userName}...`
                : 'L’application démarre dès la fin de la vidéo.'}
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
