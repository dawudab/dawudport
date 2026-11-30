import React, { useEffect, useRef, useState, useCallback } from 'react';
import { WindowId } from '../types';
import { CharacterOutfit, getSpriteImage, preloadSpriteSheets } from './SpriteAvatar';

export type { CharacterOutfit };

interface DesktopCharacterProps {
  outfit: CharacterOutfit;
  activeWindowId: WindowId | null;
  windowOpenCounter: number;
}

type Direction = 'up' | 'left' | 'down' | 'right';

type ActionState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'sit'
  | 'wave'
  | 'taunt'
  | 'tumble'
  | 'martial'
  | 'climb'
  | 'dragging';

interface SurfaceLedge {
  id: string;
  y: number;
  minX: number;
  maxX: number;
  kind: 'taskbar' | 'icon' | 'window-top';
}

interface ClimbWall {
  id: string;
  x: number;
  minY: number;
  maxY: number;
  side: 'left' | 'right';
}

const FRAME_SIZE = 64;
const DISPLAY_SIZE = 78;
const HALF_WIDTH = 20;
const FOOT_OFFSET = 4;
const TASKBAR_HEIGHT = 40;
const GRAVITY = 1500;

const DIR_ROW_OFFSET: Record<Direction, number> = {
  up: 0,
  left: 1,
  down: 2,
  right: 3,
};

const POKE_LINES_INITIAL = [
  'Hey? Why you touching me?',
  'Yo! Watch the pixels, bro!',
  'Hey? Do I look like a folder to you?',
  'Personal space! That tickles!',
  'Easy there! Keep your cursor to yourself!',
  'Hey? Why you poking the developer?!',
  'Whoa! At least say Assalamu Alaikum first!',
];

const POKE_LINES_ESCALATED = [
  'Bro, stop poking me! I have code to ship!',
  'Okay seriously, why you still touching me?!',
  'I know kung-fu in 54 sprite rows, watch out!',
  'Touch me one more time and I am minimizing your window!',
  'Man, I am dizzy from all this poking!',
];

