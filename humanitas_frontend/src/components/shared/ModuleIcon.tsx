import React from 'react';
import { getModuleIconPath } from '@/lib/moduleIcons';
import type { LucideIcon } from 'lucide-react';

interface ModuleIconProps {
  moduleKey: string;
  size?: 24 | 32 | 48 | 72 | 96;
  alt?: string;
  fallbackIcon?: LucideIcon;
  className?: string;
}

export const ModuleIcon: React.FC<ModuleIconProps> = ({
  moduleKey,
  size = 48,
  alt,
  fallbackIcon: FallbackIcon,
  className = '',
}) => {
  const iconPath = getModuleIconPath(moduleKey);

  if (!iconPath && FallbackIcon) {
    return (
      <div
        className={`flex items-center justify-center rounded-2xl overflow-hidden bg-muted ${className}`}
        style={{ width: size, height: size }}
      >
        <FallbackIcon style={{ width: size * 0.5, height: size * 0.5 }} className="text-muted-foreground" />
      </div>
    );
  }

  if (!iconPath) return null;

  return (
    <div
      className={`rounded-2xl overflow-hidden shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={iconPath}
        alt={alt ?? ''}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover"
      />
    </div>
  );
};
