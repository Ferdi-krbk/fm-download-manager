import { motion } from 'framer-motion';

interface Props {
  active?: boolean;
  onClick?: () => void;
}

export function BrandLogo({ active = false, onClick }: Props) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.045, y: -1 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 460, damping: 26 }}
      className="group relative flex items-center gap-2 rounded-full pl-1.5 pr-3 py-1 cursor-pointer pill-glass-hover"
      title="FM Download Manager"
    >
      {/* Oval Liquid Glass fm. lens */}
      <span
        className="relative flex items-center justify-center h-7 px-3 rounded-full overflow-hidden"
        style={{
          background:
            'linear-gradient(155deg, rgba(255,255,255,0.68) 0%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.22) 55%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.42) 100%)',
          border: '1px solid rgba(255,255,255,0.72)',
          boxShadow:
            '0 6px 16px -4px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.42), inset 0 1.5px 2px rgba(255,255,255,0.92), inset 0 -2px 4px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.24)',
        }}
      >
        {/* Top curved glass specular highlight */}
        <svg
          viewBox="0 0 44 14"
          className="pointer-events-none absolute top-0.5 inset-x-0.5 h-3 w-[calc(100%-4px)] opacity-90"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 10 C11 2, 33 2, 40 10"
            stroke="url(#fmGlassArc)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="fmGlassArc" x1="0" y1="0" x2="44" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="rgba(255,255,255,0.1)" />
              <stop offset="50%" stopColor="rgba(255,255,255,0.95)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.1)" />
            </linearGradient>
          </defs>
        </svg>

        <span
          className="relative z-10 flex items-baseline font-extrabold text-[13px] tracking-[-0.04em] leading-none"
          style={{ color: 'var(--ink)' }}
        >
          fm
          <motion.span
            animate={active ? { scale: [1, 1.35, 1], opacity: [0.85, 1, 0.85] } : { scale: 1, opacity: 1 }}
            transition={active ? { repeat: Infinity, duration: 1.4, ease: 'easeInOut' } : { duration: 0.2 }}
            className="inline-block w-1.5 h-1.5 rounded-full ml-0.5 mb-[1px]"
            style={{
              background: 'var(--accent)',
              boxShadow: '0 0 8px var(--accent)',
            }}
          />
        </span>
      </span>

      <span className="text-[12.5px] font-semibold tracking-[-0.015em]" style={{ color: 'var(--ink)' }}>
        FM Manager
      </span>
    </motion.button>
  );
}