const DesktopCharacter: React.FC<DesktopCharacterProps> = ({
  outfit,
  activeWindowId,
  windowOpenCounter,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  const outfitRef = useRef<CharacterOutfit>(outfit);
  outfitRef.current = outfit;

  const activeWindowIdRef = useRef<WindowId | null>(activeWindowId);
  activeWindowIdRef.current = activeWindowId;

  // Strictly silent unless clicked
  const [speechText, setSpeechText] = useState<string | null>(null);

  const speechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pokeStreakRef = useRef<{ count: number; lastTime: number }>({ count: 0, lastTime: 0 });

  const stateRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    dir: Direction;
    action: ActionState;
    actionTimer: number;
    animTime: number;
    grounded: boolean;
    currentLedgeId: string;
    currentLedgeKind: SurfaceLedge['kind'];
    climbWall: ClimbWall | null;
    climbTargetY: number;
    spawnFlashTimer: number;
    waitingOnWindowId: string | null;
    isDragging: boolean;
    dragStartX: number;
    dragStartY: number;
    pointerOffsetX: number;
    pointerOffsetY: number;
    movedDuringDrag: boolean;
  }>({
    x: typeof window !== 'undefined' ? Math.min(220, window.innerWidth - 80) : 200,
    y: typeof window !== 'undefined' ? window.innerHeight - TASKBAR_HEIGHT : 500,
    vx: 0,
    vy: 0,
    dir: 'down',
    action: 'idle',
    actionTimer: 1.5,
    animTime: 0,
    grounded: true,
    currentLedgeId: 'taskbar',
    currentLedgeKind: 'taskbar',
    climbWall: null,
    climbTargetY: 160,
    spawnFlashTimer: 0.45,
    waitingOnWindowId: null,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    pointerOffsetX: 0,
    pointerOffsetY: 0,
    movedDuringDrag: false,
  });

  // Trigger speech ONLY when clicked
  const triggerSpeech = useCallback((text: string, durationMs = 3800) => {
    setSpeechText(text);
    if (speechTimerRef.current) {
      clearTimeout(speechTimerRef.current);
    }
    speechTimerRef.current = setTimeout(() => {
      setSpeechText(null);
    }, durationMs);
  }, []);

  useEffect(() => {
    preloadSpriteSheets();
    return () => {
      if (speechTimerRef.current) clearTimeout(speechTimerRef.current);
    };
  }, []);

  // Gather walkable desktop geometry: taskbar, desktop icons, screen side walls, and open window top bars
  const getEnvironmentGeometry = useCallback((): {
    ledges: SurfaceLedge[];
    walls: ClimbWall[];
  } => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const taskbarY = vh - TASKBAR_HEIGHT;

    const ledges: SurfaceLedge[] = [
      {
        id: 'taskbar',
        y: taskbarY,
        minX: HALF_WIDTH + 4,
        maxX: Math.max(HALF_WIDTH + 20, vw - HALF_WIDTH - 4),
        kind: 'taskbar',
      },
    ];

    const walls: ClimbWall[] = [
      {
        id: 'screen-left',
        x: HALF_WIDTH + 4,
        minY: DISPLAY_SIZE + 8,
        maxY: taskbarY,
        side: 'left',
      },
      {
        id: 'screen-right',
        x: vw - HALF_WIDTH - 4,
        minY: DISPLAY_SIZE + 8,
        maxY: taskbarY,
        side: 'right',
      },
    ];

    // Desktop Folder Icons ([data-desktop-icon])
    const iconEls = document.querySelectorAll('[data-desktop-icon]');
    iconEls.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 30 && rect.top >= DISPLAY_SIZE - 24 && rect.bottom <= taskbarY) {
        const iconName = el.getAttribute('data-desktop-icon') || `icon-${idx}`;
        ledges.push({
          id: `icon-top-${iconName}`,
          y: Math.round(rect.top + 14),
          minX: Math.max(HALF_WIDTH, Math.round(rect.left + 8)),
          maxX: Math.min(vw - HALF_WIDTH, Math.round(rect.right - 8)),
          kind: 'icon',
        });
        ledges.push({
          id: `icon-bot-${iconName}`,
          y: Math.round(rect.bottom),
          minX: Math.max(HALF_WIDTH, Math.round(rect.left + 6)),
          maxX: Math.min(vw - HALF_WIDTH, Math.round(rect.right - 6)),
          kind: 'icon',
        });
      }
    });

    // Open Windows — Top title bar only (no roaming inside open windows)
    const winContainer = document.getElementById('windows-container');
    if (winContainer) {
      const frames = winContainer.querySelectorAll('.x11-window-frame');
      frames.forEach((el, idx) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 100 || rect.height < 100) return;

        const winId = el.id || `win-${idx}`;
        const perchY = Math.max(DISPLAY_SIZE - 14, Math.round(rect.top + 18));

        ledges.push({
          id: `win-top-${winId}`,
          y: perchY,
          minX: Math.max(HALF_WIDTH + 4, Math.round(rect.left + 20)),
          maxX: Math.min(vw - HALF_WIDTH - 4, Math.round(rect.right - 60)),
          kind: 'window-top',
        });
      });
    }

    return { ledges, walls };
  }, []);

  // When any window (README, Projects, Contact, or L3-OS Info) is opened/focused, reload character onto its top title bar to sit and wait
  useEffect(() => {

    const s = stateRef.current;

    if (!activeWindowId) {
      // No active window -> release him from waiting so he roams the desktop, climbs screen sides & sits on icons
      if (s.waitingOnWindowId) {
        s.waitingOnWindowId = null;
        s.grounded = false;
        s.action = 'jump';
        s.vy = -120;
        s.actionTimer = 1.0;
      }
      return;
    }

    const timer = setTimeout(() => {
      const winEl = document.getElementById(activeWindowId);
      if (!winEl) return;
      const rect = winEl.getBoundingClientRect();
      if (rect.width < 80) return;

      // Place him sitting quietly at the top of the open window waiting for the user
      const sitX = Math.round(rect.left + Math.min(rect.width * 0.55, rect.width - 90));
      const sitY = Math.max(DISPLAY_SIZE - 14, Math.round(rect.top + 18));

      s.x = sitX;
      s.y = sitY;
      s.vx = 0;
      s.vy = 0;
      s.grounded = true;
      s.climbWall = null;
      s.waitingOnWindowId = activeWindowId;
      s.currentLedgeId = `win-top-${activeWindowId}`;
      s.currentLedgeKind = 'window-top';
      s.action = 'sit';
      s.dir = 'down';
      s.animTime = 0;
      s.actionTimer = 9999;
      s.spawnFlashTimer = 0.45;
    }, 50);

    return () => clearTimeout(timer);
  }, [activeWindowId, windowOpenCounter]);

  // Start climbing a left or right screen wall
  const startWallClimb = useCallback((wall: ClimbWall, currentY: number) => {
    const s = stateRef.current;
    s.climbWall = wall;
    s.grounded = false;
    s.action = 'climb';
    s.x = wall.x;
    s.vx = 0;

    const midY = (wall.minY + wall.maxY) / 2;
    if (currentY > midY) {
      s.climbTargetY = wall.minY + Math.random() * Math.max(20, (midY - wall.minY) * 0.7);
      s.vy = -78;
    } else {
      s.climbTargetY = midY + Math.random() * Math.max(20, (wall.maxY - midY) * 0.8);
      s.vy = 78;
    }
    s.animTime = 0;
    s.actionTimer = 3.2;
  }, []);

  // Autonomous desktop actions (only when no window is locking him in waiting mode)
  const pickNextAutonomousAction = useCallback(() => {
    const s = stateRef.current;
    if (s.waitingOnWindowId) {
      s.vx = 0;
      s.vy = 0;
      s.dir = 'down';
      s.action = 'sit';
      s.actionTimer = 5.0;
      return;
    }

    const { ledges, walls } = getEnvironmentGeometry();
    const iconLedges = ledges.filter((l) => l.kind === 'icon');

    const currentLedge =
      ledges.find((l) => Math.abs(l.y - s.y) <= 10 && s.x >= l.minX - 15 && s.x <= l.maxX + 15) ||
      ledges[0];

    if (currentLedge.kind === 'icon' && s.action !== 'sit' && Math.random() < 0.7) {
      s.vx = 0;
      s.dir = 'down';
      s.action = 'sit';
      s.animTime = 0;
      s.actionTimer = 3.0 + Math.random() * 2.5;
      return;
    }

    const roll = Math.random();

    // 25% chance: Climb the left or right side of the screen
    if (roll < 0.25) {
      const chosenWall = walls[Math.floor(Math.random() * walls.length)] || walls[0];
      if (chosenWall) {
        if (Math.abs(s.x - chosenWall.x) < 42) {
          startWallClimb(chosenWall, s.y);
          return;
        } else {
          const goRight = chosenWall.x > s.x;
          s.dir = goRight ? 'right' : 'left';
          s.vx = (goRight ? 1 : -1) * 115;
          s.action = 'run';
          s.animTime = 0;
          s.actionTimer = 2.2;
          return;
        }
      }
    }

    // 30% chance: Jump onto a desktop icon or across the desktop
    if (roll < 0.55) {
      let targetPool = ledges.filter((l) => Math.abs(l.y - s.y) > 18 && l.maxX > l.minX);
      if (iconLedges.length > 0 && Math.random() < 0.7) {
        targetPool = iconLedges;
      }

      if (targetPool.length > 0) {
        const targetLedge = targetPool[Math.floor(Math.random() * targetPool.length)];
        const targetX =
          targetLedge.minX + Math.random() * Math.max(6, targetLedge.maxX - targetLedge.minX);
        const dy = targetLedge.y - s.y;
        const peakHeight = Math.max(65, Math.abs(dy) + 52);
        const jumpVy = -Math.sqrt(2 * GRAVITY * peakHeight);
        const totalFlight =
          (-jumpVy + Math.sqrt(Math.max(0, jumpVy * jumpVy + 2 * GRAVITY * dy))) / GRAVITY;
        const flightTime = Math.max(0.4, Math.min(1.35, totalFlight));

        s.vy = jumpVy;
        s.vx = Math.max(-260, Math.min(260, (targetX - s.x) / flightTime));
        s.dir = s.vx >= 0 ? 'right' : 'left';
      } else {
        s.vy = -(360 + Math.random() * 130);
        const dirSign = Math.random() < 0.5 ? 1 : -1;
        s.vx = dirSign * (70 + Math.random() * 80);
        s.dir = dirSign > 0 ? 'right' : 'left';
      }
      s.action = 'jump';
      s.grounded = false;
      s.animTime = 0;
      s.actionTimer = 1.5;
      return;
    }

    // 25% chance: Walk along the taskbar
    if (roll < 0.8) {
      const span = currentLedge.maxX - currentLedge.minX;
      if (span < 28) {
        s.vx = 0;
        s.dir = 'down';
        s.action = 'sit';
        s.animTime = 0;
        s.actionTimer = 2.8;
        return;
      }
      const atLeft = s.x <= currentLedge.minX + 20;
      const atRight = s.x >= currentLedge.maxX - 20;
      const goRight = atLeft ? true : atRight ? false : Math.random() < 0.5;
      s.dir = goRight ? 'right' : 'left';
      s.vx = (goRight ? 1 : -1) * (58 + Math.random() * 24);
      s.action = 'walk';
      s.animTime = 0;
      s.actionTimer = 1.8 + Math.random() * 2.2;
      return;
    }

    // 20% chance: Sit quietly
    s.vx = 0;
    s.dir = 'down';
    s.action = 'sit';
    s.animTime = 0;
    s.actionTimer = 2.5 + Math.random() * 2.5;
  }, [getEnvironmentGeometry, startWallClimb]);

  // Handle click/poke reaction (the ONLY place where speech bubbles are triggered)
  const handleCharacterPoke = useCallback(() => {
    const s = stateRef.current;
    const now = performance.now();
    if (now - pokeStreakRef.current.lastTime < 4500) {
      pokeStreakRef.current.count += 1;
    } else {
      pokeStreakRef.current.count = 1;
    }
    pokeStreakRef.current.lastTime = now;

    const streak = pokeStreakRef.current.count;

    let line: string;
    if (streak === 1) {
      line = POKE_LINES_INITIAL[0]; // "Hey? Why you touching me?"
    } else if (streak >= 4) {
      line = POKE_LINES_ESCALATED[(streak - 4) % POKE_LINES_ESCALATED.length];
    } else {
      line = POKE_LINES_INITIAL[streak % POKE_LINES_INITIAL.length];
    }

    triggerSpeech(line, 3800);

    // If sitting at the top of an open window waiting for the user, stay perched there and wave/taunt in place
    if (s.waitingOnWindowId) {
      s.dir = 'down';
      s.animTime = 0;
      s.action = streak % 2 === 0 ? 'taunt' : 'wave';
      s.actionTimer = 1.2;
      return;
    }

    if (s.climbWall) {
      s.climbWall = null;
    }

    const reactions: ActionState[] = ['jump', 'taunt', 'wave', 'martial', 'tumble'];
    const chosen =
      streak >= 4
        ? Math.random() < 0.55
          ? 'tumble'
          : 'martial'
        : reactions[(streak - 1) % reactions.length];

    s.dir = 'down';
    s.animTime = 0;

    if (chosen === 'jump') {
      s.action = 'jump';
      s.vy = -380;
      s.vx = (Math.random() < 0.5 ? 1 : -1) * 48;
      s.grounded = false;
      s.actionTimer = 1.2;
    } else if (chosen === 'tumble') {
      s.action = 'tumble';
      s.vx = 0;
      s.actionTimer = 1.5;
    } else if (chosen === 'martial') {
      s.action = 'martial';
      s.vx = 0;
      s.actionTimer = 1.4;
    } else if (chosen === 'taunt') {
      s.action = 'taunt';
      s.vx = 0;
      s.actionTimer = 1.4;
    } else {
      s.action = 'wave';
      s.vx = 0;
      s.actionTimer = 1.4;
    }
  }, [triggerSpeech]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const s = stateRef.current;
    s.isDragging = true;
    s.movedDuringDrag = false;
    s.climbWall = null;
    s.dragStartX = e.clientX;
    s.dragStartY = e.clientY;
    s.pointerOffsetX = e.clientX - s.x;
    s.pointerOffsetY = e.clientY - s.y;
    s.vx = 0;
    s.vy = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current;
    if (!s.isDragging) return;

    const dist = Math.hypot(e.clientX - s.dragStartX, e.clientY - s.dragStartY);
    if (dist > 7 && !s.movedDuringDrag) {
      s.movedDuringDrag = true;
      s.waitingOnWindowId = null;
      s.action = 'dragging';
      s.grounded = false;
      s.dir = 'down';
    }

    if (s.movedDuringDrag) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      s.x = Math.max(HALF_WIDTH, Math.min(vw - HALF_WIDTH, e.clientX - s.pointerOffsetX));
      s.y = Math.max(DISPLAY_SIZE, Math.min(vh - TASKBAR_HEIGHT, e.clientY - s.pointerOffsetY));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current;
    if (!s.isDragging) return;
    s.isDragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!s.movedDuringDrag) {
      handleCharacterPoke();
    } else {
      const { walls } = getEnvironmentGeometry();
      const nearWall = walls.find(
        (w) => Math.abs(s.x - w.x) <= 18 && s.y >= w.minY && s.y <= w.maxY
      );
      if (nearWall) {
        startWallClimb(nearWall, s.y);
      } else {
        s.action = 'jump';
        s.grounded = false;
        s.vy = 40;
        s.vx = 0;
        s.actionTimer = 1.0;
      }
    }
  };

  // Main 60fps animation & physics loop
  useEffect(() => {

    let rafId = 0;
    let lastTime = performance.now();

    const drawSpriteFrame = (row: number, col: number, flashTimer: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const img = getSpriteImage(outfitRef.current);
      if (!img) return;

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);

      if (flashTimer > 0) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        const beamW = Math.max(4, Math.round((flashTimer / 0.45) * 34));
        ctx.fillRect(32 - beamW / 2, 0, beamW, 64);
      }

      ctx.drawImage(
        img,
        col * FRAME_SIZE,
        row * FRAME_SIZE,
        FRAME_SIZE,
        FRAME_SIZE,
        0,
        0,
        FRAME_SIZE,
        FRAME_SIZE
      );
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = stateRef.current;
      s.animTime += dt;
      if (s.spawnFlashTimer > 0) {
        s.spawnFlashTimer = Math.max(0, s.spawnFlashTimer - dt);
      }

      const { ledges, walls } = getEnvironmentGeometry();
      const taskbarY = window.innerHeight - TASKBAR_HEIGHT;

      if (!s.isDragging) {
        // 0. Waiting quietly at the top of an open window
        if (s.waitingOnWindowId) {
          const winEl = document.getElementById(s.waitingOnWindowId);
          if (winEl) {
            const rect = winEl.getBoundingClientRect();
            if (rect.width >= 80) {
              // Follow the window top title bar if the user moves/resizes the window
              s.y = Math.max(DISPLAY_SIZE - 14, Math.round(rect.top + 18));
              s.x = Math.max(
                Math.round(rect.left + 28),
                Math.min(Math.round(rect.right - 68), s.x)
              );
              s.vx = 0;
              s.vy = 0;
              s.grounded = true;
              s.actionTimer -= dt;
              if (s.actionTimer <= 0) {
                s.action = 'sit';
                s.dir = 'down';
                s.actionTimer = 9999;
              }
            } else {
              s.waitingOnWindowId = null;
            }
          } else {
            s.waitingOnWindowId = null;
          }
        }
        // 1. Wall-Climbing Physics (Climbing left/right edge of screen)
        else if (s.action === 'climb' && s.climbWall) {
          const wall = s.climbWall;
          s.x = wall.x;
          s.y += s.vy * dt;
          s.actionTimer -= dt;

          const reachedTarget =
            (s.vy < 0 && s.y <= Math.max(wall.minY, s.climbTargetY)) ||
            (s.vy > 0 && s.y >= Math.min(wall.maxY, s.climbTargetY)) ||
            s.actionTimer <= 0;

          if (reachedTarget) {
            s.climbWall = null;
            s.grounded = false;
            s.action = 'jump';
            const kickDir = wall.side === 'left' ? 1 : -1;
            s.dir = kickDir > 0 ? 'right' : 'left';

            const iconLedges = ledges.filter((l) => l.kind === 'icon');
            if (wall.side === 'left' && iconLedges.length > 0 && Math.random() < 0.7) {
              const targetIcon = iconLedges[Math.floor(Math.random() * iconLedges.length)];
              const targetX = (targetIcon.minX + targetIcon.maxX) / 2;
              s.vy = -260;
              s.vx = Math.max(40, (targetX - s.x) * 1.8);
            } else {
              s.vy = -280;
              s.vx = kickDir * (95 + Math.random() * 75);
            }
            s.animTime = 0;
            s.actionTimer = 1.2;
          }
        }
        // 2. Grounded Ledge Physics (Taskbar or Desktop Icon)
        else if (s.grounded) {
          const activeLedge = ledges.find(
            (l) => Math.abs(l.y - s.y) <= 10 && s.x >= l.minX - 12 && s.x <= l.maxX + 12
          );

          if (!activeLedge) {
            s.grounded = false;
            s.action = 'jump';
            s.vy = 20;
          } else {
            s.y = activeLedge.y;
            s.currentLedgeId = activeLedge.id;
            s.currentLedgeKind = activeLedge.kind;

            if (s.action === 'walk' || s.action === 'run') {
              s.x += s.vx * dt;

              if (s.x <= activeLedge.minX) {
                s.x = activeLedge.minX;
                const leftWall = walls.find((w) => Math.abs(w.x - s.x) <= 14);
                if (leftWall && Math.random() < 0.6) {
                  startWallClimb(leftWall, s.y);
                } else {
                  s.vx = Math.abs(s.vx);
                  s.dir = 'right';
                }
              } else if (s.x >= activeLedge.maxX) {
                s.x = activeLedge.maxX;
                const rightWall = walls.find((w) => Math.abs(w.x - s.x) <= 14);
                if (rightWall && Math.random() < 0.6) {
                  startWallClimb(rightWall, s.y);
                } else {
                  s.vx = -Math.abs(s.vx);
                  s.dir = 'left';
                }
              }
            }

            s.actionTimer -= dt;
            if (s.actionTimer <= 0 && s.action !== 'climb') {
              pickNextAutonomousAction();
            }
          }
        }
        // 3. Airborne Physics (Jumping / Falling)
        else {
          const prevY = s.y;
          s.vy += GRAVITY * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;

          const minScreenX = HALF_WIDTH + 4;
          const maxScreenX = window.innerWidth - HALF_WIDTH - 4;

          if (s.x <= minScreenX) {
            s.x = minScreenX;
            const leftWall = walls.find((w) => w.id === 'screen-left');
            if (leftWall && Math.random() < 0.65) {
              startWallClimb(leftWall, s.y);
            } else {
              s.vx = Math.abs(s.vx) * 0.6;
              s.dir = 'right';
            }
          } else if (s.x >= maxScreenX) {
            s.x = maxScreenX;
            const rightWall = walls.find((w) => w.id === 'screen-right');
            if (rightWall && Math.random() < 0.65) {
              startWallClimb(rightWall, s.y);
            } else {
              s.vx = -Math.abs(s.vx) * 0.6;
              s.dir = 'left';
            }
          }

          if (s.vy >= 0 && s.action !== 'climb') {
            let landedLedge: SurfaceLedge | null = null;
            for (const ledge of ledges) {
              if (
                s.x >= ledge.minX - 6 &&
                s.x <= ledge.maxX + 6 &&
                prevY <= ledge.y + 10 &&
                s.y >= ledge.y
              ) {
                if (!landedLedge || ledge.y < landedLedge.y) {
                  landedLedge = ledge;
                }
              }
            }

            if (landedLedge) {
              s.y = landedLedge.y;
              s.x = Math.max(landedLedge.minX, Math.min(landedLedge.maxX, s.x));
              s.vy = 0;
              s.vx = 0;
              s.grounded = true;
              s.currentLedgeId = landedLedge.id;
              s.currentLedgeKind = landedLedge.kind;
              s.action =
                landedLedge.kind === 'icon' || landedLedge.kind === 'window-top'
                  ? 'sit'
                  : 'idle';
              s.dir = 'down';
              s.animTime = 0;
              s.actionTimer = s.action === 'sit' ? 3.5 : 1.0 + Math.random() * 1.2;
            } else if (s.y >= taskbarY) {
              s.y = taskbarY;
              s.vy = 0;
              s.vx = 0;
              s.grounded = true;
              s.currentLedgeId = 'taskbar';
              s.currentLedgeKind = 'taskbar';
              s.action = 'idle';
              s.dir = 'down';
              s.animTime = 0;
              s.actionTimer = 1.0 + Math.random() * 1.2;
            }
          }
        }
      }

      const dirOffset = DIR_ROW_OFFSET[s.dir];
      let row = 22 + dirOffset;
      let col = 0;

      switch (s.action) {
        case 'walk': {
          row = 8 + dirOffset;
          col = 1 + (Math.floor(s.animTime * 11) % 8);
          break;
        }
        case 'run': {
          row = 38 + dirOffset;
          col = Math.floor(s.animTime * 14) % 8;
          break;
        }
        case 'jump': {
          row = 26 + dirOffset;
          if (s.vy < -140) col = 1;
          else if (s.vy < 40) col = 2;
          else if (s.vy < 220) col = 3;
          else col = 4;
          break;
        }
        case 'dragging': {
          row = 26 + DIR_ROW_OFFSET.down;
          col = 1 + (Math.floor(s.animTime * 10) % 3);
          break;
        }
        case 'sit': {
          row = 30 + dirOffset;
          col = 2; // Steady seated frame
          break;
        }
        case 'wave': {
          row = 34 + DIR_ROW_OFFSET.down;
          col = Math.floor(s.animTime * 7) % 3;
          break;
        }
        case 'taunt': {
          row = 0 + DIR_ROW_OFFSET.down;
          col = Math.floor(s.animTime * 9) % 7;
          break;
        }
        case 'martial': {
          row = 12 + DIR_ROW_OFFSET.down;
          col = Math.floor(s.animTime * 11) % 6;
          break;
        }
        case 'tumble': {
          row = 20;
          const totalFrame = Math.floor(s.animTime * 8);
          if (totalFrame < 5) {
            col = totalFrame;
          } else if (totalFrame < 8) {
            col = 5;
          } else {
            col = Math.max(0, 5 - (totalFrame - 8));
          }
          break;
        }
        case 'climb': {
          row = 21;
          col = Math.floor(s.animTime * 9) % 6;
          break;
        }
        case 'idle':
        default: {
          row = 22 + dirOffset;
          col = Math.floor(s.animTime * 2.5) % 2;
          break;
        }
      }

      drawSpriteFrame(row, col, s.spawnFlashTimer);

      if (containerRef.current) {
        const leftPx = Math.round(s.x - DISPLAY_SIZE / 2);
        const topPx = Math.round(s.y - DISPLAY_SIZE + FOOT_OFFSET);
        containerRef.current.style.transform = `translate3d(${leftPx}px, ${topPx}px, 0)`;
      }

      if (bubbleRef.current) {
        const vw = window.innerWidth;
        let shiftX = 0;
        if (s.x < 120) shiftX = 120 - s.x;
        else if (s.x > vw - 120) shiftX = vw - 120 - s.x;
        bubbleRef.current.style.transform = `translateX(calc(-50% + ${Math.round(shiftX)}px))`;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [getEnvironmentGeometry, pickNextAutonomousAction, startWallClimb]);

  return (
    <div className="fixed inset-0 z-[95] pointer-events-none overflow-hidden select-none">
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          width: `${DISPLAY_SIZE}px`,
          height: `${DISPLAY_SIZE}px`,
          willChange: 'transform',
          touchAction: 'none',
        }}
        className="absolute top-0 left-0 pointer-events-auto cursor-grab active:cursor-grabbing"
        title="Click me or drag me around!"
      >
        {/* Retro X11 Speech Bubble — Shown ONLY when user clicks the character */}
        {speechText && (
          <div
            ref={bubbleRef}
            style={{ left: '50%', transform: 'translateX(-50%)' }}
            className="absolute bottom-[80px] w-max max-w-[220px] sm:max-w-[250px] x11-window-frame bg-[#fefce8] p-1 z-20 pointer-events-auto shadow-md"
          >
            <div className="bg-[#fefce8] x11-inset px-2.5 py-1.5 text-[11px] sm:text-xs font-mono-body font-bold text-[#111827] leading-snug text-center break-words">
              {speechText}
            </div>
            <div className="w-2.5 h-2.5 bg-[#d4d0c8] border-r-2 border-b-2 border-[#404040] rotate-45 mx-auto -mt-1" />
          </div>
        )}

        {/* 64x64 Pixel Sprite Canvas */}
        <canvas
          ref={canvasRef}
          width={FRAME_SIZE}
          height={FRAME_SIZE}
          className="w-full h-full block pointer-events-none drop-shadow-[1px_2px_0px_rgba(0,0,0,0.45)]"
          style={{ imageRendering: 'pixelated' }}
        />
      </div>
    </div>
  );
};

export default DesktopCharacter;
