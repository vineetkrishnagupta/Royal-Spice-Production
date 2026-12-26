import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  titleBadge?: React.ReactNode;
  headerMedia?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdropClick?: boolean;
  children: React.ReactNode;
}

const SIZE_CLASS: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl'
};

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  titleBadge,
  headerMedia,
  size = 'md',
  closeOnBackdropClick = true,
  children
}: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modalNode = (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-2.5 sm:p-4 overflow-y-auto animate-ui-fade"
      onMouseDown={(e) => {
        if (closeOnBackdropClick && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative my-auto w-full ${SIZE_CLASS[size]} rounded-2xl bg-white shadow-2xl border border-slate-200/90 max-h-[92dvh] flex flex-col overflow-hidden animate-ui-modal`}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {headerMedia && <div className="shrink-0">{headerMedia}</div>}
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 id={titleId} className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {title}
                </h3>
                {titleBadge}
              </div>
              {subtitle &&
                (typeof subtitle === 'string' ? (
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
                ) : (
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    {subtitle}
                  </div>
                ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
