<img src="assets/icon.svg" width="64" height="64" alt="Year Rewind logo">

# Year Rewind 2026: Roads, Mandirs & Memories

A Spotify Wrapped-style recap of a year of travel, moments, and music. Swipe through story cards, scroll a month-by-month photo deck, play mood-matched Indian-style music, and **create your own custom-slug recap** to share with friends.

Developed by **Jainil Kukrolia**

## Features
- **Custom Slug Creator (`/create` & `/<your-slug>`)** — Build your own Year Rewind with a visual Trips & Moments editor, pick your custom slug (e.g. `/rahul-2026`), switch between saved recaps, and share a link that works on any device.
- **Auto-advancing Story Cards** — Tap, swipe, hold to pause, or use `←`/`→`/`Space` keyboard controls. Pauses automatically when modals are open or the tab is hidden.
- **Month-by-Month Deck** — Photos, thumbnails, cover selection, and pan/zoom adjustment. Unique media keys per slug and item so duplicate trip names (like two visits to *Ambaji Temple* or *Dahod*) stay separate.
- **Wrapped Highlights** — Kilometres, darshan count, top places, travel status, receipt, trading card, state breakdown, Earth percentage, longest break, and time machine.
- **Mood Music** — Built-in Web Audio Indian-style tunes (Auto, Kabira-style, Devotional, Festive, Fun/Friends, Off) plus custom MP3 uploads up to 8 MB per mood.
- **JSON Import / Export & Share** — Visual builder or raw JSON editor with validation, full shareable URL hash (`#r=...`), and JSON download.
- **Zero Backend** — All edits, custom slugs, photos, videos, and custom audio are stored locally in the browser (`localStorage` + `IndexedDB`).

## How Custom Slugs Work (Vercel)
`vercel.json` rewrites clean paths like `/jainil`, `/create`, or `/rahul-2026` to `index.html`:
- `/` and `/jainil` open the default 2026 showcase from `data.js`.
- `/create` opens the **Create your Year Rewind** studio.
- `/<custom-slug>` loads a saved recap from your browser, or lets you claim the slug if it doesn't exist yet.
- **Copy share link** packs the recap into the URL (`/<slug>#r=...`) so anyone can open and view it on any device without a database, with a **Save to device** button.
- **Permanent short links:** To make `/<friend-slug>` permanent for everyone without the `#r=...` hash, download `<friend-slug>.json` from the Studio and add it to `window.PROFILES` in `data.js`.

## Project Structure
- `index.html` — App layout and Year Rewind Studio modal
- `styles.css` — Responsive theme, cards, deck, and modal styles
- `data.js` — Built-in showcase profiles (`window.PROFILES`)
- `app.js` — Routing, story builder, month deck, media storage, music engine, and creator studio
- `vercel.json` — SPA slug rewrites and security headers for Vercel
- `assets/icon.svg` — Favicon and app logo

## Deploy on Vercel
1. Push this repo to GitHub (`https://github.com/joie17/year_rewind_with_joiie`).
2. Import the repository in [Vercel](https://vercel.com/new).
3. Keep the defaults (Framework Preset: **Other**, no build command, Output Directory: `.`).
4. Click **Deploy**. Your custom slug routes (`/create`, `/jainil`, `/<slug>`) work immediately.

## JSON Format
```json
{
  "name": "Your Name",
  "year": 2026,
  "tagline": "Roads, Mandirs & Memories",
  "by": "Developer Name",
  "trips": [
    {
      "name": "Place",
      "state": "State",
      "month": 1,
      "days": 2,
      "km": 900,
      "temple": true,
      "note": "Short line"
    }
  ],
  "moments": [
    {
      "m": 1,
      "d": 3,
      "t": "Title",
      "k": "b",
      "e": "🛕",
      "n": "Short line"
    }
  ]
}
```
`k`: `b` = big highlight, `t` = temple, `n` = normal, `s` = small mention.
