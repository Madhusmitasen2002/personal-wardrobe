import { useState, useRef, useEffect } from 'react';
import './ImageCropModal.css';

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

export default function ImageCropModal({ imageUrl, fileName = 'garment.png', onApply, onClose }) {
  const stageRef = useRef(null);
  const imgRef = useRef(null);

  // Normalized crop rectangle in percentages (0..100)
  const [crop, setCrop] = useState({ x: 15, y: 10, width: 70, height: 80 });
  const [dragState, setDragState] = useState(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e) => {
      if (!stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dxPct = ((e.clientX - dragState.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - dragState.startY) / rect.height) * 100;

      if (dragState.mode === 'move') {
        const nextX = clamp(dragState.startCrop.x + dxPct, 0, 100 - dragState.startCrop.width);
        const nextY = clamp(dragState.startCrop.y + dyPct, 0, 100 - dragState.startCrop.height);
        setCrop((prev) => ({ ...prev, x: nextX, y: nextY }));
      } else if (dragState.mode === 'resize') {
        const minSize = 12;
        const maxW = 100 - dragState.startCrop.x;
        const maxH = 100 - dragState.startCrop.y;
        const nextW = clamp(dragState.startCrop.width + dxPct, minSize, maxW);
        const nextH = clamp(dragState.startCrop.height + dyPct, minSize, maxH);
        setCrop((prev) => ({ ...prev, width: nextW, height: nextH }));
      }
    };

    const handlePointerUp = () => setDragState(null);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dragState]);

  const startDrag = (mode, e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragState({
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    });
  };

  const applyPreset = (preset) => {
    setCrop(preset);
  };

  const handleConfirmCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    setApplying(true);

    const sx = Math.round((crop.x / 100) * img.naturalWidth);
    const sy = Math.round((crop.y / 100) * img.naturalHeight);
    const sw = Math.max(20, Math.round((crop.width / 100) * img.naturalWidth));
    const sh = Math.max(20, Math.round((crop.height / 100) * img.naturalHeight));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    canvas.toBlob(
      (blob) => {
        setApplying(false);
        if (!blob) return;
        const baseName = fileName.replace(/\.[^.]+$/, '');
        const croppedFile = new File([blob], `${baseName}-cropped.png`, { type: 'image/png' });
        onApply(croppedFile);
      },
      'image/png',
      0.95
    );
  };

  return (
    <div className="crop-modal-overlay" onClick={onClose}>
      <div className="crop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="crop-modal__header">
          <div>
            <h3 className="crop-modal__title">Crop Single Garment</h3>
            <p className="crop-modal__subtitle">
              Drag the frame over just the top, pants, shoes, or full set before AI cutout & tagging.
            </p>
          </div>
          <button type="button" className="crop-modal__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="crop-presets">
          <button
            type="button"
            className="crop-preset-btn"
            onClick={() => applyPreset({ x: 18, y: 12, width: 64, height: 42 })}
          >
            Upper Half
          </button>
          <button
            type="button"
            className="crop-preset-btn"
            onClick={() => applyPreset({ x: 20, y: 46, width: 60, height: 42 })}
          >
            Lower Half
          </button>
          <button
            type="button"
            className="crop-preset-btn"
            onClick={() => applyPreset({ x: 25, y: 74, width: 50, height: 24 })}
          >
            Footwear
          </button>
          <button
            type="button"
            className="crop-preset-btn"
            onClick={() => applyPreset({ x: 12, y: 8, width: 76, height: 84 })}
          >
            Full Outfit
          </button>
        </div>

        <div className="crop-stage-wrap">
          <div className="crop-stage" ref={stageRef}>
            <img ref={imgRef} src={imageUrl} alt="Crop target" className="crop-stage__img" draggable={false} />
            <div
              className="crop-box"
              style={{
                left: `${crop.x}%`,
                top: `${crop.y}%`,
                width: `${crop.width}%`,
                height: `${crop.height}%`,
              }}
              onPointerDown={(e) => startDrag('move', e)}
            >
              <div className="crop-box__label">Drag to move</div>
              <div
                className="crop-box__handle"
                onPointerDown={(e) => startDrag('resize', e)}
                title="Drag to resize"
              />
            </div>
          </div>
        </div>

        <div className="crop-modal__actions">
          <button type="button" className="upload-btn upload-btn--secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="upload-btn upload-btn--primary"
            onClick={handleConfirmCrop}
            disabled={applying}
          >
            {applying ? 'Cropping...' : 'Apply Crop & Re-Analyze'}
          </button>
        </div>
      </div>
    </div>
  );
}
