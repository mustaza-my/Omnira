/*
 * VAULTORA — APPLICATION ENTRY POINT
 * ---------------------------------------------------------------------------
 * Architecture
 *   js/core.js            Cryptography and encrypted browser persistence
 *   js/config.js          Static app data, icons, categories, and templates
 *   js/state.js           Runtime state, vault persistence, and auto-lock
 *   js/sample-data.js     Fictional, test-safe Dev Mode sample-vault content
 *   js/ui.js              Shared rendering, modal, clipboard, and image helpers
 *   js/app.js             Feature screens and bootstrap
 *
 * Maintenance notes
 *   - Keep DOM rendering inside the screen renderer functions.
 *   - Keep reusable operations in the helper/domain sections above the screens.
 *   - Route persistence through Storage and saveVault() rather than writing
 *     directly to browser storage from feature screens.
 *   - Preserve the existing vault data shape unless a migration is added.
 *   - Keep encryption payloads and storage keys stable unless a migration is added.
 */

(() => {
  'use strict';

  const { CryptoEngine, Storage } = window.VaultoraCore;
  let introCompletedThisSession = false;

  const {
    HERO_BG_IMG,
    VAULTORA_LOGO_IMG,
    uid,
    nowISO,
    SVG_ICONS,
    iconSvg,
    PREDEFINED_APPS,
    ICON_SUGGESTION_KEYWORDS,
    MY_BANKS_DB,
    MY_STORES_DB,
    MY_PLACES_DB,
    MY_INSURERS_DB,
    CATEGORY_INPUT_SUGGESTIONS,
    CATEGORY_ALLOWED_BRANDS,
    VEHICLE_QUICK_FILL_DB,
    matchVehicleQuickFill,
    suggestIconFromDatabase,
    DEFAULT_CATEGORIES,
    DEFAULT_TEMPLATES,
    FIELD_TYPES,
    SENSITIVE_FIELD_TYPES
  } = window.VaultoraConfig;

  const { showToast } = window.VaultoraUI;
  const { AppState, createEmptyVault, saveVault, saveMeta, resetAutoLock, lockVault } = window.VaultoraState({
    CryptoEngine, Storage, DEFAULT_CATEGORIES, DEFAULT_TEMPLATES, showToast, render
  });
  const {
    esc,
    openModal,
    closeModal,
    copySensitive,
    openImageCropperModal,
    renderPlaceholderArt,
    renderEntryIcon,
    renderProfileAvatar,
    passwordStrength
  } = window.VaultoraUI.createUI({ AppState, iconSvg, SVG_ICONS, PREDEFINED_APPS });
  const { generateDevRandomUsers, loadSampleDataIntoVault } = window.VaultoraSampleData({ AppState, uid, nowISO });

  // =========================================================================
  // 1. AUTHENTICATION & LOCK / SETUP SCREENS
  // =========================================================================
  function renderAuthScreen() {
    const app = document.getElementById('app');
    if (!AppState.meta && !hasSeenIntro()) return renderIntroScreen();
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

    function hasSeenIntro() {
      if (introCompletedThisSession) return true;
      try { return localStorage.getItem('vaultora_intro_seen') === '1'; }
      catch { return false; }
    }

    function completeIntro() {
      introCompletedThisSession = true;
      try { localStorage.setItem('vaultora_intro_seen', '1'); }
      catch (error) { console.warn('Could not save the Vaultora intro preference.', error); }
      renderAuthScreen();
    }

    function renderIntroScreen() {
      const app = document.getElementById('app');
      app.innerHTML = `
        <main class="intro-screen relative flex-1 flex items-center justify-center p-5 overflow-hidden">
          <div class="intro-glow absolute -top-20 -right-20 w-72 h-72 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none"></div>
          <div class="intro-glow intro-glow-delay absolute -bottom-24 -left-20 w-80 h-80 rounded-full bg-indigo-400/15 blur-3xl pointer-events-none"></div>
          <section class="intro-card relative z-10 w-full max-w-lg p-7 sm:p-9 rounded-[2rem] bg-white/90 dark:bg-surface-800/90 border border-slate-200 dark:border-white/10 shadow-2xl backdrop-blur-xl">
            <div class="flex items-center justify-center">
              <img src="${VAULTORA_LOGO_IMG}" alt="Vaultora" class="w-16 h-16 rounded-2xl object-cover shadow-lg shadow-emerald-500/20 border border-emerald-500/30" />
            </div>
            <p class="mt-6 text-center text-xs font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">Welcome to Vaultora</p>
            <h1 class="mt-2 text-center text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">Everything.<br /><span class="text-emerald-500">Organised.</span> Secured.</h1>
            <p class="mt-4 text-center text-sm leading-6 text-slate-600 dark:text-slate-300">A calmer place for the details that make up everyday life: your accounts, important documents, property, belongings, and plans.</p>
            <div class="mt-7 grid gap-3">
              <div class="intro-feature flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/5">
                <span class="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">${iconSvg('grid', 'w-5 h-5')}</span>
                <span><strong class="block text-sm">Keep life together</strong><span class="text-xs text-slate-500">Simple spaces for people, land, and things.</span></span>
              </div>
              <div class="intro-feature flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/5">
                <span class="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">${iconSvg('shield', 'w-5 h-5')}</span>
                <span><strong class="block text-sm">Private by design</strong><span class="text-xs text-slate-500">Vault data is encrypted before it is saved.</span></span>
              </div>
            </div>
            <p class="mt-5 text-[11px] leading-5 text-slate-500 text-center">Your master password cannot be recovered. Keep it safe and make a backup when your vault is set up.</p>
            <button id="intro-start" class="intro-cta mt-6 w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-lg shadow-emerald-600/25">Get started <span aria-hidden="true">→</span></button>
            <button id="intro-skip" class="mt-3 w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">Skip introduction</button>
          </section>
        </main>
      `;
      document.getElementById('intro-start').onclick = completeIntro;
      document.getElementById('intro-skip').onclick = completeIntro;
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
        ensureDefaultCategoriesAndTemplates();
        await saveVault();
        AppState.viewMode = decVault.settings?.viewMode || 'list';
        AppState.sortBy = decVault.settings?.sortBy || 'name_asc';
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
      AppState.unlocked = true;
      ensureDefaultCategoriesAndTemplates();
      await saveVault();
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
  // 2. HOME SCREEN — PROFILE MANAGEMENT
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
    const landRecordCount = ladangList.reduce((total, profile) => total + getProfileEntries(profile.id).length, 0);
    const assetRecordCount = jewelryList.reduce((total, profile) => total + getProfileEntries(profile.id).length, 0);

    const shopUnbought = (AppState.vault.assetShoppingList || []).filter(item => !item.bought);
    app.innerHTML = `
      <div class="relative overflow-hidden px-4 pt-5 pb-5 border-b border-slate-200/80 dark:border-white/10 bg-gradient-to-br from-white via-slate-50 to-emerald-50/70 dark:from-surface-950 dark:via-surface-950 dark:to-emerald-950/25">
        <div class="absolute -top-24 right-0 w-64 h-64 rounded-full bg-emerald-400/10 dark:bg-emerald-400/10 blur-3xl pointer-events-none"></div>
        <div class="relative z-10">
        <div class="flex items-center justify-between max-w-lg mx-auto">
          <div class="flex items-center gap-2.5">
            <img src="${VAULTORA_LOGO_IMG}" alt="Vaultora Logo" class="w-9 h-9 rounded-xl object-cover shadow-lg shadow-emerald-500/25 border border-emerald-500/30 shrink-0" />
            <div>
              <h1 class="text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">Vaultora</h1>
              <p class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">Everything. Organised. Secured.</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <button id="btn-import-export" title="Import & Export" class="p-2 rounded-xl bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 transition">${iconSvg('download', 'w-4 h-4')}</button>
            <button id="btn-emergency-lock" title="Lock Vault" class="p-2 rounded-xl bg-rose-500/15 text-rose-500 dark:text-rose-400 border border-rose-500/20 transition">${iconSvg('lock', 'w-4 h-4')}</button>
          </div>
        </div>

        <section class="max-w-lg mx-auto mt-5">
          <div class="flex items-end justify-between mb-3 px-0.5">
            <div>
              <h2 class="text-base font-bold text-slate-900 dark:text-white">Your spaces</h2>
              <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">Your main sections</p>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
          <button id="tile-users" class="p-4 min-h-[82px] rounded-2xl bg-white/90 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 hover:border-indigo-400/60 hover:shadow-md flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-11 h-11 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">${iconSvg('user', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">Users</p>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1">${usersList.length ? `${usersList.length} users` : 'Add your first user'}</p>
            </div>
          </button>
          <button id="tile-ladang" class="p-4 min-h-[82px] rounded-2xl bg-white/90 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 hover:border-emerald-400/60 hover:shadow-md flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">${iconSvg('folder', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">Land</p>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1">${landRecordCount ? `${landRecordCount} ${landRecordCount === 1 ? 'land title' : 'land titles'}` : ladangList.length ? 'Add your first land' : 'Set up land records'}</p>
            </div>
          </button>
          <button id="tile-jewelry" class="p-4 min-h-[82px] rounded-2xl bg-white/90 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 hover:border-amber-400/60 hover:shadow-md flex items-center gap-3 text-left transition shadow-sm dark:shadow-none">
            <div class="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">${iconSvg('gem', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">Assets</p>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1">${assetRecordCount ? `${assetRecordCount} ${assetRecordCount === 1 ? 'item' : 'items'}` : jewelryList.length ? 'Add your first item' : 'Set up your asset collection'}</p>
            </div>
          </button>
          <button id="tile-more" class="p-4 min-h-[82px] rounded-2xl bg-white/70 dark:bg-white/[0.035] border border-dashed border-slate-300 dark:border-white/15 hover:border-slate-400 hover:shadow-sm flex items-center gap-3 text-left transition">
            <div class="w-11 h-11 rounded-xl bg-slate-500/10 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">${iconSvg('grid', 'w-5 h-5')}</div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white leading-tight">All Spaces</p>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1">Browse every profile</p>
            </div>
          </button>
          </div>
        </div>

        <!-- Secondary shortcuts -->
        <div class="max-w-lg mx-auto mt-4">
        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 px-0.5">Quick actions</p>
        <div class="grid grid-cols-2 gap-2">
          <button id="utool-shopping" class="min-h-[62px] p-3 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-emerald-50 dark:hover:bg-emerald-500/10 active:scale-[0.98] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex items-center gap-2.5 text-left transition">
            <span class="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">${iconSvg('cart', 'w-4 h-4')}</span>
            <span class="min-w-0"><span class="block text-xs font-bold leading-tight">Shopping</span><span class="block text-[10px] text-slate-500 dark:text-slate-400 mt-1">${shopUnbought.length ? `${shopUnbought.length} items left` : 'List is clear'}</span></span>
          </button>
          <button id="utool-reminders" class="min-h-[62px] p-3 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-amber-50 dark:hover:bg-amber-500/10 active:scale-[0.98] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex items-center gap-2.5 text-left transition">
            <span class="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">${iconSvg('bell', 'w-4 h-4')}</span>
            <span class="min-w-0"><span class="block text-xs font-bold leading-tight">Alerts</span><span class="block text-[10px] text-slate-500 dark:text-slate-400 mt-1">View reminders</span></span>
          </button>
          <button id="utool-expenses" class="min-h-[62px] p-3 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-sky-50 dark:hover:bg-sky-500/10 active:scale-[0.98] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex items-center gap-2.5 text-left transition">
            <span class="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">${iconSvg('wallet', 'w-4 h-4')}</span>
            <span class="min-w-0"><span class="block text-xs font-bold leading-tight">Expenses</span><span class="block text-[10px] text-slate-500 dark:text-slate-400 mt-1">Track spending</span></span>
          </button>
          <button id="utool-checklists" class="min-h-[62px] p-3 rounded-2xl bg-white dark:bg-white/[0.06] hover:bg-emerald-50 dark:hover:bg-emerald-500/10 active:scale-[0.98] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex items-center gap-2.5 text-left transition">
            <span class="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">${iconSvg('check', 'w-4 h-4')}</span>
            <span class="min-w-0"><span class="block text-xs font-bold leading-tight">Tasks</span><span class="block text-[10px] text-slate-500 dark:text-slate-400 mt-1">Check your lists</span></span>
          </button>
        </div>
        <button id="utool-activity" class="hidden"></button>
        </div>
        </div>
      </div>

      <main class="flex-1 p-4 space-y-5 max-w-lg mx-auto w-full pb-24">
        <!-- Recent Activity -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="font-bold text-sm text-slate-800 dark:text-slate-200">Recent records</h2>
            <button id="btn-global-search" class="text-xs font-semibold text-emerald-600 dark:text-emerald-400">See all →</button>
          </div>
          ${recent.length === 0 ? `
            <div class="p-6 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-white/10 space-y-3">
              <p class="text-xs text-slate-400">No records yet. Tap Users, Land, or Assets above to start.</p>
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
              Add Sample Profiles (2-5)
            </button>
          </div>
        ` : ''}
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('btn-import-export').onclick = () => { AppState.screen = 'import_export'; render(); };
    document.getElementById('btn-emergency-lock').onclick = () => lockVault('Vault locked.');
    document.getElementById('btn-global-search').onclick = () => { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); };

    const goUsers = () => { AppState.homeTab = 'user'; AppState.screen = 'users_list'; render(); };
    const goLadang = () => {
      AppState.activeProfileId = ladangList[0]?.id || null;
      AppState.screen = 'ladang_view';
      render();
    };
    const goJewelry = () => {
      AppState.activeProfileId = jewelryList[0]?.id || null;
      AppState.screen = 'jewelry_view';
      render();
    };

    document.getElementById('tile-users').onclick = goUsers;
    document.getElementById('tile-ladang').onclick = goLadang;
    document.getElementById('tile-jewelry').onclick = goJewelry;
    document.getElementById('tile-more').onclick = () => { AppState.homeTab = 'all'; AppState.screen = 'users_list'; render(); };
    document.getElementById('utool-shopping').onclick = () => { AppState.screen = 'shopping_view'; render(); };
    document.getElementById('utool-reminders').onclick = () => { AppState.screen = 'notifications'; render(); };
    document.getElementById('utool-expenses').onclick = () => { AppState.screen = 'expenses_view'; render(); };
    document.getElementById('utool-checklists').onclick = () => { AppState.screen = 'checklists_view'; render(); };
    document.getElementById('utool-activity').onclick = () => { AppState.screen = 'activity_view'; render(); };

    const newP = document.getElementById('btn-new-profile');
    if (newP) newP.onclick = () => openProfileModal(null);
    const devRandBtn = document.getElementById('btn-dev-rand-users');
    if (devRandBtn) devRandBtn.onclick = async () => {
      const addedCount = generateDevRandomUsers(5);
      await saveVault();
      showToast(`Added ${addedCount} fictional sample profiles with test-safe records. Existing vault data was kept.`, 'success');
      render();
    };
    document.querySelectorAll('[data-home-recent]').forEach(el => {
      el.onclick = () => {
        const e = AppState.vault.entries.find(x => x.id === el.getAttribute('data-home-recent'));
        if (e) openEntryDetail(e.id);
      };
    });
  }

  function renderUsersListScreen() {
    const app = document.getElementById('app');
    const filterType = AppState.homeTab || 'user';
    const profiles = AppState.vault.profiles
      .filter(p => !p.archived && (filterType === 'all' ? true : (p.spaceType || 'user') === filterType))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const userSelectionMode = filterType === 'user' && AppState.userSelectionMode;
    const selectedUserIds = AppState.selectedUserIds;
    const selectedVisibleUsers = profiles.filter(profile => selectedUserIds.has(profile.id));
    const titleMap = { user: 'Users', ladang: 'Land & Property', jewelry: 'Assets', all: 'All Spaces' };
    const createLabelMap = { user: 'User', ladang: 'Land Space', jewelry: 'Asset Collection', other: 'Custom Space', all: 'Space' };
    const subtitle = filterType === 'user' ? 'Personal profiles and records' : filterType === 'all' ? 'Manage your spaces' : 'Manage this section';

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="ul-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base">${titleMap[filterType] || 'Users'}</h1>
          <p class="text-[11px] text-slate-500">${subtitle}</p>
        </div>
        <div class="flex items-center gap-1">
          ${filterType === 'user' ? `<button id="ul-select-toggle" class="px-2 py-1.5 rounded-lg text-[11px] font-semibold ${userSelectionMode ? 'text-indigo-500 bg-indigo-500/10' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'}">${userSelectionMode ? 'Done' : 'Select'}</button>` : ''}
          ${filterType === 'user' ? `<button id="ul-advanced" class="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800">Advanced</button>` : ''}
          <button id="ul-add-top" aria-label="Create ${createLabelMap[filterType] || 'Space'}" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('plus', 'w-5 h-5')}</button>
        </div>
      </header>

      <main class="flex-1 p-4 space-y-3 max-w-lg mx-auto w-full pb-24">
        ${userSelectionMode ? `
          <div class="flex items-center justify-between gap-3 px-1 pb-1">
            <p class="text-xs text-slate-500">${selectedVisibleUsers.length} selected</p>
            <div class="flex items-center gap-3">
              <button id="ul-select-all" class="text-xs font-semibold text-indigo-500">Select all</button>
              <button id="ul-clear-selection" ${selectedVisibleUsers.length ? '' : 'disabled'} class="text-xs font-semibold text-slate-500 disabled:opacity-40">Clear</button>
            </div>
          </div>
        ` : ''}
        ${profiles.map(p => {
          const cnt = AppState.vault.entries.filter(e => e.profileId === p.id && !e.deletedAt).length;
          return `
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-3">
              ${userSelectionMode ? `<label class="flex items-center justify-center w-7 h-10 shrink-0 cursor-pointer" aria-label="Select ${esc(p.name)} for deletion"><input type="checkbox" data-ul-select="${esc(p.id)}" ${selectedUserIds.has(p.id) ? 'checked' : ''} class="w-5 h-5 accent-indigo-500" /></label>` : ''}
              <div data-ul-open="${esc(p.id)}" class="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer">
                ${renderProfileAvatar(p, 'w-14 h-14', 'rounded-2xl')}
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
          + Create ${createLabelMap[filterType] || 'Space'}
        </button>
        ${userSelectionMode ? `
          <div class="sticky bottom-20 z-10 rounded-2xl bg-slate-900/95 dark:bg-surface-800/95 border border-slate-700 shadow-xl p-3 flex items-center justify-between gap-3 backdrop-blur">
            <span class="text-xs text-slate-300">${selectedVisibleUsers.length} selected</span>
            <button id="ul-delete-selected" ${selectedVisibleUsers.length ? '' : 'disabled'} class="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold disabled:opacity-40">Delete selected</button>
          </div>
        ` : ''}
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('ul-back').onclick = () => { AppState.screen = 'home'; render(); };
    const openNew = () => openProfileModal(null, filterType !== 'all' ? { spaceType: filterType, fixedSpaceType: filterType } : null);
    document.getElementById('ul-add-top').onclick = openNew;
    document.getElementById('ul-create-btn').onclick = openNew;
    const advancedButton = document.getElementById('ul-advanced');
    if (advancedButton) advancedButton.onclick = openUsersAdvancedMenu;
    const selectToggle = document.getElementById('ul-select-toggle');
    if (selectToggle) selectToggle.onclick = () => {
      AppState.userSelectionMode = !AppState.userSelectionMode;
      if (!AppState.userSelectionMode) AppState.selectedUserIds.clear();
      render();
    };
    const selectAllButton = document.getElementById('ul-select-all');
    if (selectAllButton) selectAllButton.onclick = () => {
      profiles.forEach(profile => selectedUserIds.add(profile.id));
      render();
    };
    const clearSelectionButton = document.getElementById('ul-clear-selection');
    if (clearSelectionButton) clearSelectionButton.onclick = () => {
      profiles.forEach(profile => selectedUserIds.delete(profile.id));
      render();
    };
    document.querySelectorAll('[data-ul-select]').forEach(input => {
      input.onchange = event => {
        event.stopPropagation();
        if (input.checked) selectedUserIds.add(input.dataset.ulSelect);
        else selectedUserIds.delete(input.dataset.ulSelect);
        render();
      };
      input.onclick = event => event.stopPropagation();
    });
    const deleteSelectedButton = document.getElementById('ul-delete-selected');
    if (deleteSelectedButton) deleteSelectedButton.onclick = () => confirmDeleteSelectedUsers(selectedVisibleUsers);
    document.querySelectorAll('[data-ul-open]').forEach(el => {
      el.onclick = () => tryOpenProfile(el.getAttribute('data-ul-open'), 'quick_view');
    });
    document.querySelectorAll('[data-ul-edit]').forEach(el => {
      el.onclick = () => openProfileModal(el.getAttribute('data-ul-edit'));
    });
  }

  function openUsersAdvancedMenu() {
    const userProfiles = AppState.vault.profiles.filter(profile => (profile.spaceType || 'user') === 'user');
    openModal(`
      <h2 class="text-lg font-bold mb-1">Advanced user tools</h2>
      <p class="text-xs text-slate-500 mb-4">Manage user profiles in batches. These are vault profiles, not sign-in accounts.</p>
      <div class="space-y-2">
        <button id="users-bulk-create" class="w-full p-3 rounded-xl bg-indigo-600 text-white text-sm font-semibold text-left">Bulk Create Users</button>
        <button id="users-delete-all" ${userProfiles.length ? '' : 'disabled'} class="w-full p-3 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20 text-sm font-semibold text-left disabled:opacity-40">Delete All Users (${userProfiles.length})</button>
      </div>
      <button id="users-advanced-close" class="w-full mt-3 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
    `);
    document.getElementById('users-bulk-create').onclick = openBulkCreateUsersModal;
    document.getElementById('users-delete-all').onclick = confirmDeleteAllUsers;
    document.getElementById('users-advanced-close').onclick = closeModal;
  }

  function openBulkCreateUsersModal() {
    openModal(`
      <h2 class="text-lg font-bold mb-1">Bulk Create Users</h2>
      <p class="text-xs text-slate-500 mb-4">Add up to 50 blank user profiles. Enter one name per line; no sample credentials or records are created.</p>
      <form id="bulk-users-form" class="space-y-3">
        <textarea id="bulk-users-names" required rows="6" placeholder="Alex Morgan&#10;Jordan Lee&#10;Casey Rivera"
          class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm resize-y"></textarea>
        <div class="flex gap-2">
          <button type="button" id="bulk-users-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-medium">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Create Users</button>
        </div>
      </form>
    `);
    document.getElementById('bulk-users-cancel').onclick = closeModal;
    document.getElementById('bulk-users-form').onsubmit = async event => {
      event.preventDefault();
      const submittedNames = document.getElementById('bulk-users-names').value
        .split(/\r?\n/)
        .map(name => name.trim())
        .filter(Boolean);
      if (!submittedNames.length) return showToast('Enter at least one user name.', 'error');
      if (submittedNames.some(name => name.length > 80)) return showToast('Each name must be 80 characters or fewer.', 'error');

      const uniqueNames = [];
      const seenNames = new Set();
      submittedNames.forEach(name => {
        const key = name.toLowerCase();
        if (!seenNames.has(key)) {
          seenNames.add(key);
          uniqueNames.push(name);
        }
      });
      if (uniqueNames.length > 50) return showToast('Create up to 50 users at a time.', 'error');

      const existingNames = new Set(AppState.vault.profiles
        .filter(profile => (profile.spaceType || 'user') === 'user')
        .map(profile => String(profile.name || '').trim().toLowerCase()));
      const namesToCreate = uniqueNames.filter(name => !existingNames.has(name.toLowerCase()));
      if (!namesToCreate.length) return showToast('Those user names already exist.', 'info');

      const colors = ['#6366f1', '#10b981', '#ec4899', '#f59e0b', '#06b6d4', '#8b5cf6'];
      const nextOrder = AppState.vault.profiles.reduce((maxOrder, profile) => Math.max(maxOrder, Number(profile.order) || 0), -1) + 1;
      const createdAt = nowISO();
      const newProfiles = namesToCreate.map((name, index) => ({
        id: uid(), name, description: '', color: colors[index % colors.length], avatar: '', spaceType: 'user',
        iconEmoji: '', pinHash: '', archived: false, order: nextOrder + index, createdAt, emails: []
      }));
      AppState.vault.profiles.push(...newProfiles);
      await saveVault();
      closeModal();
      const skipped = submittedNames.length - newProfiles.length;
      showToast(`Created ${newProfiles.length} user${newProfiles.length === 1 ? '' : 's'}${skipped ? `; skipped ${skipped} duplicate name${skipped === 1 ? '' : 's'}` : ''}.`, 'success');
      render();
    };
  }

  function confirmDeleteAllUsers() {
    const userProfiles = AppState.vault.profiles.filter(profile => (profile.spaceType || 'user') === 'user');
    if (!userProfiles.length) return showToast('There are no users to delete.', 'info');
    confirmDeleteUserProfiles(userProfiles, 'Delete All Users?', 'Delete All Users');
  }

  function confirmDeleteSelectedUsers(userProfiles) {
    if (!userProfiles.length) return showToast('Select at least one user to delete.', 'info');
    confirmDeleteUserProfiles(userProfiles, 'Delete Selected Users?', 'Delete Selected Users');
  }

  function confirmDeleteUserProfiles(userProfiles, title, actionLabel) {
    const userIds = new Set(userProfiles.map(profile => profile.id));
    const userEntries = AppState.vault.entries.filter(entry => userIds.has(entry.profileId));
    openModal(`
      <h2 class="text-lg font-bold text-rose-500 mb-2">${esc(title)}</h2>
      <p class="text-sm text-slate-600 dark:text-slate-300 mb-4">
        This permanently deletes <strong>${userProfiles.length}</strong> user ${userProfiles.length === 1 ? 'profile' : 'profiles'} and their <strong>${userEntries.length}</strong> records, including Trash. Land and Assets spaces will not be affected.
      </p>
      <div class="flex gap-2">
        <button id="delete-users-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 font-medium text-sm">Cancel</button>
        <button id="delete-users-confirm" class="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-semibold text-sm">${esc(actionLabel)}</button>
      </div>
    `);
    document.getElementById('delete-users-cancel').onclick = closeModal;
    document.getElementById('delete-users-confirm').onclick = async () => {
      const userIdsToDelete = new Set(userProfiles.map(profile => profile.id));
      const deletedEntryIds = new Set(userEntries.map(entry => entry.id));
      AppState.vault.profiles = AppState.vault.profiles.filter(profile => !userIdsToDelete.has(profile.id));
      AppState.vault.entries = AppState.vault.entries.filter(entry => !userIdsToDelete.has(entry.profileId));
      userIdsToDelete.forEach(id => AppState.selectedUserIds.delete(id));
      if (userIdsToDelete.has(AppState.activeProfileId)) AppState.activeProfileId = null;
      if (deletedEntryIds.has(AppState.activeEntryId)) AppState.activeEntryId = null;
      await saveVault();
      closeModal();
      AppState.userSelectionMode = false;
      AppState.selectedUserIds.clear();
      showToast(`Deleted ${userProfiles.length} user ${userProfiles.length === 1 ? 'profile' : 'profiles'} and their records.`, 'success');
      render();
    };
  }

  function openAboutModal() {
    openModal(`
      <div class="space-y-4">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
            ${iconSvg('shield', 'w-6 h-6')}
          </div>
          <div>
            <h2 class="text-lg font-bold">Vaultora Web</h2>
            <p class="text-xs font-semibold text-indigo-400">Everything. Organised. Secured.</p>
          </div>
        </div>

        <div class="p-3.5 rounded-2xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>Vaultora is a personal information organizer designed to keep important digital and everyday records together in one place. The web prototype organizes items like logins, bank accounts, cards, identity details, vehicle records, subscriptions, and Wi-Fi information, with support for separate profiles such as personal and family. Less searching through scattered notes and apps—more confidence that important information is organized and protected.</p>
        </div>

        <div class="space-y-2 text-xs">
          <p class="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Your Digital World, Organised</p>
          <ul class="space-y-1.5 text-slate-600 dark:text-slate-300">
            <li>• <strong>Users:</strong> Personal profiles, identity information, vehicles, accounts and documents.</li>
            <li>• <strong>Land &amp; Property:</strong> Keep property details, documents, maintenance and land records together.</li>
            <li>• <strong>Assets:</strong> Organise belongings, valuables, photos, receipts and notes in a simple list.</li>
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

        <p class="text-center text-[11px] font-semibold text-slate-400">Vaultora Web — Everything. Organised. Secured.</p>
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
    const fixedSpaceType = draftOverride?.fixedSpaceType || (p ? (p.spaceType || 'user') : null);
    const sectionSpace = fixedSpaceType === 'ladang' || fixedSpaceType === 'jewelry';
    const spaceLabels = { user: 'User', ladang: 'Land Space', jewelry: 'Asset Collection', other: 'Custom Space' };
    const modalTitle = p
      ? `Edit ${spaceLabels[fixedSpaceType] || 'Space'}`
      : fixedSpaceType ? `Create ${spaceLabels[fixedSpaceType] || 'Space'}` : 'Create Space';
    const namePlaceholder = fixedSpaceType === 'ladang'
      ? 'e.g., Family Home, Rental Property'
      : fixedSpaceType === 'jewelry'
        ? 'e.g., Home Assets, Valuables'
        : fixedSpaceType === 'user' ? 'e.g., Your name, Family' : 'e.g., Mustaza, Family Home';
    const descriptionPlaceholder = fixedSpaceType === 'ladang'
      ? 'e.g., Property, land, or plot'
      : fixedSpaceType === 'jewelry' ? 'e.g., Valuables and household items' : 'e.g., Personal Vault';

    openModal(`
      <h2 class="text-lg font-bold mb-4">${esc(modalTitle)}</h2>
      <form id="profile-form" class="space-y-4">
        <div class="flex items-center gap-4">
          <div id="prof-avatar-preview">${renderProfileAvatar({ name: initName || 'U', avatar: avatarData, color: initColor }, 'w-16 h-16')}</div>
          <div class="flex-1 space-y-1.5">
            <label class="inline-block px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-200">
              ${sectionSpace ? 'Upload cover picture' : 'Upload picture'}
              <input id="prof-avatar-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
            </label>
            ${avatarData ? `<button type="button" id="prof-avatar-clear" class="ml-2 text-xs text-rose-500">Remove</button>` : ''}
            <p class="text-[11px] text-slate-400">JPG, PNG, or WebP</p>
            <p class="text-[11px] text-slate-400">Auto-resized and encrypted locally</p>
          </div>
        </div>
        ${fixedSpaceType ? '' : `
          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-xs font-semibold text-slate-500 mb-1">Space Type</label>
              <select id="prof-space-type" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                <option value="user" ${initSpaceType === 'user' ? 'selected' : ''}>User</option>
                <option value="ladang" ${initSpaceType === 'ladang' ? 'selected' : ''}>Land / Property</option>
                <option value="jewelry" ${initSpaceType === 'jewelry' ? 'selected' : ''}>Assets &amp; Valuables</option>
                <option value="other" ${initSpaceType === 'other' ? 'selected' : ''}>Custom Space</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-500 mb-1">Custom Emoji (optional)</label>
              <input id="prof-emoji" type="text" value="${esc(initEmoji)}" placeholder="e.g., 🏠 🏢 🌳"
                class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm" />
            </div>
          </div>
        `}
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">${sectionSpace ? 'Name' : 'Display Name'} *</label>
          <input id="prof-name" type="text" required value="${esc(initName)}" placeholder="${esc(namePlaceholder)}"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Description (optional)</label>
          <input id="prof-desc" type="text" value="${esc(initDesc)}" placeholder="${esc(descriptionPlaceholder)}"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div class="${fixedSpaceType === 'ladang' || fixedSpaceType === 'jewelry' ? '' : 'grid grid-cols-2 gap-3'}">
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">${sectionSpace ? 'Space Color' : 'Profile Color'}</label>
            <input id="prof-color" type="color" value="${esc(initColor)}" class="w-full h-10 rounded-xl cursor-pointer bg-transparent border-0" />
          </div>
          ${sectionSpace ? '' : `
            <div>
              <label class="block text-xs font-semibold text-slate-500 mb-1">Optional Profile PIN</label>
              <input id="prof-pin" type="password" inputmode="numeric" value="${esc(initPin)}" placeholder="${p?.pinHash ? 'Leave blank to keep' : '4–8 digits'}"
                class="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700" />
            </div>
          `}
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
      const savedSpace = document.getElementById('prof-space-type')?.value || fixedSpaceType || initSpaceType;
      const savedEmoji = document.getElementById('prof-emoji')?.value || initEmoji;
      const screenOnCreate = draftOverride?.screenOnCreate;
      openImageCropperModal(f, 192, false, (croppedUrl) => {
        openProfileModal(profileId, { name: savedName, description: savedDesc, color: savedColor, pin: savedPin, spaceType: savedSpace, fixedSpaceType, screenOnCreate, iconEmoji: savedEmoji, avatar: croppedUrl });
      }, () => openProfileModal(profileId, { name: savedName, description: savedDesc, color: savedColor, pin: savedPin, spaceType: savedSpace, fixedSpaceType, screenOnCreate, iconEmoji: savedEmoji, avatar: avatarData }));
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
      const pin = document.getElementById('prof-pin')?.value.trim() || '';

      const spaceType = fixedSpaceType || document.getElementById('prof-space-type')?.value || initSpaceType;
      const defaultEmoji = !avatarData ? (spaceType === 'ladang' ? '🏠' : spaceType === 'jewelry' ? '📦' : '') : '';
      const emojiInput = document.getElementById('prof-emoji');
      const iconEmoji = emojiInput ? (emojiInput.value.trim() || defaultEmoji) : (p?.iconEmoji || initEmoji || defaultEmoji);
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
        if (draftOverride?.screenOnCreate && fixedSpaceType === spaceType) {
          AppState.activeProfileId = newId;
          AppState.screen = draftOverride.screenOnCreate;
        }
      }
      await saveVault();
      closeModal();
      showToast(p ? `${spaceLabels[spaceType] || 'Space'} updated.` : `${spaceLabels[spaceType] || 'Space'} created.`, 'success');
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
  // 3. INDIVIDUAL USER VAULT SCREEN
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
    const emailCount = getProfileEmails(profile.id).length;
    const viewOptions = [
      ['all', `All Entries (${activeEntries.length})`],
      ['categories', `Categories (${AppState.vault.categories.length})`],
      ['emails', `Emails (${emailCount})`],
      ['favorites', `Favorites (${favCount})`],
      ['recent_added', 'Recently Added'],
      ['recent_viewed', 'Recently Viewed'],
      ['health', 'Password Health'],
      ['trash', `Trash (${trashEntries.length})`]
    ];
    const canSortEntries = ['all', 'favorites', 'recent_added', 'recent_viewed'].includes(AppState.activeNav);
    const canChangeLayout = canSortEntries;
    const searchPlaceholder = AppState.activeNav === 'categories' && !AppState.selectedCategoryId
      ? 'Search categories...'
      : 'Search names, usernames, URLs, tags, fields...';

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
          <button id="btn-vault-lock" title="Lock Vault" class="p-2 rounded-xl bg-rose-500/15 text-rose-500 hover:bg-rose-500/25">${iconSvg('lock', 'w-5 h-5')}</button>
        </div>
      </header>

      <main class="flex-1 p-4 sm:p-6 space-y-4 max-w-6xl w-full mx-auto">
        <div class="flex flex-col gap-2.5 lg:flex-row lg:items-end">
          <div class="relative flex-1">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">${iconSvg('search', 'w-4 h-4')}</span>
            <input id="vault-search" type="search" value="${esc(AppState.searchQuery)}" placeholder="${esc(searchPlaceholder)}"
              class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div class="grid grid-cols-2 gap-2 sm:flex sm:items-end">
            <label class="block min-w-0">
              <span class="block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Browse</span>
              <select id="vault-view" class="w-full sm:w-40 px-3 py-2.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-medium">
                ${viewOptions.map(([id, label]) => `<option value="${id}" ${AppState.activeNav === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}
              </select>
            </label>
            ${canSortEntries ? `
              <label class="block min-w-0">
                <span class="block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Sort by</span>
                <select id="vault-sort" class="w-full sm:w-40 px-3 py-2.5 rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-xs font-medium">
                  <option value="name_asc" ${AppState.sortBy === 'name_asc' ? 'selected' : ''}>Name A–Z</option>
                  <option value="name_desc" ${AppState.sortBy === 'name_desc' ? 'selected' : ''}>Name Z–A</option>
                  <option value="recent_created" ${AppState.sortBy === 'recent_created' ? 'selected' : ''}>Recently Created</option>
                  <option value="oldest_created" ${AppState.sortBy === 'oldest_created' ? 'selected' : ''}>Oldest Created</option>
                  <option value="recent_modified" ${AppState.sortBy === 'recent_modified' ? 'selected' : ''}>Recently Modified</option>
                  <option value="category" ${AppState.sortBy === 'category' ? 'selected' : ''}>Category</option>
                  <option value="manual" ${AppState.sortBy === 'manual' ? 'selected' : ''}>Manual Order</option>
                </select>
              </label>
            ` : ''}
          </div>
          ${canChangeLayout ? `
            <div class="flex items-center justify-between sm:justify-end gap-2">
              <span class="text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:sr-only">Layout</span>
              <div class="inline-flex rounded-xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 p-0.5 text-xs" role="group" aria-label="Entry layout">
                <button type="button" data-vmode="list" aria-pressed="${AppState.viewMode === 'list'}" class="px-3 py-1.5 rounded-lg ${AppState.viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-300'}">List</button>
                <button type="button" data-vmode="grid" aria-pressed="${AppState.viewMode === 'grid'}" class="px-3 py-1.5 rounded-lg ${AppState.viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-300'}">Grid</button>
                <button type="button" data-vmode="detailed" aria-pressed="${AppState.viewMode === 'detailed'}" class="px-3 py-1.5 rounded-lg ${AppState.viewMode === 'detailed' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-300'}">Detail</button>
              </div>
            </div>
          ` : ''}
        </div>

        ${AppState.activeNav === 'all' && !AppState.searchQuery ? renderDashboardWidgets(activeEntries, usedCats.size, favCount, widgets) : ''}
        ${AppState.activeNav === 'all' && !AppState.searchQuery ? renderExpiryAlertsBanner(activeEntries) : ''}

        ${allTags.length > 0 && !['categories', 'emails', 'trash', 'health'].includes(AppState.activeNav) ? `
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

      ${AppState.activeNav !== 'categories' ? `
        <button id="btn-fab-add" title="Add New Entry" class="fixed bottom-6 right-5 sm:right-8 z-40 w-14 h-14 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white shadow-xl shadow-blue-600/35 flex items-center justify-center transition transform active:scale-95">
          ${iconSvg('plus', 'w-7 h-7')}
        </button>
      ` : ''}
    `;

    document.getElementById('btn-vault-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('btn-vault-quickview').onclick = () => { AppState.screen = 'quick_view'; render(); };
    document.getElementById('btn-vault-lock').onclick = () => lockVault('Vault locked.');
    document.getElementById('btn-vault-pwgen').onclick = () => openPasswordGeneratorModal();
    const addEntryButton = document.getElementById('btn-fab-add');
    if (addEntryButton) addEntryButton.onclick = () => openAddEntryMenu();

    const searchEl = document.getElementById('vault-search');
    searchEl.oninput = (e) => {
      AppState.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const ns = document.getElementById('vault-search');
      if (ns) { ns.focus(); ns.setSelectionRange(pos, pos); }
    };

    const viewSelect = document.getElementById('vault-view');
    viewSelect.onchange = (e) => {
      AppState.activeNav = e.target.value;
      AppState.selectedCategoryId = null;
      AppState.selectedTag = null;
      render();
    };
    const sortSelect = document.getElementById('vault-sort');
    if (sortSelect) sortSelect.onchange = async (e) => {
      AppState.sortBy = e.target.value;
      AppState.vault.settings.sortBy = AppState.sortBy;
      await saveVault();
      render();
    };
    document.querySelectorAll('[data-vmode]').forEach(btn => {
      btn.onclick = async () => {
        AppState.viewMode = btn.getAttribute('data-vmode');
        AppState.vault.settings.viewMode = AppState.viewMode;
        await saveVault();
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
    const categoryBackButton = document.getElementById('btn-cat-back');
    if (categoryBackButton) categoryBackButton.onclick = () => { AppState.selectedCategoryId = null; render(); };
    const addCategoryButton = document.getElementById('btn-add-category');
    if (addCategoryButton) addCategoryButton.onclick = () => openCategoryModal(null);
    document.querySelectorAll('[data-select-cat]').forEach(el => {
      el.onclick = (event) => {
        if (event.target.closest('[data-edit-cat]') || event.target.closest('[data-del-cat]')) return;
        AppState.selectedCategoryId = el.getAttribute('data-select-cat');
        AppState.searchQuery = '';
        render();
      };
    });
    document.querySelectorAll('[data-edit-cat]').forEach(el => {
      el.onclick = () => openCategoryModal(el.getAttribute('data-edit-cat'));
    });
    document.querySelectorAll('[data-del-cat]').forEach(el => {
      el.onclick = () => openDeleteCategoryModal(el.getAttribute('data-del-cat'));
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

  function openEntryDetail(entryId) {
    const entry = AppState.vault.entries.find(item => item.id === entryId);
    if (!entry) return;
    AppState.entryReturnScreen = AppState.screen;
    AppState.activeProfileId = entry.profileId;
    AppState.activeEntryId = entry.id;
    AppState.revealedFields.clear();
    AppState.screen = 'entry_detail';
    render();
  }

  function returnFromEntryDetail() {
    AppState.screen = AppState.entryReturnScreen || (AppState.activeProfileId ? 'vault' : 'home');
    AppState.entryReturnScreen = null;
    render();
  }

  function bindEntryInteractions() {
    document.querySelectorAll('[data-open-alert]').forEach(el => {
      el.onclick = () => openEntryDetail(el.getAttribute('data-open-alert'));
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
          openEntryDetail(id);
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
  // 3A. QUICK VIEW SCREEN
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
          <button id="qv-add-entry" aria-label="Add entry" title="Add entry" class="p-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500">${iconSvg('plus', 'w-4 h-4')}</button>
          <button id="qv-lock-top" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('lock', 'w-5 h-5')}</button>
          <button id="qv-to-vault" class="px-2.5 py-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-xs font-semibold">Full Vault</button>
        </div>
      </header>

      <main class="flex-1 p-4 space-y-5 max-w-xl mx-auto w-full pb-24">
        ${profile.spaceType === 'ladang' ? `
          <div class="rounded-3xl overflow-hidden bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 shadow-lg">
            <div class="relative h-36 bg-gradient-to-br from-emerald-900 via-green-900 to-slate-900 flex items-center justify-center">
              ${profile.avatar ? `<img src="${esc(profile.avatar)}" class="w-full h-full object-cover" />` : `<span class="text-5xl">${esc(profile.iconEmoji || '🏠')}</span>`}
              <button id="qv-edit-prof" class="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-black/60 text-white text-xs font-semibold backdrop-blur">Edit Cover</button>
            </div>
            <div class="p-4 grid grid-cols-3 gap-2 text-center">
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900"><p class="text-xs text-slate-400">Area</p><p class="font-bold text-sm text-emerald-400">${esc(profile.farmStats?.area || 'Not set')}</p></div>
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900"><p class="text-xs text-slate-400">Units / Plots</p><p class="font-bold text-sm text-emerald-400">${esc(profile.farmStats?.trees || 'Not set')}</p></div>
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-surface-900"><p class="text-xs text-slate-400">Year / Age</p><p class="font-bold text-sm text-amber-400">${esc(profile.farmStats?.age || 'Not set')}</p></div>
            </div>
          </div>
        ` : `
        <!-- Hero Profile Card -->
        <div class="rounded-3xl p-5 bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 border border-indigo-500/30 text-white shadow-xl flex items-center gap-4">
          <div class="relative">
            ${renderProfileAvatar(profile, 'w-20 h-20', 'rounded-2xl')}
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
          ${recentEntries.length === 0 ? `
            <div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center space-y-3">
              <p class="text-xs text-slate-500">Nothing saved here yet. Add an entry to get started.</p>
              <button id="qv-add-first-entry" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">Add your first entry</button>
            </div>
          ` : `<div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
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
          </div>`}
        </section>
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
    document.getElementById('qv-add-entry').onclick = () => openAddEntryMenu();
    const addFirstEntryButton = document.getElementById('qv-add-first-entry');
    if (addFirstEntryButton) addFirstEntryButton.onclick = () => openAddEntryMenu();
    document.getElementById('qv-to-vault').onclick = () => { AppState.screen = 'vault'; render(); };
    document.getElementById('qv-edit-prof').onclick = () => openProfileModal(profile.id);
    document.getElementById('qv-see-cats').onclick = () => { AppState.screen = 'vault'; AppState.activeNav = 'categories'; render(); };
    if (document.getElementById('qv-see-info')) document.getElementById('qv-see-info').onclick = () => { AppState.screen = 'vault'; AppState.activeNav = 'all'; render(); };
    document.getElementById('qv-see-recent').onclick = () => { AppState.screen = 'vault'; AppState.activeNav = 'recent_added'; render(); };
    document.getElementById('qv-nav-home').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('qv-nav-search').onclick = () => { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); };
    document.getElementById('qv-nav-settings').onclick = navigateToSettings;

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
      el.onclick = () => openEntryDetail(el.getAttribute('data-open-alert'));
    });
    document.querySelectorAll('[data-qv-open]').forEach(el => {
      el.onclick = (ev) => {
        if (ev.target.closest('[data-qv-copy]')) return;
        openEntryDetail(el.getAttribute('data-qv-open'));
      };
    });
  }

  // =========================================================================
  // 4. CATEGORIES VIEW & MANAGEMENT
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
      if (!cat) AppState.selectedCategoryId = null;
      else {
        const list = filterAndSortEntries(activeEntries.filter(e => e.categoryId === cat.id));
        return `
          <div class="space-y-4">
            <div class="flex items-center justify-between gap-3">
              <button id="btn-cat-back" class="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-500 hover:text-blue-400">${iconSvg('back', 'w-4 h-4')} All Categories</button>
              <span class="text-xs text-slate-400">${list.length} ${list.length === 1 ? 'entry' : 'entries'}</span>
            </div>
            <div>
              <h2 class="text-xl font-bold">${esc(cat.name)}</h2>
              <p class="text-xs text-slate-500 mt-1">Entries saved in this category</p>
            </div>
            ${renderEntriesCollection(list)}
          </div>
        `;
      }
    }

    const searchTerm = AppState.searchQuery.trim().toLowerCase();
    const categories = AppState.vault.categories.filter(category => {
      if (!searchTerm) return true;
      const parent = category.parentId ? AppState.vault.categories.find(item => item.id === category.parentId) : null;
      return `${category.name} ${parent?.name || ''}`.toLowerCase().includes(searchTerm);
    });

    return `
      <section class="space-y-4" aria-labelledby="vault-categories-heading">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h2 id="vault-categories-heading" class="text-lg font-bold">Categories</h2>
            <p class="text-xs text-slate-500 mt-0.5">${categories.length} ${categories.length === 1 ? 'category' : 'categories'}${searchTerm ? ' found' : ''}</p>
          </div>
          <button id="btn-add-category" class="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0">
            ${iconSvg('plus', 'w-4 h-4')} New Category
          </button>
        </div>
        ${categories.length === 0 ? `
          <div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
            <p class="text-sm font-semibold">No categories found</p>
            <p class="text-xs text-slate-500 mt-1">Try another search or create a category.</p>
          </div>
        ` : `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${categories.map(c => {
            const count = activeEntries.filter(e => e.categoryId === c.id).length;
            const parent = c.parentId ? AppState.vault.categories.find(p => p.id === c.parentId) : null;
            return `
              <div data-select-cat="${esc(c.id)}" class="cursor-pointer bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 hover:border-blue-500/60 hover:shadow-md hover:shadow-blue-500/5 transition flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0 flex-1">
                  <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style="background:${esc(c.color)}22;color:${esc(c.color)}">
                    ${iconSvg(c.icon || 'folder', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <p class="font-semibold text-sm truncate">${esc(c.name)}</p>
                    <p class="text-xs text-slate-500 mt-0.5 truncate">${parent ? `${esc(parent.name)} · ` : ''}${count} ${count === 1 ? 'entry' : 'entries'}</p>
                  </div>
                </div>
                <div class="flex items-center gap-0.5 shrink-0">
                  <span class="hidden sm:inline text-[11px] text-slate-400 mr-1">Open</span>
                  <button type="button" data-edit-cat="${esc(c.id)}" aria-label="Edit ${esc(c.name)}" title="Edit category" class="p-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400">${iconSvg('edit', 'w-4 h-4')}</button>
                  <button type="button" data-del-cat="${esc(c.id)}" aria-label="Delete ${esc(c.name)}" title="Delete category" class="p-2.5 rounded-lg hover:bg-rose-500/10 text-rose-500">${iconSvg('trash', 'w-4 h-4')}</button>
                </div>
              </div>
            `;
          }).join('')}
          </div>
        `}
      </section>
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
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">Choose an icon</label>
          <input id="cat-icon" type="hidden" value="${esc(cat?.icon || 'folder')}" />
          <div id="cat-icon-options" class="grid grid-cols-6 gap-2 max-h-36 overflow-y-auto p-1">
            ${Object.keys(SVG_ICONS).map(key => `
              <button type="button" data-cat-icon="${esc(key)}" aria-label="${esc(key)} icon" title="${esc(key)}"
                class="w-10 h-10 rounded-xl flex items-center justify-center transition ${cat?.icon === key || (!cat?.icon && key === 'folder') ? 'bg-blue-600 text-white ring-2 ring-blue-400' : 'bg-slate-100 dark:bg-surface-900 text-slate-500 hover:bg-blue-500/15 hover:text-blue-500'}">
                ${iconSvg(key, 'w-5 h-5')}
              </button>
            `).join('')}
          </div>
        </div>
        <div class="flex items-center justify-between gap-4">
          <label for="cat-color" class="text-xs font-semibold text-slate-500">Color</label>
          <input id="cat-color" type="color" value="${esc(cat?.color || '#3b82f6')}" class="w-14 h-9 rounded-lg cursor-pointer bg-transparent" />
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
    document.querySelectorAll('[data-cat-icon]').forEach(button => {
      button.onclick = () => {
        document.getElementById('cat-icon').value = button.dataset.catIcon;
        document.querySelectorAll('[data-cat-icon]').forEach(option => {
          option.classList.toggle('bg-blue-600', option === button);
          option.classList.toggle('text-white', option === button);
          option.classList.toggle('ring-2', option === button);
          option.classList.toggle('ring-blue-400', option === button);
          if (option !== button) {
            option.classList.remove('bg-blue-600', 'text-white', 'ring-2', 'ring-blue-400');
            option.classList.add('bg-slate-100', 'dark:bg-surface-900', 'text-slate-500');
          } else {
            option.classList.remove('bg-slate-100', 'dark:bg-surface-900', 'text-slate-500');
          }
        });
      };
    });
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
  // 5. PASSWORD HEALTH DASHBOARD & TRASH VIEW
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
  // 6. ENTRY DETAIL & HISTORY
  // =========================================================================
  function renderEntryDetailScreen() {
    const app = document.getElementById('app');
    const entry = AppState.vault.entries.find(e => e.id === AppState.activeEntryId);
    if (!entry) {
      AppState.screen = AppState.entryReturnScreen || 'vault';
      AppState.entryReturnScreen = null;
      return render();
    }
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

    document.getElementById('btn-det-back').onclick = returnFromEntryDetail;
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
  // 7. ENTRY CREATION, TEMPLATES & CUSTOM FIELDS EDITOR
  // =========================================================================
  function openAddEntryMenu() {
    const activeProfile = AppState.vault.profiles.find(profile => profile.id === AppState.activeProfileId);
    const assetProfile = activeProfile?.spaceType === 'jewelry';
    const templates = AppState.vault.templates.filter(template =>
      !assetProfile || template.categoryId === 'cat_jewelry' ||
      AppState.vault.categories.some(category => category.id === template.categoryId && category.parentId === 'cat_jewelry')
    );
    openModal(`
      <h2 class="text-lg font-bold mb-3">${assetProfile ? 'Add an Asset' : 'Add New Data'}</h2>
      <p class="text-xs text-slate-500 mb-4">${assetProfile ? 'Add a belonging or valuable to this collection:' : 'Start from a blank entry or choose a template:'}</p>
      <div class="space-y-2 max-h-80 overflow-y-auto">
        <button id="add-blank-entry" class="w-full p-3.5 rounded-xl bg-blue-600 text-white font-semibold text-sm text-left flex items-center justify-between">
          <span>${assetProfile ? 'Other asset' : 'Blank Custom Entry'}</span><span>→</span>
        </button>
        ${templates.map(t => `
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
    const activeProfile = AppState.vault.profiles.find(profile => profile.id === (existing?.profileId || AppState.activeProfileId));
    const assetCategoryIds = new Set(['cat_jewelry']);
    let hasAssetChild = true;
    while (hasAssetChild) {
      hasAssetChild = false;
      AppState.vault.categories.forEach(category => {
        if (category.parentId && assetCategoryIds.has(category.parentId) && !assetCategoryIds.has(category.id)) {
          assetCategoryIds.add(category.id);
          hasAssetChild = true;
        }
      });
    }
    const landCategoryIds = new Set(['cat_ladang']);
    let hasLandChild = true;
    while (hasLandChild) {
      hasLandChild = false;
      AppState.vault.categories.forEach(category => {
        if (category.parentId && landCategoryIds.has(category.parentId) && !landCategoryIds.has(category.id)) {
          landCategoryIds.add(category.id);
          hasLandChild = true;
        }
      });
    }
    const assetEntry = activeProfile?.spaceType === 'jewelry' || assetCategoryIds.has(existing?.categoryId) || assetCategoryIds.has(tpl?.categoryId);
    const landEntry = activeProfile?.spaceType === 'ladang' || landCategoryIds.has(existing?.categoryId) || landCategoryIds.has(tpl?.categoryId);
    const categoryOptions = assetEntry
      ? AppState.vault.categories.filter(category => assetCategoryIds.has(category.id))
      : landEntry
        ? AppState.vault.categories.filter(category => landCategoryIds.has(category.id))
        : AppState.vault.categories;

    let draftIcon = existing ? JSON.parse(JSON.stringify(existing.icon)) : (tpl?.icon ? JSON.parse(JSON.stringify(tpl.icon)) : { type: 'svg', value: 'lock' });
    let draftName = existing?.name || '';
    let draftCat = existing?.categoryId || tpl?.categoryId || (assetEntry ? 'cat_asset_other' : landEntry ? 'cat_ladang' : '');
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
              ${categoryOptions.map(c => {
                const parent = c.parentId ? AppState.vault.categories.find(p => p.id === c.parentId) : null;
                const label = assetEntry
                  ? c.id === 'cat_jewelry' ? 'Other Belongings' : `${parent && parent.id !== 'cat_jewelry' ? `${esc(parent.name)} → ` : ''}${esc(c.name)}`
                  : `${parent ? esc(parent.name) + ' → ' : ''}${esc(c.name)}`;
                return `<option value="${esc(c.id)}" ${draftCat === c.id ? 'selected' : ''}>${label}</option>`;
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
            ` : `<p class="text-[11px] text-slate-500">Attach photos, documents, and receipts to keep useful records together.</p>`}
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

  function openIconPickerModal(onSelect, onCancel = null) {
    const emojis = ['🔐', '💳', '🏦', '🏛️', '📱', '📧', '🌐', '🪪', '💼', '🛒', '🎮', '📶', '🔑', '❤️', '⭐', '🛡️'];
    openModal(`
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-bold">Choose Entry Icon</h2>
        <button type="button" id="pick-back-btn" class="text-xs text-slate-400 font-semibold">Back</button>
      </div>
      <div class="space-y-4">
        <div class="p-3 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 space-y-2">
          <p class="text-xs font-semibold text-slate-500">Add a custom image</p>
          <label class="inline-block w-full text-center px-4 py-2.5 rounded-xl bg-emerald-600/15 text-emerald-500 hover:bg-emerald-600/25 text-xs font-semibold cursor-pointer">
            Choose from Device &amp; Crop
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

    document.getElementById('pick-img-file').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      openImageCropperModal(f, 128, false, (croppedUrl) => {
        onSelect({ type: 'image', value: croppedUrl });
      }, () => openIconPickerModal(onSelect, onCancel));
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
  // 8. PASSWORD GENERATOR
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
  // 9. GLOBAL SEARCH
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
          openEntryDetail(entry.id);
        }
      };
    });
  }

  // =========================================================================
  // 10. SETTINGS & CLOUD BACKUP
  // =========================================================================
  function renderSettingsScreen() {
    const app = document.getElementById('app');
    const s = AppState.vault.settings;
    const backups = AppState.vault.backups || [];
    const sortOptions = [
      ['name_asc', 'Name A–Z'],
      ['name_desc', 'Name Z–A'],
      ['recent_created', 'Recently created'],
      ['oldest_created', 'Oldest created'],
      ['recent_modified', 'Recently modified'],
      ['category', 'Category'],
      ['manual', 'Manual order']
    ];

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="btn-set-back" aria-label="Back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base">Settings</h1>
          <p class="text-[11px] text-slate-500">Make Vaultora work for you</p>
        </div>
        <div class="w-9"></div>
      </header>

      <main class="flex-1 p-4 sm:p-6 max-w-2xl mx-auto w-full space-y-5">
        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-5 space-y-4 shadow-sm">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">${iconSvg('shield', 'w-5 h-5')}</div>
            <div>
              <h2 class="font-bold text-sm">Security &amp; preferences</h2>
              <p class="text-xs text-slate-500 mt-1">Choose how Vaultora behaves on this device.</p>
            </div>
          </div>
          <div class="space-y-3">
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div><label for="set-theme" class="text-sm font-semibold">Appearance</label><p class="text-[11px] text-slate-500 mt-0.5">Pick a comfortable color theme.</p></div>
              <select id="set-theme" class="w-full sm:w-44 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark mode</option>
                <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light mode</option>
              </select>
            </div>
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div><label for="set-autolock" class="text-sm font-semibold">Auto-lock</label><p class="text-[11px] text-slate-500 mt-0.5">Lock after a period without activity.</p></div>
              <select id="set-autolock" class="w-full sm:w-44 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                ${[1, 5, 15, 30, 0].map(m => `<option value="${m}" ${s.autoLockMinutes === m ? 'selected' : ''}>${m === 0 ? 'Never' : m + ' minutes'}</option>`).join('')}
              </select>
            </div>
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div><label for="set-clip" class="text-sm font-semibold">Clipboard auto-clear</label><p class="text-[11px] text-slate-500 mt-0.5">Clear copied sensitive values after this time.</p></div>
              <select id="set-clip" class="w-full sm:w-44 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                ${[15, 30, 60, 0].map(sec => `<option value="${sec}" ${s.clipboardClearSeconds === sec ? 'selected' : ''}>${sec === 0 ? 'Disabled' : sec + ' seconds'}</option>`).join('')}
              </select>
            </div>
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div><label for="set-trash" class="text-sm font-semibold">Trash cleanup</label><p class="text-[11px] text-slate-500 mt-0.5">Automatically remove items from Trash.</p></div>
              <select id="set-trash" class="w-full sm:w-44 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                ${[7, 30, 90, 0].map(d => `<option value="${d}" ${s.trashAutoCleanDays === d ? 'selected' : ''}>${d === 0 ? 'Never' : d + ' days'}</option>`).join('')}
              </select>
            </div>
          </div>
          ${AppState.meta?.devMode ? `
            <div class="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
              <div>
                <p class="text-xs font-bold text-amber-400">Development mode is active</p>
                <p class="text-[11px] text-slate-500 mt-0.5">Set a master password to protect this vault.</p>
              </div>
              <button id="btn-exit-devmode" class="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold shrink-0">Set password</button>
            </div>
          ` : `
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
              <div><p class="text-sm font-semibold">Master password</p><p class="text-[11px] text-slate-500 mt-0.5">Update the password used to unlock your vault.</p></div>
              <button id="btn-exit-devmode" class="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-blue-500">Change password</button>
            </div>
          `}
        </section>

        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-5 space-y-4 shadow-sm">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">${iconSvg('grid', 'w-5 h-5')}</div>
            <div>
              <h2 class="font-bold text-sm">Your vault view</h2>
              <p class="text-xs text-slate-500 mt-1">Set your preferred entry layout and sorting.</p>
            </div>
          </div>
          <div class="grid sm:grid-cols-2 gap-3">
            <div><label for="set-view-mode" class="block text-xs font-semibold text-slate-500 mb-1.5">Default layout</label>
              <select id="set-view-mode" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                <option value="list" ${(s.viewMode || AppState.viewMode) === 'list' ? 'selected' : ''}>List</option>
                <option value="grid" ${(s.viewMode || AppState.viewMode) === 'grid' ? 'selected' : ''}>Grid</option>
                <option value="detailed" ${(s.viewMode || AppState.viewMode) === 'detailed' ? 'selected' : ''}>Detailed</option>
              </select>
            </div>
            <div><label for="set-sort" class="block text-xs font-semibold text-slate-500 mb-1.5">Default sort</label>
              <select id="set-sort" class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-sm">
                ${sortOptions.map(([value, label]) => `<option value="${value}" ${(s.sortBy || AppState.sortBy) === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
              </select>
            </div>
          </div>
        </section>

        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-5 space-y-4 shadow-sm">
          <div>
            <h2 class="font-bold text-sm">Home dashboard</h2>
            <p class="text-xs text-slate-500 mt-1">Choose which summary cards appear in your vault.</p>
          </div>
          <div class="grid sm:grid-cols-2 gap-2">
            ${[
              ['totalEntries', 'Total entries', 'Count saved records in this vault.'],
              ['totalCategories', 'Total categories', 'Show how many categories you use.'],
              ['favorites', 'Favorites', 'Show your favorite records.'],
              ['lastBackup', 'Last backup', 'Show when a backup was created.']
            ].map(([k, lbl, hint]) => `
              <label class="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-surface-900 border border-slate-200/70 dark:border-slate-700/70 cursor-pointer">
                <input type="checkbox" data-widget="${k}" ${s.dashboardWidgets?.[k] ? 'checked' : ''} class="mt-0.5 accent-indigo-500" />
                <span><span class="block text-xs font-semibold">${lbl}</span><span class="block text-[11px] text-slate-500 mt-1">${hint}</span></span>
              </label>
            `).join('')}
          </div>
        </section>

        <section class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-5 space-y-4 shadow-sm">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="text-blue-500">${iconSvg('cloud', 'w-5 h-5')}</span>
              <h2 class="font-bold text-sm">Encrypted backup</h2>
            </div>
            <span class="text-[11px] px-2 py-0.5 rounded-full ${s.driveConnectedEmail ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'}">
              ${s.driveConnectedEmail ? 'Connected' : 'Not Connected'}
            </span>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Create an encrypted local backup, or connect Google Drive to keep user-visible <code class="px-1 bg-slate-100 dark:bg-slate-900 rounded">.VAULT</code> files there. Vault files are encrypted locally before upload.
          </p>
          <div class="flex gap-2">
            <input id="set-drive-cid" type="text" value="${esc(s.driveClientId || '')}" placeholder="Google OAuth Client ID"
              class="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700 text-xs" />
            <button id="btn-drive-connect" class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              ${s.driveConnectedEmail ? 'Change' : 'Connect'}
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label for="set-bkp-freq" class="block text-slate-500 mb-1">Backup schedule</label>
              <select id="set-bkp-freq" class="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 border border-slate-200 dark:border-slate-700">
                ${['manual', 'daily', 'weekly', 'monthly'].map(f => `<option value="${f}" ${s.autoBackupFrequency === f ? 'selected' : ''}>${f.toUpperCase()}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="set-bkp-ret" class="block text-slate-500 mb-1">Keep backups</label>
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
      AppState.screen = AppState.settingsReturnScreen || (AppState.activeProfileId ? 'vault' : 'home');
      AppState.settingsReturnScreen = null;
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

    document.getElementById('set-view-mode').onchange = async (e) => {
      AppState.viewMode = e.target.value;
      s.viewMode = AppState.viewMode;
      await saveVault();
    };
    document.getElementById('set-sort').onchange = async (e) => {
      AppState.sortBy = e.target.value;
      s.sortBy = AppState.sortBy;
      await saveVault();
    };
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
        }
        ensureDefaultCategoriesAndTemplates();
        await saveVault();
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
  // 11. IMPORT & EXPORT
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
  // 12. SCREEN DISPATCHER & BOOTSTRAP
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

  function navigateToSettings() {
    if (AppState.screen !== 'settings') AppState.settingsReturnScreen = AppState.screen;
    AppState.screen = 'settings';
    render();
  }

  function bindBottomNavBar() {
    document.querySelectorAll('[data-bnav]').forEach(btn => {
      btn.onclick = () => {
        const t = btn.getAttribute('data-bnav');
        if (t === 'home') { AppState.screen = 'home'; AppState.activeProfileId = null; render(); }
        else if (t === 'search') { AppState.screen = 'global_search'; AppState.searchQuery = ''; render(); }
        else if (t === 'notifications') { AppState.screen = 'notifications'; render(); }
        else if (t === 'settings') navigateToSettings();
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
                    ${renderProfileAvatar(p, 'w-9 h-9', 'rounded-2xl')}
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
    const profile = ladangList.find(p => p.id === AppState.activeProfileId) || ladangList[0];
    if (!profile) {
      app.innerHTML = `
        <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
          <button id="land-empty-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
          <div class="text-center">
            <h1 class="font-bold text-base">Land</h1>
            <p class="text-[11px] text-slate-500">Property, land, and related records</p>
          </div>
          <span class="w-9"></span>
        </header>
        <main class="flex-1 p-4 max-w-lg mx-auto w-full pb-24">
          <div class="mt-4 p-6 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 space-y-3">
            <div class="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">${iconSvg('folder', 'w-6 h-6')}</div>
            <div>
              <h2 class="font-bold text-base">Keep your land details together</h2>
              <p class="text-xs text-slate-500 mt-1">Create a land space for property details, documents, maintenance, and records.</p>
            </div>
            <button id="land-create-first" class="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">Create land space</button>
          </div>
        </main>
        ${renderBottomNavBar('home')}
      `;
      bindBottomNavBar();
      document.getElementById('land-empty-back').onclick = () => { AppState.screen = 'home'; render(); };
      document.getElementById('land-create-first').onclick = () => openProfileModal(null, {
        spaceType: 'ladang', fixedSpaceType: 'ladang', iconEmoji: '🏠', color: '#16a34a', screenOnCreate: 'ladang_view'
      });
      return;
    }
    AppState.activeProfileId = profile.id;

    const recordEntries = getProfileEntries(profile.id, false);

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="lad-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base">Land records</h1>
          <p class="text-[11px] text-slate-500">${esc(profile.name)} · ${recordEntries.length} ${recordEntries.length === 1 ? 'land' : 'lands'}</p>
          ${ladangList.length > 1 ? `<div class="flex justify-center gap-1 mt-1">${ladangList.map(lp => `<button data-switch-lad="${esc(lp.id)}" class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${lp.id === profile.id ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}">${esc(lp.name)}</button>`).join('')}</div>` : ''}
        </div>
        <button id="lad-add-btn" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">+ Add Land</button>
      </header>

      <main class="flex-1 p-4 space-y-5 max-w-lg mx-auto w-full pb-24">
        <div class="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/15 space-y-2">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">${iconSvg('folder', 'w-4 h-4')}</div>
            <div>
              <h2 class="font-semibold text-sm">One entry per land title</h2>
              <p class="text-xs text-slate-500 mt-1">Keep Geran / hakmilik references, lot and mukim details, ownership notes, and document scans together. Check official particulars against your original documents.</p>
            </div>
          </div>
        </div>

        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="font-bold text-sm">Your lands (${recordEntries.length})</h2>
            <button id="lad-edit-space" class="text-xs font-semibold text-emerald-400">Collection settings</button>
          </div>
          ${recordEntries.length === 0 ? `
            <div class="p-6 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 space-y-3">
              <div class="w-11 h-11 mx-auto rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">${iconSvg('folder', 'w-5 h-5')}</div>
              <div>
                <p class="font-semibold text-sm">No land titles yet</p>
                <p class="text-xs text-slate-500 mt-1">Add a separate record for each land or property.</p>
              </div>
              <button id="lad-add-empty" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">+ Add first land</button>
            </div>
          ` : `
            <div class="space-y-2.5">
              ${recordEntries.map(e => {
                const fields = e.fields || [];
                const fieldValue = pattern => fields.find(field => pattern.test(field.label) && String(field.value || '').trim())?.value || '';
                const titleType = fieldValue(/title type|record type/i);
                const lotNumber = fieldValue(/lot/i);
                const location = [
                  fieldValue(/mukim|town/i),
                  fieldValue(/district|daerah/i),
                  fieldValue(/state|negeri/i),
                  fieldValue(/address|location/i)
                ].filter(Boolean).join(', ');
                const area = fieldValue(/land area|^area$/i);
                const thumb = e.attachments?.[0]?.dataUrl;
                return `
                  <button type="button" data-lad-open="${esc(e.id)}" class="w-full text-left p-3.5 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 hover:border-emerald-500/40 transition flex items-center gap-3">
                    ${renderEntryIcon(e.icon, 'w-11 h-11')}
                    <span class="min-w-0 flex-1">
                      <span class="block font-semibold text-sm truncate">${esc(e.name)}</span>
                      <span class="block text-xs text-slate-500 truncate mt-1">${esc([titleType, lotNumber ? `Lot ${lotNumber}` : '', location].filter(Boolean).join(' · ') || 'Add title and location details')}</span>
                      ${area ? `<span class="block text-[11px] text-slate-400 mt-1">Area: ${esc(area)}</span>` : ''}
                    </span>
                    ${thumb ? `<img src="${esc(thumb)}" alt="" class="w-10 h-10 rounded-lg object-cover border border-slate-700 shrink-0" />` : `<span class="text-slate-400" aria-hidden="true">›</span>`}
                  </button>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('lad-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.querySelectorAll('[data-switch-lad]').forEach(b => {
      b.onclick = () => { AppState.activeProfileId = b.getAttribute('data-switch-lad'); render(); };
    });
    document.getElementById('lad-add-btn').onclick = () => openEntryEditorModal(null, 'tpl_ladang');
    const emptyAddButton = document.getElementById('lad-add-empty');
    if (emptyAddButton) emptyAddButton.onclick = () => openEntryEditorModal(null, 'tpl_ladang');
    document.getElementById('lad-edit-space').onclick = () => openProfileModal(profile.id);
    document.querySelectorAll('[data-lad-open]').forEach(el => {
      el.onclick = () => openEntryDetail(el.getAttribute('data-lad-open'));
    });
  }

  function getPreciousMetalCategoryIds() {
    const ids = new Set(['cat_asset_precious_metals']);
    let foundChild = true;
    while (foundChild) {
      foundChild = false;
      AppState.vault.categories.forEach(category => {
        if (category.parentId && ids.has(category.parentId) && !ids.has(category.id)) {
          ids.add(category.id);
          foundChild = true;
        }
      });
    }
    return ids;
  }

  const PRECIOUS_METAL_QUOTES = [
    { symbol: 'XAU', name: 'Gold', categoryId: 'cat_metal_gold' },
    { symbol: 'XAG', name: 'Silver', categoryId: 'cat_metal_silver' },
    { symbol: 'XPT', name: 'Platinum', categoryId: 'cat_metal_platinum' },
    { symbol: 'XPD', name: 'Palladium', categoryId: 'cat_metal_palladium' },
    { symbol: 'HG', name: 'Copper', categoryId: 'cat_metal_copper' }
  ];
  const TROY_OUNCE_GRAMS = 31.1034768;
  const MARKET_UNIT_GRAMS = { XAU: TROY_OUNCE_GRAMS, XAG: TROY_OUNCE_GRAMS, XPT: TROY_OUNCE_GRAMS, XPD: TROY_OUNCE_GRAMS, HG: 453.59237 };
  const MARKET_UNIT_LABELS = { XAU: 'troy oz', XAG: 'troy oz', XPT: 'troy oz', XPD: 'troy oz', HG: 'lb' };

  function getPreciousMetalSymbol(entry) {
    const category = AppState.vault.categories.find(item => item.id === entry.categoryId);
    const byCategory = PRECIOUS_METAL_QUOTES.find(item => item.categoryId === category?.id);
    if (byCategory) return byCategory.symbol;
    const fields = entry.fields || [];
    const customSymbol = fields.find(field => field.label.toLowerCase() === 'market symbol (optional)')?.value?.trim().toUpperCase();
    if (customSymbol && /^[A-Z0-9]{2,6}$/.test(customSymbol)) return customSymbol;
    const material = [entry.name, ...fields
      .filter(field => /metal|material|type/i.test(field.label))
      .map(field => field.value)]
      .join(' ')
      .toLowerCase();
    const byName = PRECIOUS_METAL_QUOTES.find(item => material.includes(item.name.toLowerCase()));
    return byName?.symbol || null;
  }

  function getLiveMetalPricePerGram(entry) {
    const symbol = getPreciousMetalSymbol(entry);
    const quote = symbol ? AppState.metalMarketData.quotes[symbol] : null;
    const unitGrams = MARKET_UNIT_GRAMS[symbol];
    if (!quote || !unitGrams || !AppState.metalMarketData.myrPerUsd) return null;
    return quote.priceUsdPerUnit / unitGrams * AppState.metalMarketData.myrPerUsd;
  }

  function getPreciousMetalEstimate(entry) {
    const fields = entry.fields || [];
    const readNumber = label => {
      const field = fields.find(item => item.label.toLowerCase() === label.toLowerCase());
      if (!field || !String(field.value || '').trim()) return null;
      const value = Number(String(field.value).replace(/,/g, '').trim());
      return Number.isFinite(value) ? value : null;
    };
    const weight = readNumber('Weight (g)');
    const purity = readNumber('Purity (‰)');
    const liveRatePerGram = getLiveMetalPricePerGram(entry);
    const pricePerGram = liveRatePerGram || readNumber('Price per Pure Gram (RM)');
    if (weight === null || purity === null || pricePerGram === null || weight <= 0 || purity <= 0 || purity > 1000 || pricePerGram <= 0) return null;
    return weight * (purity / 1000) * pricePerGram;
  }

  function refreshPreciousMetalMarket() {
    const market = AppState.metalMarketData;
    if (market.loading) return;
    market.loading = true;
    market.errors = [];
    renderJewelryScreen();

    const symbols = new Set(PRECIOUS_METAL_QUOTES.map(item => item.symbol));
    const metalCategoryIds = getPreciousMetalCategoryIds();
    AppState.vault.entries
      .filter(entry => metalCategoryIds.has(entry.categoryId))
      .forEach(entry => {
        const symbol = getPreciousMetalSymbol(entry);
        if (symbol) symbols.add(symbol);
      });
    const errors = [];
    const quotes = {};
    const fxRequest = fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error(`Exchange-rate request failed (HTTP ${response.status}).`);
        const data = await response.json();
        const rate = Number(data.rates?.MYR);
        if (data.result !== 'success' || !Number.isFinite(rate) || rate <= 0) throw new Error('USD/MYR exchange-rate data was invalid.');
        return { rate, updatedAt: data.time_last_update_utc || null };
      })
      .then(result => ({ result }), error => ({ error }));

    return (async () => {
      for (const symbol of symbols) {
        try {
          const response = await fetch(`https://api.gold-api.com/price/${encodeURIComponent(symbol)}`, { cache: 'no-store' });
          if (!response.ok) throw new Error(`Market quote unavailable (HTTP ${response.status}).`);
          const data = await response.json();
          const price = Number(data.price);
          if (data.symbol !== symbol || data.currency !== 'USD' || !Number.isFinite(price) || price <= 0) {
            throw new Error('Market quote returned invalid data.');
          }
          quotes[symbol] = {
            symbol,
            name: String(data.name || symbol),
            priceUsdPerUnit: price,
            unitLabel: MARKET_UNIT_LABELS[symbol] || null,
            updatedAt: data.updatedAt || null
          };
        } catch (error) {
          errors.push(`${symbol}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      const fx = await fxRequest;
      if (fx.result) {
        market.myrPerUsd = fx.result.rate;
        market.fxUpdatedAt = fx.result.updatedAt;
      } else {
        errors.push(`USD/MYR: ${fx.error instanceof Error ? fx.error.message : String(fx.error)}`);
      }
      market.quotes = { ...market.quotes, ...quotes };
      market.errors = errors;
      market.lastFetchedAt = nowISO();
      market.status = Object.keys(quotes).length && market.myrPerUsd
        ? errors.length ? 'partial' : 'ready'
        : 'error';
      market.loading = false;
      if (AppState.screen === 'jewelry_view') renderJewelryScreen();
    })();
  }

  function renderJewelryScreen() {
    const app = document.getElementById('app');
    const jList = AppState.vault.profiles.filter(p => !p.archived && p.spaceType === 'jewelry');
    const profile = jList.find(p => p.id === AppState.activeProfileId) || jList[0];
    if (!profile) {
      app.innerHTML = `
        <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
          <button id="assets-empty-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
          <div class="text-center">
            <h1 class="font-bold text-base">Assets</h1>
            <p class="text-[11px] text-slate-500">Things you want to keep organised</p>
          </div>
          <span class="w-9"></span>
        </header>
        <main class="flex-1 p-4 max-w-lg mx-auto w-full pb-24">
          <div class="mt-4 p-6 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 space-y-3">
            <div class="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">${iconSvg('gem', 'w-6 h-6')}</div>
            <div>
              <h2 class="font-bold text-base">Start an asset collection</h2>
              <p class="text-xs text-slate-500 mt-1">Keep valuables, household items, photos, and notes in one simple list.</p>
            </div>
            <button id="assets-create-first" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Create asset collection</button>
          </div>
        </main>
        ${renderBottomNavBar('home')}
      `;
      bindBottomNavBar();
      document.getElementById('assets-empty-back').onclick = () => { AppState.screen = 'home'; render(); };
      document.getElementById('assets-create-first').onclick = () => openProfileModal(null, {
        spaceType: 'jewelry', fixedSpaceType: 'jewelry', iconEmoji: '💎', color: '#eab308', screenOnCreate: 'jewelry_view'
      });
      return;
    }
    AppState.activeProfileId = profile.id;

    const items = getProfileEntries(profile.id, false);
    const metalCategoryIds = getPreciousMetalCategoryIds();
    const preciousMetals = items.filter(entry => metalCategoryIds.has(entry.categoryId));
    const visibleItems = AppState.assetFilter === 'precious_metals' ? preciousMetals : items;
    const estimatedMetalValue = preciousMetals.reduce((total, entry) => total + (getPreciousMetalEstimate(entry) || 0), 0);
    const valuedMetalCount = preciousMetals.filter(entry => getPreciousMetalEstimate(entry) !== null).length;
    const allMetalEntries = AppState.vault.entries.filter(entry => metalCategoryIds.has(entry.categoryId));
    const marketSymbols = new Set(PRECIOUS_METAL_QUOTES.map(item => item.symbol));
    allMetalEntries.forEach(entry => {
      const symbol = getPreciousMetalSymbol(entry);
      if (symbol) marketSymbols.add(symbol);
    });
    const marketRows = [...PRECIOUS_METAL_QUOTES, ...Array.from(marketSymbols)
      .filter(symbol => !PRECIOUS_METAL_QUOTES.some(item => item.symbol === symbol))
      .map(symbol => ({ symbol, name: AppState.metalMarketData.quotes[symbol]?.name || symbol }))];
    const market = AppState.metalMarketData;
    const marketStatus = market.loading ? 'Refreshing live prices…'
      : market.status === 'ready' ? `Prices updated ${market.lastFetchedAt ? new Date(market.lastFetchedAt).toLocaleTimeString() : ''}`
        : market.status === 'partial' ? 'Some prices could not be refreshed'
          : market.status === 'error' ? 'Market prices unavailable' : 'Getting latest prices…';

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="asset-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <div class="text-center">
          <h1 class="font-bold text-base">Assets</h1>
          <p class="text-[11px] text-slate-500">${esc(profile.name)} &bull; ${items.length} ${items.length === 1 ? 'item' : 'items'}</p>
        </div>
        <button id="asset-add-top" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">+ Add</button>
      </header>

      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24">
        ${jList.length > 1 ? `
          <div class="flex gap-2 overflow-x-auto no-scrollbar">
            ${jList.map(item => `<button type="button" data-asset-profile="${esc(item.id)}" class="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${item.id === profile.id ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 text-slate-500'}">${esc(item.name)}</button>`).join('')}
          </div>
        ` : ''}

        <section class="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20 space-y-3">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">${iconSvg('gem', 'w-5 h-5')}</div>
            <div class="min-w-0 flex-1">
              <h2 class="font-bold text-sm">Precious Metals</h2>
              <p class="text-xs text-slate-500 mt-1">${preciousMetals.length} ${preciousMetals.length === 1 ? 'holding' : 'holdings'}${valuedMetalCount ? ` · Current estimate RM ${estimatedMetalValue.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${valuedMetalCount} valued)` : ''}</p>
            </div>
            <button type="button" id="asset-add-metal" class="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-semibold whitespace-nowrap">+ Add metal</button>
          </div>
          <p class="text-[11px] leading-5 text-slate-500">Live spot prices for gold, silver, platinum, and palladium, with MYR conversion. Add your own metal types and optional market symbol.</p>
          <button type="button" id="asset-filter-metals" aria-pressed="${AppState.assetFilter === 'precious_metals'}" class="px-3 py-1.5 rounded-xl border border-amber-500/25 text-xs font-semibold ${AppState.assetFilter === 'precious_metals' ? 'bg-amber-500 text-white' : 'bg-white/70 dark:bg-white/[0.03] text-amber-700 dark:text-amber-300'}">${AppState.assetFilter === 'precious_metals' ? 'Show all assets' : `View precious metals (${preciousMetals.length})`}</button>
        </section>

        <section class="p-4 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 space-y-3">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 class="font-bold text-sm">Market prices</h2>
              <p class="text-[11px] text-slate-500 mt-1">${esc(marketStatus)}</p>
            </div>
            <button type="button" id="asset-refresh-prices" ${market.loading ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-surface-900 hover:bg-amber-500/15 text-xs font-semibold disabled:opacity-50">${market.loading ? 'Refreshing…' : 'Refresh prices'}</button>
          </div>
          <div class="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
            <p class="text-[11px] text-slate-500">USD / MYR exchange rate</p>
            <p class="font-bold text-sm mt-0.5">${market.myrPerUsd ? `1 USD = RM ${market.myrPerUsd.toFixed(4)} · 1 MYR = USD ${(1 / market.myrPerUsd).toFixed(4)}` : 'Unavailable'}</p>
            <p class="text-[10px] text-slate-400 mt-1">${market.fxUpdatedAt ? `Rate date: ${esc(market.fxUpdatedAt)}` : 'Exchange rate not loaded'}</p>
          </div>
          <div class="grid sm:grid-cols-2 gap-2">
            ${marketRows.map(row => {
              const quote = market.quotes[row.symbol];
              const priceMyrPerUnit = quote && market.myrPerUsd ? quote.priceUsdPerUnit * market.myrPerUsd : null;
              const unitGrams = MARKET_UNIT_GRAMS[row.symbol];
              const priceMyrPerGram = priceMyrPerUnit === null || !unitGrams ? null : priceMyrPerUnit / unitGrams;
              return `
                <div class="p-3 rounded-xl bg-slate-50 dark:bg-surface-900 border border-slate-200/70 dark:border-slate-700/70">
                  <div class="flex justify-between gap-2">
                    <span class="font-semibold text-xs">${esc(quote?.name || row.name)}</span>
                    <span class="text-[10px] text-slate-400">${esc(row.symbol)}</span>
                  </div>
                  ${quote ? `
                    <p class="text-xs font-semibold mt-2">USD ${quote.priceUsdPerUnit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${quote.unitLabel || 'provider unit'}</p>
                    <p class="text-[11px] text-emerald-600 dark:text-emerald-300 mt-1">${priceMyrPerUnit === null ? 'MYR conversion unavailable' : `RM ${priceMyrPerUnit.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${quote.unitLabel || 'provider unit'}${priceMyrPerGram === null ? '' : ` · RM ${priceMyrPerGram.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / g`}`}</p>
                    <p class="text-[10px] text-slate-400 mt-1">${quote.updatedAt ? `Metal quote: ${esc(new Date(quote.updatedAt).toLocaleString())}` : 'Metal quote timestamp unavailable'}</p>
                  ` : `<p class="text-xs text-slate-400 mt-2">${market.loading ? 'Loading quote…' : 'Quote unavailable'}</p>`}
                </div>
              `;
            }).join('')}
          </div>
          ${market.errors.length ? `<div class="p-3 rounded-xl bg-amber-500/5 border border-amber-500/15 text-[11px] text-amber-700 dark:text-amber-300"><p class="font-semibold">Some market data could not be loaded</p><p class="mt-1">${market.errors.map(esc).join('<br>')}</p></div>` : ''}
          <p class="text-[10px] leading-4 text-slate-400">Gold, silver, platinum, and palladium quotes are USD per troy ounce; copper is USD per pound. MYR conversions use the provider's daily USD/MYR rate. Holding estimates use your entered weight and purity; dealer premiums, spreads, and taxes are not included. Sources: <a href="https://gold-api.com" target="_blank" rel="noopener noreferrer" class="underline">Gold API</a> and <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer" class="underline">ExchangeRate-API</a>.</p>
        </section>

        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-bold text-sm">${AppState.assetFilter === 'precious_metals' ? 'Precious metal holdings' : 'Saved items'}</h2>
              <p class="text-[11px] text-slate-500 mt-0.5">Things you want to keep organised</p>
            </div>
            <span class="text-xs text-slate-400">${visibleItems.length}</span>
          </div>
          ${visibleItems.length === 0 ? `
            <div class="p-6 text-center rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700 space-y-3">
              <div class="w-11 h-11 mx-auto rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">${iconSvg('gem', 'w-5 h-5')}</div>
              <div>
                <p class="font-semibold text-sm">${AppState.assetFilter === 'precious_metals' ? 'No precious metals yet' : 'No items yet'}</p>
                <p class="text-xs text-slate-500 mt-1">${AppState.assetFilter === 'precious_metals' ? 'Add gold, silver, platinum, palladium, or another metal you own.' : 'Add a valuable, household item, or anything you want to keep track of.'}</p>
              </div>
              <button id="asset-add-empty" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">${AppState.assetFilter === 'precious_metals' ? '+ Add first metal' : '+ Add first item'}</button>
            </div>
          ` : `
            <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
              ${visibleItems.map(entry => {
                const detail = entry.description || (entry.fields || []).find(field => !field.sensitive && field.value)?.value || 'No details added';
                const purchasePrice = (entry.fields || []).find(field => /purchase price/i.test(field.label) && String(field.value || '').trim());
                const category = AppState.vault.categories.find(item => item.id === entry.categoryId);
                const categoryName = category?.id === 'cat_jewelry' ? 'Other Belongings' : category?.name;
                const metalEstimate = metalCategoryIds.has(entry.categoryId) ? getPreciousMetalEstimate(entry) : null;
                return `
                  <button type="button" data-asset-entry="${esc(entry.id)}" class="w-full p-3.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    ${renderEntryIcon(entry.icon, 'w-11 h-11')}
                    <span class="min-w-0 flex-1">
                      <span class="block font-semibold text-sm truncate">${esc(entry.name)}</span>
                      ${categoryName ? `<span class="inline-block text-[10px] text-amber-500 dark:text-amber-300 mt-1">${esc(categoryName)}</span>` : ''}
                      <span class="block text-xs text-slate-500 truncate mt-0.5">${esc(detail)}</span>
                      ${metalCategoryIds.has(entry.categoryId) ? `<span class="block text-[11px] text-amber-600 dark:text-amber-300 mt-1">${metalEstimate === null ? 'Add weight and purity to estimate' : `Current estimate: RM ${metalEstimate.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</span>` : ''}
                      ${purchasePrice ? `<span class="block text-[11px] text-slate-400 mt-1">Paid: ${esc(purchasePrice.value)}</span>` : ''}
                    </span>
                    <span class="text-slate-400" aria-hidden="true">›</span>
                  </button>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </main>
      ${renderBottomNavBar('home')}
    `;

    bindBottomNavBar();
    document.getElementById('asset-back').onclick = () => { AppState.screen = 'home'; AppState.activeProfileId = null; render(); };
    document.getElementById('asset-add-top').onclick = () => openEntryEditorModal(null, 'tpl_jewelry');
    document.getElementById('asset-add-metal').onclick = () => openEntryEditorModal(null, 'tpl_precious_metal');
    document.getElementById('asset-refresh-prices').onclick = refreshPreciousMetalMarket;
    document.getElementById('asset-filter-metals').onclick = () => {
      AppState.assetFilter = AppState.assetFilter === 'precious_metals' ? 'all' : 'precious_metals';
      render();
    };
    const emptyAddButton = document.getElementById('asset-add-empty');
    if (emptyAddButton) emptyAddButton.onclick = () => openEntryEditorModal(null, AppState.assetFilter === 'precious_metals' ? 'tpl_precious_metal' : 'tpl_jewelry');
    document.querySelectorAll('[data-asset-profile]').forEach(button => {
      button.onclick = () => { AppState.activeProfileId = button.dataset.assetProfile; render(); };
    });
    document.querySelectorAll('[data-asset-entry]').forEach(button => {
      button.onclick = () => openEntryDetail(button.dataset.assetEntry);
    });
    if (market.status === 'idle' && !market.loading) refreshPreciousMetalMarket();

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
          return `
            <div class="rounded-3xl overflow-hidden bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 shadow-xl">
              <div class="h-40 overflow-hidden relative">
                ${thumb ? `<img src="${esc(thumb)}" class="w-full h-full object-cover" />` : renderPlaceholderArt('vehicle', selected.name)}
                <span class="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-semibold">Owned</span>
              </div>
              <div class="p-4 space-y-2.5">
                <h2 class="text-lg font-bold truncate">${esc(selected.name)}</h2>
                <button id="veh-open-detail" class="text-xs font-semibold text-indigo-400">View Full Details ›</button>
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
    if (od && selected) od.onclick = () => openEntryDetail(selected.id);
  }

  function renderExpensesScreen() {
    const app = document.getElementById('app');
    const entries = AppState.vault.entries.filter(e => !e.deletedAt);
    let totalSpent = 0, totalIncome = 0;
    const items = [];

    entries.forEach(e => {
      const prof = AppState.vault.profiles.find(p => p.id === e.profileId);
      let spent = 0, income = 0;
      (e.fields || []).forEach(f => {
        const lbl = (f.label || '').toLowerCase();
        const num = parseFloat(String(f.value || '').replace(/[^0-9.-]/g, ''));
        if (isNaN(num)) return;
        if (lbl.includes('purchase price') || lbl.includes('expense') || lbl === 'price (rm)') spent += num;
        if (lbl.includes('income')) income += num;
      });
      if (spent > 0 || income > 0) {
        totalSpent += spent;
        totalIncome += income;
        items.push({ entry: e, profName: prof?.name || '', spent, income });
      }
    });
    const net = totalIncome - totalSpent;

    app.innerHTML = `
      <header class="sticky top-0 z-30 bg-slate-50/95 dark:bg-surface-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button id="exp-back" class="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800">${iconSvg('back', 'w-5 h-5')}</button>
        <h1 class="font-bold text-base">Expenses &amp; Income</h1>
        <div class="w-9"></div>
      </header>
      <main class="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full pb-24">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="p-3 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700">
            <p class="text-[11px] text-slate-400">Total Spent</p>
            <p class="text-base font-bold text-rose-400 mt-0.5">RM${totalSpent.toLocaleString()}</p>
          </div>
          <div class="p-3 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700">
            <p class="text-[11px] text-slate-400">Income</p>
            <p class="text-base font-bold text-emerald-400 mt-0.5">RM${totalIncome.toLocaleString()}</p>
          </div>
          <div class="p-3 rounded-2xl bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700">
            <p class="text-[11px] text-slate-400">Balance</p>
            <p class="text-base font-bold ${net >= 0 ? 'text-blue-400' : 'text-amber-400'} mt-0.5">${net >= 0 ? '+' : ''}RM${net.toLocaleString()}</p>
          </div>
        </div>
        <div class="bg-white dark:bg-surface-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-100 dark:divide-slate-700/60">
          ${items.length === 0 ? `<p class="p-6 text-center text-xs text-slate-500">No expense or income records yet. Add Purchase Price, Expense, or Income fields to any record.</p>` : items.map(it => `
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
                ${it.income ? `<p class="font-bold text-emerald-400">+RM${it.income.toLocaleString()}</p>` : ''}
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
        if (e) openEntryDetail(e.id);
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
        if (e) openEntryDetail(e.id);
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
        if (e) openEntryDetail(e.id);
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
    const legacyMetalCategories = [
      { pattern: /\bgold\b/i, categoryId: 'cat_metal_gold' },
      { pattern: /\bsilver\b/i, categoryId: 'cat_metal_silver' },
      { pattern: /\bplatinum\b/i, categoryId: 'cat_metal_platinum' },
      { pattern: /\bpalladium\b/i, categoryId: 'cat_metal_palladium' }
    ];
    AppState.vault.entries.forEach(entry => {
      if (!['cat_jewelry', 'cat_asset_gold', 'cat_asset_collectibles'].includes(entry.categoryId)) return;
      const metalText = [entry.name, ...(entry.fields || [])
        .filter(field => /type|metal/i.test(field.label))
        .map(field => field.value)]
        .join(' ');
      const match = legacyMetalCategories.find(item => item.pattern.test(metalText));
      if (match) entry.categoryId = match.categoryId;
      else if (entry.categoryId === 'cat_asset_gold') entry.categoryId = 'cat_metal_other';
    });
    AppState.vault.categories = AppState.vault.categories.filter(category => category.id !== 'cat_asset_gold');
    const preciousMetalCategoryIds = getPreciousMetalCategoryIds();
    AppState.vault.entries.forEach(entry => {
      if (!preciousMetalCategoryIds.has(entry.categoryId)) return;
      const fields = entry.fields || [];
      const legacyField = fields.find(field => /purity\s*\/\s*weight/i.test(field.label));
      if (!legacyField) return;
      const parsed = String(legacyField.value || '').match(/([\d,.]+)\s*g\b.*?(?:•|,)\s*([\d,.]+)/i);
      if (!parsed) return;
      if (!fields.some(field => /^weight\s*\(g\)$/i.test(field.label))) {
        fields.push({ id: uid(), label: 'Weight (g)', type: 'Number', value: parsed[1].replace(/,/g, ''), sensitive: false });
      }
      if (!fields.some(field => /^purity\s*\(‰\)$/i.test(field.label))) {
        fields.push({ id: uid(), label: 'Purity (‰)', type: 'Number', value: parsed[2].replace(/,/g, ''), sensitive: false });
      }
      entry.fields = fields.filter(field => field !== legacyField);
    });
    DEFAULT_TEMPLATES.forEach(dt => {
      const index = AppState.vault.templates.findIndex(t => t.id === dt.id);
      if (index < 0) AppState.vault.templates.push(JSON.parse(JSON.stringify(dt)));
      else if (['tpl_ladang', 'tpl_jewelry', 'tpl_precious_metal'].includes(dt.id)) {
        AppState.vault.templates[index] = JSON.parse(JSON.stringify(dt));
      }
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
