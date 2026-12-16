# Personal Wardrobe & AI Outfit Planner

A full-stack digital closet and AI styling studio that organizes your wardrobe with automatic background removal, catalogs garment attributes, and curates weather-, style-, and occasion-aware outfits.

---

## Live Deployment

- **Website:** [personal-wardrobe-fawn.vercel.app](https://personal-wardrobe-fawn.vercel.app)
- **API Server:** [personal-wardrobe.onrender.com](https://personal-wardrobe.onrender.com)

---

## Key Features

1. **Digital Closet & Background Removal:** Upload garment photos with client-side AI background cutout (`@imgly/background-removal` + canvas fallback) and Cloudinary image storage.
2. **Smart Garment Auto-Tagging:** Analyzes uploaded garments for category (`top`, `bottom`, `layer`, `shoe`, `accessory`), subcategory, fabric, color hex/temperature, season, and formality using Gemini Vision (with a resilient heuristic fallback when no API key is configured).
3. **AI Outfit Stylist (Weather + Style + Occasion):** Integrates live Open-Meteo weather (temperature, feels-like, rain, humidity, UV, wind), selected style aesthetic, occasion formality, and user feedback history. Validates Gemini JSON output with Zod and falls back seamlessly to a deterministic fashion rules engine (`FashionRules`).
4. **Interactive Outfit Studio:** Mix and match pieces across **Runway Mannequin**, **Virtual Try-On**, **Magazine Lookbook**, **Stylized Avatar**, **Photo Muse**, and **Stack View**, then save or share looks.
5. **Authentication, Authorization & Optional MFA:**
   - JWT Access Tokens (`15m`) + rotated SHA-256-hashed Refresh Tokens (`httpOnly` cookie, `7d`) with token reuse/theft detection and `tokenVersion` instant revocation.
   - Role-Based Access Control (`requireRole`), per-user garment ownership & IDOR protection on outfit creation, and sliding-window rate limiting.
   - Optional TOTP Two-Factor Authentication (`otplib` + `qrcode`) with single-use hashed recovery backup codes.

---

## Tech Stack

- **Frontend:** React 19, React Router, Vite, Tailwind CSS, Axios, `@imgly/background-removal`
- **Backend:** Node.js, Express 5, Mongoose, Zod, Multer, JWT (`jsonwebtoken`), `bcryptjs`, `otplib`, `qrcode`, Helmet, CORS
- **Database & Media:** MongoDB (Atlas or local MongoDB fallback), Cloudinary
- **External APIs:** Open-Meteo (free live weather & geocoding), Google Gemini API (optional for LLM styling & vision tagging)

---

## Running Locally

### 1. Clone the repository
```bash
git clone https://github.com/Madhusmitasen2002/personal-wardrobe.git
cd personal-wardrobe
```

### 2. Configure Environment Variables

Create `backend/.env` (never commit `.env` to Git):
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/outfit-app
NODE_ENV=development
ACCESS_TOKEN_SECRET=your_access_secret
ACCESS_TOKEN_EXPIRES_IN=15m
REFRESH_TOKEN_SECRET=your_refresh_secret
REFRESH_TOKEN_EXPIRES_IN=7d
COOKIE_SECRET=your_cookie_secret
BCRYPT_SALT_ROUNDS=12
CLIENT_URL=http://localhost:5173
CLOUDINARY_CLOUD_NAME=your_cloudinary_name
CLOUDINARY_API_KEY=your_cloudinary_key
CLOUDINARY_API_SECRET=your_cloudinary_secret
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GOOGLE_CLIENT_ID=
```
> **Note:** If `MONGO_URI` points to Atlas and fails to connect, the backend automatically falls back to `mongodb://127.0.0.1:27017/outfit-app`. If `GEMINI_API_KEY` is blank, the AI Stylist and garment analyzer automatically use the built-in `FashionRules` engine and heuristic tagger.

Create `frontend/.env`:
```env
VITE_API_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=
```

### 3. Install & Run Backend
```bash
cd backend
npm install
npm run dev
```

### 4. Install & Run Frontend (in a second terminal)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Tests & Quality Checks

```bash
# Backend unit tests (Auth RBAC/MFA/Rate-Limiter, FashionRules, Zod validation)
cd backend
npm test

# Frontend lint & production build
cd frontend
npm run lint
npm run build

# Build Android APK (requires JDK + Android SDK)
cd frontend
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

---

## Author

**Madhusmita Sen** — [GitHub Profile](https://github.com/Madhusmitasen2002)
