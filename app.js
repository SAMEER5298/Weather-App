const state = {
  recent: loadRecent(),
  defaultCity: "New York",
};

const els = {
  form: document.getElementById("search-form"),
  input: document.getElementById("city-input"),
  locateBtn: document.getElementById("locate-btn"),
  recentList: document.getElementById("recent-list"),
  city: document.getElementById("city-name"),
  temp: document.getElementById("temp"),
  condition: document.getElementById("condition"),
  feelsLike: document.getElementById("feels-like"),
  humidity: document.getElementById("humidity"),
  wind: document.getElementById("wind"),
  hourly: document.getElementById("hourly-list"),
  daily: document.getElementById("daily-list"),
  status: document.getElementById("status"),
};

const WEATHER_MAP = {
  0: { label: "Clear Sky", icon: "☀️", theme: "weather-clear" },
  1: { label: "Mainly Clear", icon: "🌤️", theme: "weather-clear" },
  2: { label: "Partly Cloudy", icon: "⛅", theme: "weather-cloud" },
  3: { label: "Overcast", icon: "☁️", theme: "weather-cloud" },
  45: { label: "Fog", icon: "🌫️", theme: "weather-cloud" },
  48: { label: "Depositing Rime Fog", icon: "🌫️", theme: "weather-cloud" },
  51: { label: "Light Drizzle", icon: "🌦️", theme: "weather-rain" },
  53: { label: "Drizzle", icon: "🌦️", theme: "weather-rain" },
  55: { label: "Heavy Drizzle", icon: "🌧️", theme: "weather-rain" },
  61: { label: "Light Rain", icon: "🌧️", theme: "weather-rain" },
  63: { label: "Rain", icon: "🌧️", theme: "weather-rain" },
  65: { label: "Heavy Rain", icon: "⛈️", theme: "weather-rain" },
  71: { label: "Light Snow", icon: "🌨️", theme: "weather-snow" },
  73: { label: "Snow", icon: "🌨️", theme: "weather-snow" },
  75: { label: "Heavy Snow", icon: "❄️", theme: "weather-snow" },
  80: { label: "Rain Showers", icon: "🌦️", theme: "weather-rain" },
  81: { label: "Heavy Showers", icon: "🌧️", theme: "weather-rain" },
  82: { label: "Violent Showers", icon: "⛈️", theme: "weather-rain" },
  95: { label: "Thunderstorm", icon: "⛈️", theme: "weather-rain" },
  96: { label: "Thunderstorm + Hail", icon: "⛈️", theme: "weather-rain" },
  99: { label: "Severe Thunderstorm + Hail", icon: "⛈️", theme: "weather-rain" },
};

initialize();

function initialize() {
  renderRecent();
  bindEvents();
  tryInitialLoad();
}

function bindEvents() {
  els.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const city = els.input.value.trim();
    if (!city) return;
    await fetchByCity(city, true);
  });

  els.locateBtn.addEventListener("click", async () => {
    if (!navigator.geolocation) {
      setStatus("Geolocation is not supported in this browser.", true);
      return;
    }
    setStatus("Requesting your location...");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        await fetchAndRenderWeather({
          lat: latitude,
          lon: longitude,
          label: "My Location",
          saveRecent: false,
        });
      },
      () => {
        setStatus("Location access denied. Showing default city.", true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

async function tryInitialLoad() {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        await fetchAndRenderWeather({
          lat: latitude,
          lon: longitude,
          label: "My Location",
          saveRecent: false,
        });
      },
      async () => {
        await fetchByCity(state.defaultCity, false);
      },
      { timeout: 8000 }
    );
    return;
  }
  await fetchByCity(state.defaultCity, false);
}

async function fetchByCity(city, saveRecent) {
  setStatus("Finding city...");
  try {
    const geo = await fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
    const match = geo?.results?.[0];
    if (!match) {
      throw new Error("City not found. Try a more specific name.");
    }
    const label = `${match.name}${match.country ? `, ${match.country}` : ""}`;
    await fetchAndRenderWeather({
      lat: match.latitude,
      lon: match.longitude,
      label,
      saveRecent,
    });
  } catch (error) {
    useCachedFallback(city);
    setStatus(error.message || "Unable to fetch city weather right now.", true);
  }
}

