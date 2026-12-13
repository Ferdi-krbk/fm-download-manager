import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FolderOpen, Link2, X } from 'lucide-react';
import type { CopyDict } from '../lib/i18n';

interface Props {
  open: boolean;
  copy: CopyDict;
  defaultDirectory: string;
  onBrowseFolder: () => Promise<string | null>;
  onClose: () => void;
  onSubmit: (urls: string[], directory: string) => void;
}

export function AddDownloadModal({
  open,
  copy,
  defaultDirectory,
  onBrowseFolder,
  onClose,
  onSubmit,
}: Props) {
  const [text, setText] = useState('');
  const [dir, setDir] = useState(defaultDirectory);

  useEffect(() => {
    if (open) {
      setDir(defaultDirectory);
      setText('');
    }
  }, [open, defaultDirectory]);

  const parsedUrls = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedUrls.length === 0) return;
    onSubmit(parsedUrls, dir);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 10, 16, 0.36)', backdropFilter: 'blur(8px)' }}
        >
          <motion.form
            role="dialog"
            aria-modal="true"
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="w-full max-w-[480px] rounded-[26px] overflow-hidden liquid-glass"
          >
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)' }}>
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Link2 size={15} />
                </div>
                <span className="text-[15px] font-semibold" style={{ color: 'var(--ink)' }}>
                  {copy.addModalTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                style={{ color: 'var(--ink-3)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-[12.5px]" style={{ color: 'var(--ink-2)' }}>
                {copy.addModalHint}
              </p>

              <textarea
                autoFocus
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={copy.urlsPlaceholder}
                className="w-full p-3.5 rounded-[18px] font-mono text-[12px] outline-none resize-none focus:ring-2"
                style={{
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--border)',
                  color: 'var(--ink)',
                  // @ts-expect-error CSS ring var
                  '--tw-ring-color': 'var(--accent-ring)',
                }}
              />

              <div>
                <label className="block text-[11.5px] font-medium mb-1.5" style={{ color: 'var(--ink-2)' }}>
                  {copy.saveTo}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={dir}
                    onChange={(e) => setDir(e.target.value)}
                    className="flex-1 h-9 px-3.5 rounded-full font-mono text-[12px] outline-none"
                    style={{
                      background: 'var(--surface-tint)',
                      border: '1px solid var(--border)',
                      color: 'var(--ink)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const chosen = await onBrowseFolder();
                      if (chosen) setDir(chosen);
                    }}
                    className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-medium cursor-pointer hover:bg-[var(--surface-hover)] whitespace-nowrap"
                    style={{
                      background: 'var(--surface-tint)',
                      border: '1px solid var(--border)',
                      color: 'var(--ink)',
                    }}
                  >
                    <FolderOpen size={13.5} />
                    <span>{copy.browse}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 flex items-center justify-end gap-2" style={{ borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-full text-[12.5px] font-medium cursor-pointer hover:bg-[var(--surface-hover)]"
                style={{ color: 'var(--ink-2)' }}
              >
                {copy.close}
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={parsedUrls.length === 0}
                className="h-9 px-5 rounded-full text-[12.5px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
                style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                {copy.addAndStart}
              </motion.button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
