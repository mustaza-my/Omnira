/* Vaultora runtime state and encrypted persistence coordination. */
(() => {
  'use strict';

  window.VaultoraState = ({ CryptoEngine, Storage, DEFAULT_CATEGORIES, DEFAULT_TEMPLATES, showToast, render }) => {
    // =========================================================================
    // Runtime application state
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
      entryReturnScreen: null,
      selectedCategoryId: null,
      selectedTag: null,
      searchQuery: '',
      sortBy: 'name_asc',
      viewMode: 'list',
      showArchivedProfiles: false,
      homeTab: 'all',
      userSelectionMode: false,
      selectedUserIds: new Set(),
      expandedQuickCats: new Set(['cat_vehicles']),
      shoppingFilter: 'All',
      shoppingQuickCat: 'Auto',
      shoppingShowOpts: false,
      shoppingShowBought: true,
      shoppingEditId: null,
      shoppingStoreFilter: 'All',
      shoppingGroupByStore: false,
      shoppingShowDetails: false,
      selectedVehicleId: null,
      assetFilter: 'all',
      metalMarketData: { status: 'idle', loading: false, quotes: {}, myrPerUsd: null, fxUpdatedAt: null, errors: [], lastFetchedAt: null },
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
        assetShoppingList: [],
        settings: {
          theme: 'dark',
          autoLockMinutes: 5,
          clipboardClearSeconds: 30,
          trashAutoCleanDays: 30,
          viewMode: 'list',
          sortBy: 'name_asc',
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
    // Encrypted persistence and auto-lock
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

    return { AppState, createEmptyVault, saveVault, saveMeta, resetAutoLock, lockVault };
  };
})();
