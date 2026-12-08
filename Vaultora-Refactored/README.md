# Vaultora Web — Refactored Project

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
- Dev Mode's **Add Demo Users** action appends synthetic profiles and fake sample credentials; it does not replace existing vault data or create sign-in accounts.
- Keep shared DOM, modal, image, and clipboard helpers in `js/ui.js`.
- Keep screen and feature behavior in `js/app.js`, grouped by the section headings.
- Add new reusable helpers before screen renderers; keep screen-specific DOM wiring with its renderer.
- Use the `Storage` abstraction from `js/core.js` and vault save/load helpers for persistence.
- If the persisted vault schema changes, add an explicit migration before relying on the new fields.
- Avoid renaming storage keys, category IDs, template IDs, or vault fields without a migration plan.

## Scope and security note

This pass reorganizes files without changing the app's security design. It is not a security audit. In particular, the app still relies on browser-side storage and the existing cryptographic implementation; do not treat this refactor alone as a production security certification.
