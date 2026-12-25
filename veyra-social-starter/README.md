# Veyra

A responsive, minimal-white social platform starter built with React, Vite, Tailwind CSS and Supabase.

## Requirements
- Node.js 20.19+ or 22.12+
- npm
- A Supabase project (optional for the UI-only starter)

## Local setup
```bash
npm install
cp .env.example .env
npm run dev
```
Open the local URL printed by Vite.

## Build
```bash
npm run build
npm run preview
```

## Supabase
1. Create a Supabase project.
2. Copy the Project URL and anon/publishable key into `.env`.
3. Never put a `service_role` key in browser code.
4. Apply SQL files in `supabase/migrations` using the Supabase SQL Editor or Supabase CLI.

## Current foundation
- Responsive application shell and navigation
- Home feed UI with sample content
- Explore, Reels, Messages, Notifications, Profile and Settings routes
- Supabase client bootstrap (inactive until environment variables are set)
- Initial schema and RLS policies

Brand name “Veyra” is a working title; check domain and trademark availability before public launch.