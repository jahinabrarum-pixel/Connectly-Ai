import { useState } from 'react';
import { getInitials } from '../utils/messaging';

interface UserAvatarProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showPresenceDot?: boolean;
  ringColorClass?: string;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-11 h-11 text-sm',
  xl: 'w-20 h-20 text-xl',
} as const;

export function UserAvatar({
  src,
  name,
  size = 'md',
  online = false,
  showPresenceDot = false,
  ringColorClass = 'ring-[var(--bg-sidebar)]',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = getInitials(name || 'User');
  const sizeCls = SIZE_CLASSES[size];

  return (
    <div className={`relative inline-flex shrink-0 ${sizeCls}`}>
      {src && !imgFailed ? (
        <img
          src={src}
          alt={name || 'User avatar'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-full object-cover border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
        />
      ) : (
        <div
          className="w-full h-full rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-medium flex items-center justify-center"
          aria-label={name || 'User avatar'}
        >
          {initials}
        </div>
      )}
      {showPresenceDot && (
        <span
          aria-label={online ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 block w-2.5 h-2.5 rounded-full ring-2 ${ringColorClass} ${
            online
              ? 'bg-[#27866A] dark:bg-[#59B894]'
              : 'bg-[#CFCBC2] dark:bg-[#494D46]'
          }`}
        />
      )}
    </div>
  );
}
