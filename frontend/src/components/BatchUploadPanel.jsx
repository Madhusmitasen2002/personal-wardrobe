import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import LoadingSpinner from './LoadingSpinner';
import ImageCropModal from './ImageCropModal';
import { removeBackgroundFromFile } from '../utils/backgroundRemoval';
import { enhanceImageClarity } from '../utils/imageEnhancer';
import { cropFileByBox } from '../utils/garmentPngPipeline';

const CATEGORY_OPTIONS = [
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
  { key: 'one_piece', label: 'Salwar / Co-ord / Dress' },
  { key: 'layer', label: 'Layer / Jacket' },
  { key: 'shoe', label: 'Footwear' },
  { key: 'accessory', label: 'Accessory' },
];

let draftCounter = 0;
const nextId = () => `draft_${Date.now()}_${++draftCounter}`;

export default function BatchUploadPanel() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [drafts, setDrafts] = useState([]);
  const [autoSplit, setAutoSplit] = useState(true);
  const [autoCutout, setAutoCutout] = useState(true);
  const [dragActive, setDragActive] = useState(false);
  const [queueBusy, setQueueBusy] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [saveProgress, setSaveProgress] = useState('');
  const [cropTargetId, setCropTargetId] = useState(null);
  const [error, setError] = useState('');

  const updateDraft = (id, patch) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const processSinglePieceVisuals = async (draftId, rawPieceFile, doCutout) => {
    let workingFile = rawPieceFile;
    let cutoutUrl = null;
    let cutoutWorked = false;

    if (doCutout) {
      updateDraft(draftId, { statusText: 'Creating 2D PNG cutout...' });
      const bgRes = await removeBackgroundFromFile(rawPieceFile, (status) => {
        updateDraft(draftId, { statusText: status });
      });
      if (bgRes && bgRes.success) {
        cutoutUrl = bgRes.previewUrl;
        workingFile = bgRes.file;
        cutoutWorked = true;
      }
    }

    updateDraft(draftId, { statusText: 'Enhancing clarity...' });
    const enhanced = await enhanceImageClarity(workingFile);
    const finalFile = enhanced?.success ? enhanced.file : workingFile;
    const displayUrl = enhanced?.success
      ? enhanced.previewUrl
      : cutoutUrl || URL.createObjectURL(rawPieceFile);

    updateDraft(draftId, {
      status: 'ready',
      statusText: cutoutWorked ? '2D PNG ready' : 'Ready',
      cutoutFile: cutoutWorked ? finalFile : null,
      cutoutUrl: cutoutWorked ? displayUrl : null,
      enhancedRawFile: !cutoutWorked ? finalFile : null,
      enhancedRawUrl: !cutoutWorked ? displayUrl : null,
      useCutout: cutoutWorked,
    });
  };

  const handleFilesSelected = async (fileList) => {
    const validFiles = Array.from(fileList || []).filter(
      (f) => f.type.startsWith('image/') && f.size <= 15 * 1024 * 1024
    );

    if (validFiles.length === 0) {
      setError('Please select image files (PNG/JPG under 15MB each).');
      return;
    }

    setError('');
    setQueueBusy(true);

    const pendingPieces = [];

    for (const file of validFiles) {
      const sourceUrl = URL.createObjectURL(file);
      const cleanHint = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

      try {
        let detectedPieces = [];
        if (autoSplit) {
          const fd = new FormData();
          fd.append('image', file);
          fd.append('hintName', cleanHint);
          const res = await api.post('/wardrobe/analyze-multi', fd);
          detectedPieces = Array.isArray(res.data?.data) ? res.data.data : [];
        } else {
          const fd = new FormData();
          fd.append('image', file);
          fd.append('hintName', cleanHint);
          const res = await api.post('/wardrobe/analyze', fd);
          if (res.data?.data) {
            detectedPieces = [{ ...res.data.data, box_2d: [0, 0, 1000, 1000] }];
          }
        }

        if (detectedPieces.length === 0) {
          detectedPieces = [
            {
              name: cleanHint || 'Wardrobe Piece',
              category: 'top',
              subcategory: 'general',
              length: 'regular',
              layerType: 'base',
              fabric: 'cotton',
              formality: 5,
              color: { name: 'Neutral', hex: '#64748b', temperature: 'neutral' },
              season: ['all_season'],
              tags: [],
              box_2d: [0, 0, 1000, 1000],
            },
          ];
        }

        for (let idx = 0; idx < detectedPieces.length; idx += 1) {
          const piece = detectedPieces[idx];
          const croppedFile = await cropFileByBox(
            file,
            piece.box_2d,
            0.04,
            `${piece.category || 'item'}-${idx + 1}`
          );
          const rawUrl = URL.createObjectURL(croppedFile);
          const id = nextId();

          const draft = {
            id,
            sourceFile: file,
            sourceUrl,
            rawPieceFile: croppedFile,
            rawPreviewUrl: rawUrl,
            cutoutFile: null,
            cutoutUrl: null,
            enhancedRawFile: null,
            enhancedRawUrl: null,
            useCutout: false,
            status: 'processing',
            statusText: 'Queued for 2D cutout...',
            errorMsg: '',
            name: piece.name || cleanHint || 'Garment Piece',
            category: piece.category || 'top',
            subcategory: piece.subcategory || 'general',
            length: piece.length || 'regular',
            layerType: piece.layerType || 'base',
            fabric: piece.fabric || 'cotton',
            formality: piece.formality || 5,
            color: piece.color || { name: 'Neutral', hex: '#64748b', temperature: 'neutral' },
            season: Array.isArray(piece.season) && piece.season.length ? piece.season : ['all_season'],
            tags: Array.isArray(piece.tags) ? piece.tags : [],
          };

          pendingPieces.push(draft);
          setDrafts((prev) => [...prev, draft]);
        }
      } catch (err) {
        console.warn('Batch detect fallback:', err.message);
        const id = nextId();
        const fallbackDraft = {
          id,
          sourceFile: file,
          sourceUrl,
          rawPieceFile: file,
          rawPreviewUrl: sourceUrl,
          cutoutFile: null,
          cutoutUrl: null,
          enhancedRawFile: null,
          enhancedRawUrl: null,
          useCutout: false,
          status: 'processing',
          statusText: 'Preparing image...',
          errorMsg: '',
          name: cleanHint || 'Wardrobe Piece',
          category: 'top',
          subcategory: 'general',
          length: 'regular',
          layerType: 'base',
          fabric: 'cotton',
          formality: 5,
          color: { name: 'Neutral', hex: '#64748b', temperature: 'neutral' },
          season: ['all_season'],
          tags: [],
        };
        pendingPieces.push(fallbackDraft);
        setDrafts((prev) => [...prev, fallbackDraft]);
      }
    }

    // Sequentially process IS-Net 2D PNG cutouts so mobile/browser memory stays stable
    for (const draft of pendingPieces) {
      await processSinglePieceVisuals(draft.id, draft.rawPieceFile, autoCutout);
    }

    setQueueBusy(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleManualCropApply = async (croppedFile) => {
    const targetId = cropTargetId;
    setCropTargetId(null);
    if (!targetId) return;

    const targetDraft = drafts.find((d) => d.id === targetId);
    const rawUrl = URL.createObjectURL(croppedFile);
    updateDraft(targetId, {
      rawPieceFile: croppedFile,
      rawPreviewUrl: rawUrl,
      cutoutFile: null,
      cutoutUrl: null,
      useCutout: false,
      status: 'processing',
      statusText: 'Re-tagging cropped piece...',
    });

    try {
      const fd = new FormData();
      fd.append('image', croppedFile);
      if (targetDraft?.category) {
        fd.append('targetCategory', targetDraft.category);
      }
      const res = await api.post('/wardrobe/analyze', fd);
      const data = res.data?.data;
      if (data) {
        updateDraft(targetId, {
          name: data.name || targetDraft?.name,
          category: data.category || targetDraft?.category,
          subcategory: data.subcategory || 'general',
          length: data.length || 'regular',
          layerType: data.layerType || 'base',
          fabric: data.fabric || 'cotton',
          formality: data.formality || 5,
          color: data.color || targetDraft?.color,
          season: data.season || ['all_season'],
          tags: data.tags || [],
        });
      }
    } catch {
      // keep existing metadata if re-tag fails
    }

    await processSinglePieceVisuals(targetId, croppedFile, autoCutout);
  };

  const handleRemoveDraft = (id) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const handleSaveAllReady = async () => {
    const readyList = drafts.filter((d) => d.status === 'ready');
    if (readyList.length === 0) return;

    setSavingAll(true);
    setError('');
    let savedCount = 0;

    for (let i = 0; i < readyList.length; i += 1) {
      const item = readyList[i];
      setSaveProgress(`Saving ${i + 1} of ${readyList.length}...`);
      updateDraft(item.id, { status: 'saving', statusText: 'Uploading...' });

      const fileToSend =
        item.useCutout && item.cutoutFile
          ? item.cutoutFile
          : item.enhancedRawFile || item.rawPieceFile;

      try {
        const fd = new FormData();
        fd.append('image', fileToSend);
        fd.append('name', (item.name || 'Wardrobe Piece').trim());
        fd.append('category', item.category || 'top');
        fd.append('subcategory', item.subcategory || 'general');
        fd.append('length', item.length || 'regular');
        fd.append('layerType', item.layerType || 'base');
        fd.append('fabric', item.fabric || 'cotton');
        fd.append('formality', String(item.formality || 5));
        fd.append('season', JSON.stringify(item.season || ['all_season']));
        fd.append('tags', JSON.stringify(item.tags || []));
        fd.append('color', JSON.stringify(item.color || { name: 'Neutral', hex: '#64748b', temperature: 'neutral' }));

        await api.post('/wardrobe/upload', fd);
        savedCount += 1;
        updateDraft(item.id, { status: 'saved', statusText: 'Saved to wardrobe' });
      } catch (err) {
        updateDraft(item.id, {
          status: 'ready',
          errorMsg: err.response?.data?.message || 'Upload failed',
        });
      }
    }

    setSaveProgress(savedCount > 0 ? `Added ${savedCount} garment(s) to wardrobe.` : '');
    setSavingAll(false);
  };

  const readyCount = drafts.filter((d) => d.status === 'ready').length;
  const savedCount = drafts.filter((d) => d.status === 'saved').length;
  const cropTarget = drafts.find((d) => d.id === cropTargetId);

  return (
    <div className="batch-upload">
      {error && (
        <div className="auth-card__error animate-fade-in" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Options */}
      <div className="upload-ai-badge-row" style={{ marginBottom: 16 }}>
        <label className="upload-ai-toggle">
          <input
            type="checkbox"
            checked={autoSplit}
            onChange={(e) => setAutoSplit(e.target.checked)}
          />
          <span className="upload-ai-toggle__slider" />
          <span className="upload-ai-toggle__label">
            <strong>Auto-Split Full Outfits</strong>
          </span>
        </label>
        <label className="upload-ai-toggle">
          <input
            type="checkbox"
            checked={autoCutout}
            onChange={(e) => setAutoCutout(e.target.checked)}
          />
          <span className="upload-ai-toggle__slider" />
          <span className="upload-ai-toggle__label">
            <strong>Centered 2D Studio PNGs</strong>
          </span>
        </label>
        <span className="upload-ai-hint">Extracts separate items & builds uniform 768px PNGs</span>
      </div>

      {/* Multi-file Drop Zone */}
      <div
        className={`upload-dropzone ${dragActive ? 'upload-dropzone--active' : ''}`}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFilesSelected(e.dataTransfer.files);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onClick={() => fileInputRef.current?.click()}
      >
        <div className="upload-dropzone__placeholder">
          <p className="upload-dropzone__text">
            {queueBusy ? 'Detecting garments & building 2D PNGs...' : 'Select or drop multiple outfit / garment photos'}
          </p>
          <p className="upload-dropzone__hint">
            Upload 2–10 photos at once. Full-body shots automatically split into separate top, bottom, and shoe cards.
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          onChange={(e) => handleFilesSelected(e.target.files)}
          className="upload-dropzone__input"
        />
      </div>

      {/* Detected Cards Grid */}
      {drafts.length > 0 && (
        <div className="batch-grid">
          {drafts.map((item) => {
            const imgSrc =
              item.useCutout && item.cutoutUrl
                ? item.cutoutUrl
                : item.enhancedRawUrl || item.rawPreviewUrl;

            return (
              <div key={item.id} className={`batch-card batch-card--${item.status}`}>
                <div
                  className={`batch-card__img-wrap ${
                    item.useCutout && item.cutoutUrl ? 'upload-preview-container--transparent' : ''
                  }`}
                >
                  <img src={imgSrc} alt={item.name} className="batch-card__img" />

                  {item.status === 'processing' && (
                    <div className="batch-card__overlay">
                      <LoadingSpinner size={22} />
                      <span>{item.statusText}</span>
                    </div>
                  )}

                  {item.status !== 'saved' && (
                    <div className="batch-card__top-actions">
                      <button
                        type="button"
                        className="upload-dropzone__tool-btn"
                        onClick={() => setCropTargetId(item.id)}
                      >
                        ✂ Crop
                      </button>
                      <button
                        type="button"
                        className="upload-dropzone__tool-btn"
                        onClick={() => handleRemoveDraft(item.id)}
                        aria-label="Remove piece"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  {item.cutoutUrl && item.status !== 'saved' && (
                    <div className="batch-card__toggle-pill">
                      <button
                        type="button"
                        className={`upload-switcher-btn ${item.useCutout ? 'upload-switcher-btn--active' : ''}`}
                        onClick={() => updateDraft(item.id, { useCutout: true })}
                      >
                        2D PNG
                      </button>
                      <button
                        type="button"
                        className={`upload-switcher-btn ${!item.useCutout ? 'upload-switcher-btn--active' : ''}`}
                        onClick={() => updateDraft(item.id, { useCutout: false })}
                      >
                        Original
                      </button>
                    </div>
                  )}
                </div>

                <div className="batch-card__fields">
                  <input
                    type="text"
                    value={item.name}
                    disabled={item.status === 'saved'}
                    onChange={(e) => updateDraft(item.id, { name: e.target.value })}
                    className="form-field__input"
                    placeholder="Garment title"
                  />
                  <div className="batch-card__meta-row">
                    <select
                      value={item.category}
                      disabled={item.status === 'saved'}
                      onChange={(e) => updateDraft(item.id, { category: e.target.value })}
                      className="form-field__input form-field__select"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <span className="batch-card__status-tag">
                      {item.status === 'saved' ? '✓ Saved' : item.statusText}
                    </span>
                  </div>
                  {item.errorMsg && <span className="batch-card__error">{item.errorMsg}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Batch Footer Actions */}
      {drafts.length > 0 && (
        <div className="batch-footer">
          {saveProgress && <span className="batch-footer__msg">{saveProgress}</span>}
          <div className="batch-footer__actions">
            {readyCount > 0 && (
              <button
                type="button"
                className="upload-btn upload-btn--primary"
                onClick={handleSaveAllReady}
                disabled={savingAll || queueBusy}
              >
                {savingAll ? saveProgress || 'Saving...' : `Save All Ready (${readyCount})`}
              </button>
            )}
            {savedCount > 0 && (
              <>
                <button
                  type="button"
                  className="upload-btn upload-btn--secondary"
                  onClick={() => navigate('/wardrobe')}
                >
                  View Wardrobe
                </button>
                <button
                  type="button"
                  className="upload-btn upload-btn--secondary"
                  onClick={() => navigate('/studio')}
                >
                  Style in Studio
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {cropTarget && (
        <ImageCropModal
          imageUrl={cropTarget.sourceUrl}
          fileName={cropTarget.sourceFile?.name}
          onApply={handleManualCropApply}
          onClose={() => setCropTargetId(null)}
        />
      )}
    </div>
  );
}
