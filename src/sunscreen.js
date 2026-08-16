const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

export function readConfig(env = process.env) {
  return {
    port: Number(env.PORT || 8787),
    host: env.HOST || "127.0.0.1",
    latitude: Number(env.LATITUDE || 37.7749),
    longitude: Number(env.LONGITUDE || -122.4194),
    threshold: Number(env.UV_THRESHOLD || 3),
    checkIntervalMinutes: Number(env.CHECK_INTERVAL_MINUTES || 60),
    webhookUrl: env.WEBHOOK_URL || "",
    ntfyTopic: env.NTFY_TOPIC || "",
    ntfyServer: env.NTFY_SERVER || "https://ntfy.sh/",
    ntfyToken: env.NTFY_TOKEN || ""
  };
}

export function validateConfig(config) {
  const errors = [];

  if (!Number.isFinite(config.port) || config.port < 1 || config.port > 65535) {
    errors.push("PORT must be a number between 1 and 65535.");
  }

  if (!config.host) {
    errors.push("HOST must not be empty.");
  }

  if (!Number.isFinite(config.latitude) || config.latitude < -90 || config.latitude > 90) {
    errors.push("LATITUDE must be a number between -90 and 90.");
  }

  if (!Number.isFinite(config.longitude) || config.longitude < -180 || config.longitude > 180) {
    errors.push("LONGITUDE must be a number between -180 and 180.");
  }

  if (!Number.isFinite(config.threshold) || config.threshold < 0) {
    errors.push("UV_THRESHOLD must be a non-negative number.");
  }

  if (!Number.isFinite(config.checkIntervalMinutes) || config.checkIntervalMinutes < 1) {
    errors.push("CHECK_INTERVAL_MINUTES must be at least 1.");
  }

  if (config.ntfyTopic) {
    try {
      new URL(config.ntfyServer);
    } catch {
      errors.push("NTFY_SERVER must be a valid URL when NTFY_TOPIC is set.");
    }
  }

  return errors;
}

export function validateCheckOptions(options) {
  const errors = [];

  if (!Number.isFinite(options.latitude) || options.latitude < -90 || options.latitude > 90) {
    errors.push("Latitude must be a number between -90 and 90.");
  }

  if (!Number.isFinite(options.longitude) || options.longitude < -180 || options.longitude > 180) {
    errors.push("Longitude must be a number between -180 and 180.");
  }

  if (!Number.isFinite(options.threshold) || options.threshold < 0 || options.threshold > 12) {
    errors.push("UV threshold must be a number between 0 and 12.");
  }

  return errors;
}

export function checkOptionsFromSearchParams(searchParams, defaults) {
  return {
    ...defaults,
    latitude: Number(searchParams.get("latitude") || defaults.latitude),
    longitude: Number(searchParams.get("longitude") || defaults.longitude),
    threshold: Number(searchParams.get("threshold") || defaults.threshold)
  };
}

export function buildForecastUrl({ latitude, longitude }) {
  const url = new URL(OPEN_METEO_URL);
  url.searchParams.set("latitude", String(latitude));
  url.searchParams.set("longitude", String(longitude));
  url.searchParams.set("hourly", "uv_index");
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "auto");
  return url;
}

export function currentUvFromForecast(forecast, now = new Date()) {
  const times = forecast?.hourly?.time;
  const values = forecast?.hourly?.uv_index;

  if (!Array.isArray(times) || !Array.isArray(values) || times.length !== values.length) {
    throw new Error("UV forecast response did not include matching hourly time and uv_index arrays.");
  }

  const currentHour = new Date(now);
  currentHour.setMinutes(0, 0, 0);

  let bestIndex = -1;
  let bestDistance = Infinity;

  for (let index = 0; index < times.length; index += 1) {
    const candidate = new Date(times[index]);
    const distance = Math.abs(candidate.getTime() - currentHour.getTime());

    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }

  if (bestIndex === -1 || values[bestIndex] == null) {
    throw new Error("No usable UV forecast value was found for the current hour.");
  }

  return {
    uvIndex: Number(values[bestIndex]),
    forecastTime: times[bestIndex]
  };
}

