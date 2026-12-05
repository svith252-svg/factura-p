# Factura-P

Factura-P has one client application: [frontend/](./frontend/), built with Expo Router for Android, iOS, and Web. The former `web-admin/` client has been retired.

## Run the client

```powershell
cd frontend
npm install
npm run web
```

`npm run web` serves Expo Web at `http://localhost:8081` through the COOP/COEP proxy and runs Metro on port `8082`. Start native clients with `npm run android` or `npm run ios` from `frontend/`.

The client expects the API at `http://localhost:5151/api/v1` for local development. Configure `EXPO_PUBLIC_API_URL` in the local, untracked `frontend/.env` when needed. The backend requires its configured database and environment settings; see [backend/.env.example](./backend/.env.example).

## Validate the client

Run these commands from `frontend/`:

```powershell
npx tsc --noEmit
npx expo export --platform web
npm test -- --watchAll=false
```

The repository has no root JavaScript package manifest; client scripts are defined in [frontend/package.json](./frontend/package.json). More client-specific setup is documented in [frontend/README.md](./frontend/README.md).
