const env = require('../config/env');

/**
 * Gemini Vision Auto-Tagging Service
 * Uses Google Gemini (configurable model, e.g. gemini-2.5-flash or gemini-2.0-flash)
 * to automatically identify garment category, subcategory, length, layerType,
 * fabric, color, seasons, formality score, and style tags from garment images.
 */
async function analyzeGarmentImage(imageBufferOrUrl, mimeType = 'image/jpeg', hintName = '', targetCategory = '') {
  const apiKey = env.geminiApiKey;
  const modelName = env.geminiModel || 'gemini-3.5-flash-lite';

  if (apiKey) {
    try {
      const visionResult = await callGeminiVision(apiKey, modelName, imageBufferOrUrl, mimeType, hintName, targetCategory);
      if (visionResult) {
        return normalizeTaggingResult(visionResult, hintName, targetCategory);
      }
    } catch (err) {
      console.warn(`Gemini Vision (${modelName}) failed or timed out: ${err.message}. Using intelligent heuristic classifier.`);
    }
  }

  // Resilient heuristic auto-tagger fallback
  return generateHeuristicTags(hintName, targetCategory);
}

async function buildGeminiImagePart(imageBufferOrUrl, mimeType = 'image/jpeg') {
  if (Buffer.isBuffer(imageBufferOrUrl)) {
    return {
      inlineData: {
        data: imageBufferOrUrl.toString('base64'),
        mimeType: mimeType || 'image/jpeg',
      },
    };
  }
  if (typeof imageBufferOrUrl === 'string' && imageBufferOrUrl.startsWith('http')) {
    const res = await fetch(imageBufferOrUrl);
    if (!res.ok) throw new Error(`Could not fetch image from URL: ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = res.headers.get('content-type') || mimeType || 'image/jpeg';
    return {
      inlineData: {
        data: buffer.toString('base64'),
        mimeType: contentType,
      },
    };
  }
  throw new Error('Unsupported image input format');
}

async function callGeminiJson(apiKey, model, promptText, imagePart) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }, imagePart] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;

  const cleaned = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

async function callGeminiVision(apiKey, model, imageBufferOrUrl, mimeType, hintName, targetCategory = '') {
  const imagePart = await buildGeminiImagePart(imageBufferOrUrl, mimeType);

  const categoryHint = targetCategory
    ? `\nIMPORTANT TARGET CATEGORY: The user specifically wants details for the "${targetCategory}" item in this image (for example: top = upper garment, bottom = pants/jeans/skirt/palazzo, one_piece = full salwar suit/kurta set/co-ord/dress/saree, layer = jacket/blazer/cardigan/dupatta, shoe = footwear, accessory = bag/belt/jewelry). Analyze ONLY that "${targetCategory}" garment and set "category" to "${targetCategory}".`
    : '';

  const promptText = `
You are an expert luxury fashion cataloguer and personal stylist.
Analyze this garment image thoroughly.
${hintName ? `User file name/hint: "${hintName}"` : ''}${categoryHint}

Respond ONLY with a valid, clean JSON object matching this exact structure with NO markdown or explanations:
{
  "name": "Concise editorial garment title (e.g., 'Tailored Charcoal Wool Blazer' or 'Ivory Embroidered Salwar Suit')",
  "category": "One of: top, bottom, one_piece, layer, shoe, accessory (use one_piece for salwar_suit, kurta_set, coord_set, dress, jumpsuit, saree)",
  "subcategory": "One of: t-shirt, shirt, blouse, kurta, sweater, hoodie, blazer, coat, jacket, trench_coat, cardigan, dupatta, jeans, trousers, skirt, shorts, palazzo, salwar_suit, kurta_set, coord_set, dress, jumpsuit, saree, sneakers, boots, loafers, heels, sandals, bag, belt, scarf, hat, jewelry",
  "length": "One of: cropped, waist, hip, regular, knee, midi, maxi, ankle, unspecified",
  "layerType": "One of: base, mid, outer, unspecified (Note: coats/jackets/blazers are outer; cardigans/sweaters are mid; shirts/t-shirts are base)",
  "color": {
    "name": "Dominant color name (e.g., camel, navy, cream, charcoal)",
    "hex": "Approximate 6-digit hex code e.g. #3b82f6",
    "temperature": "One of: warm, cool, neutral"
  },
  "fabric": "One of: cotton, linen, wool, cashmere, silk, polyester, denim, leather, nylon, fleece, knit, blend, other",
  "season": ["Array of: spring, summer, fall, winter, all_season"],
  "formality": 5,
  "tags": ["Array of 3 to 6 style tags including sleeve style if top/one_piece (e.g. 'long-sleeve', 'short-sleeve', 'sleeveless', 'minimalist', 'smart-casual')"]
}
`;

  return await callGeminiJson(apiKey, model, promptText, imagePart);
}

function normalizeBoundingBox(box) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  const nums = box.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const ymin = Math.max(0, Math.min(999, Math.round(nums[0])));
  const xmin = Math.max(0, Math.min(999, Math.round(nums[1])));
  const ymax = Math.max(1, Math.min(1000, Math.round(nums[2])));
  const xmax = Math.max(1, Math.min(1000, Math.round(nums[3])));
  // Ignore degenerate or tiny regions under 4% of image dimension
  if (ymax - ymin < 40 || xmax - xmin < 40) return null;
  return [ymin, xmin, ymax, xmax];
}

async function analyzeOutfitPieces(imageBufferOrUrl, mimeType = 'image/jpeg', hintName = '') {
  const apiKey = env.geminiApiKey;
  const modelName = env.geminiModel || 'gemini-3.5-flash-lite';

  if (apiKey) {
    try {
      const imagePart = await buildGeminiImagePart(imageBufferOrUrl, mimeType);
      const promptText = `
You are a fashion computer-vision detector for a digital wardrobe app.
Detect EVERY clearly visible wearable garment in this image so each piece can be cropped into its own 2D catalog item.
${hintName ? `File hint: "${hintName}"` : ''}

RULES:
- If the image shows a single garment (or flat-lay), return an array with 1 object covering that garment.
- If the image shows a full outfit worn by a person, detect distinct garments separately (e.g. outer layer/jacket, top, bottom, shoe, or bag) up to 5 items. Do NOT include face, hair, or background objects.
- If wearing a matching ethnic/one-piece outfit meant to be saved together (salwar_suit, kurta_set, coord_set, dress, saree, jumpsuit), return it as one "one_piece" item (plus separate outerwear/shoes if clearly visible).
- "box_2d" MUST be [ymin, xmin, ymax, xmax] integers normalized to 0..1000 tightly bounding ONLY that garment piece.

Respond ONLY with a valid JSON array (no markdown):
[
  {
    "name": "Concise garment title (e.g. 'Black Ribbed Long-Sleeve Top')",
    "category": "top | bottom | one_piece | layer | shoe | accessory",
    "subcategory": "t-shirt | shirt | blouse | kurta | sweater | hoodie | blazer | coat | jacket | cardigan | dupatta | jeans | trousers | skirt | shorts | palazzo | salwar_suit | kurta_set | coord_set | dress | jumpsuit | saree | sneakers | boots | loafers | heels | sandals | bag | belt | scarf",
    "length": "cropped | waist | hip | regular | knee | midi | maxi | ankle | unspecified",
    "layerType": "base | mid | outer | unspecified",
    "color": { "name": "black", "hex": "#111827", "temperature": "neutral" },
    "fabric": "cotton | linen | wool | cashmere | silk | polyester | denim | leather | nylon | fleece | knit | blend | other",
    "season": ["all_season"],
    "formality": 5,
    "tags": ["long-sleeve", "casual"],
    "box_2d": [100, 200, 500, 800]
  }
]
`;

      const rawList = await callGeminiJson(apiKey, modelName, promptText, imagePart);
      if (Array.isArray(rawList) && rawList.length > 0) {
        const normalized = rawList.slice(0, 5).map((piece) => ({
          ...normalizeTaggingResult(piece, hintName),
          box_2d: normalizeBoundingBox(piece.box_2d) || [0, 0, 1000, 1000],
        }));
        return normalized;
      }
    } catch (err) {
      console.warn(`Gemini multi-piece detection failed (${modelName}): ${err.message}. Falling back to single item.`);
    }
  }

  return [
    {
      ...generateHeuristicTags(hintName),
      box_2d: [0, 0, 1000, 1000],
    },
  ];
}

function normalizeTaggingResult(raw, fallbackName = '', targetCategory = '') {
  const validCategories = ['top', 'bottom', 'one_piece', 'layer', 'shoe', 'accessory'];
  const validLengths = ['cropped', 'waist', 'hip', 'regular', 'knee', 'midi', 'maxi', 'ankle', 'unspecified'];
  const validLayerTypes = ['base', 'mid', 'outer', 'unspecified'];
  const validFabrics = ['cotton', 'linen', 'wool', 'cashmere', 'silk', 'polyester', 'denim', 'leather', 'nylon', 'fleece', 'knit', 'blend', 'other'];

  const requestedCat = targetCategory?.toLowerCase();
  const category = validCategories.includes(requestedCat)
    ? requestedCat
    : validCategories.includes(raw.category?.toLowerCase())
    ? raw.category.toLowerCase()
    : 'top';

  const length = validLengths.includes(raw.length?.toLowerCase())
    ? raw.length.toLowerCase()
    : 'regular';

  const layerType = validLayerTypes.includes(raw.layerType?.toLowerCase())
    ? raw.layerType.toLowerCase()
    : category === 'layer' ? 'outer' : 'base';

  const fabric = validFabrics.includes(raw.fabric?.toLowerCase())
    ? raw.fabric.toLowerCase()
    : 'blend';

  return {
    name: raw.name || fallbackName || 'Curated Wardrobe Piece',
    category,
    subcategory: raw.subcategory || 'general',
    length,
    layerType,
    color: {
      name: raw.color?.name || 'Neutral',
      hex: raw.color?.hex?.startsWith('#') ? raw.color.hex : '#64748b',
      temperature: ['warm', 'cool', 'neutral'].includes(raw.color?.temperature)
        ? raw.color.temperature
        : 'neutral',
    },
    fabric,
    season: Array.isArray(raw.season) && raw.season.length > 0 ? raw.season : ['all_season'],
    formality: typeof raw.formality === 'number' ? Math.min(10, Math.max(1, raw.formality)) : 5,
    tags: Array.isArray(raw.tags) ? raw.tags : ['capsule-essential'],
  };
}

function generateHeuristicTags(name = '', targetCategory = '') {
  const lower = name.toLowerCase();
  let category = targetCategory || 'top';
  let subcategory = 't-shirt';
  let length = 'regular';
  let layerType = 'base';
  let fabric = 'cotton';
  let formality = 5;
  const tags = [];

  if (
    targetCategory === 'one_piece' ||
    (!targetCategory &&
      (lower.includes('salwar') ||
        lower.includes('coord') ||
        lower.includes('co-ord') ||
        lower.includes('dress') ||
        lower.includes('jumpsuit') ||
        lower.includes('saree') ||
        lower.includes('kurta set')))
  ) {
    category = 'one_piece';
    layerType = 'unspecified';
    if (lower.includes('salwar') || lower.includes('kurta')) {
      subcategory = 'salwar_suit';
      length = 'ankle';
      formality = 7;
      tags.push('ethnic', 'festive', 'complete-set');
    } else if (lower.includes('coord') || lower.includes('co-ord')) {
      subcategory = 'coord_set';
      length = 'regular';
      formality = 6;
      tags.push('co-ord', 'matching-set', 'effortless');
    } else {
      subcategory = 'dress';
      length = 'midi';
      formality = 6;
      tags.push('one-piece', 'effortless');
    }
  } else if (targetCategory === 'layer' || (!targetCategory && (lower.includes('blazer') || lower.includes('coat') || lower.includes('jacket') || lower.includes('cardigan') || lower.includes('trench') || lower.includes('dupatta')))) {
    category = 'layer';
    layerType = 'outer';
    if (lower.includes('blazer')) {
      subcategory = 'blazer';
      formality = 8;
      fabric = 'wool';
      tags.push('tailored', 'executive', 'smart-casual');
    } else if (lower.includes('trench')) {
      subcategory = 'trench_coat';
      length = 'knee';
      formality = 7;
      fabric = 'cotton';
      tags.push('outerwear', 'classic', 'weather-shield');
    } else {
      subcategory = 'jacket';
      formality = 6;
      tags.push('layering', 'versatile');
    }
  } else if (targetCategory === 'bottom' || (!targetCategory && (lower.includes('jean') || lower.includes('pant') || lower.includes('trouser') || lower.includes('skirt') || lower.includes('short') || lower.includes('palazzo')))) {
    category = 'bottom';
    if (lower.includes('skirt')) {
      subcategory = 'skirt';
      length = lower.includes('mini') ? 'cropped' : lower.includes('maxi') ? 'maxi' : 'knee';
      formality = 6;
      tags.push('feminine', 'elegant');
    } else if (lower.includes('short')) {
      subcategory = 'shorts';
      length = 'cropped';
      formality = 3;
      tags.push('warm-weather', 'casual');
    } else if (lower.includes('trouser') || lower.includes('tailored') || lower.includes('slacks')) {
      subcategory = 'trousers';
      formality = 8;
      fabric = 'wool';
      tags.push('office', 'refined');
    } else {
      subcategory = 'jeans';
      fabric = 'denim';
      formality = 5;
      tags.push('everyday', 'capsule-staple');
    }
  } else if (targetCategory === 'shoe' || (!targetCategory && (lower.includes('shoe') || lower.includes('boot') || lower.includes('sneaker') || lower.includes('heel') || lower.includes('loafer')))) {
    category = 'shoe';
    if (lower.includes('boot')) {
      subcategory = 'boots';
      formality = 7;
      fabric = 'leather';
      tags.push('fall-winter', 'statement');
    } else if (lower.includes('heel')) {
      subcategory = 'heels';
      formality = 9;
      tags.push('evening', 'formal');
    } else if (lower.includes('loafer')) {
      subcategory = 'loafers';
      formality = 7;
      fabric = 'leather';
      tags.push('preppy', 'smart-casual');
    } else {
      subcategory = 'sneakers';
      formality = 4;
      tags.push('comfort', 'streetwear');
    }
  } else if (targetCategory === 'accessory' || (!targetCategory && (lower.includes('bag') || lower.includes('tote') || lower.includes('belt') || lower.includes('scarf') || lower.includes('hat') || lower.includes('jewelry')))) {
    category = 'accessory';
    subcategory = lower.includes('bag') ? 'bag' : lower.includes('belt') ? 'belt' : lower.includes('scarf') ? 'scarf' : 'accessory';
    formality = 6;
    tags.push('accent', 'finishing-touch');
  } else {
    // Default top
    if (lower.includes('shirt') || lower.includes('button')) {
      subcategory = 'shirt';
      formality = 7;
      fabric = 'cotton';
      tags.push('crisp', 'polished');
    } else if (lower.includes('sweater') || lower.includes('knit')) {
      subcategory = 'sweater';
      layerType = 'mid';
      fabric = 'wool';
      formality = 6;
      tags.push('cozy', 'knitwear');
    } else if (lower.includes('hoodie')) {
      subcategory = 'hoodie';
      layerType = 'mid';
      fabric = 'cotton';
      formality = 3;
      tags.push('streetwear', 'relaxed');
    } else {
      subcategory = 't-shirt';
      formality = 4;
      fabric = 'cotton';
      tags.push('basics', 'casual');
    }
  }

  // Color heuristic
  let hex = '#475569';
  let colorName = 'Slate Blue';
  if (lower.includes('white') || lower.includes('cream')) { hex = '#f8fafc'; colorName = 'Cream White'; }
  else if (lower.includes('black')) { hex = '#0f172a'; colorName = 'Obsidian Black'; }
  else if (lower.includes('navy') || lower.includes('blue')) { hex = '#1e3a8a'; colorName = 'Navy Blue'; }
  else if (lower.includes('beige') || lower.includes('tan') || lower.includes('camel')) { hex = '#d97706'; colorName = 'Warm Camel'; }
  else if (lower.includes('grey') || lower.includes('gray')) { hex = '#64748b'; colorName = 'Heather Grey'; }
  else if (lower.includes('green') || lower.includes('olive')) { hex = '#065f46'; colorName = 'Olive Green'; }
  else if (lower.includes('burgundy') || lower.includes('red')) { hex = '#991b1b'; colorName = 'Deep Burgundy'; }

  return {
    name: name.trim() || 'Curated Wardrobe Piece',
    category,
    subcategory,
    length,
    layerType,
    color: {
      name: colorName,
      hex,
      temperature: 'neutral',
    },
    fabric,
    season: ['all_season'],
    formality,
    tags: tags.length > 0 ? tags : ['capsule-essential', 'versatile'],
  };
}

module.exports = {
  analyzeGarmentImage,
  analyzeOutfitPieces,
  normalizeBoundingBox,
};