export function shouldNotify(uvIndex, threshold) {
  return Number(uvIndex) >= Number(threshold);
}

export function buildSunscreenMessage({ uvIndex, threshold, forecastTime }) {
  const roundedUv = Number(uvIndex).toFixed(1);
  const roundedThreshold = Number(threshold).toFixed(1);

  return [
    `UV index is ${roundedUv}, which is at or above your sunscreen threshold of ${roundedThreshold}.`,
    "Use broad-spectrum SPF 30+ sunscreen before going outside, and reapply every two hours or after swimming or sweating.",
    "Why it matters: UV radiation can damage skin even on cool or cloudy days, increasing sunburn risk, premature skin aging, eye damage, and long-term skin cancer risk.",
    `Forecast hour: ${forecastTime}`
  ].join(" ");
}

export function buildSafeUvMessage({ uvIndex, threshold, forecastTime }) {
  const roundedUv = Number(uvIndex).toFixed(1);
  const roundedThreshold = Number(threshold).toFixed(1);

  return [
    `UV index is ${roundedUv}, which is below your sunscreen alert threshold of ${roundedThreshold}.`,
    "You may still want sunscreen for long outdoor exposure, high altitudes, reflective surfaces, or sensitive skin.",
    `Forecast hour: ${forecastTime}`
  ].join(" ");
}

export async function fetchCurrentUv(config, fetchImpl = fetch) {
  const response = await fetchImpl(buildForecastUrl(config));

  if (!response.ok) {
    throw new Error(`UV forecast request failed with HTTP ${response.status}.`);
  }

  return currentUvFromForecast(await response.json());
}

export async function sendNotification(notification, config, fetchImpl = fetch) {
  console.log(`[sunscreen-alert] ${notification.message}`);

  const deliveredTo = ["console"];

  if (config.ntfyTopic) {
    const headers = { "content-type": "application/json" };

    if (config.ntfyToken) {
      headers.authorization = `Bearer ${config.ntfyToken}`;
    }

    const response = await fetchImpl(config.ntfyServer || "https://ntfy.sh/", {
      method: "POST",
      headers,
      body: JSON.stringify({
        topic: config.ntfyTopic,
        title: "Sunscreen reminder",
        message: notification.message,
        priority: 4,
        tags: ["sunny"]
      })
    });

    if (!response.ok) {
      throw new Error(`ntfy notification failed with HTTP ${response.status}.`);
    }

    deliveredTo.push("ntfy");
  }

  if (config.webhookUrl) {
    const response = await fetchImpl(config.webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(notification)
    });

    if (!response.ok) {
      throw new Error(`Webhook notification failed with HTTP ${response.status}.`);
    }

    deliveredTo.push("webhook");
  }

  return { deliveredTo };
}

export async function checkUvAndNotify(config, state = {}, fetchImpl = fetch) {
  const current = await fetchCurrentUv(config, fetchImpl);
  const aboveThreshold = shouldNotify(current.uvIndex, config.threshold);

  const result = {
    ...current,
    threshold: config.threshold,
    shouldNotify: aboveThreshold,
    notified: false,
    message: ""
  };

  if (!aboveThreshold) {
    result.message = buildSafeUvMessage({
      uvIndex: current.uvIndex,
      threshold: config.threshold,
      forecastTime: current.forecastTime
    });
    return result;
  }

  const alertKey = `${current.forecastTime}:${config.threshold}`;
  result.message = buildSunscreenMessage({
    uvIndex: current.uvIndex,
    threshold: config.threshold,
    forecastTime: current.forecastTime
  });

  if (state.lastAlertKey === alertKey) {
    result.skippedReason = "Already notified for this forecast hour and threshold.";
    return result;
  }

  await sendNotification({
    type: "sunscreen_uv_alert",
    uvIndex: current.uvIndex,
    threshold: config.threshold,
    forecastTime: current.forecastTime,
    message: result.message
  }, config, fetchImpl);

  state.lastAlertKey = alertKey;
  result.notified = true;
  return result;
}

