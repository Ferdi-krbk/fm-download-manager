import { memo } from 'react';

/**
 * Clean, zero-jitter Apple-style tabular numeric readout.
 * Keeps every digit locked to a fixed width so speeds & counts never jump or bounce horizontally.
 */
export const NumberOdometer = memo(function NumberOdometer({
  value,
  className = '',
}: {
  value: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-block tabular-nums transition-opacity duration-150 ease-out ${className}`}
      style={{ fontVariantNumeric: 'tabular-nums lining-nums' }}
    >
      {value}
    </span>
  );
});
