const ApiError = require('../utils/ApiError');

/**
 * Live Weather Service using Open-Meteo (100% Free, No API key required)
 * Provides real-time temperature, feels-like, precipitation, UV, humidity, wind, and conditions.
 */

const weatherCache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

const WEATHER_CODE_MAP = {
  0: { label: 'Clear sky', icon: '☀️', condition: 'Clear' },
  1: { label: 'Mainly clear', icon: '🌤️', condition: 'Partly Cloudy' },
  2: { label: 'Partly cloudy', icon: '⛅', condition: 'Partly Cloudy' },
  3: { label: 'Overcast', icon: '☁️', condition: 'Cloudy' },
  45: { label: 'Foggy', icon: '🌫️', condition: 'Fog' },
  48: { label: 'Depositing rime fog', icon: '🌫️', condition: 'Fog' },
  51: { label: 'Light drizzle', icon: '🌦️', condition: 'Drizzle' },
  53: { label: 'Moderate drizzle', icon: '🌧️', condition: 'Drizzle' },
  55: { label: 'Dense drizzle', icon: '🌧️', condition: 'Drizzle' },
  61: { label: 'Slight rain', icon: '🌦️', condition: 'Rain' },
  63: { label: 'Moderate rain', icon: '🌧️', condition: 'Rain' },
  65: { label: 'Heavy rain', icon: '🌧️', condition: 'Heavy Rain' },
  71: { label: 'Slight snow', icon: '🌨️', condition: 'Snow' },
  73: { label: 'Moderate snow', icon: '🌨️', condition: 'Snow' },
  75: { label: 'Heavy snow', icon: '❄️', condition: 'Snow' },
  80: { label: 'Slight rain showers', icon: '🌦️', condition: 'Showers' },
  81: { label: 'Moderate rain showers', icon: '🌧️', condition: 'Showers' },
  82: { label: 'Violent rain showers', icon: '⛈️', condition: 'Showers' },
  95: { label: 'Thunderstorm', icon: '⚡', condition: 'Thunderstorm' },
};

async function reverseGeocodeCoords(lat, lon) {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const locality = data.city || data.locality || data.principalSubdivision;
    if (!locality) return null;
    return data.countryCode ? `${locality}, ${data.countryCode}` : locality;
  } catch {
    return null;
  }
}

async function geocodeCityName(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) return null;

  const parts = query.split(',').map((p) => p.trim()).filter(Boolean);
  const primaryPlace = parts[0] || query;
  const filterHints = parts.slice(1).map((p) => p.toLowerCase());

  // 1. Open-Meteo geocoder (search base place name, then filter by country/state hint)
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(primaryPlace)}&count=10&language=en&format=json`
    );
    if (geoRes.ok) {
      const geoData = await geoRes.json();
      const results = geoData.results || [];
      if (results.length > 0) {
        let picked = null;
        if (filterHints.length > 0) {
          picked = results.find((r) => {
            const fields = [r.country, r.country_code, r.admin1, r.admin2]
              .filter(Boolean)
              .map((v) => String(v).toLowerCase());
            return filterHints.every((hint) =>
              fields.some((f) => f === hint || f.includes(hint))
            );
          });
        } else {
          picked = results[0];
        }

        if (picked) {
          return {
            latitude: picked.latitude,
            longitude: picked.longitude,
            cityName: `${picked.name}${picked.country_code ? `, ${picked.country_code}` : ''}`,
          };
        }
      }
    }
  } catch (err) {
    console.warn('Open-Meteo geocoding error:', err.message);
  }

  // 2. Nominatim fallback (handles small towns/villages and "Town, Country" queries like "Gelling, India")
  try {
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&addressdetails=1&limit=3`,
      { headers: { 'User-Agent': 'MaddiesClosetWardrobe/1.0' } }
    );
    if (nomRes.ok) {
      const nomData = await nomRes.json();
      if (Array.isArray(nomData) && nomData.length > 0) {
        const hit = nomData[0];
        const lat = parseFloat(hit.lat);
        const lon = parseFloat(hit.lon);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          const addr = hit.address || {};
          const place =
            addr.city ||
            addr.town ||
            addr.village ||
            addr.hamlet ||
            addr.suburb ||
            addr.county ||
            addr.state_district ||
            primaryPlace;
          const cc = addr.country_code ? String(addr.country_code).toUpperCase() : '';
          return {
            latitude: lat,
            longitude: lon,
            cityName: `${place}${cc ? `, ${cc}` : ''}`,
          };
        }
      }
    }
  } catch (err) {
    console.warn('Nominatim geocoding error:', err.message);
  }

  return null;
}

