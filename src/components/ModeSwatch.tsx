import type { ModeMeta } from '../lib/i18n.ts';

interface ModeSwatchProps {
  swatch: ModeMeta['swatch'];
  className?: string;
}

export function ModeSwatch({ swatch, className = 'w-9 h-9' }: ModeSwatchProps) {
  const base = `${className} rounded-lg shrink-0 border border-white/15 overflow-hidden`;

  switch (swatch) {
    case 'white':
      return <div className={`${base} bg-white`} aria-hidden="true" />;
    case 'red':
      return <div className={`${base} bg-[#F00018]`} aria-hidden="true" />;
    case 'rw':
      return (
        <div className={`${base} grid grid-cols-2`} aria-hidden="true">
          <div className="bg-[#F00018]" />
          <div className="bg-white" />
        </div>
      );
    case 'strobe_w':
      return (
        <div className={`${base} grid grid-cols-3`} aria-hidden="true">
          <div className="bg-white" />
          <div className="bg-[#12141A]" />
          <div className="bg-white" />
        </div>
      );
    case 'strobe_r':
      return (
        <div className={`${base} grid grid-cols-3`} aria-hidden="true">
          <div className="bg-[#F00018]" />
          <div className="bg-[#12141A]" />
          <div className="bg-[#F00018]" />
        </div>
      );
    case 'pulse':
      return (
        <div
          className={`${base} bg-gradient-to-br from-[#F00018] via-[#FF7A88] to-white`}
          aria-hidden="true"
        />
      );
    case 'sos':
      return (
        <div
          className={`${base} flex items-center justify-center gap-0.5 bg-[#0F1117] px-1`}
          aria-hidden="true"
        >
          <span className="w-1 h-3 rounded-sm bg-[#F00018]" />
          <span className="w-2.5 h-3 rounded-sm bg-white" />
          <span className="w-1 h-3 rounded-sm bg-[#F00018]" />
        </div>
      );
  }
}
