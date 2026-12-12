import React, { useEffect, useState } from 'react';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  accentRing?: boolean;
}

const SIZE_MAP = {
  sm: 'w-8 h-8 text-[11px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-11 h-11 text-sm',
  xl: 'w-14 h-14 text-base',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  accentRing = false,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials = name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const ringClass = accentRing
    ? 'ring-2 ring-[#F97316]/50 border border-[#111317]'
    : 'border border-[#2A303D]';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={`${SIZE_MAP[size]} rounded-full object-cover shrink-0 bg-[#1B1F28] ${ringClass}`}
      />
    );
  }

  return (
    <div
      className={`${SIZE_MAP[size]} rounded-full bg-[#1E232D] text-[#F97316] font-bold flex items-center justify-center shrink-0 ${ringClass}`}
    >
      {initials || 'GF'}
    </div>
  );
};
