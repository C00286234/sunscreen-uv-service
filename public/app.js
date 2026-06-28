const form = document.querySelector("#uv-form");
const latitudeInput = document.querySelector("#latitude");
const longitudeInput = document.querySelector("#longitude");
const thresholdInput = document.querySelector("#threshold");
const thresholdOutput = document.querySelector("#threshold-output");
const uvValue = document.querySelector("#uv-value");
const meter = document.querySelector("#meter");
const statusPill = document.querySelector("#status-pill");
const recommendationTitle = document.querySelector("#recommendation-title");
const recommendationMessage = document.querySelector("#recommendation-message");
const metaThreshold = document.querySelector("#meta-threshold");
const metaTime = document.querySelector("#meta-time");
const submitButton = form.querySelector("button");

function formatNumber(value, digits = 1) {
  return Number(value).toFixed(digits);
}

function formatForecastTime(value) {
  if (!value) {
    return "--";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function updateThresholdOutput() {
  thresholdOutput.value = formatNumber(thresholdInput.value);
}

function setLoading(isLoading) {
  submitButton.disabled = isLoading;
  submitButton.textContent = isLoading ? "Checking..." : "Check UV now";
}

function renderError(message) {
  statusPill.textContent = "Needs attention";
  statusPill.classList.add("alert");
  recommendationTitle.textContent = "Unable to check UV right now.";
  recommendationMessage.textContent = message;
}

function renderResult(result) {
  const uv = formatNumber(result.uvIndex);

  uvValue.textContent = uv;
  metaThreshold.textContent = formatNumber(result.threshold);
  metaTime.textContent = formatForecastTime(result.forecastTime);
  recommendationMessage.textContent = result.message;

  if (result.shouldNotify) {
    statusPill.textContent = result.notified ? "Sunscreen alert sent" : "Sunscreen recommended";
    statusPill.classList.add("alert");
    recommendationTitle.textContent = "Use sunscreen before going outside.";
    meter.style.background = "#50302a";
    return;
  }

  statusPill.textContent = "Below threshold";
  statusPill.classList.remove("alert");
  recommendationTitle.textContent = "No sunscreen alert at this threshold.";
  meter.style.background = "#15353a";
}

async function loadDefaults() {
  const response = await fetch("/api/config");

  if (!response.ok) {
    throw new Error("Could not load app defaults.");
  }

  const defaults = await response.json();
  latitudeInput.value = defaults.latitude;
  longitudeInput.value = defaults.longitude;
  thresholdInput.value = defaults.threshold;
  updateThresholdOutput();
}

async function checkUv() {
  const params = new URLSearchParams({
    latitude: latitudeInput.value,
    longitude: longitudeInput.value,
    threshold: thresholdInput.value
  });

  setLoading(true);

  try {
    const response = await fetch(`/api/check?${params}`);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || result.errors?.join(" ") || "UV check failed.");
    }

    renderResult(result);
  } catch (error) {
    renderError(error.message);
  } finally {
    setLoading(false);
  }
}

thresholdInput.addEventListener("input", updateThresholdOutput);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  checkUv();
});

loadDefaults()
  .then(checkUv)
  .catch((error) => {
    renderError(error.message);
  });
