import { Film } from 'lucide-react';
import { useState } from 'react';

interface MediaThumbnailProps {
  src?: string;
  alt: string;
  className?: string;
}

export function MediaThumbnail({ src, alt, className = '' }: MediaThumbnailProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1B202A] to-[#11141A] text-[#6C7587] ${className}`}
      >
        <Film className="w-6 h-6 mb-1.5 text-[#2F81F7]/70" />
        <span className="text-[11px] px-2 text-center truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
