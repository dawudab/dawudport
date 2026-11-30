import React, { useEffect, useState } from 'react';

interface BootScreenProps {
  onBootComplete: () => void;
}

interface BootStep {
  text: string;
  delay: number;
  progress: number;
}

const BOOT_STEPS: BootStep[] = [
  { text: 'Starting L3-OS...', delay: 150, progress: 25 },
  { text: 'Loading desktop environment...', delay: 700, progress: 55 },
  { text: 'Starting window manager...', delay: 1350, progress: 85 },
  { text: 'Ready.', delay: 1950, progress: 100 },
];

const BootScreen: React.FC<BootScreenProps> = ({ onBootComplete }) => {
  const [visibleStepCount, setVisibleStepCount] = useState(0);
  const [progress, setProgress] = useState(10);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    BOOT_STEPS.forEach((step, index) => {
      const t = setTimeout(() => {
        setVisibleStepCount(index + 1);
        setProgress(step.progress);
      }, step.delay);
      timers.push(t);
    });

    const finishTimer = setTimeout(() => {
      onBootComplete();
    }, 2450);
    timers.push(finishTimer);

    const handleKeySkip = () => {
      onBootComplete();
    };
    window.addEventListener('keydown', handleKeySkip);

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', handleKeySkip);
    };
  }, [onBootComplete]);

  const totalBlocks = 12;
  const filledBlocks = Math.round((progress / 100) * totalBlocks);
  const progressBar =
    '[' + '■'.repeat(filledBlocks) + '·'.repeat(Math.max(0, totalBlocks - filledBlocks)) + ']';

  return (
    <div
      onClick={onBootComplete}
      className="fixed inset-0 z-50 bg-[#111317] text-[#d1d5db] font-mono-body p-6 sm:p-10 flex flex-col justify-between select-none cursor-pointer"
    >
      <div className="max-w-xl w-full space-y-5">
        {/* Classic Linux Console Header */}
        <div className="border-b border-[#374151] pb-3 flex items-baseline justify-between">
          <div>
            <span className="font-pixel-ui text-white text-base sm:text-lg tracking-wider">
              L3-OS
            </span>
            <p className="text-xs text-[#9ca3af] mt-0.5">
              L3-OS is the digital portfolio of Dawud
            </p>
          </div>
          <span className="text-xs text-[#9ca3af]">X11 Desktop</span>
        </div>

        {/* Clean Startup Status Lines */}
        <div className="space-y-2 text-xs sm:text-sm">
          {BOOT_STEPS.slice(0, visibleStepCount).map((step) => (
            <div key={step.text} className="flex items-center gap-3">
              <span className="text-[#4ade80] font-bold">OK</span>
              <span className="text-[#f3f4f6]">{step.text}</span>
            </div>
          ))}
        </div>

        {/* Text-Mode Segmented Progress Bar */}
        <div className="pt-2 text-xs sm:text-sm text-[#93c5fd] font-mono-body">
          {progressBar} {progress}%
        </div>
      </div>

      <div className="text-xs text-[#6b7280]">
        Press any key or click anywhere to skip...
      </div>
    </div>
  );
};

export default BootScreen;
