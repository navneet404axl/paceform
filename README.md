# Paceform

A local dashboard for Garmin Connect and Strava. It shows training volume, pace and recovery trends and matches activities recorded by both services.

## Run locally

Use Node.js 22.21+ or 24.10+ and npm. From the project folder, run:

```sh
npm ci
cp -n .env.example .env
chmod 600 .env
npm start
```

Open [Paceform](http://127.0.0.1:4173). The dashboard shows sample data until you connect an account.

## Connect your accounts

Edit `.env` in the project root. You can connect either service independently. Save the file and reload the dashboard to see the connection options.

- **Garmin** — Create a [Personal API Key](https://connect.garmin.com/app/settings/personalApiToken) and paste it after `GARMIN_API_KEY=`. Open **Connect accounts → Garmin Connect → Connect Garmin**.
- **Strava** — Create an app in [Strava API settings](https://www.strava.com/settings/api). Use `http://127.0.0.1:4173` for the website and `127.0.0.1` for the authorization callback domain. Fill in `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`. Open **Connect accounts → Strava → Authorize on Strava** and grant activity access.

Paceform checks for updates every five minutes while the server runs. **Sync now** requests an immediate refresh.

## Local data

Git ignores `.env` and `.data/`. The server uses the credentials in `.env` for authentication. It saves synced activity and health data and Strava session tokens in `.data/accounts.json`. Both files contain readable text. Credentials entered directly in the connection form are also saved in that JSON file. Disconnecting clears the cached account data and tokens. Remove the corresponding entries from `.env` separately.
