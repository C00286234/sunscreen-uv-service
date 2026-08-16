# Sunscreen UV Service

A tiny Node.js app that checks the current UV index and reminds the user to use sunscreen when the index is at or above a configurable threshold.

It uses the free Open-Meteo forecast API at runtime and does not require an API key.

## Run

```bash
cd outputs/sunscreen-uv-service
cp .env.example .env
node --env-file=.env src/server.js
```

The app starts on `http://127.0.0.1:8787` by default.

In this Codex workspace, if `node` is not on your shell path, use:

```bash
/Users/folosiye./.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --env-file=.env src/server.js
```

## Configuration

Set these values in `.env` or your process environment:

```bash
PORT=8787
HOST=127.0.0.1
LATITUDE=37.7749
LONGITUDE=-122.4194
UV_THRESHOLD=3
CHECK_INTERVAL_MINUTES=60
NTFY_TOPIC=
NTFY_SERVER=https://ntfy.sh/
NTFY_TOKEN=
WEBHOOK_URL=
```

The threshold is inclusive. If `UV_THRESHOLD=3`, a UV index of `3.0` triggers a notification.

## App

Open the web UI:

```text
http://127.0.0.1:8787/
```

You can enter latitude, longitude, and a UV alert threshold in the app. The threshold is inclusive. If the threshold is `3`, a UV index of `3.0` triggers a sunscreen recommendation.

## Endpoints

```bash
curl http://localhost:8787/health
curl http://localhost:8787/api/config
curl "http://localhost:8787/api/check?latitude=37.7749&longitude=-122.4194&threshold=3"
```

`/api/check` immediately fetches the UV index and sends a notification if the threshold is met.

## Notifications

Every alert is written to the service logs.

### Phone alerts with ntfy

1. Install the ntfy app on your Android phone or iPhone.
2. Choose a long, private topic name and subscribe to it in the app.
3. Set `NTFY_TOPIC` to that exact topic name.
4. Leave `NTFY_SERVER=https://ntfy.sh/`, or change it if you use a self-hosted ntfy server.
5. Restart the service.

`NTFY_TOKEN` is optional and is only needed when your ntfy server requires authentication. When the UV index reaches the configured threshold, the service publishes a high-priority notification titled **Sunscreen reminder**.

If `WEBHOOK_URL` is set, the service also sends a JSON payload:

```json
{
  "type": "sunscreen_uv_alert",
  "uvIndex": 5.2,
  "threshold": 3,
  "forecastTime": "2026-06-28T12:00",
  "message": "UV index is 5.2..."
}
```

The message explains both what to do and why sunscreen matters: UV radiation can damage skin even on cool or cloudy days, increasing sunburn risk, premature skin aging, eye damage, and long-term skin cancer risk.

## Test

```bash
npm test
```

Or, with the bundled Node runtime:

```bash
/Users/folosiye./.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test
```
# sunscreen-uv-service

