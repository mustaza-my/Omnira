/*
 * VAULTORA — APPLICATION ENTRY POINT
 * ---------------------------------------------------------------------------
 * Architecture
 *   1. CryptoEngine       Web Crypto helpers (key derivation, encryption, etc.)
 *   2. Storage            IndexedDB persistence with localStorage fallback
 *   3. Constants          Icons, categories, templates, and static app data
 *   4. AppState           Runtime state for the active session and screen
 *   5. Persistence       Vault save/load and auto-lock helpers
 *   6. UI helpers         Toasts, modals, clipboard, image and escaping helpers
 *   7. Domain helpers     Validation, formatting, and vault operations
 *   8–18. Screens         Authentication, home, vault, modules, and settings
 *   19. Bootstrap         Screen dispatch, defaults, and application startup
 *
 * Maintenance notes
 *   - Keep DOM rendering inside the screen renderer functions.
 *   - Keep reusable operations in the helper/domain sections above the screens.
 *   - Route persistence through Storage and saveVault() rather than writing
 *     directly to browser storage from feature screens.
 *   - Preserve the existing vault data shape unless a migration is added.
 *   - This refactor is structural; feature logic and stored data formats are
 *     intentionally left unchanged.
 */

(() => {
  'use strict';

  // =========================================================================
  // 1. CRYPTOGRAPHY ENGINE (AES-256-GCM + PBKDF2-SHA256 600k + CSPRNG)
  // =========================================================================
  const CryptoEngine = {
    PBKDF2_ITERATIONS: 600000,
    enc: new TextEncoder(),
    dec: new TextDecoder(),

    randomBytes(len) {
      const b = new Uint8Array(len);
      crypto.getRandomValues(b);
      return b;
    },

    toBase64(u8) {
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < u8.length; i += chunk) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
      }
      return btoa(bin);
    },

    fromBase64(b64) {
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return u8;
    },

    async deriveKey(password, saltBytes, iterations = this.PBKDF2_ITERATIONS) {
      const keyMaterial = await crypto.subtle.importKey(
        'raw', this.enc.encode(password), 'PBKDF2', false, ['deriveKey']
      );
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    },

    async hashVerifier(password, saltBytes) {
      const keyMaterial = await crypto.subtle.importKey(
        'raw', this.enc.encode(password), 'PBKDF2', false, ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
        keyMaterial, 256
      );
      return this.toBase64(new Uint8Array(bits));
    },

    async encryptJSON(obj, key) {
      const iv = this.randomBytes(12);
      const plaintext = this.enc.encode(JSON.stringify(obj));
      const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
      return {
        v: 1,
        alg: 'AES-256-GCM',
        iv: this.toBase64(iv),
        ct: this.toBase64(new Uint8Array(cipherBuf))
      };
    },

    async decryptJSON(payload, key) {
      const iv = this.fromBase64(payload.iv);
      const ct = this.fromBase64(payload.ct);
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return JSON.parse(this.dec.decode(plainBuf));
    },

    async sha1Hex(str) {
      const buf = await crypto.subtle.digest('SHA-1', this.enc.encode(str));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    },

    generateRecoveryKey() {
      const raw = this.randomBytes(24);
      const hex = Array.from(raw).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      return hex.match(/.{1,6}/g).join('-');
    },

    generatePassword(opts) {
      const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const lower = 'abcdefghijklmnopqrstuvwxyz';
      const nums = '0123456789';
      const syms = '!@#$%^&*()-_=+[]{};:,.<>?';
      let pool = '';
      if (opts.upper) pool += upper;
      if (opts.lower) pool += lower;
      if (opts.numbers) pool += nums;
      if (opts.symbols) pool += syms;
      if (opts.exclude) {
        const ex = new Set(opts.exclude.split(''));
        pool = pool.split('').filter(c => !ex.has(c)).join('');
      }
      if (!pool) pool = lower + nums;
      const len = Math.max(4, Math.min(128, opts.length || 16));
      const arr = new Uint32Array(len);
      crypto.getRandomValues(arr);
      let out = '';
      for (let i = 0; i < len; i++) out += pool[arr[i] % pool.length];
      return out;
    }
  };

  // =========================================================================
  // 2. PERSISTENT ENCRYPTED STORAGE (IndexedDB + localStorage fallback)
  // =========================================================================
  const Storage = {
    DB_NAME: 'PersonalVaultDB_v1',
    STORE: 'vault_store',
    db: null,

    async init() {
      if (this.db) return;
      return new Promise((resolve) => {
        try {
          const req = indexedDB.open(this.DB_NAME, 1);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(this.STORE)) db.createObjectStore(this.STORE);
          };
          req.onsuccess = (e) => { this.db = e.target.result; resolve(); };
          req.onerror = () => resolve();
        } catch { resolve(); }
      });
    },

    async get(key) {
      await this.init();
      if (this.db) {
        return new Promise((resolve) => {
          try {
            const tx = this.db.transaction(this.STORE, 'readonly');
            const req = tx.objectStore(this.STORE).get(key);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => resolve(this._lsGet(key));
          } catch { resolve(this._lsGet(key)); }
        });
      }
      return this._lsGet(key);
    },

    async set(key, val) {
      await this.init();
      if (this.db) {
        return new Promise((resolve) => {
          try {
            const tx = this.db.transaction(this.STORE, 'readwrite');
            tx.objectStore(this.STORE).put(val, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => { this._lsSet(key, val); resolve(true); };
          } catch { this._lsSet(key, val); resolve(true); }
        });
      }
      this._lsSet(key, val);
      return true;
    },

    _lsGet(k) {
      try { const v = localStorage.getItem('pv_' + k); return v ? JSON.parse(v) : null; } catch { return null; }
    },
    _lsSet(k, v) {
      try { localStorage.setItem('pv_' + k, JSON.stringify(v)); } catch {}
    }
  };

  // =========================================================================
  // 3. CONSTANTS, ICONS, DEFAULT CATEGORIES & TEMPLATES
  // =========================================================================
  const HERO_BG_IMG = './assets/hero-bg.jpg';
  const VAULTORA_LOGO_IMG = './assets/vaultora-logo.jpg';
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : ('id_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9));
  const nowISO = () => new Date().toISOString();

  const SVG_ICONS = {
    lock: '<path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"/>',
    shield: '<path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"/>',
    bank: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0 0 12 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75Z"/>',
    card: '<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Z"/>',
    globe: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418"/>',
    mail: '<path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/>',
    key: '<path stroke-linecap="round" stroke-linejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z"/>',
    wallet: '<path stroke-linecap="round" stroke-linejoin="round" d="M21 12a2.25 2.25 0 0 0-2.25-2.25H15a3 3 0 1 1-6 0H5.25A2.25 2.25 0 0 0 3 12m18 0v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 9m18 0V6a2.25 2.25 0 0 0-2.25-2.25H5.25A2.25 2.25 0 0 0 3 6v3"/>',
    user: '<path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"/>',
    wifi: '<path stroke-linecap="round" stroke-linejoin="round" d="M8.288 15.038a5.25 5.25 0 0 1 7.424 0M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0M12.53 18.22l-.53.53-.53-.53a.75.75 0 0 1 1.06 0Z"/>',
    search: '<path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/>',
    plus: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/>',
    back: '<path stroke-linecap="round" stroke-linejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18"/>',
    settings: '<path stroke-linecap="round" stroke-linejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/>',
    star: '<path stroke-linecap="round" stroke-linejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z"/>',
    trash: '<path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"/>',
    copy: '<path stroke-linecap="round" stroke-linejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75"/>',
    eye: '<path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/>',
    eyeOff: '<path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88"/>',
    edit: '<path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10"/>',
    history: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
    cloud: '<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 15a4.5 4.5 0 0 0 4.5 4.5H18a3.75 3.75 0 0 0 1.332-7.257 3 3 0 0 0-3.758-3.848 5.25 5.25 0 0 0-10.233 2.33A4.502 4.502 0 0 0 2.25 15Z"/>',
    folder: '<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z"/>',
    heart: '<path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z"/>',
    cart: '<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z"/>',
    briefcase: '<path stroke-linecap="round" stroke-linejoin="round" d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 0 0 .75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 0 0-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0 1 12 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 0 1-.673-.38m0 0A2.18 2.18 0 0 1 3 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 0 1 3.413-.387m7.5 0V5.25A2.25 2.25 0 0 0 13.5 3h-3a2.25 2.25 0 0 0-2.25 2.25v.894m7.5 0a48.667 48.667 0 0 0-7.5 0M12 12.75h.008v.008H12v-.008Z"/>',
    download: '<path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"/>',
    bolt: '<path stroke-linecap="round" stroke-linejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z"/>',
    bell: '<path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"/>',
    info: '<path stroke-linecap="round" stroke-linejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"/>',
    car: '<path stroke-linecap="round" stroke-linejoin="round" d="M8.25 18.75a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 0 1-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 0 0-3.213-9.193 2.056 2.056 0 0 0-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 0 0-10.026 0 1.106 1.106 0 0 0-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12"/>',
    check: '<path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5"/>',
    grid: '<path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z"/>',
    gem: '<path stroke-linecap="round" stroke-linejoin="round" d="M6 3h12l4 6-10 12L2 9l4-6Zm0 0 6 18m6-18-6 18M2 9h20"/>',
    leaf: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 21c-4.97 0-9-4.03-9-9 0-5.5 6.5-9 9-9s9 3.5 9 9c0 4.97-4.03 9-9 9Zm0 0V9m0 4 4-3m-4 6-4-3"/>'
  };

  function iconSvg(name, cls = 'w-5 h-5', filled = false) {
    const path = SVG_ICONS[name] || SVG_ICONS.lock;
    return `<svg xmlns="http://www.w3.org/2000/svg" fill="${filled ? 'currentColor' : 'none'}" viewBox="0 0 24 24" stroke-width="1.75" stroke="currentColor" class="${cls}">${path}</svg>`;
  }

  const PREDEFINED_APPS = [
    { id: 'mydigitalid', name: 'MyDigitalID', bg: '#1e3a8a', fg: '#ffffff', short: 'ID' },
    { id: 'myjpj', name: 'MyJPJ', bg: '#0f766e', fg: '#ffffff', short: 'JPJ' },
    { id: 'mytax', name: 'MyTax', bg: '#1d4ed8', fg: '#ffffff', short: 'TAX' },
    { id: 'maybank', name: 'Maybank', bg: '#eab308', fg: '#0f172a', short: 'MBB' },
    { id: 'bsn', name: 'myBSN', bg: '#0284c7', fg: '#ffffff', short: 'BSN' },
    { id: 'cimb', name: 'CIMB', bg: '#dc2626', fg: '#ffffff', short: 'CIMB' },
    { id: 'tng', name: "Touch 'n Go", bg: '#2563eb', fg: '#ffffff', short: 'TnG' },
    { id: 'grab', name: 'Grab', bg: '#16a34a', fg: '#ffffff', short: 'GRAB' },
    { id: 'google', name: 'Google', bg: '#ea4335', fg: '#ffffff', short: 'G' },
    { id: 'github', name: 'GitHub', bg: '#18181b', fg: '#ffffff', short: 'GH' },
    { id: 'shopee', name: 'Shopee', bg: '#ea580c', fg: '#ffffff', short: 'SP' },
    { id: 'netflix', name: 'Netflix', bg: '#b91c1c', fg: '#ffffff', short: 'N' },
    { id: 'toyota', name: 'Toyota', bg: '#1e293b', fg: '#ffffff', short: 'TYT' },
    { id: 'perodua', name: 'Perodua', bg: '#15803d', fg: '#ffffff', short: 'P2' },
    { id: 'proton', name: 'Proton', bg: '#334155', fg: '#ffffff', short: 'PRT' },
    { id: 'honda', name: 'Honda', bg: '#b91c1c', fg: '#ffffff', short: 'HND' },
    { id: 'yamaha', name: 'Yamaha', bg: '#1d4ed8', fg: '#ffffff', short: 'YMH' }
  ];

  const ICON_SUGGESTION_KEYWORDS = [
    { keys: ['toyota', 'vios', 'camry', 'hilux', 'corolla', 'yaris', 'veloz'], icon: { type: 'app', value: 'toyota' }, label: 'Toyota' },
    { keys: ['perodua', 'bezza', 'myvi', 'axia', 'ativa', 'alza', 'aruz'], icon: { type: 'app', value: 'perodua' }, label: 'Perodua' },
    { keys: ['proton', 'saga', 'x50', 'x70', 's70', 'persona', 'iriz', 'exora'], icon: { type: 'app', value: 'proton' }, label: 'Proton' },
    { keys: ['honda', 'civic', 'city', 'hrv', 'hr-v', 'crv', 'cr-v', 'rs150', 'rs-x', 'vario'], icon: { type: 'app', value: 'honda' }, label: 'Honda' },
    { keys: ['yamaha', 'y15', 'y15zr', 'nvx', 'lc135', 'nmax'], icon: { type: 'app', value: 'yamaha' }, label: 'Yamaha' },
    { keys: ['bsn', 'mybsn'], icon: { type: 'app', value: 'bsn' }, label: 'myBSN' },
    { keys: ['maybank', 'mbb', 'maybank2u'], icon: { type: 'app', value: 'maybank' }, label: 'Maybank' },
    { keys: ['cimb', 'cimbclicks'], icon: { type: 'app', value: 'cimb' }, label: 'CIMB' },
    { keys: ['mydigitalid', 'digital id', 'digitalid'], icon: { type: 'app', value: 'mydigitalid' }, label: 'MyDigitalID' },
    { keys: ['myjpj', 'jpj'], icon: { type: 'app', value: 'myjpj' }, label: 'MyJPJ' },
    { keys: ['mytax', 'lhdn', 'hasil'], icon: { type: 'app', value: 'mytax' }, label: 'MyTax' },
    { keys: ['tng', 'touch n go', 'touchngo'], icon: { type: 'app', value: 'tng' }, label: "Touch 'n Go" },
    { keys: ['grab'], icon: { type: 'app', value: 'grab' }, label: 'Grab' },
    { keys: ['google', 'gmail'], icon: { type: 'app', value: 'google' }, label: 'Google' },
    { keys: ['github'], icon: { type: 'app', value: 'github' }, label: 'GitHub' },
    { keys: ['shopee'], icon: { type: 'app', value: 'shopee' }, label: 'Shopee' },
    { keys: ['netflix'], icon: { type: 'app', value: 'netflix' }, label: 'Netflix' },
    { keys: ['wifi', 'wi-fi', 'router', 'unifi', 'maxis'], icon: { type: 'svg', value: 'wifi' }, label: 'Wi-Fi' }
  ];

  const MY_BANKS_DB = [
    'Maybank2u', 'MAE by Maybank', 'CIMB Clicks', 'Public Bank PBe', 'RHB Now',
    'myBSN', 'Hong Leong Connect', 'AmOnline (AmBank)', 'Bank Islam', 'Bank Rakyat',
    'OCBC Malaysia', 'UOB TMRW', 'HSBC Malaysia', 'Standard Chartered MY',
    'GXBank', 'AEON Bank', 'Boost Bank', 'Alliance Bank', 'Affin Bank', 'Agrobank'
  ];

  const MY_STORES_DB = [
    'NSK Trade City', '99 Speedmart', "Lotus's", 'Mydin', 'Jaya Grocer',
    'Village Grocer', 'AEON', 'Giant', 'KK Mart', 'MR.DIY', 'Eco-Shop',
    "Watson's", 'Guardian', 'Shopee', 'Lazada', 'TikTok Shop', 'IKEA Malaysia',
    'Public Gold', 'Habib Jewels', 'Poh Kong', 'Tomei', 'Gold Shop KL'
  ];

  const MY_PLACES_DB = [
    'Kuala Lumpur', 'Petaling Jaya', 'Subang Jaya', 'Shah Alam', 'Puchong',
    'Klang', 'Cheras', 'Ampang', 'Damansara', 'Bangsar', 'Cyberjaya', 'Putrajaya',
    'Johor Bahru', 'George Town (Penang)', 'Ipoh', 'Melaka', 'Seremban', 'Kuantan',
    'Kota Kinabalu', 'Kuching', 'Alor Setar', 'Kota Bharu', 'Kuala Terengganu',
    'Miri', 'Mid Valley Megamall', 'Pavilion KL', 'Sunway Pyramid', '1 Utama', 'IOI City Mall'
  ];

  const MY_INSURERS_DB = [
    'Etiqa', 'Allianz Malaysia', 'Takaful Malaysia', 'Takaful Ikhlas',
    'Zurich Malaysia', 'AIG Malaysia', 'MSIG Malaysia', 'Kurnia', 'Liberty Insurance', 'AIA Malaysia', 'Prudential BSN'
  ];

  const CATEGORY_INPUT_SUGGESTIONS = {
    cat_vehicles: { placeholder: 'e.g., Perodua Bezza, Proton Saga, Honda City, BYD Atto 3', items: ['Perodua Bezza', 'Perodua Myvi', 'Proton Saga', 'Proton X50', 'Honda City', 'Toyota Vios', 'BYD Atto 3', 'Yamaha Y15ZR'] },
    cat_vehicles_car: { placeholder: 'e.g., Perodua Bezza, Proton Saga, Honda City', items: ['Perodua Bezza', 'Perodua Myvi', 'Proton Saga', 'Proton X50', 'Honda City', 'Toyota Vios', 'BYD Atto 3'] },
    cat_vehicles_moto: { placeholder: 'e.g., Yamaha Y15ZR, Honda RS-X, Modenas Kriss', items: ['Yamaha Y15ZR', 'Honda RS-X', 'Yamaha NVX', 'Yamaha LC135', 'Modenas Kriss 110', 'Honda Vario 160'] },
    cat_banks: { placeholder: 'e.g., Maybank2u, CIMB Clicks, GXBank, myBSN', items: ['Maybank2u', 'CIMB Clicks', 'Public Bank PBe', 'RHB Now', 'myBSN', 'Hong Leong Connect', 'Bank Islam', 'GXBank', 'AEON Bank'] },
    cat_cards: { placeholder: 'e.g., Maybank Visa, MAE Debit, CIMB Octo, myBSN Debit', items: ['Maybank Visa', 'MAE Debit', 'CIMB Debit', 'Public Bank Quantum', 'RHB Shell Visa', 'myBSN Debit', 'Hong Leong Wise', 'HSBC Credit', 'GXBank Card'] },
    cat_gov: { placeholder: 'e.g., MyDigitalID, MyJPJ, MyTax, KWSP, THiJARI', items: ['MyDigitalID', 'MyJPJ', 'MyTax (LHDN)', 'KWSP i-Akaun', 'myASNB', 'THiJARI (Tabung Haji)', 'MySejahtera', 'TNB myTNB', 'SOCSO / PERKESO'] },
    cat_ewallets: { placeholder: "e.g., Touch 'n Go, MAE, GrabPay, Setel", items: ["Touch 'n Go eWallet", 'MAE', 'GrabPay', 'ShopeePay', 'Boost', 'Setel'] },
    cat_social: { placeholder: 'e.g., WhatsApp, Instagram, TikTok, Facebook', items: ['WhatsApp', 'Instagram', 'TikTok', 'Facebook', 'X', 'Telegram'] },
    cat_shopping: { placeholder: 'e.g., Shopee, Lazada, NSK, 99 Speedmart', items: ['Shopee', 'Lazada', 'TikTok Shop', 'NSK Trade City', '99 Speedmart', "Lotus's", 'MR.DIY', 'Zalora'] },
    cat_jewelry: { placeholder: 'e.g., Public Gold 1 Dinar, MIGA-i, Habib 916', items: ['Public Gold 1 Dinar', 'Public Gold 10 Dinar', 'Public Gold 5g Wafer', 'Maybank MIGA-i', 'Habib Jewels 916', 'Poh Kong 999', 'Silver 10 oz Bar', 'Kijang Emas'] },
    cat_ladang: { placeholder: 'e.g., Oil Palm Harvest, Rubber Tapping, Cocoa Beans, NPK Fertilizer', items: ['Oil Palm (FFB)', 'Rubber Latex', 'Cocoa Beans', 'Durian Orchard', 'Coconut Plot', 'NPK Fertilizer', 'Weed Control', 'Tractor / Equipment'] },
    cat_apps: { placeholder: 'e.g., Google, GitHub, Microsoft 365, Canva', items: ['Google', 'GitHub', 'Microsoft 365', 'Apple ID', 'Canva'] },
    cat_subs: { placeholder: 'e.g., Netflix, Spotify, YouTube Premium, Unifi', items: ['Netflix', 'Spotify', 'YouTube Premium', 'iCloud+', 'Disney+ Hotstar'] },
    cat_wifi: { placeholder: 'e.g., Unifi Home, Time Fibre, Maxis Fibre', items: ['Unifi Home', 'Time Fibre', 'Maxis Fibre', 'CelcomDigi Fibre', 'Yes 5G', 'Guest Wi-Fi'] },
    cat_personal: { placeholder: 'e.g., MyKad, Passport, Driving License (CDL)', items: ['MyKad (IC)', 'Malaysian Passport', 'Driving License', 'Medical Card', 'Birth Certificate'] },
    cat_work: { placeholder: 'e.g., Company Email, HR Portal, LHDN e-Filing', items: ['Work Email', 'HR Portal', 'Slack', 'Microsoft Teams', 'Zoom'] },
    cat_edu: { placeholder: 'e.g., University Portal, PTPTN, Google Classroom', items: ['University Portal', 'PTPTN', 'Google Classroom', 'Coursera'] },
    cat_gaming: { placeholder: 'e.g., Steam, PlayStation, Mobile Legends, Valorant', items: ['Steam', 'PlayStation', 'Mobile Legends', 'Valorant', 'Nintendo'] },
    cat_others: { placeholder: 'e.g., Safe Box PIN, Gate Remote, Condo Access', items: ['Safe Box PIN', 'Autogate Remote', 'Condo Access Card', 'Alarm Code'] }
  };

  const CATEGORY_ALLOWED_BRANDS = {
    cat_vehicles: ['toyota', 'perodua', 'proton', 'honda', 'yamaha'],
    cat_vehicles_car: ['toyota', 'perodua', 'proton', 'honda'],
    cat_vehicles_moto: ['honda', 'yamaha'],
    cat_banks: ['bsn', 'maybank', 'cimb'],
    cat_cards: ['bsn', 'maybank', 'cimb'],
    cat_gov: ['mydigitalid', 'myjpj', 'mytax'],
    cat_ewallets: ['tng', 'grab', 'shopee'],
    cat_apps: ['google', 'github'],
    cat_subs: ['netflix'],
    cat_shopping: ['shopee'],
    cat_wifi: ['wifi']
  };

  const VEHICLE_QUICK_FILL_DB = [
    { keys: ['bezza'], brand: 'Perodua', model: 'Bezza', type: 'Car', variants: ['1.0 G', '1.3 X', '1.3 Premium X', '1.3 AV'] },
    { keys: ['myvi'], brand: 'Perodua', model: 'Myvi', type: 'Car', variants: ['1.3 G', '1.5 X', '1.5 H', '1.5 AV'] },
    { keys: ['axia'], brand: 'Perodua', model: 'Axia', type: 'Car', variants: ['1.0 E', '1.0 G', '1.0 X', '1.0 SE', '1.0 AV'] },
    { keys: ['ativa'], brand: 'Perodua', model: 'Ativa', type: 'SUV / MPV', variants: ['1.0 X', '1.0 H', '1.0 AV'] },
    { keys: ['alza'], brand: 'Perodua', model: 'Alza', type: 'SUV / MPV', variants: ['1.5 X', '1.5 H', '1.5 AV'] },
    { keys: ['aruz'], brand: 'Perodua', model: 'Aruz', type: 'SUV / MPV', variants: ['1.5 X', '1.5 AV'] },
    { keys: ['saga'], brand: 'Proton', model: 'Saga', type: 'Car', variants: ['1.3 Standard', '1.3 Lite', '1.3 Executive', '1.3 Premium', '1.3 Premium S'] },
    { keys: ['persona'], brand: 'Proton', model: 'Persona', type: 'Car', variants: ['1.6 Standard', '1.6 Executive', '1.6 Premium'] },
    { keys: ['iriz'], brand: 'Proton', model: 'Iriz', type: 'Car', variants: ['1.3 Standard', '1.6 Executive', '1.6 Active'] },
    { keys: ['s70'], brand: 'Proton', model: 'S70', type: 'Car', variants: ['1.5T Executive', '1.5T Premium', '1.5T Flagship', '1.5T Flagship X'] },
    { keys: ['x50'], brand: 'Proton', model: 'X50', type: 'SUV / MPV', variants: ['1.5T Standard', '1.5T Executive', '1.5T Premium', '1.5 TGDi Flagship'] },
    { keys: ['x70'], brand: 'Proton', model: 'X70', type: 'SUV / MPV', variants: ['1.5 TGDi Standard', '1.5 TGDi Executive', '1.5 TGDi Premium'] },
    { keys: ['x90'], brand: 'Proton', model: 'X90', type: 'SUV / MPV', variants: ['1.5 TGDi Standard', '1.5 TGDi Executive', '1.5 TGDi Flagship'] },
    { keys: ['emas', 'e.mas'], brand: 'Proton', model: 'e.MAS 7', type: 'SUV / MPV', variants: ['Prime', 'Premium'] },
    { keys: ['exora'], brand: 'Proton', model: 'Exora', type: 'SUV / MPV', variants: ['1.6T Executive', '1.6T Premium'] },
    { keys: ['vios'], brand: 'Toyota', model: 'Vios', type: 'Car', variants: ['1.5 E', '1.5 G', '1.5 GR-S'] },
    { keys: ['yaris'], brand: 'Toyota', model: 'Yaris', type: 'Car', variants: ['1.5 E', '1.5 G'] },
    { keys: ['hilux'], brand: 'Toyota', model: 'Hilux', type: 'Truck', variants: ['2.4E', '2.4V', '2.8 Rogue', '2.8 GR-S'] },
    { keys: ['camry'], brand: 'Toyota', model: 'Camry', type: 'Car', variants: ['2.5 V', '2.5 Hybrid'] },
    { keys: ['corolla cross', 'cross'], brand: 'Toyota', model: 'Corolla Cross', type: 'SUV / MPV', variants: ['1.8 G', '1.8 V', '1.8 Hybrid', 'GR Sport'] },
    { keys: ['veloz'], brand: 'Toyota', model: 'Veloz', type: 'SUV / MPV', variants: ['1.5 A/T'] },
    { keys: ['city'], brand: 'Honda', model: 'City', type: 'Car', variants: ['1.5 S', '1.5 E', '1.5 V', '1.5 RS', 'e:HEV RS'] },
    { keys: ['civic'], brand: 'Honda', model: 'Civic', type: 'Car', variants: ['1.5 E', '1.5 V', '1.5 RS', 'e:HEV RS'] },
    { keys: ['hrv', 'hr-v'], brand: 'Honda', model: 'HR-V', type: 'SUV / MPV', variants: ['1.5 S', '1.5 E', '1.5 V', 'e:HEV RS'] },
    { keys: ['crv', 'cr-v'], brand: 'Honda', model: 'CR-V', type: 'SUV / MPV', variants: ['1.5T S', '1.5T E', '1.5T V AWD', 'e:HEV RS'] },
    { keys: ['wrv', 'wr-v'], brand: 'Honda', model: 'WR-V', type: 'SUV / MPV', variants: ['1.5 S', '1.5 E', '1.5 V', '1.5 RS'] },
    { keys: ['atto 3', 'atto3'], brand: 'BYD', model: 'Atto 3', type: 'SUV / MPV', variants: ['Standard Range', 'Extended Range'] },
    { keys: ['dolphin'], brand: 'BYD', model: 'Dolphin', type: 'Car', variants: ['Dynamic Standard', 'Premium Extended'] },
    { keys: ['seal'], brand: 'BYD', model: 'Seal', type: 'Car', variants: ['Dynamic', 'Premium', 'Performance AWD'] },
    { keys: ['omoda 5', 'omoda'], brand: 'Chery', model: 'Omoda 5', type: 'SUV / MPV', variants: ['C', 'H', 'E5 EV'] },
    { keys: ['y15zr', 'y15'], brand: 'Yamaha', model: 'Y15ZR', type: 'Motorcycle', variants: ['150cc Standard', 'V2', 'DOXOU'] },
    { keys: ['y16zr', 'y16'], brand: 'Yamaha', model: 'Y16ZR', type: 'Motorcycle', variants: ['155cc Standard', 'ABS', 'Doxou'] },
    { keys: ['nvx'], brand: 'Yamaha', model: 'NVX', type: 'Motorcycle', variants: ['155 Standard', '155 ABS'] },
    { keys: ['lc135'], brand: 'Yamaha', model: 'LC135', type: 'Motorcycle', variants: ['V8 Fi', 'V8 SE'] },
    { keys: ['nmax'], brand: 'Yamaha', model: 'NMAX', type: 'Motorcycle', variants: ['155 Standard', '155 ABS'] },
    { keys: ['rs150', 'rs-x', 'rsx'], brand: 'Honda', model: 'RS-X', type: 'Motorcycle', variants: ['150cc Standard', 'ABS', 'Repsol'] },
    { keys: ['vario'], brand: 'Honda', model: 'Vario', type: 'Motorcycle', variants: ['125', '160 Standard', '160 ABS'] },
    { keys: ['kriss'], brand: 'Modenas', model: 'Kriss 110', type: 'Motorcycle', variants: ['Drum', 'Disc Brake'] }
  ];

  function matchVehicleQuickFill(text) {
    const q = (text || '').trim().toLowerCase();
    if (!q) return null;
    return VEHICLE_QUICK_FILL_DB.find(v => v.keys.some(k => q.includes(k))) || null;
  }

  function suggestIconFromDatabase(text, categoryId = '') {
    const q = (text || '').trim().toLowerCase();
    if (!q) return null;
    const allowed = CATEGORY_ALLOWED_BRANDS[categoryId];
    for (const item of ICON_SUGGESTION_KEYWORDS) {
      if (allowed && !allowed.includes(item.icon.value)) continue;
      if (item.keys.some(k => q.includes(k))) return item;
    }
    return null;
  }

  const DEFAULT_CATEGORIES = [
    { id: 'cat_gov', name: 'Government', icon: 'shield', color: '#3b82f6', parentId: null, description: 'National ID, tax, and public portals' },
    { id: 'cat_personal', name: 'Personal', icon: 'user', color: '#8b5cf6', parentId: null, description: 'Personal documents & notes' },
    { id: 'cat_apps', name: 'Applications', icon: 'globe', color: '#06b6d4', parentId: null, description: 'Software & mobile apps' },
    { id: 'cat_banks', name: 'Banks', icon: 'bank', color: '#eab308', parentId: null, description: 'Bank accounts & online banking' },
    { id: 'cat_ewallets', name: 'E-Wallets', icon: 'wallet', color: '#10b981', parentId: null, description: 'Digital wallets & payment apps' },
    { id: 'cat_cards', name: 'Cards', icon: 'card', color: '#ec4899', parentId: null, description: 'Credit, debit & loyalty cards' },
    { id: 'cat_social', name: 'Social Media', icon: 'heart', color: '#f43f5e', parentId: null, description: 'Social networks & messaging' },
    { id: 'cat_shopping', name: 'Shopping', icon: 'cart', color: '#f97316', parentId: null, description: 'E-commerce & retail accounts' },
    { id: 'cat_work', name: 'Work', icon: 'briefcase', color: '#6366f1', parentId: null, description: 'Workplace & enterprise logins' },
    { id: 'cat_edu', name: 'Education', icon: 'folder', color: '#14b8a6', parentId: null, description: 'University & learning platforms' },
    { id: 'cat_gaming', name: 'Gaming', icon: 'bolt', color: '#a855f7', parentId: null, description: 'Game stores & consoles' },
    { id: 'cat_subs', name: 'Subscriptions', icon: 'star', color: '#0ea5e9', parentId: null, description: 'Streaming & recurring services' },
    { id: 'cat_vehicles', name: 'Vehicles', icon: 'car', color: '#f97316', parentId: null, description: 'Cars, motorcycles & registration details' },
    { id: 'cat_wifi', name: 'Wi-Fi', icon: 'wifi', color: '#22c55e', parentId: null, description: 'Router & wireless network keys' },
    { id: 'cat_ladang', name: 'Land & Plantations', icon: 'folder', color: '#16a34a', parentId: null, description: 'Oil palm, rubber, cocoa beans & land records' },
    { id: 'cat_jewelry', name: 'Jewelries & Gold', icon: 'star', color: '#eab308', parentId: null, description: 'Gold, jewelry, receipts & valuations' },
    { id: 'cat_others', name: 'Others', icon: 'key', color: '#64748b', parentId: null, description: 'Miscellaneous records' }
  ];

  const DEFAULT_TEMPLATES = [
    {
      id: 'tpl_bank', name: 'Bank Account', categoryId: 'cat_banks', icon: { type: 'svg', value: 'bank' },
      fields: [
        { label: 'Bank Name', type: 'Text', sensitive: false },
        { label: 'Account Holder', type: 'Text', sensitive: false },
        { label: 'Account Number', type: 'Account Number', sensitive: true },
        { label: 'Username', type: 'Text', sensitive: false },
        { label: 'Password', type: 'Password', sensitive: true },
        { label: 'PIN', type: 'PIN', sensitive: true },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_card', name: 'Credit / Debit Card', categoryId: 'cat_cards', icon: { type: 'svg', value: 'card' },
      fields: [
        { label: 'Card Name', type: 'Text', sensitive: false },
        { label: 'Cardholder', type: 'Text', sensitive: false },
        { label: 'Card Number', type: 'Account Number', sensitive: true },
        { label: 'Expiration Date', type: 'Text', sensitive: false },
        { label: 'CVV', type: 'PIN', sensitive: true },
        { label: 'PIN', type: 'PIN', sensitive: true },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_gov', name: 'Government Account', categoryId: 'cat_gov', icon: { type: 'svg', value: 'shield' },
      fields: [
        { label: 'Service Name', type: 'Text', sensitive: false },
        { label: 'Username', type: 'Text', sensitive: false },
        { label: 'Password', type: 'Password', sensitive: true },
        { label: 'Identification Number', type: 'Account Number', sensitive: true },
        { label: 'Phone Number', type: 'Phone', sensitive: false },
        { label: 'Recovery Email', type: 'Email', sensitive: false }
      ]
    },
    {
      id: 'tpl_social', name: 'Social Media', categoryId: 'cat_social', icon: { type: 'svg', value: 'heart' },
      fields: [
        { label: 'Platform', type: 'Text', sensitive: false },
        { label: 'Username', type: 'Text', sensitive: false },
        { label: 'Email', type: 'Email', sensitive: false },
        { label: 'Password', type: 'Password', sensitive: true },
        { label: 'Recovery Phone', type: 'Phone', sensitive: false },
        { label: 'Recovery Email', type: 'Email', sensitive: false }
      ]
    },
    {
      id: 'tpl_ewallet', name: 'E-Wallet', categoryId: 'cat_ewallets', icon: { type: 'svg', value: 'wallet' },
      fields: [
        { label: 'Application Name', type: 'Text', sensitive: false },
        { label: 'Phone Number', type: 'Phone', sensitive: false },
        { label: 'Email', type: 'Email', sensitive: false },
        { label: 'Password', type: 'Password', sensitive: true },
        { label: 'PIN', type: 'PIN', sensitive: true }
      ]
    },
    {
      id: 'tpl_email', name: 'Email Account', categoryId: 'cat_apps', icon: { type: 'svg', value: 'mail' },
      fields: [
        { label: 'Email Address', type: 'Email', sensitive: false },
        { label: 'Password', type: 'Password', sensitive: true },
        { label: 'Recovery Email', type: 'Email', sensitive: false },
        { label: 'Recovery Phone', type: 'Phone', sensitive: false }
      ]
    },
    {
      id: 'tpl_identity', name: 'Identity Card', categoryId: 'cat_personal', icon: { type: 'svg', value: 'user' },
      fields: [
        { label: 'Full Name (As Per IC)', type: 'Text', sensitive: false },
        { label: 'IC Number', type: 'Account Number', sensitive: true },
        { label: 'Phone Number', type: 'Phone', sensitive: false },
        { label: 'Email (Primary)', type: 'Email', sensitive: false },
        { label: 'No. Gaji', type: 'Custom', sensitive: false },
        { label: 'No. Daftar Kelahiran', type: 'Custom', sensitive: false },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_vehicle', name: 'Vehicle', categoryId: 'cat_vehicles', icon: { type: 'svg', value: 'car' },
      fields: [
        { label: 'Vehicle Type', type: 'Text', sensitive: false },
        { label: 'Brand / Company', type: 'Text', sensitive: false },
        { label: 'Make / Model', type: 'Text', sensitive: false },
        { label: 'Plate Number', type: 'Text', sensitive: false },
        { label: 'Chassis Number', type: 'Account Number', sensitive: false },
        { label: 'Engine Number', type: 'Text', sensitive: false },
        { label: 'Year', type: 'Number', sensitive: false },
        { label: 'Color', type: 'Text', sensitive: false },
        { label: 'Road Tax Expiry', type: 'Date', sensitive: false },
        { label: 'Insurance Expiry', type: 'Date', sensitive: false },
        { label: 'Mileage (km)', type: 'Number', sensitive: false },
        { label: 'Last Service Date', type: 'Date', sensitive: false },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_ladang', name: 'Plantation / Land Record', categoryId: 'cat_ladang', icon: { type: 'emoji', value: '🌴' },
      fields: [
        { label: 'Crop Type', type: 'Text', sensitive: false },
        { label: 'Yield / Qty', type: 'Text', sensitive: false },
        { label: 'Lot / Grant No.', type: 'Text', sensitive: false },
        { label: 'Area (Acres)', type: 'Text', sensitive: false },
        { label: 'Location', type: 'Text', sensitive: false },
        { label: 'Harvest / Fertilizer Date', type: 'Date', sensitive: false },
        { label: 'Expense (RM)', type: 'Number', sensitive: false },
        { label: 'Harvest / Income (RM)', type: 'Number', sensitive: false },
        { label: 'Work Checklist', type: 'Checklist', sensitive: false },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_jewelry', name: 'Jewelry / Gold Purchase', categoryId: 'cat_jewelry', icon: { type: 'emoji', value: '💎' },
      fields: [
        { label: 'Item Name / Type', type: 'Text', sensitive: false },
        { label: 'Purity / Weight (g)', type: 'Text', sensitive: false },
        { label: 'Store / Jeweller', type: 'Text', sensitive: false },
        { label: 'Purchase Date', type: 'Date', sensitive: false },
        { label: 'Quantity', type: 'Number', sensitive: false },
        { label: 'Purchase Price (RM)', type: 'Number', sensitive: false },
        { label: 'Current Est. Value (RM)', type: 'Number', sensitive: false },
        { label: 'Receipt No.', type: 'Text', sensitive: false },
        { label: 'Checklist', type: 'Checklist', sensitive: false },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_checklist', name: 'Checklist / Tasks', categoryId: 'cat_others', icon: { type: 'svg', value: 'bolt' },
      fields: [
        { label: 'Checklist', type: 'Checklist', sensitive: false },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    }
  ];

  const FIELD_TYPES = [
    'Text', 'Password', 'PIN', 'Number', 'Email', 'Phone', 'URL',
    'Date', 'Date and Time', 'Multiline Text', 'Account Number',
    'Recovery Code', 'Secret Key', 'Checklist', 'Custom'
  ];

  const SENSITIVE_FIELD_TYPES = new Set(['Password', 'PIN', 'Account Number', 'Recovery Code', 'Secret Key']);

  // =========================================================================
  // 4. APPLICATION STATE
  // =========================================================================
  const AppState = {
    meta: null,
    masterKey: null,
    vault: null,
    unlocked: false,
    screen: 'home',
    activeProfileId: null,
    activeNav: 'all',
    activeEntryId: null,
    selectedCategoryId: null,
    selectedTag: null,
    searchQuery: '',
    sortBy: 'name_asc',
    viewMode: 'list',
    showArchivedProfiles: false,
    homeTab: 'all',
    expandedQuickCats: new Set(['cat_vehicles']),
    jewelryFilter: 'All',
    shoppingFilter: 'All',
    shoppingQuickCat: 'Auto',
    shoppingShowOpts: false,
    shoppingShowBought: true,
    shoppingEditId: null,
    shoppingStoreFilter: 'All',
    shoppingGroupByStore: false,
    shoppingShowDetails: false,
    assetDisplayCurrency: 'MYR',
    assetRatesOpen: false,
    selectedVehicleId: null,
    revealedFields: new Set(),
    clipboardTimer: null,
    autoLockTimer: null
  };

  function createEmptyVault() {
    return {
      version: 1,
      profiles: [],
      categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
      templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)),
      entries: [],
      backups: [],
      assetMarket: { goldUsdOz: 3808.60, silverUsdOz: 46.07, usdMyr: 4.1604 },
      assetShoppingList: [],
      settings: {
        theme: 'dark',
        autoLockMinutes: 5,
        clipboardClearSeconds: 30,
        trashAutoCleanDays: 30,
        viewMode: 'list',
        driveClientId: '',
        driveConnectedEmail: '',
        autoBackupFrequency: 'manual',
        backupRetention: 10,
        lastBackupAt: null,
        dashboardWidgets: {
          totalEntries: true,
          totalCategories: true,
          favorites: true,
          lastBackup: true
        }
      }
    };
  }

  // =========================================================================
  // 5. PERSISTENCE & AUTO-LOCK HELPERS
  // =========================================================================
  async function saveVault() {
    if (!AppState.unlocked || !AppState.masterKey || !AppState.vault) return;
    const encrypted = await CryptoEngine.encryptJSON(AppState.vault, AppState.masterKey);
    await Storage.set('vault_enc', encrypted);
  }

  async function saveMeta() {
    await Storage.set('vault_meta', AppState.meta);
  }

  function resetAutoLock() {
    if (AppState.autoLockTimer) clearTimeout(AppState.autoLockTimer);
    if (!AppState.unlocked || !AppState.vault) return;
    const mins = AppState.vault.settings.autoLockMinutes || 0;
    if (mins > 0) {
      AppState.autoLockTimer = setTimeout(() => {
        lockVault('Vault locked automatically after inactivity.');
      }, mins * 60 * 1000);
    }
  }

  function lockVault(reason = 'Vault locked.') {
    AppState.masterKey = null;
    AppState.vault = null;
    AppState.unlocked = false;
    AppState.activeProfileId = null;
    AppState.activeEntryId = null;
    AppState.revealedFields.clear();
    if (AppState.autoLockTimer) clearTimeout(AppState.autoLockTimer);
    showToast(reason, 'info');
    render();
  }

  ['click', 'keydown', 'touchstart'].forEach(ev => {
    document.addEventListener(ev, () => { if (AppState.unlocked) resetAutoLock(); }, { passive: true });
  });

  // =========================================================================
  // 6. UI HELPERS (Toast, Modal, Clipboard, Image Resizer, Escaping)
  // =========================================================================
  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function showToast(msg, type = 'info') {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    const colors = {
      info: 'bg-slate-800 text-white border-slate-700',
      success: 'bg-emerald-600 text-white border-emerald-500',
      warn: 'bg-amber-600 text-white border-amber-500',
      error: 'bg-rose-600 text-white border-rose-500'
    };
    el.className = `px-4 py-2.5 rounded-xl border shadow-xl text-sm font-medium animate-slide-up pointer-events-auto text-center ${colors[type] || colors.info}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.remove(); }, 3200);
  }

  let _modalCleanup = null;

  function openModal(html, onCloseCleanup = null) {
    if (_modalCleanup) { try { _modalCleanup(); } catch {} _modalCleanup = null; }
    _modalCleanup = onCloseCleanup;
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 animate-slide-up" onclick="event.stopPropagation()">${html}</div>`;
    root.classList.remove('hidden');
    root.classList.add('flex');
    root.onclick = (e) => { if (e.target === root) closeModal(); };
  }

  function closeModal() {
    if (_modalCleanup) { try { _modalCleanup(); } catch {} _modalCleanup = null; }
    const root = document.getElementById('modal-root');
    root.classList.add('hidden');
    root.classList.remove('flex');
    root.innerHTML = '';
  }

  async function copySensitive(value, label, isSensitive = true) {
    if (!value) return showToast('Nothing to copy', 'warn');
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    const clearSecs = AppState.vault?.settings?.clipboardClearSeconds || 30;
    if (isSensitive && clearSecs > 0) {
      if (AppState.clipboardTimer) clearTimeout(AppState.clipboardTimer);
      showToast(`${label} copied. Clipboard clears in ${clearSecs}s.`, 'success');
      AppState.clipboardTimer = setTimeout(async () => {
        try { await navigator.clipboard.writeText(''); } catch {}
      }, clearSecs * 1000);
    } else {
      showToast(`${label} copied.`, 'success');
    }
  }

  function openImageCropperModal(file, outputSize = 192, isCircle = false, onCropped, onCancel = null) {
    if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Supported formats: JPG, PNG, WebP', 'error');
      if (onCancel) onCancel();
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const VIEW = 260;
        const baseScale = Math.max(VIEW / img.width, VIEW / img.height);
        let zoom = 1;
        let offsetX = 0;
        let offsetY = 0;
        let dragging = false;
        let startX = 0, startY = 0;

        openModal(`
          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-lg font-bold">Adjust &amp; Crop Image</h2>
              <button type="button" id="crop-reset" class="text-xs text-blue-500 font-semibold">Reset</button>
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400">Drag to move position, use slider to resize/zoom.</p>
            <div class="flex justify-center">
              <div class="relative rounded-2xl overflow-hidden border-2 border-blue-500/60 bg-slate-900 select-none" style="width:${VIEW}px;height:${VIEW}px;">
                <canvas id="crop-canvas" width="${VIEW}" height="${VIEW}" class="block w-full h-full cursor-grab active:cursor-grabbing" style="touch-action:none;"></canvas>
                <div class="pointer-events-none absolute inset-0 border-2 border-white/40 ${isCircle ? 'rounded-full' : 'rounded-2xl'}" style="box-shadow: 0 0 0 9999px rgba(0,0,0,0.35);"></div>
              </div>
            </div>
            <div class="flex items-center gap-3 px-2">
              <button type="button" id="crop-zout" class="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-700 font-bold text-sm">-</button>
              <input id="crop-zoom" type="range" min="0.4" max="3.5" step="0.02" value="1" class="flex-1" />
              <button type="button" id="crop-zin" class="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-700 font-bold text-sm">+</button>
            </div>
            <div class="flex gap-2 pt-1">
              <button type="button" id="crop-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
              <button type="button" id="crop-apply" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Apply Crop</button>
            </div>
          </div>
        `);

        const canvas = document.getElementById('crop-canvas');
        const ctx = canvas.getContext('2d');
        const zoomSlider = document.getElementById('crop-zoom');

        function draw() {
          ctx.clearRect(0, 0, VIEW, VIEW);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, VIEW, VIEW);
          const scale = baseScale * zoom;
          const dw = img.width * scale;
          const dh = img.height * scale;
          const dx = (VIEW - dw) / 2 + offsetX;
          const dy = (VIEW - dh) / 2 + offsetY;
          ctx.drawImage(img, dx, dy, dw, dh);
        }
        draw();

        const getPt = (e) => {
          const t = e.touches ? e.touches[0] : e;
          return { x: t.clientX, y: t.clientY };
        };

        const onMouseMove = (e) => { if (!dragging) return; const p = getPt(e); offsetX = p.x - startX; offsetY = p.y - startY; draw(); };
        const onMouseUp = () => { dragging = false; };
        canvas.addEventListener('mousedown', (e) => { dragging = true; const p = getPt(e); startX = p.x - offsetX; startY = p.y - offsetY; });
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        _modalCleanup = () => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        canvas.addEventListener('touchstart', (e) => { e.preventDefault(); dragging = true; const p = getPt(e); startX = p.x - offsetX; startY = p.y - offsetY; }, { passive: false });
        canvas.addEventListener('touchmove', (e) => { if (!dragging) return; e.preventDefault(); const p = getPt(e); offsetX = p.x - startX; offsetY = p.y - startY; draw(); }, { passive: false });
        canvas.addEventListener('touchend', () => { dragging = false; });

        zoomSlider.oninput = () => { zoom = parseFloat(zoomSlider.value); draw(); };
        document.getElementById('crop-zout').onclick = () => { zoom = Math.max(0.4, zoom - 0.15); zoomSlider.value = zoom.toFixed(2); draw(); };
        document.getElementById('crop-zin').onclick = () => { zoom = Math.min(3.5, zoom + 0.15); zoomSlider.value = zoom.toFixed(2); draw(); };
        document.getElementById('crop-reset').onclick = () => { zoom = 1; offsetX = 0; offsetY = 0; zoomSlider.value = '1'; draw(); };

        document.getElementById('crop-cancel').onclick = () => {
          closeModal();
          if (onCancel) onCancel();
        };

        document.getElementById('crop-apply').onclick = () => {
          const out = document.createElement('canvas');
          out.width = outputSize;
          out.height = outputSize;
          const octx = out.getContext('2d');
          const ratio = outputSize / VIEW;
          const scale = baseScale * zoom * ratio;
          const dw = img.width * scale;
          const dh = img.height * scale;
          const dx = (outputSize - dw) / 2 + offsetX * ratio;
          const dy = (outputSize - dh) / 2 + offsetY * ratio;
          octx.drawImage(img, dx, dy, dw, dh);
          const dataUrl = out.toDataURL('image/webp', 0.86);
          closeModal();
          onCropped(dataUrl);
        };
      };
      img.onerror = () => { showToast('Invalid image file', 'error'); if (onCancel) onCancel(); };
      img.src = ev.target.result;
    };
    reader.onerror = () => { showToast('Failed to read image', 'error'); if (onCancel) onCancel(); };
    reader.readAsDataURL(file);
  }

  const KNOWN_BRAND_DOMAINS = {
    bsn: 'bsn.com.my', mybsn: 'bsn.com.my', maybank: 'maybank2u.com.my', maybank2u: 'maybank2u.com.my',
    cimb: 'cimbclicks.com.my', rhb: 'rhbgroup.com', pbe: 'pbebank.com', 'public bank': 'pbebank.com',
    hongleong: 'hlb.com.my', hlb: 'hlb.com.my', ambank: 'ambank.com.my', 'bank islam': 'bankislam.com',
    bankrakyat: 'bankrakyat.com.my', tng: 'touchngo.com.my', 'touch n go': 'touchngo.com.my',
    mydigitalid: 'digital-id.my', myjpj: 'jpj.gov.my', mytax: 'hasil.gov.my', lhdn: 'hasil.gov.my',
    kwsp: 'kwsp.gov.my', epf: 'kwsp.gov.my', grab: 'grab.com', shopee: 'shopee.com.my',
    lazada: 'lazada.com.my', google: 'google.com', github: 'github.com', netflix: 'netflix.com',
    spotify: 'spotify.com', instagram: 'instagram.com', facebook: 'facebook.com', whatsapp: 'whatsapp.com',
    toyota: 'toyota.com.my', bezza: 'perodua.com.my', perodua: 'perodua.com.my', myvi: 'perodua.com.my',
    saga: 'proton.com', proton: 'proton.com', honda: 'honda.com.my', yamaha: 'yamaha-motor.com.my',
    gxbank: 'gxbank.my', 'aeon bank': 'aeonbank.com.my', asnb: 'asnb.com.my',
    'tabung haji': 'tabunghaji.gov.my', thijari: 'tabunghaji.gov.my',
    tnb: 'tnb.com.my', mytnb: 'tnb.com.my', setel: 'setel.com',
    unifi: 'unifi.com.my', time: 'time.com.my', maxis: 'maxis.com.my',
    celcomdigi: 'celcomdigi.com', '99 speedmart': '99speedmart.com.my',
    lotus: 'lotuss.com.my', mrdiy: 'mrdiy.com', 'public gold': 'publicgold.com.my'
  };

  function resolveDomainForQuery(query, urlHint = '') {
    if (urlHint) {
      try {
        const u = new URL(urlHint.startsWith('http') ? urlHint : 'https://' + urlHint);
        if (u.hostname && u.hostname.includes('.')) return [u.hostname];
      } catch {}
    }
    const clean = (query || '').trim().toLowerCase();
    if (!clean) return [];
    if (KNOWN_BRAND_DOMAINS[clean]) return [KNOWN_BRAND_DOMAINS[clean]];
    for (const [k, d] of Object.entries(KNOWN_BRAND_DOMAINS)) {
      if (clean.includes(k)) return [d];
    }
    const slug = clean.replace(/[^a-z0-9]/g, '');
    if (!slug) return [];
    return [`${slug}.com.my`, `${slug}.com`];
  }

  async function findLogoOnInternet(query, urlHint = '') {
    const domains = resolveDomainForQuery(query, urlHint);
    if (domains.length === 0) throw new Error('Enter a name or website first');

    const tryLoadUrl = (url) => new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => reject(new Error('Timeout')), 4500);
      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth < 24 && img.naturalHeight < 24) return reject(new Error('No valid logo'));
        try {
          const c = document.createElement('canvas');
          c.width = 128; c.height = 128;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 128, 128);
          resolve(c.toDataURL('image/png'));
        } catch {
          resolve(url);
        }
      };
      img.onerror = () => { clearTimeout(timer); reject(new Error('Load failed')); };
      img.src = url;
    });

    for (const dom of domains) {
      const candidates = [
        `https://logo.clearbit.com/${dom}?size=128`,
        `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128`
      ];
      for (const url of candidates) {
        try {
          const res = await tryLoadUrl(url);
          if (res) return res;
        } catch {}
      }
    }
    throw new Error('Logo not found on internet');
  }

  function safeCommonsImageUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && ['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(url.hostname)
        ? url.href
        : '';
    } catch {
      return '';
    }
  }

  function safeCommonsPageUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.hostname === 'commons.wikimedia.org'
        ? url.href
        : '';
    } catch {
      return '';
    }
  }

  function plainTextFromHtml(value) {
    const doc = new DOMParser().parseFromString(String(value || ''), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  async function searchCommonsVehicleLogos(query) {
    const cleanQuery = query.replace(/["<>]/g, '').trim().slice(0, 100);
    if (!cleanQuery) throw new Error('Enter a vehicle brand first.');

    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: `intitle:"${cleanQuery} logo"`,
      gsrnamespace: '6',
      gsrlimit: '10',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiurlwidth: '256',
      format: 'json',
      origin: '*'
    });
    const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`);
    if (!response.ok) throw new Error('Wikimedia Commons search failed.');

    const payload = await response.json();
    if (payload.error) throw new Error('Wikimedia Commons search failed.');

    const brandToken = cleanQuery.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, '');
    const pages = Object.values(payload.query?.pages || {});
    pages.sort((a, b) => {
      const titleA = String(a.title || '').replace(/^File:/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const titleB = String(b.title || '').replace(/^File:/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const scoreA = titleA.startsWith(`${brandToken}logo`) ? 0 : 1;
      const scoreB = titleB.startsWith(`${brandToken}logo`) ? 0 : 1;
      return scoreA - scoreB || a.index - b.index;
    });

    return pages
      .map(page => {
        const info = page.imageinfo?.[0];
        const metadata = info?.extmetadata || {};
        const thumbnailUrl = safeCommonsImageUrl(info?.thumburl || info?.url || '');
        const sourceUrl = safeCommonsPageUrl(info?.descriptionurl || '');
        if (!thumbnailUrl || !sourceUrl) return null;
        return {
          title: plainTextFromHtml(page.title.replace(/^File:/, '')),
          thumbnailUrl,
          sourceUrl,
          license: plainTextFromHtml(metadata.LicenseShortName?.value || metadata.UsageTerms?.value || 'License details unavailable'),
          author: plainTextFromHtml(metadata.Artist?.value || '')
        };
      })
      .filter(Boolean);
  }

  function loadCommonsLogoAsDataUrl(url) {
    const safeUrl = safeCommonsImageUrl(url);
    if (!safeUrl) return Promise.reject(new Error('Invalid Wikimedia image URL.'));

    return new Promise((resolve, reject) => {
      const image = new Image();
      const timeout = setTimeout(() => reject(new Error('Wikimedia image request timed out.')), 10000);
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        clearTimeout(timeout);
        if (!image.naturalWidth || !image.naturalHeight) return reject(new Error('Invalid image.'));
        try {
          const size = 128;
          const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
          const width = Math.round(image.naturalWidth * scale);
          const height = Math.round(image.naturalHeight * scale);
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext('2d');
          if (!context) return reject(new Error('Unable to prepare image.'));
          context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          reject(new Error('Unable to save this image locally.'));
        }
      };
      image.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Unable to load Wikimedia image.'));
      };
      image.src = safeUrl;
    });
  }

  function renderPlaceholderArt(kind, label = '') {
    if (kind === 'ladang') {
      return `<svg viewBox="0 0 400 160" class="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="lg_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#064e3b"/><stop offset="55%" stop-color="#065f46"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs>
        <rect width="400" height="160" fill="url(#lg_bg)"/>
        <circle cx="320" cy="42" r="26" fill="#fbbf24" opacity="0.25"/>
        <path d="M0 120 Q90 85 190 112 T400 105 L400 160 L0 160 Z" fill="#047857" opacity="0.6"/>
        <path d="M0 135 Q130 108 260 132 T400 128 L400 160 L0 160 Z" fill="#064e3b"/>
        <g stroke="#34d399" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.75">
          <path d="M85 130 Q88 95 92 70"/><path d="M92 70 Q68 58 55 72"/><path d="M92 70 Q75 50 95 45"/><path d="M92 70 Q112 52 125 68"/><path d="M92 70 Q114 68 122 84"/>
          <path d="M180 132 Q182 102 184 82"/><path d="M184 82 Q164 72 155 84"/><path d="M184 82 Q176 64 192 62"/><path d="M184 82 Q204 70 212 85"/>
        </g>
      </svg>`;
    }
    if (kind === 'vehicle') {
      return `<div class="w-full h-full bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-900 flex flex-col items-center justify-center p-2">
        <svg viewBox="0 0 120 60" class="w-20 h-10 text-indigo-300/80" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M18 40 L26 22 Q30 16 40 16 L74 16 Q84 16 90 24 L104 30 Q108 32 108 38 L108 42 L14 42 Z" fill="rgba(99,102,241,0.18)"/>
          <circle cx="34" cy="43" r="7" fill="#0f172a"/><circle cx="88" cy="43" r="7" fill="#0f172a"/>
        </svg>
        <span class="text-[10px] font-semibold text-indigo-200/70 truncate max-w-full">${esc(label || 'Vehicle')}</span>
      </div>`;
    }
    return `<div class="w-full h-full bg-gradient-to-br from-amber-900/70 via-yellow-950 to-slate-900 flex flex-col items-center justify-center p-2">
      <div class="w-10 h-10 rounded-full bg-gradient-to-br from-amber-300 to-yellow-600 shadow-lg shadow-amber-500/25 flex items-center justify-center text-slate-950 font-bold text-sm">Au</div>
    </div>`;
  }

  function renderEntryIcon(iconObj, sizeCls = 'w-10 h-10', textCls = 'text-sm') {
    if (!iconObj || !iconObj.type) {
      return `<div class="${sizeCls} rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">${iconSvg('lock', 'w-5 h-5')}</div>`;
    }
    if (iconObj.type === 'image' && iconObj.value) {
      return `<img src="${esc(iconObj.value)}" alt="icon" class="${sizeCls} rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700" />`;
    }
    if (iconObj.type === 'emoji' && iconObj.value) {
      return `<div class="${sizeCls} rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-xl">${esc(iconObj.value)}</div>`;
    }
    if (iconObj.type === 'app') {
      const app = PREDEFINED_APPS.find(a => a.id === iconObj.value) || PREDEFINED_APPS[0];
      return `<div class="${sizeCls} rounded-xl flex items-center justify-center shrink-0 font-bold ${textCls} shadow-sm" style="background:${app.bg};color:${app.fg}">${esc(app.short)}</div>`;
    }
    return `<div class="${sizeCls} rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">${iconSvg(iconObj.value || 'lock', 'w-5 h-5')}</div>`;
  }

  function renderProfileAvatar(profile, sizeCls = 'w-14 h-14', roundedCls = 'rounded-2xl') {
    if (profile.iconEmoji && !profile.avatar) {
      return `<div class="${sizeCls} ${roundedCls} flex items-center justify-center text-2xl shrink-0 border-2" style="background:${esc(profile.color || '#16a34a')}22;border-color:${esc(profile.color || '#16a34a')}">${esc(profile.iconEmoji)}</div>`;
    }
    if (profile.avatar) {
      return `<img src="${esc(profile.avatar)}" alt="${esc(profile.name || 'Unknown')}" class="${sizeCls} ${roundedCls} object-cover border-2 shrink-0" style="border-color:${esc(profile.color || '#3b82f6')}" />`;
    }
    return `<div class="${sizeCls} ${roundedCls} bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center shrink-0 overflow-hidden" title="Unknown User">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-3/5 h-3/5 opacity-80">
        <path fill-rule="evenodd" d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z" clip-rule="evenodd"/>
      </svg>
    </div>`;
  }

  function passwordStrength(pw) {
    if (!pw) return { score: 0, label: 'None', color: 'bg-slate-500', text: 'text-slate-400' };
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^a-zA-Z0-9]/.test(pw)) score++;
    if (score <= 2) return { score, label: 'Weak', color: 'bg-rose-500', text: 'text-rose-400' };
    if (score === 3) return { score, label: 'Fair', color: 'bg-amber-500', text: 'text-amber-400' };
    if (score === 4) return { score, label: 'Strong', color: 'bg-emerald-500', text: 'text-emerald-400' };
    return { score, label: 'Very Strong', color: 'bg-blue-500', text: 'text-blue-400' };
  }

  // =========================================================================
  // 7. SAMPLE VAULT SEEDER (Optional 1-tap demo data)
  // =========================================================================
  function makeDevAvatarDataUrl(bg1, bg2, initials) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
      <rect width="160" height="160" fill="url(#g)"/>
      <circle cx="80" cy="60" r="28" fill="rgba(255,255,255,0.28)"/>
      <path d="M28 148c4-28 24-44 52-44s48 16 52 44" fill="rgba(255,255,255,0.28)"/>
      <text x="80" y="92" text-anchor="middle" font-family="sans-serif" font-size="36" font-weight="700" fill="#ffffff">${initials}</text>
    </svg>`;
    return 'data:image/svg+xml;base64,' + btoa(svg);
  }

  function generateDevRandomUsers(maxCount = 5) {
    const count = Math.max(2, Math.min(5, Math.floor(Math.random() * 4) + 2)); // 2 to 5 users
    const pool = [
      { name: 'Mustaza', desc: 'Personal Vault', color: '#6366f1', avatar: makeDevAvatarDataUrl('#312e81', '#6366f1', 'M'), plate: 'VBN 1234', car: 'Toyota', ic: '900101-05-7621', phone: '012-345 6789', email: 'mustaza@email.com' },
      { name: 'Aiman Hakim', desc: 'Work & Vehicles', color: '#10b981', avatar: '', plate: 'JQR 4412', car: 'Honda', ic: '930415-01-3321', phone: '013-982 1140', email: 'aiman.h@email.com' },
      { name: 'Siti Nur', desc: 'Family & Bills', color: '#ec4899', avatar: makeDevAvatarDataUrl('#831843', '#ec4899', 'SN'), plate: 'WXY 9012', car: 'Saga', ic: '881120-14-5582', phone: '019-221 8890', email: 'sitinur@email.com' },
      { name: 'Farah Nadia', desc: 'Travel & Cards', color: '#f59e0b', avatar: '', plate: 'VCD 5678', car: 'Bezza', ic: '950708-10-4190', phone: '017-664 3021', email: 'farah.n@email.com' },
      { name: 'Haziq Zaki', desc: 'Dev & Gaming', color: '#06b6d4', avatar: makeDevAvatarDataUrl('#164e63', '#06b6d4', 'HZ'), plate: 'BPL 8831', car: 'Perodua', ic: '970219-08-6013', phone: '011-552 7734', email: 'haziq.dev@email.com' }
    ];
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
    const ts = nowISO();
    AppState.vault.profiles = [];
    AppState.vault.entries = [];

    shuffled.forEach((u, idx) => {
      const pid = uid();
      const baseUser = u.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      AppState.vault.profiles.push({
        id: pid, name: u.name, description: u.desc, color: u.color, avatar: u.avatar,
        pinHash: '', archived: false, order: idx, createdAt: ts,
        emails: [
          { id: uid(), provider: 'Gmail', address: `${baseUser}@gmail.com`, isPrimary: true, notes: 'Main personal email' },
          { id: uid(), provider: 'Yahoo', address: `${baseUser}@yahoo.com`, isPrimary: false, notes: 'Secondary email' },
          { id: uid(), provider: 'Outlook', address: `${baseUser}@outlook.com`, isPrimary: false, notes: 'Work & billing' }
        ]
      });
      AppState.vault.entries.push(
        {
          id: uid(), profileId: pid, name: 'Identity Card', categoryId: 'cat_personal',
          icon: { type: 'svg', value: 'user' }, description: 'MyKad & Contact',
          tags: ['identity'], favorite: true, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'Full Name (As Per IC)', type: 'Text', value: u.name.toUpperCase(), sensitive: false },
            { id: uid(), label: 'IC Number', type: 'Account Number', value: u.ic, sensitive: true },
            { id: uid(), label: 'Phone Number', type: 'Phone', value: u.phone, sensitive: false },
            { id: uid(), label: 'No. Gaji', type: 'Custom', value: `GJ-${10400 + idx * 37}`, sensitive: false },
            { id: uid(), label: 'No. Daftar Kelahiran', type: 'Custom', value: `DK-${88210 + idx * 19}`, sensitive: false },
            { id: uid(), label: 'Email (Primary)', type: 'Email', value: `${baseUser}@gmail.com`, sensitive: false }
          ],
          history: []
        },
        {
          id: uid(), profileId: pid, name: u.car, categoryId: 'cat_vehicles',
          icon: { type: 'app', value: u.car.toLowerCase() === 'saga' ? 'proton' : u.car.toLowerCase() === 'bezza' ? 'perodua' : 'toyota' },
          description: `${u.car} Vehicle`, tags: ['vehicle'], favorite: false, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'Make / Model', type: 'Text', value: u.car, sensitive: false },
            { id: uid(), label: 'Plate Number', type: 'Text', value: u.plate, sensitive: false },
            { id: uid(), label: 'Year', type: 'Number', value: String(2019 + idx), sensitive: false },
            { id: uid(), label: 'Road Tax Expiry', type: 'Date', value: new Date(Date.now() + (12 + idx * 25) * 86400000).toISOString().slice(0, 10), sensitive: false }
          ],
          history: []
        },
        {
          id: uid(), profileId: pid, name: 'myBSN', categoryId: 'cat_cards',
          icon: { type: 'app', value: 'bsn' }, description: 'Debit Card',
          tags: ['banking'], favorite: true, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'Number', type: 'Account Number', value: `42819000${1000 + idx * 111}`, sensitive: true },
            { id: uid(), label: 'PIN', type: 'PIN', value: `${102030 + idx}`, sensitive: true }
          ],
          history: []
        }
      );
    });
  }

  function loadSampleDataIntoVault() {
    const p1 = {
      id: uid(), name: 'Mustaza', description: 'Personal Vault', color: '#3b82f6', avatar: '', pinHash: '', archived: false, order: 0, createdAt: nowISO(),
      emails: [
        { id: uid(), provider: 'Gmail', address: 'mustaza@gmail.com', isPrimary: true, notes: 'Primary personal email' },
        { id: uid(), provider: 'Yahoo', address: 'mustaza@yahoo.com', isPrimary: false, notes: 'Legacy account' },
        { id: uid(), provider: 'Outlook', address: 'mustaza@outlook.com', isPrimary: false, notes: 'Work correspondence' }
      ]
    };
    const p2 = { id: uid(), name: 'Family Shared', description: 'Household bills & Wi-Fi', color: '#10b981', avatar: '', pinHash: '', archived: false, order: 1, createdAt: nowISO() };
    AppState.vault.profiles = [p1, p2];

    const ts = nowISO();
    AppState.vault.entries = [
      {
        id: uid(), profileId: p1.id, name: 'myBSN', categoryId: 'cat_cards',
        icon: { type: 'app', value: 'bsn' }, description: 'BSN Visa Debit Card',
        tags: ['banking', 'debit'], favorite: true, pinned: true, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'Number', type: 'Account Number', value: '282748382829282', sensitive: true },
          { id: uid(), label: 'EXP', type: 'Text', value: '02/31', sensitive: false },
          { id: uid(), label: 'CVV', type: 'PIN', value: '111', sensitive: true },
          { id: uid(), label: 'PIN', type: 'PIN', value: '000000', sensitive: true }
        ],
        history: []
      },
      {
        id: uid(), profileId: p1.id, name: 'MyDigitalID', categoryId: 'cat_gov',
        icon: { type: 'app', value: 'mydigitalid' }, description: 'National Digital Identity',
        tags: ['gov', 'identity'], favorite: true, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'Username', type: 'Text', value: 'mustaza.id', sensitive: false },
          { id: uid(), label: 'Password', type: 'Password', value: 'MyD1g!tal#2026', sensitive: true },
          { id: uid(), label: 'IC Number', type: 'Account Number', value: '900101-05-5123', sensitive: true },
          { id: uid(), label: 'PIN', type: 'PIN', value: '482910', sensitive: true },
          { id: uid(), label: 'Recovery Email', type: 'Email', value: 'mustaza@example.com', sensitive: false },
          { id: uid(), label: 'Notes', type: 'Multiline Text', value: 'Personal account', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: p1.id, name: 'Maybank2u', categoryId: 'cat_banks',
        icon: { type: 'app', value: 'maybank' }, description: 'Main savings account',
        tags: ['banking'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'Username', type: 'Text', value: 'mustaza_mbb', sensitive: false },
          { id: uid(), label: 'Password', type: 'Password', value: 'Mbb!Secure9921', sensitive: true },
          { id: uid(), label: 'Account Number', type: 'Account Number', value: '114011882930', sensitive: true },
          { id: uid(), label: 'Website', type: 'URL', value: 'https://www.maybank2u.com.my', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: p2.id, name: 'Home Fiber Wi-Fi', categoryId: 'cat_wifi',
        icon: { type: 'svg', value: 'wifi' }, description: 'Living room router',
        tags: ['home', 'wifi'], favorite: true, pinned: true, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'SSID', type: 'Text', value: 'MustazaHome_5G', sensitive: false },
          { id: uid(), label: 'Password', type: 'Password', value: 'HomeWifi#2026!', sensitive: true }
        ],
        history: []
      },
      {
        id: uid(), profileId: p1.id, name: 'Toyota', categoryId: 'cat_vehicles',
        icon: { type: 'app', value: 'toyota' }, description: 'Toyota Vios',
        tags: ['vehicle', 'car'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'Make / Model', type: 'Text', value: 'Toyota Vios 1.5G', sensitive: false },
          { id: uid(), label: 'Plate Number', type: 'Text', value: 'VBN 1234', sensitive: false },
          { id: uid(), label: 'Chassis Number', type: 'Account Number', value: 'PN153SY5100123456', sensitive: false },
          { id: uid(), label: 'Engine Number', type: 'Text', value: '2NR-X918273', sensitive: false },
          { id: uid(), label: 'Year', type: 'Number', value: '2022', sensitive: false },
          { id: uid(), label: 'Color', type: 'Text', value: 'Silver Metallic', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: p1.id, name: 'Bezza', categoryId: 'cat_vehicles',
        icon: { type: 'app', value: 'perodua' }, description: 'Perodua Bezza',
        tags: ['vehicle', 'car'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'Make / Model', type: 'Text', value: 'Perodua Bezza 1.3 AV', sensitive: false },
          { id: uid(), label: 'Plate Number', type: 'Text', value: 'VCD 5678', sensitive: false },
          { id: uid(), label: 'Chassis Number', type: 'Account Number', value: 'PM2B300S000987654', sensitive: false },
          { id: uid(), label: 'Engine Number', type: 'Text', value: '1NR-VE445566', sensitive: false },
          { id: uid(), label: 'Year', type: 'Number', value: '2023', sensitive: false },
          { id: uid(), label: 'Color', type: 'Text', value: 'Granite Grey', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: p1.id, name: 'Saga', categoryId: 'cat_vehicles',
        icon: { type: 'app', value: 'proton' }, description: 'Proton Saga',
        tags: ['vehicle', 'car'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts,
        fields: [
          { id: uid(), label: 'Make / Model', type: 'Text', value: 'Proton Saga 1.3 Premium', sensitive: false },
          { id: uid(), label: 'Plate Number', type: 'Text', value: 'WXY 9012', sensitive: false },
          { id: uid(), label: 'Chassis Number', type: 'Account Number', value: 'PL1BT3STR00554433', sensitive: false },
          { id: uid(), label: 'Engine Number', type: 'Text', value: '4G13P-778899', sensitive: false },
          { id: uid(), label: 'Year', type: 'Number', value: '2021', sensitive: false },
          { id: uid(), label: 'Color', type: 'Text', value: 'Jet Grey', sensitive: false }
        ],
        history: []
      }
    ];
    // Add sample Land & Plantation (Oil Palm, Rubber, Cocoa Beans) & Assets spaces
    const pLadang = {
      id: uid(), name: 'Palm Oil Estate', description: 'Oil Palm & Fertilizer Records', color: '#16a34a', avatar: '', spaceType: 'ladang', iconEmoji: '🌴',
      pinHash: '', archived: false, order: 10, createdAt: ts, emails: [],
      farmStats: { crop: 'Oil Palm', area: '3 Acres', trees: '150', age: '4 Years' }
    };
    const pLadang2 = {
      id: uid(), name: 'Cocoa & Rubber Plot', description: 'Cocoa Beans & Rubber Latex', color: '#059669', avatar: '', spaceType: 'ladang', iconEmoji: '🌱',
      pinHash: '', archived: false, order: 11, createdAt: ts, emails: [],
      farmStats: { crop: 'Cocoa Beans & Rubber', area: '2.5 Acres', trees: '220', age: '3 Years' }
    };
    const pJewelry = {
      id: uid(), name: 'Jewelleries', description: 'My Precious Items', color: '#eab308', avatar: '', spaceType: 'jewelry', iconEmoji: '💎',
      pinHash: '', archived: false, order: 12, createdAt: ts, emails: []
    };
    AppState.vault.profiles.push(pLadang, pLadang2, pJewelry);
    AppState.vault.entries.push(
      {
        id: uid(), profileId: pLadang.id, name: 'Oil Palm Harvest (FFB)', categoryId: 'cat_ladang',
        icon: { type: 'emoji', value: '🌴' }, description: '1,450 kg • Oil Palm',
        tags: ['oil palm', 'harvest'], favorite: true, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Crop Type', type: 'Text', value: 'Oil Palm', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-11-18', sensitive: false },
          { id: uid(), label: 'Yield / Qty', type: 'Text', value: '1,450 kg', sensitive: false },
          { id: uid(), label: 'Harvest / Income (RM)', type: 'Number', value: '1160', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: pLadang.id, name: 'PowerGro NPK Fertilizer', categoryId: 'cat_ladang',
        icon: { type: 'emoji', value: '🌿' }, description: 'RM 125 • Oil Palm Care',
        tags: ['fertilizer', 'oil palm'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Crop Type', type: 'Text', value: 'Oil Palm', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-10-12', sensitive: false },
          { id: uid(), label: 'Yield / Qty', type: 'Text', value: '50 kg bag', sensitive: false },
          { id: uid(), label: 'Expense (RM)', type: 'Number', value: '125', sensitive: false },
          { id: uid(), label: 'Fertilizer Schedule', type: 'Checklist', value: JSON.stringify([
            { id: uid(), text: 'Apply NPK fertilizer', done: true },
            { id: uid(), text: 'Inspect for pests', done: true },
            { id: uid(), text: 'Prune old fronds', done: false },
            { id: uid(), text: 'Clear drainage ditches', done: false }
          ]), sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: pLadang2.id, name: 'Cocoa Beans Harvest', categoryId: 'cat_ladang',
        icon: { type: 'emoji', value: '🍫' }, description: '320 kg • Dried Cocoa Beans',
        tags: ['cocoa beans', 'harvest'], favorite: true, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Crop Type', type: 'Text', value: 'Cocoa Beans', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-11-25', sensitive: false },
          { id: uid(), label: 'Yield / Qty', type: 'Text', value: '320 kg dried', sensitive: false },
          { id: uid(), label: 'Harvest / Income (RM)', type: 'Number', value: '3840', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: pLadang2.id, name: 'Rubber Latex Collection', categoryId: 'cat_ladang',
        icon: { type: 'emoji', value: '🌳' }, description: '480 kg • Natural Rubber',
        tags: ['rubber', 'harvest'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Crop Type', type: 'Text', value: 'Rubber', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-11-28', sensitive: false },
          { id: uid(), label: 'Yield / Qty', type: 'Text', value: '480 kg cup lump', sensitive: false },
          { id: uid(), label: 'Harvest / Income (RM)', type: 'Number', value: '1680', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: pJewelry.id, name: '1 Dinar', categoryId: 'cat_jewelry',
        icon: { type: 'emoji', value: '🪙' }, description: '4.25 g • 999.9 Gold',
        tags: ['gold'], favorite: true, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Item Name / Type', type: 'Text', value: 'Gold', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-08-20', sensitive: false },
          { id: uid(), label: 'Purchase Price (RM)', type: 'Number', value: '1850', sensitive: false },
          { id: uid(), label: 'Purity / Weight (g)', type: 'Text', value: '4.25 g • 999.9', sensitive: false },
          { id: uid(), label: 'Store / Jeweller', type: 'Text', value: 'Gold Shop KL', sensitive: false },
          { id: uid(), label: 'Notes', type: 'Multiline Text', value: 'Good quality gold.', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: pJewelry.id, name: '10 Dinar', categoryId: 'cat_jewelry',
        icon: { type: 'emoji', value: '🥇' }, description: '42.5 g • 999.9 Gold',
        tags: ['gold'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Item Name / Type', type: 'Text', value: 'Gold', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-09-10', sensitive: false },
          { id: uid(), label: 'Purchase Price (RM)', type: 'Number', value: '18200', sensitive: false },
          { id: uid(), label: 'Purity / Weight (g)', type: 'Text', value: '42.5 g • 999.9', sensitive: false },
          { id: uid(), label: 'Store / Jeweller', type: 'Text', value: 'Public Gold', sensitive: false }
        ],
        history: []
      },
      {
        id: uid(), profileId: pJewelry.id, name: 'Silver Bullion 10 oz', categoryId: 'cat_jewelry',
        icon: { type: 'emoji', value: '🥈' }, description: '311.03 g • 999 Silver',
        tags: ['silver'], favorite: false, pinned: false, deletedAt: null,
        createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
        fields: [
          { id: uid(), label: 'Item Name / Type', type: 'Text', value: 'Silver', sensitive: false },
          { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-10-02', sensitive: false },
          { id: uid(), label: 'Purchase Price (RM)', type: 'Number', value: '1450', sensitive: false },
          { id: uid(), label: 'Purity / Weight (g)', type: 'Text', value: '311.03 g • 999 Silver', sensitive: false },
          { id: uid(), label: 'Store / Jeweller', type: 'Text', value: 'Public Gold', sensitive: false }
        ],
        history: []
      }
    );
    AppState.vault.assetMarket = { goldUsdOz: 3808.60, silverUsdOz: 46.07, usdMyr: 4.1604 };
    AppState.vault.assetShoppingList = [
      { id: uid(), name: 'Beras Basmathi 10kg', qty: 1, unit: 'pack', price: 42.00, store: 'NSK', note: 'Faiza / Jasmine', bought: false },
      { id: uid(), name: 'Cooking Oil 5kg', qty: 1, unit: 'btl', price: 31.50, store: 'NSK', note: 'Buruh / Knife', bought: false },
      { id: uid(), name: 'Fresh Milk (2L)', qty: 2, unit: 'btl', price: 14.90, store: '99 Speedmart', note: 'Farm Fresh', bought: false },
      { id: uid(), name: 'Gardenia Bread', qty: 1, unit: 'loaf', price: 4.50, store: '99 Speedmart', note: 'Wholemeal', bought: false },
      { id: uid(), name: 'Coffee Beans', qty: 1, unit: 'pack', price: 38.00, store: 'Shopee', note: 'Arabica roast', bought: false },
      { id: uid(), name: 'Eggs (30 pcs)', qty: 1, unit: 'tray', price: 16.50, store: 'NSK', note: 'Grade A', bought: true }
    ];
  }

  // =========================================================================
  // 8. AUTHENTICATION & LOCK / SETUP SCREENS
  // =========================================================================
  function renderAuthScreen() {
    const app = document.getElementById('app');
    const isSetup = !AppState.meta;

    if (isSetup) {
      app.innerHTML = `
        <div class="relative flex-1 flex items-center justify-center p-4 overflow-hidden">
          <img src="${HERO_BG_IMG}" alt="" aria-hidden="true" class="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none opacity-20 dark:opacity-40" />
          <div class="absolute inset-0 bg-gradient-to-b from-slate-50/75 to-slate-50 dark:from-surface-950/45 dark:to-surface-950 pointer-events-none"></div>
          <div class="relative z-10 w-full max-w-md bg-white/95 dark:bg-surface-800/90 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <img src="${VAULTORA_LOGO_IMG}" alt="Vaultora Logo" class="w-16 h-16 rounded-2xl object-cover mb-5 mx-auto shadow-lg shadow-emerald-500/20 border border-emerald-500/30" />
            <h1 class="text-2xl font-bold text-center">Create Vaultora</h1>
            <p class="text-sm text-slate-500 dark:text-slate-400 text-center mt-1.5">
              Zero-knowledge client-side encryption (AES-256-GCM + PBKDF2-SHA256).
            </p>
            <form id="setup-form" class="mt-6 space-y-4">
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Master Password</label>
                <input id="setup-pw" type="password" required minlength="8" placeholder="At least 8 characters"
                  class="w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <div id="setup-pw-meter" class="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div class="h-full w-0 transition-all"></div>
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Confirm Master Password</label>
                <input id="setup-pw2" type="password" required minlength="8" placeholder="Re-enter master password"
                  class="w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Optional Quick Unlock PIN (4–8 digits)</label>
                <input id="setup-pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" placeholder="Leave blank to skip"
                  class="w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <button type="submit" class="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold shadow-lg shadow-blue-600/25 transition">
                Initialize Encrypted Vault
              </button>
            </form>
            <div class="mt-4">
              <button id="btn-dev-skip" type="button" class="w-full py-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 font-semibold text-sm transition">
                Quick Dev Access (Skip Password &amp; Load Sample)
              </button>
            </div>
            <div class="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700/70 text-center">
              <button id="btn-restore-initial" class="text-sm font-medium text-blue-500 hover:text-blue-400">
                Restore Existing Vault from .VAULT Backup
              </button>
            </div>
          </div>
        </div>
      `;

      const pwInput = document.getElementById('setup-pw');
      pwInput.addEventListener('input', () => {
        const st = passwordStrength(pwInput.value);
        const bar = document.querySelector('#setup-pw-meter > div');
        bar.className = `h-full transition-all ${st.color}`;
        bar.style.width = `${(st.score / 5) * 100}%`;
      });

      document.getElementById('setup-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const pw = document.getElementById('setup-pw').value;
        const pw2 = document.getElementById('setup-pw2').value;
        const pin = document.getElementById('setup-pin').value.trim();
        if (pw !== pw2) return showToast('Passwords do not match', 'error');
        if (pw.length < 8) return showToast('Master password must be at least 8 characters', 'error');

        const salt = CryptoEngine.randomBytes(16);
        const key = await CryptoEngine.deriveKey(pw, salt);
        const verifier = await CryptoEngine.hashVerifier(pw, salt);
        const pinVerifier = pin ? await CryptoEngine.hashVerifier('PIN:' + pin, salt) : null;
        const recoveryKey = CryptoEngine.generateRecoveryKey();
        const recoveryHash = await CryptoEngine.hashVerifier('REC:' + recoveryKey, salt);

        AppState.meta = {
          salt: CryptoEngine.toBase64(salt),
          verifier,
          pinVerifier,
          recoveryHash,
          pinEncryptedMaster: pin ? await CryptoEngine.encryptJSON({ pw }, await CryptoEngine.deriveKey('PIN_WRAP:' + pin, salt, 100000)) : null,
          failedAttempts: 0,
          lockoutUntil: 0
        };
        AppState.masterKey = key;
        AppState.vault = createEmptyVault();
        AppState.unlocked = true;
        AppState.screen = 'home';

        await saveMeta();
        await saveVault();
        resetAutoLock();

        openModal(`
          <div class="text-center space-y-4">
            <div class="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">${iconSvg('key', 'w-6 h-6')}</div>
            <h2 class="text-xl font-bold">Save Your Recovery Key</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">
              If you forget your Master Password, this key is the only way to recover backups. Never store it unencrypted in cloud drives.
            </p>
            <div class="p-3 rounded-xl bg-slate-100 dark:bg-surface-900 font-mono text-xs sm:text-sm break-all select-all border border-slate-200 dark:border-slate-700">${esc(recoveryKey)}</div>
            <div class="flex gap-2">
              <button id="copy-rk" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 font-medium text-sm">Copy Key</button>
              <button id="done-rk" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white font-medium text-sm">I Saved It</button>
            </div>
          </div>
        `);
        document.getElementById('copy-rk').onclick = () => copySensitive(recoveryKey, 'Recovery Key', true);
        document.getElementById('done-rk').onclick = () => { closeModal(); render(); };
      });

      document.getElementById('btn-dev-skip').onclick = async () => {
        const devPw = 'PROTOTYPE_DEV_MODE_KEY';
        const salt = CryptoEngine.randomBytes(16);
        const key = await CryptoEngine.deriveKey(devPw, salt, 10000);
        AppState.meta = {
          salt: CryptoEngine.toBase64(salt),
          verifier: await CryptoEngine.hashVerifier(devPw, salt),
          devMode: true,
          failedAttempts: 0,
          lockoutUntil: 0
        };
        AppState.masterKey = key;
        AppState.vault = createEmptyVault();
        loadSampleDataIntoVault();
        AppState.unlocked = true;
        AppState.screen = 'home';
        await saveMeta();
        await saveVault();
        applyTheme();
        resetAutoLock();
        showToast('Dev Mode active — Sample Vault loaded.', 'success');
        render();
      };
      document.getElementById('btn-restore-initial').onclick = () => openRestoreBackupModal(true);
      return;
    }

    const now = Date.now();
    const lockedOut = AppState.meta.lockoutUntil && now < AppState.meta.lockoutUntil;
    const waitSecs = lockedOut ? Math.ceil((AppState.meta.lockoutUntil - now) / 1000) : 0;

    app.innerHTML = `
      <div class="flex-1 flex items-center justify-center p-4">
        <div class="w-full max-w-md bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div class="w-14 h-14 rounded-2xl bg-blue-600/15 text-blue-500 flex items-center justify-center mb-5 mx-auto">
            ${iconSvg('lock', 'w-8 h-8')}
          </div>
          <h1 class="text-2xl font-bold text-center">Vaultora</h1>
          <p class="text-sm text-slate-500 dark:text-slate-400 text-center mt-1">Enter your Master Password${AppState.meta.pinVerifier ? ' or Quick PIN' : ''} to decrypt</p>

          ${lockedOut ? `
            <div class="mt-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-sm text-center">
              Too many failed attempts. Try again in <span id="lockout-cd">${waitSecs}</span>s.
            </div>
          ` : ''}

          <form id="unlock-form" class="mt-6 space-y-4">
            <input id="unlock-input" type="password" required placeholder="${AppState.meta.pinVerifier ? 'Master Password or Quick PIN' : 'Master Password'}"
              ${lockedOut ? 'disabled' : ''}
              class="w-full px-4 py-3.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <button type="submit" ${lockedOut ? 'disabled' : ''} class="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold shadow-lg shadow-blue-600/25 transition">
              Unlock Vault
            </button>
          </form>

          ${AppState.meta.devMode ? `
            <button id="btn-dev-unlock" type="button" class="w-full mt-3 py-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 text-xs font-semibold">
              Quick Dev Unlock (No Password)
            </button>
          ` : ''}
          <div class="mt-5 pt-4 border-t border-slate-200 dark:border-slate-700/70 flex justify-between items-center text-xs text-slate-500">
            <span>AES-256-GCM Encrypted</span>
            <button id="btn-unlock-restore" class="text-blue-500 hover:underline font-medium">Restore Backup</button>
          </div>
        </div>
      </div>
    `;

    if (lockedOut) {
      const iv = setInterval(() => {
        const rem = Math.ceil((AppState.meta.lockoutUntil - Date.now()) / 1000);
        const el = document.getElementById('lockout-cd');
        if (!el || rem <= 0) { clearInterval(iv); render(); }
        else el.textContent = rem;
      }, 1000);
    }

    document.getElementById('unlock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = document.getElementById('unlock-input').value;
      const salt = CryptoEngine.fromBase64(AppState.meta.salt);
      let passwordToUse = val;
      let valid = false;

      const vHash = await CryptoEngine.hashVerifier(val, salt);
      if (vHash === AppState.meta.verifier) {
        valid = true;
      } else if (AppState.meta.pinVerifier && AppState.meta.pinEncryptedMaster) {
        const pHash = await CryptoEngine.hashVerifier('PIN:' + val, salt);
        if (pHash === AppState.meta.pinVerifier) {
          try {
            const wrapKey = await CryptoEngine.deriveKey('PIN_WRAP:' + val, salt, 100000);
            const dec = await CryptoEngine.decryptJSON(AppState.meta.pinEncryptedMaster, wrapKey);
            passwordToUse = dec.pw;
            valid = true;
          } catch {}
        }
      }

      if (!valid) {
        AppState.meta.failedAttempts = (AppState.meta.failedAttempts || 0) + 1;
        const delays = [0, 0, 0, 5, 15, 30, 60];
        const delaySec = delays[Math.min(AppState.meta.failedAttempts, delays.length - 1)];
        if (delaySec > 0) AppState.meta.lockoutUntil = Date.now() + delaySec * 1000;
        await saveMeta();
        showToast(delaySec > 0 ? `Incorrect credentials. Locked for ${delaySec}s.` : 'Incorrect credentials.', 'error');
        render();
        return;
      }

      try {
        const key = await CryptoEngine.deriveKey(passwordToUse, salt);
        const encVault = await Storage.get('vault_enc');
        const decVault = encVault ? await CryptoEngine.decryptJSON(encVault, key) : createEmptyVault();
        AppState.meta.failedAttempts = 0;
        AppState.meta.lockoutUntil = 0;
        await saveMeta();

        AppState.masterKey = key;
        AppState.vault = decVault;
        AppState.unlocked = true;
        AppState.viewMode = decVault.settings?.viewMode || 'list';
        AppState.screen = 'home';
        applyTheme();
        runAutoTrashCleanup();
        resetAutoLock();
        render();
      } catch (err) {
        showToast('Decryption failed: ' + err.message, 'error');
      }
    });

    const devUnlockBtn = document.getElementById('btn-dev-unlock');
    if (devUnlockBtn) devUnlockBtn.onclick = async () => {
      const salt = CryptoEngine.fromBase64(AppState.meta.salt);
      const key = await CryptoEngine.deriveKey('PROTOTYPE_DEV_MODE_KEY', salt, 10000);
      const encVault = await Storage.get('vault_enc');
      AppState.masterKey = key;
      AppState.vault = encVault ? await CryptoEngine.decryptJSON(encVault, key) : createEmptyVault();
      ensureDefaultCategoriesAndTemplates();
      AppState.unlocked = true;
      AppState.screen = 'home';
      applyTheme();
      resetAutoLock();
      render();
    };
    document.getElementById('btn-unlock-restore').onclick = () => openRestoreBackupModal(false);
  }

  function applyTheme() {
    const theme = AppState.vault?.settings?.theme || 'dark';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }

  function runAutoTrashCleanup() {
    const days = AppState.vault?.settings?.trashAutoCleanDays || 0;
    if (!days) return;
    const cutoff = Date.now() - days * 86400 * 1000;
    const before = AppState.vault.entries.length;
    AppState.vault.entries = AppState.vault.entries.filter(e => !e.deletedAt || new Date(e.deletedAt).getTime() > cutoff);
    if (AppState.vault.entries.length !== before) saveVault();
  }

  // =========================================================================
  // 9. HOME SCREEN — PROFILE MANAGEMENT
  // =========================================================================
  function formatRelTime(iso) {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 60) return `${Math.max(1, mins)}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  }

  function renderHomeScreen() {
    const app = document.getElementById('app');
    const activeAll = AppState.vault.profiles.filter(p => !p.archived);
    const usersList = activeAll.filter(p => (p.spaceType || 'user') === 'user');
    const ladangList = activeAll.filter(p => p.spaceType === 'ladang');
    const jewelryList = activeAll.filter(p => p.spaceType === 'jewelry');
    const allEntries = AppState.vault.entries.filter(e => !e.deletedAt);
    const recent = [...allEntries].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 4);

    // Compute quick totals for Bento Hero
    const mkt = AppState.vault.assetMarket || { goldUsdOz: 3808.60, silverUsdOz: 46.07, usdMyr: 4.1604 };
    const fx = Number(mkt.usdMyr) || 4.1604;
    const GRAMS_OZ = 31.1034768;
    const goldMyrG = (mkt.goldUsdOz / GRAMS_OZ) * fx;
    const silverMyrG = (mkt.silverUsdOz / GRAMS_OZ) * fx;
    let totalAssetVal = 0;
    let totalAssetCost = 0;
    jewelryList.forEach(jp => {
      getProfileEntries(jp.id, false).forEach(e => {
        const metal = detectAssetMetal(e);
        const grams = parseAssetWeightGrams(e);
        const pf = (e.fields || []).find(f => f.label.toLowerCase().includes('price'));
        const cost = parseFloat(String(pf?.value || '0').replace(/[^0-9.-]/g, '')) || 0;
        totalAssetCost += cost;
        if (grams > 0 && metal === 'Gold') totalAssetVal += grams * goldMyrG;
        else if (grams > 0 && metal === 'Silver') totalAssetVal += grams * silverMyrG;
        else totalAssetVal += cost;
      });
    });
    const totalAssetPnl = totalAssetVal - totalAssetCost;
    const totalAssetPnlPct = totalAssetCost > 0 ? (totalAssetPnl / totalAssetCost) * 100 : 0;

    const shopList = (AppState.vault.assetShoppingList || []).map(x => ({
      ...x,
      qty: Number(x.qty) || 1,
      unit: x.unit || 'pcs',
      store: x.store || 'General',
      price: typeof x.price === 'number' ? x.price : (Number(x.customMyr) || 0)
    }));
    const shopUnbought = shopList.filter(x => !x.bought);
    const shopRemaining = shopUnbought.reduce((s, x) => s + (Number(x.price) || 0) * (Number(x.qty) || 1), 0);
    const shopTotal = shopList.reduce((s, x) => s + (Number(x.price) || 0) * (Number(x.qty) || 1), 0);

    app.innerHTML = `
      <div class="relative overflow-hidden px-4 pt-5 pb-5 border-b border-slate-200/80 dark:border-white/10">
        <img src="${HERO_BG_IMG}" alt="" aria-hidden="true" class="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none opacity-25 dark:opacity-55 scale-105" />
        <div class="absolute inset-0 bg-gradient-to-b from-slate-50/70 via-slate-50/85 to-slate-50 dark:from-surface-950/35 dark:via-surface-950/75 dark:to-surface-950 pointer-events-none"></div>
        <div class="relative z-10">
        <div class="flex items-center justify-between max-w-lg mx-auto">
          <div class="flex items-center gap-2.5">
            <img src="${VAULTORA_LOGO_IMG}" alt="Vaultora Logo" class="w-9 h-9 rounded-xl object-cover shadow-lg shadow-emerald-500/25 border border-emerald-500/30 shrink-0" />
            <div>
              <h1 class="text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">Vaultora</h1>
              <p class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">Personal Hub &bull; Encrypted</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <button id="btn-import-export" title="Import & Export" class="p-2 rounded-xl bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 transition">${iconSvg('download', 'w-4 h-4')}</button>
            <button id="btn-app-settings" title="Settings" class="p-2 rounded-xl bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 transition">${iconSvg('settings', 'w-4 h-4')}</button>
            <button id="btn-emergency-lock" title="Lock Vault" class="p-2 rounded-xl bg-rose-500/15 text-rose-500 dark:text-rose-400 border border-rose-500/20 transition">${iconSvg('lock', 'w-4 h-4')}</button>
          </div>
        </div>

        <!-- Bento Hero Summary Card (Interactive) -->
        <div class="max-w-lg mx-auto mt-4 rounded-3xl bg-zinc-900/90 backdrop-blur-md text-white p-4 border border-white/10 shadow-xl">
          <div class="grid grid-cols-3 gap-2 divide-x divide-white/10">
            <button type="button" id="hero-go-assets" class="text-left hover:opacity-85 active:scale-[0.98] transition">
              <p class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Assets Value</p>
              <p class="text-base sm:text-lg font-extrabold text-amber-400 mt-0.5 tabular-nums">RM ${totalAssetVal.toLocaleString('en-US', { maximumFractionDigits: 0 })}</p>
            </button>
            <button type="button" id="hero-go-pnl" class="pl-3 text-left hover:opacity-85 active:scale-[0.98] transition">
              <p class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Assets P/L</p>
              <p class="text-base sm:text-lg font-extrabold ${totalAssetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'} mt-0.5 tabular-nums">${totalAssetPnl >= 0 ? '+' : ''}${totalAssetPnlPct.toFixed(1)}%</p>
            </button>
            <button type="button" id="hero-go-records" class="pl-3 text-left hover:opacity-85 active:scale-[0.98] transition">
              <p class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Records</p>
              <p class="text-base sm:text-lg font-extrabold text-white mt-0.5 tabular-nums">${allEntries.length} <span class="text-xs text-zinc-400 font-normal">›</span></p>
            </button>
          </div>
        </div>

        <!-- 2x2 Bento Space Tiles -->
        <div class="max-w-lg mx-auto mt-3.5 grid grid-cols-2 gap-2.5">
          <button id="tile-users" class="p-3.5 rounded-2xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 hover:border-emerald-400/50 flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 dark:text-indigo-400 flex items-center justify-center shrink-0">${iconSvg('user', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">People</p>
              <p class="text-[11px] text-slate-400">${usersList.length} profiles</p>
            </div>
          </button>
          <button id="tile-ladang" class="p-3.5 rounded-2xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 hover:border-emerald-400/50 flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">${iconSvg('leaf', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">Land</p>
              <p class="text-[11px] text-slate-400">${ladangList.length} estates</p>
            </div>
          </button>
          <button id="tile-jewelry" class="p-3.5 rounded-2xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 hover:border-amber-400/50 flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">${iconSvg('gem', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">Assets</p>
              <p class="text-[11px] text-slate-400">Gold, Silver &amp; P/L</p>
            </div>
          </button>
          <button id="tile-more" class="p-3.5 rounded-2xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 hover:border-slate-400/50 flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-10 h-10 rounded-xl bg-slate-500/15 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0">${iconSvg('grid', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">All Spaces</p>
              <p class="text-[11px] text-slate-400">${activeAll.length} total</p>
            </div>
          </button>
        </div>

        <!-- 4-Column Quick Tools Grid (Zero Cutoff) -->
        <div class="grid grid-cols-4 gap-2 max-w-lg mx-auto mt-3.5">
          <button id="utool-shopping" class="relative py-2.5 px-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 flex flex-col items-center gap-1 transition shadow-sm shadow-emerald-500/20">
            ${iconSvg('cart', 'w-4 h-4')}
            <span class="text-[11px] font-extrabold leading-none">Shop (${shopUnbought.length})</span>
          </button>
          <button id="utool-reminders" class="py-2.5 px-1.5 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1 transition">
            ${iconSvg('bell', 'w-4 h-4 text-amber-400')}
            <span class="text-[11px] font-semibold leading-none">Alerts</span>
          </button>
          <button id="utool-expenses" class="py-2.5 px-1.5 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1 transition">
            ${iconSvg('wallet', 'w-4 h-4 text-sky-400')}
            <span class="text-[11px] font-semibold leading-none">Expenses</span>
          </button>
          <button id="utool-checklists" class="py-2.5 px-1.5 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1 transition">
            ${iconSvg('check', 'w-4 h-4 text-emerald-400')}
            <span class="text-[11px] font-semibold leading-none">Tasks</span>
          </button>
        </div>
        <button id="utool-activity" class="hidden"></button>
        </div>
      </div>

      <main class="flex-1 p-4 space-y-5 max-w-lg mx-auto w-full pb-24">
        <!-- Compact Shopping Summary Card -->
        <button type="button" id="btn-home-shopping" class="w-full p-3.5 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 hover:border-emerald-400/50 active:scale-[0.99] flex items-center justify-between gap-3 text-left transition animate-slide-up">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              ${iconSvg('cart', 'w-5 h-5')}
            </div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">Shopping List</p>
              <p class="text-xs text-slate-400 mt-0.5 truncate">${shopUnbought.length} items left &bull; <span class="text-emerald-400 font-semibold tabular-nums">RM ${shopRemaining.toFixed(2)}</span></p>
            </div>
          </div>
          <span class="text-xs font-semibold text-emerald-500 shrink-0">Open ›</span>
        </button>

        <!-- Hidden compat overview triggers -->
        <div class="hidden">
          <div id="ov-users"></div><div id="ov-ladang"></div><div id="ov-jewelry"></div><div id="ov-records"></div><button id="btn-qv-seeall"></button>
        </div>

        <!-- Recent Activity -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="font-bold text-sm text-slate-800 dark:text-slate-200">Recent Activity</h2>
            <button id="btn-global-search" class="text-xs font-semibold text-emerald-600 dark:text-emerald-400">See all →</button>
          </div>
          ${recent.length === 0 ? `
            <div class="p-6 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 space-y-3">
              <p class="text-xs text-slate-400">No records yet. Tap People, Land, or Assets above to start.</p>
              <button id="btn-new-profile" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">+ Create First Space</button>
            </div>
          ` : `
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 rounded-2xl divide-y divide-slate-100 dark:divide-white/5">
              ${recent.map(e => {
                const prof = AppState.vault.profiles.find(p => p.id === e.profileId);
                const cat = AppState.vault.categories.find(c => c.id === e.categoryId);
                return `
                  <div data-home-recent="${esc(e.id)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    <div class="flex items-center gap-3 min-w-0">
                      ${renderEntryIcon(e.icon, 'w-10 h-10')}
                      <div class="min-w-0">
                        <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                        <p class="text-xs text-slate-500 truncate">${esc(cat?.name || prof?.name || 'Record')}</p>
                      </div>
                    </div>
                    <span class="text-[11px] text-slate-400 shrink-0">${formatRelTime(e.updatedAt)}</span>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>

        ${AppState.meta?.devMode ? `
          <div class="text-center pt-1">
            <button id="btn-dev-rand-users" class="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-xs font-semibold">
              Randomize Dev Users (Max 5)
            </button>
          </div>
        ` : ''}
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('btn-import-export').onclick = () => { AppState.screen = 'import_export'; render(); };
    document.getElementById('btn-app-settings').onclick = () => { AppState.screen = 'settings'; render(); };
    document.getElementById('btn-emergency-lock').onclick = () => lockVault('Vault locked.');
    document.getElementById('btn-global-search').onclick = () => { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); };
    document.getElementById('btn-qv-seeall').onclick = () => { AppState.screen = 'users_list'; render(); };

    const goUsers = () => { AppState.homeTab = 'user'; AppState.screen = 'users_list'; render(); };
    const goLadang = () => {
      if (ladangList.length >= 1) { AppState.activeProfileId = ladangList[0].id; AppState.screen = 'ladang_view'; render(); }
      else openProfileModal(null, { spaceType: 'ladang', iconEmoji: '🌴', color: '#16a34a' });
    };
    const goJewelry = () => {
      if (jewelryList.length >= 1) { AppState.activeProfileId = jewelryList[0].id; AppState.screen = 'jewelry_view'; render(); }
      else openProfileModal(null, { spaceType: 'jewelry', iconEmoji: '💎', color: '#eab308' });
    };

    document.getElementById('tile-users').onclick = goUsers;
    document.getElementById('ov-users').onclick = goUsers;
    document.getElementById('tile-ladang').onclick = goLadang;
    document.getElementById('ov-ladang').onclick = goLadang;
    document.getElementById('tile-jewelry').onclick = goJewelry;
    document.getElementById('ov-jewelry').onclick = goJewelry;
    document.getElementById('ov-records').onclick = () => { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); };
    document.getElementById('tile-more').onclick = () => { AppState.homeTab = 'all'; AppState.screen = 'users_list'; render(); };
    document.getElementById('utool-shopping').onclick = () => { AppState.screen = 'shopping_view'; render(); };
    document.getElementById('btn-home-shopping').onclick = () => { AppState.screen = 'shopping_view'; render(); };
    document.getElementById('hero-go-assets').onclick = goJewelry;
    document.getElementById('hero-go-pnl').onclick = goJewelry;
    document.getElementById('hero-go-records').onclick = () => { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); };
    document.querySelectorAll('[data-home-shop-toggle]').forEach(btn => {
      btn.onclick = async () => {
        const item = (AppState.vault.assetShoppingList || []).find(x => x.id === btn.dataset.homeShopToggle);
        if (item) {
          item.bought = !item.bought;
          await saveVault();
          render();
        }
      };
    });
    document.getElementById('utool-reminders').onclick = () => { AppState.screen = 'notifications'; render(); };
    document.getElementById('utool-expenses').onclick = () => { AppState.screen = 'expenses_view'; render(); };
    document.getElementById('utool-checklists').onclick = () => { AppState.screen = 'checklists_view'; render(); };
    document.getElementById('utool-activity').onclick = () => { AppState.screen = 'activity_view'; render(); };

    const newP = document.getElementById('btn-new-profile');
    if (newP) newP.onclick = () => openProfileModal(null);
    const devRandBtn = document.getElementById('btn-dev-rand-users');
    if (devRandBtn) devRandBtn.onclick = async () => {
      generateDevRandomUsers(5);
      await saveVault();
      showToast(`Generated ${AppState.vault.profiles.length} random dev profiles.`, 'success');
      render();
    };
    document.querySelectorAll('[data-home-recent]').forEach(el => {
      el.onclick = () => {
        const e = AppState.vault.entries.find(x => x.id === el.getAttribute('data-home-recent'));
        if (e) { AppState.activeProfileId = e.profileId; AppState.activeEntryId = e.id; AppState.screen = 'entry_detail'; render(); }
      };
    });
  }

  function renderUsersListScreen() {
    const app = document.getElementById('app');
    const filterType = AppState.homeTab || 'user';
    const profiles = AppState.vault.profiles
      .filter(p => !p.archived && (filterType === 'all' ? true : (p.spaceType || 'user') === filterType))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const titleMap = { user: 'Users', ladang: 'Ladang & Plantations', jewelry: 'Jewelleries', all: 'All Spaces' };

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="ul-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base">${titleMap[filterType] || 'Users'}</h1>
          <p class="text-[11px] text-slate-500">Manage your profiles &amp; spaces</p>
        </div>
        <button id="ul-add-top" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('plus', 'w-5 h-5')}</button>
      </header>

      <main class="flex-1 p-4 space-y-3 max-w-lg mx-auto w-full pb-24">
        ${profiles.map(p => {
          const cnt = AppState.vault.entries.filter(e => e.profileId === p.id && !e.deletedAt).length;
          return `
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div data-ul-open="${esc(p.id)}" class="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer">
                ${renderProfileAvatar(p, 'w-14 h-14', 'rounded-full')}
                <div class="min-w-0">
                  <h3 class="font-bold text-base truncate">${esc(p.name)}</h3>
                  <p class="text-xs text-slate-500 truncate">${esc(p.description || 'Personal Vault')}</p>
                  <p class="text-xs font-medium text-indigo-400 mt-0.5">${cnt} entries</p>
                </div>
              </div>
              <button data-ul-edit="${esc(p.id)}" class="w-9 h-9 rounded-full bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600 hover:text-white flex items-center justify-center shrink-0 transition">
                ${iconSvg('edit', 'w-4 h-4')}
              </button>
            </div>
          `;
        }).join('')}

        <button id="ul-create-btn" class="w-full py-3.5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-400 hover:border-indigo-500 hover:text-indigo-400 transition">
          + Create New ${filterType === 'ladang' ? 'Ladang' : filterType === 'jewelry' ? 'Jewelry Vault' : 'User'}
        </button>
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('ul-back').onclick = () => { AppState.screen = 'home'; render(); };
    const openNew = () => openProfileModal(null, filterType !== 'all' ? { spaceType: filterType } : null);
    document.getElementById('ul-add-top').onclick = openNew;
    document.getElementById('ul-create-btn').onclick = openNew;
    document.querySelectorAll('[data-ul-open]').forEach(el => {
      el.onclick = () => tryOpenProfile(el.getAttribute('data-ul-open'), 'quick_view');
    });
    document.querySelectorAll('[data-ul-edit]').forEach(el => {
      el.onclick = () => openProfileModal(el.getAttribute('data-ul-edit'));
    });
  }

  function openAboutModal() {
    openModal(`
      <div class="space-y-4">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
            ${iconSvg('shield', 'w-6 h-6')}
          </div>
          <div>
            <h2 class="text-lg font-bold">Vaultora</h2>
            <p class="text-xs font-semibold text-indigo-400">Everything. Organised. Secured.</p>
          </div>
        </div>

        <div class="p-3.5 rounded-2xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>Vaultora is an all-in-one personal management and information organisation platform designed to help you manage your life, assets, properties, projects and important records in one centralised place.</p>
          <p>Unlike traditional apps limited to one purpose, Vaultora uses a flexible modular system—create your own sections, customise icons, upload photos &amp; receipts, create checklists, track purchases and set reminders.</p>
        </div>

        <div class="space-y-2 text-xs">
          <p class="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Your Digital World, Organised</p>
          <ul class="space-y-1.5 text-slate-600 dark:text-slate-300">
            <li>• <strong>Users:</strong> Personal profiles, identity information, vehicles, accounts and documents.</li>
            <li>• <strong>Ladang:</strong> Oil palm plantations, rubber estates, expenses, fertiliser records, harvests and maintenance tasks.</li>
            <li>• <strong>Jewelleries &amp; Assets:</strong> Gold, silver, watches and valuables with weight, purchase price, photos and receipts.</li>
            <li>• <strong>Vehicles:</strong> Vehicle photos, registration details, insurance, maintenance and ownership records.</li>
            <li>• <strong>Custom Modules:</strong> Create any section you need with your own icon, categories and fields.</li>
          </ul>
        </div>

        <div class="space-y-1.5 text-xs">
          <p class="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Privacy &amp; Tools</p>
          <p class="text-slate-600 dark:text-slate-300 leading-relaxed">
            Includes Quick View, Checklists, Expense &amp; Purchase History, Photo Galleries, Expiry Notifications, Global Search, and AES-256-GCM encrypted local storage &amp; Google Drive backups.
          </p>
        </div>

        ${AppState.meta?.devMode ? `
          <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-400">
            <strong>DevMode Active:</strong> Running in prototype testing mode. Visit <strong>Settings → Set Password</strong> anytime to lock with your own Master Password.
          </div>
        ` : ''}

        <p class="text-center text-[11px] font-semibold text-slate-400">Vaultora — Everything. Organised. Secured.</p>
        <button id="about-close" class="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Got It</button>
      </div>
    `);
    document.getElementById('about-close').onclick = closeModal;
  }

  function tryOpenProfile(profileId, targetScreen = 'vault') {
    const p = AppState.vault.profiles.find(x => x.id === profileId);
    if (!p) return;
    if (p.pinHash) {
      openModal(`
        <h2 class="text-lg font-bold mb-1">Profile PIN Required</h2>
        <p class="text-xs text-slate-500 mb-4">Enter PIN for ${esc(p.name)} (organisational lock within encrypted vault).</p>
        <form id="prof-pin-form" class="space-y-3">
          <input id="prof-pin-input" type="password" inputmode="numeric" required placeholder="Enter PIN" autofocus
            class="w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
          <div class="flex gap-2">
            <button type="button" id="prof-pin-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 font-medium text-sm">Cancel</button>
            <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white font-medium text-sm">Open Vault</button>
          </div>
        </form>
      `);
      document.getElementById('prof-pin-cancel').onclick = closeModal;
      document.getElementById('prof-pin-form').onsubmit = async (e) => {
        e.preventDefault();
        const pin = document.getElementById('prof-pin-input').value;
        const hash = await CryptoEngine.hashVerifier('PROF:' + p.id + ':' + pin, CryptoEngine.fromBase64(AppState.meta.salt));
        if (hash !== p.pinHash) return showToast('Incorrect profile PIN', 'error');
        closeModal();
        AppState.activeProfileId = profileId;
        AppState.activeNav = 'all';
        AppState.selectedCategoryId = null;
        AppState.screen = targetScreen;
        render();
      };
      return;
    }
    AppState.activeProfileId = profileId;
    AppState.activeNav = 'all';
    AppState.selectedCategoryId = null;
    AppState.screen = targetScreen;
    render();
  }

  function openProfileModal(profileId, draftOverride = null) {
    const p = profileId ? AppState.vault.profiles.find(x => x.id === profileId) : null;
    let avatarData = draftOverride?.avatar !== undefined ? draftOverride.avatar : (p?.avatar || '');
    const initName = draftOverride?.name !== undefined ? draftOverride.name : (p?.name || '');
    const initDesc = draftOverride?.description !== undefined ? draftOverride.description : (p?.description || '');
    const initColor = draftOverride?.color !== undefined ? draftOverride.color : (p?.color || '#3b82f6');
    const initSpaceType = draftOverride?.spaceType !== undefined ? draftOverride.spaceType : (p?.spaceType || 'user');
    const initEmoji = draftOverride?.iconEmoji !== undefined ? draftOverride.iconEmoji : (p?.iconEmoji || '');
    const initPin = draftOverride?.pin !== undefined ? draftOverride.pin : '';

    openModal(`
      <h2 class="text-lg font-bold mb-4">${p ? 'Edit Profile' : 'Create Profile'}</h2>
      <form id="profile-form" class="space-y-4">
        <div class="flex items-center gap-4">
          <div id="prof-avatar-preview">${renderProfileAvatar({ name: initName || 'U', avatar: avatarData, color: initColor }, 'w-16 h-16')}</div>
          <div class="flex-1 space-y-1.5">
            <label class="inline-block px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-200">
              Upload Picture (JPG/PNG/WebP)
              <input id="prof-avatar-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
            </label>
            ${avatarData ? `<button type="button" id="prof-avatar-clear" class="ml-2 text-xs text-rose-500">Remove</button>` : ''}
            <p class="text-[11px] text-slate-400">Auto-resized &amp; encrypted locally</p>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">Type</label>
            <select id="prof-space-type" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
              <option value="user" ${initSpaceType === 'user' ? 'selected' : ''}>User</option>
              <option value="ladang" ${initSpaceType === 'ladang' ? 'selected' : ''}>Ladang / Plantation</option>
              <option value="jewelry" ${initSpaceType === 'jewelry' ? 'selected' : ''}>Jewelries / Gold</option>
              <option value="other" ${initSpaceType === 'other' ? 'selected' : ''}>More / Custom</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">Custom Emoji (optional)</label>
            <input id="prof-emoji" type="text" value="${esc(initEmoji)}" placeholder="e.g., 🌴 🌳 🏠"
              class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Display Name *</label>
          <input id="prof-name" type="text" required value="${esc(initName)}" placeholder="e.g., Mustaza, Palm Oil Estate, Cocoa Plot"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Description (optional)</label>
          <input id="prof-desc" type="text" value="${esc(initDesc)}" placeholder="e.g., Personal Vault"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">Profile Color</label>
            <input id="prof-color" type="color" value="${esc(initColor)}" class="w-full h-10 rounded-xl cursor-pointer bg-transparent border-0" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">Optional Profile PIN</label>
            <input id="prof-pin" type="password" inputmode="numeric" value="${esc(initPin)}" placeholder="${p?.pinHash ? 'Leave blank to keep' : '4–8 digits'}"
              class="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
          </div>
        </div>
        <div class="flex gap-2 pt-2">
          <button type="button" id="prof-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 font-medium text-sm">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-sm">${p ? 'Save Changes' : 'Create'}</button>
        </div>
      </form>
    `);

    document.getElementById('prof-cancel').onclick = closeModal;
    document.getElementById('prof-avatar-file').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const savedName = document.getElementById('prof-name').value;
      const savedDesc = document.getElementById('prof-desc').value;
      const savedColor = document.getElementById('prof-color').value;
      const savedPin = document.getElementById('prof-pin').value;
      const savedSpace = document.getElementById('prof-space-type').value;
      const savedEmoji = document.getElementById('prof-emoji').value;
      openImageCropperModal(f, 192, true, (croppedUrl) => {
        openProfileModal(profileId, { name: savedName, description: savedDesc, color: savedColor, pin: savedPin, spaceType: savedSpace, iconEmoji: savedEmoji, avatar: croppedUrl });
      }, () => openProfileModal(profileId, { name: savedName, description: savedDesc, color: savedColor, pin: savedPin, spaceType: savedSpace, iconEmoji: savedEmoji, avatar: avatarData }));
    };
    const clearBtn = document.getElementById('prof-avatar-clear');
    if (clearBtn) clearBtn.onclick = () => {
      avatarData = '';
      document.getElementById('prof-avatar-preview').innerHTML = renderProfileAvatar({ name: document.getElementById('prof-name').value || 'U', avatar: '', color: document.getElementById('prof-color').value }, 'w-16 h-16');
    };

    document.getElementById('profile-form').onsubmit = async (e) => {
      e.preventDefault();
      const name = document.getElementById('prof-name').value.trim();
      if (!name) return;
      const desc = document.getElementById('prof-desc').value.trim();
      const color = document.getElementById('prof-color').value;
      const pin = document.getElementById('prof-pin').value.trim();

      const spaceType = document.getElementById('prof-space-type')?.value || 'user';
      const iconEmoji = document.getElementById('prof-emoji')?.value.trim() || (!avatarData ? (spaceType === 'ladang' ? '🌴' : spaceType === 'jewelry' ? '💎' : '') : '');
      if (p) {
        p.name = name;
        p.description = desc;
        p.color = color;
        p.avatar = avatarData;
        p.spaceType = spaceType;
        p.iconEmoji = iconEmoji;
        if (pin) p.pinHash = await CryptoEngine.hashVerifier('PROF:' + p.id + ':' + pin, CryptoEngine.fromBase64(AppState.meta.salt));
      } else {
        const newId = uid();
        const pinHash = pin ? await CryptoEngine.hashVerifier('PROF:' + newId + ':' + pin, CryptoEngine.fromBase64(AppState.meta.salt)) : '';
        AppState.vault.profiles.push({
          id: newId, name, description: desc, color, avatar: avatarData, spaceType, iconEmoji,
          pinHash, archived: false, order: AppState.vault.profiles.length, createdAt: nowISO(), emails: []
        });
      }
      await saveVault();
      closeModal();
      showToast(p ? 'Profile updated.' : 'Profile created.', 'success');
      render();
    };
  }

  function confirmDeleteProfile(profileId) {
    const p = AppState.vault.profiles.find(x => x.id === profileId);
    if (!p) return;
    const entryCount = AppState.vault.entries.filter(e => e.profileId === profileId).length;
    openModal(`
      <h2 class="text-lg font-bold text-rose-500 mb-2">Delete Profile "${esc(p.name)}"?</h2>
      <p class="text-sm text-slate-600 dark:text-slate-300 mb-4">
        This will permanently delete this profile and all <strong>${entryCount}</strong> entries inside it (including Trash). This action cannot be undone.
      </p>
      <div class="flex gap-2">
        <button id="delp-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 font-medium text-sm">Cancel</button>
        <button id="delp-confirm" class="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-semibold text-sm">Delete Forever</button>
      </div>
    `);
    document.getElementById('delp-cancel').onclick = closeModal;
    document.getElementById('delp-confirm').onclick = async () => {
      AppState.vault.profiles = AppState.vault.profiles.filter(x => x.id !== profileId);
      AppState.vault.entries = AppState.vault.entries.filter(e => e.profileId !== profileId);
      await saveVault();
      closeModal();
      showToast('Profile deleted.', 'info');
      render();
    };
  }

  // =========================================================================
  // 10. INDIVIDUAL USER VAULT SCREEN
  // =========================================================================
  function getProfileEntries(profileId, includeTrash = false) {
    return AppState.vault.entries.filter(e => e.profileId === profileId && (includeTrash ? !!e.deletedAt : !e.deletedAt));
  }

  function filterAndSortEntries(list) {
    let out = [...list];
    if (AppState.selectedCategoryId) {
      const catIds = new Set([AppState.selectedCategoryId]);
      AppState.vault.categories.filter(c => c.parentId === AppState.selectedCategoryId).forEach(c => catIds.add(c.id));
      out = out.filter(e => catIds.has(e.categoryId));
    }
    if (AppState.selectedTag) {
      out = out.filter(e => (e.tags || []).includes(AppState.selectedTag));
    }
    if (AppState.searchQuery.trim()) {
      const q = AppState.searchQuery.trim().toLowerCase();
      out = out.filter(e => {
        const cat = AppState.vault.categories.find(c => c.id === e.categoryId)?.name || '';
        const inMeta = (e.name || '').toLowerCase().includes(q) ||
                       (e.description || '').toLowerCase().includes(q) ||
                       cat.toLowerCase().includes(q) ||
                       (e.tags || []).some(t => t.toLowerCase().includes(q));
        const inFields = (e.fields || []).some(f =>
          (f.label || '').toLowerCase().includes(q) || (f.value || '').toLowerCase().includes(q)
        );
        return inMeta || inFields;
      });
    }

    out.sort((a, b) => {
      if ((b.pinned ? 1 : 0) !== (a.pinned ? 1 : 0)) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      switch (AppState.sortBy) {
        case 'name_desc': return (b.name || '').localeCompare(a.name || '');
        case 'recent_created': return new Date(b.createdAt) - new Date(a.createdAt);
        case 'oldest_created': return new Date(a.createdAt) - new Date(b.createdAt);
        case 'recent_modified': return new Date(b.updatedAt) - new Date(a.updatedAt);
        case 'category': return (a.categoryId || '').localeCompare(b.categoryId || '');
        case 'manual': return (a.order ?? 0) - (b.order ?? 0);
        default: return (a.name || '').localeCompare(b.name || '');
      }
    });
    return out;
  }

  function getProfileEmails(profileId) {
    const p = AppState.vault?.profiles?.find(x => x.id === profileId);
    if (!p) return [];
    p.emails = p.emails || [];
    return p.emails;
  }

  function getPrimaryEmail(profileId) {
    const list = getProfileEmails(profileId);
    return list.find(e => e.isPrimary) || list[0] || null;
  }

  function renderVaultScreen() {
    const app = document.getElementById('app');
    const profile = AppState.vault.profiles.find(p => p.id === AppState.activeProfileId);
    if (!profile) { AppState.screen = 'home'; return renderHomeScreen(); }

    const activeEntries = getProfileEntries(profile.id, false);
    const trashEntries = getProfileEntries(profile.id, true);
    const favCount = activeEntries.filter(e => e.favorite).length;
    const widgets = AppState.vault.settings.dashboardWidgets || {};
    const usedCats = new Set(activeEntries.map(e => e.categoryId).filter(Boolean));
    const allTags = [...new Set(activeEntries.flatMap(e => e.tags || []))];

    let displayEntries = activeEntries;
    if (AppState.activeNav === 'favorites') displayEntries = activeEntries.filter(e => e.favorite);
    else if (AppState.activeNav === 'recent_added') displayEntries = [...activeEntries].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    else if (AppState.activeNav === 'recent_viewed') displayEntries = [...activeEntries].sort((a, b) => new Date(b.accessedAt || b.updatedAt) - new Date(a.accessedAt || a.updatedAt));
    else if (AppState.activeNav === 'trash') displayEntries = trashEntries;

    const filtered = AppState.activeNav === 'trash' ? displayEntries : filterAndSortEntries(displayEntries);

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 py-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <button id="btn-vault-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
          ${renderProfileAvatar(profile, 'w-9 h-9')}
          <div class="min-w-0">
            <h1 class="font-bold text-base truncate">${esc(profile.name)}</h1>
            <p class="text-[11px] text-slate-500 truncate">${activeEntries.length} entries</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button id="btn-vault-quickview" class="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 text-xs font-semibold">Quick View</button>
          <button id="btn-vault-pwgen" title="Password Generator" class="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700">${iconSvg('key', 'w-5 h-5')}</button>
          <button id="btn-vault-settings" title="Settings" class="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700">${iconSvg('settings', 'w-5 h-5')}</button>
          <button id="btn-vault-lock" title="Lock Vault" class="p-2 rounded-xl bg-rose-500/15 text-rose-500 hover:bg-rose-500/25">${iconSvg('lock', 'w-5 h-5')}</button>
        </div>
      </header>

      <main class="flex-1 p-3 sm:p-5 space-y-4">
        <div class="flex flex-col sm:flex-row gap-2">
          <div class="relative flex-1">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">${iconSvg('search', 'w-4 h-4')}</span>
            <input id="vault-search" type="search" value="${esc(AppState.searchQuery)}" placeholder="Search names, usernames, URLs, tags, fields..."
              class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div class="flex items-center gap-2">
            <select id="vault-sort" class="px-3 py-2.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-medium">
              <option value="name_asc" ${AppState.sortBy === 'name_asc' ? 'selected' : ''}>Name A–Z</option>
              <option value="name_desc" ${AppState.sortBy === 'name_desc' ? 'selected' : ''}>Name Z–A</option>
              <option value="recent_created" ${AppState.sortBy === 'recent_created' ? 'selected' : ''}>Recently Created</option>
              <option value="oldest_created" ${AppState.sortBy === 'oldest_created' ? 'selected' : ''}>Oldest Created</option>
              <option value="recent_modified" ${AppState.sortBy === 'recent_modified' ? 'selected' : ''}>Recently Modified</option>
              <option value="category" ${AppState.sortBy === 'category' ? 'selected' : ''}>Category</option>
              <option value="manual" ${AppState.sortBy === 'manual' ? 'selected' : ''}>Manual Order</option>
            </select>
            <div class="flex rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
              <button data-vmode="list" class="px-2.5 py-1.5 rounded-lg ${AppState.viewMode === 'list' ? 'bg-blue-600 text-white' : ''}">List</button>
              <button data-vmode="grid" class="px-2.5 py-1.5 rounded-lg ${AppState.viewMode === 'grid' ? 'bg-blue-600 text-white' : ''}">Grid</button>
              <button data-vmode="detailed" class="px-2.5 py-1.5 rounded-lg ${AppState.viewMode === 'detailed' ? 'bg-blue-600 text-white' : ''}">Detail</button>
            </div>
          </div>
        </div>

        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          ${[
            ['all', 'All Entries'],
            ['categories', 'Categories'],
            ['emails', `Emails (${getProfileEmails(profile.id).length})`],
            ['favorites', `Favorites (${favCount})`],
            ['recent_added', 'Recently Added'],
            ['recent_viewed', 'Recently Viewed'],
            ['health', 'Password Health'],
            ['trash', `Trash (${trashEntries.length})`]
          ].map(([id, label]) => `
            <button data-nav="${id}" class="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${AppState.activeNav === id ? 'bg-blue-600 text-white shadow-sm' : 'bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'}">${label}</button>
          `).join('')}
        </div>

        ${AppState.activeNav === 'all' && !AppState.searchQuery ? renderDashboardWidgets(activeEntries, usedCats.size, favCount, widgets) : ''}
        ${AppState.activeNav === 'all' && !AppState.searchQuery ? renderExpiryAlertsBanner(activeEntries) : ''}

        ${allTags.length > 0 && AppState.activeNav !== 'trash' && AppState.activeNav !== 'health' ? `
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span class="text-[11px] font-semibold text-slate-400 uppercase mr-1">Tags:</span>
            <button data-tag="" class="px-2.5 py-1 rounded-full text-[11px] font-medium ${!AppState.selectedTag ? 'bg-blue-500/20 text-blue-400' : 'bg-slate-200 dark:bg-slate-800'}">All</button>
            ${allTags.map(t => `<button data-tag="${esc(t)}" class="px-2.5 py-1 rounded-full text-[11px] font-medium ${AppState.selectedTag === t ? 'bg-blue-500/20 text-blue-400' : 'bg-slate-200 dark:bg-slate-800'}">#${esc(t)}</button>`).join('')}
          </div>
        ` : ''}

        ${AppState.activeNav === 'categories' ? renderCategoriesView(activeEntries) :
          AppState.activeNav === 'emails' ? renderEmailsView(profile) :
          AppState.activeNav === 'health' ? renderPasswordHealthView(activeEntries) :
          AppState.activeNav === 'trash' ? renderTrashView(trashEntries) :
          renderEntriesCollection(filtered)}
      </main>

      <button id="btn-fab-add" title="Add New Entry" class="fixed bottom-6 right-5 sm:right-8 z-40 w-14 h-14 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white shadow-xl shadow-blue-600/35 flex items-center justify-center transition transform active:scale-95">
        ${iconSvg('plus', 'w-7 h-7')}
      </button>
    `;

    document.getElementById('btn-vault-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('btn-vault-quickview').onclick = () => { AppState.screen = 'quick_view'; render(); };
    document.getElementById('btn-vault-lock').onclick = () => lockVault('Vault locked.');
    document.getElementById('btn-vault-settings').onclick = () => { AppState.screen = 'settings'; render(); };
    document.getElementById('btn-vault-pwgen').onclick = () => openPasswordGeneratorModal();
    document.getElementById('btn-fab-add').onclick = () => openAddEntryMenu();

    const searchEl = document.getElementById('vault-search');
    searchEl.oninput = (e) => {
      AppState.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const ns = document.getElementById('vault-search');
      if (ns) { ns.focus(); ns.setSelectionRange(pos, pos); }
    };

    document.getElementById('vault-sort').onchange = (e) => { AppState.sortBy = e.target.value; render(); };
    document.querySelectorAll('[data-vmode]').forEach(btn => {
      btn.onclick = async () => {
        AppState.viewMode = btn.getAttribute('data-vmode');
        AppState.vault.settings.viewMode = AppState.viewMode;
        await saveVault();
        render();
      };
    });
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.onclick = () => {
        AppState.activeNav = btn.getAttribute('data-nav');
        AppState.selectedCategoryId = null;
        render();
      };
    });
    document.querySelectorAll('[data-tag]').forEach(btn => {
      btn.onclick = () => {
        const t = btn.getAttribute('data-tag');
        AppState.selectedTag = t || null;
        render();
      };
    });

    bindEntryInteractions();
  }

  function getExpiryAlerts(entries) {
    const alerts = [];
    const now = Date.now();
    const soonCutoff = now + 30 * 86400000;
    entries.forEach(e => {
      (e.fields || []).forEach(f => {
        const lbl = (f.label || '').toLowerCase();
        if ((lbl.includes('expiry') || lbl.includes('expiration')) && f.value) {
          const ts = Date.parse(f.value);
          if (!isNaN(ts) && ts <= soonCutoff) {
            const daysLeft = Math.ceil((ts - now) / 86400000);
            alerts.push({ entry: e, label: f.label, dateStr: f.value, daysLeft });
          }
        }
      });
    });
    return alerts.sort((a, b) => a.daysLeft - b.daysLeft);
  }

  function renderExpiryAlertsBanner(entries) {
    const alerts = getExpiryAlerts(entries);
    if (alerts.length === 0) return '';
    return `
      <div class="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 space-y-2">
        <div class="flex items-center justify-between">
          <p class="text-xs font-bold uppercase tracking-wider text-amber-400">Upcoming Renewals (${alerts.length})</p>
        </div>
        <div class="space-y-1.5">
          ${alerts.slice(0, 3).map(a => `
            <div data-open-alert="${esc(a.entry.id)}" class="cursor-pointer flex items-center justify-between text-xs bg-white/60 dark:bg-surface-900/70 rounded-xl px-3 py-2 hover:bg-amber-500/15 transition">
              <div class="flex items-center gap-2 min-w-0">
                ${renderEntryIcon(a.entry.icon, 'w-6 h-6', 'text-[10px]')}
                <span class="font-semibold truncate">${esc(a.entry.name)}</span>
                <span class="text-slate-500 truncate">• ${esc(a.label)}</span>
              </div>
              <span class="font-bold shrink-0 ${a.daysLeft <= 0 ? 'text-rose-500' : 'text-amber-500'}">
                ${a.daysLeft <= 0 ? 'Expired' : `${a.daysLeft}d left`}
              </span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderDashboardWidgets(entries, catCount, favCount, widgets) {
    const items = [];
    if (widgets.totalEntries) items.push({ label: 'Total Entries', val: entries.length, color: 'text-blue-500' });
    if (widgets.totalCategories) items.push({ label: 'Active Categories', val: catCount, color: 'text-purple-500' });
    if (widgets.favorites) items.push({ label: 'Favorites', val: favCount, color: 'text-amber-500' });
    if (widgets.lastBackup) {
      const lb = AppState.vault.settings.lastBackupAt ? new Date(AppState.vault.settings.lastBackupAt).toLocaleDateString() : 'Never';
      items.push({ label: 'Last Backup', val: lb, color: 'text-emerald-500' });
    }
    if (items.length === 0) return '';
    return `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        ${items.map(i => `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5">
            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">${esc(i.label)}</p>
            <p class="text-lg font-bold mt-0.5 ${i.color}">${esc(i.val)}</p>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderEntriesCollection(entries) {
    if (entries.length === 0) {
      return `
        <div class="bg-white dark:bg-surface-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center">
          <p class="text-sm text-slate-500 dark:text-slate-400">No entries match your current view.</p>
        </div>
      `;
    }

    if (AppState.viewMode === 'grid') {
      return `
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          ${entries.map(e => {
            const cat = AppState.vault.categories.find(c => c.id === e.categoryId);
            return `
              <div data-open-entry="${esc(e.id)}" class="cursor-pointer bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 hover:border-blue-500/60 transition flex flex-col items-center text-center gap-2.5 relative">
                ${e.favorite ? `<span class="absolute top-2.5 right-2.5 text-amber-400">${iconSvg('star', 'w-4 h-4', true)}</span>` : ''}
                ${(e.attachments && e.attachments[0])
                  ? `<img src="${esc(e.attachments[0].dataUrl)}" alt="${esc(e.name)}" class="w-full h-24 rounded-xl object-cover" />`
                  : renderEntryIcon(e.icon, 'w-14 h-14', 'text-lg')}
                <div class="w-full min-w-0">
                  <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                  <p class="text-[11px] text-slate-500 truncate">${esc(cat?.name || 'Uncategorized')}</p>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    if (AppState.viewMode === 'detailed') {
      return `
        <div class="space-y-3">
          ${entries.map(e => {
            const cat = AppState.vault.categories.find(c => c.id === e.categoryId);
            return `
              <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-3">
                <div class="flex items-center justify-between gap-3 cursor-pointer" data-open-entry="${esc(e.id)}">
                  <div class="flex items-center gap-3 min-w-0">
                    ${renderEntryIcon(e.icon, 'w-11 h-11')}
                    <div class="min-w-0">
                      <h3 class="font-bold text-base truncate">${esc(e.name)}</h3>
                      <p class="text-xs text-slate-500">${esc(cat?.name || 'Uncategorized')}</p>
                    </div>
                  </div>
                  <span class="text-xs text-blue-500 font-medium">Open →</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  ${(e.fields || []).slice(0, 6).map(f => `
                    <div class="flex items-center justify-between bg-slate-50 dark:bg-surface-900 rounded-xl px-3 py-2">
                      <span class="text-slate-500 truncate mr-2">${esc(f.label)}</span>
                      <span class="font-mono truncate">${f.sensitive ? '••••••••' : esc(f.value)}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    return `
      <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60 overflow-hidden">
        ${entries.map(e => {
          const cat = AppState.vault.categories.find(c => c.id === e.categoryId);
          const userField = (e.fields || []).find(f => ['plate number', 'plate', 'username', 'email', 'number', 'account number'].includes((f.label || '').toLowerCase()));
          const isPlate = userField && userField.label.toLowerCase().includes('plate');
          const subVal = userField && !userField.sensitive && userField.value ? (isPlate ? `Plate: ${userField.value}` : userField.value) : '';
          return `
            <div data-open-entry="${esc(e.id)}" class="cursor-pointer px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition flex items-center justify-between gap-3">
              <div class="flex items-center gap-3.5 min-w-0">
                ${renderEntryIcon(e.icon, 'w-11 h-11')}
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <p class="font-semibold text-sm sm:text-base truncate">${esc(e.name)}</p>
                    ${e.pinned ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-500 font-semibold">PIN</span>` : ''}
                  </div>
                  <p class="text-xs text-slate-500 dark:text-slate-400 truncate">
                    ${esc(cat?.name || 'Uncategorized')}${subVal ? ` • ${esc(subVal)}` : ''}
                  </p>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                ${subVal ? `<button data-quick-copy="${esc(e.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-blue-500" title="Copy ${esc(userField.label)}">${iconSvg('copy', 'w-4 h-4')}</button>` : ''}
                <button data-fav-entry="${esc(e.id)}" class="p-1.5 rounded-lg ${e.favorite ? 'text-amber-400' : 'text-slate-400 hover:text-amber-400'}" title="Toggle Favorite">
                  ${iconSvg('star', 'w-4 h-4', e.favorite)}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function bindEntryInteractions() {
    document.querySelectorAll('[data-open-alert]').forEach(el => {
      el.onclick = () => {
        AppState.activeEntryId = el.getAttribute('data-open-alert');
        AppState.revealedFields.clear();
        AppState.screen = 'entry_detail';
        render();
      };
    });
    document.querySelectorAll('[data-quick-copy]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const entry = AppState.vault.entries.find(x => x.id === btn.getAttribute('data-quick-copy'));
        const f = entry?.fields?.find(x => ['plate number', 'plate', 'username', 'email', 'number', 'account number'].includes((x.label || '').toLowerCase()));
        if (f) copySensitive(f.value, f.label, f.sensitive);
      };
    });
    document.querySelectorAll('[data-open-entry]').forEach(el => {
      el.onclick = async (ev) => {
        if (ev.target.closest('[data-fav-entry]') || ev.target.closest('[data-quick-copy]')) return;
        const id = el.getAttribute('data-open-entry');
        const entry = AppState.vault.entries.find(x => x.id === id);
        if (entry) {
          entry.accessedAt = nowISO();
          await saveVault();
          AppState.activeEntryId = id;
          AppState.revealedFields.clear();
          AppState.screen = 'entry_detail';
          render();
        }
      };
    });
    document.querySelectorAll('[data-fav-entry]').forEach(btn => {
      btn.onclick = async (ev) => {
        ev.stopPropagation();
        const entry = AppState.vault.entries.find(x => x.id === btn.getAttribute('data-fav-entry'));
        if (entry) { entry.favorite = !entry.favorite; await saveVault(); render(); }
      };
    });
  }

  // =========================================================================
  // 10B. QUICK VIEW SCREEN
  // =========================================================================
  function renderQuickViewScreen() {
    const app = document.getElementById('app');
    const profile = AppState.vault.profiles.find(p => p.id === AppState.activeProfileId);
    if (!profile) { AppState.screen = 'home'; return renderHomeScreen(); }

    const entries = getProfileEntries(profile.id, false);
    const favCount = entries.filter(e => e.favorite).length;
    const recentEntries = [...entries].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const usedCats = AppState.vault.categories.filter(c => entries.some(e => e.categoryId === c.id));

    // Extract key personal info fields across profile entries
    const infoRows = [];
    const wantLabels = ['identity card', 'ic number', 'phone number', 'email address', 'email', 'notes'];
    entries.forEach(e => {
      (e.fields || []).forEach(f => {
        const lbl = (f.label || '').toLowerCase();
        if (wantLabels.some(w => lbl.includes(w)) && f.value && infoRows.length < 4) {
          if (!infoRows.some(r => r.label.toLowerCase() === lbl)) {
            infoRows.push({ entryId: e.id, field: f, label: f.label });
          }
        }
      });
    });

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="qv-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <h1 class="font-bold text-base">Quick View</h1>
        <div class="flex items-center gap-1">
          <button id="qv-lock-top" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('lock', 'w-5 h-5')}</button>
          <button id="qv-to-vault" class="px-2.5 py-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-xs font-semibold">Full Vault</button>
        </div>
      </header>

      <main class="flex-1 p-4 space-y-5 max-w-xl mx-auto w-full pb-24">
        ${profile.spaceType === 'ladang' ? `
          <div class="rounded-3xl overflow-hidden bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 shadow-lg">
            <div class="relative h-36 bg-gradient-to-br from-emerald-900 via-green-900 to-slate-900 flex items-center justify-center">
              ${profile.avatar ? `<img src="${esc(profile.avatar)}" class="w-full h-full object-cover" />` : `<span class="text-5xl">${esc(profile.iconEmoji || '🌴')}</span>`}
              <button id="qv-edit-prof" class="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-black/60 text-white text-xs font-semibold backdrop-blur">Edit Cover</button>
            </div>
            <div class="p-4 grid grid-cols-3 gap-2 text-center">
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900"><p class="text-xs text-slate-400">Area</p><p class="font-bold text-sm text-emerald-400">${esc(profile.farmStats?.area || '3 Acres')}</p></div>
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900"><p class="text-xs text-slate-400">Trees</p><p class="font-bold text-sm text-emerald-400">${esc(profile.farmStats?.trees || '150')}</p></div>
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900"><p class="text-xs text-slate-400">Age</p><p class="font-bold text-sm text-amber-400">${esc(profile.farmStats?.age || '1 Year')}</p></div>
            </div>
          </div>
        ` : `
        <!-- Hero Profile Card -->
        <div class="rounded-3xl p-5 bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 border border-indigo-500/30 text-white shadow-xl flex items-center gap-4">
          <div class="relative">
            ${renderProfileAvatar(profile, 'w-20 h-20', 'rounded-full')}
            <button id="qv-edit-prof" class="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-indigo-500 text-white flex items-center justify-center shadow-lg border-2 border-slate-900" title="Edit Profile">
              ${iconSvg('edit', 'w-3.5 h-3.5')}
            </button>
          </div>
          <div class="min-w-0 flex-1">
            <h2 class="text-xl font-bold truncate">${esc(profile.name)}</h2>
            <p class="text-sm text-slate-300 truncate">${esc(profile.description || 'Personal Vault')}</p>
            <div class="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
              ${iconSvg('shield', 'w-4 h-4')} Secured &amp; Encrypted
            </div>
          </div>
        </div>
        `}

        <!-- 4-Column Stats -->
        <div class="grid grid-cols-4 gap-2 bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 text-center">
          <div>
            <p class="text-base font-bold">${entries.length}</p>
            <p class="text-[11px] text-slate-500">Entries</p>
          </div>
          <div>
            <p class="text-base font-bold text-blue-500">${usedCats.length}</p>
            <p class="text-[11px] text-slate-500">Categories</p>
          </div>
          <div>
            <p class="text-base font-bold text-amber-500">${favCount}</p>
            <p class="text-[11px] text-slate-500">Favorites</p>
          </div>
          <div>
            <p class="text-base font-bold text-emerald-500">${Math.min(recentEntries.length, 5)}</p>
            <p class="text-[11px] text-slate-500">Recent</p>
          </div>
        </div>

        ${renderExpiryAlertsBanner(entries)}

        <!-- Categories Accordion -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h3 class="font-bold text-sm">Categories</h3>
            <button id="qv-see-cats" class="text-xs font-semibold text-indigo-400">See all →</button>
          </div>
          ${usedCats.length === 0 ? `<p class="text-xs text-slate-500">No entries yet.</p>` : usedCats.map(c => {
            const catEntries = entries.filter(e => e.categoryId === c.id);
            const isOpen = AppState.expandedQuickCats.has(c.id);
            const previewNames = catEntries.slice(0, 3).map(e => e.name).join(', ');
            return `
              <div class="bg-white dark:bg-surface-800 border ${isOpen ? 'border-indigo-500/60' : 'border-slate-200 dark:border-slate-700/80'} rounded-2xl overflow-hidden transition">
                <div data-qv-cat="${esc(c.id)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background:${esc(c.color)}22;color:${esc(c.color)}">
                      ${iconSvg(c.icon || 'folder', 'w-5 h-5')}
                    </div>
                    <div class="min-w-0">
                      <p class="font-semibold text-sm truncate">${esc(c.name)} (${catEntries.length})</p>
                      <p class="text-xs text-slate-500 truncate">${esc(previewNames)}</p>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span class="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 text-xs font-semibold flex items-center justify-center">${catEntries.length}</span>
                    <span class="text-slate-400 text-xs">${isOpen ? '▾' : '›'}</span>
                  </div>
                </div>
                ${isOpen ? `
                  <div class="border-t border-slate-100 dark:border-slate-700/70 divide-y divide-slate-100 dark:divide-slate-700/60 bg-slate-50/50 dark:bg-surface-900/60">
                    ${catEntries.map(e => {
                      const subF = (e.fields || []).find(f => ['plate number', 'plate', 'username', 'email', 'number'].includes((f.label || '').toLowerCase()));
                      const subTxt = subF && !subF.sensitive ? (subF.label.toLowerCase().includes('plate') ? `Plate: ${subF.value}` : subF.value) : (e.description || '');
                      return `
                        <div data-qv-open="${esc(e.id)}" class="cursor-pointer px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-100 dark:hover:bg-slate-800/60">
                          <div class="flex items-center gap-3 min-w-0">
                            ${renderEntryIcon(e.icon, 'w-9 h-9')}
                            <div class="min-w-0">
                              <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                              ${subTxt ? `<p class="text-xs text-slate-500 truncate">${esc(subTxt)}</p>` : ''}
                            </div>
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0">
                            ${subF ? `<button data-qv-copy="${esc(e.id)}|${esc(subF.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-blue-500">${iconSvg('copy', 'w-4 h-4')}</button>` : ''}
                            <span class="text-slate-400">›</span>
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </section>

        <!-- Information Section -->
        ${infoRows.length ? `
          <section class="space-y-2.5">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-sm">Information</h3>
              <button id="qv-see-info" class="text-xs font-semibold text-indigo-400">See all →</button>
            </div>
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
              ${infoRows.map(r => {
                const masked = r.field.sensitive && r.field.value.length > 4
                  ? '********' + r.field.value.slice(-4)
                  : (r.field.sensitive ? '••••••••' : r.field.value);
                return `
                  <div data-qv-open="${esc(r.entryId)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <p class="font-semibold text-sm">${esc(r.field.type === 'Email' && getPrimaryEmail(profile.id) ? `${getPrimaryEmail(profile.id).provider} (Primary)` : r.label)}</p>
                      <p class="text-xs text-slate-500 truncate font-mono">${esc(r.field.type === 'Email' && getPrimaryEmail(profile.id) ? getPrimaryEmail(profile.id).address : masked)}</p>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button data-qv-copy="${esc(r.entryId)}|${esc(r.field.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-blue-500">${iconSvg('copy', 'w-4 h-4')}</button>
                      <span class="text-slate-400">›</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        ` : ''}

        <!-- Recent Entries -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h3 class="font-bold text-sm">Recent Entries</h3>
            <button id="qv-see-recent" class="text-xs font-semibold text-indigo-400">See all →</button>
          </div>
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
            ${recentEntries.slice(0, 3).map(e => `
              <div data-qv-open="${esc(e.id)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  ${renderEntryIcon(e.icon, 'w-10 h-10')}
                  <div class="min-w-0">
                    <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                    <p class="text-xs text-slate-500">Updated ${new Date(e.updatedAt).toLocaleDateString()}</p>
                  </div>
                </div>
                <span class="${e.favorite ? 'text-amber-400' : 'text-slate-400'}">${iconSvg('star', 'w-4 h-4', e.favorite)}</span>
              </div>
            `).join('')}
          </div>
        </section>

        <button id="qv-lock-btn" class="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25">
          ${iconSvg('lock', 'w-5 h-5')} Lock Vault
        </button>
      </main>

      <!-- Bottom Nav -->
      <nav class="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-surface-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex justify-around py-2 text-[11px] font-medium">
        <button id="qv-nav-home" class="flex flex-col items-center gap-0.5 text-indigo-500">${iconSvg('user', 'w-5 h-5')}<span>Home</span></button>
        <button id="qv-nav-search" class="flex flex-col items-center gap-0.5 text-slate-400">${iconSvg('search', 'w-5 h-5')}<span>Search</span></button>
        <button id="qv-nav-settings" class="flex flex-col items-center gap-0.5 text-slate-400">${iconSvg('settings', 'w-5 h-5')}<span>Settings</span></button>
      </nav>
    `;

    document.getElementById('qv-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('qv-lock-top').onclick = () => lockVault('Vault locked.');
    document.getElementById('qv-lock-btn').onclick = () => lockVault('Vault locked.');
    document.getElementById('qv-to-vault').onclick = () => { AppState.screen = 'vault'; render(); };
    document.getElementById('qv-edit-prof').onclick = () => openProfileModal(profile.id);
    document.getElementById('qv-see-cats').onclick = () => { AppState.screen = 'vault'; AppState.activeNav = 'categories'; render(); };
    if (document.getElementById('qv-see-info')) document.getElementById('qv-see-info').onclick = () => { AppState.screen = 'vault'; AppState.activeNav = 'all'; render(); };
    document.getElementById('qv-see-recent').onclick = () => { AppState.screen = 'vault'; AppState.activeNav = 'recent_added'; render(); };
    document.getElementById('qv-nav-home').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('qv-nav-search').onclick = () => { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); };
    document.getElementById('qv-nav-settings').onclick = () => { AppState.screen = 'settings'; render(); };

    document.querySelectorAll('[data-qv-cat]').forEach(el => {
      el.onclick = () => {
        const cid = el.getAttribute('data-qv-cat');
        if (cid === 'cat_vehicles') { AppState.screen = 'vehicles_view'; render(); return; }
        if (AppState.expandedQuickCats.has(cid)) AppState.expandedQuickCats.delete(cid);
        else AppState.expandedQuickCats.add(cid);
        render();
      };
    });
    document.querySelectorAll('[data-qv-copy]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const [eid, fid] = btn.getAttribute('data-qv-copy').split('|');
        const e = AppState.vault.entries.find(x => x.id === eid);
        const f = e?.fields?.find(x => x.id === fid);
        if (f) copySensitive(f.value, f.label, f.sensitive);
      };
    });
    document.querySelectorAll('[data-open-alert]').forEach(el => {
      el.onclick = () => {
        AppState.activeEntryId = el.getAttribute('data-open-alert');
        AppState.revealedFields.clear();
        AppState.screen = 'entry_detail';
        render();
      };
    });
    document.querySelectorAll('[data-qv-open]').forEach(el => {
      el.onclick = (ev) => {
        if (ev.target.closest('[data-qv-copy]')) return;
        AppState.activeEntryId = el.getAttribute('data-qv-open');
        AppState.revealedFields.clear();
        AppState.screen = 'entry_detail';
        render();
      };
    });
  }

  // =========================================================================
  // 11. CATEGORIES VIEW & MANAGEMENT
  // =========================================================================
  function renderEmailsView(profile) {
    const emails = getProfileEmails(profile.id);
    setTimeout(() => {
      const addBtn = document.getElementById('btn-add-email');
      if (addBtn) addBtn.onclick = () => openEmailModal(profile.id, null);
      document.querySelectorAll('[data-set-primary-email]').forEach(b => {
        b.onclick = async () => {
          const eid = b.getAttribute('data-set-primary-email');
          emails.forEach(em => { em.isPrimary = (em.id === eid); });
          const prim = emails.find(em => em.id === eid);
          // Sync primary email into any Identity Card entry for this profile
          AppState.vault.entries.forEach(ent => {
            if (ent.profileId === profile.id && !ent.deletedAt) {
              const ef = (ent.fields || []).find(f => f.label.toLowerCase().includes('email (primary)') || f.label.toLowerCase() === 'email');
              if (ef && prim) ef.value = prim.address;
            }
          });
          await saveVault();
          showToast(`${prim?.provider || 'Email'} set as Primary!`, 'success');
          render();
        };
      });
      document.querySelectorAll('[data-edit-email]').forEach(b => {
        b.onclick = () => openEmailModal(profile.id, b.getAttribute('data-edit-email'));
      });
      document.querySelectorAll('[data-del-email]').forEach(b => {
        b.onclick = async () => {
          const eid = b.getAttribute('data-del-email');
          profile.emails = emails.filter(em => em.id !== eid);
          if (profile.emails.length && !profile.emails.some(em => em.isPrimary)) profile.emails[0].isPrimary = true;
          await saveVault();
          showToast('Email removed.', 'info');
          render();
        };
      });
      document.querySelectorAll('[data-copy-email]').forEach(b => {
        b.onclick = () => {
          const em = emails.find(x => x.id === b.getAttribute('data-copy-email'));
          if (em) copySensitive(em.address, `${em.provider} email`, false);
        };
      });
    }, 0);

    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold">Emails (${emails.length})</h2>
            <p class="text-xs text-slate-500">Manage multiple email accounts and choose which one is Primary.</p>
          </div>
          <button id="btn-add-email" class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center gap-1">
            ${iconSvg('plus', 'w-4 h-4')} Add Email
          </button>
        </div>
        ${emails.length === 0 ? `<div class="p-8 text-center text-sm text-slate-500 bg-white dark:bg-surface-800 rounded-2xl border border-slate-200 dark:border-slate-700">No emails saved yet. Add your primary email.</div>` : `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
            ${emails.map(em => `
              <div class="p-4 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-10 h-10 rounded-xl ${em.isPrimary ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-400'} flex items-center justify-center shrink-0">
                    ${iconSvg('mail', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <p class="font-semibold text-sm truncate">${esc(em.provider)}</p>
                      ${em.isPrimary ? `<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">PRIMARY</span>` : ''}
                    </div>
                    <p class="text-xs text-slate-500 truncate">${esc(em.address)}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button data-copy-email="${esc(em.id)}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-blue-500" title="Copy">${iconSvg('copy', 'w-4 h-4')}</button>
                  ${!em.isPrimary ? `<button data-set-primary-email="${esc(em.id)}" class="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 text-xs font-semibold">Set Primary</button>` : ''}
                  <button data-edit-email="${esc(em.id)}" class="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium">Edit</button>
                  <button data-del-email="${esc(em.id)}" class="px-2.5 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 text-xs font-medium">Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
  }

  function openEmailModal(profileId, emailId) {
    const p = AppState.vault.profiles.find(x => x.id === profileId);
    if (!p) return;
    p.emails = p.emails || [];
    const em = emailId ? p.emails.find(x => x.id === emailId) : null;
    openModal(`
      <h2 class="text-lg font-bold mb-4">${em ? 'Edit Email' : 'Add Email'}</h2>
      <form id="email-mgr-form" class="space-y-3">
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Provider / Label *</label>
          <input id="em-prov" type="text" autocomplete="off" required value="${esc(em?.provider || '')}" placeholder="e.g., Gmail, Yahoo, Outlook"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Email Address *</label>
          <input id="em-addr" type="email" required value="${esc(em?.address || '')}" placeholder="name@example.com"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <label class="flex items-center gap-2 text-xs font-medium">
          <input id="em-prim" type="checkbox" ${em?.isPrimary || p.emails.length === 0 ? 'checked' : ''} /> Set as Primary Email
        </label>
        <div class="flex gap-2 pt-2">
          <button type="button" id="em-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Save</button>
        </div>
      </form>
    `);
    document.getElementById('em-cancel').onclick = closeModal;
    document.getElementById('email-mgr-form').onsubmit = async (e) => {
      e.preventDefault();
      const provider = document.getElementById('em-prov').value.trim();
      const address = document.getElementById('em-addr').value.trim();
      const isPrimary = document.getElementById('em-prim').checked;
      if (isPrimary) p.emails.forEach(x => { x.isPrimary = false; });
      if (em) {
        em.provider = provider;
        em.address = address;
        em.isPrimary = isPrimary;
      } else {
        p.emails.push({ id: uid(), provider, address, isPrimary, notes: '' });
      }
      if (!p.emails.some(x => x.isPrimary) && p.emails.length) p.emails[0].isPrimary = true;
      await saveVault();
      closeModal();
      showToast('Email saved.', 'success');
      render();
    };
  }

  function renderCategoriesView(activeEntries) {
    if (AppState.selectedCategoryId) {
      const cat = AppState.vault.categories.find(c => c.id === AppState.selectedCategoryId);
      const list = filterAndSortEntries(activeEntries);
      return `
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <button id="btn-cat-back" class="text-sm font-semibold text-blue-500 flex items-center gap-1">${iconSvg('back', 'w-4 h-4')} All Categories / ${esc(cat?.name || '')}</button>
          </div>
          ${renderEntriesCollection(list)}
        </div>
      `;
    }

    setTimeout(() => {
      const b = document.getElementById('btn-cat-back');
      if (b) b.onclick = () => { AppState.selectedCategoryId = null; render(); };
      const addCat = document.getElementById('btn-add-category');
      if (addCat) addCat.onclick = () => openCategoryModal(null);
      document.querySelectorAll('[data-select-cat]').forEach(el => {
        el.onclick = (e) => {
          if (e.target.closest('[data-edit-cat]') || e.target.closest('[data-del-cat]')) return;
          AppState.selectedCategoryId = el.getAttribute('data-select-cat');
          render();
        };
      });
      document.querySelectorAll('[data-edit-cat]').forEach(el => {
        el.onclick = () => openCategoryModal(el.getAttribute('data-edit-cat'));
      });
      document.querySelectorAll('[data-del-cat]').forEach(el => {
        el.onclick = () => openDeleteCategoryModal(el.getAttribute('data-del-cat'));
      });
    }, 0);

    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-bold">Categories (${AppState.vault.categories.length})</h2>
          <button id="btn-add-category" class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center gap-1">
            ${iconSvg('plus', 'w-4 h-4')} New Category
          </button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          ${AppState.vault.categories.map(c => {
            const count = activeEntries.filter(e => e.categoryId === c.id).length;
            const parent = c.parentId ? AppState.vault.categories.find(p => p.id === c.parentId) : null;
            return `
              <div data-select-cat="${esc(c.id)}" class="cursor-pointer bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 hover:border-blue-500/50 transition flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background:${esc(c.color)}22;color:${esc(c.color)}">
                    ${iconSvg(c.icon || 'folder', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <p class="font-semibold text-sm truncate">${parent ? esc(parent.name) + ' → ' : ''}${esc(c.name)}</p>
                    <p class="text-xs text-slate-500">${count} ${count === 1 ? 'entry' : 'entries'}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button data-edit-cat="${esc(c.id)}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400">${iconSvg('edit', 'w-4 h-4')}</button>
                  <button data-del-cat="${esc(c.id)}" class="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500">${iconSvg('trash', 'w-4 h-4')}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function openCategoryModal(catId) {
    const cat = catId ? AppState.vault.categories.find(c => c.id === catId) : null;
    const parents = AppState.vault.categories.filter(c => c.id !== catId && !c.parentId);
    openModal(`
      <h2 class="text-lg font-bold mb-4">${cat ? 'Edit Category' : 'New Category'}</h2>
      <form id="cat-form" class="space-y-3">
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Category Name *</label>
          <input id="cat-name" type="text" required value="${esc(cat?.name || '')}" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">Icon</label>
            <select id="cat-icon" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
              ${Object.keys(SVG_ICONS).map(k => `<option value="${k}" ${cat?.icon === k ? 'selected' : ''}>${k}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">Color</label>
            <input id="cat-color" type="color" value="${esc(cat?.color || '#3b82f6')}" class="w-full h-10 rounded-xl cursor-pointer bg-transparent" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Parent Category (optional subcategory)</label>
          <select id="cat-parent" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
            <option value="">None (Top-level)</option>
            ${parents.map(p => `<option value="${esc(p.id)}" ${cat?.parentId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Description</label>
          <input id="cat-desc" type="text" value="${esc(cat?.description || '')}" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div class="flex gap-2 pt-2">
          <button type="button" id="cat-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Save</button>
        </div>
      </form>
    `);
    document.getElementById('cat-cancel').onclick = closeModal;
    document.getElementById('cat-form').onsubmit = async (e) => {
      e.preventDefault();
      const name = document.getElementById('cat-name').value.trim();
      if (!name) return;
      const data = {
        name,
        icon: document.getElementById('cat-icon').value,
        color: document.getElementById('cat-color').value,
        parentId: document.getElementById('cat-parent').value || null,
        description: document.getElementById('cat-desc').value.trim()
      };
      if (cat) Object.assign(cat, data);
      else AppState.vault.categories.push({ id: uid(), ...data });
      await saveVault();
      closeModal();
      showToast('Category saved.', 'success');
      render();
    };
  }

  function openDeleteCategoryModal(catId) {
    const cat = AppState.vault.categories.find(c => c.id === catId);
    if (!cat) return;
    const others = AppState.vault.categories.filter(c => c.id !== catId);
    openModal(`
      <h2 class="text-lg font-bold mb-2">Delete Category "${esc(cat.name)}"</h2>
      <p class="text-sm text-slate-500 mb-4">Entries in this category will NOT be deleted. Choose where to move them:</p>
      <select id="move-cat-target" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 mb-4">
        <option value="">Leave Uncategorized</option>
        ${others.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}
      </select>
      <div class="flex gap-2">
        <button id="delc-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
        <button id="confirm-del-cat" class="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">Delete Category</button>
      </div>
    `);
    document.getElementById('delc-cancel').onclick = closeModal;
    document.getElementById('confirm-del-cat').onclick = async () => {
      const target = document.getElementById('move-cat-target').value || null;
      AppState.vault.entries.forEach(e => { if (e.categoryId === catId) e.categoryId = target; });
      AppState.vault.categories = AppState.vault.categories.filter(c => c.id !== catId);
      await saveVault();
      closeModal();
      showToast('Category deleted.', 'info');
      render();
    };
  }

  // =========================================================================
  // 12. PASSWORD HEALTH DASHBOARD & TRASH VIEW
  // =========================================================================
  function renderPasswordHealthView(entries) {
    const pwMap = new Map();
    const weak = [], short = [], missing = [], old = [];
    const now = Date.now();

    entries.forEach(e => {
      const pwFields = (e.fields || []).filter(f => f.type === 'Password');
      if (pwFields.length === 0 || pwFields.every(f => !f.value)) {
        missing.push(e);
        return;
      }
      pwFields.forEach(f => {
        if (!f.value) return;
        const st = passwordStrength(f.value);
        if (st.score <= 2) weak.push({ entry: e, field: f });
        if (f.value.length < 12) short.push({ entry: e, field: f });
        if (!pwMap.has(f.value)) pwMap.set(f.value, []);
        pwMap.get(f.value).push({ entry: e, field: f });
      });
      if (now - new Date(e.updatedAt).getTime() > 180 * 86400 * 1000) old.push(e);
    });

    const reused = [];
    pwMap.forEach((arr) => { if (arr.length > 1) reused.push(...arr); });

    setTimeout(() => {
      const hibpBtn = document.getElementById('btn-hibp-check');
      if (hibpBtn) hibpBtn.onclick = () => runKAnonymityCheck(entries);
    }, 0);

    return `
      <div class="space-y-4">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
            <p class="text-xs text-slate-500">Weak Passwords</p>
            <p class="text-2xl font-bold text-rose-500">${weak.length}</p>
          </div>
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
            <p class="text-xs text-slate-500">Short (&lt;12 chars)</p>
            <p class="text-2xl font-bold text-amber-500">${short.length}</p>
          </div>
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
            <p class="text-xs text-slate-500">Reused Passwords</p>
            <p class="text-2xl font-bold text-orange-500">${reused.length}</p>
          </div>
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
            <p class="text-xs text-slate-500">Old (&gt;180 days)</p>
            <p class="text-2xl font-bold text-blue-500">${old.length}</p>
          </div>
        </div>

        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="font-bold text-sm">Privacy-Preserving Breach Check (k-Anonymity)</h3>
            <p class="text-xs text-slate-500">Only sends the first 5 characters of a SHA-1 hash — never your actual passwords.</p>
          </div>
          <button id="btn-hibp-check" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">Check Compromised</button>
        </div>
        <div id="hibp-results"></div>

        ${[
          ['Weak Passwords', weak.map(x => x.entry)],
          ['Reused Passwords', reused.map(x => x.entry)],
          ['Entries Without Passwords', missing]
        ].filter(([, list]) => list.length > 0).map(([title, list]) => `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-2">
            <h3 class="font-bold text-sm">${esc(title)}</h3>
            <div class="divide-y divide-slate-100 dark:divide-slate-700/60">
              ${[...new Set(list)].map(e => `
                <div data-open-entry="${esc(e.id)}" class="py-2.5 flex items-center justify-between cursor-pointer hover:text-blue-500">
                  <span class="text-sm font-medium">${esc(e.name)}</span>
                  <span class="text-xs text-blue-500">Review →</span>
                </div>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  async function runKAnonymityCheck(entries) {
    const resEl = document.getElementById('hibp-results');
    if (!resEl) return;
    resEl.innerHTML = `<p class="text-xs text-slate-400">Checking password prefixes securely...</p>`;
    let compromised = [];
    try {
      for (const e of entries) {
        for (const f of (e.fields || [])) {
          if (f.type !== 'Password' || !f.value) continue;
          const sha = await CryptoEngine.sha1Hex(f.value);
          const prefix = sha.slice(0, 5);
          const suffix = sha.slice(5);
          const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
          if (!resp.ok) throw new Error('Offline or service unavailable');
          const txt = await resp.text();
          if (txt.split('\n').some(line => line.startsWith(suffix))) {
            compromised.push(e.name);
          }
        }
      }
      resEl.innerHTML = compromised.length
        ? `<div class="p-3 rounded-xl bg-rose-500/15 text-rose-400 text-xs font-medium">Found in known breaches: ${esc([...new Set(compromised)].join(', '))}. Update these immediately.</div>`
        : `<div class="p-3 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-medium">No passwords matched known public breaches.</div>`;
    } catch {
      resEl.innerHTML = `<div class="p-3 rounded-xl bg-amber-500/15 text-amber-400 text-xs">Could not reach breach database (offline or blocked). Local health checks remain active.</div>`;
    }
  }

  function renderTrashView(trashEntries) {
    setTimeout(() => {
      const ra = document.getElementById('btn-trash-restore-all');
      if (ra) ra.onclick = async () => {
        trashEntries.forEach(e => { e.deletedAt = null; });
        await saveVault();
        showToast('All entries restored.', 'success');
        render();
      };
      const em = document.getElementById('btn-trash-empty');
      if (em) em.onclick = async () => {
        const ids = new Set(trashEntries.map(e => e.id));
        AppState.vault.entries = AppState.vault.entries.filter(e => !ids.has(e.id));
        await saveVault();
        showToast('Trash emptied.', 'info');
        render();
      };
      document.querySelectorAll('[data-restore-entry]').forEach(b => {
        b.onclick = async () => {
          const e = AppState.vault.entries.find(x => x.id === b.getAttribute('data-restore-entry'));
          if (e) { e.deletedAt = null; await saveVault(); showToast('Entry restored.', 'success'); render(); }
        };
      });
      document.querySelectorAll('[data-purge-entry]').forEach(b => {
        b.onclick = async () => {
          const id = b.getAttribute('data-purge-entry');
          AppState.vault.entries = AppState.vault.entries.filter(x => x.id !== id);
          await saveVault();
          showToast('Permanently deleted.', 'info');
          render();
        };
      });
    }, 0);

    return `
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-slate-500">Auto-cleanup: ${AppState.vault.settings.trashAutoCleanDays || 'Disabled'} days</p>
          ${trashEntries.length ? `
            <div class="flex gap-2">
              <button id="btn-trash-restore-all" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Restore All</button>
              <button id="btn-trash-empty" class="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold">Empty Trash</button>
            </div>
          ` : ''}
        </div>
        ${trashEntries.length === 0 ? `<div class="p-8 text-center text-sm text-slate-500 bg-white dark:bg-surface-800 rounded-2xl border border-slate-200 dark:border-slate-700">Trash is empty.</div>` : `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700">
            ${trashEntries.map(e => `
              <div class="p-4 flex items-center justify-between gap-3">
                <div>
                  <p class="font-semibold text-sm">${esc(e.name)}</p>
                  <p class="text-xs text-slate-500">Deleted ${new Date(e.deletedAt).toLocaleString()}</p>
                </div>
                <div class="flex gap-2">
                  <button data-restore-entry="${esc(e.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 text-xs font-semibold">Restore</button>
                  <button data-purge-entry="${esc(e.id)}" class="px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-semibold">Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
  }

  // =========================================================================
  // 13. OPENABLE / EXPANDABLE ENTRY DETAIL SCREEN (Section 5 & 13)
  // =========================================================================
  function renderEntryDetailScreen() {
    const app = document.getElementById('app');
    const entry = AppState.vault.entries.find(e => e.id === AppState.activeEntryId);
    if (!entry) { AppState.screen = 'vault'; return renderVaultScreen(); }
    const cat = AppState.vault.categories.find(c => c.id === entry.categoryId);

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="btn-det-back" class="flex items-center gap-1.5 text-sm font-semibold">${iconSvg('back', 'w-5 h-5')} Back</button>
        <div class="flex items-center gap-1.5">
          <button id="btn-det-pin" class="px-2.5 py-2 rounded-xl text-xs font-semibold ${entry.pinned ? 'text-blue-500 bg-blue-500/15' : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'}" title="Pin to top">${entry.pinned ? 'Pinned' : 'Pin'}</button>
          <button id="btn-det-priv" class="p-2 rounded-xl ${entry.isPrivate ? 'text-rose-400 bg-rose-500/15' : 'bg-slate-200/70 dark:bg-slate-800'}" title="Private Mode">${iconSvg('lock', 'w-5 h-5')}</button>
          <button id="btn-det-fav" class="p-2 rounded-xl ${entry.favorite ? 'text-amber-400 bg-amber-500/10' : 'bg-slate-200/70 dark:bg-slate-800'}" title="Favorite">${iconSvg('star', 'w-5 h-5', entry.favorite)}</button>
          <button id="btn-det-edit" class="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center gap-1">${iconSvg('edit', 'w-4 h-4')} Edit</button>
        </div>
      </header>

      <main class="flex-1 p-4 sm:p-6 max-w-2xl mx-auto w-full space-y-5">
        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-5 flex items-center gap-4">
          ${renderEntryIcon(entry.icon, 'w-16 h-16', 'text-xl')}
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-xl font-bold truncate">${esc(entry.name)}</h1>
              ${cat ? `<span class="text-xs px-2.5 py-0.5 rounded-full font-medium" style="background:${esc(cat.color)}22;color:${esc(cat.color)}">${esc(cat.name)}</span>` : ''}
            </div>
            ${entry.description ? `<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">${esc(entry.description)}</p>` : ''}
            ${(entry.tags || []).length ? `<div class="flex flex-wrap gap-1 mt-2">${entry.tags.map(t => `<span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">#${esc(t)}</span>`).join('')}</div>` : ''}
          </div>
        </div>

        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl divide-y divide-slate-100 dark:divide-slate-700/70 overflow-hidden">
          ${(entry.fields || []).length === 0 ? `<div class="p-6 text-center text-sm text-slate-500">No fields added yet.</div>` :
            entry.fields.map(f => {
              const isRev = AppState.revealedFields.has(f.id);
              const showPlain = !f.sensitive || isRev;
              return `
                <div class="p-4 flex items-center justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    ${(() => {
                      const isPrimEmail = f.type === 'Email' && f.label.toLowerCase().includes('primary');
                      const prim = isPrimEmail ? getPrimaryEmail(entry.profileId) : null;
                      const emailsCount = isPrimEmail ? getProfileEmails(entry.profileId).length : 0;
                      const dispLabel = prim ? `${prim.provider} (Primary)` : f.label;
                      const dispVal = prim ? prim.address : f.value;
                      return `
                        <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-400" title="${esc(f.type)}">${esc(dispLabel)}</p>
                        ${f.type === 'Checklist' ? (() => {
                          let items = [];
                          try { items = JSON.parse(f.value || '[]'); } catch { items = (f.value || '').split('\n').filter(Boolean).map(t => ({ id: uid(), text: t, done: false })); }
                          const doneCnt = items.filter(x => x.done).length;
                          return `
                            <div class="mt-2 space-y-2">
                              <div class="flex items-center justify-between text-xs text-slate-400">
                                <span>${doneCnt} / ${items.length} completed</span>
                                <div class="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                  <div class="h-full bg-emerald-500 transition-all" style="width:${items.length ? Math.round((doneCnt/items.length)*100) : 0}%"></div>
                                </div>
                              </div>
                              <div class="space-y-1.5">
                                ${items.map((it, cIdx) => `
                                  <label class="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-surface-900 cursor-pointer">
                                    <input type="checkbox" data-chk-toggle="${esc(f.id)}|${cIdx}" ${it.done ? 'checked' : ''} class="w-4 h-4 accent-emerald-500" />
                                    <span class="text-sm ${it.done ? 'line-through text-slate-400' : ''}">${esc(it.text)}</span>
                                  </label>
                                `).join('')}
                              </div>
                              <div class="flex gap-1.5 pt-1">
                                <input type="text" data-chk-add-input="${esc(f.id)}" placeholder="Add new check item..." class="flex-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
                                <button type="button" data-chk-add-btn="${esc(f.id)}" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Add</button>
                              </div>
                            </div>
                          `;
                        })() : `
                        <p class="mt-1 text-sm sm:text-base font-medium break-all ${f.sensitive ? 'font-mono' : ''}">
                          ${showPlain ? (f.type === 'URL' && dispVal ? `<a href="${esc(dispVal)}" target="_blank" rel="noopener" class="text-blue-500 underline">${esc(dispVal)}</a>` : esc(dispVal || '—')) : '••••••••••••'}
                        </p>
                        `}
                        ${isPrimEmail ? `
                          <button type="button" data-goto-emails="1" class="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 text-xs font-semibold">
                            ${iconSvg('mail', 'w-3.5 h-3.5')} Emails (${emailsCount}) ›
                          </button>
                        ` : ''}
                      `;
                    })()}
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    ${f.sensitive ? `
                      <button data-toggle-vis="${esc(f.id)}" class="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400" title="${isRev ? 'Hide' : 'Reveal'}">
                        ${iconSvg(isRev ? 'eyeOff' : 'eye', 'w-4 h-4')}
                      </button>
                    ` : ''}
                    <button data-copy-field="${esc(f.id)}" class="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-blue-500" title="Copy ${esc(f.label)}">
                      ${iconSvg('copy', 'w-4 h-4')}
                    </button>
                  </div>
                </div>
              `;
            }).join('')
          }
        </div>

        ${(entry.attachments || []).length ? `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 space-y-3">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-400">Photos &amp; Receipts (${entry.attachments.length})</p>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              ${entry.attachments.map((att, idx) => `
                <div data-view-att="${idx}" class="cursor-pointer rounded-2xl overflow-hidden bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 transition">
                  <img src="${esc(att.dataUrl)}" alt="${esc(att.label)}" class="w-full h-28 object-cover" />
                  <div class="p-2">
                    <p class="text-xs font-semibold truncate">${esc(att.label || 'Attachment')}</p>
                    <p class="text-[10px] text-slate-400">${new Date(att.addedAt).toLocaleDateString()}</p>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button id="btn-det-copyall" class="py-2.5 px-3 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5">${iconSvg('copy', 'w-4 h-4')} Copy All</button>
          <button id="btn-det-dup" class="py-2.5 px-3 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5">${iconSvg('plus', 'w-4 h-4')} Duplicate</button>
          <button id="btn-det-hist" class="py-2.5 px-3 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5">${iconSvg('history', 'w-4 h-4')} History (${(entry.history || []).length})</button>
          <button id="btn-det-del" class="py-2.5 px-3 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20 text-xs font-semibold flex items-center justify-center gap-1.5">${iconSvg('trash', 'w-4 h-4')} Trash</button>
        </div>
        <p class="text-[11px] text-slate-400 text-center">Created ${new Date(entry.createdAt).toLocaleString()} • Updated ${new Date(entry.updatedAt).toLocaleString()}</p>
      </main>
    `;

    document.getElementById('btn-det-back').onclick = () => { AppState.screen = 'vault'; render(); };
    document.getElementById('btn-det-pin').onclick = async () => { entry.pinned = !entry.pinned; await saveVault(); showToast(entry.pinned ? 'Pinned to top' : 'Unpinned', 'info'); render(); };
    document.getElementById('btn-det-priv').onclick = async () => { entry.isPrivate = !entry.isPrivate; await saveVault(); showToast(entry.isPrivate ? 'Marked Private' : 'Private Mode off', 'info'); render(); };
    document.getElementById('btn-det-fav').onclick = async () => { entry.favorite = !entry.favorite; await saveVault(); render(); };
    document.getElementById('btn-det-edit').onclick = () => openEntryEditorModal(entry.id);
    document.getElementById('btn-det-copyall').onclick = () => {
      const txt = `${entry.name}\n` + (entry.fields || []).map(f => `${f.label}: ${f.value}`).join('\n');
      copySensitive(txt, 'Entry info', true);
    };
    document.getElementById('btn-det-dup').onclick = async () => {
      const copy = JSON.parse(JSON.stringify(entry));
      copy.id = uid();
      copy.name = entry.name + ' (Copy)';
      copy.createdAt = nowISO();
      copy.updatedAt = nowISO();
      copy.history = [];
      AppState.vault.entries.push(copy);
      await saveVault();
      showToast('Entry duplicated.', 'success');
      AppState.activeEntryId = copy.id;
      render();
    };
    document.querySelectorAll('[data-view-att]').forEach(el => {
      el.onclick = () => {
        const att = entry.attachments[parseInt(el.dataset.viewAtt, 10)];
        if (!att) return;
        openModal(`
          <div class="space-y-3 text-center">
            <h3 class="font-bold text-base">${esc(att.label || 'Photo')}</h3>
            <img src="${esc(att.dataUrl)}" alt="${esc(att.label)}" class="w-full max-h-[65vh] object-contain rounded-2xl bg-slate-950" />
            <p class="text-xs text-slate-400">Added ${new Date(att.addedAt).toLocaleString()}</p>
            <button id="att-lb-close" class="w-full py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Close</button>
          </div>
        `);
        document.getElementById('att-lb-close').onclick = closeModal;
      };
    });
    document.getElementById('btn-det-hist').onclick = () => openEntryHistoryModal(entry);
    document.getElementById('btn-det-del').onclick = async () => {
      entry.deletedAt = nowISO();
      await saveVault();
      showToast('Moved to Trash.', 'info');
      AppState.screen = 'vault';
      render();
    };

    document.querySelectorAll('[data-toggle-vis]').forEach(b => {
      b.onclick = () => {
        const fid = b.getAttribute('data-toggle-vis');
        if (AppState.revealedFields.has(fid)) AppState.revealedFields.delete(fid);
        else AppState.revealedFields.add(fid);
        render();
      };
    });
    document.querySelectorAll('[data-chk-toggle]').forEach(cb => {
      cb.onchange = async () => {
        const [fid, idxStr] = cb.getAttribute('data-chk-toggle').split('|');
        const f = entry.fields.find(x => x.id === fid);
        if (!f) return;
        let items = [];
        try { items = JSON.parse(f.value || '[]'); } catch { items = []; }
        const idx = parseInt(idxStr, 10);
        if (items[idx]) items[idx].done = cb.checked;
        f.value = JSON.stringify(items);
        entry.updatedAt = nowISO();
        await saveVault();
        render();
      };
    });
    document.querySelectorAll('[data-chk-add-btn]').forEach(btn => {
      btn.onclick = async () => {
        const fid = btn.getAttribute('data-chk-add-btn');
        const inp = document.querySelector(`[data-chk-add-input="${fid}"]`);
        const txt = inp?.value.trim();
        if (!txt) return;
        const f = entry.fields.find(x => x.id === fid);
        if (!f) return;
        let items = [];
        try { items = JSON.parse(f.value || '[]'); } catch { items = []; }
        items.push({ id: uid(), text: txt, done: false });
        f.value = JSON.stringify(items);
        entry.updatedAt = nowISO();
        await saveVault();
        render();
      };
    });
    document.querySelectorAll('[data-goto-emails]').forEach(b => {
      b.onclick = () => {
        AppState.activeProfileId = entry.profileId;
        AppState.activeNav = 'emails';
        AppState.screen = 'vault';
        render();
      };
    });
    document.querySelectorAll('[data-copy-field]').forEach(b => {
      b.onclick = () => {
        const f = entry.fields.find(x => x.id === b.getAttribute('data-copy-field'));
        if (!f) return;
        const prim = (f.type === 'Email' && f.label.toLowerCase().includes('primary')) ? getPrimaryEmail(entry.profileId) : null;
        copySensitive(prim ? prim.address : f.value, prim ? `${prim.provider} (Primary)` : f.label, f.sensitive);
      };
    });
  }

  function openEntryHistoryModal(entry) {
    const hist = entry.history || [];
    openModal(`
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-bold">Version History</h2>
        ${hist.length ? `<button id="btn-clear-hist" class="text-xs text-rose-500 font-semibold">Clear History</button>` : ''}
      </div>
      ${hist.length === 0 ? `<p class="text-sm text-slate-500 py-4 text-center">No previous versions recorded yet.</p>` : `
        <div class="space-y-3 max-h-96 overflow-y-auto">
          ${[...hist].reverse().map((h, i) => {
            const origIdx = hist.length - 1 - i;
            return `
              <div class="p-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div class="flex justify-between items-center">
                  <span class="text-xs font-semibold">${new Date(h.date).toLocaleString()}</span>
                  <button data-restore-hist="${origIdx}" class="text-xs text-blue-500 font-semibold">Restore</button>
                </div>
                <p class="text-xs text-slate-500">Name: ${esc(h.snapshot.name)} • ${(h.snapshot.fields || []).length} fields</p>
              </div>
            `;
          }).join('')}
        </div>
      `}
      <button id="hist-close" class="w-full mt-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Close</button>
    `);
    document.getElementById('hist-close').onclick = closeModal;
    const clr = document.getElementById('btn-clear-hist');
    if (clr) clr.onclick = async () => { entry.history = []; await saveVault(); closeModal(); render(); };
    document.querySelectorAll('[data-restore-hist]').forEach(b => {
      b.onclick = async () => {
        const idx = parseInt(b.getAttribute('data-restore-hist'), 10);
        const snap = entry.history[idx]?.snapshot;
        if (!snap) return;
        entry.name = snap.name;
        entry.description = snap.description;
        entry.categoryId = snap.categoryId;
        entry.fields = JSON.parse(JSON.stringify(snap.fields));
        entry.updatedAt = nowISO();
        await saveVault();
        closeModal();
        showToast('Version restored.', 'success');
        render();
      };
    });
  }

  // =========================================================================
  // 14. ENTRY CREATION, TEMPLATES & CUSTOM FIELDS EDITOR (Sections 4, 6, 8)
  // =========================================================================
  function openAddEntryMenu() {
    openModal(`
      <h2 class="text-lg font-bold mb-3">Add New Data</h2>
      <p class="text-xs text-slate-500 mb-4">Start from a blank entry or choose a template:</p>
      <div class="space-y-2 max-h-80 overflow-y-auto">
        <button id="add-blank-entry" class="w-full p-3.5 rounded-xl bg-blue-600 text-white font-semibold text-sm text-left flex items-center justify-between">
          <span>Blank Custom Entry</span><span>→</span>
        </button>
        ${AppState.vault.templates.map(t => `
          <button data-use-tpl="${esc(t.id)}" class="w-full p-3 rounded-xl bg-slate-100 dark:bg-surface-900 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium text-left flex items-center justify-between">
            <span>${esc(t.name)}</span>
            <span class="text-xs text-slate-400">${t.fields.length} fields</span>
          </button>
        `).join('')}
      </div>
      <div class="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center">
        <button id="btn-manage-tpls" class="text-xs text-blue-500 font-semibold">Manage Custom Templates</button>
        <button id="add-menu-cancel" class="text-xs text-slate-400">Cancel</button>
      </div>
    `);
    document.getElementById('add-menu-cancel').onclick = closeModal;
    document.getElementById('add-blank-entry').onclick = () => openEntryEditorModal(null, null);
    document.querySelectorAll('[data-use-tpl]').forEach(b => {
      b.onclick = () => openEntryEditorModal(null, b.getAttribute('data-use-tpl'));
    });
    document.getElementById('btn-manage-tpls').onclick = () => openTemplatesManagerModal();
  }

  function openEntryEditorModal(entryId, templateId = null) {
    const existing = entryId ? AppState.vault.entries.find(e => e.id === entryId) : null;
    const tpl = templateId ? AppState.vault.templates.find(t => t.id === templateId) : null;

    let draftIcon = existing ? JSON.parse(JSON.stringify(existing.icon)) : (tpl?.icon ? JSON.parse(JSON.stringify(tpl.icon)) : { type: 'svg', value: 'lock' });
    let draftName = existing?.name || '';
    let draftCat = existing?.categoryId || tpl?.categoryId || '';
    let draftTags = (existing?.tags || []).join(', ');
    let draftDesc = existing?.description || '';
    let customizeFields = false;
    let showMoreOptions = !!(draftDesc || draftTags);
    let revealedDraftIds = new Set();
    let draftAttachments = existing?.attachments ? JSON.parse(JSON.stringify(existing.attachments)) : [];
    let draftFields = existing
      ? JSON.parse(JSON.stringify(existing.fields))
      : (tpl ? tpl.fields.map(f => ({ id: uid(), label: f.label, type: f.type, value: '', sensitive: !!f.sensitive })) : [
          { id: uid(), label: 'Username', type: 'Text', value: '', sensitive: false },
          { id: uid(), label: 'Password', type: 'Password', value: '', sensitive: true }
        ]);

    function renderEditor() {
      const catSug = CATEGORY_INPUT_SUGGESTIONS[draftCat] || CATEGORY_INPUT_SUGGESTIONS.cat_others;
      openModal(`
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-lg font-bold">${existing ? 'Edit Entry' : (tpl ? `New ${esc(tpl.name)}` : 'New Entry')}</h2>
          <button type="button" id="ed-close-x" class="text-slate-400 hover:text-slate-200 text-lg leading-none">✕</button>
        </div>
        <form id="entry-edit-form" class="space-y-4">
          <!-- Tappable Icon + Entry Name -->
          <div class="flex items-start gap-3">
            <button type="button" id="btn-pick-icon" class="relative group shrink-0" title="Tap to change icon">
              <div id="ed-icon-preview">${renderEntryIcon(draftIcon, 'w-14 h-14', 'text-lg')}</div>
              <span class="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shadow border-2 border-white dark:border-surface-800">
                ${iconSvg('edit', 'w-3 h-3')}
              </span>
            </button>
            <div class="flex-1 min-w-0 relative">
              <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Name *</label>
              <input id="ed-name" type="text" autocomplete="off" required value="${esc(draftName)}" placeholder="${esc(catSug.placeholder)}"
                class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <div id="ed-name-ac" class="hidden absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-surface-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800"></div>
            </div>
          </div>

          <!-- Quick-pick suggestions & Did you mean logo -->
          <div id="ed-name-chips" class="flex flex-wrap gap-1.5">
            ${catSug.items.map(it => `<button type="button" data-pick-name="${esc(it)}" class="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-surface-900 hover:bg-blue-500/20 text-[11px] font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">${esc(it)}</button>`).join('')}
          </div>
          <div id="ed-logo-suggestion" class="hidden p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between gap-2"></div>
          <div id="ed-vehicle-quickfill" class="hidden p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2"></div>
          <div id="ed-card-quickfill" class="hidden p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2"></div>

          <!-- Category -->
          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Category</label>
            <select id="ed-cat" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
              <option value="">Uncategorized</option>
              ${AppState.vault.categories.map(c => {
                const parent = c.parentId ? AppState.vault.categories.find(p => p.id === c.parentId) : null;
                return `<option value="${esc(c.id)}" ${draftCat === c.id ? 'selected' : ''}>${parent ? esc(parent.name) + ' → ' : ''}${esc(c.name)}</option>`;
              }).join('')}
            </select>
          </div>

          <!-- Clean Fields Section -->
          <div class="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Details</span>
              <div class="flex items-center gap-3">
                <button type="button" id="btn-toggle-customize" class="text-xs font-semibold ${customizeFields ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'}">
                  ${customizeFields ? 'Done Customizing' : 'Customize Fields'}
                </button>
                <button type="button" id="btn-add-field" class="text-xs font-semibold text-blue-500">+ Add Field</button>
              </div>
            </div>

            <div id="ed-fields-list" class="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              <datalist id="dl-my-banks">${MY_BANKS_DB.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
              <datalist id="dl-my-stores">${MY_STORES_DB.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
              <datalist id="dl-my-places">${MY_PLACES_DB.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
              <datalist id="dl-my-insurers">${MY_INSURERS_DB.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
              ${draftFields.map((f, idx) => {
                const fl = f.label.toLowerCase();
                const dlAttr = (fl.includes('bank') || fl.includes('card name')) ? 'list="dl-my-banks"'
                  : (fl.includes('store') || fl.includes('jeweller') || fl.includes('shop')) ? 'list="dl-my-stores"'
                  : (fl.includes('location') || fl.includes('address') || fl.includes('city') || fl.includes('place')) ? 'list="dl-my-places"'
                  : (fl.includes('insur')) ? 'list="dl-my-insurers"' : '';
                const isMask = f.sensitive && !revealedDraftIds.has(f.id);
                const inputType = f.type === 'Date' ? 'date' : f.type === 'Date and Time' ? 'datetime-local' : (isMask ? 'password' : 'text');
                if (!customizeFields) {
                  return `
                    <div class="space-y-1">
                      <div class="flex items-center justify-between gap-2">
                        <label class="block text-xs font-medium text-slate-500 dark:text-slate-400">
                          ${esc((f.type === 'Email' && f.label.toLowerCase().includes('primary') && getPrimaryEmail(AppState.activeProfileId)) ? `${getPrimaryEmail(AppState.activeProfileId).provider} (Primary)` : f.label)}
                        </label>
                        ${f.type === 'Email' && f.label.toLowerCase().includes('primary') ? `
                          <button type="button" id="btn-ed-goto-emails" class="text-[11px] font-semibold text-indigo-400 hover:underline">
                            Emails (${getProfileEmails(AppState.activeProfileId).length}) ›
                          </button>
                        ` : ''}
                      </div>
                      <div class="flex gap-1.5 items-center">
                        ${f.label.toLowerCase() === 'vehicle type'
                          ? `<select data-f-val="${idx}" class="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                              ${['', 'Car', 'Motorcycle', 'SUV / MPV', 'Van', 'Truck', 'Other'].map(vt => `<option value="${vt}" ${f.value === vt ? 'selected' : ''}>${vt || 'Select Vehicle Type'}</option>`).join('')}
                            </select>`
                          : (f.type === 'Checklist'
                            ? `<textarea data-f-val="${idx}" rows="3" placeholder="One task per line (e.g. Apply fertilizer, Check pests, Harvest)" class="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">${esc((() => { try { const a = JSON.parse(f.value || '[]'); return Array.isArray(a) ? a.map(x => x.text).join('\n') : f.value; } catch { return f.value; } })())}</textarea>`
                          : (f.type === 'Multiline Text'
                            ? `<textarea data-f-val="${idx}" rows="2" placeholder="Enter ${esc(f.label)}" class="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">${esc(f.value)}</textarea>`
                            : `<input data-f-val="${idx}" ${dlAttr} type="${inputType}" value="${esc(f.value)}" placeholder="Enter ${esc(f.label)}" class="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm" />`))
                        }
                        ${f.sensitive ? `<button type="button" data-f-vis="${esc(f.id)}" class="p-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-slate-400">${iconSvg(isMask ? 'eye' : 'eyeOff', 'w-4 h-4')}</button>` : ''}
                        ${f.type === 'Password' ? `<button type="button" data-f-gen="${idx}" class="px-3 py-2.5 rounded-xl bg-blue-600/15 text-blue-500 text-xs font-semibold">Gen</button>` : ''}
                      </div>
                    </div>
                  `;
                }
                return `
                  <div class="p-3 rounded-xl bg-slate-50 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div class="flex gap-2 items-center">
                      <input data-f-label="${idx}" type="text" value="${esc(f.label)}" placeholder="Field Label" class="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                      <select data-f-type="${idx}" class="px-2 py-1.5 rounded-lg bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs">
                        ${FIELD_TYPES.map(ft => `<option value="${ft}" ${f.type === ft ? 'selected' : ''}>${ft}</option>`).join('')}
                      </select>
                      <button type="button" data-f-up="${idx}" class="text-xs px-1.5 text-slate-400">↑</button>
                      <button type="button" data-f-del="${idx}" class="text-xs px-1.5 text-rose-500">✕</button>
                    </div>
                    <div class="flex gap-2 items-center">
                      ${f.type === 'Multiline Text'
                        ? `<textarea data-f-val="${idx}" rows="2" class="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-sm">${esc(f.value)}</textarea>`
                        : `<input data-f-val="${idx}" type="${f.type === 'Date' ? 'date' : f.type === 'Date and Time' ? 'datetime-local' : 'text'}" value="${esc(f.value)}" placeholder="Value" class="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-sm" />`
                      }
                      ${f.type === 'Password' ? `<button type="button" data-f-gen="${idx}" class="px-2.5 py-1.5 rounded-lg bg-blue-600/15 text-blue-500 text-xs font-semibold">Gen</button>` : ''}
                    </div>
                    <label class="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <input type="checkbox" data-f-sens="${idx}" ${f.sensitive ? 'checked' : ''} /> Sensitive (masked by default)
                    </label>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Attached Images (Photos, Receipts, Grants) -->
          <div class="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Photos &amp; Receipts (${draftAttachments.length})</span>
              <label class="px-3 py-1.5 rounded-xl bg-emerald-600/15 text-emerald-500 hover:bg-emerald-600/25 text-xs font-semibold cursor-pointer">
                + Attach Image
                <input id="ed-attach-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
              </label>
            </div>
            ${draftAttachments.length ? `
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                ${draftAttachments.map((att, aIdx) => `
                  <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-1.5 relative">
                    <img src="${esc(att.dataUrl)}" alt="${esc(att.label)}" class="w-full h-24 object-cover rounded-lg" />
                    <input data-att-lbl="${aIdx}" type="text" value="${esc(att.label)}" placeholder="Label (e.g. Receipt)" class="w-full px-2 py-1 rounded-lg bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-[11px]" />
                    <button type="button" data-att-del="${aIdx}" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-rose-600 text-white text-xs font-bold shadow">✕</button>
                  </div>
                `).join('')}
              </div>
            ` : `<p class="text-[11px] text-slate-500">Attach vehicle photos, road tax, purchase receipts, or jewelry images.</p>`}
          </div>

          <!-- Collapsible More Options (Description & Tags) -->
          <div class="pt-1">
            <button type="button" id="btn-toggle-more" class="text-xs font-semibold text-slate-400 hover:text-slate-200 flex items-center gap-1">
              <span>${showMoreOptions ? '▾' : '▸'}</span> More Options (Description &amp; Tags)
            </button>
            ${showMoreOptions ? `
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 mb-1">Description</label>
                  <input id="ed-desc" type="text" value="${esc(draftDesc)}" placeholder="Optional short note" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 mb-1">Tags (comma-separated)</label>
                  <input id="ed-tags" type="text" value="${esc(draftTags)}" placeholder="e.g., personal, work" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
                </div>
              </div>
            ` : ''}
          </div>

          <div class="flex gap-2 pt-2">
            <button type="button" id="ed-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
            <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold shadow-lg shadow-blue-600/20">Save Entry</button>
          </div>
        </form>
      `);

      document.getElementById('ed-cancel').onclick = closeModal;
      document.getElementById('ed-close-x').onclick = closeModal;
      const syncDraftFromDOM = () => {
        const nEl = document.getElementById('ed-name'); if (nEl) draftName = nEl.value;
        const cEl = document.getElementById('ed-cat'); if (cEl) draftCat = cEl.value;
        const tEl = document.getElementById('ed-tags'); if (tEl) draftTags = tEl.value;
        const dEl = document.getElementById('ed-desc'); if (dEl) draftDesc = dEl.value;
        document.querySelectorAll('[data-f-label]').forEach(el => { draftFields[el.dataset.fLabel].label = el.value; });
        document.querySelectorAll('[data-f-val]').forEach(el => {
          const f = draftFields[el.dataset.fVal];
          if (f.type === 'Checklist') {
            let prev = [];
            try { prev = JSON.parse(f.value || '[]'); } catch { prev = []; }
            const lines = el.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
            f.value = JSON.stringify(lines.map(txt => {
              const old = prev.find(p => p.text === txt);
              return old || { id: uid(), text: txt, done: false };
            }));
          } else {
            f.value = el.value;
          }
        });
        document.querySelectorAll('[data-f-sens]').forEach(el => { draftFields[el.dataset.fSens].sensitive = el.checked; });
        document.querySelectorAll('[data-att-lbl]').forEach(el => { draftAttachments[el.dataset.attLbl].label = el.value; });
      };

      document.getElementById('btn-toggle-customize').onclick = () => { syncDraftFromDOM(); customizeFields = !customizeFields; renderEditor(); };
      const edEmailsBtn = document.getElementById('btn-ed-goto-emails');
      if (edEmailsBtn) edEmailsBtn.onclick = () => {
        closeModal();
        AppState.activeNav = 'emails';
        AppState.screen = 'vault';
        render();
      };
      document.getElementById('ed-attach-file').onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        syncDraftFromDOM();
        openImageCropperModal(f, 640, false, (croppedUrl) => {
          draftAttachments.push({ id: uid(), label: f.name.replace(/\.[^.]+$/, '') || 'Photo', dataUrl: croppedUrl, addedAt: nowISO() });
          renderEditor();
        }, () => renderEditor());
      };
      document.querySelectorAll('[data-att-del]').forEach(btn => {
        btn.onclick = () => { syncDraftFromDOM(); draftAttachments.splice(parseInt(btn.dataset.attDel, 10), 1); renderEditor(); };
      });
      document.getElementById('btn-toggle-more').onclick = () => { syncDraftFromDOM(); showMoreOptions = !showMoreOptions; renderEditor(); };

      document.getElementById('btn-add-field').onclick = () => {
        syncDraftFromDOM();
        draftFields.push({ id: uid(), label: 'Custom Field', type: 'Text', value: '', sensitive: false });
        customizeFields = true;
        renderEditor();
      };
      document.querySelectorAll('[data-f-vis]').forEach(el => {
        el.onclick = () => {
          syncDraftFromDOM();
          const fid = el.dataset.fVis;
          if (revealedDraftIds.has(fid)) revealedDraftIds.delete(fid);
          else revealedDraftIds.add(fid);
          renderEditor();
        };
      });
      document.querySelectorAll('[data-f-type]').forEach(el => {
        el.onchange = () => {
          syncDraftFromDOM();
          const idx = el.dataset.fType;
          draftFields[idx].type = el.value;
          draftFields[idx].sensitive = SENSITIVE_FIELD_TYPES.has(el.value);
          renderEditor();
        };
      });
      document.querySelectorAll('[data-f-up]').forEach(el => {
        el.onclick = () => {
          syncDraftFromDOM();
          const i = parseInt(el.dataset.fUp, 10);
          if (i > 0) { [draftFields[i - 1], draftFields[i]] = [draftFields[i], draftFields[i - 1]]; renderEditor(); }
        };
      });
      document.querySelectorAll('[data-f-del]').forEach(el => {
        el.onclick = () => { syncDraftFromDOM(); draftFields.splice(parseInt(el.dataset.fDel, 10), 1); renderEditor(); };
      });
      document.querySelectorAll('[data-f-gen]').forEach(el => {
        el.onclick = () => {
          syncDraftFromDOM();
          const i = parseInt(el.dataset.fGen, 10);
          openPasswordGeneratorModal((pw) => { draftFields[i].value = pw; renderEditor(); });
        };
      });

      function updateLogoSuggestion() {
        const box = document.getElementById('ed-logo-suggestion');
        if (!box) return;
        const nameVal = document.getElementById('ed-name')?.value || '';
        const companyFieldVal = Array.from(document.querySelectorAll('[data-f-val]'))
          .map(el => el.value).filter(Boolean).join(' ');
        const curCat = document.getElementById('ed-cat')?.value || draftCat;
        const match = suggestIconFromDatabase(nameVal + ' ' + companyFieldVal, curCat);
        if (!match || (draftIcon?.type === match.icon.type && draftIcon?.value === match.icon.value)) {
          box.classList.add('hidden');
          box.innerHTML = '';
          return;
        }
        box.classList.remove('hidden');
        box.innerHTML = `
          <div class="flex items-center gap-2.5 min-w-0">
            ${renderEntryIcon(match.icon, 'w-8 h-8', 'text-xs')}
            <div class="min-w-0">
              <p class="text-xs font-semibold text-indigo-300">Did you mean ${esc(match.label)}?</p>
              <p class="text-[10px] text-slate-400">Built-in logo available</p>
            </div>
          </div>
          <button type="button" id="btn-apply-suggested-logo" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0">Use Logo</button>
        `;
        document.getElementById('btn-apply-suggested-logo').onclick = () => {
          syncDraftFromDOM();
          draftIcon = JSON.parse(JSON.stringify(match.icon));
          showToast(`${match.label} logo applied!`, 'success');
          renderEditor();
        };
      }
      function updateVehicleQuickFill() {
        const qfBox = document.getElementById('ed-vehicle-quickfill');
        if (!qfBox) return;
        const curCat = document.getElementById('ed-cat')?.value || draftCat;
        if (curCat !== 'cat_vehicles') { qfBox.classList.add('hidden'); return; }
        const nameVal = document.getElementById('ed-name')?.value || '';
        const vMatch = matchVehicleQuickFill(nameVal);
        if (!vMatch) { qfBox.classList.add('hidden'); return; }

        // Auto-fill Brand / Company & Vehicle Type if empty
        draftFields.forEach((f, idx) => {
          const lbl = f.label.toLowerCase();
          if (lbl.includes('brand') && !f.value) {
            f.value = vMatch.brand;
            const inp = document.querySelector(`[data-f-val="${idx}"]`);
            if (inp) inp.value = vMatch.brand;
          }
          if (lbl === 'vehicle type' && !f.value) {
            f.value = vMatch.type;
            const sel = document.querySelector(`[data-f-val="${idx}"]`);
            if (sel) sel.value = vMatch.type;
          }
        });

        qfBox.classList.remove('hidden');
        qfBox.innerHTML = `
          <div class="flex items-center justify-between">
            <p class="text-xs font-semibold text-amber-400">Quick Fill: ${esc(vMatch.brand)} ${esc(vMatch.model)} (${esc(vMatch.type)})</p>
          </div>
          <p class="text-[11px] text-slate-400">Tap a variant to auto-fill Model &amp; Brand:</p>
          <div class="flex flex-wrap gap-1.5">
            ${vMatch.variants.map(vr => `<button type="button" data-v-variant="${esc(vr)}" class="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold">${esc(vr)}</button>`).join('')}
          </div>
          <div class="pt-2 border-t border-amber-500/20 flex flex-wrap items-center gap-2 text-[11px]">
            <span class="text-slate-400">Lookup / Renew:</span>
            <a href="https://public.jpj.gov.my" target="_blank" rel="noopener" class="text-blue-400 underline">MyJPJ</a>
            <a href="https://www.pos.com.my" target="_blank" rel="noopener" class="text-blue-400 underline">Pos Malaysia</a>
            <a href="https://www.etiqa.com.my" target="_blank" rel="noopener" class="text-blue-400 underline">Etiqa</a>
          </div>
        `;
        qfBox.querySelectorAll('[data-v-variant]').forEach(btn => {
          btn.onclick = () => {
            syncDraftFromDOM();
            const fullModel = `${vMatch.brand} ${vMatch.model} ${btn.dataset.vVariant}`;
            draftFields.forEach(f => {
              const lbl = f.label.toLowerCase();
              if (lbl.includes('brand')) f.value = vMatch.brand;
              if (lbl.includes('make') || lbl.includes('model')) f.value = fullModel;
              if (lbl === 'vehicle type') f.value = vMatch.type;
            });
            showToast(`Filled ${fullModel}`, 'success');
            renderEditor();
          };
        });
      }
      function parseCardPasteText(raw) {
        const res = { cardName: '', holder: '', number: '', expiry: '', cvv: '', pin: '' };
        if (!raw || !raw.trim()) return res;
        const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

        // Labeled extraction first
        lines.forEach(line => {
          const m = line.match(/^(card\s*name|bank|card|cardholder|holder|name|card\s*number|number|no|exp(?:iry|iration)?(?:\s*date)?|valid\s*thru|cvv|cvc|csc|pin)\s*[:\-=]\s*(.+)$/i);
          if (!m) return;
          const k = m[1].toLowerCase().replace(/\s+/g, ' ');
          const v = m[2].trim();
          if (k === 'card name' || k === 'bank' || k === 'card') res.cardName = v;
          else if (k === 'cardholder' || k === 'holder' || k === 'name') res.holder = v;
          else if (k === 'card number' || k === 'number' || k === 'no') res.number = v.replace(/[^0-9]/g, '');
          else if (k.startsWith('exp') || k === 'valid thru') res.expiry = v;
          else if (k === 'cvv' || k === 'cvc' || k === 'csc') res.cvv = v.replace(/[^0-9]/g, '');
          else if (k === 'pin') res.pin = v.replace(/[^0-9]/g, '');
        });

        // Unlabeled / fallback regex extraction
        if (!res.number) {
          const numMatch = raw.match(/(?:\d[ -]*?){13,19}/);
          if (numMatch) res.number = numMatch[0].replace(/[^0-9]/g, '');
        }
        if (res.number && res.number.length >= 12) {
          res.number = res.number.replace(/(.{4})/g, '$1 ').trim();
        }
        if (!res.expiry) {
          const expMatch = raw.match(/\b(0[1-9]|1[0-2])\s*[\/\-]\s*(\d{2,4})\b/);
          if (expMatch) res.expiry = `${expMatch[1]}/${expMatch[2].slice(-2)}`;
        }
        if (!res.cvv) {
          const cvvLbl = raw.match(/\b(?:cvv|cvc|csc)\s*[:\-#]?\s*(\d{3,4})\b/i);
          if (cvvLbl) res.cvv = cvvLbl[1];
          else {
            const cleaned = raw.replace(/(?:\d[ -]*?){13,19}/g, ' ').replace(/\b(0[1-9]|1[0-2])\s*[\/\-]\s*\d{2,4}\b/g, ' ').replace(/\bpin\s*[:\-#]?\s*\d{4,6}\b/gi, ' ');
            const standalone3 = cleaned.match(/\b(\d{3})\b/);
            if (standalone3) res.cvv = standalone3[1];
          }
        }
        if (!res.pin) {
          const pinLbl = raw.match(/\bpin\s*[:\-#]?\s*(\d{4,6})\b/i);
          if (pinLbl) res.pin = pinLbl[1];
        }

        const banks = ['Maybank', 'CIMB', 'myBSN', 'BSN', 'RHB', 'Public Bank', 'Hong Leong', 'AmBank', 'Bank Islam', 'HSBC', 'OCBC', 'UOB'];
        const foundBank = banks.find(b => raw.toLowerCase().includes(b.toLowerCase()));
        const digitsOnly = res.number.replace(/\s+/g, '');
        const network = digitsOnly.startsWith('4') ? 'Visa'
          : (/^(5[1-5]|222[1-9]|2[3-6]|27[01]|2720)/.test(digitsOnly) ? 'Mastercard'
          : (/^3[47]/.test(digitsOnly) ? 'Amex' : ''));

        if (!res.cardName && (foundBank || network)) {
          res.cardName = [foundBank, network].filter(Boolean).join(' ');
        }
        if (!res.holder) {
          const holderLine = lines.find(l =>
            !/[:\-=]/.test(l) &&
            !/\d/.test(l) &&
            /^[A-Za-z][A-Za-z\s.'\/]{2,40}$/.test(l) &&
            !banks.some(b => l.toLowerCase().includes(b.toLowerCase())) &&
            !/^(visa|mastercard|amex|debit|credit|card)$/i.test(l.trim())
          );
          if (holderLine) res.holder = holderLine;
        }
        return res;
      }

      function updateCardQuickFill() {
        const box = document.getElementById('ed-card-quickfill');
        if (!box) return;
        const curCat = document.getElementById('ed-cat')?.value || draftCat;
        if (curCat !== 'cat_cards') { box.classList.add('hidden'); return; }
        box.classList.remove('hidden');
        box.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-bold text-emerald-400 flex items-center gap-1.5">${iconSvg('card', 'w-4 h-4')} Paste Card Details to Autofill</p>
            <button type="button" id="card-paste-sample" class="text-[11px] font-semibold text-amber-400 hover:underline">Sample</button>
          </div>
          <textarea id="card-paste-input" rows="3" placeholder="Paste card info here (e.g. Maybank Visa, Ahmad Ali, 4532 1234 5678 9012, 08/29, CVV 412, PIN 123456)..." class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"></textarea>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] text-slate-400">Detects number, expiry, CVV, PIN, holder &amp; bank</span>
            <button type="button" id="card-paste-apply" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0 transition">Autofill Fields</button>
          </div>
        `;
        document.getElementById('card-paste-sample').onclick = () => {
          document.getElementById('card-paste-input').value = 'Maybank Visa\nAhmad Ali\n4532 1234 5678 9012\nExp: 08/29\nCVV: 412\nPIN: 123456';
        };
        document.getElementById('card-paste-apply').onclick = () => {
          const raw = document.getElementById('card-paste-input').value;
          const parsed = parseCardPasteText(raw);
          syncDraftFromDOM();
          let filledCount = 0;
          if (parsed.cardName && !draftName) { draftName = parsed.cardName; filledCount++; }
          draftFields.forEach(f => {
            const lbl = f.label.toLowerCase();
            if ((lbl === 'card name' || lbl === 'bank name') && parsed.cardName) { f.value = parsed.cardName; filledCount++; }
            else if ((lbl.includes('holder') || lbl === 'name') && parsed.holder) { f.value = parsed.holder; filledCount++; }
            else if (lbl.includes('card number') && parsed.number) { f.value = parsed.number; filledCount++; }
            else if ((lbl.includes('expir') || lbl.includes('valid')) && parsed.expiry) { f.value = parsed.expiry; filledCount++; }
            else if ((lbl.includes('cvv') || lbl.includes('cvc')) && parsed.cvv) { f.value = parsed.cvv; filledCount++; }
            else if (lbl === 'pin' && parsed.pin) { f.value = parsed.pin; filledCount++; }
          });
          if (filledCount === 0) {
            showToast('No card fields detected in pasted text', 'error');
            return;
          }
          renderEditor();
          showToast(`Autofilled ${filledCount} card field(s)`, 'success');
        };
      }

      updateLogoSuggestion();
      updateVehicleQuickFill();
      updateCardQuickFill();

      document.getElementById('ed-cat').addEventListener('change', () => {
        syncDraftFromDOM();
        renderEditor();
      });
      function applyPickedName(val) {
        const nameEl = document.getElementById('ed-name');
        if (nameEl) nameEl.value = val;
        draftName = val;
        // Auto-fill matching primary detail field (Application Name, Bank Name, Platform, Service Name, Make / Model) if empty
        draftFields.forEach((f, idx) => {
          const lbl = f.label.toLowerCase();
          if (['application name', 'bank name', 'platform', 'service name', 'card name', 'make / model'].includes(lbl) && !f.value) {
            f.value = val;
            const inp = document.querySelector(`[data-f-val="${idx}"]`);
            if (inp) inp.value = val;
          }
        });
        const ac = document.getElementById('ed-name-ac');
        if (ac) ac.classList.add('hidden');
        updateLogoSuggestion();
        updateVehicleQuickFill();
      }

      function renderNameAutocomplete(showAll = false) {
        const ac = document.getElementById('ed-name-ac');
        const nameEl = document.getElementById('ed-name');
        if (!ac || !nameEl) return;
        const curCat = document.getElementById('ed-cat')?.value || draftCat;
        const baseList = [...(CATEGORY_INPUT_SUGGESTIONS[curCat] || CATEGORY_INPUT_SUGGESTIONS.cat_others).items];
        if (curCat === 'cat_vehicles') {
          VEHICLE_QUICK_FILL_DB.forEach(v => {
            const full = `${v.brand} ${v.model}`;
            if (!baseList.includes(full) && !baseList.includes(v.model)) baseList.push(full);
          });
        }
        const q = nameEl.value.trim().toLowerCase();
        const matches = q
          ? baseList.filter(it => it.toLowerCase().includes(q) && it.toLowerCase() !== q)
          : (showAll ? baseList : []);
        if (matches.length === 0) {
          ac.classList.add('hidden');
          ac.innerHTML = '';
          return;
        }
        ac.classList.remove('hidden');
        ac.innerHTML = matches.slice(0, 6).map(m => `
          <button type="button" data-ac-item="${esc(m)}" class="w-full text-left px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-600/15 hover:text-blue-400 flex items-center justify-between">
            <span>${esc(m)}</span>
            <span class="text-[10px] text-slate-400">Autofill</span>
          </button>
        `).join('');
        ac.querySelectorAll('[data-ac-item]').forEach(btn => {
          btn.onmousedown = (ev) => {
            ev.preventDefault();
            applyPickedName(btn.getAttribute('data-ac-item'));
          };
        });
      }

      document.querySelectorAll('[data-pick-name]').forEach(btn => {
        btn.onclick = () => applyPickedName(btn.getAttribute('data-pick-name'));
      });
      const edNameEl = document.getElementById('ed-name');
      edNameEl.addEventListener('focus', () => renderNameAutocomplete(true));
      edNameEl.addEventListener('blur', () => {
        setTimeout(() => {
          const ac = document.getElementById('ed-name-ac');
          if (ac) ac.classList.add('hidden');
        }, 150);
      });
      edNameEl.addEventListener('input', () => {
        renderNameAutocomplete(false);
        updateLogoSuggestion();
        updateVehicleQuickFill();
      });
      document.querySelectorAll('[data-f-val]').forEach(el => {
        el.addEventListener('input', updateLogoSuggestion);
      });

      document.getElementById('btn-pick-icon').onclick = () => {
        syncDraftFromDOM();
        openIconPickerModal(
          (newIcon) => { draftIcon = newIcon; renderEditor(); },
          { query: draftName, categoryId: draftCat, urlHint: draftFields.find(f => f.type === 'URL' && f.value)?.value || '' },
          () => renderEditor()
        );
      };

      document.getElementById('entry-edit-form').onsubmit = async (e) => {
        e.preventDefault();
        syncDraftFromDOM();
        const name = draftName.trim();
        if (!name) return;
        const categoryId = draftCat || null;
        const tags = draftTags.split(',').map(x => x.trim()).filter(Boolean);
        const description = draftDesc.trim();

        if (existing) {
          existing.history = existing.history || [];
          existing.history.push({
            date: nowISO(),
            snapshot: { name: existing.name, description: existing.description, categoryId: existing.categoryId, fields: JSON.parse(JSON.stringify(existing.fields)) }
          });
          existing.name = name;
          existing.categoryId = categoryId;
          existing.tags = tags;
          existing.description = description;
          existing.icon = draftIcon;
          existing.fields = draftFields;
          existing.attachments = draftAttachments;
          existing.updatedAt = nowISO();
        } else {
          AppState.vault.entries.push({
            id: uid(),
            profileId: AppState.activeProfileId,
            name, categoryId, tags, description,
            icon: draftIcon,
            fields: draftFields,
            attachments: draftAttachments,
            favorite: false, pinned: false, deletedAt: null,
            createdAt: nowISO(), updatedAt: nowISO(), accessedAt: nowISO(),
            history: []
          });
        }
        await saveVault();
        closeModal();
        showToast(existing ? 'Entry updated.' : 'Entry created.', 'success');
        render();
      };
    }
    renderEditor();
  }

  function openIconPickerModal(onSelect, ctx = {}, onCancel = null) {
    const emojis = ['🔐', '💳', '🏦', '🏛️', '📱', '📧', '🌐', '🪪', '💼', '🛒', '🎮', '📶', '🔑', '❤️', '⭐', '🛡️'];
    const searchPlaceholder = ctx.categoryId === 'cat_vehicles' ? 'e.g. Toyota Vios, Honda City' : 'e.g. BSN, Maybank, Grab';
    let pickerInternetFailed = false;
    openModal(`
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-bold">Choose Entry Icon</h2>
        <button type="button" id="pick-back-btn" class="text-xs text-slate-400 font-semibold">Back</button>
      </div>
      <div class="space-y-4">
        <div class="p-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-2">
          <p class="text-xs font-semibold text-slate-500">Logo Search or Device Gallery</p>
          <div class="flex gap-2">
            <input id="pick-logo-query" type="text" value="${esc(ctx.query || '')}" placeholder="${esc(searchPlaceholder)}"
              class="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs" />
            <button type="button" id="pick-find-net" class="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold transition">Find On Internet</button>
          </div>
          <p id="pick-net-msg" class="text-[11px] text-amber-500 hidden"></p>
          <label class="inline-block w-full text-center px-4 py-2.5 rounded-xl bg-emerald-600/15 text-emerald-500 hover:bg-emerald-600/25 text-xs font-semibold cursor-pointer">
            Manual (Pick from Gallery &amp; Crop)
            <input id="pick-img-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
          </label>
        </div>
        <div>
          <p class="text-xs font-semibold text-slate-500 mb-2">Predefined Apps</p>
          <div class="grid grid-cols-4 gap-2">
            ${PREDEFINED_APPS.map(a => `
              <button data-pick-app="${a.id}" class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900 hover:ring-2 ring-blue-500 flex flex-col items-center gap-1">
                <span class="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold" style="background:${a.bg};color:${a.fg}">${a.short}</span>
                <span class="text-[10px] truncate w-full text-center">${a.name}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div>
          <p class="text-xs font-semibold text-slate-500 mb-2">Built-in Icons</p>
          <div class="flex flex-wrap gap-2">
            ${Object.keys(SVG_ICONS).slice(0, 14).map(k => `
              <button data-pick-svg="${k}" class="p-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 hover:bg-blue-500/20">${iconSvg(k, 'w-5 h-5')}</button>
            `).join('')}
          </div>
        </div>
        <div>
          <p class="text-xs font-semibold text-slate-500 mb-2">Emoji</p>
          <div class="flex flex-wrap gap-1.5">
            ${emojis.map(em => `<button data-pick-emoji="${em}" class="w-9 h-9 rounded-xl bg-slate-100 dark:bg-surface-900 text-lg hover:bg-blue-500/20">${em}</button>`).join('')}
          </div>
        </div>
      </div>
    `);
    document.getElementById('pick-back-btn').onclick = () => { if (onCancel) onCancel(); else closeModal(); };
    document.querySelectorAll('[data-pick-app]').forEach(b => { b.onclick = () => onSelect({ type: 'app', value: b.dataset.pickApp }); });
    document.querySelectorAll('[data-pick-svg]').forEach(b => { b.onclick = () => onSelect({ type: 'svg', value: b.dataset.pickSvg }); });
    document.querySelectorAll('[data-pick-emoji]').forEach(b => { b.onclick = () => onSelect({ type: 'emoji', value: b.dataset.pickEmoji }); });

    const qInput = document.getElementById('pick-logo-query');
    const netBtn = document.getElementById('pick-find-net');
    const netMsg = document.getElementById('pick-net-msg');
    qInput.oninput = () => {
      if (pickerInternetFailed) {
        pickerInternetFailed = false;
        netBtn.disabled = false;
        netBtn.className = 'px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold transition';
        netBtn.textContent = 'Find On Internet';
        netMsg.classList.add('hidden');
      }
    };
    netBtn.onclick = async () => {
      if (pickerInternetFailed) return;
      const q = qInput.value.trim();
      if (!q && !ctx.urlHint) {
        const subject = ctx.categoryId === 'cat_vehicles' ? 'vehicle name' : 'bank or app name';
        return showToast(`Enter a ${subject} first.`, 'warn');
      }
      netBtn.disabled = true;
      netBtn.textContent = 'Searching...';
      try {
        const logoVal = await findLogoOnInternet(q, ctx.urlHint || '');
        showToast('Logo found!', 'success');
        onSelect({ type: 'image', value: logoVal });
      } catch {
        pickerInternetFailed = true;
        netBtn.disabled = true;
        netBtn.className = 'px-3 py-2 rounded-xl bg-slate-900 text-slate-500 border border-slate-800 opacity-50 cursor-not-allowed text-xs font-semibold';
        netBtn.textContent = 'Find On Internet';
        netMsg.textContent = 'Not found online — use Manual (Pick from Gallery & Crop).';
        netMsg.classList.remove('hidden');
      }
    };

    document.getElementById('pick-img-file').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      openImageCropperModal(f, 128, false, (croppedUrl) => {
        onSelect({ type: 'image', value: croppedUrl });
      }, () => openIconPickerModal(onSelect, ctx, onCancel));
    };
  }

  function openTemplatesManagerModal() {
    openModal(`
      <div class="flex justify-between items-center mb-3">
        <h2 class="text-lg font-bold">Entry Templates</h2>
        <button id="btn-new-tpl" class="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold">+ New</button>
      </div>
      <div class="space-y-2 max-h-80 overflow-y-auto">
        ${AppState.vault.templates.map(t => `
          <div class="p-3 rounded-xl bg-slate-100 dark:bg-surface-900 flex items-center justify-between">
            <div>
              <p class="font-semibold text-sm">${esc(t.name)}</p>
              <p class="text-xs text-slate-500">${t.fields.map(f => f.label).join(', ')}</p>
            </div>
            <div class="flex gap-1.5">
              <button data-dup-tpl="${esc(t.id)}" class="text-xs text-blue-500 font-medium">Dup</button>
              <button data-del-tpl="${esc(t.id)}" class="text-xs text-rose-500 font-medium">Del</button>
            </div>
          </div>
        `).join('')}
      </div>
      <button id="tpl-mgr-close" class="w-full mt-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Close</button>
    `);
    document.getElementById('tpl-mgr-close').onclick = closeModal;
    document.getElementById('btn-new-tpl').onclick = () => {
      const name = 'Custom Template ' + (AppState.vault.templates.length + 1);
      AppState.vault.templates.push({
        id: uid(), name, categoryId: 'cat_others', icon: { type: 'svg', value: 'key' },
        fields: [{ label: 'Title', type: 'Text', sensitive: false }, { label: 'Secret', type: 'Password', sensitive: true }]
      });
      saveVault();
      openTemplatesManagerModal();
    };
    document.querySelectorAll('[data-dup-tpl]').forEach(b => {
      b.onclick = async () => {
        const orig = AppState.vault.templates.find(x => x.id === b.dataset.dupTpl);
        if (orig) {
          const c = JSON.parse(JSON.stringify(orig));
          c.id = uid(); c.name += ' (Copy)';
          AppState.vault.templates.push(c);
          await saveVault();
          openTemplatesManagerModal();
        }
      };
    });
    document.querySelectorAll('[data-del-tpl]').forEach(b => {
      b.onclick = async () => {
        AppState.vault.templates = AppState.vault.templates.filter(x => x.id !== b.dataset.delTpl);
        await saveVault();
        openTemplatesManagerModal();
      };
    });
  }

  // =========================================================================
  // 15. PASSWORD GENERATOR MODAL (Section 11)
  // =========================================================================
  function openPasswordGeneratorModal(onUseCallback = null) {
    const opts = { length: 16, upper: true, lower: true, numbers: true, symbols: true, exclude: '' };
    let current = CryptoEngine.generatePassword(opts);

    openModal(`
      <h2 class="text-lg font-bold mb-3">Password Generator</h2>
      <div class="p-3.5 rounded-2xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 font-mono text-base break-all text-center mb-3" id="pg-output">${esc(current)}</div>
      <div class="space-y-3 text-sm">
        <div>
          <div class="flex justify-between text-xs font-semibold mb-1"><span>Length</span><span id="pg-len-val">${opts.length}</span></div>
          <input id="pg-len" type="range" min="8" max="64" value="${opts.length}" class="w-full" />
        </div>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <label class="flex items-center gap-2"><input id="pg-up" type="checkbox" checked /> Uppercase (A-Z)</label>
          <label class="flex items-center gap-2"><input id="pg-lo" type="checkbox" checked /> Lowercase (a-z)</label>
          <label class="flex items-center gap-2"><input id="pg-nu" type="checkbox" checked /> Numbers (0-9)</label>
          <label class="flex items-center gap-2"><input id="pg-sy" type="checkbox" checked /> Symbols (!@#)</label>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Exclude Characters</label>
          <input id="pg-ex" type="text" placeholder="e.g. O0l1" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
        </div>
      </div>
      <div class="flex gap-2 mt-4">
        <button id="pg-regen" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-semibold">Regenerate</button>
        <button id="pg-copy" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold">Copy</button>
        ${onUseCallback ? `<button id="pg-use" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Use Password</button>` : ''}
      </div>
    `);

    const regen = () => {
      opts.length = parseInt(document.getElementById('pg-len').value, 10);
      opts.upper = document.getElementById('pg-up').checked;
      opts.lower = document.getElementById('pg-lo').checked;
      opts.numbers = document.getElementById('pg-nu').checked;
      opts.symbols = document.getElementById('pg-sy').checked;
      opts.exclude = document.getElementById('pg-ex').value;
      document.getElementById('pg-len-val').textContent = opts.length;
      current = CryptoEngine.generatePassword(opts);
      document.getElementById('pg-output').textContent = current;
    };
    ['pg-len', 'pg-up', 'pg-lo', 'pg-nu', 'pg-sy', 'pg-ex'].forEach(id => {
      document.getElementById(id).oninput = regen;
    });
    document.getElementById('pg-regen').onclick = regen;
    document.getElementById('pg-copy').onclick = () => copySensitive(current, 'Generated password', true);
    if (onUseCallback) document.getElementById('pg-use').onclick = () => { closeModal(); onUseCallback(current); };
  }

  // =========================================================================
  // 16. GLOBAL SEARCH SCREEN (Section 9)
  // =========================================================================
  function renderGlobalSearchScreen() {
    const app = document.getElementById('app');
    const q = AppState.searchQuery.trim().toLowerCase();
    const results = q ? AppState.vault.entries.filter(e => {
      if (e.deletedAt) return false;
      const cat = AppState.vault.categories.find(c => c.id === e.categoryId)?.name || '';
      return (e.name || '').toLowerCase().includes(q) ||
             cat.toLowerCase().includes(q) ||
             (e.tags || []).some(t => t.toLowerCase().includes(q)) ||
             (e.fields || []).some(f => (f.label || '').toLowerCase().includes(q) || (f.value || '').toLowerCase().includes(q));
    }) : [];

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
        <button id="btn-gs-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <input id="gs-input" type="search" value="${esc(AppState.searchQuery)}" placeholder="Search across all unlocked profiles..." autofocus
          class="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
      </header>
      <main class="flex-1 p-4 space-y-3">
        ${!q ? `<p class="text-sm text-slate-500 text-center py-8">Type to search across all profiles, categories, tags, and fields.</p>` :
          results.length === 0 ? `<p class="text-sm text-slate-500 text-center py-8">No matching entries found.</p>` : `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700">
            ${results.map(e => {
              const prof = AppState.vault.profiles.find(p => p.id === e.profileId);
              const cat = AppState.vault.categories.find(c => c.id === e.categoryId);
              return `
                <div data-gs-open="${esc(e.id)}" class="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/30">
                  <div class="flex items-center gap-3 min-w-0">
                    ${renderEntryIcon(e.icon, 'w-10 h-10')}
                    <div class="min-w-0">
                      <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                      <p class="text-xs text-slate-500 truncate">${esc(cat?.name || 'Uncategorized')}</p>
                    </div>
                  </div>
                  <span class="text-xs px-2.5 py-1 rounded-full font-semibold text-white shrink-0" style="background:${esc(prof?.color || '#3b82f6')}">${esc(prof?.name || 'Unknown')}</span>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </main>
    `;

    document.getElementById('btn-gs-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.getElementById('gs-input').oninput = (e) => {
      AppState.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const el = document.getElementById('gs-input');
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    };
    document.querySelectorAll('[data-gs-open]').forEach(el => {
      el.onclick = () => {
        const entry = AppState.vault.entries.find(x => x.id === el.dataset.gsOpen);
        if (entry) {
          AppState.activeProfileId = entry.profileId;
          AppState.activeEntryId = entry.id;
          AppState.screen = 'entry_detail';
          render();
        }
      };
    });
  }

  // =========================================================================
  // 17. SETTINGS & GOOGLE DRIVE CLOUD BACKUP (Section 15 & 16)
  // =========================================================================
  function renderSettingsScreen() {
    const app = document.getElementById('app');
    const s = AppState.vault.settings;
    const backups = AppState.vault.backups || [];

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="btn-set-back" class="flex items-center gap-1.5 text-sm font-semibold">${iconSvg('back', 'w-5 h-5')} Back</button>
        <h1 class="font-bold text-base">Settings &amp; Cloud Backup</h1>
        <div class="w-12"></div>
      </header>

      <main class="flex-1 p-4 sm:p-6 max-w-2xl mx-auto w-full space-y-5">
        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-3">
          <h2 class="font-bold text-sm uppercase tracking-wider text-slate-400">Security &amp; Preferences</h2>
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium">Theme</span>
            <select id="set-theme" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
              <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark Mode (Android)</option>
              <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light Mode</option>
            </select>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium">Auto-Lock Inactivity</span>
            <select id="set-autolock" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
              ${[1, 5, 15, 30, 0].map(m => `<option value="${m}" ${s.autoLockMinutes === m ? 'selected' : ''}>${m === 0 ? 'Never' : m + ' min'}</option>`).join('')}
            </select>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium">Clipboard Auto-Clear</span>
            <select id="set-clip" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
              ${[15, 30, 60, 0].map(sec => `<option value="${sec}" ${s.clipboardClearSeconds === sec ? 'selected' : ''}>${sec === 0 ? 'Disabled' : sec + 's'}</option>`).join('')}
            </select>
          </div>
          ${AppState.meta?.devMode ? `
            <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
              <div>
                <p class="text-xs font-bold text-amber-400">Prototype DevMode Active</p>
                <p class="text-[11px] text-slate-400">Set a real Master Password to secure this vault.</p>
              </div>
              <button id="btn-exit-devmode" class="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold shrink-0">Set Password</button>
            </div>
          ` : `
            <div class="flex items-center justify-between">
              <span class="text-sm font-medium">Master Password</span>
              <button id="btn-exit-devmode" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-blue-500">Change Password</button>
            </div>
          `}
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium">Trash Auto-Cleanup</span>
            <select id="set-trash" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
              ${[7, 30, 90, 0].map(d => `<option value="${d}" ${s.trashAutoCleanDays === d ? 'selected' : ''}>${d === 0 ? 'Never' : d + ' days'}</option>`).join('')}
            </select>
          </div>
        </section>

        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-2">
          <h2 class="font-bold text-sm uppercase tracking-wider text-slate-400">Dashboard Widgets</h2>
          <div class="grid grid-cols-2 gap-2 text-xs">
            ${[
              ['totalEntries', 'Total Entries'],
              ['totalCategories', 'Total Categories'],
              ['favorites', 'Favorites'],
              ['lastBackup', 'Last Backup']
            ].map(([k, lbl]) => `
              <label class="flex items-center gap-2"><input type="checkbox" data-widget="${k}" ${s.dashboardWidgets?.[k] ? 'checked' : ''} /> ${lbl}</label>
            `).join('')}
          </div>
        </section>

        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="text-blue-500">${iconSvg('cloud', 'w-5 h-5')}</span>
              <h2 class="font-bold text-sm uppercase tracking-wider text-slate-400">Google Drive Encrypted Backup</h2>
            </div>
            <span class="text-[11px] px-2 py-0.5 rounded-full ${s.driveConnectedEmail ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'}">
              ${s.driveConnectedEmail ? 'Connected' : 'Not Connected'}
            </span>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Uses OAuth 2.0 <code class="px-1 bg-slate-100 dark:bg-slate-900 rounded">drive.file</code> scope (user-visible encrypted <code class="px-1 bg-slate-100 dark:bg-slate-900 rounded">.VAULT</code> files only, encrypted locally with AES-256-GCM before upload).
          </p>
          <div class="flex gap-2">
            <input id="set-drive-cid" type="text" value="${esc(s.driveClientId || '')}" placeholder="Google OAuth Client ID (for live Drive sync)"
              class="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
            <button id="btn-drive-connect" class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              ${s.driveConnectedEmail ? 'Change' : 'Connect'}
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label class="block text-slate-500 mb-1">Auto-Backup Schedule</label>
              <select id="set-bkp-freq" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
                ${['manual', 'daily', 'weekly', 'monthly'].map(f => `<option value="${f}" ${s.autoBackupFrequency === f ? 'selected' : ''}>${f.toUpperCase()}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-slate-500 mb-1">Retention Limit</label>
              <select id="set-bkp-ret" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
                ${[5, 10, 20].map(n => `<option value="${n}" ${s.backupRetention === n ? 'selected' : ''}>Keep latest ${n}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="flex flex-wrap gap-2 pt-1">
            <button id="btn-create-bkp" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Create Encrypted Backup Now</button>
            <button id="btn-restore-bkp" class="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-semibold">Restore from .VAULT</button>
          </div>
          ${backups.length ? `
            <div class="pt-2 border-t border-slate-100 dark:border-slate-700 space-y-2">
              <p class="text-xs font-semibold text-slate-500">Backup History (${backups.length})</p>
              ${backups.map(b => `
                <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-surface-900 flex items-center justify-between text-xs">
                  <div>
                    <p class="font-semibold">${esc(b.filename)}</p>
                    <p class="text-slate-500">${new Date(b.createdAt).toLocaleString()} • ${(b.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <button data-dl-bkp="${esc(b.id)}" class="text-blue-500 font-semibold">Download</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </section>
      </main>
    `;

    document.getElementById('btn-set-back').onclick = () => {
      AppState.screen = AppState.activeProfileId ? 'vault' : 'home';
      render();
    };
    const exitDevBtn = document.getElementById('btn-exit-devmode');
    if (exitDevBtn) exitDevBtn.onclick = () => {
      openModal(`
        <h2 class="text-lg font-bold mb-2">Set Master Password</h2>
        <p class="text-xs text-slate-500 mb-4">This disables DevMode and re-encrypts your vault with your new Master Password.</p>
        <form id="exit-dev-form" class="space-y-3">
          <input id="edev-pw" type="password" required minlength="8" placeholder="New Master Password (min 8 chars)" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
          <input id="edev-pw2" type="password" required minlength="8" placeholder="Confirm Master Password" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
          <div class="flex gap-2">
            <button type="button" id="edev-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm">Cancel</button>
            <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Encrypt Vault</button>
          </div>
        </form>
      `);
      document.getElementById('edev-cancel').onclick = closeModal;
      document.getElementById('exit-dev-form').onsubmit = async (ev) => {
        ev.preventDefault();
        const pw = document.getElementById('edev-pw').value;
        const pw2 = document.getElementById('edev-pw2').value;
        if (pw !== pw2) return showToast('Passwords do not match', 'error');
        const salt = CryptoEngine.randomBytes(16);
        const key = await CryptoEngine.deriveKey(pw, salt);
        AppState.meta = {
          salt: CryptoEngine.toBase64(salt),
          verifier: await CryptoEngine.hashVerifier(pw, salt),
          devMode: false,
          failedAttempts: 0,
          lockoutUntil: 0
        };
        AppState.masterKey = key;
        await saveMeta();
        await saveVault();
        closeModal();
        showToast('DevMode disabled — Vault encrypted with your Master Password!', 'success');
        render();
      };
    };
    document.getElementById('set-theme').onchange = async (e) => { s.theme = e.target.value; applyTheme(); await saveVault(); };

    document.getElementById('set-autolock').onchange = async (e) => { s.autoLockMinutes = parseInt(e.target.value, 10); resetAutoLock(); await saveVault(); };
    document.getElementById('set-clip').onchange = async (e) => { s.clipboardClearSeconds = parseInt(e.target.value, 10); await saveVault(); };
    document.getElementById('set-trash').onchange = async (e) => { s.trashAutoCleanDays = parseInt(e.target.value, 10); await saveVault(); };
    document.getElementById('set-bkp-freq').onchange = async (e) => { s.autoBackupFrequency = e.target.value; await saveVault(); };
    document.getElementById('set-bkp-ret').onchange = async (e) => { s.backupRetention = parseInt(e.target.value, 10); await saveVault(); };
    document.querySelectorAll('[data-widget]').forEach(cb => {
      cb.onchange = async () => { s.dashboardWidgets[cb.dataset.widget] = cb.checked; await saveVault(); };
    });

    document.getElementById('btn-drive-connect').onclick = async () => {
      const cid = document.getElementById('set-drive-cid').value.trim();
      s.driveClientId = cid;
      if (!cid) {
        showToast('Enter a valid Google OAuth Client ID to launch OAuth flow, or use local .VAULT backups.', 'warn');
        await saveVault();
        return;
      }
      const redirect = window.location.origin + window.location.pathname;
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(cid)}&redirect_uri=${encodeURIComponent(redirect)}&response_type=token&scope=${encodeURIComponent('https://www.googleapis.com/auth/drive.file')}`;
      window.open(authUrl, '_blank', 'width=500,height=600');
      await saveVault();
    };

    document.getElementById('btn-create-bkp').onclick = () => openCreateEncryptedBackupModal();
    document.getElementById('btn-restore-bkp').onclick = () => openRestoreBackupModal(false);
    document.querySelectorAll('[data-dl-bkp]').forEach(btn => {
      btn.onclick = () => {
        const b = backups.find(x => x.id === btn.dataset.dlBkp);
        if (b) downloadTextFile(b.filename, b.payloadStr, 'application/octet-stream');
      };
    });
  }

  function downloadTextFile(filename, content, mime = 'application/json') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function openCreateEncryptedBackupModal() {
    openModal(`
      <h2 class="text-lg font-bold mb-2">Create Encrypted .VAULT Backup</h2>
      <p class="text-xs text-slate-500 mb-4">Protected with AES-256-GCM. Never use your Google account password.</p>
      <form id="bkp-pw-form" class="space-y-3">
        <input id="bkp-pw" type="password" required minlength="8" placeholder="Backup Encryption Password (min 8 chars)"
          class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        <div class="flex gap-2">
          <button type="button" id="bkp-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">Encrypt &amp; Save</button>
        </div>
      </form>
    `);
    document.getElementById('bkp-cancel').onclick = closeModal;
    document.getElementById('bkp-pw-form').onsubmit = async (e) => {
      e.preventDefault();
      const pw = document.getElementById('bkp-pw').value;
      const salt = CryptoEngine.randomBytes(16);
      const key = await CryptoEngine.deriveKey(pw, salt);
      const enc = await CryptoEngine.encryptJSON({ format: 'PERSONALVAULT_V1', exportedAt: nowISO(), vault: AppState.vault }, key);
      const envelope = JSON.stringify({ magic: 'PV_VAULT_V1', salt: CryptoEngine.toBase64(salt), iterations: CryptoEngine.PBKDF2_ITERATIONS, enc });
      const filename = `Vaultora_${new Date().toISOString().slice(0, 10)}.vault`;

      AppState.vault.backups = AppState.vault.backups || [];
      AppState.vault.backups.unshift({ id: uid(), filename, createdAt: nowISO(), size: envelope.length, payloadStr: envelope });
      const ret = AppState.vault.settings.backupRetention || 10;
      if (AppState.vault.backups.length > ret) AppState.vault.backups = AppState.vault.backups.slice(0, ret);
      AppState.vault.settings.lastBackupAt = nowISO();
      await saveVault();
      downloadTextFile(filename, envelope, 'application/octet-stream');
      closeModal();
      showToast('Encrypted .VAULT backup created & downloaded.', 'success');
      render();
    };
  }

  function openRestoreBackupModal(isInitialSetup) {
    openModal(`
      <h2 class="text-lg font-bold mb-2">Restore Encrypted .VAULT Backup</h2>
      <p class="text-xs text-slate-500 mb-4">Select a <code class="px-1 bg-slate-100 dark:bg-slate-900 rounded">.vault</code> file and enter its backup password.</p>
      <form id="restore-form" class="space-y-3">
        <input id="res-file" type="file" accept=".vault,.json" required class="w-full text-xs" />
        <input id="res-pw" type="password" required placeholder="Backup Encryption Password"
          class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        ${!isInitialSetup && AppState.unlocked ? `
          <div class="text-xs space-y-1">
            <label class="flex items-center gap-2"><input type="radio" name="res-mode" value="merge" checked /> Merge with existing vault (safe)</label>
            <label class="flex items-center gap-2 text-rose-500"><input type="radio" name="res-mode" value="replace" /> Replace entire vault (overwrites current data)</label>
          </div>
        ` : ''}
        <div class="flex gap-2">
          <button type="button" id="res-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Decrypt &amp; Restore</button>
        </div>
      </form>
    `);
    document.getElementById('res-cancel').onclick = closeModal;
    document.getElementById('restore-form').onsubmit = async (e) => {
      e.preventDefault();
      const file = document.getElementById('res-file').files[0];
      const pw = document.getElementById('res-pw').value;
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed.magic !== 'PV_VAULT_V1' || !parsed.salt || !parsed.enc) throw new Error('Invalid or corrupted .VAULT file');
        const salt = CryptoEngine.fromBase64(parsed.salt);
        const key = await CryptoEngine.deriveKey(pw, salt, parsed.iterations || CryptoEngine.PBKDF2_ITERATIONS);
        const dec = await CryptoEngine.decryptJSON(parsed.enc, key);
        if (!dec.vault || !Array.isArray(dec.vault.profiles)) throw new Error('Invalid vault structure');

        if (isInitialSetup || !AppState.unlocked) {
          const newSalt = CryptoEngine.randomBytes(16);
          AppState.meta = {
            salt: CryptoEngine.toBase64(newSalt),
            verifier: await CryptoEngine.hashVerifier(pw, newSalt),
            pinVerifier: null,
            failedAttempts: 0,
            lockoutUntil: 0
          };
          AppState.masterKey = await CryptoEngine.deriveKey(pw, newSalt);
          AppState.vault = dec.vault;
          AppState.unlocked = true;
          await saveMeta();
          await saveVault();
        } else {
          const mode = document.querySelector('input[name="res-mode"]:checked')?.value || 'merge';
          if (mode === 'replace') {
            AppState.vault = dec.vault;
          } else {
            const pIds = new Set(AppState.vault.profiles.map(p => p.id));
            dec.vault.profiles.forEach(p => { if (!pIds.has(p.id)) AppState.vault.profiles.push(p); });
            const eIds = new Set(AppState.vault.entries.map(x => x.id));
            dec.vault.entries.forEach(x => { if (!eIds.has(x.id)) AppState.vault.entries.push(x); });
          }
          await saveVault();
        }
        closeModal();
        showToast('Vault restored successfully!', 'success');
        AppState.screen = 'home';
        render();
      } catch {
        showToast('Decryption failed: wrong password or tampered backup.', 'error');
      }
    };
  }

  // =========================================================================
  // 18. IMPORT & EXPORT SCREEN (Section 17)
  // =========================================================================
  function renderImportExportScreen() {
    const app = document.getElementById('app');
    const profiles = AppState.vault.profiles;

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="btn-ie-back" class="flex items-center gap-1.5 text-sm font-semibold">${iconSvg('back', 'w-5 h-5')} Back</button>
        <h1 class="font-bold text-base">Import &amp; Export</h1>
        <div class="w-12"></div>
      </header>

      <main class="flex-1 p-4 sm:p-6 max-w-2xl mx-auto w-full space-y-5">
        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-3">
          <h2 class="font-bold text-sm uppercase tracking-wider text-slate-400">Export Data</h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <label class="block text-slate-500 mb-1">Scope</label>
              <select id="exp-scope" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
                <option value="all">Everything (All Profiles)</option>
                <option value="favorites">Favorites Only</option>
                ${profiles.map(p => `<option value="prof:${esc(p.id)}">Profile: ${esc(p.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-slate-500 mb-1">Format</label>
              <select id="exp-fmt" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
                <option value="vault">Encrypted .VAULT (Recommended)</option>
                <option value="json_enc">Encrypted JSON</option>
                <option value="json_plain">Unencrypted JSON (Warning)</option>
                <option value="csv">CSV Spreadsheet (Unencrypted Warning)</option>
              </select>
            </div>
          </div>
          <button id="btn-run-export" class="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Export Selected Data</button>
        </section>

        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-3">
          <h2 class="font-bold text-sm uppercase tracking-wider text-slate-400">Import (.VAULT, JSON, CSV)</h2>
          <input id="imp-file" type="file" accept=".vault,.json,.csv" class="w-full text-xs" />
          <div id="imp-preview-box"></div>
        </section>
      </main>
    `;

    document.getElementById('btn-ie-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.getElementById('btn-run-export').onclick = () => {
      const scope = document.getElementById('exp-scope').value;
      const fmt = document.getElementById('exp-fmt').value;

      let entries = AppState.vault.entries.filter(e => !e.deletedAt);
      let profs = AppState.vault.profiles;
      if (scope === 'favorites') entries = entries.filter(e => e.favorite);
      else if (scope.startsWith('prof:')) {
        const pid = scope.slice(5);
        entries = entries.filter(e => e.profileId === pid);
        profs = profs.filter(p => p.id === pid);
      }

      if (fmt === 'vault' || fmt === 'json_enc') return openCreateEncryptedBackupModal();

      if (fmt === 'csv') {
        openModal(`
          <h2 class="text-lg font-bold text-amber-500 mb-2">Unencrypted CSV Warning</h2>
          <p class="text-sm text-slate-500 mb-4">CSV files are NOT encrypted. Anyone who reads the file can see your passwords and PINs in plaintext. Continue?</p>
          <div class="flex gap-2">
            <button id="csv-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm">Cancel</button>
            <button id="confirm-csv" class="flex-1 py-2.5 rounded-xl bg-amber-600 text-white text-sm font-semibold">Download CSV</button>
          </div>
        `);
        document.getElementById('csv-cancel').onclick = closeModal;
        document.getElementById('confirm-csv').onclick = () => {
          const rows = [['User', 'Entry Name', 'Category', 'Username', 'Email', 'Password', 'Website', 'Custom Fields', 'Notes']];
          const csvEsc = v => `"${String(v || '').replace(/"/g, '""')}"`;
          entries.forEach(e => {
            const u = profs.find(p => p.id === e.profileId)?.name || '';
            const c = AppState.vault.categories.find(x => x.id === e.categoryId)?.name || '';
            const findF = lbl => e.fields.find(f => f.label.toLowerCase().includes(lbl))?.value || '';
            const custom = e.fields.map(f => `${f.label}: ${f.value}`).join(' | ');
            rows.push([u, e.name, c, findF('user'), findF('email'), findF('pass'), findF('web') || findF('url'), custom, findF('note')]);
          });
          downloadTextFile('Vaultora_Export.csv', rows.map(r => r.map(csvEsc).join(',')).join('\n'), 'text/csv');
          closeModal();
          showToast('CSV exported.', 'warn');
        };
        return;
      }

      if (fmt === 'json_plain') {
        openModal(`
          <h2 class="text-lg font-bold text-amber-500 mb-2">Unencrypted JSON Warning</h2>
          <p class="text-sm text-slate-500 mb-4">This JSON file will contain plaintext passwords. Continue?</p>
          <div class="flex gap-2">
            <button id="jp-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm">Cancel</button>
            <button id="confirm-jplain" class="flex-1 py-2.5 rounded-xl bg-amber-600 text-white text-sm font-semibold">Download JSON</button>
          </div>
        `);
        document.getElementById('jp-cancel').onclick = closeModal;
        document.getElementById('confirm-jplain').onclick = () => {
          downloadTextFile('Vaultora_Plain.json', JSON.stringify({ profiles: profs, entries }, null, 2), 'application/json');
          closeModal();
        };
      }
    };

    document.getElementById('imp-file').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const box = document.getElementById('imp-preview-box');
      if (f.name.endsWith('.vault')) return openRestoreBackupModal(false);

      const text = await f.text();
      let parsedEntries = [];
      let parsedProfiles = [];
      let unsupported = 0;

      if (f.name.endsWith('.json')) {
        try {
          const j = JSON.parse(text);
          if (j.magic === 'PV_VAULT_V1') return openRestoreBackupModal(false);
          parsedProfiles = j.profiles || [];
          parsedEntries = j.entries || [];
        } catch { return showToast('Invalid JSON file', 'error'); }
      } else if (f.name.endsWith('.csv')) {
        const parseCsvLine = (line) => {
          const res = []; let cur = '', inQ = false;
          for (let j = 0; j < line.length; j++) {
            const ch = line[j];
            if (inQ) {
              if (ch === '"' && line[j + 1] === '"') { cur += '"'; j++; }
              else if (ch === '"') inQ = false;
              else cur += ch;
            } else {
              if (ch === '"') inQ = true;
              else if (ch === ',') { res.push(cur); cur = ''; }
              else cur += ch;
            }
          }
          res.push(cur);
          return res;
        };
        const lines = text.split(/\r?\n/).filter(Boolean);
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          if (!cols[1]) { unsupported++; continue; }
          parsedEntries.push({
            id: uid(),
            profileId: AppState.vault.profiles[0]?.id || '',
            name: cols[1],
            categoryId: 'cat_others',
            icon: { type: 'svg', value: 'lock' },
            fields: [
              { id: uid(), label: 'Username', type: 'Text', value: cols[3] || '', sensitive: false },
              { id: uid(), label: 'Email', type: 'Email', value: cols[4] || '', sensitive: false },
              { id: uid(), label: 'Password', type: 'Password', value: cols[5] || '', sensitive: true },
              { id: uid(), label: 'Website', type: 'URL', value: cols[6] || '', sensitive: false }
            ],
            tags: [], favorite: false, pinned: false, deletedAt: null,
            createdAt: nowISO(), updatedAt: nowISO(), accessedAt: nowISO(), history: []
          });
        }
      }

      const existingNames = new Set(AppState.vault.entries.map(x => x.name.toLowerCase()));
      const dupCount = parsedEntries.filter(x => existingNames.has((x.name || '').toLowerCase())).length;

      box.innerHTML = `
        <div class="p-3.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
          <p class="font-bold text-sm">Import Preview</p>
          <p>Profiles found: <strong>${parsedProfiles.length}</strong></p>
          <p>Entries found: <strong>${parsedEntries.length}</strong></p>
          <p>Potential duplicates: <strong>${dupCount}</strong></p>
          <p>Unsupported / skipped rows: <strong>${unsupported}</strong></p>
          <button id="btn-commit-imp" class="w-full py-2 rounded-xl bg-emerald-600 text-white font-semibold mt-2">Confirm &amp; Import</button>
        </div>
      `;
      document.getElementById('btn-commit-imp').onclick = async () => {
        if (parsedProfiles.length) {
          const pids = new Set(AppState.vault.profiles.map(p => p.id));
          parsedProfiles.forEach(p => { if (!pids.has(p.id)) AppState.vault.profiles.push(p); });
        }
        if (AppState.vault.profiles.length === 0) {
          AppState.vault.profiles.push({ id: uid(), name: 'Imported Profile', description: '', color: '#3b82f6', avatar: '', pinHash: '', archived: false, order: 0, createdAt: nowISO() });
        }
        const fallbackPid = AppState.vault.profiles[0].id;
        parsedEntries.forEach(en => {
          en.id = uid();
          if (!AppState.vault.profiles.some(p => p.id === en.profileId)) en.profileId = fallbackPid;
          AppState.vault.entries.push(en);
        });
        await saveVault();
        showToast(`Imported ${parsedEntries.length} entries.`, 'success');
        AppState.screen = 'home';
        render();
      };
    };
  }

  // =========================================================================
  // 19. MAIN RENDER DISPATCHER & BOOTSTRAP
  // =========================================================================
  function renderBottomNavBar(activeTab = 'home') {
    const alertsCount = getExpiryAlerts(AppState.vault.entries.filter(e => !e.deletedAt)).length;
    return `
      <nav class="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-surface-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 py-1.5">
        <div class="max-w-lg mx-auto flex items-center justify-around">
          <button data-bnav="home" class="flex flex-col items-center gap-0.5 px-3 py-1 ${activeTab === 'home' ? 'text-emerald-500' : 'text-slate-400'}">
            ${iconSvg('user', 'w-5 h-5')}<span class="text-[10px] font-semibold">Home</span>
          </button>
          <button data-bnav="search" class="flex flex-col items-center gap-0.5 px-3 py-1 ${activeTab === 'search' ? 'text-emerald-500' : 'text-slate-400'}">
            ${iconSvg('search', 'w-5 h-5')}<span class="text-[10px] font-semibold">Search</span>
          </button>
          <button data-bnav="add" class="-mt-5 w-12 h-12 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 shadow-lg shadow-emerald-500/30 flex items-center justify-center border-4 border-slate-50 dark:border-surface-950 transition">
            ${iconSvg('plus', 'w-6 h-6')}
          </button>
          <button data-bnav="notifications" class="relative flex flex-col items-center gap-0.5 px-3 py-1 ${activeTab === 'notifications' ? 'text-emerald-500' : 'text-slate-400'}">
            ${iconSvg('bell', 'w-5 h-5')}
            ${alertsCount ? `<span class="absolute top-0.5 right-3 w-2 h-2 rounded-full bg-amber-500"></span>` : ''}
            <span class="text-[10px] font-semibold">Alerts</span>
          </button>
          <button data-bnav="settings" class="flex flex-col items-center gap-0.5 px-3 py-1 ${activeTab === 'settings' ? 'text-emerald-500' : 'text-slate-400'}">
            ${iconSvg('settings', 'w-5 h-5')}<span class="text-[10px] font-semibold">Settings</span>
          </button>
        </div>
      </nav>
    `;
  }

  function bindBottomNavBar() {
    document.querySelectorAll('[data-bnav]').forEach(btn => {
      btn.onclick = () => {
        const t = btn.getAttribute('data-bnav');
        if (t === 'home') { AppState.screen = 'home'; AppState.activeProfileId = null; render(); }
        else if (t === 'search') { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); }
        else if (t === 'notifications') { AppState.screen = 'notifications'; render(); }
        else if (t === 'settings') { AppState.screen = 'settings'; render(); }
        else if (t === 'add') {
          const activeProfs = AppState.vault.profiles.filter(p => !p.archived);
          if (AppState.activeProfileId) {
            openAddEntryMenu();
          } else if (activeProfs.length === 1) {
            AppState.activeProfileId = activeProfs[0].id;
            openAddEntryMenu();
          } else if (activeProfs.length > 1) {
            openModal(`
              <h2 class="text-lg font-bold mb-2">Quick Add</h2>
              <button id="pick-add-shop" class="w-full mb-3 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/25 flex items-center gap-3 text-left transition">
                <span class="w-9 h-9 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center">${iconSvg('cart', 'w-5 h-5')}</span>
                <div class="min-w-0 flex-1">
                  <p class="font-bold text-sm text-emerald-500 dark:text-emerald-300">Add to Shopping List</p>
                  <p class="text-[11px] text-slate-400">Item &amp; price that adds up</p>
                </div>
              </button>
              <p class="text-xs text-slate-500 mb-2">Or choose a space for a new vault record:</p>
              <div class="space-y-2 max-h-72 overflow-y-auto">
                ${activeProfs.map(p => `
                  <button data-pick-add-prof="${esc(p.id)}" class="w-full p-3 rounded-xl bg-slate-100 dark:bg-surface-900 hover:bg-indigo-500/15 flex items-center gap-3 text-left">
                    ${renderProfileAvatar(p, 'w-9 h-9', 'rounded-full')}
                    <div class="min-w-0 flex-1">
                      <p class="font-semibold text-sm truncate">${esc(p.name)}</p>
                      <p class="text-[11px] text-slate-400 truncate">${esc(p.description || p.spaceType || 'Profile')}</p>
                    </div>
                  </button>
                `).join('')}
              </div>
              <button id="pick-add-prof-cancel" class="w-full mt-3 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-medium">Cancel</button>
            `);
            document.getElementById('pick-add-shop').onclick = () => { closeModal(); AppState.screen = 'shopping_view'; render(); setTimeout(() => document.getElementById('shop-name')?.focus(), 50); };
            document.getElementById('pick-add-prof-cancel').onclick = closeModal;
            document.querySelectorAll('[data-pick-add-prof]').forEach(b => {
              b.onclick = () => {
                AppState.activeProfileId = b.getAttribute('data-pick-add-prof');
                openAddEntryMenu();
              };
            });
          } else {
            openProfileModal(null);
          }
        }
      };
    });
  }

  function renderLadangScreen() {
    const app = document.getElementById('app');
    const ladangList = AppState.vault.profiles.filter(p => !p.archived && p.spaceType === 'ladang');
    const profile = AppState.vault.profiles.find(p => p.id === AppState.activeProfileId) || ladangList[0];
    if (!profile) { AppState.screen = 'home'; return renderHomeScreen(); }
    AppState.activeProfileId = profile.id;

    const entries = getProfileEntries(profile.id, false);
    const checklistEntries = entries.filter(e => (e.fields || []).some(f => f.type === 'Checklist'));
    const recordEntries = entries;

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="lad-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base flex items-center justify-center gap-1.5"><span>${esc(profile.iconEmoji || '🌴')}</span> ${esc(profile.name)}</h1>
          <p class="text-[11px] text-slate-500">${esc(profile.description || 'Plantation Records')}</p>
          ${ladangList.length > 1 ? `<div class="flex justify-center gap-1 mt-1">${ladangList.map(lp => `<button data-switch-lad="${esc(lp.id)}" class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${lp.id === profile.id ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}">${esc(lp.name)}</button>`).join('')}</div>` : ''}
        </div>
        <button id="lad-add-btn" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">+ Record</button>
      </header>

      <main class="flex-1 p-4 space-y-5 max-w-lg mx-auto w-full pb-24">
        <!-- Cover & Farm KPIs -->
        <div class="rounded-3xl overflow-hidden bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 shadow-xl">
          <div class="relative h-40 overflow-hidden">
            ${profile.avatar ? `<img src="${esc(profile.avatar)}" class="w-full h-full object-cover" />` : renderPlaceholderArt('ladang', profile.name)}
            <button id="lad-edit-cover" class="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-black/65 text-white text-xs font-semibold backdrop-blur flex items-center gap-1">
              ${iconSvg('edit', 'w-3.5 h-3.5')} Edit
            </button>
          </div>
          <div class="px-3.5 pt-3 flex items-center justify-between text-xs">
            <span class="text-slate-400 font-medium">Primary Crop</span>
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">${esc(profile.farmStats?.crop || 'Oil Palm / Cocoa / Rubber')}</span>
          </div>
          <div class="p-3.5 grid grid-cols-3 gap-2 text-center">
            <div class="p-2.5 rounded-2xl bg-slate-100 dark:bg-surface-900">
              <p class="text-[11px] text-slate-400">Area</p>
              <p class="font-bold text-sm text-emerald-400 mt-0.5">${esc(profile.farmStats?.area || '3 Acres')}</p>
            </div>
            <div class="p-2.5 rounded-2xl bg-slate-100 dark:bg-surface-900">
              <p class="text-[11px] text-slate-400">Trees</p>
              <p class="font-bold text-sm text-emerald-400 mt-0.5">${esc(profile.farmStats?.trees || '150')}</p>
            </div>
            <div class="p-2.5 rounded-2xl bg-slate-100 dark:bg-surface-900">
              <p class="text-[11px] text-slate-400">Crop Age</p>
              <p class="font-bold text-sm text-amber-400 mt-0.5">${esc(profile.farmStats?.age || '1 Year')}</p>
            </div>
          </div>
        </div>

        <!-- Records -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="font-bold text-sm">Records (${recordEntries.length})</h2>
            <button id="lad-edit-kpis" class="text-xs font-semibold text-emerald-400">Edit Farm Info</button>
          </div>
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
            ${recordEntries.length === 0 ? `<p class="p-5 text-center text-xs text-slate-500">No farm records yet.</p>` : recordEntries.map(e => {
              const priceF = (e.fields || []).find(f => f.label.toLowerCase().includes('price'));
              const dateF = (e.fields || []).find(f => f.type === 'Date');
              const thumb = e.attachments?.[0]?.dataUrl;
              return `
                <div data-lad-open="${esc(e.id)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-700/30">
                  <div class="flex items-center gap-3 min-w-0">
                    ${renderEntryIcon(e.icon, 'w-10 h-10')}
                    <div class="min-w-0">
                      <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                      <p class="text-xs text-slate-500 truncate">${dateF?.value || ''} ${priceF?.value ? `• RM${esc(priceF.value)}` : ''}</p>
                    </div>
                  </div>
                  ${thumb ? `<img src="${esc(thumb)}" class="w-10 h-10 rounded-lg object-cover border border-slate-700 shrink-0" />` : `<span class="text-slate-400">›</span>`}
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <!-- Checklists -->
        ${checklistEntries.length ? `
          <section class="space-y-2.5">
            <h2 class="font-bold text-sm">Checklists</h2>
            ${checklistEntries.map(e => {
              const chkF = e.fields.find(f => f.type === 'Checklist');
              let items = [];
              try { items = JSON.parse(chkF.value || '[]'); } catch {}
              const done = items.filter(x => x.done).length;
              const pct = items.length ? Math.round((done / items.length) * 100) : 0;
              return `
                <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-2.5">
                  <div class="flex items-center justify-between text-xs font-semibold">
                    <span>${esc(chkF.label || e.name)}</span>
                    <span class="text-emerald-400">${done} / ${items.length}</span>
                  </div>
                  <div class="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div class="h-full bg-emerald-500 transition-all" style="width:${pct}%"></div>
                  </div>
                  <div class="space-y-1.5 pt-1">
                    ${items.map((it, idx) => `
                      <label class="flex items-center gap-2.5 text-xs cursor-pointer">
                        <input type="checkbox" data-lad-chk="${esc(e.id)}|${esc(chkF.id)}|${idx}" ${it.done ? 'checked' : ''} class="w-4 h-4 accent-emerald-500" />
                        <span class="${it.done ? 'line-through text-slate-400' : ''}">${esc(it.text)}</span>
                      </label>
                    `).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </section>
        ` : ''}
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('lad-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.querySelectorAll('[data-switch-lad]').forEach(b => {
      b.onclick = () => { AppState.activeProfileId = b.getAttribute('data-switch-lad'); render(); };
    });
    document.getElementById('lad-add-btn').onclick = () => openEntryEditorModal(null, 'tpl_ladang');
    document.getElementById('lad-edit-cover').onclick = () => openProfileModal(profile.id);
    document.getElementById('lad-edit-kpis').onclick = () => {
      openModal(`
        <h2 class="text-lg font-bold mb-3">Edit Farm Details</h2>
        <form id="kpi-form" class="space-y-3">
          <div><label class="block text-xs text-slate-400 mb-1">Primary Crop (e.g. Oil Palm, Rubber, Cocoa Beans)</label><input id="kpi-crop" value="${esc(profile.farmStats?.crop || 'Oil Palm')}" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-700" /></div>
          <div><label class="block text-xs text-slate-400 mb-1">Area</label><input id="kpi-area" value="${esc(profile.farmStats?.area || '3 Acres')}" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-700" /></div>
          <div><label class="block text-xs text-slate-400 mb-1">Trees / Plots</label><input id="kpi-trees" value="${esc(profile.farmStats?.trees || '150')}" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-700" /></div>
          <div><label class="block text-xs text-slate-400 mb-1">Crop Age</label><input id="kpi-age" value="${esc(profile.farmStats?.age || '4 Years')}" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-700" /></div>
          <div class="flex gap-2 pt-2">
            <button type="button" id="kpi-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-700 text-sm">Cancel</button>
            <button type="submit" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">Save</button>
          </div>
        </form>
      `);
      document.getElementById('kpi-cancel').onclick = closeModal;
      document.getElementById('kpi-form').onsubmit = async (ev) => {
        ev.preventDefault();
        profile.farmStats = {
          crop: document.getElementById('kpi-crop').value.trim(),
          area: document.getElementById('kpi-area').value.trim(),
          trees: document.getElementById('kpi-trees').value.trim(),
          age: document.getElementById('kpi-age').value.trim()
        };
        await saveVault();
        closeModal();
        render();
      };
    };
    document.querySelectorAll('[data-lad-open]').forEach(el => {
      el.onclick = () => { AppState.activeEntryId = el.getAttribute('data-lad-open'); AppState.screen = 'entry_detail'; render(); };
    });
    document.querySelectorAll('[data-lad-chk]').forEach(cb => {
      cb.onchange = async () => {
        const [eid, fid, idxStr] = cb.getAttribute('data-lad-chk').split('|');
        const ent = AppState.vault.entries.find(x => x.id === eid);
        const f = ent?.fields?.find(x => x.id === fid);
        if (!f) return;
        let items = [];
        try { items = JSON.parse(f.value || '[]'); } catch {}
        if (items[parseInt(idxStr, 10)]) items[parseInt(idxStr, 10)].done = cb.checked;
        f.value = JSON.stringify(items);
        await saveVault();
        render();
      };
    });
  }

  function parseAssetWeightGrams(entry) {
    const wtField = (entry.fields || []).find(f => f.label.toLowerCase().includes('purity') || f.label.toLowerCase().includes('weight'));
    const txt = (wtField?.value || entry.description || '').toLowerCase();
    const gMatch = txt.match(/([0-9]+(?:\.[0-9]+)?)\s*g\b/);
    if (gMatch) return parseFloat(gMatch[1]) || 0;
    const ozMatch = txt.match(/([0-9]+(?:\.[0-9]+)?)\s*oz\b/);
    if (ozMatch) return (parseFloat(ozMatch[1]) || 0) * 31.1034768;
    return 0;
  }

  function detectAssetMetal(entry) {
    const hay = (entry.name + ' ' + (entry.description || '') + ' ' + (entry.tags || []).join(' ') + ' ' +
      (entry.fields || []).map(f => f.value || '').join(' ')).toLowerCase();
    if (hay.includes('silver') || hay.includes('xag')) return 'Silver';
    if (hay.includes('gold') || hay.includes('dinar') || hay.includes('xau')) return 'Gold';
    return 'Other';
  }

  function fmtAssetCur(valMyr, fx, cur) {
    const v = cur === 'USD' ? (valMyr / (fx || 4.1604)) : valMyr;
    const prefix = cur === 'USD' ? '$' : 'RM ';
    const abs = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (v < 0 ? '-' : '') + prefix + abs;
  }

  function renderJewelryScreen() {
    const app = document.getElementById('app');
    const jList = AppState.vault.profiles.filter(p => !p.archived && p.spaceType === 'jewelry');
    const profile = AppState.vault.profiles.find(p => p.id === AppState.activeProfileId) || jList[0];
    if (!profile) { AppState.screen = 'home'; return renderHomeScreen(); }
    AppState.activeProfileId = profile.id;

    if (!AppState.vault.assetMarket) AppState.vault.assetMarket = { goldUsdOz: 3808.60, silverUsdOz: 46.07, usdMyr: 4.1604 };
    if (!Array.isArray(AppState.vault.assetShoppingList)) AppState.vault.assetShoppingList = [];

    const mkt = AppState.vault.assetMarket;
    const fx = Number(mkt.usdMyr) || 4.1604;
    const myrUsd = 1 / fx;
    const GRAMS_OZ = 31.1034768;
    const goldMyrG = (mkt.goldUsdOz / GRAMS_OZ) * fx;
    const silverMyrG = (mkt.silverUsdOz / GRAMS_OZ) * fx;
    const cur = AppState.assetDisplayCurrency || 'MYR';

    const all = getProfileEntries(profile.id, false);
    const enriched = all.map(e => {
      const metal = detectAssetMetal(e);
      const grams = parseAssetWeightGrams(e);
      const priceField = (e.fields || []).find(f => f.label.toLowerCase().includes('price'));
      const costMyr = parseFloat(String(priceField?.value || '0').replace(/[^0-9.-]/g, '')) || 0;
      let currentMyr = costMyr;
      if (grams > 0 && metal === 'Gold') currentMyr = grams * goldMyrG;
      else if (grams > 0 && metal === 'Silver') currentMyr = grams * silverMyrG;
      const pnlMyr = currentMyr - costMyr;
      const pnlPct = costMyr > 0 ? (pnlMyr / costMyr) * 100 : 0;
      return { entry: e, metal, grams, costMyr, currentMyr, pnlMyr, pnlPct };
    });

    const totalCostMyr = enriched.reduce((s, x) => s + x.costMyr, 0);
    const totalCurrentMyr = enriched.reduce((s, x) => s + x.currentMyr, 0);
    const totalPnlMyr = totalCurrentMyr - totalCostMyr;
    const totalPnlPct = totalCostMyr > 0 ? (totalPnlMyr / totalCostMyr) * 100 : 0;

    const items = enriched.filter(x => {
      if (AppState.jewelryFilter === 'All') return true;
      return x.metal === AppState.jewelryFilter;
    });

    const buyList = AppState.vault.assetShoppingList;
    const boughtCount = buyList.filter(b => b.bought).length;
    const estBuyItemMyr = b => {
      if (b.customMyr && Number(b.customMyr) > 0) return Number(b.customMyr);
      if (b.category === 'Gold') return (b.unit === 'oz' ? b.qty * GRAMS_OZ : b.qty) * goldMyrG;
      if (b.category === 'Silver') return (b.unit === 'oz' ? b.qty * GRAMS_OZ : b.qty) * silverMyrG;
      if (b.category === 'FX') return b.qty * fx;
      return 0;
    };
    const remainingBuyMyr = buyList.filter(b => !b.bought).reduce((s, b) => s + estBuyItemMyr(b), 0);

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="jew-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base flex items-center justify-center gap-1.5"><span>💎</span> ${esc(profile.name)} &amp; Assets</h1>
          <p class="text-[11px] text-slate-500">Gold, Silver, MYR/USD &amp; P/L</p>
        </div>
        <button id="asset-cur-toggle" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">${cur}</button>
      </header>

      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24">
        <!-- Market Rates Strip (Gold, Silver, MYR/USD) -->
        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Ref / Dev Rates</span>
            <button id="asset-rates-btn" class="text-[11px] font-semibold text-indigo-500 hover:text-indigo-400">${AppState.assetRatesOpen ? 'Hide Simulator' : 'Simulate Rates'}</button>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <div class="text-[10px] font-semibold text-amber-600 dark:text-amber-300">GOLD (XAU)</div>
              <div class="text-xs font-bold mt-0.5 tabular-nums">RM ${goldMyrG.toFixed(2)}/g</div>
              <div class="text-[10px] text-slate-400 tabular-nums">$${Number(mkt.goldUsdOz).toFixed(0)}/oz</div>
            </div>
            <div class="p-2 rounded-xl bg-slate-500/10 border border-slate-500/20">
              <div class="text-[10px] font-semibold text-slate-500 dark:text-slate-300">SILVER (XAG)</div>
              <div class="text-xs font-bold mt-0.5 tabular-nums">RM ${silverMyrG.toFixed(2)}/g</div>
              <div class="text-[10px] text-slate-400 tabular-nums">$${Number(mkt.silverUsdOz).toFixed(2)}/oz</div>
            </div>
            <div class="p-2 rounded-xl bg-sky-500/10 border border-sky-500/20">
              <div class="text-[10px] font-semibold text-sky-600 dark:text-sky-300">USD / MYR</div>
              <div class="text-xs font-bold mt-0.5 tabular-nums">${fx.toFixed(4)}</div>
              <div class="text-[10px] text-slate-400 tabular-nums">MYR/USD ${myrUsd.toFixed(4)}</div>
            </div>
          </div>

          ${AppState.assetRatesOpen ? `
            <div class="pt-2 border-t border-slate-200 dark:border-slate-700/70 space-y-2.5">
              <div class="grid grid-cols-3 gap-2">
                <div>
                  <label class="block text-[10px] text-slate-400 mb-1">Gold ($/oz)</label>
                  <input id="sim-gold" type="number" step="1" value="${mkt.goldUsdOz}" class="w-full px-2 py-1 rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold" />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-400 mb-1">Silver ($/oz)</label>
                  <input id="sim-silver" type="number" step="0.1" value="${mkt.silverUsdOz}" class="w-full px-2 py-1 rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold" />
                </div>
                <div>
                  <label class="block text-[10px] text-slate-400 mb-1">USD/MYR</label>
                  <input id="sim-fx" type="number" step="0.001" value="${fx}" class="w-full px-2 py-1 rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold" />
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button id="sim-apply" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold">Apply</button>
                <button id="sim-reset" class="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-medium">Reset Ref</button>
                <button id="sim-bull" class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 text-[11px] font-semibold">Metals +10%</button>
                <button id="sim-myr" class="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-500 text-[11px] font-semibold">MYR 4.45</button>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Portfolio Profit / Loss Card -->
        <div class="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl p-4 border border-indigo-500/30 shadow-lg">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="text-[11px] text-indigo-200 uppercase tracking-wider font-semibold">Total Asset Value (${cur})</p>
              <p class="text-2xl font-bold mt-0.5 tabular-nums">${fmtAssetCur(totalCurrentMyr, fx, cur)}</p>
              <p class="text-[11px] text-slate-300 mt-0.5 tabular-nums">Cost: ${fmtAssetCur(totalCostMyr, fx, cur)} &bull; ≈ ${fmtAssetCur(totalCurrentMyr, fx, cur === 'MYR' ? 'USD' : 'MYR')}</p>
            </div>
            <div class="text-right">
              <span class="inline-block px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums ${totalPnlMyr >= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}">
                ${totalPnlMyr >= 0 ? '+' : ''}${fmtAssetCur(totalPnlMyr, fx, cur)}
              </span>
              <p class="text-xs font-semibold mt-1 tabular-nums ${totalPnlMyr >= 0 ? 'text-emerald-300' : 'text-rose-300'}">
                ${totalPnlPct >= 0 ? '+' : ''}${totalPnlPct.toFixed(2)}% P/L
              </p>
            </div>
          </div>
        </div>

        <!-- Filter Tabs -->
        <div class="flex gap-2">
          ${['All', 'Gold', 'Silver', 'Other'].map(tab => `
            <button data-jfilter="${tab}" class="flex-1 py-2 rounded-full text-xs font-semibold transition ${AppState.jewelryFilter === tab ? 'bg-indigo-600 text-white shadow' : 'bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-slate-400'}">${tab}</button>
          `).join('')}
        </div>

        <!-- Holdings List -->
        <div class="space-y-3">
          ${items.length === 0 ? `<div class="p-8 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-400">No items in this filter yet.</div>` : items.map(({ entry: e, metal, currentMyr, pnlMyr, pnlPct }) => {
            const thumb = e.attachments?.[0]?.dataUrl;
            const wt = (e.fields || []).find(f => f.label.toLowerCase().includes('purity') || f.label.toLowerCase().includes('weight'))?.value || e.description || '';
            const pnlCls = pnlMyr >= 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400';
            return `
              <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-amber-500/30">
                    ${thumb ? `<img src="${esc(thumb)}" class="w-full h-full object-cover" />` : renderPlaceholderArt('jewelry', e.name)}
                  </div>
                  <div class="min-w-0">
                    <p class="font-bold text-sm truncate">${esc(e.name)}</p>
                    <p class="text-[11px] text-slate-400 truncate">${esc(wt)}</p>
                    <p class="text-[11px] font-semibold tabular-nums mt-0.5">
                      <span>${fmtAssetCur(currentMyr, fx, cur)}</span>
                      <span class="${pnlCls} ml-1.5">(${pnlMyr >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)</span>
                    </p>
                  </div>
                </div>
                <button data-jew-view="${esc(e.id)}" class="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0">View</button>
              </div>
            `;
          }).join('')}
        </div>

        <button id="jew-add-btn" class="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25">
          + Add Asset Record
        </button>

      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('jew-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('jew-add-btn').onclick = () => openEntryEditorModal(null, 'tpl_jewelry');
    document.getElementById('asset-cur-toggle').onclick = () => {
      AppState.assetDisplayCurrency = cur === 'MYR' ? 'USD' : 'MYR';
      render();
    };
    document.getElementById('asset-rates-btn').onclick = () => {
      AppState.assetRatesOpen = !AppState.assetRatesOpen;
      render();
    };
    if (AppState.assetRatesOpen) {
      document.getElementById('sim-apply').onclick = async () => {
        mkt.goldUsdOz = parseFloat(document.getElementById('sim-gold').value) || 3808.60;
        mkt.silverUsdOz = parseFloat(document.getElementById('sim-silver').value) || 46.07;
        mkt.usdMyr = parseFloat(document.getElementById('sim-fx').value) || 4.1604;
        await saveVault();
        render();
        showToast('Updated asset rates');
      };
      document.getElementById('sim-reset').onclick = async () => {
        AppState.vault.assetMarket = { goldUsdOz: 3808.60, silverUsdOz: 46.07, usdMyr: 4.1604 };
        await saveVault();
        render();
        showToast('Reset to live reference rates');
      };
      document.getElementById('sim-bull').onclick = async () => {
        mkt.goldUsdOz = Number((3808.60 * 1.10).toFixed(2));
        mkt.silverUsdOz = Number((46.07 * 1.10).toFixed(2));
        await saveVault();
        render();
        showToast('Simulated +10% metals');
      };
      document.getElementById('sim-myr').onclick = async () => {
        mkt.usdMyr = 4.4500;
        await saveVault();
        render();
        showToast('Simulated USD/MYR = 4.45');
      };
    }

    document.querySelectorAll('[data-jfilter]').forEach(b => {
      b.onclick = () => { AppState.jewelryFilter = b.dataset.jfilter; render(); };
    });
    document.querySelectorAll('[data-jew-view]').forEach(b => {
      b.onclick = () => { AppState.activeEntryId = b.dataset.jewView; AppState.screen = 'entry_detail'; render(); };
    });

  }

  function detectShopCategory(name) {
    const low = name.toLowerCase();
    if (low.includes('gold') || low.includes('dinar') || low.includes('wafer')) return 'Gold';
    if (low.includes('silver') || low.includes('xag')) return 'Silver';
    if (low.includes('usd') || low.includes('dollar') || low.includes('$')) return 'FX';
    return 'Groceries';
  }

  const SHOP_STORES = ['NSK', '99 Speedmart', "Lotus's", 'Mydin', 'Jaya Grocer', 'Village Grocer', 'AEON', 'KK Mart', 'MR.DIY', 'Eco-Shop', "Watson's", 'Shopee', 'Lazada', 'Other'];
  const SHOP_ITEM_SUGGESTIONS = [
    { name: 'Eggs (30 pcs)', qty: 1, unit: 'tray', price: 16.50, store: 'NSK', note: 'Grade A' },
    { name: 'Fresh Milk (2L)', qty: 1, unit: 'btl', price: 14.90, store: '99 Speedmart', note: 'Farm Fresh' },
    { name: 'Gardenia Bread', qty: 1, unit: 'loaf', price: 4.50, store: '99 Speedmart', note: 'Original / Wholemeal' },
    { name: 'Beras 10kg', qty: 1, unit: 'pack', price: 42.00, store: 'NSK', note: 'Basmathi / Super' },
    { name: 'Cooking Oil 5kg', qty: 1, unit: 'btl', price: 31.50, store: 'NSK', note: 'Buruh / Knife' },
    { name: 'Chicken (1kg)', qty: 1, unit: 'kg', price: 11.90, store: 'NSK', note: 'Fresh' },
    { name: 'Milo (2kg)', qty: 1, unit: 'pack', price: 36.90, store: '99 Speedmart', note: 'Activ-Go' },
    { name: 'Maggi Kari (5-pack)', qty: 1, unit: 'pack', price: 5.50, store: '99 Speedmart', note: '5 x 79g' },
    { name: 'Nescafe 3-in-1', qty: 1, unit: 'pack', price: 14.50, store: '99 Speedmart', note: 'Original' },
    { name: 'Kicap Kipas Udang', qty: 1, unit: 'btl', price: 9.80, store: 'Mydin', note: 'Manis' },
    { name: 'Onions & Garlic', qty: 1, unit: 'pack', price: 8.00, store: 'NSK', note: 'Kitchen basics' },
    { name: 'Dishwashing Liquid', qty: 1, unit: 'btl', price: 7.90, store: '99 Speedmart', note: 'Sunlight / Glo' },
    { name: 'Laundry Detergent', qty: 1, unit: 'btl', price: 19.90, store: "Lotus's", note: 'Top / Dynamo' },
    { name: 'Tissue Box (4-pack)', qty: 1, unit: 'pack', price: 9.50, store: "Lotus's", note: '2-ply' },
    { name: 'Mineral Water (Carton)', qty: 1, unit: 'box', price: 18.00, store: '99 Speedmart', note: '24 x 500ml' },
    { name: 'Toothpaste (Twin)', qty: 1, unit: 'pack', price: 15.90, store: "Watson's", note: 'Colgate / Darlie' },
    { name: 'Trash Bags (Roll)', qty: 1, unit: 'pack', price: 2.60, store: 'Eco-Shop', note: 'Heavy duty' },
    { name: 'AA Batteries (8-pack)', qty: 1, unit: 'pack', price: 8.90, store: 'MR.DIY', note: 'Alkaline' }
  ];

  function storeBadgeClass(store) {
    if (store === 'NSK') return 'bg-rose-500/15 text-rose-500 dark:text-rose-300 border-rose-500/25';
    if (store === '99 Speedmart') return 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border-emerald-500/25';
    if (store === "Lotus's") return 'bg-teal-500/15 text-teal-500 dark:text-teal-300 border-teal-500/25';
    if (store === 'Shopee') return 'bg-orange-500/15 text-orange-500 dark:text-orange-300 border-orange-500/25';
    if (store === 'Jaya Grocer') return 'bg-amber-500/15 text-amber-500 dark:text-amber-300 border-amber-500/25';
    return 'bg-slate-500/15 text-slate-400 border-slate-500/25';
  }

  function renderShoppingScreen() {
    const app = document.getElementById('app');
    if (!Array.isArray(AppState.vault.assetShoppingList)) AppState.vault.assetShoppingList = [];
    const list = AppState.vault.assetShoppingList.map(x => ({
      ...x,
      qty: Number(x.qty) || 1,
      unit: x.unit || 'pcs',
      store: x.store || 'NSK',
      note: x.note || '',
      price: typeof x.price === 'number' ? x.price : (Number(x.customMyr) || 0)
    }));

    const lineTotal = x => (Number(x.price) || 0) * (Number(x.qty) || 1);
    const totalAll = list.reduce((s, x) => s + lineTotal(x), 0);
    const totalBought = list.filter(x => x.bought).reduce((s, x) => s + lineTotal(x), 0);
    const totalRemaining = totalAll - totalBought;

    const activeStores = ['All', ...Array.from(new Set(list.map(x => x.store)))];
    if (!activeStores.includes(AppState.shoppingStoreFilter)) AppState.shoppingStoreFilter = 'All';

    const filtered = list.filter(x => AppState.shoppingStoreFilter === 'All' || x.store === AppState.shoppingStoreFilter);
    const toBuy = filtered.filter(x => !x.bought);
    const bought = filtered.filter(x => x.bought);

    const renderRow = b => {
      const lTotal = lineTotal(b);
      if (AppState.shoppingEditId === b.id) {
        return `
          <form data-s-edit-form="${esc(b.id)}" class="p-3.5 bg-emerald-500/5 space-y-2">
            <div class="grid grid-cols-12 gap-2">
              <input name="name" type="text" required value="${esc(b.name)}" placeholder="Item" class="col-span-7 px-2.5 py-1.5 rounded-xl bg-white dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs" />
              <input name="price" type="number" step="0.01" min="0" required value="${Number(b.price || 0).toFixed(2)}" placeholder="Unit RM" class="col-span-5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs text-right" />
            </div>
            <div class="grid grid-cols-12 gap-2">
              <select name="store" class="col-span-5 px-2 py-1.5 rounded-xl bg-white dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs">
                ${SHOP_STORES.map(st => `<option value="${esc(st)}" ${b.store === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
              </select>
              <input name="qty" type="number" step="1" min="1" required value="${b.qty}" class="col-span-3 px-2 py-1.5 rounded-xl bg-white dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs text-center" />
              <input name="unit" type="text" value="${esc(b.unit)}" placeholder="unit" class="col-span-4 px-2 py-1.5 rounded-xl bg-white dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs" />
            </div>
            <div class="flex gap-2">
              <input name="note" type="text" value="${esc(b.note)}" placeholder="Note / brand (optional)" class="flex-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-surface-900 border border-slate-300 dark:border-slate-700 text-xs" />
              <button type="button" data-s-edit-cancel="${esc(b.id)}" class="px-2.5 py-1.5 text-xs text-slate-400">Cancel</button>
              <button type="submit" class="px-3.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold">Save</button>
            </div>
          </form>
        `;
      }
      return `
        <div class="px-3.5 py-3 flex items-center justify-between gap-2.5 ${b.bought ? 'opacity-60' : ''}">
          <div class="flex items-center gap-3 min-w-0">
            <button type="button" data-s-toggle="${esc(b.id)}" aria-label="Toggle bought" class="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${b.bought ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600 hover:border-emerald-400'}">
              ${b.bought ? iconSvg('check', 'w-3.5 h-3.5') : ''}
            </button>
            <div data-s-edit="${esc(b.id)}" class="min-w-0 cursor-pointer">
              <p class="text-sm font-semibold truncate ${b.bought ? 'line-through text-slate-400' : ''}">${esc(b.name)}</p>
              <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold border ${storeBadgeClass(b.store)}">${esc(b.store)}</span>
                <span class="text-[11px] text-slate-400 tabular-nums">${b.qty} ${esc(b.unit)} &times; RM ${Number(b.price || 0).toFixed(2)}</span>
                ${b.note ? `<span class="text-[11px] text-slate-400 truncate">&bull; ${esc(b.note)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${!b.bought ? `
              <div class="inline-flex items-center rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
                <button type="button" data-s-dec="${esc(b.id)}" class="px-1.5 py-0.5 text-xs font-bold text-slate-500 hover:text-white">-</button>
                <span class="px-1 text-[11px] font-semibold tabular-nums">${b.qty}</span>
                <button type="button" data-s-inc="${esc(b.id)}" class="px-1.5 py-0.5 text-xs font-bold text-slate-500 hover:text-white">+</button>
              </div>
            ` : ''}
            <span data-s-edit="${esc(b.id)}" class="text-sm font-bold tabular-nums cursor-pointer ml-1 ${b.bought ? 'line-through text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}">RM ${lTotal.toFixed(2)}</span>
            <button type="button" data-s-del="${esc(b.id)}" aria-label="Delete" class="text-sm text-slate-400 hover:text-rose-400 px-1">&times;</button>
          </div>
        </div>
      `;
    };

    // Group by store if toggled on
    const renderToBuyBody = () => {
      if (toBuy.length === 0) return `<div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 rounded-2xl p-6 text-center text-xs text-slate-400">Nothing left to buy here. Tap a suggestion or add an item above!</div>`;
      if (!AppState.shoppingGroupByStore) {
        return `<div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 rounded-2xl divide-y divide-slate-100 dark:divide-white/5">${toBuy.map(renderRow).join('')}</div>`;
      }
      const groups = {};
      toBuy.forEach(x => { (groups[x.store] = groups[x.store] || []).push(x); });
      return Object.entries(groups).map(([storeName, items]) => {
        const sub = items.reduce((s, x) => s + lineTotal(x), 0);
        return `
          <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden">
            <div class="px-3.5 py-2 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-100 dark:border-white/5 flex items-center justify-between">
              <span class="px-2 py-0.5 rounded text-[11px] font-bold border ${storeBadgeClass(storeName)}">${esc(storeName)} (${items.length})</span>
              <span class="text-xs font-extrabold text-emerald-500 tabular-nums">RM ${sub.toFixed(2)}</span>
            </div>
            <div class="divide-y divide-slate-100 dark:divide-white/5">${items.map(renderRow).join('')}</div>
          </div>
        `;
      }).join('');
    };

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10 px-4 py-3 flex items-center justify-between">
        <button id="shop-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base flex items-center justify-center gap-1.5"><span class="text-emerald-500">${iconSvg('cart', 'w-4 h-4')}</span> Shopping List</h1>
          <p class="text-[11px] text-slate-500">${toBuy.length} to buy &bull; ${bought.length} bought</p>
        </div>
        <button id="shop-group-btn" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${AppState.shoppingGroupByStore ? 'bg-emerald-500 text-slate-950 border-emerald-400' : 'bg-white dark:bg-white/5 text-slate-400 border-slate-200 dark:border-white/10'}">By Store</button>
      </header>

      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24 animate-slide-up">
        <!-- Totals Summary Banner -->
        <div class="rounded-2xl bg-zinc-900 text-white p-4 border border-white/10 grid grid-cols-3 gap-2 text-center shadow-lg">
          <div>
            <p class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Total</p>
            <p class="text-base font-extrabold mt-0.5 tabular-nums">RM ${totalAll.toFixed(2)}</p>
          </div>
          <div class="border-x border-white/10">
            <p class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Remaining</p>
            <p class="text-base font-extrabold text-emerald-400 mt-0.5 tabular-nums">RM ${totalRemaining.toFixed(2)}</p>
          </div>
          <div>
            <p class="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Spent</p>
            <p class="text-base font-extrabold text-zinc-300 mt-0.5 tabular-nums">RM ${totalBought.toFixed(2)}</p>
          </div>
        </div>

        <!-- Detailed Add Form with Autocomplete & Store Picker -->
        <form id="shop-add-form" class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 rounded-2xl p-3 space-y-2.5 relative">
          <div class="flex gap-2 relative">
            <div class="flex-1 min-w-0 relative">
              <input id="shop-name" type="text" required autocomplete="off" placeholder="Item name (e.g. Eggs, Milk)..." class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500" />
              <div id="shop-ac" class="hidden absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-surface-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800"></div>
            </div>
            <input id="shop-price" type="number" step="0.01" min="0" required placeholder="RM 0.00" class="w-24 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm text-right focus:outline-none focus:border-emerald-500" />
            <button type="submit" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shrink-0 transition">+ Add</button>
          </div>

          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <select id="shop-store" class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                ${SHOP_STORES.map(st => `<option value="${esc(st)}">${esc(st)}</option>`).join('')}
              </select>
              <input id="shop-qty" type="number" step="1" min="1" value="1" title="Quantity" class="w-14 px-2 py-1 rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs text-center" />
              <select id="shop-unit" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs">
                ${['pcs', 'pack', 'btl', 'kg', 'tray', 'loaf', 'box'].map(u => `<option value="${u}">${u}</option>`).join('')}
              </select>
            </div>
            <button type="button" id="shop-details-btn" class="text-[11px] font-semibold text-emerald-500 shrink-0">${AppState.shoppingShowDetails ? 'Hide note' : '+ Note'}</button>
          </div>

          ${AppState.shoppingShowDetails ? `
            <input id="shop-note" type="text" placeholder="Brand or aisle note (e.g. Farm Fresh, Grade A)..." class="w-full px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
          ` : ''}
        </form>

        <!-- 1-Tap Item Suggestions -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between px-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Quick Suggestions (1-tap add)</span>
          </div>
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            ${SHOP_ITEM_SUGGESTIONS.map((sg, i) => `
              <button type="button" data-shop-sug="${i}" class="px-2.5 py-1.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 hover:border-emerald-400 text-left shrink-0 transition">
                <span class="text-xs font-semibold block">${esc(sg.name)}</span>
                <span class="text-[10px] text-slate-400">${esc(sg.store)} &bull; RM ${sg.price.toFixed(2)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Store Filter Pills -->
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          ${activeStores.map(st => {
            const cnt = st === 'All' ? list.filter(x => !x.bought).length : list.filter(x => !x.bought && x.store === st).length;
            return `<button type="button" data-store-filter="${esc(st)}" class="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${AppState.shoppingStoreFilter === st ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 text-slate-400'}">${esc(st)} (${cnt})</button>`;
          }).join('')}
        </div>

        <!-- To Buy Items -->
        <div class="space-y-2.5">
          ${renderToBuyBody()}
        </div>

        <!-- Bought / Crossed-Off Items -->
        ${bought.length > 0 ? `
          <div class="space-y-2">
            <div class="flex items-center justify-between px-1">
              <span class="text-xs font-bold uppercase tracking-wider text-emerald-500">Bought (${bought.length})</span>
              <button type="button" id="shop-clear-done" class="text-xs font-semibold text-rose-400 hover:text-rose-300">Clear Bought</button>
            </div>
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 rounded-2xl divide-y divide-slate-100 dark:divide-white/5">
              ${bought.map(renderRow).join('')}
            </div>
          </div>
        ` : ''}
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('shop-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.getElementById('shop-group-btn').onclick = () => { AppState.shoppingGroupByStore = !AppState.shoppingGroupByStore; render(); };
    document.getElementById('shop-details-btn').onclick = () => { AppState.shoppingShowDetails = !AppState.shoppingShowDetails; render(); };

    // Live Autocomplete on #shop-name
    const nameInput = document.getElementById('shop-name');
    const acBox = document.getElementById('shop-ac');
    nameInput.addEventListener('input', () => {
      const q = nameInput.value.trim().toLowerCase();
      if (!q) { acBox.classList.add('hidden'); return; }
      const matches = SHOP_ITEM_SUGGESTIONS.filter(s => s.name.toLowerCase().includes(q));
      if (matches.length === 0) { acBox.classList.add('hidden'); return; }
      acBox.classList.remove('hidden');
      acBox.innerHTML = matches.map((m, idx) => `
        <button type="button" data-ac-pick="${SHOP_ITEM_SUGGESTIONS.indexOf(m)}" class="w-full px-3 py-2 text-left hover:bg-emerald-500/10 flex items-center justify-between gap-2">
          <span class="text-xs font-semibold">${esc(m.name)}</span>
          <span class="text-[11px] text-slate-400">${esc(m.store)} &bull; RM ${m.price.toFixed(2)}</span>
        </button>
      `).join('');
      acBox.querySelectorAll('[data-ac-pick]').forEach(btn => {
        btn.onclick = () => {
          const sg = SHOP_ITEM_SUGGESTIONS[parseInt(btn.dataset.acPick, 10)];
          if (!sg) return;
          nameInput.value = sg.name;
          document.getElementById('shop-price').value = sg.price.toFixed(2);
          document.getElementById('shop-store').value = sg.store;
          document.getElementById('shop-qty').value = sg.qty;
          document.getElementById('shop-unit').value = sg.unit;
          acBox.classList.add('hidden');
        };
      });
    });

    // 1-Tap Suggestion Chips
    document.querySelectorAll('[data-shop-sug]').forEach(btn => {
      btn.onclick = async () => {
        const sg = SHOP_ITEM_SUGGESTIONS[parseInt(btn.dataset.shopSug, 10)];
        if (!sg) return;
        AppState.vault.assetShoppingList.unshift({ id: uid(), ...sg, bought: false });
        await saveVault();
        render();
        showToast(`Added ${sg.name} (${sg.store})`);
      };
    });

    document.querySelectorAll('[data-store-filter]').forEach(btn => {
      btn.onclick = () => { AppState.shoppingStoreFilter = btn.dataset.storeFilter; render(); };
    });

    document.getElementById('shop-add-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const name = document.getElementById('shop-name').value.trim();
      const price = parseFloat(document.getElementById('shop-price').value) || 0;
      const store = document.getElementById('shop-store').value || 'NSK';
      const qty = parseInt(document.getElementById('shop-qty').value, 10) || 1;
      const unit = document.getElementById('shop-unit').value || 'pcs';
      const noteEl = document.getElementById('shop-note');
      const note = noteEl ? noteEl.value.trim() : '';
      if (!name) return;
      AppState.vault.assetShoppingList.unshift({ id: uid(), name, qty, unit, price, store, note, bought: false });
      await saveVault();
      render();
      showToast(`Added ${name} (${store})`);
      setTimeout(() => document.getElementById('shop-name')?.focus(), 30);
    };

    document.querySelectorAll('[data-s-toggle]').forEach(b => {
      b.onclick = async () => {
        const item = AppState.vault.assetShoppingList.find(x => x.id === b.dataset.sToggle);
        if (item) { item.bought = !item.bought; await saveVault(); render(); }
      };
    });
    document.querySelectorAll('[data-s-inc]').forEach(b => {
      b.onclick = async () => {
        const item = AppState.vault.assetShoppingList.find(x => x.id === b.dataset.sInc);
        if (item) { item.qty = (Number(item.qty) || 1) + 1; await saveVault(); render(); }
      };
    });
    document.querySelectorAll('[data-s-dec]').forEach(b => {
      b.onclick = async () => {
        const item = AppState.vault.assetShoppingList.find(x => x.id === b.dataset.sDec);
        if (item && (Number(item.qty) || 1) > 1) { item.qty = Number(item.qty) - 1; await saveVault(); render(); }
      };
    });
    document.querySelectorAll('[data-s-del]').forEach(b => {
      b.onclick = async () => {
        AppState.vault.assetShoppingList = AppState.vault.assetShoppingList.filter(x => x.id !== b.dataset.sDel);
        await saveVault();
        render();
      };
    });
    document.querySelectorAll('[data-s-edit]').forEach(el => {
      el.onclick = () => { AppState.shoppingEditId = el.dataset.sEdit; render(); };
    });
    document.querySelectorAll('[data-s-edit-cancel]').forEach(b => {
      b.onclick = () => { AppState.shoppingEditId = null; render(); };
    });
    document.querySelectorAll('[data-s-edit-form]').forEach(form => {
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const item = AppState.vault.assetShoppingList.find(x => x.id === form.dataset.sEditForm);
        if (item) {
          item.name = form.elements.name.value.trim() || item.name;
          item.price = parseFloat(form.elements.price.value) || 0;
          item.store = form.elements.store.value || item.store;
          item.qty = parseInt(form.elements.qty.value, 10) || 1;
          item.unit = form.elements.unit.value.trim() || 'pcs';
          item.note = form.elements.note.value.trim();
          AppState.shoppingEditId = null;
          await saveVault();
          render();
        }
      };
    });
    const clr = document.getElementById('shop-clear-done');
    if (clr) {
      clr.onclick = async () => {
        AppState.vault.assetShoppingList = AppState.vault.assetShoppingList.filter(x => !x.bought);
        await saveVault();
        render();
        showToast('Cleared bought items');
      };
    }
  }

  function openVehicleLogoSearchModal(vehicle) {
    const makeField = (vehicle.fields || []).find(f => /brand|make|manufacturer/i.test(f.label || ''))?.value || '';
    const quickFill = matchVehicleQuickFill(vehicle.name);
    const defaultQuery = String(makeField || quickFill?.brand || vehicle.name || '').trim();
    let searchResults = [];
    let searchSequence = 0;

    openModal(`
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-bold">Find Vehicle Logo</h2>
        <button type="button" id="veh-logo-close" class="text-xs text-slate-400 font-semibold">Close</button>
      </div>
      <p class="text-xs text-slate-400 mb-3">Search Wikimedia Commons by brand, then choose a logo. The selected image is saved inside your vault.</p>
      <form id="veh-logo-search-form" class="flex gap-2 mb-2">
        <input id="veh-logo-query" type="text" value="${esc(defaultQuery)}" maxlength="100" placeholder="e.g. Toyota"
          class="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm" />
        <button id="veh-logo-search" type="submit" class="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">Find On Internet</button>
      </form>
      <p class="text-[11px] text-slate-400 mb-3">Review the source and license shown for each result before using it.</p>
      <p id="veh-logo-status" class="text-xs text-slate-400 mb-2">Enter a vehicle brand to search.</p>
      <div id="veh-logo-results" class="space-y-2 max-h-[55vh] overflow-y-auto"></div>
    `);

    document.getElementById('veh-logo-close').onclick = closeModal;
    const form = document.getElementById('veh-logo-search-form');
    const input = document.getElementById('veh-logo-query');
    const searchButton = document.getElementById('veh-logo-search');
    const status = document.getElementById('veh-logo-status');
    const resultsContainer = document.getElementById('veh-logo-results');

    const renderResults = (results) => {
      resultsContainer.innerHTML = results.map((result, index) => `
        <article class="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-900 p-2.5">
          <div class="flex items-center gap-3">
            <img src="${esc(result.thumbnailUrl)}" alt="${esc(result.title)}" class="w-16 h-16 shrink-0 rounded-lg bg-white object-contain border border-slate-200 dark:border-slate-700" />
            <div class="min-w-0 flex-1">
              <p class="text-xs font-semibold truncate" title="${esc(result.title)}">${esc(result.title)}</p>
              <p class="text-[10px] text-slate-400 mt-1">License: ${esc(result.license)}</p>
              ${result.author ? `<p class="text-[10px] text-slate-400 mt-0.5 truncate">Credit: ${esc(result.author)}</p>` : ''}
              <a href="${esc(result.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="inline-block text-[10px] text-blue-400 underline mt-1">View source and license</a>
            </div>
            <button type="button" data-vehicle-logo-select="${index}" class="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold">Use</button>
          </div>
        </article>
      `).join('');

      resultsContainer.querySelectorAll('[data-vehicle-logo-select]').forEach(button => {
        button.onclick = async () => {
          const result = results[Number(button.dataset.vehicleLogoSelect)];
          if (!result) return;
          button.disabled = true;
          button.textContent = 'Saving...';

          let imageData;
          try {
            imageData = await loadCommonsLogoAsDataUrl(result.thumbnailUrl);
          } catch {
            button.disabled = false;
            button.textContent = 'Use';
            showToast('Could not load this image. Try another result.', 'error');
            return;
          }

          const previousIcon = vehicle.icon;
          const previousUpdatedAt = vehicle.updatedAt;
          vehicle.icon = {
            type: 'image',
            value: imageData,
            attribution: {
              title: result.title,
              sourceUrl: result.sourceUrl,
              license: result.license,
              author: result.author
            }
          };
          vehicle.updatedAt = nowISO();
          try {
            await saveVault();
          } catch {
            vehicle.icon = previousIcon;
            vehicle.updatedAt = previousUpdatedAt;
            button.disabled = false;
            button.textContent = 'Use';
            showToast('Could not save the vehicle logo. Please try again.', 'error');
            return;
          }

          closeModal();
          showToast('Vehicle logo saved.', 'success');
          render();
        };
      });
    };

    form.onsubmit = async (event) => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) {
        status.textContent = 'Enter a vehicle brand first.';
        return;
      }

      const requestId = ++searchSequence;
      searchResults = [];
      resultsContainer.innerHTML = '';
      searchButton.disabled = true;
      searchButton.textContent = 'Searching...';
      status.textContent = 'Searching Wikimedia Commons...';
      try {
        searchResults = await searchCommonsVehicleLogos(query);
        if (requestId !== searchSequence) return;
        if (searchResults.length === 0) {
          status.textContent = `No logo results found for "${query}". Try searching for the make only.`;
          return;
        }
        status.textContent = `${searchResults.length} results for "${query}".`;
        renderResults(searchResults);
      } catch {
        if (requestId === searchSequence) {
          status.textContent = 'Search failed. Check your internet connection and try again.';
        }
      } finally {
        if (requestId === searchSequence) {
          searchButton.disabled = false;
          searchButton.textContent = 'Find On Internet';
        }
      }
    };
  }

  function renderVehiclesGalleryScreen() {
    const app = document.getElementById('app');
    const profile = AppState.vault.profiles.find(p => p.id === AppState.activeProfileId);
    if (!profile) { AppState.screen = 'home'; return renderHomeScreen(); }
    const vehicles = getProfileEntries(profile.id, false).filter(e => e.categoryId === 'cat_vehicles');
    const selected = vehicles.find(v => v.id === AppState.selectedVehicleId) || vehicles[0] || null;

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="veh-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base">Vehicles</h1>
          <p class="text-[11px] text-slate-500">${esc(profile.name)}'s Vehicles (${vehicles.length})</p>
        </div>
        <button id="veh-add-top" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">+ Add</button>
      </header>

      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24">
        <div class="grid grid-cols-2 gap-3">
          ${vehicles.map(v => {
            const thumb = v.attachments?.[0]?.dataUrl;
            const plate = (v.fields || []).find(f => f.label.toLowerCase().includes('plate'))?.value || '';
            const isSel = selected && selected.id === v.id;
            return `
              <div data-veh-sel="${esc(v.id)}" class="cursor-pointer rounded-2xl overflow-hidden bg-white dark:bg-surface-800 border-2 ${isSel ? 'border-indigo-500 shadow-lg shadow-indigo-500/20' : 'border-slate-200 dark:border-slate-700/80'} transition">
                <div class="h-24 overflow-hidden">
                  ${thumb ? `<img src="${esc(thumb)}" class="w-full h-full object-cover" />` : renderPlaceholderArt('vehicle', v.name)}
                </div>
                <div class="p-2.5 flex items-center justify-between gap-1">
                  <div class="min-w-0">
                    <p class="font-bold text-xs truncate">${esc(v.name)}</p>
                    <p class="text-[11px] text-slate-400 truncate">${esc(plate || 'No Plate')}</p>
                  </div>
                  ${plate ? `<button data-veh-copy="${esc(plate)}" class="p-1 text-slate-400 hover:text-blue-400">${iconSvg('copy', 'w-3.5 h-3.5')}</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
          <button id="veh-add-card" class="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 h-full min-h-[140px] flex flex-col items-center justify-center gap-1.5 text-slate-400 hover:border-indigo-500 hover:text-indigo-400">
            ${iconSvg('plus', 'w-6 h-6')}
            <span class="text-xs font-semibold">Add Vehicle</span>
          </button>
        </div>

        ${selected ? (() => {
          const thumb = selected.attachments?.[0]?.dataUrl;
          const plate = (selected.fields || []).find(f => f.label.toLowerCase().includes('plate'))?.value || '—';
          const rtExp = (selected.fields || []).find(f => f.label.toLowerCase().includes('road tax'))?.value || '—';
          const insExp = (selected.fields || []).find(f => f.label.toLowerCase().includes('insurance'))?.value || '—';
          const attribution = selected.icon?.attribution;
          const attributionUrl = safeCommonsPageUrl(attribution?.sourceUrl || '');
          return `
            <div class="rounded-3xl overflow-hidden bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 shadow-xl">
              <div class="h-40 overflow-hidden relative">
                ${thumb ? `<img src="${esc(thumb)}" class="w-full h-full object-cover" />` : renderPlaceholderArt('vehicle', selected.name)}
                <span class="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-semibold">Owned</span>
              </div>
              <div class="p-4 space-y-2.5">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2 min-w-0">
                    ${renderEntryIcon(selected.icon, 'w-9 h-9', 'text-xs')}
                    <h2 class="text-lg font-bold truncate">${esc(selected.name)}</h2>
                  </div>
                  <button id="veh-find-logo" class="shrink-0 px-2.5 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-400 hover:bg-indigo-600/25 text-[11px] font-semibold">Find Logo</button>
                </div>
                <button id="veh-open-detail" class="text-xs font-semibold text-indigo-400">View Full Details ›</button>
                ${attributionUrl ? `<a href="${esc(attributionUrl)}" target="_blank" rel="noopener noreferrer" class="block text-[10px] text-slate-400 underline">Logo: Wikimedia Commons · ${esc(attribution.license || 'view license')}</a>` : ''}
                <div class="space-y-1.5 text-xs">
                  <div class="flex justify-between"><span class="text-slate-400">Registration No</span><span class="font-semibold">${esc(plate)}</span></div>
                  <div class="flex justify-between"><span class="text-slate-400">Road Tax Expiry</span><span class="font-semibold">${esc(rtExp)}</span></div>
                  <div class="flex justify-between"><span class="text-slate-400">Insurance Expiry</span><span class="font-semibold">${esc(insExp)}</span></div>
                </div>
              </div>
            </div>
          `;
        })() : ''}
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('veh-back').onclick = () => { AppState.screen = 'quick_view'; render(); };
    document.getElementById('veh-add-top').onclick = () => openEntryEditorModal(null, 'tpl_vehicle');
    document.getElementById('veh-add-card').onclick = () => openEntryEditorModal(null, 'tpl_vehicle');
    document.querySelectorAll('[data-veh-sel]').forEach(el => {
      el.onclick = (ev) => {
        if (ev.target.closest('[data-veh-copy]')) return;
        AppState.selectedVehicleId = el.getAttribute('data-veh-sel');
        render();
      };
    });
    document.querySelectorAll('[data-veh-copy]').forEach(b => {
      b.onclick = (ev) => { ev.stopPropagation(); copySensitive(b.getAttribute('data-veh-copy'), 'Plate Number', false); };
    });
    const od = document.getElementById('veh-open-detail');
    if (od && selected) od.onclick = () => { AppState.activeEntryId = selected.id; AppState.screen = 'entry_detail'; render(); };
    const findLogoButton = document.getElementById('veh-find-logo');
    if (findLogoButton && selected) {
      findLogoButton.onclick = () => openVehicleLogoSearchModal(selected);
    }
  }

  function renderExpensesScreen() {
    const app = document.getElementById('app');
    const entries = AppState.vault.entries.filter(e => !e.deletedAt);
    let totalSpent = 0, totalValue = 0;
    const items = [];

    entries.forEach(e => {
      const prof = AppState.vault.profiles.find(p => p.id === e.profileId);
      let spent = 0, val = 0;
      (e.fields || []).forEach(f => {
        const lbl = (f.label || '').toLowerCase();
        const num = parseFloat(String(f.value || '').replace(/[^0-9.-]/g, ''));
        if (isNaN(num)) return;
        if (lbl.includes('purchase price') || lbl.includes('expense') || lbl === 'price (rm)') spent += num;
        if (lbl.includes('est. value') || lbl.includes('income')) val += num;
      });
      if (spent > 0 || val > 0) {
        totalSpent += spent;
        totalValue += val;
        items.push({ entry: e, profName: prof?.name || '', spent, val });
      }
    });
    const net = totalValue - totalSpent;

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="exp-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <h1 class="font-bold text-base">Expenses &amp; Asset Value</h1>
        <div class="w-9"></div>
      </header>
      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="p-3 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700">
            <p class="text-[11px] text-slate-400">Total Spent</p>
            <p class="text-base font-bold text-rose-400 mt-0.5">RM${totalSpent.toLocaleString()}</p>
          </div>
          <div class="p-3 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700">
            <p class="text-[11px] text-slate-400">Est. Value / Inc</p>
            <p class="text-base font-bold text-emerald-400 mt-0.5">RM${totalValue.toLocaleString()}</p>
          </div>
          <div class="p-3 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700">
            <p class="text-[11px] text-slate-400">Net</p>
            <p class="text-base font-bold ${net >= 0 ? 'text-blue-400' : 'text-amber-400'} mt-0.5">${net >= 0 ? '+' : ''}RM${net.toLocaleString()}</p>
          </div>
        </div>
        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
          ${items.length === 0 ? `<p class="p-6 text-center text-xs text-slate-500">No financial records yet. Add Purchase Price, Expense, or Income fields to any record.</p>` : items.map(it => `
            <div data-exp-open="${esc(it.entry.id)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-700/30">
              <div class="flex items-center gap-3 min-w-0">
                ${renderEntryIcon(it.entry.icon, 'w-10 h-10')}
                <div class="min-w-0">
                  <p class="font-semibold text-sm truncate">${esc(it.entry.name)}</p>
                  <p class="text-xs text-slate-500 truncate">${esc(it.profName)}</p>
                </div>
              </div>
              <div class="text-right text-xs shrink-0">
                ${it.spent ? `<p class="font-bold text-rose-400">-RM${it.spent.toLocaleString()}</p>` : ''}
                ${it.val ? `<p class="font-bold text-emerald-400">+RM${it.val.toLocaleString()}</p>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </main>
      ${renderBottomNavBar('home')}
    `;
    bindBottomNavBar();
    document.getElementById('exp-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.querySelectorAll('[data-exp-open]').forEach(el => {
      el.onclick = () => {
        const e = AppState.vault.entries.find(x => x.id === el.dataset.expOpen);
        if (e) { AppState.activeProfileId = e.profileId; AppState.activeEntryId = e.id; AppState.screen = 'entry_detail'; render(); }
      };
    });
  }

  function renderChecklistsHubScreen() {
    const app = document.getElementById('app');
    const entries = AppState.vault.entries.filter(e => !e.deletedAt && (e.fields || []).some(f => f.type === 'Checklist'));
    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="chk-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <h1 class="font-bold text-base">All Checklists</h1>
        <div class="w-9"></div>
      </header>
      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24">
        ${entries.length === 0 ? `<div class="p-8 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-700 text-xs text-slate-400">No checklists yet. Create an entry with a Checklist field or use the Checklist template.</div>` : entries.map(e => {
          const prof = AppState.vault.profiles.find(p => p.id === e.profileId);
          const chkF = e.fields.find(f => f.type === 'Checklist');
          let items = [];
          try { items = JSON.parse(chkF.value || '[]'); } catch {}
          const done = items.filter(x => x.done).length;
          const pct = items.length ? Math.round((done / items.length) * 100) : 0;
          return `
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2.5">
                  ${renderEntryIcon(e.icon, 'w-8 h-8', 'text-xs')}
                  <div>
                    <p class="font-bold text-sm">${esc(e.name)}</p>
                    <p class="text-[11px] text-slate-500">${esc(prof?.name || '')}</p>
                  </div>
                </div>
                <span class="text-xs font-bold text-emerald-400">${done} / ${items.length}</span>
              </div>
              <div class="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"><div class="h-full bg-emerald-500 transition-all" style="width:${pct}%"></div></div>
              <div class="space-y-1.5 pt-1">
                ${items.map((it, idx) => `
                  <label class="flex items-center gap-2.5 text-xs cursor-pointer">
                    <input type="checkbox" data-hub-chk="${esc(e.id)}|${esc(chkF.id)}|${idx}" ${it.done ? 'checked' : ''} class="w-4 h-4 accent-emerald-500" />
                    <span class="${it.done ? 'line-through text-slate-400' : ''}">${esc(it.text)}</span>
                  </label>
                `).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </main>
      ${renderBottomNavBar('home')}
    `;
    bindBottomNavBar();
    document.getElementById('chk-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.querySelectorAll('[data-hub-chk]').forEach(cb => {
      cb.onchange = async () => {
        const [eid, fid, idxStr] = cb.getAttribute('data-hub-chk').split('|');
        const ent = AppState.vault.entries.find(x => x.id === eid);
        const f = ent?.fields?.find(x => x.id === fid);
        if (!f) return;
        let items = [];
        try { items = JSON.parse(f.value || '[]'); } catch {}
        if (items[parseInt(idxStr, 10)]) items[parseInt(idxStr, 10)].done = cb.checked;
        f.value = JSON.stringify(items);
        await saveVault();
        render();
      };
    });
  }

  function renderActivityScreen() {
    const app = document.getElementById('app');
    const entries = [...AppState.vault.entries].filter(e => !e.deletedAt).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="act-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <h1 class="font-bold text-base">Activity &amp; Timeline</h1>
        <div class="w-9"></div>
      </header>
      <main class="flex-1 p-4 space-y-3 max-w-lg mx-auto w-full pb-24">
        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
          ${entries.slice(0, 25).map(e => {
            const prof = AppState.vault.profiles.find(p => p.id === e.profileId);
            return `
              <div data-act-open="${esc(e.id)}" class="cursor-pointer p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-700/30">
                <div class="flex items-center gap-3 min-w-0">
                  ${renderEntryIcon(e.icon, 'w-9 h-9')}
                  <div class="min-w-0">
                    <p class="font-semibold text-sm truncate">${esc(e.name)}</p>
                    <p class="text-xs text-slate-500 truncate">${esc(prof?.name || '')} • ${(e.history || []).length + 1} version(s)</p>
                  </div>
                </div>
                <span class="text-[11px] text-slate-400 shrink-0">${formatRelTime(e.updatedAt)}</span>
              </div>
            `;
          }).join('')}
        </div>
      </main>
      ${renderBottomNavBar('home')}
    `;
    bindBottomNavBar();
    document.getElementById('act-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.querySelectorAll('[data-act-open]').forEach(el => {
      el.onclick = () => {
        const e = AppState.vault.entries.find(x => x.id === el.dataset.actOpen);
        if (e) { AppState.activeProfileId = e.profileId; AppState.activeEntryId = e.id; AppState.screen = 'entry_detail'; render(); }
      };
    });
  }

  function renderNotificationsScreen() {
    const app = document.getElementById('app');
    const allEntries = AppState.vault.entries.filter(e => !e.deletedAt);
    const alerts = getExpiryAlerts(allEntries);
    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="notif-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <h1 class="font-bold text-base">Renewal Alerts &amp; Notifications</h1>
        <div class="w-9"></div>
      </header>
      <main class="flex-1 p-4 space-y-3 max-w-xl mx-auto w-full pb-24">
        ${alerts.length === 0 ? `
          <div class="p-8 text-center bg-white dark:bg-surface-800 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm text-slate-500">
            No upcoming expiries within 30 days. Everything is up to date!
          </div>
        ` : alerts.map(a => {
          const prof = AppState.vault.profiles.find(p => p.id === a.entry.profileId);
          return `
            <div data-open-alert="${esc(a.entry.id)}" class="cursor-pointer p-4 rounded-2xl bg-white dark:bg-surface-800 border border-amber-500/30 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                ${renderEntryIcon(a.entry.icon, 'w-11 h-11')}
                <div class="min-w-0">
                  <p class="font-semibold text-sm truncate">${esc(a.entry.name)}</p>
                  <p class="text-xs text-slate-500 truncate">${esc(prof?.name || '')} • ${esc(a.label)} (${esc(a.dateStr)})</p>
                </div>
              </div>
              <span class="px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${a.daysLeft <= 0 ? 'bg-rose-500/15 text-rose-500' : 'bg-amber-500/15 text-amber-500'}">
                ${a.daysLeft <= 0 ? 'Expired' : `${a.daysLeft}d left`}
              </span>
            </div>
          `;
        }).join('')}
      </main>
      ${renderBottomNavBar('notifications')}
    `;
    document.getElementById('notif-back').onclick = () => { AppState.screen = 'home'; render(); };
    document.querySelectorAll('[data-open-alert]').forEach(el => {
      el.onclick = () => {
        const e = AppState.vault.entries.find(x => x.id === el.getAttribute('data-open-alert'));
        if (e) { AppState.activeProfileId = e.profileId; AppState.activeEntryId = e.id; AppState.screen = 'entry_detail'; render(); }
      };
    });
    bindBottomNavBar();
  }

  function render() {
    if (!AppState.unlocked) return renderAuthScreen();
    switch (AppState.screen) {
      case 'users_list': return renderUsersListScreen();
      case 'quick_view': return renderQuickViewScreen();
      case 'vault': return renderVaultScreen();
      case 'entry_detail': return renderEntryDetailScreen();
      case 'settings': return renderSettingsScreen();
      case 'global_search': return renderGlobalSearchScreen();
      case 'import_export': return renderImportExportScreen();
      case 'ladang_view': return renderLadangScreen();
      case 'jewelry_view': return renderJewelryScreen();
      case 'shopping_view': return renderShoppingScreen();
      case 'vehicles_view': return renderVehiclesGalleryScreen();
      case 'expenses_view': return renderExpensesScreen();
      case 'checklists_view': return renderChecklistsHubScreen();
      case 'activity_view': return renderActivityScreen();
      case 'notifications': return renderNotificationsScreen();
      default: return renderHomeScreen();
    }
  }

  function ensureDefaultCategoriesAndTemplates() {
    if (!AppState.vault) return;
    AppState.vault.categories = AppState.vault.categories.filter(c => c.id !== 'cat_vehicles_car' && c.id !== 'cat_vehicles_moto');
    const idTpl = DEFAULT_TEMPLATES.find(t => t.id === 'tpl_identity');
    const exIdTpl = AppState.vault.templates.findIndex(t => t.id === 'tpl_identity');
    if (idTpl && exIdTpl >= 0) AppState.vault.templates[exIdTpl] = JSON.parse(JSON.stringify(idTpl));
    const vTpl = DEFAULT_TEMPLATES.find(t => t.id === 'tpl_vehicle');
    const exVTpl = AppState.vault.templates.findIndex(t => t.id === 'tpl_vehicle');
    if (vTpl && exVTpl >= 0) AppState.vault.templates[exVTpl] = JSON.parse(JSON.stringify(vTpl));
    if (!AppState.vault) return;
    DEFAULT_CATEGORIES.forEach(dc => {
      if (!AppState.vault.categories.some(c => c.id === dc.id)) AppState.vault.categories.push(JSON.parse(JSON.stringify(dc)));
    });
    DEFAULT_TEMPLATES.forEach(dt => {
      if (!AppState.vault.templates.some(t => t.id === dt.id)) AppState.vault.templates.push(JSON.parse(JSON.stringify(dt)));
    });
  }

  async function boot() {
    AppState.meta = await Storage.get('vault_meta');
    if (AppState.meta && AppState.meta.devMode) {
      try {
        const salt = CryptoEngine.fromBase64(AppState.meta.salt);
        const key = await CryptoEngine.deriveKey('PROTOTYPE_DEV_MODE_KEY', salt, 10000);
        const encVault = await Storage.get('vault_enc');
        AppState.masterKey = key;
        AppState.vault = encVault ? await CryptoEngine.decryptJSON(encVault, key) : createEmptyVault();
        ensureDefaultCategoriesAndTemplates();
        AppState.unlocked = true;
        AppState.viewMode = AppState.vault.settings?.viewMode || 'list';
        AppState.screen = 'home';
        applyTheme();
        resetAutoLock();
      } catch {}
    }
    render();
  }

  boot();
})();
