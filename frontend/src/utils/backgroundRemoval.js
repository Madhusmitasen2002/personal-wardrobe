import { formatCatalog2DPng } from './garmentPngPipeline';

/**
 * High-precision client-side garment background removal utility.
 * Uses @imgly/background-removal (isnet_fp16) with crop upscaling,
 * alpha speckle cleanup, and centered 768x768 2D catalog PNG formatting.
 */

export async function removeBackgroundFromFile(imageFile, onProgress = () => {}) {
  try {
    onProgress('Loading AI cutout model...');
    const bgModule = await import('@imgly/background-removal');
    const removeBackground = bgModule.removeBackground || bgModule.default;

    if (typeof removeBackground !== 'function') {
      throw new Error('Background removal module did not export removeBackground');
    }

    // Upscale tiny cropped pieces cleanly before segmentation so edges & fabric stay solid
    const preparedBlob = await prepareImageForSegmentation(imageFile);

    onProgress('Removing background clutter...');
    const rawMaskBlob = await removeBackground(preparedBlob, {
      model: 'isnet_fp16',
      output: {
        format: 'image/png',
        quality: 0.92,
      },
      progress: (key, current, total) => {
        if (total > 0) {
          const pct = Math.round((current / total) * 100);
          onProgress(`Isolating garment (${pct}%)...`);
        }
      },
    });

    const cleanedBlob = await cleanupAlphaSpeckles(rawMaskBlob);
    const formattedBlob = await formatCatalog2DPng(cleanedBlob, 768);
    const cleanFile = new File(
      [formattedBlob],
      imageFile.name.replace(/\.[^.]+$/, '') + '-2d.png',
      { type: 'image/png' }
    );

    return {
      file: cleanFile,
      previewUrl: URL.createObjectURL(formattedBlob),
      success: true,
    };
  } catch (err) {
    console.warn('AI background removal unavailable for this image:', err);
    return {
      file: imageFile,
      previewUrl: URL.createObjectURL(imageFile),
      success: false,
      error: err.message,
    };
  }
}

async function prepareImageForSegmentation(imageFile) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(imageFile);
    img.src = url;

    img.onload = () => {
      URL.revokeObjectURL(url);
      const minDim = Math.min(img.naturalWidth, img.naturalHeight);
      const maxDim = Math.max(img.naturalWidth, img.naturalHeight);

      // Upscale tight crops (< 640px) smoothly so IS-Net has enough pixel resolution
      if (minDim > 0 && minDim < 640 && maxDim < 1200) {
        const scale = Math.min(2.5, 720 / minDim);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => resolve(blob || imageFile), 'image/png', 0.95);
        return;
      }

      resolve(imageFile);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(imageFile);
    };
  });
}

async function cleanupAlphaSpeckles(pngBlob) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(pngBlob);
    img.src = url;

    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      let solidPixels = 0;
      const totalPixels = canvas.width * canvas.height;

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 50) {
          data[i + 3] = 0;
        } else if (a > 205) {
          data[i + 3] = 255;
          solidPixels += 1;
        } else {
          // Soft anti-aliased edge
          solidPixels += 0.5;
        }
      }

      const ratio = totalPixels > 0 ? solidPixels / totalPixels : 0;
      // Reject severely corrupted / nearly empty cutouts
      if (ratio < 0.04) {
        return reject(new Error('Cutout left too few foreground pixels'));
      }

      ctx.putImageData(imgData, 0, 0);
      canvas.toBlob(
        (out) => (out ? resolve(out) : reject(new Error('Canvas encode failed'))),
        'image/png',
        0.95
      );
    };

    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
  });
}
