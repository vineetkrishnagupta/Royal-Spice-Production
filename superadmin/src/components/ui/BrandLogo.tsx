import React from 'react';

interface BrandLogoMarkProps {
  className?: string;
}

export function BrandLogoMark({ className = 'w-8 h-8' }: BrandLogoMarkProps) {
  return (
    <span
      className={`${className} rounded-lg bg-gradient-to-br from-orange-500 to-rose-600 inline-flex items-center justify-center shadow-sm shrink-0`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none" className="w-[78%] h-[78%]">
        <circle cx="32" cy="17.5" r="3.6" fill="#ffffff" />
        <path d="M12 42C12 30.954 20.954 22 32 22s20 8.954 20 20H12Z" fill="#ffffff" />
        <path
          d="M21 36c1.7-4.5 5.4-7.5 10.2-8.2"
          stroke="#e11d48"
          strokeWidth="2.8"
          strokeLinecap="round"
          opacity="0.32"
        />
        <rect x="7" y="46" width="50" height="5.5" rx="2.75" fill="#ffffff" />
      </svg>
    </span>
  );
}
