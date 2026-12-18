import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

export interface GlassSelectOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: GlassSelectOption[];
  onChange: (value: string) => void;
  size?: 'sm' | 'md';
}

export function GlassSelect({ value, options, onChange, size = 'md' }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const heightCls = size === 'sm' ? 'h-8 px-3 text-[12px]' : 'h-9 px-3.5 text-[12.5px]';

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full ${heightCls} rounded-full font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors outline-none`}
        style={{
          background: 'var(--surface-tint)',
          border: open ? '1px solid var(--accent-ring)' : '1px solid var(--border)',
          color: 'var(--ink)',
          boxShadow: open ? '0 0 0 2px var(--accent-soft)' : 'none',
        }}
      >
        <span className="truncate">{selected?.label ?? ''}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          className="shrink-0 flex items-center"
          style={{ color: 'var(--ink-3)' }}
        >
          <ChevronDown size={14} />
        </motion.span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.75 }}
            className="absolute left-0 right-0 mt-1.5 p-1.5 rounded-[18px] liquid-glass z-[80] max-h-[250px] overflow-y-auto"
            style={{ background: 'var(--bg-elevated)' }}
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className="w-full px-3 py-1.5 rounded-full flex items-center justify-between gap-2 text-[12px] font-medium cursor-pointer transition-colors text-left"
                  style={{
                    background: isSelected ? 'var(--accent-soft)' : 'transparent',
                    color: isSelected ? 'var(--accent)' : 'var(--ink)',
                  }}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check size={13} className="shrink-0" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
