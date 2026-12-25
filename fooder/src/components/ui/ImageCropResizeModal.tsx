import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { Modal } from './Modal';
import { Select } from './Select';

type FitMode = 'cover' | 'contain';
type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';
type BgChoice = 'transparent' | '#ffffff';

const SIZE_PRESETS = [256, 512, 800, 1024] as const;
const MAX_BACKEND_BYTES = 2 * 1024 * 1024;
const PREVIEW_CANVAS_PX = 640; // 2x crisp internal resolution for ~320px display box

export interface ImageCropResizeModalProps {
  file: File | null;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  defaultFitMode?: FitMode;
  defaultBgColor?: BgChoice;
  defaultOutputSize?: number;
  defaultFormat?: OutputFormat;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function extForMime(mime: OutputFormat): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  return 'webp';
}

function defaultFormatForFile(file: File, fallback?: OutputFormat): OutputFormat {
  if (fallback) return fallback;
  if (file.type === 'image/png') return 'image/png';
  if (file.type === 'image/jpeg') return 'image/jpeg';
  return 'image/webp';
}

function getBounds(
  imgW: number,
  imgH: number,
  rotation: number,
  fitMode: FitMode,
  zoom: number
): { maxX: number; maxY: number } {
  const rotated90 = Math.abs(rotation) % 180 !== 0;
  const effW = rotated90 ? imgH : imgW;
  const effH = rotated90 ? imgW : imgH;
  if (!effW || !effH) return { maxX: 0, maxY: 0 };

  const baseScale =
    fitMode === 'contain' ? Math.min(1 / effW, 1 / effH) : Math.max(1 / effW, 1 / effH);
  const drawW = effW * baseScale * zoom;
  const drawH = effH * baseScale * zoom;
  return {
    maxX: Math.max(0, (drawW - 1) / 2),
    maxY: Math.max(0, (drawH - 1) / 2)
  };
}

function drawCropToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  size: number,
  opts: {
    rotation: number;
    fitMode: FitMode;
    zoom: number;
    offsetX: number;
    offsetY: number;
    bgColor: string | null;
  }
) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  if (opts.bgColor) {
    ctx.fillStyle = opts.bgColor;
    ctx.fillRect(0, 0, size, size);
  }

  const rotated90 = Math.abs(opts.rotation) % 180 !== 0;
  const effW = rotated90 ? img.naturalHeight : img.naturalWidth;
  const effH = rotated90 ? img.naturalWidth : img.naturalHeight;
  if (!effW || !effH) return;

  const baseScale =
    opts.fitMode === 'contain' ? Math.min(size / effW, size / effH) : Math.max(size / effW, size / effH);
  const scale = baseScale * opts.zoom;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.translate(size / 2 + opts.offsetX * size, size / 2 + opts.offsetY * size);
  ctx.rotate((opts.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

export function ImageCropResizeModal({
  file,
  title = 'Crop & Resize Image (1:1)',
  subtitle = 'Drag to reposition, zoom to frame, and choose the final square output size.',
  confirmLabel = 'Apply & Use Image',
  defaultFitMode = 'cover',
  defaultBgColor = 'transparent',
  defaultOutputSize = 512,
  defaultFormat,
  onCancel,
  onConfirm
}: ImageCropResizeModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
    boxSize: number;
  } | null>(null);

  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [imgLoadError, setImgLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [fitMode, setFitMode] = useState<FitMode>(defaultFitMode);
  const [bgColor, setBgColor] = useState<BgChoice>(defaultBgColor);
  const [outputSize, setOutputSize] = useState<number>(clamp(defaultOutputSize, 128, 1600));
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState(88);
  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  // Reset state & decode source image whenever a new file is selected
  useEffect(() => {
    if (!file) {
      setImgEl(null);
      setImgLoadError(null);
      setEstimatedBytes(null);
      return;
    }

    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    setFitMode(defaultFitMode);
    setBgColor(defaultBgColor);
    setOutputSize(clamp(defaultOutputSize, 128, 1600));
    setFormat(defaultFormatForFile(file, defaultFormat));
    setQuality(88);
    setImgLoadError(null);
    setEstimatedBytes(null);

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
    };
    img.onerror = () => {
      setImgEl(null);
      setImgLoadError('Could not load this image file. Please try another PNG, JPG, or WEBP image.');
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file, defaultFitMode, defaultBgColor, defaultOutputSize, defaultFormat]);

  const effectiveBg = useMemo(() => {
    if (format === 'image/jpeg') return '#ffffff';
    return bgColor === 'transparent' ? null : bgColor;
  }, [format, bgColor]);

  // Clamp offset cleanly whenever zoom, rotation, or fitMode changes
  useEffect(() => {
    if (!imgEl) return;
    const { maxX, maxY } = getBounds(imgEl.naturalWidth, imgEl.naturalHeight, rotation, fitMode, zoom);
    setOffset((prev) => {
      const nx = clamp(prev.x, -maxX, maxX);
      const ny = clamp(prev.y, -maxY, maxY);
      return nx === prev.x && ny === prev.y ? prev : { x: nx, y: ny };
    });
  }, [imgEl, rotation, fitMode, zoom]);

  // Draw crisp live preview canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !imgEl) return;
    drawCropToCanvas(canvas, imgEl, PREVIEW_CANVAS_PX, {
      rotation,
      fitMode,
      zoom,
      offsetX: offset.x,
      offsetY: offset.y,
      bgColor: effectiveBg
    });
  }, [imgEl, rotation, fitMode, zoom, offset, effectiveBg]);

  // Estimate final file size (debounced offscreen encode)
  useEffect(() => {
    if (!imgEl || !file) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const offscreen = document.createElement('canvas');
      drawCropToCanvas(offscreen, imgEl, clamp(Math.round(outputSize), 128, 1600), {
        rotation,
        fitMode,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
        bgColor: effectiveBg
      });
      offscreen.toBlob(
        (blob) => {
          if (!cancelled && blob) {
            setEstimatedBytes(blob.size);
          }
        },
        format,
        format === 'image/png' ? undefined : quality / 100
      );
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [imgEl, file, outputSize, rotation, fitMode, zoom, offset, effectiveBg, format, quality]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgEl) return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originOffsetX: offset.x,
      originOffsetY: offset.y,
      boxSize: rect.width || 300
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !imgEl) return;
    const dx = (e.clientX - drag.startX) / drag.boxSize;
    const dy = (e.clientY - drag.startY) / drag.boxSize;
    const { maxX, maxY } = getBounds(imgEl.naturalWidth, imgEl.naturalHeight, rotation, fitMode, zoom);
    setOffset({
      x: clamp(drag.originOffsetX + dx, -maxX, maxX),
      y: clamp(drag.originOffsetY + dy, -maxY, maxY)
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !imgEl) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => clamp(Number((z + step).toFixed(2)), 1, 4));
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [imgEl]);

  const handleReset = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    setFitMode(defaultFitMode);
    setBgColor(defaultBgColor);
  }, [defaultFitMode, defaultBgColor]);

  const handleConfirm = async () => {
    if (!imgEl || !file || exporting) return;
    const safeSize = clamp(Math.round(outputSize) || 512, 128, 1600);
    setExporting(true);
    try {
      const offscreen = document.createElement('canvas');
      drawCropToCanvas(offscreen, imgEl, safeSize, {
        rotation,
        fitMode,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
        bgColor: effectiveBg
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        offscreen.toBlob(resolve, format, format === 'image/png' ? undefined : quality / 100)
      );
      if (!blob) {
        setImgLoadError('Failed to encode cropped image. Please try another format or smaller size.');
        return;
      }
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
      const safeName = `${baseName.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48)}-${safeSize}x${safeSize}.${extForMime(format)}`;
      const croppedFile = new File([blob], safeName, {
        type: format,
        lastModified: Date.now()
      });
      onConfirm(croppedFile);
    } finally {
      setExporting(false);
    }
  };

  const isTooLarge = estimatedBytes !== null && estimatedBytes > MAX_BACKEND_BYTES;

  return (
    <Modal
      isOpen={Boolean(file)}
      onClose={onCancel}
      title={title}
      subtitle={subtitle}
      size="lg"
      closeOnBackdropClick={false}
    >
      <div className="space-y-5">
        {imgLoadError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {imgLoadError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left: Interactive 1:1 Cropper Stage */}
          <div className="md:col-span-6 space-y-3">
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              className="relative mx-auto w-full max-w-[320px] aspect-square rounded-2xl overflow-hidden border-2 border-orange-500/80 shadow-inner select-none touch-none cursor-grab active:cursor-grabbing"
              style={{
                backgroundImage:
                  'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%)',
                backgroundSize: '18px 18px'
              }}
              aria-label="1:1 image crop preview. Drag to reposition or scroll to zoom."
            >
              <canvas
                ref={previewCanvasRef}
                className="w-full h-full block pointer-events-none"
              />

              {/* Rule of thirds alignment overlay */}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.5)]" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.5)]" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.5)]" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/45 shadow-[0_0_1px_rgba(0,0,0,0.5)]" />
              </div>

              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-bold tracking-wide inline-flex items-center gap-1 pointer-events-none">
                <Crop className="w-3 h-3" /> 1:1
              </span>
            </div>

            {/* Source vs Output pill readout */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600">
              {imgEl && (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 tabular-nums">
                  Source: {imgEl.naturalWidth}×{imgEl.naturalHeight} · {file ? formatBytes(file.size) : ''}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full border font-semibold tabular-nums ${
                  isTooLarge
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                Output: {clamp(Math.round(outputSize) || 512, 128, 1600)}×
                {clamp(Math.round(outputSize) || 512, 128, 1600)}
                {estimatedBytes !== null ? ` · ~${formatBytes(estimatedBytes)}` : ''}
              </span>
            </div>
          </div>

          {/* Right: Framing & Resize Controls */}
          <div className="md:col-span-6 space-y-4">
            {/* Fit / Rotate / Reset */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Frame Mode & Transform</div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-100 border border-slate-200 p-0.5">
                  <button
                    type="button"
                    onClick={() => setFitMode('cover')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      fitMode === 'cover'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Maximize2 className="w-3.5 h-3.5" /> Fill
                  </button>
                  <button
                    type="button"
                    onClick={() => setFitMode('contain')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      fitMode === 'contain'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Minimize2 className="w-3.5 h-3.5" /> Fit
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  title="Rotate 90° clockwise"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  title="Reset crop and zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </div>

            {/* Zoom slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Zoom</span>
                <span className="font-mono text-slate-500 tabular-nums">{zoom.toFixed(2)}×</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => clamp(Number((z - 0.15).toFixed(2)), 1, 4))}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-orange-600 cursor-pointer"
                  aria-label="Zoom level"
                />
                <button
                  type="button"
                  onClick={() => setZoom((z) => clamp(Number((z + 0.15).toFixed(2)), 1, 4))}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Resizer (output square size) */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Resize Output (1:1 px)</span>
                <div className="flex items-center gap-1 text-xs">
                  <input
                    type="number"
                    min={128}
                    max={1600}
                    step={16}
                    value={outputSize}
                    onChange={(e) => setOutputSize(Number(e.target.value) || 512)}
                    onBlur={() => setOutputSize((s) => clamp(Math.round(s) || 512, 128, 1600))}
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs font-mono text-right tabular-nums"
                    aria-label="Square output size in pixels"
                  />
                  <span className="text-slate-500 font-medium">px</span>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SIZE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setOutputSize(preset)}
                    className={`py-1 rounded-lg border text-[11px] font-semibold tabular-nums transition-colors ${
                      outputSize === preset
                        ? 'bg-orange-600 border-orange-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={128}
                max={1600}
                step={16}
                value={clamp(outputSize || 512, 128, 1600)}
                onChange={(e) => setOutputSize(Number(e.target.value))}
                className="w-full accent-orange-600 cursor-pointer"
                aria-label="Output resolution slider"
              />
            </div>

            {/* Format, Quality & Background */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Format</label>
                <Select
                  size="sm"
                  value={format}
                  onChange={(val) => setFormat(val as OutputFormat)}
                  ariaLabel="Output Format"
                  options={[
                    { value: 'image/webp', label: 'WebP (Smallest)' },
                    { value: 'image/jpeg', label: 'JPEG (White BG)' },
                    { value: 'image/png', label: 'PNG (Sharp / Logo)' }
                  ]}
                />
              </div>

              {format !== 'image/png' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Quality</span>
                    <span className="font-mono text-slate-500 tabular-nums">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={100}
                    step={2}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full accent-orange-600 cursor-pointer mt-2"
                    aria-label="Output quality"
                  />
                </div>
              )}

              {format !== 'image/jpeg' && (
                <div className={`space-y-1 ${format === 'image/webp' ? 'col-span-2' : ''}`}>
                  <span className="block text-xs font-semibold text-slate-700">Background</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBgColor('transparent')}
                      className={`flex-1 py-1.5 rounded-lg border text-[11px] font-semibold ${
                        bgColor === 'transparent'
                          ? 'bg-orange-50 border-orange-500 text-orange-700'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      Transparent
                    </button>
                    <button
                      type="button"
                      onClick={() => setBgColor('#ffffff')}
                      className={`flex-1 py-1.5 rounded-lg border text-[11px] font-semibold ${
                        bgColor === '#ffffff'
                          ? 'bg-orange-50 border-orange-500 text-orange-700'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      White
                    </button>
                  </div>
                </div>
              )}
            </div>

            {isTooLarge && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                Output exceeds the 2 MB upload limit. Switch to WebP/JPEG or reduce pixel size / quality.
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={exporting}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!imgEl || exporting || isTooLarge}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
          >
            <Check className="w-4 h-4" />
            {exporting ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
