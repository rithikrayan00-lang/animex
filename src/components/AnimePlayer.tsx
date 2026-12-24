import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Captions,
  FastForward,
  Keyboard,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Settings,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimeSeries, AudioMode, Episode, SubtitleLang } from '../types/anime';

interface AnimePlayerProps {
  anime: AnimeSeries;
  episode: Episode;
  nextEpisode: Episode | null;
  initialTimeSec: number;
  defaultAudio: AudioMode;
  defaultSubtitle: SubtitleLang;
  autoplayNext: boolean;
  autoSkipIntro: boolean;
  theaterMode: boolean;
  onToggleTheater: () => void;
  onProgressTick: (seconds: number, completed: boolean) => void;
  onSelectEpisode: (ep: Episode) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const QUALITY_OPTIONS = ['Auto (1080p60)', '1080p', '720p', '480p'];

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const AnimePlayer: React.FC<AnimePlayerProps> = ({
  anime,
  episode,
  nextEpisode,
  initialTimeSec,
  defaultAudio,
  defaultSubtitle,
  autoplayNext,
  autoSkipIntro,
  theaterMode,
  onToggleTheater,
  onProgressTick,
  onSelectEpisode,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const bannerImgRef = useRef<HTMLImageElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(() =>
    Math.min(Math.max(0, initialTimeSec), Math.max(1, episode.durationSeconds - 5))
  );
  const [volume, setVolume] = useState(0.6);
  const [isMuted, setIsMuted] = useState(true); // Start muted by browser policy until user unmutes
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [quality, setQuality] = useState(QUALITY_OPTIONS[0]);
  const [audioTrack, setAudioTrack] = useState<AudioMode>(() =>
    anime.audioTracks.includes(defaultAudio) ? defaultAudio : anime.audioTracks[0]
  );
  const [subtitleLang, setSubtitleLang] = useState<SubtitleLang>(defaultSubtitle);
  const [showSettings, setShowSettings] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverXPercent, setHoverXPercent] = useState(0);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [snapshotToast, setSnapshotToast] = useState(false);

  const hideControlsTimer = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioLoopTimer = useRef<number | null>(null);
  const lastSavedSecRef = useRef<number>(initialTimeSec);

  // Sync on episode change
  useEffect(() => {
    const startSec = Math.min(
      Math.max(0, initialTimeSec),
      Math.max(1, episode.durationSeconds - 5)
    );
    setCurrentTime(startSec);
    lastSavedSecRef.current = startSec;
    setNextCountdown(null);
    setIsPlaying(true);
  }, [episode.id, initialTimeSec, episode.durationSeconds]);

  // Load high-res scene artwork for canvas rendering
  useEffect(() => {
    const epImg = new Image();
    epImg.crossOrigin = 'anonymous';
    epImg.src = episode.thumbnailUrl;
    epImg.onload = () => {
      imgRef.current = epImg;
    };

    const bannerImg = new Image();
    bannerImg.crossOrigin = 'anonymous';
    bannerImg.src = anime.bannerUrl;
    bannerImg.onload = () => {
      bannerImgRef.current = bannerImg;
    };
  }, [episode.thumbnailUrl, anime.bannerUrl]);

  // Web Audio gentle genre-matched pentatonic anime score when unmuted & playing
  useEffect(() => {
    if (isMuted || !isPlaying) {
      if (audioLoopTimer.current) {
        window.clearInterval(audioLoopTimer.current);
        audioLoopTimer.current = null;
      }
      return;
    }

    try {
      if (!audioCtxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const scale =
        anime.particleTheme === 'rain'
          ? [220, 261.63, 293.66, 329.63, 392.0]
          : anime.particleTheme === 'petals'
          ? [261.63, 293.66, 329.63, 392.0, 440.0, 523.25]
          : [196.0, 220.0, 261.63, 293.66, 329.63];

      let step = 0;
      const playNote = () => {
        if (!audioCtxRef.current || isMuted) return;
        const now = audioCtxRef.current.currentTime;
        const osc = audioCtxRef.current.createOscillator();
        const gain = audioCtxRef.current.createGain();
        osc.type = anime.particleTheme === 'rain' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(scale[step % scale.length], now);
        step += Math.floor(Math.random() * 2) + 1;

        const peak = Math.max(0.01, volume * 0.06);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);

        osc.connect(gain);
        gain.connect(audioCtxRef.current.destination);
        osc.start(now);
        osc.stop(now + 1.45);
      };

      playNote();
      audioLoopTimer.current = window.setInterval(playNote, Math.round(950 / playbackSpeed));
    } catch {
      // Ignore audio errors in restricted headless environments
    }

    return () => {
      if (audioLoopTimer.current) {
        window.clearInterval(audioLoopTimer.current);
        audioLoopTimer.current = null;
      }
    };
  }, [isMuted, isPlaying, volume, playbackSpeed, anime.particleTheme]);

  // Playback timer & auto-skip intro & progress saving
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25 * playbackSpeed;

        // Auto-skip intro if preference enabled
        if (
          autoSkipIntro &&
          next >= episode.introStartSec &&
          next < episode.introEndSec - 1
        ) {
          return episode.introEndSec;
        }

        if (next >= episode.durationSeconds) {
          setIsPlaying(false);
          onProgressTick(episode.durationSeconds, true);
          if (autoplayNext && nextEpisode) {
            setNextCountdown(8);
          }
          return episode.durationSeconds;
        }

        // Trigger Next Episode countdown in final 10 seconds
        if (
          autoplayNext &&
          nextEpisode &&
          episode.durationSeconds - next <= 10 &&
          episode.durationSeconds - next > 0
        ) {
          setNextCountdown(Math.ceil(episode.durationSeconds - next));
        } else {
          setNextCountdown(null);
        }

        if (Math.abs(next - lastSavedSecRef.current) >= 4) {
          lastSavedSecRef.current = next;
          onProgressTick(next, next >= episode.durationSeconds - 20);
        }

        return next;
      });
    }, 250);

    return () => window.clearInterval(interval);
  }, [
    isPlaying,
    playbackSpeed,
    autoSkipIntro,
    autoplayNext,
    nextEpisode,
    episode.durationSeconds,
    episode.introStartSec,
    episode.introEndSec,
    onProgressTick,
  ]);

  // Handle Next Episode countdown when playback finished
  useEffect(() => {
    if (nextCountdown === null || isPlaying) return;
    if (nextCountdown <= 0 && nextEpisode) {
      onSelectEpisode(nextEpisode);
      return;
    }
    const t = window.setTimeout(() => {
      setNextCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [nextCountdown, isPlaying, nextEpisode, onSelectEpisode]);

  // 60fps Canvas Anime Scene Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles = Array.from({ length: 38 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 37) % 100) / 100,
      speed: 0.15 + ((i * 19) % 45) / 100,
      size: 2 + (i % 4),
      drift: ((i % 7) - 3) * 0.08,
    }));

    let rafId = 0;
    let frameTick = 0;

    const render = () => {
      frameTick += isPlaying ? 0.016 * playbackSpeed : 0.002;
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = '#07080B';
      ctx.fillRect(0, 0, w, h);

      // Alternate smoothly between episode keyframe & series banner across time
      const useBanner = Math.floor(currentTime / 28) % 2 === 1 && bannerImgRef.current;
      const activeImg = (useBanner ? bannerImgRef.current : imgRef.current) || bannerImgRef.current;

      if (activeImg && activeImg.complete && activeImg.naturalWidth > 0) {
        const imgAspect = activeImg.naturalWidth / activeImg.naturalHeight;
        const canvasAspect = w / h;
        const zoom = 1.06 + Math.sin(currentTime * 0.14) * 0.05;
        const panX = Math.sin(currentTime * 0.1) * 24;
        const panY = Math.cos(currentTime * 0.08) * 14;

        let drawW = w * zoom;
        let drawH = drawW / imgAspect;
        if (drawH < h * zoom) {
          drawH = h * zoom;
          drawW = drawH * imgAspect;
        }
        if (canvasAspect > 0) {
          const dx = (w - drawW) / 2 + panX;
          const dy = (h - drawH) / 2 + panY;
          ctx.drawImage(activeImg, dx, dy, drawW, drawH);
        }
      } else {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#111022');
        grad.addColorStop(1, '#08070F');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Subtle atmospheric lighting vignette
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.48)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Genre-matched atmospheric particles (rain, embers, petals, runes, stars)
      particles.forEach((p, idx) => {
        const px = ((p.x + frameTick * p.drift + 10) % 1) * w;
        const py =
          anime.particleTheme === 'embers'
            ? ((1 - ((p.y + frameTick * p.speed) % 1)) * h)
            : ((p.y + frameTick * p.speed) % 1) * h;

        if (anime.particleTheme === 'rain') {
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - 6, py + 24);
          ctx.stroke();
        } else if (anime.particleTheme === 'petals') {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(frameTick * 1.2 + idx);
          ctx.fillStyle = 'rgba(253, 186, 116, 0.55)';
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.8, p.size * 0.9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle =
            anime.particleTheme === 'embers' || anime.particleTheme === 'sparks'
              ? 'rgba(244, 117, 33, 0.65)'
              : anime.particleTheme === 'runes'
              ? 'rgba(251, 191, 36, 0.55)'
              : 'rgba(255, 255, 255, 0.55)';
          ctx.beginPath();
          ctx.arc(px, py, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Cinema letterbox bars
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.fillRect(0, 0, w, 26);
      ctx.fillRect(0, h - 26, w, 26);

      // Episode Title Card during first 5 seconds
      if (currentTime < 5) {
        const alpha = Math.min(1, Math.max(0, 1 - (currentTime - 3.5) / 1.5));
        ctx.fillStyle = `rgba(11, 12, 16, ${0.55 * alpha})`;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.font = '700 28px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          `S${episode.seasonNumber} E${episode.episodeNumber} · ${episode.title}`,
          w / 2,
          h / 2
        );
        ctx.fillStyle = `rgba(244, 117, 33, ${alpha})`;
        ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${anime.title} · ${audioTrack === 'sub' ? 'Japanese Audio' : 'English Dub'}`, w / 2, h / 2 + 34);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [anime, episode, isPlaying, playbackSpeed, currentTime, audioTrack]);

  // Active Subtitle Line (loops across episode duration smoothly using modulo if past initial cues)
  const activeSubtitle = useMemo(() => {
    if (subtitleLang === 'off' || episode.subtitles.length === 0) return null;
    const cycleSec = currentTime <= 115 ? currentTime : ((currentTime - 19) % 90) + 19;
    const cue = episode.subtitles.find(
      (c) => cycleSec >= c.startSec && cycleSec <= c.endSec
    );
    return cue ? cue[subtitleLang] : null;
  }, [currentTime, subtitleLang, episode.subtitles]);

  const isInsideIntro =
    currentTime >= episode.introStartSec && currentTime <= episode.introEndSec;

  const seekBy = useCallback(
    (delta: number) => {
      setCurrentTime((prev) => {
        const next = Math.min(Math.max(0, prev + delta), episode.durationSeconds);
        onProgressTick(next, next >= episode.durationSeconds - 20);
        return next;
      });
    },
    [episode.durationSeconds, onProgressTick]
  );

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      void containerRef.current.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'c') {
        setSubtitleLang((prev) => (prev === 'off' ? 'en' : 'off'));
      } else if (e.key === '?') {
        setShowShortcuts((s) => !s);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [seekBy, toggleFullscreen]);

  const handleTimelineSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * episode.durationSeconds;
    setCurrentTime(targetSec);
    onProgressTick(targetSec, targetSec >= episode.durationSeconds - 20);
  };

  const handleTimelineHover = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverTime(ratio * episode.durationSeconds);
    setHoverXPercent(ratio * 100);
  };

  const handleCaptureFrame = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `${anime.id}-s${episode.seasonNumber}e${episode.episodeNumber}-${Math.floor(currentTime)}s.png`;
      link.href = dataUrl;
      link.click();
      setSnapshotToast(true);
      setTimeout(() => setSnapshotToast(false), 2000);
    } catch {
      // Ignore if tainted
    }
  };

  const bumpControls = () => {
    setControlsVisible(true);
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    if (isPlaying) {
      hideControlsTimer.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3200);
    }
  };

  const progressPercent = (currentTime / Math.max(1, episode.durationSeconds)) * 100;
  const introStartPct = (episode.introStartSec / Math.max(1, episode.durationSeconds)) * 100;
  const introWidthPct =
    ((episode.introEndSec - episode.introStartSec) / Math.max(1, episode.durationSeconds)) * 100;

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpControls}
      onMouseLeave={() => isPlaying && setControlsVisible(false)}
      className={`relative bg-black rounded-xl overflow-hidden border border-white/10 select-none ${
        theaterMode ? 'w-full aspect-[21/9] min-h-[420px]' : 'w-full aspect-video'
      }`}
    >
      {/* Live Animated Video Canvas */}
      <canvas
        ref={canvasRef}
        width={1280}
        height={720}
        onClick={() => setIsPlaying((p) => !p)}
        className="w-full h-full object-contain cursor-pointer"
      />

      {/* Broadcast Subtitle Overlay */}
      {activeSubtitle && (
        <div className="pointer-events-none absolute inset-x-6 bottom-20 flex justify-center">
          <p className="px-4 py-1.5 rounded bg-black/75 text-white text-sm sm:text-lg font-medium text-center max-w-2xl shadow-lg leading-snug">
            {activeSubtitle}
          </p>
        </div>
      )}

      {/* Snapshot Toast */}
      {snapshotToast && (
        <div className="absolute top-5 right-5 px-3.5 py-2 rounded-lg bg-[#111022]/95 border border-white/15 text-xs font-medium text-white">
          Frame captured as PNG
        </div>
      )}

      {/* Dynamic Skip Intro Button */}
      {isInsideIntro && (
        <button
          type="button"
          onClick={() => {
            setCurrentTime(episode.introEndSec);
            onProgressTick(episode.introEndSec, false);
          }}
          className="absolute right-6 bottom-24 z-20 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111022]/95 hover:bg-[#7C3AED] text-white hover:text-white border border-white/25 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
        >
          <FastForward className="w-4 h-4" />
          <span>Skip Intro</span>
        </button>
      )}

      {/* Next Episode Countdown Overlay */}
      {nextCountdown !== null && nextEpisode && (
        <div className="absolute right-6 bottom-24 z-20 w-72 bg-[#111022]/95 border border-white/15 rounded-xl p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Up Next</span>
            <span className="font-mono text-[#A855F7] tabular-nums">
              Starting in {nextCountdown}s
            </span>
          </div>
          <p className="text-sm font-display font-semibold text-white line-clamp-1">
            S{nextEpisode.seasonNumber} E{nextEpisode.episodeNumber} · {nextEpisode.title}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectEpisode(nextEpisode)}
              className="flex-1 py-1.5 px-3 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
            >
              Play Next Now
            </button>
            <button
              type="button"
              onClick={() => setNextCountdown(null)}
              className="py-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-zinc-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div
          className="absolute inset-0 z-30 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="w-full max-w-sm bg-[#111022] border border-white/15 rounded-xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-display font-bold text-white">Player Shortcuts</h4>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-2 text-xs text-zinc-300">
              <div className="flex justify-between">
                <span>Play / Pause</span>
                <span className="font-mono text-zinc-400">Space / K</span>
              </div>
              <div className="flex justify-between">
                <span>Seek -10s / +10s</span>
                <span className="font-mono text-zinc-400">← / → or J / L</span>
              </div>
              <div className="flex justify-between">
                <span>Toggle Audio Mute</span>
                <span className="font-mono text-zinc-400">M</span>
              </div>
              <div className="flex justify-between">
                <span>Toggle Subtitles</span>
                <span className="font-mono text-zinc-400">C</span>
              </div>
              <div className="flex justify-between">
                <span>Fullscreen</span>
                <span className="font-mono text-zinc-400">F</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Player Controls Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-10 pb-3 px-4 transition-opacity duration-200 ${
          controlsVisible || !isPlaying || showSettings ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Scrubbable Progress Bar */}
        <div
          onClick={handleTimelineSeek}
          onMouseMove={handleTimelineHover}
          onMouseLeave={() => setHoverTime(null)}
          className="relative h-4 flex items-center cursor-pointer group/bar"
        >
          {hoverTime !== null && (
            <div
              style={{ left: `${hoverXPercent}%` }}
              className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-[#111022] border border-white/15 text-[11px] font-mono text-white tabular-nums pointer-events-none"
            >
              {formatClock(hoverTime)}
            </div>
          )}
          <div className="w-full h-1.5 group-hover/bar:h-2 bg-white/20 rounded-full overflow-hidden relative transition-all">
            {/* Intro Highlight Segment */}
            <div
              style={{ left: `${introStartPct}%`, width: `${introWidthPct}%` }}
              className="absolute inset-y-0 bg-amber-300/45"
            />
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full bg-[#7C3AED] rounded-full"
            />
          </div>
        </div>

        {/* Control Buttons Row */}
        <div className="mt-1.5 flex items-center justify-between gap-3">
          {/* Left Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={() => setIsPlaying((p) => !p)}
              className="p-2 rounded-lg text-white hover:text-[#A855F7] hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
            </button>

            <button
              type="button"
              aria-label="Rewind 10 seconds"
              onClick={() => seekBy(-10)}
              className="p-2 rounded-lg text-zinc-200 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label="Forward 10 seconds"
              onClick={() => seekBy(10)}
              className="p-2 rounded-lg text-zinc-200 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            {nextEpisode && (
              <button
                type="button"
                aria-label="Next episode"
                onClick={() => onSelectEpisode(nextEpisode)}
                className="p-2 rounded-lg text-zinc-200 hover:text-[#A855F7] hover:bg-white/10 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                onClick={() => setIsMuted((m) => !m)}
                className="p-2 rounded-lg text-zinc-200 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                aria-label="Volume level"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setIsMuted(v === 0);
                }}
                className="hidden sm:block w-16 accent-[#8B5CF6] cursor-pointer"
              />
            </div>

            <span className="ml-1 text-xs font-mono text-zinc-300 tabular-nums whitespace-nowrap">
              {formatClock(currentTime)} / {formatClock(episode.durationSeconds)}
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 relative">
            <button
              type="button"
              onClick={() =>
                setSubtitleLang((prev) => (prev === 'off' ? 'en' : 'off'))
              }
              title="Toggle Subtitles (C)"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                subtitleLang !== 'off'
                  ? 'text-[#A855F7] bg-[#7C3AED]/15'
                  : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Captions className="w-4 h-4" />
              <span className="hidden sm:inline">
                {subtitleLang === 'off' ? 'CC Off' : subtitleLang.toUpperCase()}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCaptureFrame}
              title="Capture PNG frame"
              className="hidden sm:inline-flex p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowShortcuts((s) => !s)}
              title="Keyboard Shortcuts (?)"
              className="hidden md:inline-flex p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Keyboard className="w-4 h-4" />
            </button>

            {/* Settings Gear Popover */}
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              aria-label="Stream settings"
              className={`p-2 rounded-lg cursor-pointer ${
                showSettings ? 'text-[#A855F7] bg-white/10' : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleTheater}
              title="Theater Mode"
              className={`hidden md:inline-flex p-2 rounded-lg cursor-pointer ${
                theaterMode ? 'text-[#A855F7] bg-white/10' : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <RectangleHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* Stream Settings Popover */}
            {showSettings && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 bottom-12 w-72 bg-[#111022]/98 border border-white/15 rounded-xl p-4 space-y-4 shadow-2xl z-30"
              >
                <div>
                  <p className="text-xs font-medium text-zinc-400 mb-1.5">Audio Track</p>
                  <div className="flex gap-1.5">
                    {anime.audioTracks.map((track) => (
                      <button
                        key={track}
                        type="button"
                        onClick={() => setAudioTrack(track)}
                        className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-medium cursor-pointer ${
                          audioTrack === track
                            ? 'bg-[#7C3AED] text-white font-bold'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {track === 'sub' ? 'Japanese' : 'English Dub'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-zinc-400 mb-1.5">Subtitles</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['en', 'es', 'ja-romaji', 'off'] as SubtitleLang[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setSubtitleLang(lang)}
                        className={`py-1.5 px-2 rounded-md text-xs font-medium cursor-pointer ${
                          subtitleLang === lang
                            ? 'bg-[#7C3AED] text-white font-bold'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {lang === 'en'
                          ? 'English'
                          : lang === 'es'
                          ? 'Español'
                          : lang === 'ja-romaji'
                          ? 'Romaji'
                          : 'Off'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-zinc-400 mb-1.5">Playback Speed</p>
                  <div className="flex flex-wrap gap-1">
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`px-2 py-1 rounded text-xs font-mono tabular-nums cursor-pointer ${
                          playbackSpeed === spd
                            ? 'bg-[#7C3AED] text-white font-bold'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-zinc-400 mb-1.5">Quality</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUALITY_OPTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuality(q)}
                        className={`py-1 px-2 rounded text-xs cursor-pointer ${
                          quality === q
                            ? 'bg-[#7C3AED] text-white font-bold'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
