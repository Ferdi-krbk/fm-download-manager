import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ToastMessage } from '../lib/types';

/**
 * macOS-style stacked toast notifications positioned top-right (below TopHeader)
 * so they never block the Floating Dock or download action buttons.
 * Compresses into a layered pile when idle, and smoothly fans open on hover.
 */
export function ToastHost({ toasts }: { toasts: ToastMessage[] }) {
  const [hovered, setHovered] = useState(false);

  if (toasts.length === 0) return null;

  // Newest toast is at index 0 (front/top of pile)
  const ordered = [...toasts].reverse().slice(0, 4);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed top-[66px] right-5 z-50 flex flex-col items-end pointer-events-auto"
      style={{ minWidth: 220 }}
    >
      <AnimatePresence initial={false}>
        {ordered.map((t, idx) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertCircle : Info;
          const color = t.kind === 'success' ? 'var(--emerald)' : t.kind === 'error' ? 'var(--danger)' : 'var(--accent)';
          const collapsedScale = Math.max(0.86, 1 - idx * 0.055);
          const collapsedY = idx * 8;
          const collapsedOpacity = Math.max(0.45, 1 - idx * 0.22);

          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -16, scale: 0.92 }}
              animate={
                hovered
                  ? { opacity: 1, y: 0, scale: 1 }
                  : { opacity: collapsedOpacity, y: collapsedY, scale: collapsedScale }
              }
              exit={{ opacity: 0, x: 28, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 440, damping: 28, mass: 0.76 }}
              className="relative overflow-hidden px-4 py-2.5 rounded-full liquid-glass flex items-center gap-2 text-[12.5px] font-medium max-w-[330px] origin-top"
              style={{
                color: 'var(--ink)',
                zIndex: ordered.length - idx,
                marginBottom: hovered ? 8 : idx === ordered.length - 1 ? 0 : -40,
                background: 'var(--bg-elevated)',
              }}
            >
              <Icon size={15} style={{ color }} className="shrink-0" />
              <span className="truncate">{t.text}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
