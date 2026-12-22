import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import LoadingSpinner from '../components/LoadingSpinner';
import ImageCropModal from '../components/ImageCropModal';
import BatchUploadPanel from '../components/BatchUploadPanel';
import { removeBackgroundFromFile } from '../utils/backgroundRemoval';
import { enhanceImageClarity } from '../utils/imageEnhancer';
import './UploadPage.css';

const CATEGORIES = [
  { key: 'top', label: 'Top', icon: '👕' },
  { key: 'bottom', label: 'Bottom', icon: '👖' },
  { key: 'one_piece', label: 'Salwar / Co-ord / Dress', icon: '👗' },
  { key: 'layer', label: 'Layer / Jacket', icon: '🧥' },
  { key: 'shoe', label: 'Footwear', icon: '👟' },
  { key: 'accessory', label: 'Accessory', icon: '👜' },
];

const FABRICS = [
  'cotton',
  'linen',
  'wool',
  'cashmere',
  'silk',
  'denim',
  'leather',
  'knit',
  'polyester',
  'blend',
  'other',
];

const ALL_LENGTH_OPTIONS = {
  cropped: { key: 'cropped', label: 'Cropped' },
  waist: { key: 'waist', label: 'Waist Length' },
  hip: { key: 'hip', label: 'Hip Length' },
  regular: { key: 'regular', label: 'Regular' },
  knee: { key: 'knee', label: 'Knee Length' },
  midi: { key: 'midi', label: 'Midi' },
  maxi: { key: 'maxi', label: 'Maxi / Full' },
  ankle: { key: 'ankle', label: 'Ankle Length' },
  unspecified: { key: 'unspecified', label: 'Standard' },
};

const ALL_LAYER_OPTIONS = {
  base: { key: 'base', label: 'Base Layer (Shirts, Tees, Kurtis)' },
  mid: { key: 'mid', label: 'Mid Layer (Cardigans, Sweaters)' },
  outer: { key: 'outer', label: 'Outer Layer (Blazers, Coats, Dupattas)' },
  unspecified: { key: 'unspecified', label: 'Standard' },
};

const CATEGORY_FIELD_CONFIG = {
  top: {
    lengths: ['cropped', 'waist', 'hip', 'regular'],
    defaultLength: 'regular',
    layers: ['base', 'mid', 'unspecified'],
    defaultLayer: 'base',
    titlePlaceholder: 'e.g. Black Fitted Long-Sleeve Top',
    subtypePlaceholder: 'e.g. t-shirt, shirt, blouse, kurti',
  },
  bottom: {
    lengths: ['cropped', 'knee', 'midi', 'ankle', 'regular'],
    defaultLength: 'regular',
    layers: [],
    defaultLayer: 'unspecified',
    titlePlaceholder: 'e.g. High-Waist Straight Blue Jeans',
    subtypePlaceholder: 'e.g. jeans, trousers, palazzo, skirt',
  },
  one_piece: {
    lengths: ['knee', 'midi', 'maxi', 'ankle', 'regular'],
    defaultLength: 'ankle',
    layers: [],
    defaultLayer: 'unspecified',
    titlePlaceholder: 'e.g. Ivory Embroidered Salwar Suit',
    subtypePlaceholder: 'e.g. salwar_suit, kurta_set, coord_set, dress',
  },
  layer: {
    lengths: ['cropped', 'waist', 'hip', 'knee', 'midi', 'regular'],
    defaultLength: 'hip',
    layers: ['mid', 'outer'],
    defaultLayer: 'outer',
    titlePlaceholder: 'e.g. Camel Double-Breasted Wool Trench',
    subtypePlaceholder: 'e.g. blazer, coat, jacket, cardigan, dupatta',
  },
  shoe: {
    lengths: [],
    defaultLength: 'unspecified',
    layers: [],
    defaultLayer: 'unspecified',
    titlePlaceholder: 'e.g. White Leather Sneakers',
    subtypePlaceholder: 'e.g. sneakers, boots, loafers, heels, juttis',
  },
  accessory: {
    lengths: [],
    defaultLength: 'unspecified',
    layers: [],
    defaultLayer: 'unspecified',
    titlePlaceholder: 'e.g. Tan Structured Crossbody Bag',
    subtypePlaceholder: 'e.g. bag, belt, scarf, jewelry',
  },
};

const SEASONS = ['spring', 'summer', 'fall', 'winter', 'all_season'];

