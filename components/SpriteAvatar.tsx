import React, { useEffect, useRef } from 'react';

export type CharacterOutfit = 'red-green' | 'white-red';

export const SPRITE_SHEETS: Record<CharacterOutfit, string> = {
  'red-green': '/assets/aistudio/character-spritesheet_e43d3434.png',
  'white-red': '/assets/aistudio/character-spritesheet__1__c87b74d0.png',
};

const imageCache: Record<CharacterOutfit, HTMLImageElement | null> = {
  'red-green': null,
  'white-red': null,
};

const listeners = new Set<() => void>();

export const preloadSpriteSheets = () => {
  if (typeof window === 'undefined') return;
  (['red-green', 'white-red'] as CharacterOutfit[]).forEach((key) => {
    if (!imageCache[key]) {
      const img = new Image();
      img.src = SPRITE_SHEETS[key];
      img.onload = () => {
        imageCache[key] = img;
        listeners.forEach((fn) => fn());
      };
    }
  });
};

preloadSpriteSheets();

export const getSpriteImage = (outfit: CharacterOutfit = 'red-green'): HTMLImageElement | null => {
  preloadSpriteSheets();
  return imageCache[outfit] || imageCache['red-green'];
};

export const subscribeSpriteLoad = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const drawSpriteCell = (
  ctx: CanvasRenderingContext2D,
  outfit: CharacterOutfit,
  row: number,
  col: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) => {
  const img = getSpriteImage(outfit);
  if (!img) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    img,
    col * 64,
    row * 64,
    64,
    64,
    Math.round(dx),
    Math.round(dy),
    Math.round(dw),
    Math.round(dh)
  );
};

export type SpriteAnimPose =
  | 'idle'
  | 'walk-right'
  | 'walk-left'
  | 'run-right'
  | 'wave'
  | 'taunt'
  | 'sit'
  | 'jump'
  | 'martial'
  | 'climb';

interface SpriteAvatarProps {
  outfit?: CharacterOutfit;
  pose?: SpriteAnimPose;
  /** 'full' renders the full 64x64 sprite; 'portrait' zooms in on head & shoulders */
  mode?: 'full' | 'portrait';
  /** If true, renders a completely still frame with zero animation movement */
  staticPose?: boolean;
  size?: number;
  className?: string;
}

const SpriteAvatar: React.FC<SpriteAvatarProps> = ({
  outfit = 'red-green',
  pose = 'idle',
  mode = 'full',
  staticPose = false,
  size = 48,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    preloadSpriteSheets();
    let rafId = 0;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const img = getSpriteImage(outfit);
      if (!img) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      let row = 24;
      let col = 0;

      if (!staticPose) {
        const t = (now - startTime) / 1000;
        switch (pose) {
          case 'walk-right':
            row = 11;
            col = 1 + (Math.floor(t * 10) % 8);
            break;
          case 'walk-left':
            row = 9;
            col = 1 + (Math.floor(t * 10) % 8);
            break;
          case 'run-right':
            row = 41;
            col = Math.floor(t * 13) % 8;
            break;
          case 'wave':
            row = 36;
            col = Math.floor(t * 6) % 3;
            break;
          case 'taunt':
            row = 2;
            col = Math.floor(t * 8) % 7;
            break;
          case 'sit':
            row = 32;
            col = 2;
            break;
          case 'jump':
            row = 28;
            col = 1 + (Math.floor(t * 7) % 4);
            break;
          case 'martial':
            row = 14;
            col = Math.floor(t * 10) % 6;
            break;
          case 'climb':
            row = 21;
            col = Math.floor(t * 8) % 6;
            break;
          case 'idle':
          default:
            row = 24;
            col = Math.floor(t * 2.2) % 2;
            break;
        }
      }

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 64, 64);

      if (mode === 'portrait') {
        ctx.drawImage(img, col * 64 + 14, row * 64 + 10, 36, 36, 0, 0, 64, 64);
      } else {
        ctx.drawImage(img, col * 64, row * 64, 64, 64, 0, 0, 64, 64);
      }

      if (!staticPose) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    const unsub = subscribeSpriteLoad(() => {
      if (staticPose) {
        renderFrame(performance.now());
      }
    });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      unsub();
    };
  }, [outfit, pose, mode, staticPose]);

  return (
    <canvas
      ref={canvasRef}
      width={64}
      height={64}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        imageRendering: 'pixelated',
      }}
      className={`block select-none pointer-events-none ${className}`}
    />
  );
};

export default SpriteAvatar;
