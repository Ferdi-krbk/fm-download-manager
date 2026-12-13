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
      whileHover={{ scale: 1.045, y: -0.5 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 460, damping: 25 }}
      className="group relative flex items-center gap-2.5 rounded-full pl-1 pr-3.5 py-1 cursor-pointer pill-glass-hover"
      title="FM Download Manager"
    >
      {/* Sculpted 3D Crystal Liquid Glass Orb */}
      <span
        className="relative w-8 h-8 rounded-full flex items-center justify-center overflow-hidden shrink-0"
        style={{
          background:
            'radial-gradient(120% 120% at 30% 20%, rgba(255,255,255,0.88) 0%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.26) 52%, rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.72) 100%)',
          border: '1px solid rgba(255,255,255,0.78)',
          boxShadow:
            '0 6px 16px -4px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.45), inset 0 2px 3px rgba(255,255,255,0.92), inset 0 -3px 6px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.35)',
        }}
      >
        {/* Top curved glass lens reflection */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[2px] inset-x-[4px] h-[44%] rounded-full"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.04) 100%)',
          }}
        />

        {/* Hover light sweep */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-8 w-8 skew-x-[-20deg] bg-white/45 opacity-0 group-hover:opacity-100 group-hover:translate-x-[68px] transition-all duration-500 ease-out"
        />

        {/* Inner refractive liquid drop / precision download chevron */}
        <motion.svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          className="relative z-10 drop-shadow-sm transition-transform duration-200 ease-out group-hover:translate-y-[1.5px] group-hover:scale-105"
          animate={active ? { y: [0, 1.8, 0] } : { y: 0 }}
          transition={active ? { repeat: Infinity, duration: 1.5, ease: 'easeInOut' } : { duration: 0.2 }}
        >
          <defs>
            <linearGradient id="fmCrystalGlyph" x1="12" y1="3" x2="12" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.82)" />
            </linearGradient>
          </defs>
          <path
            d="M12 4.2V14.6M12 14.6L7.6 10.2M12 14.6L16.4 10.2"
            stroke="url(#fmCrystalGlyph)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M6.8 18.6H17.2"
            stroke="url(#fmCrystalGlyph)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </motion.svg>
      </span>

      <span className="flex items-center gap-1 text-[13.5px] font-bold tracking-[-0.03em]" style={{ color: 'var(--ink)' }}>
        FM
        <span
          className="text-[11px] font-semibold tracking-normal opacity-65"
          style={{ color: 'var(--ink-2)' }}
        >
          Manager
        </span>
      </span>
    </motion.button>
  );
}
