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
│   └── app.js       Application logic, state, storage, helpers, and screens
└── README.md        Project notes
```

## Run

1. Keep the folder structure intact.
2. Open `index.html` in a modern browser.
3. Internet access is currently required for the Tailwind CDN and Google Fonts import.
4. For more reliable browser storage and Web Crypto behaviour, serve the folder from `localhost` or a secure HTTPS origin.

## Vehicle logos

From the Vehicles view, choose **Find Logo** to search Wikimedia Commons by vehicle make, preview results, and inspect each source and license before applying it. The selected thumbnail is stored with the encrypted vault entry along with its attribution details.

## Maintenance conventions

- Put static images and other media in `assets/`.
- Put global visual rules in `css/styles.css`.
- Keep the document shell and external dependencies in `index.html`.
- Keep application logic in `js/app.js`; its opening comment documents the current logical sections.
- Add new reusable helpers before screen renderers; keep screen-specific DOM wiring with its renderer.
- Use the existing `Storage` abstraction and vault save/load helpers for persistence.
- If the persisted vault schema changes, add an explicit migration before relying on the new fields.
- Avoid renaming storage keys, category IDs, template IDs, or vault fields without a migration plan.

## Scope and security note

This pass reorganizes files without changing the app's security design. It is not a security audit. In particular, the app still relies on browser-side storage and the existing cryptographic implementation; do not treat this refactor alone as a production security certification.
