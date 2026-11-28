'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthContext';
import useTempleIdentity from '@/hooks/useTempleIdentity';
import TempleTopBar from './TempleTopBar';
import { useRitualModalTimer } from './temple/useRitualModalTimer';
import { logTempleEvent } from '@/lib/templeLogger';
import HtmlLanguage from '@/components/i18n/HtmlLanguage';
import type { TempleLanguage } from '@/lib/i18n/temple';
import {
  CALM_COMPLETION_THRESHOLD_SECONDS,
  calmCompletionMessage,
  isCalmRitualComplete,
} from '@/lib/temple/calm';

interface Props {
  daemonUrl?: string;
  heartUrl?: string;
  lang?: TempleLanguage;
}

export default function HeartPhysics({
  daemonUrl = 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Daemon.png',
  heartUrl = 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png',
  lang = 'en',
}: Props) {
  const copy =
    lang === 'ru'
      ? {
          aria: 'Сцена «Покой». Сдвиньте парящее сердце клавишами Enter или пробелом.',
          complete: 'Покой достигнут · порог ритуала пройден',
          stay: (seconds: number) =>
            `Останьтесь с сердцем ${seconds} секунд, чтобы завершить ритуал`,
          enableGyro: 'Включить гироскоп',
          gyroUnavailable:
            'Гироскоп недоступен. Коснитесь сердца вместо этого.',
        }
      : lang === 'de'
        ? {
            aria: 'Ruhe-Szene. Bewegen Sie das schwebende Herz mit Enter oder Leertaste.',
            complete: 'Ruhe erreicht · Ritualschwelle erfüllt',
            stay: (seconds: number) =>
              `Bleiben Sie ${seconds} Sekunden beim Herzen, um das Ritual abzuschließen`,
            enableGyro: 'Gyroskop aktivieren',
            gyroUnavailable:
              'Gyroskop nicht verfügbar. Berühren Sie stattdessen das Herz.',
          }
        : {
            aria: 'Keep Calm scene. Nudge the floating heart with Enter or Space.',
            complete: 'Calm complete · ritual threshold reached',
            stay: (seconds: number) =>
              `Stay with the heart for ${seconds} seconds to complete the ritual`,
            enableGyro: 'Enable Gyroscope',
            gyroUnavailable: 'Gyroscope unavailable. Touch the heart instead.',
          };
  const { user, profile } = useAuth();
  const identity = useTempleIdentity();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nudgeHeartRef = useRef<(() => void) | null>(null);
  const [showGyroPrompt, setShowGyroPrompt] = useState(false);
  const [gyroDenied, setGyroDenied] = useState(false);
  const [bgColor, setBgColor] = useState('#e8b4b8');
  const [seconds, setSeconds] = useState(0);
  const completed = isCalmRitualComplete(seconds);
  const loggedCompletionRef = useRef(false);

  const currentAuthorName =
    identity.displayName ||
    profile?.name ||
    user?.user_metadata?.name ||
    user?.email?.split('@')[0] ||
    (typeof window !== 'undefined' ? localStorage.getItem('temple_user') : null) ||
    'Guardian';

  const authorRef = useRef(currentAuthorName);
  authorRef.current = currentAuthorName;

  useEffect(() => {
    if (typeof DeviceOrientationEvent === 'undefined') return;

    const OrientationEvent = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof OrientationEvent.requestPermission === 'function') {
      setShowGyroPrompt(true);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  /*
   * Completion is a moment, not a page view. The ritual is complete only once
   * the visitor has stayed for the shared threshold; leaving earlier records
   * nothing. Logging at the threshold also means a completed ritual is
   * reported even if the tab is closed immediately afterwards.
   */
  useEffect(() => {
    if (loggedCompletionRef.current || !completed) return;

    loggedCompletionRef.current = true;

    void logTempleEvent({
      event_type: 'MEDITATION',
      message: calmCompletionMessage(seconds),
      author: authorRef.current,
      metadata: { durationSeconds: seconds },
    });
  }, [completed, seconds]);

  useEffect(() => {
    const hour = new Date().getHours();

    if (hour >= 6 && hour < 18) {
      setBgColor('#e8b4b8');
    } else if (hour >= 18 && hour < 22) {
      setBgColor('#e0a1a6');
    } else {
      setBgColor('#2b1d24');
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let daemonReady = false;
    let heartReady = false;

    const daemonImg = new Image();
    daemonImg.crossOrigin = 'anonymous';
    daemonImg.onload = () => {
      daemonReady =
        daemonImg.naturalWidth > 0 && daemonImg.naturalHeight > 0;
    };
    daemonImg.onerror = () => {
      daemonReady = false;
      console.warn('HeartPhysics: daemon image unavailable');
    };
    daemonImg.src = daemonUrl;

    const heartImg = new Image();
    heartImg.crossOrigin = 'anonymous';
    heartImg.onload = () => {
      heartReady =
        heartImg.naturalWidth > 0 && heartImg.naturalHeight > 0;
    };
    heartImg.onerror = () => {
      heartReady = false;
      console.warn('HeartPhysics: heart image unavailable');
    };
    heartImg.src = heartUrl;

    let width = 0;
    let height = 0;
    let dpr = 1;

    let daemonWidth = 0;
    let daemonHeight = 0;
    let sceneLift = 0;
    let restLength = 0;

    let handX = 0;
    let handY = 0;
    let balloonX = 0;
    let balloonY = 0;

    let vx = 0;
    let vy = 0;
    let angle = 0;

    let windX = 0;
    let windY = 0;

    let currentHeartScale = 1;
    let targetHeartScale = 1;
    let stringVibration = 0;

    const updateSceneSize = (
      nextWidth: number,
      nextHeight: number,
      preserveBalloon: boolean
    ) => {
      const safeWidth = Math.max(1, nextWidth);
      const safeHeight = Math.max(1, nextHeight);
      const nextDpr = Math.max(1, window.devicePixelRatio || 1);

      if (
        width === safeWidth &&
        height === safeHeight &&
        dpr === nextDpr &&
        canvas.width === Math.round(safeWidth * nextDpr) &&
        canvas.height === Math.round(safeHeight * nextDpr)
      ) {
        return;
      }

      const hadSize = width > 1 && height > 1;
      const oldWidth = width || safeWidth;
      const oldHeight = height || safeHeight;
      const relativeX = hadSize ? balloonX - width / 2 : 0;
      const relativeY = hadSize ? balloonY - height / 2 : 0;

      width = safeWidth;
      height = safeHeight;
      dpr = nextDpr;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      daemonWidth = Math.min(
        width * 0.35,
        260,
        (height * 0.62) / 1.5
      );
      daemonHeight = daemonWidth * 1.5;
      sceneLift = Math.min(height * 0.12, 132);
      restLength = Math.min(height * 0.3, 280);

      handX = width / 2 + daemonWidth * 0.35;
      handY = height - daemonHeight * 0.48 - sceneLift;

      // Damp the previous motion when the viewport changes so rotation does
      // not throw the heart violently across the new composition.
      if (hadSize) {
        vx *= 0.5;
        vy *= 0.5;
      }

      if (!preserveBalloon || !hadSize) {
        balloonX = width / 2;
        balloonY = handY - 260;
      } else {
        balloonX = width / 2 + relativeX * (width / oldWidth);
        balloonY = height / 2 + relativeY * (height / oldHeight);
      }

      const heartSize = Math.min(width * 0.22, 140);
      const margin = heartSize * 0.6;

      balloonX = Math.min(
        Math.max(balloonX, margin),
        Math.max(margin, width - margin)
      );
      balloonY = Math.min(
        Math.max(balloonY, margin),
        Math.max(margin, height - margin)
      );
    };

    /*
     * The ritual now lives between the shared modal header and the ritual
     * dock (or inside the full-page scene wrapper). Measure that actual scene
     * box — never the browser viewport — so the canvas, daemon and
     * string share the same coordinate space in every presentation.
     */
    const measureScene = () => {
      /*
       * clientWidth/clientHeight are layout sizes and ignore the scene's
       * entrance scale animation. A getBoundingClientRect() measured during
       * that 1.1s scale(0.98) transition would permanently undersize the
       * canvas backing store because ResizeObserver does not fire for
       * transforms.
       */
      return {
        width: canvas.clientWidth,
        height: canvas.clientHeight,
      };
    };

    const initialScene = measureScene();

    updateSceneSize(initialScene.width, initialScene.height, false);

    const handleResize = () => {
      const scene = measureScene();

      if (scene.width < 2 || scene.height < 2) return;

      updateSceneSize(scene.width, scene.height, true);
    };

    let resizeObserver: ResizeObserver | null = null;

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(canvas);
    }

    /*
     * ResizeObserver covers CSS/container changes, while these listeners cover
     * orientation changes and Telegram viewport updates in older WebViews.
     * Observing both is idempotent because updateSceneSize exits early when the
     * measured box and DPR are unchanged.
     */
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma !== null && e.beta !== null) {
        windX = e.gamma * 0.3;
        windY = (e.beta - 45) * 0.2;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();

      if (!rect.width || !width) return;

      const scale = rect.width / width;
      const localX = (e.clientX - rect.left) / scale;
      const offsetX = (localX - width / 2) / (width / 2);

      windX = offsetX * 12;
    };

    window.addEventListener(
      'deviceorientation',
      handleOrientation
    );

    window.addEventListener(
      'mousemove',
      handleMouseMove
    );

    const nudgeHeart = () => {
      vx += (Math.random() - 0.5) * 20;
      vy -= 15;
      targetHeartScale = 1.25;
      stringVibration = 15;

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(15);
      }
    };

    nudgeHeartRef.current = nudgeHeart;

    const handleTouch = (e: TouchEvent | MouseEvent) => {
      const point =
        'touches' in e ? e.touches[0] : e;

      if (!point) return;

      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width && width ? rect.width / width : 1;
      const scaleY = rect.height && height ? rect.height / height : 1;
      const localX = (point.clientX - rect.left) / scaleX;
      const localY = (point.clientY - rect.top) / scaleY;
      const dist = Math.hypot(localX - balloonX, localY - balloonY);

      if (dist < 140) {
        nudgeHeart();
      }
    };

    window.addEventListener(
      'touchstart',
      handleTouch,
      {
        passive: true,
      }
    );

    window.addEventListener(
      'mousedown',
      handleTouch
    );

    let animationFrameId = 0;
    let isTabVisible =
      !document.hidden;

    const handleVisibilityChange =
      () => {
        isTabVisible =
          !document.hidden;

        if (isTabVisible) {
          render();
        } else {
          cancelAnimationFrame(
            animationFrameId
          );
        }
      };

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange
    );

    const render = () => {
      if (!isTabVisible) return;

      ctx.clearRect(
        0,
        0,
        width,
        height
      );

      /*
       * Keep the hand at the lifted position.
       * The heart remains physically attached to this point,
       * so the complete heart/string/daemon composition moves together.
       */
      handX =
        width / 2 +
        daemonWidth * 0.35;

      handY =
        height -
        daemonHeight * 0.48 -
        sceneLift;

      const dx =
        balloonX - handX;

      const dy =
        balloonY - handY;

      const currentLength =
        Math.hypot(dx, dy);

      vy -= 0.4;

      vx += windX * 0.05;
      vy += windY * 0.05;

      if (
        currentLength >
        restLength
      ) {
        const tension =
          (currentLength -
            restLength) *
          0.08;

        const angleSpring =
          Math.atan2(dy, dx);

        vx -=
          Math.cos(
            angleSpring
          ) * tension;

        vy -=
          Math.sin(
            angleSpring
          ) * tension;
      }

      vx *= 0.93;
      vy *= 0.93;

      balloonX += vx;
      balloonY += vy;

      angle = vx * 0.03;

      currentHeartScale +=
        (targetHeartScale -
          currentHeartScale) *
        0.1;

      targetHeartScale +=
        (1 -
          targetHeartScale) *
        0.1;

      stringVibration *= 0.88;

      /*
       * The daemon is lifted by exactly the same amount as the hand.
       */
      const daemonX =
        width / 2 -
        daemonWidth / 2;

      const daemonY =
        height -
        daemonHeight -
        sceneLift;

      if (daemonReady) {
        ctx.drawImage(
          daemonImg,
          daemonX,
          daemonY,
          daemonWidth,
          daemonHeight
        );
      }

      const heartSize =
        Math.min(
          width * 0.22,
          140
        ) *
        currentHeartScale;

      const knotRelativeX = 0;

      const knotRelativeY =
        heartSize / 2;

      const cosA =
        Math.cos(angle);

      const sinA =
        Math.sin(angle);

      const knotX =
        balloonX +
        (knotRelativeX *
          cosA -
          knotRelativeY *
            sinA);

      const knotY =
        balloonY +
        (knotRelativeX *
          sinA +
          knotRelativeY *
            cosA);

      /*
       * String from daemon's hand to the heart.
       */
      ctx.beginPath();

      ctx.moveTo(
        handX,
        handY
      );

      const vibX =
        Math.sin(
          Date.now() * 0.05
        ) *
        stringVibration;

      const controlX =
        (handX + knotX) / 2 -
        vx * 4 +
        vibX;

      const controlY =
        (handY + knotY) / 2 +
        15;

      ctx.quadraticCurveTo(
        controlX,
        controlY,
        knotX,
        knotY
      );

      ctx.strokeStyle =
        '#1a1a1a';

      ctx.lineWidth = 1.8;

      ctx.stroke();

      /*
       * Heart. If the remote image is unavailable, keep the ritual alive
       * with a neutral circular fallback rather than throwing from drawImage.
       */
      ctx.save();
      ctx.translate(balloonX, balloonY);
      ctx.rotate(angle);

      if (heartReady) {
        ctx.drawImage(
          heartImg,
          -heartSize / 2,
          -heartSize / 2,
          heartSize,
          heartSize
        );
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, heartSize * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(232, 180, 184, 0.9)';
        ctx.fill();
      }

      ctx.restore();

      animationFrameId =
        requestAnimationFrame(
          render
        );
    };

    render();

    return () => {
      resizeObserver?.disconnect();
      nudgeHeartRef.current = null;

      window.removeEventListener(
        'resize',
        handleResize
      );

      window.removeEventListener(
        'orientationchange',
        handleResize
      );

      window.removeEventListener(
        'deviceorientation',
        handleOrientation
      );

      window.removeEventListener(
        'mousemove',
        handleMouseMove
      );

      window.removeEventListener(
        'touchstart',
        handleTouch
      );

      window.removeEventListener(
        'mousedown',
        handleTouch
      );

      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange
      );

      cancelAnimationFrame(
        animationFrameId
      );
    };
  }, [
    daemonUrl,
    heartUrl,
  ]);

  const requestGyroPermission = async () => {
    if (typeof DeviceOrientationEvent === 'undefined') {
      setShowGyroPrompt(false);
      return;
    }

    const OrientationEvent =
      DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };

    if (typeof OrientationEvent.requestPermission !== 'function') {
      setShowGyroPrompt(false);
      return;
    }

    try {
      const response = await OrientationEvent.requestPermission();

      setShowGyroPrompt(false);
      setGyroDenied(response !== 'granted');
    } catch (error) {
      console.error(error);
      setShowGyroPrompt(false);
      setGyroDenied(true);
    }
  };

  const safeBottom =
    'max(24px, calc(env(safe-area-inset-bottom) + 16px), calc(var(--tg-safe-area-bottom, 0px) + 16px))';

  const formatTime = (
    secs: number
  ) => {
    const mins =
      Math.floor(secs / 60);

    const remainSecs =
      secs % 60;

    return `${mins}:${
      remainSecs < 10
        ? '0'
        : ''
    }${remainSecs}`;
  };

  useRitualModalTimer(`⏳ ${formatTime(seconds)}`);

  return (
    <div
      className="ritual-scene ritual-scene--calm animate-fade-in"
      lang={lang}
      dir="ltr"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        background: bgColor,
        transition: 'background 1.5s ease',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      <HtmlLanguage lang={lang} />
      <canvas
        ref={canvasRef}
        role="button"
        tabIndex={0}
        aria-label={copy.aria}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;

          event.preventDefault();
          nudgeHeartRef.current?.();
        }}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
        }}
      />

      <p
        data-testid="calm-completion-status"
        data-complete={completed ? 'true' : 'false'}
        role="status"
        aria-live="polite"
        style={{
          position: 'absolute',
          top: 'max(72px, calc(env(safe-area-inset-top) + 64px))',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 30,
          margin: 0,
          width: 'min(90vw, 340px)',
          padding: '9px 16px',
          borderRadius: '24px',
          border: '1px solid rgba(26, 26, 26, 0.18)',
          background: 'rgba(255, 255, 255, 0.88)',
          textAlign: 'center',
          fontFamily: 'sans-serif',
          fontSize: '10px',
          letterSpacing: '0.08em',
          lineHeight: 1.45,
          color: '#1a1a1a',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
        }}
      >
        {completed
          ? copy.complete
          : copy.stay(CALM_COMPLETION_THRESHOLD_SECONDS)}
      </p>

      <TempleTopBar
        backTo="world"
        lang={lang}
        right={
          <span className="rounded-full border border-amber-300/20 bg-black/40 px-3 py-2 text-[10px] uppercase tracking-[.14em] text-amber-100">
            ⏳ {formatTime(seconds)}
          </span>
        }
      />

      {showGyroPrompt && (
        <button
          onClick={requestGyroPermission}
          style={{
            position: 'absolute',
            bottom: safeBottom,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '12px 24px',
            borderRadius: '24px',
            border: '1px solid #1a1a1a',
            background: '#ffffff',
            color: '#1a1a1a',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            fontWeight: 'bold',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
            zIndex: 30,
          }}
        >
          {copy.enableGyro}
        </button>
      )}

      {gyroDenied && (
        <p
          role="status"
          style={{
            position: 'absolute',
            bottom: safeBottom,
            left: '50%',
            transform: 'translateX(-50%)',
            margin: 0,
            width: 'min(90vw, 340px)',
            padding: '10px 16px',
            borderRadius: '24px',
            background: 'rgba(255,255,255,0.92)',
            textAlign: 'center',
            fontFamily: 'sans-serif',
            fontSize: '11px',
            letterSpacing: '0.06em',
            color: '#1a1a1a',
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
            zIndex: 30,
          }}
        >
          {copy.gyroUnavailable}
        </p>
      )}

      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes fadeIn {
              from {
                opacity: 0;
                transform: scale(0.98);
              }
              to {
                opacity: 1;
                transform: scale(1);
              }
            }

            .animate-fade-in {
              animation: fadeIn 1.1s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            }
          `,
        }}
      />
    </div>
  );
}