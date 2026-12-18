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
      transition={{ type: 'spring', stiffness: 460, damping: 26 }}
      className="group relative h-9 px-4 rounded-full flex items-center justify-center overflow-hidden cursor-pointer select-none"
      title="FM Download Manager"
      style={{
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(24px) saturate(210%)',
        WebkitBackdropFilter: 'blur(24px) saturate(210%)',
        border: '1px solid var(--glass-outer)',
        boxShadow:
          '0 10px 24px -10px rgba(0, 0, 0, 0.34), inset 0 1.5px 1px rgba(255, 255, 255, 0.48), inset 0 -1px 1.5px rgba(0, 0, 0, 0.14)',
      }}
    >
      {/* Top optical curved glass reflection */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[1.5px] inset-x-[6px] h-[44%] rounded-full"
        style={{
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.02) 100%)',
        }}
      />

      {/* Diagonal specular sweep on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -left-10 w-9 skew-x-[-22deg] bg-white/30 opacity-0 group-hover:opacity-100 group-hover:translate-x-[110px] transition-all duration-500 ease-out"
      />

      {/* Clean Iconic fm. Wordmark inside Oval Liquid Glass */}
      <span
        className="relative z-10 flex items-baseline text-[17px] font-extrabold tracking-[-0.055em] leading-none"
        style={{ color: 'var(--ink)' }}
      >
        <span>fm</span>
        <motion.span
          className="inline-block ml-[0.5px]"
          style={{
            color: 'var(--accent)',
            textShadow: active
              ? '0 0 10px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.85)'
              : '0 0 6px rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.35)',
          }}
          animate={active ? { scale: [1, 1.32, 1], opacity: [0.85, 1, 0.85] } : { scale: 1, opacity: 1 }}
          transition={active ? { repeat: Infinity, duration: 1.5, ease: 'easeInOut' } : { duration: 0.2 }}
        >
          .
        </motion.span>
      </span>
    </motion.button>
  );
}
