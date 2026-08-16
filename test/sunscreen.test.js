import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSunscreenMessage,
  buildSafeUvMessage,
  checkOptionsFromSearchParams,
  currentUvFromForecast,
  sendNotification,
  shouldNotify,
  validateCheckOptions,
  validateConfig
} from "../src/sunscreen.js";

test("validateConfig catches invalid values", () => {
  const errors = validateConfig({
    port: 70000,
    host: "127.0.0.1",
    latitude: 100,
    longitude: -200,
    threshold: -1,
    checkIntervalMinutes: 0
  });

  assert.equal(errors.length, 5);
});

test("currentUvFromForecast chooses the nearest forecast hour", () => {
  const current = currentUvFromForecast({
    hourly: {
      time: ["2026-06-28T09:00", "2026-06-28T10:00", "2026-06-28T11:00"],
      uv_index: [1.2, 4.8, 6.1]
    }
  }, new Date("2026-06-28T10:23:00"));

  assert.deepEqual(current, {
    uvIndex: 4.8,
    forecastTime: "2026-06-28T10:00"
  });
});

test("shouldNotify treats threshold as inclusive", () => {
  assert.equal(shouldNotify(3, 3), true);
  assert.equal(shouldNotify(2.9, 3), false);
});

test("buildSunscreenMessage explains why sunscreen matters", () => {
  const message = buildSunscreenMessage({
    uvIndex: 5,
    threshold: 3,
    forecastTime: "2026-06-28T12:00"
  });

  assert.match(message, /UV index is 5\.0/);
  assert.match(message, /SPF 30\+/);
  assert.match(message, /skin cancer risk/);
});

test("validateCheckOptions validates app input ranges", () => {
  assert.deepEqual(validateCheckOptions({
    latitude: 51.5,
    longitude: -0.1,
    threshold: 3
  }), []);

  assert.equal(validateCheckOptions({
    latitude: 91,
    longitude: 0,
    threshold: 13
  }).length, 2);
});

test("checkOptionsFromSearchParams overlays app input on defaults", () => {
  const params = new URLSearchParams("latitude=53.35&longitude=-6.26&threshold=4");
  const options = checkOptionsFromSearchParams(params, {
    latitude: 1,
    longitude: 2,
    threshold: 3,
    webhookUrl: "https://example.com"
  });

  assert.equal(options.latitude, 53.35);
  assert.equal(options.longitude, -6.26);
  assert.equal(options.threshold, 4);
  assert.equal(options.webhookUrl, "https://example.com");
});

test("buildSafeUvMessage explains below-threshold readings", () => {
  const message = buildSafeUvMessage({
    uvIndex: 1.4,
    threshold: 3,
    forecastTime: "2026-06-28T09:00"
  });

  assert.match(message, /below your sunscreen alert threshold/);
  assert.match(message, /long outdoor exposure/);
});

test("sendNotification publishes a phone-friendly ntfy message", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return { ok: true, status: 200 };
  };

  const result = await sendNotification({
    type: "sunscreen_uv_alert",
    uvIndex: 5,
    threshold: 3,
    forecastTime: "2026-06-28T12:00",
    message: "Use sunscreen now."
  }, {
    ntfyTopic: "private-sunscreen-topic",
    ntfyServer: "https://ntfy.sh/",
    ntfyToken: "secret-token",
    webhookUrl: ""
  }, fetchImpl);

  assert.equal(request.url, "https://ntfy.sh/");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.authorization, "Bearer secret-token");
  assert.deepEqual(JSON.parse(request.options.body), {
    topic: "private-sunscreen-topic",
    title: "Sunscreen reminder",
    message: "Use sunscreen now.",
    priority: 4,
    tags: ["sunny"]
  });
  assert.deepEqual(result.deliveredTo, ["console", "ntfy"]);
});