async function getLiveWeather(options = {}) {
  const { city = '', lat, lon } = options;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
  const trimmedCity = String(city || '').trim();
  const cacheKey = hasCoords
    ? `${lat.toFixed(2)},${lon.toFixed(2)}`
    : (trimmedCity || 'new york').toLowerCase();

  const cached = weatherCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    let latitude = lat;
    let longitude = lon;
    let cityName = trimmedCity;

    // Reverse-geocode GPS coordinates to a real city name when coordinates are provided
    if (hasCoords && (!cityName || cityName === 'New York' || cityName === 'Your Location')) {
      const resolvedCity = await reverseGeocodeCoords(latitude, longitude);
      cityName = resolvedCity || `Location (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`;
    }

    // If lat/lon not provided, geocode city/town name
    if (!hasCoords) {
      const targetQuery = trimmedCity || 'New York';
      const resolved = await geocodeCityName(targetQuery);
      if (resolved) {
        latitude = resolved.latitude;
        longitude = resolved.longitude;
        cityName = resolved.cityName;
      } else if (trimmedCity) {
        throw new ApiError(
          404,
          `Could not find location "${trimmedCity}". Check spelling or try a nearby town/district.`
        );
      }
    }

    // Default to New York only when no city query or coordinates were given
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      latitude = 40.7128;
      longitude = -74.006;
      cityName = 'New York, US';
    }

    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=uv_index&timezone=auto`;
    const res = await fetch(weatherUrl);

    if (!res.ok) {
      throw new Error(`Open-Meteo returned status ${res.status}`);
    }

    const data = await res.json();
    const current = data.current || {};
    const code = current.weather_code ?? 0;
    const conditionInfo = WEATHER_CODE_MAP[code] || { label: 'Clear', icon: '☀️', condition: 'Clear' };

    // Get current hour's UV index if available
    let uvIndex = 4;
    if (data.hourly && Array.isArray(data.hourly.uv_index)) {
      const currentHour = new Date().getHours();
      uvIndex = Math.round(data.hourly.uv_index[currentHour] ?? 4);
    }

    const weatherPayload = {
      city: cityName,
      latitude,
      longitude,
      temp: Math.round(current.temperature_2m ?? 22),
      feelsLike: Math.round(current.apparent_temperature ?? 22),
      humidity: Math.round(current.relative_humidity_2m ?? 50),
      precipitation: Number((current.precipitation ?? 0).toFixed(1)),
      rainProb: current.precipitation > 0 ? 80 : 10,
      windSpeed: Math.round(current.wind_speed_10m ?? 10),
      uvIndex,
      weatherCode: code,
      condition: conditionInfo.condition,
      conditionLabel: conditionInfo.label,
      icon: conditionInfo.icon,
      isRainy: (current.precipitation ?? 0) > 0.5 || [51, 53, 55, 61, 63, 65, 80, 81, 82, 95].includes(code),
      isCold: (current.apparent_temperature ?? 22) < 14,
      isHot: (current.apparent_temperature ?? 22) > 26,
      fetchedAt: new Date().toISOString(),
    };

    weatherCache.set(cacheKey, { timestamp: Date.now(), data: weatherPayload });
    return weatherPayload;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.warn('Weather fetch error, using resilient fallback:', err.message);
    const fallback = {
      city: city || 'Local Climate',
      latitude: 40.71,
      longitude: -74.0,
      temp: 22,
      feelsLike: 22,
      humidity: 50,
      precipitation: 0,
      rainProb: 10,
      windSpeed: 10,
      uvIndex: 4,
      weatherCode: 0,
      condition: 'Pleasant',
      conditionLabel: 'Clear and pleasant',
      icon: '☀️',
      isRainy: false,
      isCold: false,
      isHot: false,
      fetchedAt: new Date().toISOString(),
    };
    return fallback;
  }
}

async function getWeatherByIp(clientIp = '') {
  try {
    const cleanIp = String(clientIp).replace(/^::ffff:/, '').trim();
    const isPrivate =
      !cleanIp ||
      cleanIp === '127.0.0.1' ||
      cleanIp === '::1' ||
      cleanIp.startsWith('10.') ||
      cleanIp.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(cleanIp);

    const lookupUrl = isPrivate
      ? 'https://ipwho.is/'
      : `https://ipwho.is/${encodeURIComponent(cleanIp)}`;
    const res = await fetch(lookupUrl);
    if (res.ok) {
      const geo = await res.json();
      if (geo && geo.success !== false && Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
        const label = geo.city
          ? `${geo.city}${geo.country_code ? `, ${geo.country_code}` : ''}`
          : '';
        const weather = await getLiveWeather({
          city: label,
          lat: geo.latitude,
          lon: geo.longitude,
        });
        return { ...weather, source: 'ip' };
      }
    }
  } catch (err) {
    console.warn('IP geolocation fallback failed:', err.message);
  }
  return await getLiveWeather({ city: 'Tinsukia' });
}

module.exports = {
  getLiveWeather,
  getWeatherByIp,
};
