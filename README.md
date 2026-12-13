# NIGHTCHAT

Cross-platform messenger project. This repository starts with a deployable API foundation and a native Android client scaffold.

## Project layout

- `backend/` — FastAPI REST/WebSocket service.
- `android/` — native Android app (Kotlin + Jetpack Compose).
- `docker-compose.yml` — local PostgreSQL + API development environment.

## Run the backend locally

1. Install Docker Desktop.
2. Copy `.env.example` to `.env` and set a long random `APP_SECRET`.
3. Run `docker compose up --build`.
4. API docs: http://localhost:8000/docs

The included backend is an MVP foundation, not a production-hardened messenger. Before public launch, configure HTTPS, backups, rate limits, abuse reporting/moderation, monitoring, privacy policy, and a proper deployment database. Messages are not end-to-end encrypted in this starter.

## Android

Open the `android/` directory in Android Studio (current stable). Set `API_BASE_URL` in `android/app/build.gradle.kts` to your deployed HTTPS API URL before building. Build > Generate Signed Bundle / APK creates a distributable APK. Google Play publishing requires a developer account.

## Planned platform releases

- Android: native APK/AAB
- iOS: native SwiftUI client (requires macOS/Xcode and Apple Developer distribution for App Store)
- Windows/macOS/Linux: desktop client
- Web: browser client

A release is only available after it is built, tested, signed where required, and published. No release binaries are included yet.
