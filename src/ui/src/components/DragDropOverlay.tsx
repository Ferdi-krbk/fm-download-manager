import { AnimatePresence, motion } from 'framer-motion';
import { Download } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';

export function DragDropOverlay({ active, copy }: { active: boolean; copy: CopyDict }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-8 pointer-events-none"
          style={{ background: 'rgba(17, 17, 22, 0.35)', backdropFilter: 'blur(6px)' }}
        >
          <motion.div
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="w-full max-w-[400px] py-10 px-6 rounded-[30px] liquid-glass flex flex-col items-center text-center"
            style={{
              border: '2px dashed var(--accent)',
            }}
          >
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center mb-3"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Download size={22} />
            </div>
            <div className="text-[16px] font-semibold" style={{ color: 'var(--ink)' }}>
              {copy.dropTitle}
            </div>
            <div className="text-[12.5px] mt-1" style={{ color: 'var(--ink-2)' }}>
              {copy.dropSubtitle}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
