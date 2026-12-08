# Routigo

**Every route. Better together.**

Routigo is a web-based carpooling application designed to help office commuters in Hyderabad find people travelling along similar routes. Drivers can publish their daily commutes, passengers can discover suitable rides and request seats, and both sides can coordinate after a request is accepted.

**Live demo:** https://routigo.vercel.app  
**Repository:** https://github.com/227r1a05l1/routigo

---

## The problem

Daily office travel can be expensive and inconvenient. Many people travel along similar routes while using separate vehicles. Finding a suitable carpool partner and agreeing on a contribution can be difficult without a shared platform.

## The solution

Routigo brings drivers and passengers together in one place. Drivers publish commute details, passengers search for nearby matches and request seats, and the app manages request status and contribution details.

## Features

- **User accounts:** Sign up and log in with Supabase Authentication.
- **Flexible roles:** Register as a driver, passenger, or both.
- **Daily commute publishing:** Drivers can add routes, departure details, vehicle information, and a per-passenger contribution.
- **Ride discovery:** Passengers can search for active commutes using pickup, drop-off, and time details.
- **Map-based locations:** Select pickup and drop-off points using an interactive map and location search.
- **Ride requests:** Passengers can request seats; drivers can accept or reject incoming requests.
- **Request management:** View requests, cancel pending requests, and manage published commutes.
- **Contribution transparency:** Passengers can see the driver's contribution before requesting. The agreed amount is saved with the request.
- **Accepted-ride contact sharing:** Contact numbers are visible to the relevant driver and passenger only after a ride request is accepted.
- **Responsive interface:** Use the application on desktop and mobile screens.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | React, Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| Icons | Lucide React |
| Backend services | Supabase |
| Authentication | Supabase Auth |
| Database | PostgreSQL (Supabase) |
| Maps | MapLibre GL JS |
| Map tiles | OpenStreetMap |
| Location search | Photon geocoding API |
| Deployment | Vercel |

## How it works

1. Create an account and choose a role: Driver, Passenger, or Both.
2. A driver adds a vehicle and publishes a daily commute.
3. A passenger searches for commutes that fit their pickup, drop-off, and timing.
4. The passenger reviews the commute and contribution, then sends a ride request.
5. The driver accepts or rejects the request.
6. After acceptance, the relevant users can view each other's saved contact numbers.

## Location matching

Routigo uses selected map coordinates to help identify commutes that are geographically suitable. The current matching logic uses a straight-line corridor as a practical proximity check; it does **not** calculate or compare actual road routes or live traffic conditions.

Map display uses OpenStreetMap tiles through MapLibre GL JS. Location suggestions are provided by the public Photon geocoding service, whose availability and usage limits are subject to that service.

## Getting started

### Prerequisites

- Node.js and npm
- A Supabase project

### 1. Clone the repository

```bash
git clone https://github.com/227r1a05l1/routigo.git
cd routigo
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env.local` file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

Use the values from your own Supabase project. Do not commit `.env.local` or expose secret/service-role keys in the frontend.

### 4. Set up the database

Apply the SQL migration files in `supabase/migrations/` to your Supabase project, in chronological order, using the Supabase SQL Editor or your preferred Supabase migration workflow.

Make sure your Supabase Authentication URL Configuration includes your local development URL:

```text
http://localhost:5173/**
```

For the deployed application, the Site URL should be:

```text
https://routigo.vercel.app
```

And the deployed redirect URL should include:

```text
https://routigo.vercel.app/**
```

### 5. Run the development server

```bash
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

### 6. Build for production

```bash
npm run build
```

## Security notes

- Keep local environment files out of Git.
- Use Supabase Row Level Security policies to control access to application data.
- The app's accepted-ride contact flow is designed to disclose contact details only to the driver and passenger involved in that accepted request.
- Never put a Supabase service-role key in frontend code or client-side environment variables.

## Current scope and future improvements

Routigo currently focuses on daily commute publishing, ride discovery, requests, contributions, map-based location selection, and accepted-ride contact sharing.

Possible future improvements include phone OTP verification, live GPS ride tracking, in-app chat, online payments, road-route optimisation, and multilingual support. These are future enhancements, not features currently claimed as implemented.

---

**Routigo — Share your ride. Split your cost. Simplify your commute.**
