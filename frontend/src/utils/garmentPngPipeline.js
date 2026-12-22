/**
 * 2D Catalog PNG Formatting & Bounding-Box Crop Pipeline
 * Crops detected garments via normalized [ymin, xmin, ymax, xmax] coordinates
 * and trims/centers transparent cutouts onto a uniform 768x768 2D studio PNG.
 */

export async function cropFileByBox(imageFile, box2d, padFraction = 0.04, suffix = 'piece') {
  if (!Array.isArray(box2d) || box2d.length !== 4) {
    return imageFile;
  }

  const [rawYmin, rawXmin, rawYmax, rawXmax] = box2d.map(Number);
  // Skip cropping if box already covers nearly the whole photo
  if (rawYmin <= 20 && rawXmin <= 20 && rawYmax >= 980 && rawXmax >= 980) {
    return imageFile;
  }

  const img = await loadImage(imageFile);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return imageFile;

  const boxW = Math.max(1, rawXmax - rawXmin);
  const boxH = Math.max(1, rawYmax - rawYmin);
  const padX = boxW * padFraction;
  const padY = boxH * padFraction;

  const xmin = Math.max(0, rawXmin - padX) / 1000;
  const ymin = Math.max(0, rawYmin - padY) / 1000;
  const xmax = Math.min(1000, rawXmax + padX) / 1000;
  const ymax = Math.min(1000, rawYmax + padY) / 1000;

  const sx = Math.round(xmin * w);
  const sy = Math.round(ymin * h);
  const sw = Math.max(24, Math.round((xmax - xmin) * w));
  const sh = Math.max(24, Math.round((ymax - ymin) * h));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) return imageFile;

  const baseName = imageFile.name.replace(/\.[^.]+$/, '');
  return new File([blob], `${baseName}-${suffix}.png`, { type: 'image/png' });
}

export async function formatCatalog2DPng(pngBlobOrFile, canvasSize = 768) {
  const img = await loadImage(pngBlobOrFile);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) return pngBlobOrFile;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  const srcCtx = srcCanvas.getContext('2d');
  srcCtx.drawImage(img, 0, 0, width, height);

  const data = srcCtx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if (data[rowOffset + x * 4 + 3] > 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return pngBlobOrFile;
  }

  const trimW = maxX - minX + 1;
  const trimH = maxY - minY + 1;
  const innerSize = Math.round(canvasSize * 0.84);
  const scale = Math.min(innerSize / trimW, innerSize / trimH);
  const drawW = Math.max(1, Math.round(trimW * scale));
  const drawH = Math.max(1, Math.round(trimH * scale));
  const dx = Math.round((canvasSize - drawW) / 2);
  const dy = Math.round((canvasSize - drawH) / 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = canvasSize;
  outCanvas.height = canvasSize;
  const outCtx = outCanvas.getContext('2d');
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(srcCanvas, minX, minY, trimW, trimH, dx, dy, drawW, drawH);

  const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, 'image/png', 0.95));
  return blob || pngBlobOrFile;
}

function loadImage(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(fileOrBlob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
