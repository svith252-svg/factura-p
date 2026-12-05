# Factura-P Universal

The Expo Router application in this directory is the shared Android, iOS, and Web client.

## Run

```powershell
npm run web
npm run android
npm run ios
```

`npm run web` starts Metro on port `8082` and serves it through the local COOP/COEP proxy on port `8081`. The headers are required by the existing SQLite Web worker and `SharedArrayBuffer` support. Use this script for the development web app; opening Metro directly does not provide the required isolation headers.

Set `EXPO_PUBLIC_API_URL` to the backend `/api/v1` URL for the environment being used. Do not commit local `.env` files.

## Validation

```powershell
npx tsc --noEmit
npx expo export --platform web
```

Web uses the same Expo Router screens and API contracts as mobile. Native refresh tokens use SecureStore. On Web, the refresh token is held in an HttpOnly, SameSite=Lax cookie and access tokens remain in memory; auth tokens are not stored in localStorage. Local SQLite uses the web-compatible Expo SQLite adapter, while native clients retain the native adapter.
