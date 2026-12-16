import api from '../api/axios';

const STORAGE_KEY = 'weatherCity';

export function getSavedWeatherCity(fallback = 'Tinsukia') {
  try {
    return localStorage.getItem(STORAGE_KEY) || fallback;
  } catch {
    return fallback;
  }
}

export function saveWeatherCity(city) {
  try {
    if (city) localStorage.setItem(STORAGE_KEY, city);
  } catch {
    // ignore storage errors
  }
}

/**
 * Fetches live weather by browser GPS coordinates first, then falls back cleanly
 * to server IP geolocation if GPS is unavailable or blocked (e.g., Brave desktop).
 */
export function detectCurrentLocationWeather() {
  const fetchByIpFallback = async (reason = '') => {
    const res = await api.get('/weather/detect');
    const data = res.data?.data;
    if (data?.city) saveWeatherCity(data.city);
    return { weather: data, source: 'ip', notice: reason };
  };

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return fetchByIpFallback('Browser GPS unavailable; using approximate network location.');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await api.get(`/weather?lat=${latitude}&lon=${longitude}`);
          const data = res.data?.data;
          if (data?.city) saveWeatherCity(data.city);
          resolve({ weather: data, source: 'gps', notice: '' });
        } catch (err) {
          try {
            const fallback = await fetchByIpFallback('GPS weather lookup failed; using network location.');
            resolve(fallback);
          } catch {
            reject(err);
          }
        }
      },
      async (geoErr) => {
        const notice =
          geoErr?.code === 1
            ? 'GPS permission denied — showing approximate location from network.'
            : 'Device GPS unavailable — showing approximate location from network.';
        try {
          const fallback = await fetchByIpFallback(notice);
          resolve(fallback);
        } catch (err) {
          reject(err);
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  });
}
