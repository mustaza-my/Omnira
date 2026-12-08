# Vaultora Web — Refactored Project

**Everything. Organised. Secured.**

Vaultora is a personal information organizer designed to keep important digital and everyday records together in one place. Vaultora Web is the browser prototype; it organizes logins, bank accounts, cards, identity details, vehicle records, subscriptions, and Wi-Fi information, with support for separate personal and family profiles.

This is a structural refactor of the supplied Vaultora HTML app. Existing feature logic, screen renderers, encryption routines, and vault data structures have been retained.

## Project layout

```text
Vaultora-Refactored/
├── index.html       App shell, Tailwind setup, and mount points
├── assets/
│   ├── hero-bg.jpg      Hero background image
│   └── vaultora-logo.jpg App logo
├── css/
│   └── styles.css   Global styles and animations
├── js/
│   ├── core.js      Cryptography and encrypted browser persistence
│   ├── config.js    Static app data, icons, categories, and templates
│   ├── state.js     Runtime state, vault persistence, and auto-lock
│   ├── sample-data.js  Optional demo vault and random profiles
│   ├── ui.js        Shared rendering, modal, clipboard, and image helpers
│   └── app.js       Feature screens and application startup
└── README.md        Project notes
```

## Run

1. Keep the folder structure intact.
2. Open `index.html` in a modern browser.
3. Internet access is currently required for the Tailwind CDN and Google Fonts import.
4. For more reliable browser storage and Web Crypto behaviour, serve the folder from `localhost` or a secure HTTPS origin.

## Maintenance conventions

- Put static images and other media in `assets/`.
- Put global visual rules in `css/styles.css`.
- Keep the document shell and external dependencies in `index.html`.
- Keep cryptography and storage infrastructure in `js/core.js`; load it before `js/app.js`.
- Keep reusable static defaults and catalogs in `js/config.js`; load it before `js/app.js`.
- Keep session state and vault save/auto-lock coordination in `js/state.js`; the UI is injected from the app.
- Keep generated demo records in `js/sample-data.js`; it receives state and ID/time helpers from the app.
- Dev Mode's **Add Sample Profiles** action appends fictional profiles and test-safe sample records; it does not replace existing vault data or create sign-in accounts. Sample credentials use reserved `.test` addresses and unusable `SAMPLE-ONLY` values.
- Keep shared DOM, modal, image, and clipboard helpers in `js/ui.js`.
- Keep screen and feature behavior in `js/app.js`, grouped by the section headings.
- Add new reusable helpers before screen renderers; keep screen-specific DOM wiring with its renderer.
- Use the `Storage` abstraction from `js/core.js` and vault save/load helpers for persistence.
- If the persisted vault schema changes, add an explicit migration before relying on the new fields.
- Avoid renaming storage keys, category IDs, template IDs, or vault fields without a migration plan.

## Scope and security note

This pass reorganizes files without changing the app's security design. It is not a security audit. In particular, the app still relies on browser-side storage and the existing cryptographic implementation; do not treat this refactor alone as a production security certification.

The Assets area can fetch spot prices for gold, silver, platinum, and palladium from [Gold API](https://gold-api.com), and the daily USD/MYR reference rate from [ExchangeRate-API](https://www.exchangerate-api.com). Quotes are shown with provider timestamps; MYR holding estimates use the user's recorded weight and purity and exclude dealer premiums, spreads, and taxes. Custom metals can use a provider market symbol when available, or a manually entered price per gram. This is informational data, not investment advice.
