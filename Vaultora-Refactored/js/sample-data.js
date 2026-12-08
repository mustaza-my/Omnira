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
      const max = Math.max(1, Math.min(5, Math.floor(Number(maxCount)) || 5));
      const min = Math.min(2, max);
      const count = min + Math.floor(Math.random() * (max - min + 1));
      const vehicleOptions = [
        { car: 'Toyota Vios', icon: 'toyota', year: '2022' },
        { car: 'Honda City', icon: 'honda', year: '2021' },
        { car: 'Proton Saga', icon: 'proton', year: '2023' },
        { car: 'Perodua Bezza', icon: 'perodua', year: '2020' }
      ];
      const pool = [
        { name: 'Alex Morgan', desc: 'Work & Personal', color: '#6366f1', initials: 'AM', vehicle: 0 },
        { name: 'Jordan Lee', desc: 'Travel & Accounts', color: '#10b981', initials: 'JL', vehicle: 1 },
        { name: 'Casey Rivera', desc: 'Family & Household', color: '#ec4899', initials: 'CR', vehicle: 2 },
        { name: 'Riley Patel', desc: 'Projects & Vehicles', color: '#f59e0b', initials: 'RP', vehicle: 3 },
        { name: 'Sam Taylor', desc: 'Personal & Gaming', color: '#06b6d4', initials: 'ST', vehicle: 1 },
        { name: 'Avery Kim', desc: 'Work & Travel', color: '#8b5cf6', initials: 'AK', vehicle: 0 },
        { name: 'Jamie Chen', desc: 'Home & Utilities', color: '#14b8a6', initials: 'JC', vehicle: 2 },
        { name: 'Taylor Quinn', desc: 'Everyday Accounts', color: '#f97316', initials: 'TQ', vehicle: 3 }
      ];
      const existingNames = new Set(AppState.vault.profiles.map(profile => String(profile.name || '').trim().toLowerCase()));
      const shuffled = [...pool];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      const selected = [];
      shuffled.forEach(person => {
        if (selected.length >= count || existingNames.has(person.name.toLowerCase())) return;
        selected.push(person);
        existingNames.add(person.name.toLowerCase());
      });

      let fallbackNumber = 1;
      while (selected.length < count) {
        const name = `Demo User ${String(fallbackNumber).padStart(2, '0')}`;
        const fallbackIndex = fallbackNumber - 1;
        fallbackNumber++;
        if (existingNames.has(name.toLowerCase())) continue;
        selected.push({
          name,
          desc: 'Synthetic Demo Profile',
          color: ['#0ea5e9', '#84cc16', '#d946ef', '#eab308'][fallbackIndex % 4],
          initials: `D${String(fallbackNumber - 1).slice(-1)}`,
          vehicle: fallbackIndex % vehicleOptions.length
        });
        existingNames.add(name.toLowerCase());
      }

      const ts = nowISO();
      const baseProfileCount = AppState.vault.profiles.length;
      const nextOrder = AppState.vault.profiles.reduce((maxOrder, profile) => Math.max(maxOrder, Number(profile.order) || 0), -1) + 1;

      selected.forEach((person, idx) => {
        const pid = uid();
        const demoNumber = String(baseProfileCount + idx + 1).padStart(3, '0');
        const slug = person.name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
        const email = `${slug}@example.com`;
        const vehicle = vehicleOptions[person.vehicle];
        const avatar = makeDevAvatarDataUrl(person.color, '#0f172a', person.initials);
        const profile = {
          id: pid, name: person.name, description: person.desc, color: person.color, avatar,
          spaceType: 'user', pinHash: '', archived: false, order: nextOrder + idx, createdAt: ts,
          emails: [
            { id: uid(), provider: 'Example', address: email, isPrimary: true, notes: 'Synthetic demo address' },
            { id: uid(), provider: 'Example', address: `work.${slug}@example.com`, isPrimary: false, notes: 'Synthetic demo address' }
          ]
        };
        const entries = [
          {
            id: uid(), profileId: pid, name: 'Demo Identity', categoryId: 'cat_personal',
            icon: { type: 'svg', value: 'user' }, description: 'Synthetic profile details',
            tags: ['demo', 'identity'], favorite: true, pinned: false, deletedAt: null,
            createdAt: ts, updatedAt: ts, accessedAt: ts,
            fields: [
              { id: uid(), label: 'Name', type: 'Text', value: person.name, sensitive: false },
              { id: uid(), label: 'Reference ID', type: 'Text', value: `DEMO-ID-${demoNumber}`, sensitive: false },
              { id: uid(), label: 'Phone', type: 'Phone', value: `000-000-${String(1000 + baseProfileCount + idx).slice(-4)}`, sensitive: false },
              { id: uid(), label: 'Email', type: 'Email', value: email, sensitive: false }
            ],
            history: []
          },
          {
            id: uid(), profileId: pid, name: vehicle.car, categoryId: 'cat_vehicles',
            icon: { type: 'app', value: vehicle.icon }, description: 'Synthetic demo vehicle',
            tags: ['demo', 'vehicle'], favorite: false, pinned: false, deletedAt: null,
            createdAt: ts, updatedAt: ts, accessedAt: ts,
            fields: [
              { id: uid(), label: 'Make / Model', type: 'Text', value: vehicle.car, sensitive: false },
              { id: uid(), label: 'Registration', type: 'Text', value: `DEMO-${demoNumber}`, sensitive: false },
              { id: uid(), label: 'Year', type: 'Number', value: vehicle.year, sensitive: false }
            ],
            history: []
          },
          {
            id: uid(), profileId: pid, name: 'Demo Account', categoryId: 'cat_banks',
            icon: { type: 'svg', value: 'key' }, description: 'Fake credentials for UI testing only',
            tags: ['demo', 'account'], favorite: false, pinned: false, deletedAt: null,
            createdAt: ts, updatedAt: ts, accessedAt: ts,
            fields: [
              { id: uid(), label: 'Username', type: 'Text', value: `demo.user${demoNumber}`, sensitive: false },
              { id: uid(), label: 'Password', type: 'Password', value: `DEMO-ONLY-NOT-A-REAL-SECRET-${demoNumber}`, sensitive: true }
            ],
            history: []
          }
        ];

        AppState.vault.profiles.push(profile);
        AppState.vault.entries.push(...entries);
      });

      return selected.length;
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
