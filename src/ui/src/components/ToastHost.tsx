import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ToastMessage } from '../lib/types';

export function ToastHost({ toasts }: { toasts: ToastMessage[] }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertCircle : Info;
          const color = t.kind === 'success' ? 'var(--emerald)' : t.kind === 'error' ? 'var(--danger)' : 'var(--accent)';
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              className="px-3.5 py-2.5 rounded-[12px] flex items-center gap-2 text-[12.5px] font-medium max-w-[320px]"
              style={{
                background: 'var(--surface)',
                color: 'var(--ink)',
                boxShadow: 'var(--shadow-float)',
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
