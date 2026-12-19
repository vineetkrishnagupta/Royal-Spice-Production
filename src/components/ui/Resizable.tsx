import React, { useCallback, useEffect, useState } from 'react';
import { GripVertical } from 'lucide-react';

// In-memory store (persists panel sizes across route switches in the current session without browser storage)
const memoryPanelSizes = new Map<string, number>();
const memoryPanelBooleans = new Map<string, boolean>();

export function useMemoryToggle(storageKey: string, defaultValue = false): [boolean, () => void, (val: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    const saved = memoryPanelBooleans.get(storageKey);
    return typeof saved === 'boolean' ? saved : defaultValue;
  });

  const set = useCallback(
    (next: boolean) => {
      memoryPanelBooleans.set(storageKey, next);
      setValue(next);
    },
    [storageKey]
  );

  const toggle = useCallback(() => {
    setValue((prev) => {
      const next = !prev;
      memoryPanelBooleans.set(storageKey, next);
      return next;
    });
  }, [storageKey]);

  return [value, toggle, set];
}

export interface UseResizableOptions {
  storageKey: string;
  defaultSize: number;
  min: number;
  max: number;
  /** 'right': dragging right increases size; 'left': dragging left increases size */
  direction?: 'right' | 'left';
  /** 'px' for fixed width panels, 'percent' for container-relative split panes */
  unit?: 'px' | 'percent';
  containerRef?: React.RefObject<HTMLElement | null>;
}

export function useResizablePanel({
  storageKey,
  defaultSize,
  min,
  max,
  direction = 'right',
  unit = 'px',
  containerRef
}: UseResizableOptions) {
  const clamp = useCallback(
    (val: number) => Math.min(max, Math.max(min, Math.round(val))),
    [min, max]
  );

  const [size, setSize] = useState<number>(() => {
    const saved = memoryPanelSizes.get(storageKey);
    return typeof saved === 'number' ? clamp(saved) : clamp(defaultSize);
  });
  const [isDragging, setIsDragging] = useState(false);

  const updateSize = useCallback(
    (next: number | ((prev: number) => number)) => {
      setSize((prev) => {
        const computed = clamp(typeof next === 'function' ? next(prev) : next);
        memoryPanelSizes.set(storageKey, computed);
        return computed;
      });
    },
    [clamp, storageKey]
  );

  const resetSize = useCallback(() => {
    const clampedDefault = clamp(defaultSize);
    memoryPanelSizes.set(storageKey, clampedDefault);
    setSize(clampedDefault);
  }, [clamp, defaultSize, storageKey]);

  const startDragging = useCallback(
    (startClientX: number) => {
      const startSize = size;
      const containerWidth =
        unit === 'percent' && containerRef?.current
          ? Math.max(320, containerRef.current.getBoundingClientRect().width)
          : 1;

      setIsDragging(true);

      const handlePointerMove = (e: PointerEvent) => {
        const rawDeltaPx = direction === 'right' ? e.clientX - startClientX : startClientX - e.clientX;
        const delta = unit === 'percent' ? (rawDeltaPx / containerWidth) * 100 : rawDeltaPx;
        updateSize(startSize + delta);
      };

      const stopDragging = () => {
        setIsDragging(false);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', stopDragging);
        window.removeEventListener('pointercancel', stopDragging);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      };

      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', stopDragging);
      window.addEventListener('pointercancel', stopDragging);
    },
    [size, unit, containerRef, direction, updateSize]
  );

  useEffect(() => {
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const step = (e.shiftKey ? 2 : 1) * (unit === 'percent' ? 2 : 16);
      const sign = direction === 'right' ? 1 : -1;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        updateSize((prev) => prev + step * sign);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateSize((prev) => prev - step * sign);
      } else if (e.key === 'Home') {
        e.preventDefault();
        updateSize(min);
      } else if (e.key === 'End') {
        e.preventDefault();
        updateSize(max);
      } else if (e.key === 'Enter' || e.key === '0') {
        e.preventDefault();
        resetSize();
      }
    },
    [unit, direction, updateSize, min, max, resetSize]
  );

  return {
    size,
    min,
    max,
    isDragging,
    updateSize,
    resetSize,
    handleProps: {
      role: 'separator' as const,
      tabIndex: 0,
      'aria-orientation': 'vertical' as const,
      'aria-valuenow': size,
      'aria-valuemin': min,
      'aria-valuemax': max,
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        startDragging(e.clientX);
      },
      onDoubleClick: (e: React.MouseEvent) => {
        e.preventDefault();
        resetSize();
      },
      onKeyDown: handleKeyDown
    }
  };
}

interface ResizeHandleProps extends React.HTMLAttributes<HTMLDivElement> {
  isDragging?: boolean;
  label?: string;
  variant?: 'edge' | 'gap';
  className?: string;
}

export function ResizeHandle({
  isDragging = false,
  label = 'Resize panel (drag or use arrow keys, double-click to reset)',
  variant = 'edge',
  className = '',
  ...rest
}: ResizeHandleProps) {
  if (variant === 'gap') {
    return (
      <div
        aria-label={label}
        title={label}
        {...rest}
        className={`group select-none touch-none cursor-col-resize items-center justify-center w-3.5 shrink-0 self-stretch focus:outline-none ${className}`}
      >
        <div
          className={`flex flex-col items-center justify-center w-1.5 h-16 rounded-full transition-colors ${
            isDragging
              ? 'bg-orange-600 text-white shadow-sm'
              : 'bg-slate-200/90 text-slate-400 group-hover:bg-orange-500 group-hover:text-white'
          }`}
        >
          <GripVertical className="w-3 h-3" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label={label}
      title={label}
      {...rest}
      className={`group relative select-none touch-none cursor-col-resize w-1.5 -mx-[3px] z-20 shrink-0 self-stretch flex items-center justify-center focus:outline-none ${className}`}
    >
      <div
        className={`w-[2px] h-full transition-colors ${
          isDragging ? 'bg-orange-600' : 'bg-transparent group-hover:bg-orange-500/80 group-focus-visible:bg-orange-600'
        }`}
      />
      <div
        className={`absolute top-1/2 -translate-y-1/2 w-3.5 h-8 rounded-full border shadow-sm flex items-center justify-center transition-opacity pointer-events-none ${
          isDragging
            ? 'opacity-100 bg-orange-600 border-orange-600 text-white'
            : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 bg-white border-slate-300 text-slate-500'
        }`}
      >
        <GripVertical className="w-2.5 h-2.5" />
      </div>
    </div>
  );
}
