import { memo } from 'react';

export const TextDecode = memo(function TextDecode({
  text,
  className = '',
}: {
  text: string;
  durationMs?: number;
  className?: string;
}) {
  return <span className={`inline-block transition-opacity duration-150 ease-out ${className}`}>{text}</span>;
});
