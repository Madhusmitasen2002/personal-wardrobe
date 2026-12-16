const router = require('express').Router();
const asyncHandler = require('../../middleware/async.middleware');
const ApiResponse = require('../../utils/ApiResponse');
const { getLiveWeather, getWeatherByIp } = require('../../services/weather.service');

router.get(
  '/detect',
  asyncHandler(async (req, res) => {
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp = Array.isArray(forwarded)
      ? forwarded[0]
      : typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || '';
    const weather = await getWeatherByIp(rawIp);
    return res.status(200).json(new ApiResponse(200, weather, 'Detected location weather retrieved'));
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { city, lat, lon } = req.query;
    const parsedLat = lat !== undefined && lat !== '' ? parseFloat(lat) : undefined;
    const parsedLon = lon !== undefined && lon !== '' ? parseFloat(lon) : undefined;
    const weather = await getLiveWeather({
      city: city || (Number.isFinite(parsedLat) ? '' : 'New York'),
      lat: Number.isFinite(parsedLat) ? parsedLat : undefined,
      lon: Number.isFinite(parsedLon) ? parsedLon : undefined,
    });

    return res.status(200).json(new ApiResponse(200, weather, 'Live weather retrieved'));
  })
);

module.exports = router;