async function fetchAndRenderWeather({ lat, lon, label, saveRecent }) {
  setStatus("Fetching live weather...");
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=7&timezone=auto`;
    const weatherData = await fetchJSON(url);
    renderWeather(label, weatherData);
    cacheWeather(label, weatherData);
    if (saveRecent) addRecent(label);
    setStatus(`Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
  } catch {
    useCachedFallback(label);
    setStatus("No internet. Showing last cached weather if available.", true);
  }
}

function renderWeather(label, data) {
  const current = data.current;
  const weather = toWeather(current.weather_code);
  document.body.className = weather.theme;

  els.city.textContent = label;
  els.temp.textContent = `${Math.round(current.temperature_2m)}°C`;
  els.condition.textContent = `${weather.icon} ${weather.label}`;
  els.feelsLike.textContent = `${Math.round(current.apparent_temperature)}°C`;
  els.humidity.textContent = `${Math.round(current.relative_humidity_2m)}%`;
  els.wind.textContent = `${Math.round(current.wind_speed_10m)} km/h`;

  renderHourly(data);
  renderDaily(data);
}

function renderHourly(data) {
  const now = data.current.time;
  const times = data.hourly.time;
  const temps = data.hourly.temperature_2m;
  const codes = data.hourly.weather_code;
  const startIndex = Math.max(times.indexOf(now), 0);
  const range = Array.from({ length: 24 }, (_, i) => startIndex + i).filter((i) => i < times.length);

  els.hourly.innerHTML = range
    .map((index) => {
      const hour = new Date(times[index]).toLocaleTimeString([], { hour: "numeric" });
      const weather = toWeather(codes[index]);
      return `
        <article class="hourly-item">
          <p>${hour}</p>
          <p>${weather.icon}</p>
          <p><strong>${Math.round(temps[index])}°</strong></p>
        </article>
      `;
    })
    .join("");
}

function renderDaily(data) {
  const days = data.daily.time;
  const max = data.daily.temperature_2m_max;
  const min = data.daily.temperature_2m_min;
  const codes = data.daily.weather_code;

  els.daily.innerHTML = days
    .map((date, i) => {
      const day = new Date(date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      const weather = toWeather(codes[i]);
      return `
        <article class="daily-item">
          <p>${day}</p>
          <p>${weather.icon} ${weather.label}</p>
          <p class="high-low"><strong>${Math.round(max[i])}°</strong> / ${Math.round(min[i])}°</p>
        </article>
      `;
    })
    .join("");
}

function toWeather(code) {
  return WEATHER_MAP[code] || { label: "Unknown", icon: "🌡️", theme: "weather-default" };
}

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`API error: ${response.status}`);
  }
  return response.json();
}

function setStatus(message, isError = false) {
  els.status.textContent = message;
  els.status.className = `status${isError ? " error" : ""}`;
}

function loadRecent() {
  try {
    return JSON.parse(localStorage.getItem("recent_searches")) || [];
  } catch {
    return [];
  }
}

function saveRecent() {
  localStorage.setItem("recent_searches", JSON.stringify(state.recent));
}

function addRecent(label) {
  state.recent = [label, ...state.recent.filter((item) => item !== label)].slice(0, 5);
  saveRecent();
  renderRecent();
}

function renderRecent() {
  if (!state.recent.length) {
    els.recentList.innerHTML = `<span class="small-title">No recent searches yet.</span>`;
    return;
  }
  els.recentList.innerHTML = state.recent
    .map((item) => `<button class="chip" type="button" data-city="${item}">${item}</button>`)
    .join("");
  els.recentList.querySelectorAll(".chip").forEach((button) => {
    button.addEventListener("click", async () => {
      await fetchByCity(button.dataset.city, true);
    });
  });
}

function cacheWeather(label, weatherData) {
  const key = cacheKey(label);
  const payload = { timestamp: Date.now(), label, weatherData };
  localStorage.setItem(key, JSON.stringify(payload));
}

function useCachedFallback(label) {
  const payload = readCache(label);
  if (!payload) return;
  renderWeather(payload.label, payload.weatherData);
}

function readCache(label) {
  try {
    const raw = localStorage.getItem(cacheKey(label));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function cacheKey(label) {
  return `weather_cache_${label.toLowerCase()}`;
}
