/* Optional sample-vault data used by the demo actions. */
(() => {
  'use strict';

  window.VaultoraSampleData = ({ AppState, uid, nowISO }) => {
    // =========================================================================
    // Demo vault data and random profile generation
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

    return { generateDevRandomUsers, loadSampleDataIntoVault };
  };
})();
