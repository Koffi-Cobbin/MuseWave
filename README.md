# MuseWave 🎵

> **Music for the next fave.**  
> A home for indie artists to upload tracks, share releases, and help listeners discover new music — zero gatekeepers.

[![Tech Stack](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vitejs.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Django REST](https://img.shields.io/badge/Django%20REST-092E20?logo=django&logoColor=white)](https://www.django-rest-framework.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**Live app:** [muse-wave.web.app](https://muse-wave.web.app) (Firebase Hosting)

---

## Screenshots

<p align="center">
  <img src="MuseWave.png" alt="MuseWave Homepage" width="700" />
</p>

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Available Scripts](#available-scripts)
- [Environment Variables](#environment-variables)
- [Routes](#routes)
- [Frontend Overview](#frontend-overview)
- [Local Library, Offline & PWA](#local-library-offline--pwa)
- [API Integration](#api-integration)
- [Authentication](#authentication)
- [Music Player & Play Measurement](#music-player--play-measurement)
- [Playlists, Albums & Sharing](#playlists-albums--sharing)
- [Analytics](#analytics)
- [Testing](#testing)
- [Known Issues](#known-issues)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [License](#license)

---

## Features

### 🎵 Tracks & Albums
- Upload audio files with rich metadata (title, artist, original artist, genres, mood, tags, BPM, key, lyrics, cover art, video URL)
- Multi-genre support with automatic genre catalogue creation
- Edit and delete tracks with ownership enforcement
- Track visibility (`public` / `private`) with per-user sharing for private tracks
- Album management: create albums, order tracks, view album detail, share albums with users (`view` / `edit`)
- Upload audio to a publish queue when working offline; publish when back online

### 🎧 Music Player
- Persistent bottom player bar with play/pause, seek, skip, volume, and repeat/loop support
- Full-screen **PlayScreen** with album art, lyrics display, and sharing actions
- Queue management — play next, previous, insert next, and queue sheet
- Media Session integration and keyboard shortcuts
- Platform-aware playback strategies (desktop, iOS, Android)
- Like, download, share, and add to playlist directly from the player
- **Verified listening measurement** — a qualified stream is recorded after 30s of real listening (or half the duration for tracks ≤60s), deduplicated by `clientPlayId`, with one backend `Play` row per playback instance

### 📚 Local Library & Offline Downloads
- **Local library (`/library`)**: import audio files from your device (MP3, M4A, AAC, FLAC, OGG, Opus, WAV, WebM) into IndexedDB — files never leave the browser
- Extract metadata, edit local track details, search, sort, and play local tracks through the same player
- Device-local playlists with create/edit/delete
- Push imported tracks to MuseWave through a publish queue
- **Offline downloads (`/downloads`)**: save remote tracks (audio + cover) to IndexedDB, track storage usage, reorder downloads, play offline
- Online/offline detection with an offline banner; downloaded tracks remain playable without a connection

### 📱 PWA
- Web app manifest + service worker (`/sw.js`) for installable, standalone app behaviour
- Theme colour, Apple touch icons, Open Graph and Twitter cards
- In-app update detection + **Refresh app** control (sidebar and mobile account sheet) so installed PWAs can load new deploys without reinstalling

### 📋 Playlists
- Full CRUD: create, rename, delete playlists
- Add, remove, and reorder tracks
- **Collaborative sharing** — share playlists with specific users (`view` / `edit`) or via a public link token
- Shared-with-me and shared-by-me views; shared playlist page needs no login
- Private tracks inside playlists respect visibility rules

### 🎨 Artist Profiles & Dashboard
- Dedicated artist pages with bio, stats, social links, latest release, search/sort/paginated track listing, and albums
- **Artist dashboard (`/dashboard`)**: track count and visibility stats, All/Public/Private filters, inline visibility toggle, share private tracks, refresh
- Profile customization (avatar, header image, location, website, social links)
- **My Tracks (`/tracks`)** and **My Albums (`/albums`)** management pages

### 🔍 Discover & Search
- Home page with featured track, new releases carousel, trending artists, and recently played
- Browse all tracks with sorting (Latest, Most Played, Most Liked) and pagination
- Genre filtering, mood/tag filters, and debounced search across tracks and artists
- Charts and new-release surfaces powered by the Django API

### 👥 Social Features
- Follow/unfollow artists
- Like/unlike tracks
- In-app **notifications** (bell with unread count) for new releases from followed artists and content shared with you
- Email verification and password reset flows
- JWT authentication with automatic token refresh

### 📊 Analytics
- **Creator statistics** (from the Django backend): per-track daily plays, unique listeners, average listen duration, completion rate; per-user totals for tracks, plays, likes, downloads, followers, and monthly listeners — surfaced on artist and dashboard pages
- **First-party aggregate operational counters** (backend): anonymous daily counts of successful API route/method usage for all visitors, including analytics decliners; no user IDs, IP addresses, user agents, content IDs, request bodies or query strings. New Play/Download rows omit raw IP/UA by default
- **Optional product analytics (GA4 via Google Tag Manager)**: strictly opt-in, consent-gated event tracking for consented acquisition/geography/device/page/search/funnel insight; complementary to backend data, not the primary engagement source
- **Privacy page** (`/privacy`): separates always-on service/creator data and aggregate measurement from optional GA4, with allow/decline/withdraw controls
- See [`docs/analytics/README.md`](docs/analytics/README.md) and [`docs/analytics/FIRST_PARTY_MEASUREMENT.md`](docs/analytics/FIRST_PARTY_MEASUREMENT.md) for the full measurement spec, privacy map, draft LIA, verification report, and current go/no-go status

### 🎨 Design
- **"Dark Future Studio"** theme — deep charcoal backgrounds, emerald/cyan accents, glassmorphism surfaces
- Responsive design — mobile bottom navigation + account sheet, desktop sidebar layout
- Smooth animations powered by Framer Motion
- shadcn/ui component library with Radix UI primitives

---

## Tech Stack

### Frontend
| Category | Technology |
|----------|-----------|
| **Core** | [React 19](https://react.dev/), [TypeScript 5.6](https://www.typescriptlang.org/), [Vite 7](https://vitejs.dev/) |
| **Routing** | [Wouter](https://github.com/molefrog/wouter) — minimal client-side router |
| **Server State** | [TanStack React Query](https://tanstack.com/query/latest) |
| **UI Components** | [shadcn/ui](https://ui.shadcn.com/) (New York style), [Radix UI](https://www.radix-ui.com/) primitives |
| **Styling** | [Tailwind CSS v4](https://tailwindcss.com/), CSS variables design tokens |
| **Animation** | [Framer Motion](https://www.framer.com/motion/) |
| **Forms & Validation** | [React Hook Form](https://react-hook-form.com/) + [Zod](https://zod.dev/) |
| **Icons** | [Lucide React](https://lucide.dev/), [React Icons](https://react-icons.github.io/react-icons/) |
| **Rich Text** | [Tiptap](https://tiptap.dev/) (lyrics editor), [DOMPurify](https://github.com/cure53/DOMPurify) |
| **Charts** | [Recharts](https://recharts.org/) |
| **Carousel** | [Embla Carousel](https://www.embla-carousel.com/) |
| **Toast** | [Sonner](https://sonner.emilkowal.ski/) |
| **Offline / Storage** | [IndexedDB via `idb`](https://github.com/jakearchibald/idb), Service Worker, Web App Manifest |
| **Local Metadata** | [`music-metadata`](https://github.com/Borewit/music-metadata) |
| **Testing** | [Vitest](https://vitest.dev/) + [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB), [Playwright](https://playwright.dev/) |

### Backend & Hosting
| Category | Technology |
|----------|-----------|
| **API** | Separate [Django REST Framework](https://www.django-rest-framework.org/) service (see [`../Backend/README.md`](../Backend/README.md)) |
| **Local Dev Server** | [Express 5](https://expressjs.com/) + Vite middleware — serves the SPA only; all data routes live in Django |
| **Production Hosting** | [Firebase Hosting](https://firebase.google.com/docs/hosting) (static SPA with rewrite to `/index.html`) |
| **Optional Node Server** | Express static server for hosting outside Firebase (`npm start`) |
| **Analytics** | First-party backend service/creator stats + anonymous daily aggregate counters; optional GA4 (`G-M68ZW4NXEG`) delivered through Google Tag Manager (`GTM-T3DZB93N`) only after consent |

---

## Architecture

```
+---------------------------------------------------------------------+
|                            Browser                                  |
|  +---------------------------------------------------------------+  |
|  |                    React SPA (Vite 7, PWA)                    |  |
|  |  AuthContext | PlayerContext | PlaylistContext                |  |
|  |  OfflineContext | LocalLibraryContext | AnalyticsProvider      |  |
|  |                                                               |  |
|  |  Pages (Wouter Router)                                        |  |
|  |  Home | Discover | Tracks | Upload | Artist | Dashboard       |  |
|  |  Playlists | PlaylistDetail | SharedPlaylist | My Albums      |  |
|  |  AlbumDetail | Downloads | Library | LocalPlaylistDetail     |  |
|  |  VerifyEmail | ResetPassword | Privacy | 404                   |  |
|  |                                                               |  |
|  |  API Client (apiRequestJson)                                  |  |
|  |  ~ snake_case <-> camelCase auto-transformation              |  |
|  |  ~ JWT Bearer token injection + automatic 401 refresh        |  |
|  |                                                               |  |
|  |  IndexedDB: offline downloads, local library, publish queue   |  |
|  |  Analytics: consent-gated GTM/GA4 (no request before opt-in)  |  |
|  +------------------------------+--------------------------------+  |
+---------------------------------|-----------------------------------+
                                  | HTTPS
+---------------------------------v-----------------------------------+
|              Django REST Framework API                             |
|         https://kofficobbin.pythonanywhere.com                     |
|                                                                    |
|  Users & Auth | Tracks & Albums | Playlists | Sharing              |
|  Social (Likes/Follows/Notifications) | Search | Analytics        |
|  Creator stats | Daily aggregate counters (no identifiers) | Usage  |
|  Featured Tracks | Shazam/MusicBrainz recognition                  |
|  FileForge (audio/image CDN) | SQLite (default)                    |
+--------------------------------------------------------------------+

Primary measurement path (always on for all visitors):
API request -> Django service records + anonymous DailyUsageMetric counters (route/method/day only)

Optional analytics path (only after explicit opt-in):
Browser dataLayer -> GTM (GTM-T3DZB93N) -> GA4 (G-M68ZW4NXEG)
```

### Key Design Decisions

1. **Separated Backend**: All application data lives in the Django REST API. The Express server in this folder only serves the built SPA in production (or runs Vite middleware in development); it has no local database or API routes.

2. **Case Transformation Layer**: The Django API uses `snake_case` while the React app uses `camelCase`. `apiRequestJson` converts request bodies (`camelCase` → `snake_case`) and response bodies (`snake_case` → `camelCase`).

3. **JWT Auto-Refresh**: If an API call returns a 401, the client attempts a token refresh using the stored refresh token and retries transparently.

4. **Context-Driven State**: Auth, Player, Playlist, Offline, Local Library, and Analytics are React Context providers.

5. **Device-First Offline Data**: Offline downloads and the local library live in IndexedDB. Local files are never uploaded unless the user explicitly publishes them.

6. **Consent-Gated Analytics + First-Party Measurement**: Backend service records and anonymous daily API counters are the primary engagement measurement for all visitors. GTM/GA4 scripts are not injected until the user accepts analytics; declining or withdrawing leaves the app fully functional with zero Google requests or `_ga` cookies and does not disable service/creator data.

---

## Project Structure

```
Frontend/
├── client/
│   ├── index.html                   # SPA shell: PWA meta, manifest, service worker registration
│   ├── public/                      # Static PWA assets (manifest.json, sw.js, icons, OG image)
│   └── src/
│       ├── components/
│       │   ├── ui/                  # shadcn/ui primitives
│       │   ├── albums/              # ShareAlbumModal
│       │   ├── library/             # Local import, local playlists, publish queue, push dialogs
│       │   ├── playlists/           # Playlist cards/modals, track actions menu
│       │   ├── tracks/              # ShareTrackModal, TrackEditDialog
│       │   ├── AnalyticsProvider.tsx
│       │   ├── AnalyticsConsentBanner.tsx
│       │   ├── BottomNav.tsx        # Mobile bottom nav + account sheet
│       │   ├── FeaturedSection.tsx
│       │   ├── LoginModal.tsx / LoginDialog.tsx
│       │   ├── LyricsEditor.tsx     # Tiptap lyrics editor
│       │   ├── NotificationBell.tsx
│       │   ├── PlayerBar.tsx        # Persistent audio player + play-session tracking
│       │   ├── PlayScreen.tsx       # Full-screen player
│       │   ├── QueueSheet.tsx
│       │   ├── RecentlyPlayed.tsx
│       │   ├── NewReleasesCarousel.tsx
│       │   ├── SearchFilter.tsx
│       │   ├── SidebarNav.tsx       # Desktop sidebar
│       │   ├── TrackCard.tsx
│       │   └── ...
│       ├── contexts/
│       │   ├── auth-context.tsx     # JWT authentication state
│       │   ├── player-context.tsx   # Player state & queue
│       │   ├── playlist-context.tsx # Playlist CRUD & sharing
│       │   ├── offline-context.tsx  # Offline downloads, online status, storage
│       │   └── local-library-context.tsx # Device-local import, playlists, publish queue
│       ├── hooks/                   # Search tracking, media session, local import, offline audio, shared-by/with
│       ├── lib/
│       │   ├── analytics/           # Consent-gated GA4 client, events, sanitizer, consent store
│       │   ├── apiConfig.ts         # API endpoint map
│       │   ├── queryClient.ts       # API client with JWT + case transform
│       │   ├── caseTransform.ts     # snake_case ↔ camelCase utilities
│       │   ├── offlineDb.ts / offlineStorage.ts / blobUrlCache.ts
│       │   ├── localImport.ts / localLibraryStorage.ts / localLibrarySync.ts
│       │   ├── publishQueue.ts / pushOnline.ts / audioMetadata.ts
│       │   └── trackEdit.ts / utils.ts
│       ├── pages/                   # Route components (see Routes)
│       ├── playback/                # Verified listening tracker + platform playback strategies
│       ├── App.tsx                  # Root providers and router
│       ├── main.tsx                 # Entry point
│       └── index.css                # Global styles & design tokens
├── server/                          # Express static/Vite server (no API routes)
├── shared/                          # Zod schemas shared between client & server
├── script/                          # Build script + GA4 audit/reconciliation scripts
├── e2e/                             # Playwright analytics suite
├── docs/
│   ├── analytics/                   # GA4 measurement spec, first-party measurement/LIA draft, privacy, verification, dashboard docs
│   ├── BACKEND_API_DOCUMENTATION.md
│   └── ...                          # Feature plans and progress logs
├── dist/                            # Build output (client -> dist/public, server -> dist/index.cjs)
├── .env / .env.example / .env.test  # Root env loaded by Vite (envDir)
├── firebase.json / .firebaserc      # Firebase Hosting config (project: muse-wave)
└── package.json
```

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) >= 20.x
- npm
- Access to the Django REST backend (hosted at `https://kofficobbin.pythonanywhere.com`, or run the local backend from `../Backend`)

### Installation

```bash
git clone <repo-url>
cd Frontend
npm install
```

### Configuration

Copy `.env.example` to `.env` in this folder (the `Frontend/` root — Vite `envDir` points here):

```env
VITE_API_URL=https://kofficobbin.pythonanywhere.com
```

Analytics is optional and no-op unless both GA IDs are present. See [Environment Variables](#environment-variables).

### Development

```bash
# Recommended: Vite dev server only (port 5000)
npm run dev:client

# Or full Express + Vite middleware (POSIX shell syntax for NODE_ENV)
npm run dev
```

The app is available at `http://localhost:5000`.

### Production Build

```bash
npm run build

# Optional: serve locally with the bundled Express static server
npm start

# Or deploy to Firebase Hosting
firebase deploy --only hosting
```

---

## Available Scripts

| Script | Command | Description |
|--------|---------|-------------|
| `dev:client` | `vite dev --port 5000` | Start the Vite dev server (standalone frontend) |
| `dev` | `NODE_ENV=development tsx server/index.ts` | Start Express + Vite middleware (use a POSIX shell, or set `NODE_ENV` manually on Windows) |
| `build` | `tsx script/build.ts` | Build client to `dist/public` + bundle Express server to `dist/index.cjs` |
| `start` | `cross-env NODE_ENV=production node dist/index.cjs` | Serve the built SPA through the Express server |
| `check` | `tsc` | Type-check (currently reports pre-existing errors — see [Known Issues](#known-issues)) |
| `test` | `vitest run` | Run unit tests (uses `.env.test` with fake analytics IDs) |
| `test:watch` | `vitest` | Run unit tests in watch mode |
| `e2e` | `playwright test` | Run all Playwright specs |
| `e2e:analytics` | `playwright test e2e/analytics.spec.ts` | Run the analytics browser suite |
| `ga4:audit` | `node script/ga4-audit.mjs` | Read-only GA4 Admin API audit (needs service-account key outside the repo) |

---

## Environment Variables

All variables are read from the `Frontend/` root `.env` (Vite `envDir`). Production builds should get these from the build environment, not from a developer's `.env`.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `VITE_API_URL` | Yes | `https://kofficobbin.pythonanywhere.com` in `.env.example` | Base URL for the Django REST API |
| `VITE_GA_MEASUREMENT_ID` | No | — | GA4 web-stream measurement ID (`G-…`); also used for the `ga-disable-<ID>` kill switch |
| `VITE_GTM_CONTAINER_ID` | No | — | GTM web container ID (`GTM-…`); loads the GA4 config + event tags |
| `VITE_GA_DEBUG` | No | unset | `1` enables verbose client logging + GA4 `debug_mode` (DebugView) |
| `VITE_GA_ALLOW_DEV` | No | unset | `1` allows analytics outside production builds (only for local Playwright runs; never public previews) |
| `PORT` | No | `5000` | Port for the bundled Express server (`npm run dev` / `npm start`) |

Without both `VITE_GA_MEASUREMENT_ID` and `VITE_GTM_CONTAINER_ID`, the analytics layer is a complete no-op (no script, no requests, no cookies). Analytics is production-only unless `VITE_GA_ALLOW_DEV=1`.

Test-only IDs live in `.env.test` (`G-TEST000001` / `GTM-TEST0001`) so unit and Playwright runs never depend on real property IDs.

---

## Routes

| Route | Page Component | Description |
|-------|---------------|-------------|
| `/` | `Home` | Landing page: featured track, new releases, latest tracks, trending artists, recently played |
| `/discover` | `Discover` | Browse all tracks with genre filters, sorting, and pagination |
| `/tracks` | `Tracks` | Manage your uploaded tracks (signed-in) |
| `/upload` | `Upload` | Track upload form with metadata, visibility, and optional recognition |
| `/artist/:slug` | `Artist` | Artist profile with stats, latest release, searchable/sortable tracks, albums |
| `/playlists` | `Playlists` | User playlists + shared-with-me / shared-by-me views |
| `/playlists/:id` | `PlaylistDetail` | Single playlist with track listing and sharing controls |
| `/playlists/link/:token` | `SharedPlaylist` | Public shared playlist view (no login required) |
| `/albums` | `MyAlbums` | Manage your albums (signed-in) |
| `/albums/:id` | `AlbumDetail` | Album detail with ordered tracks and sharing |
| `/dashboard` | `Dashboard` | Artist dashboard: track stats, visibility filters, inline toggles, sharing |
| `/downloads` | `Downloads` | Offline-downloaded tracks, storage usage, and management |
| `/library` | `Library` | Device-local music library: import, search/sort, local playlists, publish queue |
| `/library/playlists/:id` | `LocalPlaylistDetail` | Device-local playlist detail |
| `/verify-email/:uidb64/:token` | `VerifyEmail` | Email verification handler |
| `/reset-password/:uid/:token` | `ResetPassword` | Password reset form |
| `/privacy` | `Privacy` | Privacy & analytics page: status, allow/decline/withdraw controls, service-data vs optional-GA4 data map |
| `*` | `NotFound` | 404 page |

---

## Frontend Overview

### State Management

Providers are nested in `App.tsx`:

1. **AnalyticsProvider** — boots the consent-gated analytics client and emits SPA `page_view` events on route changes.
2. **AuthContext** (`auth-context.tsx`) — login/signup/logout, user profile, JWT tokens in `localStorage`, token refresh and session restoration.
3. **PlayerContext** (`player-context.tsx`) — active track, playback state, queue, next/previous, insert-next, offline-aware playback.
4. **PlaylistContext** (`playlist-context.tsx`) — playlist CRUD, track add/remove/reorder, direct shares and link sharing.
5. **OfflineProvider** (`offline-context.tsx`) — downloaded tracks in IndexedDB, download progress, storage quota, online/offline state, reorder/remove.
6. **LocalLibraryProvider** (`local-library-context.tsx`) — device-local track import, metadata, local playlists, publish queue.

### Custom Components

- **PlayerBar** — fixed bottom player with play/pause, seek, queue, volume, like/download/share, and verified-listening tracking
- **PlayScreen** — full-screen player with album art, lyrics, seek/volume, and actions
- **TrackCard** — reusable track card (play, menu, visibility badge, add to playlist)
- **BottomNav / SidebarNav** — responsive navigation (mobile bottom bar + account sheet, desktop sidebar)
- **NotificationBell** — in-app notifications with unread count
- **AnalyticsConsentBanner** — consent prompt rendered globally; links to `/privacy`
- **Library components** — import drop zone/button, progress list, local track rows, local playlist dialogs, publish queue panel, push dialogs
- **LyricsEditor** — Tiptap rich-text lyrics editor
- **SearchFilter**, **QueueSheet**, **RecentlyPlayed**, **FeaturedSection**, **NewReleasesCarousel**

---

## Local Library, Offline & PWA

### Offline downloads
- Save a remote track's audio and cover into IndexedDB from the player/action menus.
- `/downloads` shows saved tracks, storage used vs quota, and allows reorder/remove/clear.
- Audio plays from cached blobs (`blobUrlCache`) when offline.
- The nav shows an offline indicator; API-backed pages still require connectivity.

### Local library
- Import audio files directly from the device; tags/cover/duration are read locally with `music-metadata`.
- Everything stays in the browser (`offlineDb` + `localLibraryStorage`).
- Create device-local playlists, edit metadata, search/sort, and play through the shared player.
- Publish imported tracks to MuseWave with a resumable publish queue (`publishQueue`, `pushOnline`, `PushDialog`).

### PWA
- `client/public/manifest.json` + `client/public/sw.js` (cache `musewave-v5`; network-first with `no-store` fetches for navigation/shell files so installed PWAs pick up fresh HTML and hashed assets)
- Service worker registration and update-on-load logic live in `client/index.html`; `client/src/contexts/pwa-update-context.tsx` watches for waiting/activated workers while the app is open
- **Refresh app** buttons in the desktop sidebar and mobile account sheet call `client/src/lib/pwa/update.ts`: check for an updated worker, activate it, clear Cache Storage, and reload. A global `AppUpdateBanner` appears when an update is detected.
- Firebase Hosting sends `no-cache` headers for `/`, `/index.html`, `/manifest.json`, and `/sw.js` (see `firebase.json`)
- iOS/Android meta tags and standalone display metadata are configured

---

## API Integration

### Client Architecture

The API client lives in `client/src/lib/queryClient.ts`:

- **Automatic case conversion**: `camelCase` request bodies → `snake_case`; `snake_case` responses → `camelCase`.
- **JWT injection**: `accessToken` from `localStorage` is sent as `Authorization: Bearer <token>`.
- **Automatic 401 retry**: on a 401, the client attempts a silent refresh via `/api/users/refresh` and retries once; failed refresh clears tokens.
- **Error normalization**: parses `error` / `detail` / `message` fields and throws typed errors with status codes.

### Key API Endpoints

All endpoints are documented in [`docs/BACKEND_API_DOCUMENTATION.md`](docs/BACKEND_API_DOCUMENTATION.md) and [`../Backend/docs/API_ENDPOINTS.md`](../Backend/docs/API_ENDPOINTS.md). Endpoint builders live in `client/src/lib/apiConfig.ts`.

| Category | Examples |
|----------|----------|
| **Auth** | `POST /api/users/login`, `POST /api/users/logout`, `POST /api/users/refresh`, `GET /api/users/verify-token` |
| **Users** | `POST /api/users/create`, `GET /api/users/:id`, `PATCH /api/users/:id/update`, `GET /api/users/username/:username` |
| **Tracks** | `GET /api/tracks`, `POST /api/tracks/create`, `PATCH /api/tracks/:id`, `GET /api/tracks/:id/stream/`, `GET /api/tracks/:id/download/` |
| **Track sharing** | `GET/POST /api/tracks/:id/shares`, `DELETE /api/tracks/:id/shares/:shareId`, `GET /api/tracks/shared-with-me`, `shared-by-me` |
| **Playback** | `POST /api/tracks/:id/play`, `POST /api/tracks/:id/like`, `DELETE /api/tracks/:id/like`, `POST /api/tracks/:id/download` |
| **Albums** | `POST /api/albums`, `GET/PATCH/DELETE /api/albums/:id…`, `PATCH /api/albums/:id/reorder`, album share endpoints |
| **Playlists** | `GET/POST /api/playlists`, `POST /api/playlists/:id/add-track`, `remove-track`, `reorder`, share/link endpoints |
| **Social** | `POST/DELETE /api/users/:id/follow`, `GET /api/users/:id/followers`, `GET /api/users/:id/following` |
| **Notifications** | `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/:id/read`, `POST /api/notifications/mark-all-read` |
| **Discover** | `GET /api/search?q=...`, `GET /api/artists`, `GET /api/artists/trending`, `GET /api/genres`, `GET /api/featured-tracks` |
| **Stats** | `GET /api/users/:id/stats`, `GET /api/tracks/:id/stats` |
| **Aggregate usage (staff)** | `GET /api/usage/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&metric=api.post.tracks-create` |

### Offline queue for analytics
- Analytics events are queued while offline (max 50, 24h TTL) and flushed on reconnect.
- Analytics failures (e.g., ad blockers) never break the app.

---

## Authentication

MuseWave uses **JWT** authentication via the Django REST backend.

1. **Login**: email/username + password → backend returns `access` + `refresh` tokens + user data
2. **Storage**: tokens and `userId` stored in `localStorage`
3. **Authenticated requests**: `Authorization: Bearer <accessToken>` injected by `apiRequestJson`
4. **Refresh**: automatic refresh via `/api/users/refresh` on 401 (refresh rotation + blacklist on the backend)
5. **Session restoration**: on reload, existing tokens trigger a profile fetch
6. **Logout**: clears tokens and calls the backend logout endpoint

### Pages
- **Login / Sign up**: `LoginModal` dialog (tabs for login/register)
- **Email verification**: `/verify-email/:uidb64/:token`
- **Password reset**: `/reset-password/:uid/:token` (request → email → confirm)
- **Privacy & analytics**: `/privacy`

---

## Music Player & Play Measurement

### Player Bar (`PlayerBar.tsx`)
- Track info, play/pause, next/previous, seek bar, volume, like/download/share, queue sheet, expand to PlayScreen
- Handles media `playing` events to arm a playback instance and `timeupdate` to credit verified listening

### Play Screen (`PlayScreen.tsx`)
- Large art, progress/seek, playback controls, lyrics (sanitized HTML via DOMPurify), volume, actions, keyboard shortcuts

### Queue Management (`player-context.tsx`)
- `setQueue(tracks, startIndex)`, `insertNext(track)`, `playNext()`, `playPrev()`, `hasNext`, `hasPrev`

### Verified listening (`playback/playSession.ts` + `PlayerBar.tsx`)
- A playback instance is armed on `playing`; `PlaySessionTracker` credits only media-clock deltas consistent with wall time (seeks/pauses are ignored; loop/repeat mints a new instance)
- Qualification threshold: **30s**, or **half the track duration** for tracks ≤60s
- On qualification the client emits `track_qualified_stream` and `POST /api/tracks/:id/play` with `clientPlayId`; on switch/end/pagehide/unmount it re-sends the same `clientPlayId` to finalize listening time
- Result: one backend `Play` row per qualified playback instance (repeat listening counted separately), upserted as `201` create → `200` update

---

## Playlists, Albums & Sharing

- **Playlists**: create/rename/delete, add/remove/reorder tracks, direct user shares (`view` / `edit`), public/private link tokens, shared-with-me and shared-by-me tabs
- **Albums**: create/manage albums, ordered track listing, share albums with users (`view` / `edit`), shared-by-me/shared-with-me
- **Tracks**: public/private visibility, private tracks shareable with specific users, owner-only edit/delete
- **Private content rules**: private tracks are hidden from discovery/search and only accessible to owners and explicitly shared users; playlists respect these rules for link/public access

---

## Analytics

MuseWave separates **service measurement** from **optional product analytics**:

### 1. Backend service data & creator statistics (always on)
- Artist profile and dashboard metrics (plays, likes, downloads, followers, monthly listeners, track-level stats) come from the Django API.
- Qualified streams and downloads are recorded for anonymous listeners and signed-in users; signed-in records link to the account for service/creator features.
- New `Play` and `Download` rows **do not store raw IP addresses or user agents by default** (`STORE_CLIENT_IP_UA=False`); legacy values can be scrubbed with `python manage.py scrub_client_metadata`.

### 2. First-party aggregate usage counters (always on, anonymous)
- Django `UsageMetricsMiddleware` increments a `DailyUsageMetric` row per UTC day for successful `/api/` responses on tracked methods.
- Only the day, route name + HTTP method (e.g. `api.post.tracks-create`) and count are stored — **no user IDs, IP addresses, user agents, track/playlist IDs, request bodies, or query strings**. Polling/session endpoints are ignored.
- Staff can read totals via `GET /api/usage/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&metric=...` (max 366 days) or the read-only admin.
- This is the primary engagement measurement for all visitors, including analytics decliners. It does not capture client-only interactions (skips, local search/filtering, offline saves) and is not a substitute for CDN visit logs.

### 3. Optional product analytics (GA4 via GTM, strictly opt-in)
- **Strict opt-in**: no GTM/GA4 script, request, or cookie before the user clicks **Allow analytics**; declining keeps everything blocked across reloads; withdrawing on `/privacy` sets the kill switch, clears `_ga*` cookies, and stops hits. Service data and aggregate counters continue regardless.
- **Flow**: plain `dataLayer` events → GTM container `GTM-T3DZB93N` (config tag `send_page_view=false`) → GA4 `G-M68ZW4NXEG`
- **Events**: `page_view` on every SPA route, `search`, `sign_up`, `login`, `logout`, `track_play`, `track_skip`, `track_qualified_stream`, `track_complete`, `listen_time`, likes, playlist actions, shares, downloads, uploads, etc.
- **PII scrubbing**: identity/credential/special-category keys are dropped; email/phone redacted in free text; URLs stripped to UTM parameters; dynamic route segments normalized
- **Traffic tagging**: `mw_traffic` (`external` / `internal` / `test`) on every app event
- **Debugging**: `window.__mwAnalytics` and `?ga_debug=1`
- **Scope**: treated as partial/complementary — used for consented acquisition, geography, device, page paths, search terms and funnels; GA4 does not cover decliners and can be affected by ad blockers/ITP.

**Current status (reviewed 2026-12-24):** first-party service records, aggregate API counters and default IP/UA omission are implemented (backend tests passing, migration applied locally, local legacy Play IP/UA scrubbed). Production still needs the backend deployed, `scrub_client_metadata` run there, and the remaining rate-limiting/LIA-legal review. GA4 remains live and verified through 2026-12-17 (latest evidence): consent gating, GTM container Version 2, GA4 Realtime receipt, property settings, and 1:1 GA qualified-stream ↔ backend `Play` parity all pass. Strict GA4 readiness remains **NO-GO** only for owner-dependent items: BigQuery export (billing + location + link), a ≥50-stream production cohort for ±2% parity, CDN/server visit logs, mobile device verification, legal/LIA sign-off, and rate limiting on the public play endpoint.

Full documentation:
- [`docs/analytics/README.md`](docs/analytics/README.md) — overview, go/no-go table, defects, evidence summary
- [`docs/analytics/FIRST_PARTY_MEASUREMENT.md`](docs/analytics/FIRST_PARTY_MEASUREMENT.md) — first-party counters, IP/UA minimisation, draft LIA and owner/legal decisions
- [`docs/analytics/GA4_MEASUREMENT_SPEC.md`](docs/analytics/GA4_MEASUREMENT_SPEC.md) — event/parameter contract
- [`docs/analytics/PRIVACY.md`](docs/analytics/PRIVACY.md) — data map and open legal questions
- [`docs/analytics/VERIFICATION_REPORT.md`](docs/analytics/VERIFICATION_REPORT.md) — executed vs unverified evidence
- [`docs/analytics/OWNER_ACTIONS_2026-12-15.md`](docs/analytics/OWNER_ACTIONS_2026-12-15.md) — remaining owner steps
- [`docs/analytics/DASHBOARD.md`](docs/analytics/DASHBOARD.md) — reporting spec

---

## Testing

```bash
# Unit tests (Vitest, 9 files; uses fake GA IDs from .env.test)
npm test

# Analytics browser suite (uses fake IDs by default)
npx playwright test e2e/analytics.spec.ts --reporter=list

# Real-property smoke (optional; uses the real GA4/GTM IDs)
# $env:E2E_GA_ID='G-M68ZW4NXEG'; $env:E2E_GTM_ID='GTM-T3DZB93N'
npx playwright test e2e/analytics.spec.ts -g "real property" --reporter=list
```

**Coverage (last recorded run 2026-12-17):**
- **92 unit tests across 9 files**: analytics consent/client/sanitizer, URL/path normalization, playback tracker (`playSession`), local audio metadata/import/storage/adapter, publish queue/online push, track edit
- **Playwright analytics suite**: 11 passed, 2 skipped by default (real-property smoke requires `E2E_GA_ID` + `E2E_GTM_ID`; playback spec requires `E2E_TRACK_URL`). Covers pre-consent network silence, decline + reload, accept → GTM, withdraw + cookie clear, SPA views, search/PII, offline queue, ad-blocker resilience.

Development notes:
- The Playwright suite runs against the local dev server (`playwright.config.ts`); see that file for base URL/port.
- Test accounts or a real track URL are needed for playback/login flows.

---

## Known Issues

- `npm run check` currently exits 1 due to **7 pre-existing TypeScript errors** in `client/src/pages/artist.tsx` (2), `dashboard.tsx` (3, missing `SortKey`), and `verify-email.tsx` (2). The Vite build still succeeds because esbuild does not type-check; analytics/local-library files are clean.
- GA4 strict-readiness owner items remain open (BigQuery, ≥50-stream cohort, CDN logs, mobile, legal/LIA) — see [Analytics](#analytics). First-party aggregate counters mitigate the decliner measurement gap but do not replace CDN visit logs.
- Backend `Play`/`Download` records no longer store raw IP/UA by default; production must run `python manage.py scrub_client_metadata` once to clear legacy values, and `STORE_CLIENT_IP_UA` must remain off unless separately justified.
- The public anonymous play endpoint has no rate limiting yet, so `Track.plays` can be inflated by abusive clients.
- `npm run dev` uses POSIX `NODE_ENV=...` syntax; on Windows use `npm run dev:client` or set `NODE_ENV=development` manually.

---

## Deployment

### Firebase Hosting (primary)
- Project: `muse-wave` (`firebase.json` → public dir `dist/public`, SPA rewrite `**` → `/index.html`)
- Build with production env vars (`VITE_API_URL`, `VITE_GA_MEASUREMENT_ID`, `VITE_GTM_CONTAINER_ID`) supplied by the build environment — do not commit real values
- Deploy:

```bash
npm run build
firebase deploy --only hosting
```

### Node / Express (alternative)
```bash
npm run build
NODE_ENV=production node dist/index.cjs
```
The Express server serves `dist/public` with SPA fallback on `PORT` (default 5000).

---

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -am 'Add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

### Development Guidelines

- Follow existing TypeScript patterns and naming conventions
- Use Zod schemas from `shared/schema.ts` for type definitions
- Keep components focused with single responsibility
- Use the existing Context providers for cross-cutting state
- Add tests for new features (Vitest for logic, Playwright for analytics)
- Preserve strict analytics consent: no Google requests before opt-in
- Ensure mobile responsiveness for UI changes

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## Acknowledgments

- Built with [shadcn/ui](https://ui.shadcn.com/) components
- Audio streaming via the Django REST backend
- Deployed on [Firebase Hosting](https://firebase.google.com/docs/hosting)
- Icons by [Lucide](https://lucide.dev/) and [React Icons](https://react-icons.github.io/react-icons/)
- Fonts: [Inter](https://rsms.me/inter/) + [Space Grotesk](https://fonts.google.com/specimen/Space+Grotesk)

---

<p align="center">
  <strong>MuseWave</strong> — music for the next fave.<br />
  <sub>No gatekeepers. Just music.</sub>
</p>
