/* Vaultora static app data and configuration. */
(() => {
  'use strict';

  // =========================================================================
  // STATIC CONFIGURATION, ICONS, CATEGORIES & TEMPLATES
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
    cat_jewelry: { placeholder: 'e.g., Gold, House, Car, Laptop', items: ['Gold', 'House', 'Car', 'Laptop', 'Mobile Phone', 'Jewelry', 'Watch', 'Camera', 'Bicycle', 'Furniture'] },
    cat_asset_property: { placeholder: 'e.g., Family Home, Apartment, Shop Lot', items: ['Family Home', 'Apartment', 'Shop Lot', 'Rental Property'] },
    cat_asset_vehicle: { placeholder: 'e.g., Car, Motorcycle, Bicycle', items: ['Car', 'Motorcycle', 'Bicycle', 'Van'] },
    cat_asset_electronics: { placeholder: 'e.g., Laptop, Mobile Phone, Camera', items: ['Laptop', 'Mobile Phone', 'Camera', 'Tablet', 'Television'] },
    cat_asset_furniture: { placeholder: 'e.g., Refrigerator, Sofa, Washing Machine', items: ['Refrigerator', 'Sofa', 'Washing Machine', 'Dining Set', 'Air Conditioner'] },
    cat_asset_collectibles: { placeholder: 'e.g., Coin Collection, Watch, Artwork', items: ['Coin Collection', 'Watch', 'Artwork', 'Antique'] },
    cat_asset_other: { placeholder: 'e.g., Bicycle, Musical Instrument, Equipment', items: ['Bicycle', 'Musical Instrument', 'Equipment', 'Other Belonging'] },
    cat_asset_precious_metals: { placeholder: 'e.g., Gold Bar, Silver Coin, Platinum Ring', items: ['Gold Bar', 'Gold Coin', 'Silver Bar', 'Silver Coin', 'Platinum Ring', 'Palladium Bar'] },
    cat_metal_gold: { placeholder: 'e.g., Gold Bar, Gold Coin, Gold Necklace', items: ['Gold Bar', 'Gold Coin', 'Gold Dinar', 'Gold Necklace', 'Gold Bracelet'] },
    cat_metal_silver: { placeholder: 'e.g., Silver Bar, Silver Coin, Silverware', items: ['Silver Bar', 'Silver Coin', 'Silver Jewellery', 'Silverware'] },
    cat_metal_platinum: { placeholder: 'e.g., Platinum Bar, Platinum Jewellery', items: ['Platinum Bar', 'Platinum Coin', 'Platinum Jewellery'] },
    cat_metal_palladium: { placeholder: 'e.g., Palladium Bar, Palladium Coin', items: ['Palladium Bar', 'Palladium Coin'] },
    cat_metal_other: { placeholder: 'e.g., Copper, Rhodium Bar, Other Metal', items: ['Copper', 'Rhodium Bar', 'Other Metal'] },
    cat_metal_copper: { placeholder: 'e.g., Copper Holding, Copper Coil', items: ['Copper Holding', 'Copper Coil', 'Copper Stock'] },
    cat_ladang: { placeholder: 'e.g., Family Home, Rental Unit, Palm Oil Plot, Durian Orchard', items: ['Family Home', 'Rental Unit', 'Land Title', 'Oil Palm Plot', 'Durian Orchard', 'Coconut Plot'] },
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
    { id: 'cat_ladang', name: 'Land & Property', icon: 'folder', color: '#16a34a', parentId: null, description: 'Properties, land, documents & records' },
    { id: 'cat_jewelry', name: 'Assets & Valuables', icon: 'star', color: '#eab308', parentId: null, description: 'Personal belongings, valuables, photos & notes' },
    { id: 'cat_asset_property', name: 'House / Property', icon: 'folder', color: '#f97316', parentId: 'cat_jewelry', description: 'Homes and other owned property' },
    { id: 'cat_asset_vehicle', name: 'Vehicle', icon: 'car', color: '#0ea5e9', parentId: 'cat_jewelry', description: 'Cars, motorcycles, bicycles, and other vehicles' },
    { id: 'cat_asset_electronics', name: 'Electronics', icon: 'grid', color: '#6366f1', parentId: 'cat_jewelry', description: 'Computers, phones, cameras, and other electronics' },
    { id: 'cat_asset_furniture', name: 'Furniture & Appliances', icon: 'folder', color: '#14b8a6', parentId: 'cat_jewelry', description: 'Household furniture and appliances' },
    { id: 'cat_asset_collectibles', name: 'Collectibles', icon: 'star', color: '#a855f7', parentId: 'cat_jewelry', description: 'Collections and keepsakes' },
    { id: 'cat_asset_other', name: 'Other Belongings', icon: 'key', color: '#64748b', parentId: 'cat_jewelry', description: 'Other items you want to keep track of' },
    { id: 'cat_asset_precious_metals', name: 'Precious Metals', icon: 'gem', color: '#ca8a04', parentId: 'cat_jewelry', description: 'Gold, silver, platinum, palladium, and custom metals' },
    { id: 'cat_metal_gold', name: 'Gold', icon: 'star', color: '#eab308', parentId: 'cat_asset_precious_metals', description: 'Gold bars, coins, jewelry, and other gold items' },
    { id: 'cat_metal_silver', name: 'Silver', icon: 'star', color: '#94a3b8', parentId: 'cat_asset_precious_metals', description: 'Silver bars, coins, jewelry, and other silver items' },
    { id: 'cat_metal_platinum', name: 'Platinum', icon: 'star', color: '#64748b', parentId: 'cat_asset_precious_metals', description: 'Platinum items and holdings' },
    { id: 'cat_metal_palladium', name: 'Palladium', icon: 'star', color: '#8b5cf6', parentId: 'cat_asset_precious_metals', description: 'Palladium items and holdings' },
    { id: 'cat_metal_other', name: 'Other Metals', icon: 'gem', color: '#0ea5e9', parentId: 'cat_asset_precious_metals', description: 'Add another metal by entering its name' },
    { id: 'cat_metal_copper', name: 'Copper', icon: 'star', color: '#b45309', parentId: 'cat_metal_other', description: 'Copper holdings and copper items' },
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
      id: 'tpl_precious_metal', name: 'Precious Metal', categoryId: 'cat_asset_precious_metals', icon: { type: 'svg', value: 'gem' },
      fields: [
        { label: 'Metal / Material', type: 'Text', sensitive: false },
        { label: 'Form (bar, coin, jewellery)', type: 'Text', sensitive: false },
        { label: 'Market Symbol (Optional)', type: 'Text', sensitive: false },
        { label: 'Purity (‰)', type: 'Number', sensitive: false },
        { label: 'Weight (g)', type: 'Number', sensitive: false },
        { label: 'Price per Pure Gram (RM)', type: 'Number', sensitive: false },
        { label: 'Purchase Price (RM)', type: 'Number', sensitive: false },
        { label: 'Purchase Date', type: 'Date', sensitive: false },
        { label: 'Storage Location', type: 'Text', sensitive: false },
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
      id: 'tpl_ladang', name: 'Land / Property Record', categoryId: 'cat_ladang', icon: { type: 'emoji', value: '🏠' },
      fields: [
        { label: 'Title Type (Geran / Hakmilik)', type: 'Text', sensitive: false },
        { label: 'Title / Hakmilik Number', type: 'Text', sensitive: true },
        { label: 'Lot Number', type: 'Text', sensitive: false },
        { label: 'Mukim / Town', type: 'Text', sensitive: false },
        { label: 'District (Daerah)', type: 'Text', sensitive: false },
        { label: 'State (Negeri)', type: 'Text', sensitive: false },
        { label: 'Land Area', type: 'Text', sensitive: false },
        { label: 'Tenure (Freehold / Leasehold)', type: 'Text', sensitive: false },
        { label: 'Land Use Category', type: 'Text', sensitive: false },
        { label: 'Registered Owner(s)', type: 'Text', sensitive: true },
        { label: 'Issue / Purchase Date', type: 'Date', sensitive: false },
        { label: 'Notes', type: 'Multiline Text', sensitive: false }
      ]
    },
    {
      id: 'tpl_jewelry', name: 'Asset / Belonging', categoryId: 'cat_jewelry', icon: { type: 'emoji', value: '📦' },
      fields: [
        { label: 'Type', type: 'Text', sensitive: false },
        { label: 'Brand / Model', type: 'Text', sensitive: false },
        { label: 'Serial / Reference No.', type: 'Text', sensitive: false },
        { label: 'Purchase Date', type: 'Date', sensitive: false },
        { label: 'Purchase Price (RM)', type: 'Number', sensitive: false },
        { label: 'Location', type: 'Text', sensitive: false },
        { label: 'Warranty Expiry', type: 'Date', sensitive: false },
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

  window.VaultoraConfig = {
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
  };
})();
