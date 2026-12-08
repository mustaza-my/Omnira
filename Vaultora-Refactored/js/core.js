/*
 * Vaultora core services: cryptography and encrypted browser persistence.
 * Keep storage keys and payload formats stable; changing either needs a migration.
 */
(() => {
  'use strict';

  const CryptoEngine = {
    PBKDF2_ITERATIONS: 600000,
    enc: new TextEncoder(),
    dec: new TextDecoder(),

    randomBytes(len) {
      const bytes = new Uint8Array(len);
      crypto.getRandomValues(bytes);
      return bytes;
    },

    toBase64(bytes) {
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
      }
      return btoa(binary);
    },

    fromBase64(value) {
      const binary = atob(value);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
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

    async encryptJSON(value, key) {
      const iv = this.randomBytes(12);
      const plaintext = this.enc.encode(JSON.stringify(value));
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
      return {
        v: 1,
        alg: 'AES-256-GCM',
        iv: this.toBase64(iv),
        ct: this.toBase64(new Uint8Array(ciphertext))
      };
    },

    async decryptJSON(payload, key) {
      const iv = this.fromBase64(payload.iv);
      const ciphertext = this.fromBase64(payload.ct);
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
      return JSON.parse(this.dec.decode(plaintext));
    },

    async sha1Hex(value) {
      const digest = await crypto.subtle.digest('SHA-1', this.enc.encode(value));
      return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    },

    generateRecoveryKey() {
      const bytes = this.randomBytes(24);
      const hex = Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      return hex.match(/.{1,6}/g).join('-');
    },

    generatePassword(options) {
      const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const lower = 'abcdefghijklmnopqrstuvwxyz';
      const numbers = '0123456789';
      const symbols = '!@#$%^&*()-_=+[]{};:,.<>?';
      let pool = '';
      if (options.upper) pool += upper;
      if (options.lower) pool += lower;
      if (options.numbers) pool += numbers;
      if (options.symbols) pool += symbols;
      if (options.exclude) {
        const excluded = new Set(options.exclude.split(''));
        pool = pool.split('').filter(character => !excluded.has(character)).join('');
      }
      if (!pool) pool = lower + numbers;
      const length = Math.max(4, Math.min(128, options.length || 16));
      const randomValues = new Uint32Array(length);
      crypto.getRandomValues(randomValues);
      let password = '';
      for (let i = 0; i < length; i++) password += pool[randomValues[i] % pool.length];
      return password;
    }
  };

  const Storage = {
    DB_NAME: 'PersonalVaultDB_v1',
    STORE: 'vault_store',
    db: null,

    async init() {
      if (this.db) return;
      return new Promise((resolve) => {
        try {
          const request = indexedDB.open(this.DB_NAME, 1);
          request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(this.STORE)) db.createObjectStore(this.STORE);
          };
          request.onsuccess = (event) => { this.db = event.target.result; resolve(); };
          request.onerror = () => resolve();
        } catch { resolve(); }
      });
    },

    async get(key) {
      await this.init();
      if (this.db) {
        return new Promise((resolve) => {
          try {
            const transaction = this.db.transaction(this.STORE, 'readonly');
            const request = transaction.objectStore(this.STORE).get(key);
            request.onsuccess = () => resolve(request.result ?? null);
            request.onerror = () => resolve(this._lsGet(key));
          } catch { resolve(this._lsGet(key)); }
        });
      }
      return this._lsGet(key);
    },

    async set(key, value) {
      await this.init();
      if (this.db) {
        return new Promise((resolve) => {
          try {
            const transaction = this.db.transaction(this.STORE, 'readwrite');
            transaction.objectStore(this.STORE).put(value, key);
            transaction.oncomplete = () => resolve(true);
            transaction.onerror = () => { this._lsSet(key, value); resolve(true); };
          } catch { this._lsSet(key, value); resolve(true); }
        });
      }
      this._lsSet(key, value);
      return true;
    },

    _lsGet(key) {
      try {
        const value = localStorage.getItem('pv_' + key);
        return value ? JSON.parse(value) : null;
      } catch { return null; }
    },

    _lsSet(key, value) {
      try { localStorage.setItem('pv_' + key, JSON.stringify(value)); } catch {}
    }
  };

  window.VaultoraCore = { CryptoEngine, Storage };
})();
