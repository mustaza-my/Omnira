/* Fictional, test-safe sample-vault data used by Dev Mode. */
(() => {
  'use strict';

  window.VaultoraSampleData = ({ AppState, uid, nowISO }) => {
    // =========================================================================
    // Sample vault data and profile generation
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
        { name: 'Alex Morgan', desc: 'Sample profile · Work & Personal', color: '#6366f1', initials: 'AM', vehicle: 0 },
        { name: 'Jordan Lee', desc: 'Sample profile · Travel & Accounts', color: '#10b981', initials: 'JL', vehicle: 1 },
        { name: 'Casey Rivera', desc: 'Sample profile · Family & Household', color: '#ec4899', initials: 'CR', vehicle: 2 },
        { name: 'Riley Patel', desc: 'Sample profile · Projects & Vehicles', color: '#f59e0b', initials: 'RP', vehicle: 3 },
        { name: 'Sam Taylor', desc: 'Sample profile · Personal & Gaming', color: '#06b6d4', initials: 'ST', vehicle: 1 },
        { name: 'Avery Kim', desc: 'Sample profile · Work & Travel', color: '#8b5cf6', initials: 'AK', vehicle: 0 },
        { name: 'Jamie Chen', desc: 'Sample profile · Home & Utilities', color: '#14b8a6', initials: 'JC', vehicle: 2 },
        { name: 'Taylor Quinn', desc: 'Sample profile · Everyday Accounts', color: '#f97316', initials: 'TQ', vehicle: 3 },
        { name: 'Morgan Reed', desc: 'Sample profile · Household & Travel', color: '#0891b2', initials: 'MR', vehicle: 0 },
        { name: 'Drew Parker', desc: 'Sample profile · Work & Home', color: '#ca8a04', initials: 'DP', vehicle: 2 },
        { name: 'Robin Ellis', desc: 'Sample profile · Personal & Vehicles', color: '#7c3aed', initials: 'RE', vehicle: 1 },
        { name: 'Cameron Blake', desc: 'Sample profile · Family & Accounts', color: '#db2777', initials: 'CB', vehicle: 3 }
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
        const name = `Sample User ${String(fallbackNumber).padStart(2, '0')}`;
        const fallbackIndex = fallbackNumber - 1;
        fallbackNumber++;
        if (existingNames.has(name.toLowerCase())) continue;
        selected.push({
          name,
          desc: 'Sample profile · Everyday records',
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
        const sampleNumber = String(baseProfileCount + idx + 1).padStart(3, '0');
        const slug = person.name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
        const email = `${slug}@example.test`;
        const vehicle = vehicleOptions[person.vehicle];
        const avatar = makeDevAvatarDataUrl(person.color, '#0f172a', person.initials);
        const profile = {
          id: pid, name: person.name, description: person.desc, color: person.color, avatar,
          spaceType: 'user', pinHash: '', archived: false, order: nextOrder + idx, createdAt: ts,
          emails: [
              { id: uid(), provider: 'Sample', address: email, isPrimary: true, notes: 'Fictional Dev Mode address' },
              { id: uid(), provider: 'Sample', address: `work.${slug}@example.test`, isPrimary: false, notes: 'Fictional Dev Mode address' }
          ]
        };
        const entries = [
          {
              id: uid(), profileId: pid, name: 'Personal Details', categoryId: 'cat_personal',
              icon: { type: 'svg', value: 'user' }, description: 'Fictional sample identity and contact details',
              tags: ['sample', 'identity'], favorite: true, pinned: false, deletedAt: null,
            createdAt: ts, updatedAt: ts, accessedAt: ts,
            fields: [
              { id: uid(), label: 'Name', type: 'Text', value: person.name, sensitive: false },
                { id: uid(), label: 'Sample Reference', type: 'Text', value: `SAMPLE-ID-${sampleNumber}`, sensitive: false },
                { id: uid(), label: 'Phone', type: 'Phone', value: `SAMPLE-PHONE-${sampleNumber}`, sensitive: false },
              { id: uid(), label: 'Email', type: 'Email', value: email, sensitive: false }
            ],
            history: []
          },
          {
              id: uid(), profileId: pid, name: `${vehicle.car} — Vehicle`, categoryId: 'cat_vehicles',
              icon: { type: 'app', value: vehicle.icon }, description: 'Fictional sample vehicle record',
              tags: ['sample', 'vehicle'], favorite: false, pinned: false, deletedAt: null,
            createdAt: ts, updatedAt: ts, accessedAt: ts,
            fields: [
              { id: uid(), label: 'Make / Model', type: 'Text', value: vehicle.car, sensitive: false },
                { id: uid(), label: 'Registration Reference', type: 'Text', value: `SAMPLE-VEH-${sampleNumber}`, sensitive: false },
                { id: uid(), label: 'Year', type: 'Number', value: vehicle.year, sensitive: false },
                { id: uid(), label: 'Colour', type: 'Text', value: ['Pearl White', 'Graphite Grey', 'Ocean Blue', 'Silver'][idx % 4], sensitive: false }
            ],
            history: []
          },
          {
              id: uid(), profileId: pid, name: 'Online Banking — Sample Bank', categoryId: 'cat_banks',
              icon: { type: 'svg', value: 'bank' }, description: 'Fictional account for testing forms and masking',
              tags: ['sample', 'account'], favorite: false, pinned: false, deletedAt: null,
            createdAt: ts, updatedAt: ts, accessedAt: ts,
            fields: [
                { id: uid(), label: 'Username', type: 'Text', value: `user.${sampleNumber}@example.test`, sensitive: false },
                { id: uid(), label: 'Account Reference', type: 'Account Number', value: `SAMPLE-ACCOUNT-${sampleNumber}`, sensitive: true },
                { id: uid(), label: 'Password', type: 'Password', value: `SAMPLE-ONLY-NOT-A-REAL-SECRET-${sampleNumber}`, sensitive: true },
                { id: uid(), label: 'Website', type: 'URL', value: 'https://bank.example.test', sensitive: false }
              ],
              history: []
            },
            {
              id: uid(), profileId: pid, name: 'Home Wi-Fi', categoryId: 'cat_wifi',
              icon: { type: 'svg', value: 'wifi' }, description: 'Fictional home network settings',
              tags: ['sample', 'home', 'wifi'], favorite: false, pinned: false, deletedAt: null,
              createdAt: ts, updatedAt: ts, accessedAt: ts,
              fields: [
                { id: uid(), label: 'Network Name', type: 'Text', value: `SampleHome-${sampleNumber}`, sensitive: false },
                { id: uid(), label: 'Password', type: 'Password', value: `SAMPLE-ONLY-NOT-A-REAL-SECRET-${sampleNumber}`, sensitive: true },
                { id: uid(), label: 'Router Location', type: 'Text', value: ['Living room', 'Hallway cabinet', 'Home office'][idx % 3], sensitive: false }
              ],
              history: []
            },
            {
              id: uid(), profileId: pid, name: 'Streaming Subscription', categoryId: 'cat_subs',
              icon: { type: 'svg', value: 'star' }, description: 'Fictional subscription details',
              tags: ['sample', 'subscription'], favorite: false, pinned: false, deletedAt: null,
              createdAt: ts, updatedAt: ts, accessedAt: ts,
              fields: [
                { id: uid(), label: 'Service', type: 'Text', value: ['Netflix', 'Spotify', 'YouTube Premium'][idx % 3], sensitive: false },
                { id: uid(), label: 'Plan', type: 'Text', value: ['Standard', 'Individual', 'Family'][idx % 3], sensitive: false },
                { id: uid(), label: 'Renewal Date', type: 'Date', value: '2027-01-15', sensitive: false },
                { id: uid(), label: 'Login Email', type: 'Email', value: email, sensitive: false }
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
        id: uid(), name: 'Alex Morgan', description: 'Sample profile · Personal accounts', color: '#3b82f6', avatar: '', pinHash: '', archived: false, order: 0, createdAt: nowISO(),
        emails: [
          { id: uid(), provider: 'Sample', address: 'alex.morgan@example.test', isPrimary: true, notes: 'Fictional sample address' },
          { id: uid(), provider: 'Sample', address: 'alex.morgan.work@example.test', isPrimary: false, notes: 'Fictional work address' }
        ]
      };
      const p2 = { id: uid(), name: 'Morgan Household', description: 'Sample household bills & Wi-Fi', color: '#10b981', avatar: '', pinHash: '', archived: false, order: 1, createdAt: nowISO() };
      AppState.vault.profiles = [p1, p2];

      const ts = nowISO();
      AppState.vault.entries = [
        {
          id: uid(), profileId: p1.id, name: 'Everyday Debit Card', categoryId: 'cat_cards',
          icon: { type: 'app', value: 'bsn' }, description: 'Fictional sample debit-card record',
          tags: ['sample', 'banking', 'debit'], favorite: true, pinned: true, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'Number', type: 'Account Number', value: 'SAMPLE-CARD-001', sensitive: true },
            { id: uid(), label: 'EXP', type: 'Text', value: '01/30', sensitive: false },
            { id: uid(), label: 'CVV', type: 'PIN', value: 'SAMPLE-CVV', sensitive: true },
            { id: uid(), label: 'PIN', type: 'PIN', value: 'SAMPLE-PIN', sensitive: true }
          ],
          history: []
        },
        {
          id: uid(), profileId: p1.id, name: 'Digital Identity Record', categoryId: 'cat_gov',
          icon: { type: 'app', value: 'mydigitalid' }, description: 'Fictional identity record for interface testing',
          tags: ['sample', 'gov', 'identity'], favorite: true, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'Username', type: 'Text', value: 'alex.morgan@example.test', sensitive: false },
            { id: uid(), label: 'Password', type: 'Password', value: 'SAMPLE-ONLY-NOT-A-REAL-SECRET', sensitive: true },
            { id: uid(), label: 'Identity Reference', type: 'Account Number', value: 'SAMPLE-ID-001', sensitive: true },
            { id: uid(), label: 'PIN', type: 'PIN', value: 'SAMPLE-PIN', sensitive: true },
            { id: uid(), label: 'Recovery Email', type: 'Email', value: 'recovery@example.test', sensitive: false },
            { id: uid(), label: 'Notes', type: 'Multiline Text', value: 'Fictional Dev Mode sample record. Do not use these values to sign in.', sensitive: false }
          ],
          history: []
        },
        {
          id: uid(), profileId: p1.id, name: 'Online Banking — Sample', categoryId: 'cat_banks',
          icon: { type: 'app', value: 'maybank' }, description: 'Fictional online banking record',
          tags: ['sample', 'banking'], favorite: false, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'Username', type: 'Text', value: 'alex.morgan@example.test', sensitive: false },
            { id: uid(), label: 'Password', type: 'Password', value: 'SAMPLE-ONLY-NOT-A-REAL-SECRET', sensitive: true },
            { id: uid(), label: 'Account Number', type: 'Account Number', value: 'SAMPLE-ACCOUNT-001', sensitive: true },
            { id: uid(), label: 'Website', type: 'URL', value: 'https://bank.example.test', sensitive: false }
          ],
          history: []
        },
        {
          id: uid(), profileId: p2.id, name: 'Home Wi-Fi', categoryId: 'cat_wifi',
          icon: { type: 'svg', value: 'wifi' }, description: 'Fictional home network details',
          tags: ['sample', 'home', 'wifi'], favorite: true, pinned: true, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts,
          fields: [
            { id: uid(), label: 'SSID', type: 'Text', value: 'SampleHome-5G', sensitive: false },
            { id: uid(), label: 'Password', type: 'Password', value: 'SAMPLE-ONLY-NOT-A-REAL-SECRET', sensitive: true }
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
            { id: uid(), label: 'Plate Number', type: 'Text', value: 'SAMPLE-VEH-001', sensitive: false },
            { id: uid(), label: 'Chassis Reference', type: 'Account Number', value: 'SAMPLE-CHASSIS-001', sensitive: false },
            { id: uid(), label: 'Engine Reference', type: 'Text', value: 'SAMPLE-ENGINE-001', sensitive: false },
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
            { id: uid(), label: 'Plate Number', type: 'Text', value: 'SAMPLE-VEH-002', sensitive: false },
            { id: uid(), label: 'Chassis Reference', type: 'Account Number', value: 'SAMPLE-CHASSIS-002', sensitive: false },
            { id: uid(), label: 'Engine Reference', type: 'Text', value: 'SAMPLE-ENGINE-002', sensitive: false },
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
            { id: uid(), label: 'Plate Number', type: 'Text', value: 'SAMPLE-VEH-003', sensitive: false },
            { id: uid(), label: 'Chassis Reference', type: 'Account Number', value: 'SAMPLE-CHASSIS-003', sensitive: false },
            { id: uid(), label: 'Engine Reference', type: 'Text', value: 'SAMPLE-ENGINE-003', sensitive: false },
            { id: uid(), label: 'Year', type: 'Number', value: '2021', sensitive: false },
            { id: uid(), label: 'Color', type: 'Text', value: 'Jet Grey', sensitive: false }
          ],
          history: []
        }
      ];
      // Add fictional sample land-title records and asset collections.
      const pLadang = {
        id: uid(), name: 'Family Land Records', description: 'Property titles and supporting documents', color: '#16a34a', avatar: '', spaceType: 'ladang', iconEmoji: '🏠',
        pinHash: '', archived: false, order: 10, createdAt: ts, emails: []
      };
      const pLadang2 = {
        id: uid(), name: 'Additional Land Records', description: 'Other property titles and documents', color: '#059669', avatar: '', spaceType: 'ladang', iconEmoji: '📄',
        pinHash: '', archived: false, order: 11, createdAt: ts, emails: []
      };
      const pJewelry = {
        id: uid(), name: 'My Assets', description: 'Personal belongings and valuables', color: '#eab308', avatar: '', spaceType: 'jewelry', iconEmoji: '💎',
        pinHash: '', archived: false, order: 12, createdAt: ts, emails: []
      };
      AppState.vault.profiles.push(pLadang, pLadang2, pJewelry);
      AppState.vault.entries.push(
        {
          id: uid(), profileId: pLadang.id, name: 'Family Home Lot', categoryId: 'cat_ladang',
          icon: { type: 'emoji', value: '🏠' }, description: 'Sample residential land title record',
          tags: ['residential', 'sample'], favorite: true, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Title Type (Geran / Hakmilik)', type: 'Text', value: 'Geran (sample)', sensitive: false },
            { id: uid(), label: 'Title / Hakmilik Number', type: 'Text', value: 'SAMPLE-TITLE-001', sensitive: true },
            { id: uid(), label: 'Lot Number', type: 'Text', value: 'SAMPLE-LOT-001', sensitive: false },
            { id: uid(), label: 'Mukim / Town', type: 'Text', value: 'Sample Mukim', sensitive: false },
            { id: uid(), label: 'District (Daerah)', type: 'Text', value: 'Sample District', sensitive: false },
            { id: uid(), label: 'State (Negeri)', type: 'Text', value: 'Selangor', sensitive: false },
            { id: uid(), label: 'Land Area', type: 'Text', value: '0.15 ha (sample)', sensitive: false },
            { id: uid(), label: 'Tenure (Freehold / Leasehold)', type: 'Text', value: 'Freehold (sample)', sensitive: false },
            { id: uid(), label: 'Land Use Category', type: 'Text', value: 'Residential', sensitive: false },
            { id: uid(), label: 'Registered Owner(s)', type: 'Text', value: 'SAMPLE OWNER', sensitive: true }
          ],
          history: []
        },
        {
          id: uid(), profileId: pLadang.id, name: 'Garden Parcel', categoryId: 'cat_ladang',
          icon: { type: 'emoji', value: '🌱' }, description: 'Sample smallholding title record',
          tags: ['agricultural', 'sample'], favorite: false, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Title Type (Geran / Hakmilik)', type: 'Text', value: 'Geran (sample)', sensitive: false },
            { id: uid(), label: 'Title / Hakmilik Number', type: 'Text', value: 'SAMPLE-TITLE-002', sensitive: true },
            { id: uid(), label: 'Lot Number', type: 'Text', value: 'SAMPLE-LOT-002', sensitive: false },
            { id: uid(), label: 'Mukim / Town', type: 'Text', value: 'Sample Mukim', sensitive: false },
            { id: uid(), label: 'District (Daerah)', type: 'Text', value: 'Sample District', sensitive: false },
            { id: uid(), label: 'State (Negeri)', type: 'Text', value: 'Selangor', sensitive: false },
            { id: uid(), label: 'Land Area', type: 'Text', value: '0.40 ha (sample)', sensitive: false },
            { id: uid(), label: 'Tenure (Freehold / Leasehold)', type: 'Text', value: 'Leasehold (sample)', sensitive: false },
            { id: uid(), label: 'Land Use Category', type: 'Text', value: 'Agriculture', sensitive: false },
            { id: uid(), label: 'Registered Owner(s)', type: 'Text', value: 'SAMPLE OWNER', sensitive: true }
          ],
          history: []
        },
        {
          id: uid(), profileId: pLadang2.id, name: 'Inherited Land Parcel', categoryId: 'cat_ladang',
          icon: { type: 'emoji', value: '🌳' }, description: 'Sample inherited property title record',
          tags: ['inherited', 'sample'], favorite: true, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Title Type (Geran / Hakmilik)', type: 'Text', value: 'Geran (sample)', sensitive: false },
            { id: uid(), label: 'Title / Hakmilik Number', type: 'Text', value: 'SAMPLE-TITLE-003', sensitive: true },
            { id: uid(), label: 'Lot Number', type: 'Text', value: 'SAMPLE-LOT-003', sensitive: false },
            { id: uid(), label: 'Mukim / Town', type: 'Text', value: 'Sample Mukim', sensitive: false },
            { id: uid(), label: 'District (Daerah)', type: 'Text', value: 'Sample District', sensitive: false },
            { id: uid(), label: 'State (Negeri)', type: 'Text', value: 'Perak', sensitive: false },
            { id: uid(), label: 'Land Area', type: 'Text', value: '0.20 ha (sample)', sensitive: false },
            { id: uid(), label: 'Tenure (Freehold / Leasehold)', type: 'Text', value: 'Freehold (sample)', sensitive: false },
            { id: uid(), label: 'Land Use Category', type: 'Text', value: 'Agriculture', sensitive: false },
            { id: uid(), label: 'Registered Owner(s)', type: 'Text', value: 'SAMPLE OWNER', sensitive: true }
          ],
          history: []
        },
        {
          id: uid(), profileId: pLadang2.id, name: 'Shop Lot', categoryId: 'cat_ladang',
          icon: { type: 'emoji', value: '🏬' }, description: 'Sample commercial property title record',
          tags: ['commercial', 'sample'], favorite: false, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Title Type (Geran / Hakmilik)', type: 'Text', value: 'Geran (sample)', sensitive: false },
            { id: uid(), label: 'Title / Hakmilik Number', type: 'Text', value: 'SAMPLE-TITLE-004', sensitive: true },
            { id: uid(), label: 'Lot Number', type: 'Text', value: 'SAMPLE-LOT-004', sensitive: false },
            { id: uid(), label: 'Mukim / Town', type: 'Text', value: 'Sample Mukim', sensitive: false },
            { id: uid(), label: 'District (Daerah)', type: 'Text', value: 'Sample District', sensitive: false },
            { id: uid(), label: 'State (Negeri)', type: 'Text', value: 'Johor', sensitive: false },
            { id: uid(), label: 'Land Area', type: 'Text', value: '0.05 ha (sample)', sensitive: false },
            { id: uid(), label: 'Tenure (Freehold / Leasehold)', type: 'Text', value: 'Leasehold (sample)', sensitive: false },
            { id: uid(), label: 'Land Use Category', type: 'Text', value: 'Commercial', sensitive: false },
            { id: uid(), label: 'Registered Owner(s)', type: 'Text', value: 'SAMPLE OWNER', sensitive: true }
          ],
          history: []
        },
        {
          id: uid(), profileId: pJewelry.id, name: '1 Dinar', categoryId: 'cat_metal_gold',
          icon: { type: 'emoji', value: '🪙' }, description: '4.25 g • 999.9 Gold',
          tags: ['gold'], favorite: true, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Item Name / Type', type: 'Text', value: 'Gold', sensitive: false },
            { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-08-20', sensitive: false },
            { id: uid(), label: 'Purchase Price (RM)', type: 'Number', value: '1850', sensitive: false },
            { id: uid(), label: 'Weight (g)', type: 'Number', value: '4.25', sensitive: false },
            { id: uid(), label: 'Purity (‰)', type: 'Number', value: '999.9', sensitive: false },
            { id: uid(), label: 'Price per Pure Gram (RM)', type: 'Number', value: '', sensitive: false },
            { id: uid(), label: 'Store / Jeweller', type: 'Text', value: 'Gold Shop KL', sensitive: false },
            { id: uid(), label: 'Notes', type: 'Multiline Text', value: 'Good quality gold.', sensitive: false }
          ],
          history: []
        },
        {
          id: uid(), profileId: pJewelry.id, name: '10 Dinar', categoryId: 'cat_metal_gold',
          icon: { type: 'emoji', value: '🥇' }, description: '42.5 g • 999.9 Gold',
          tags: ['gold'], favorite: false, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Item Name / Type', type: 'Text', value: 'Gold', sensitive: false },
            { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-09-10', sensitive: false },
            { id: uid(), label: 'Purchase Price (RM)', type: 'Number', value: '18200', sensitive: false },
            { id: uid(), label: 'Weight (g)', type: 'Number', value: '42.5', sensitive: false },
            { id: uid(), label: 'Purity (‰)', type: 'Number', value: '999.9', sensitive: false },
            { id: uid(), label: 'Price per Pure Gram (RM)', type: 'Number', value: '', sensitive: false },
            { id: uid(), label: 'Store / Jeweller', type: 'Text', value: 'Public Gold', sensitive: false }
          ],
          history: []
        },
        {
          id: uid(), profileId: pJewelry.id, name: 'Silver Bullion 10 oz', categoryId: 'cat_metal_silver',
          icon: { type: 'emoji', value: '🥈' }, description: '311.03 g • 999 Silver',
          tags: ['silver'], favorite: false, pinned: false, deletedAt: null,
          createdAt: ts, updatedAt: ts, accessedAt: ts, attachments: [],
          fields: [
            { id: uid(), label: 'Item Name / Type', type: 'Text', value: 'Silver', sensitive: false },
            { id: uid(), label: 'Purchase Date', type: 'Date', value: '2025-10-02', sensitive: false },
            { id: uid(), label: 'Purchase Price (RM)', type: 'Number', value: '1450', sensitive: false },
            { id: uid(), label: 'Weight (g)', type: 'Number', value: '311.03', sensitive: false },
            { id: uid(), label: 'Purity (‰)', type: 'Number', value: '999', sensitive: false },
            { id: uid(), label: 'Price per Pure Gram (RM)', type: 'Number', value: '', sensitive: false },
            { id: uid(), label: 'Store / Jeweller', type: 'Text', value: 'Public Gold', sensitive: false }
          ],
          history: []
        }
      );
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