export default function UploadPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const analysisSeqRef = useRef(0);

  const [uploadMode, setUploadMode] = useState('single'); // 'single' | 'batch'
  const [sourceFile, setSourceFile] = useState(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState(null);
  const [rawFile, setRawFile] = useState(null);
  const [isCropped, setIsCropped] = useState(false);
  const [isCropOpen, setIsCropOpen] = useState(false);

  const [cutoutFile, setCutoutFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [cutoutPreview, setCutoutPreview] = useState(null);
  const [useCutout, setUseCutout] = useState(true);

  // Image clarity enhancement state (sharpen + auto-exposure)
  const [enhanceClarity, setEnhanceClarity] = useState(true);
  const [enhancedFile, setEnhancedFile] = useState(null);
  const [enhancedPreview, setEnhancedPreview] = useState(null);

  // Background removal state
  const [autoRemoveBg, setAutoRemoveBg] = useState(true);
  const [processingBg, setProcessingBg] = useState(false);
  const [bgStatusText, setBgStatusText] = useState('');
  const [bgNotice, setBgNotice] = useState('');

  // AI Vision Auto-Tagging state
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiTagNotice, setAiTagNotice] = useState('');

  // Garment Metadata Form
  const [name, setName] = useState('');
  const [category, setCategory] = useState('top');
  const [subcategory, setSubcategory] = useState('');
  const [length, setLength] = useState('regular');
  const [layerType, setLayerType] = useState('base');
  const [fabric, setFabric] = useState('cotton');
  const [formality, setFormality] = useState(5);
  const [colorName, setColorName] = useState('Neutral');
  const [colorHex, setColorHex] = useState('#64748b');
  const [colorTemp, setColorTemp] = useState('neutral');
  const [selectedSeasons, setSelectedSeasons] = useState(['all_season']);
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');

  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [success, setSuccess] = useState(false);

  const activeFieldConfig = CATEGORY_FIELD_CONFIG[category] || CATEGORY_FIELD_CONFIG.top;

  // Apply fast canvas sharpening & auto-exposure whenever base/cutout photo or toggle changes
  useEffect(() => {
    const baseFile = useCutout && cutoutFile ? cutoutFile : rawFile;
    if (!enhanceClarity || !baseFile || processingBg) {
      return;
    }

    let cancelled = false;
    enhanceImageClarity(baseFile).then((res) => {
      if (cancelled || !res?.success) return;
      setEnhancedFile(res.file);
      setEnhancedPreview(res.previewUrl);
    });

    return () => {
      cancelled = true;
    };
  }, [rawFile, cutoutFile, useCutout, enhanceClarity, processingBg]);

  const runProcessingPipeline = async (fileToProcess, targetCategoryHint = '') => {
    const cleanFileName = fileToProcess.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
    if (!targetCategoryHint) {
      setName(cleanFileName);
    }

    // 1. Gemini Vision Auto-Tagging
    triggerAiAnalysis(fileToProcess, cleanFileName, targetCategoryHint);

    // 2. Client-side AI Cutout if enabled
    if (autoRemoveBg) {
      setProcessingBg(true);
      setBgStatusText('AI isolating garment...');
      setBgNotice('');

      try {
        const result = await removeBackgroundFromFile(fileToProcess, (status) => {
          setBgStatusText(status);
        });

        if (result && result.success) {
          setCutoutPreview(result.previewUrl);
          setCutoutFile(result.file);
          setUseCutout(true);
        } else {
          setCutoutPreview(null);
          setCutoutFile(null);
          setUseCutout(false);
          setBgNotice('Clean cutout unavailable for this image; using photo as-is.');
        }
      } catch (err) {
        console.warn('Background removal error:', err);
        setUseCutout(false);
        setBgNotice('Clean cutout unavailable for this image; using photo as-is.');
      } finally {
        setProcessingBg(false);
        setBgStatusText('');
      }
    }
  };

  const processFile = async (f) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      setError('Please select an image file');
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      setError('Image must be under 15MB');
      return;
    }

    const originalUrl = URL.createObjectURL(f);
    setSourceFile(f);
    setSourcePreviewUrl(originalUrl);
    setRawFile(f);
    setIsCropped(false);
    setPreview(originalUrl);
    setCutoutPreview(null);
    setCutoutFile(null);
    setBgNotice('');
    setError('');

    await runProcessingPipeline(f, '');
  };

  const handleApplyCrop = async (croppedFile) => {
    setIsCropOpen(false);
    const croppedUrl = URL.createObjectURL(croppedFile);
    setRawFile(croppedFile);
    setIsCropped(true);
    setPreview(croppedUrl);
    setCutoutPreview(null);
    setCutoutFile(null);
    setEnhancedFile(null);
    setEnhancedPreview(null);
    setBgNotice('');
    setError('');
    setName('');
    setSubcategory('');
    setTags([]);

    await runProcessingPipeline(croppedFile, '');
  };

  const handleResetToFullPhoto = async () => {
    if (!sourceFile || !sourcePreviewUrl) return;
    setRawFile(sourceFile);
    setIsCropped(false);
    setPreview(sourcePreviewUrl);
    setCutoutPreview(null);
    setCutoutFile(null);
    setEnhancedFile(null);
    setEnhancedPreview(null);
    setBgNotice('');
    setName('');
    setSubcategory('');
    setTags([]);

    await runProcessingPipeline(sourceFile, '');
  };

  const triggerAiAnalysis = async (file, hintName, targetCategoryHint = '') => {
    const reqId = ++analysisSeqRef.current;
    setAnalyzingAi(true);
    setAiTagNotice(
      targetCategoryHint
        ? `Analyzing ${targetCategoryHint.replace('_', ' ')} details...`
        : 'Analyzing garment details...'
    );

    try {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('hintName', hintName || '');
      if (targetCategoryHint) {
        formData.append('targetCategory', targetCategoryHint);
      }

      const res = await api.post('/wardrobe/analyze', formData);
      if (reqId !== analysisSeqRef.current) return;

      const data = res.data.data;
      if (data) {
        const nextCat =
          targetCategoryHint ||
          (CATEGORY_FIELD_CONFIG[data.category] ? data.category : 'top');
        const nextConfig = CATEGORY_FIELD_CONFIG[nextCat] || CATEGORY_FIELD_CONFIG.top;

        setCategory(nextCat);
        if (data.name) setName(data.name);
        if (data.subcategory) setSubcategory(data.subcategory);
        setLength(
          nextConfig.lengths.includes(data.length) ? data.length : nextConfig.defaultLength
        );
        setLayerType(
          nextConfig.layers.includes(data.layerType) ? data.layerType : nextConfig.defaultLayer
        );
        if (data.fabric) setFabric(data.fabric);
        if (data.formality) setFormality(data.formality);
        if (data.color?.name) setColorName(data.color.name);
        if (data.color?.hex) setColorHex(data.color.hex);
        if (data.color?.temperature) setColorTemp(data.color.temperature);
        if (Array.isArray(data.season) && data.season.length > 0) setSelectedSeasons(data.season);
        if (Array.isArray(data.tags)) setTags(data.tags);

        setAiTagNotice(
          'Attributes suggested. If your photo shows a full outfit, use Crop Photo above to isolate one piece.'
        );
      }
    } catch (err) {
      if (reqId !== analysisSeqRef.current) return;
      console.warn('AI analysis fallback:', err.message);
      setAiTagNotice('Could not auto-detect details. Fill or edit the fields below.');
    } finally {
      if (reqId === analysisSeqRef.current) {
        setAnalyzingAi(false);
      }
    }
  };

  const handleCategorySelect = (catKey) => {
    const nextConfig = CATEGORY_FIELD_CONFIG[catKey] || CATEGORY_FIELD_CONFIG.top;
    const isChangingCategory = catKey !== category;

    setCategory(catKey);
    if (!nextConfig.lengths.includes(length)) {
      setLength(nextConfig.defaultLength);
    }
    if (!nextConfig.layers.includes(layerType)) {
      setLayerType(nextConfig.defaultLayer);
    }
    if (error) setError('');

    if (isChangingCategory && rawFile) {
      // Clear stale text from the previous category and ask AI to inspect the newly selected item type
      setName('');
      setSubcategory('');
      setTags([]);
      triggerAiAnalysis(rawFile, '', catKey);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files[0];
    processFile(f);
  };

  const removeFile = () => {
    analysisSeqRef.current += 1;
    setSourceFile(null);
    setSourcePreviewUrl(null);
    setRawFile(null);
    setIsCropped(false);
    setCutoutFile(null);
    setEnhancedFile(null);
    setEnhancedPreview(null);
    setPreview(null);
    setCutoutPreview(null);
    setAiTagNotice('');
    setBgNotice('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const toggleCutoutMode = (cutoutActive) => {
    setEnhancedFile(null);
    setEnhancedPreview(null);
    setUseCutout(cutoutActive);
  };

  const handleAddTag = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const trimmed = tagInput.trim().toLowerCase();
      if (trimmed && !tags.includes(trimmed)) {
        setTags([...tags, trimmed]);
        setTagInput('');
      }
    }
  };

  const handleRemoveTag = (tagToRemove) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const toggleSeason = (seasonKey) => {
    if (seasonKey === 'all_season') {
      setSelectedSeasons(['all_season']);
      return;
    }
    const filtered = selectedSeasons.filter((s) => s !== 'all_season');
    if (filtered.includes(seasonKey)) {
      const next = filtered.filter((s) => s !== seasonKey);
      setSelectedSeasons(next.length > 0 ? next : ['all_season']);
    } else {
      setSelectedSeasons([...filtered, seasonKey]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const baseFile = useCutout && cutoutFile ? cutoutFile : rawFile;
    const finalFile = enhanceClarity && enhancedFile ? enhancedFile : baseFile;

    if (!finalFile) {
      setError('Please select an image');
      return;
    }
    if (!name.trim()) {
      setError('Please enter a name');
      return;
    }
    if (!category) {
      setError('Please select a category');
      return;
    }

    setUploading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('image', finalFile);
      formData.append('name', name.trim());
      formData.append('category', category);
      formData.append('subcategory', subcategory || 'general');
      formData.append('length', length);
      formData.append('layerType', layerType);
      formData.append('fabric', fabric);
      formData.append('formality', formality);
      formData.append('season', JSON.stringify(selectedSeasons));
      formData.append('tags', JSON.stringify(tags));
      formData.append(
        'color',
        JSON.stringify({
          name: colorName,
          hex: colorHex,
          temperature: colorTemp,
        })
      );

      await api.post('/wardrobe/upload', formData);

      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  if (success) {
    return (
      <div className="upload-page">
        <div className="upload-success animate-slide-up">
          <h2 className="upload-success__title">Added to Wardrobe</h2>
          <p className="upload-success__text">
            Your item is cataloged with smart layering, fabric, and formality tags.
          </p>
          <div className="upload-success__actions">
            <button
              className="upload-btn upload-btn--primary"
              onClick={() => navigate('/studio')}
            >
              Style in Studio
            </button>
            <button
              className="upload-btn upload-btn--secondary"
              onClick={() => navigate('/wardrobe')}
            >
              View Wardrobe
            </button>
            <button
              className="upload-btn upload-btn--secondary"
              onClick={() => {
                setSuccess(false);
                removeFile();
                setName('');
                setCategory('top');
                setSubcategory('');
                setTags([]);
              }}
            >
              Upload Another
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeDisplayUrl =
    enhanceClarity && enhancedPreview
      ? enhancedPreview
      : useCutout && cutoutPreview
      ? cutoutPreview
      : preview;

  return (
    <div className="upload-page">
      <div className="upload-page__content animate-slide-up">
        <div className="upload-page__header">
          <span className="upload-page__badge">AI Digital Wardrobe Builder</span>
          <h1 className="upload-page__title">Upload Garment</h1>
          <p className="upload-page__subtitle">
            Upload a single garment or batch-process multiple outfit photos into clean centered 2D PNGs.
          </p>
          <div className="upload-mode-tabs">
            <button
              type="button"
              className={`upload-mode-tab ${uploadMode === 'single' ? 'upload-mode-tab--active' : ''}`}
              onClick={() => setUploadMode('single')}
            >
              Single Garment
            </button>
            <button
              type="button"
              className={`upload-mode-tab ${uploadMode === 'batch' ? 'upload-mode-tab--active' : ''}`}
              onClick={() => setUploadMode('batch')}
            >
              Multi-Photo Batch & Auto-Split
            </button>
          </div>
        </div>

        {uploadMode === 'batch' ? (
          <BatchUploadPanel />
        ) : (
        <>
        {error && (
          <div className="auth-card__error animate-fade-in" style={{ marginBottom: 20 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="upload-form">
          {/* AI Cutout & Clarity Feature Option Toggles */}
          <div className="upload-ai-badge-row">
            <label className="upload-ai-toggle">
              <input
                type="checkbox"
                checked={autoRemoveBg}
                onChange={(e) => setAutoRemoveBg(e.target.checked)}
              />
              <span className="upload-ai-toggle__slider" />
              <span className="upload-ai-toggle__label">
                <strong>Clean Background Cutout</strong>
              </span>
            </label>
            <label className="upload-ai-toggle">
              <input
                type="checkbox"
                checked={enhanceClarity}
                onChange={(e) => {
                  const checked = e.target.checked;
                  if (!checked) {
                    setEnhancedFile(null);
                    setEnhancedPreview(null);
                  }
                  setEnhanceClarity(checked);
                }}
              />
              <span className="upload-ai-toggle__slider" />
              <span className="upload-ai-toggle__label">
                <strong>Enhance Photo Clarity</strong>
              </span>
            </label>
            <span className="upload-ai-hint">Unsharp-mask sharpening + auto-exposure</span>
          </div>

          {/* Drop zone */}
          <div
            className={`upload-dropzone ${dragActive ? 'upload-dropzone--active' : ''} ${
              preview ? 'upload-dropzone--has-file' : ''
            }`}
            onDrop={handleDrop}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onClick={() => !preview && fileInputRef.current?.click()}
          >
            {preview ? (
              <div className="upload-dropzone__preview">
                <div
                  className={`upload-preview-container ${
                    useCutout && cutoutPreview ? 'upload-preview-container--transparent' : ''
                  }`}
                >
                  <img src={activeDisplayUrl} alt="Preview" className="upload-dropzone__img" />

                  {(processingBg || analyzingAi) && (
                    <div className="upload-dropzone__processing-overlay">
                      <LoadingSpinner size={26} />
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                        {analyzingAi ? 'Gemini Vision tagging...' : bgStatusText || 'Isolating garment...'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Top-left crop actions */}
                <div className="upload-dropzone__tools">
                  <button
                    type="button"
                    className="upload-dropzone__tool-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsCropOpen(true);
                    }}
                  >
                    ✂ {isCropped ? 'Re-Crop' : 'Crop Photo'}
                  </button>
                  {isCropped && (
                    <button
                      type="button"
                      className="upload-dropzone__tool-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleResetToFullPhoto();
                      }}
                    >
                      ↺ Full Photo
                    </button>
                  )}
                </div>

                {cutoutPreview && (
                  <div className="upload-cutout-switcher">
                    <button
                      type="button"
                      className={`upload-switcher-btn ${useCutout ? 'upload-switcher-btn--active' : ''}`}
                      onClick={() => toggleCutoutMode(true)}
                    >
                      Cutout
                    </button>
                    <button
                      type="button"
                      className={`upload-switcher-btn ${!useCutout ? 'upload-switcher-btn--active' : ''}`}
                      onClick={() => toggleCutoutMode(false)}
                    >
                      Original
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="upload-dropzone__remove"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFile();
                  }}
                >
                  ✕ Remove
                </button>
              </div>
            ) : (
              <div className="upload-dropzone__placeholder">
                <div className="upload-dropzone__icon">📸</div>
                <p className="upload-dropzone__text">Drag & drop or click to upload clothing photo</p>
                <p className="upload-dropzone__hint">PNG, JPG up to 15MB · Crop single pieces or upload full outfits</p>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => processFile(e.target.files[0])}
              className="upload-dropzone__input"
            />
          </div>

          {/* AI Banner */}
          {aiTagNotice && (
            <div className="upload-ai-notice animate-fade-in" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span>{aiTagNotice}</span>
              {rawFile && !analyzingAi && (
                <button
                  type="button"
                  className="upload-retag-btn"
                  onClick={() => triggerAiAnalysis(rawFile, '', category)}
                >
                  Re-tag with AI
                </button>
              )}
            </div>
          )}
          {bgNotice && (
            <div className="upload-ai-notice animate-fade-in">
              <span>{bgNotice}</span>
            </div>
          )}

          {/* Category Select (first so remaining options adapt cleanly to category) */}
          <div className="form-field">
            <label className="form-field__label">Category Slot</label>
            <div className="upload-categories">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  className={`upload-category ${category === cat.key ? 'upload-category--active' : ''}`}
                  onClick={() => handleCategorySelect(cat.key)}
                >
                  <span className="upload-category__icon">{cat.icon}</span>
                  <span className="upload-category__label">{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Garment Name */}
          <div className="form-field">
            <label htmlFor="upload-name" className="form-field__label">
              Garment Title
            </label>
            <input
              id="upload-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder={activeFieldConfig.titlePlaceholder}
              className="form-field__input"
            />
          </div>

          {/* Subcategory & Category-Filtered Length */}
          <div className={activeFieldConfig.lengths.length > 0 ? 'upload-grid-2col' : ''}>
            <div className="form-field">
              <label className="form-field__label">Subtype / Silhouette</label>
              <input
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder={activeFieldConfig.subtypePlaceholder}
                className="form-field__input"
              />
            </div>

            {activeFieldConfig.lengths.length > 0 && (
              <div className="form-field">
                <label className="form-field__label">Garment Length</label>
                <select
                  value={length}
                  onChange={(e) => setLength(e.target.value)}
                  className="form-field__input form-field__select"
                >
                  {activeFieldConfig.lengths.map((lenKey) => {
                    const opt = ALL_LENGTH_OPTIONS[lenKey];
                    return (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {/* Category-Filtered Layering Tier & Fabric */}
          <div className={activeFieldConfig.layers.length > 0 ? 'upload-grid-2col' : ''}>
            {activeFieldConfig.layers.length > 0 && (
              <div className="form-field">
                <label className="form-field__label">Layering Tier</label>
                <select
                  value={layerType}
                  onChange={(e) => setLayerType(e.target.value)}
                  className="form-field__input form-field__select"
                >
                  {activeFieldConfig.layers.map((layerKey) => {
                    const opt = ALL_LAYER_OPTIONS[layerKey];
                    return (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="form-field">
              <label className="form-field__label">Primary Fabric</label>
              <select
                value={fabric}
                onChange={(e) => setFabric(e.target.value)}
                className="form-field__input form-field__select"
              >
                {FABRICS.map((f) => (
                  <option key={f} value={f}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Color & Formality Slider */}
          <div className="upload-grid-2col">
            <div className="form-field">
              <label className="form-field__label">Color Swatch & Tone</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="color"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: '8px',
                    border: '1px solid var(--border-primary)',
                    cursor: 'pointer',
                    background: 'none',
                  }}
                />
                <input
                  type="text"
                  value={colorName}
                  onChange={(e) => setColorName(e.target.value)}
                  placeholder="Color name"
                  className="form-field__input"
                  style={{ flex: 1 }}
                />
              </div>
            </div>

            <div className="form-field">
              <label className="form-field__label">
                Formality Level: <strong style={{ color: 'var(--accent-end)' }}>{formality}/10</strong>
              </label>
              <input
                type="range"
                min="1"
                max="10"
                value={formality}
                onChange={(e) => setFormality(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent-start)', marginTop: 8 }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <span>Casual (1)</span>
                <span>Smart Casual (5)</span>
                <span>Formal (10)</span>
              </div>
            </div>
          </div>

          {/* Season Compatibility */}
          <div className="form-field">
            <label className="form-field__label">Season Suitability</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {SEASONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`upload-season-chip ${selectedSeasons.includes(s) ? 'upload-season-chip--active' : ''}`}
                  onClick={() => toggleSeason(s)}
                >
                  {s === 'all_season' ? 'All Seasons' : s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Editable Tags */}
          <div className="form-field">
            <label className="form-field__label">Style Tags (Type & Press Enter)</label>
            <div className="upload-tags-box">
              {tags.map((t) => (
                <span key={t} className="upload-tag-pill">
                  #{t}
                  <button type="button" onClick={() => handleRemoveTag(t)}>
                    ✕
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                placeholder={tags.length === 0 ? 'e.g. minimalist, oversized, ethnic...' : '+ tag'}
                className="upload-tag-input"
              />
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            className="upload-btn upload-btn--primary upload-btn--full"
            disabled={uploading || processingBg || analyzingAi}
          >
            {uploading ? (
              <>
                <LoadingSpinner size={20} />
                Cataloging Garment...
              </>
            ) : processingBg ? (
              <>
                <LoadingSpinner size={20} />
                {bgStatusText || 'Isolating Garment...'}
              </>
            ) : analyzingAi ? (
              <>
                <LoadingSpinner size={20} />
                Gemini Vision Tagging...
              </>
            ) : (
              'Save to Wardrobe'
            )}
          </button>
        </form>
        </>
        )}
      </div>

      {isCropOpen && sourcePreviewUrl && (
        <ImageCropModal
          imageUrl={sourcePreviewUrl}
          fileName={sourceFile?.name}
          onApply={handleApplyCrop}
          onClose={() => setIsCropOpen(false)}
        />
      )}
    </div>
  );
}
