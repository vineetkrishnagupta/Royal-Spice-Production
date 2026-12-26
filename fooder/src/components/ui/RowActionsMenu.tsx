import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, MoreVertical } from 'lucide-react';

export interface RowActionItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  hidden?: boolean;
  dividerBefore?: boolean;
}

interface RowActionsMenuProps {
  items: RowActionItem[];
  label?: string;
  triggerClassName?: string;
  orientation?: 'horizontal' | 'vertical';
}

export function RowActionsMenu({
  items,
  label = 'Row actions',
  triggerClassName,
  orientation = 'horizontal'
}: RowActionsMenuProps) {
  const visibleItems = items.filter((item) => !item.hidden);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number }>({ right: 16 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const estHeight = visibleItems.length * 38 + 16;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < estHeight + 12 && rect.top > estHeight + 12;
      const right = Math.max(8, window.innerWidth - rect.right);

      if (openUpward) {
        setPos({ bottom: window.innerHeight - rect.top + 6, right });
      } else {
        setPos({ top: rect.bottom + 6, right });
      }
    };

    updatePosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    const handleViewportChange = () => setOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [open, visibleItems.length]);

  if (visibleItems.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={
          triggerClassName
            ? `${triggerClassName} inline-flex items-center justify-center transition-colors ${
                open ? 'border-orange-300 bg-orange-50 text-orange-700' : ''
              }`
            : `w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                open
                  ? 'border-orange-300 bg-orange-50 text-orange-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
        }
      >
        {orientation === 'vertical' ? (
          <MoreVertical className="w-4 h-4" />
        ) : (
          <MoreHorizontal className="w-4 h-4" />
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              right: pos.right
            }}
            className="z-50 min-w-[176px] max-w-[240px] rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl animate-ui-pop"
            onClick={(e) => e.stopPropagation()}
          >
            {visibleItems.map((item, idx) => {
              const toneClass =
                item.variant === 'danger'
                  ? 'text-red-600 hover:bg-red-500/10'
                  : item.variant === 'primary'
                  ? 'text-orange-700 hover:bg-orange-50'
                  : 'text-slate-700 hover:bg-slate-100';

              return (
                <React.Fragment key={item.key}>
                  {item.dividerBefore && idx > 0 && (
                    <div className="my-1 border-t border-slate-100" />
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      if (item.disabled) return;
                      setOpen(false);
                      item.onClick();
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${toneClass}`}
                  >
                    {item.icon && <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
