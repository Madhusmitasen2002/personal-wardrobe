/**
 * Client-side Garment Photo Clarity Enhancer
 * Applies percentile auto-exposure contrast stretching and a 3x3 unsharp-mask
 * convolution kernel in HTML5 Canvas while preserving alpha transparency.
 */

export async function enhanceImageClarity(imageFile) {
  try {
    const img = await loadImageFromFile(imageFile);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      return { file: imageFile, previewUrl: URL.createObjectURL(imageFile), success: false };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height);
    const src = new Uint8ClampedArray(imgData.data);
    const dst = imgData.data;

    // 1. Compute luminance percentiles (2nd - 98th) over opaque pixels for safe auto-exposure
    const histogram = new Uint32Array(256);
    let opaqueCount = 0;
    for (let i = 0; i < src.length; i += 4) {
      if (src[i + 3] < 20) continue;
      const lum = Math.round(0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]);
      histogram[lum] += 1;
      opaqueCount += 1;
    }

    let lowClip = 0;
    let highClip = 255;
    if (opaqueCount > 0) {
      const lowTarget = opaqueCount * 0.02;
      const highTarget = opaqueCount * 0.98;
      let running = 0;
      for (let v = 0; v < 256; v += 1) {
        running += histogram[v];
        if (running <= lowTarget) lowClip = v;
        if (running <= highTarget) highClip = v;
      }
    }

    const contrastRange = Math.max(40, highClip - lowClip);
    const stretchFactor = Math.min(1.45, 235 / contrastRange);

    // Build contrast-normalized working copy
    const leveled = new Uint8ClampedArray(src.length);
    for (let i = 0; i < src.length; i += 4) {
      if (src[i + 3] < 10) {
        leveled[i] = src[i];
        leveled[i + 1] = src[i + 1];
        leveled[i + 2] = src[i + 2];
        leveled[i + 3] = src[i + 3];
        continue;
      }
      leveled[i] = clampByte((src[i] - lowClip * 0.45) * stretchFactor);
      leveled[i + 1] = clampByte((src[i + 1] - lowClip * 0.45) * stretchFactor);
      leveled[i + 2] = clampByte((src[i + 2] - lowClip * 0.45) * stretchFactor);
      leveled[i + 3] = src[i + 3];
    }

    // 2. 3x3 Unsharp-mask sharpening kernel (skips transparent borders to avoid edge halos)
    const amount = 0.55;
    const rowStride = width * 4;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * rowStride + x * 4;
        const alpha = leveled[idx + 3];

        if (alpha < 220 || x === 0 || x === width - 1 || y === 0 || y === height - 1) {
          dst[idx] = leveled[idx];
          dst[idx + 1] = leveled[idx + 1];
          dst[idx + 2] = leveled[idx + 2];
          dst[idx + 3] = alpha;
          continue;
        }

        const up = idx - rowStride;
        const down = idx + rowStride;
        const left = idx - 4;
        const right = idx + 4;

        // Only sharpen if all 4 neighbors are opaque (prevents jagged cutout borders)
        if (
          leveled[up + 3] < 200 ||
          leveled[down + 3] < 200 ||
          leveled[left + 3] < 200 ||
          leveled[right + 3] < 200
        ) {
          dst[idx] = leveled[idx];
          dst[idx + 1] = leveled[idx + 1];
          dst[idx + 2] = leveled[idx + 2];
          dst[idx + 3] = alpha;
          continue;
        }

        for (let c = 0; c < 3; c += 1) {
          const blur =
            (leveled[idx + c] * 4 +
              leveled[up + c] +
              leveled[down + c] +
              leveled[left + c] +
              leveled[right + c]) /
            8;
          const sharpened = leveled[idx + c] + amount * (leveled[idx + c] - blur);
          dst[idx + c] = clampByte(sharpened);
        }
        dst[idx + 3] = alpha;
      }
    }

    ctx.putImageData(imgData, 0, 0);

    const outType = imageFile.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outType, 0.94));
    if (!blob) {
      return { file: imageFile, previewUrl: URL.createObjectURL(imageFile), success: false };
    }

    const ext = outType === 'image/png' ? 'png' : 'jpg';
    const outName = imageFile.name.replace(/\.[^.]+$/, '') + `-enhanced.${ext}`;
    const enhancedFile = new File([blob], outName, { type: outType });

    return {
      file: enhancedFile,
      previewUrl: URL.createObjectURL(blob),
      success: true,
    };
  } catch (err) {
    console.warn('Clarity enhancement skipped:', err.message);
    return {
      file: imageFile,
      previewUrl: URL.createObjectURL(imageFile),
      success: false,
    };
  }
}

function clampByte(val) {
  return val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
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
