/* Reusable Vaultora interface helpers. */
(() => {
  'use strict';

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

  function createUI({ AppState, iconSvg, SVG_ICONS, PREDEFINED_APPS }) {
    function esc(str) {
      if (str === null || str === undefined) return '';
      return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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

    function renderPlaceholderArt(kind, label = '') {
      if (kind === 'ladang') {
        return `<svg viewBox="0 0 400 160" class="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
          <defs><linearGradient id="lg_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#164e63"/><stop offset="55%" stop-color="#14532d"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs>
          <rect width="400" height="160" fill="url(#lg_bg)"/>
          <circle cx="323" cy="35" r="22" fill="#fde68a" opacity="0.24"/>
          <path d="M0 122 Q90 94 190 118 T400 108 L400 160 L0 160Z" fill="#0f766e" opacity="0.55"/>
          <path d="M0 137 Q120 112 250 137 T400 126 L400 160 L0 160Z" fill="#064e3b" opacity="0.8"/>
          <path d="M145 91 200 48l55 43v49h-110V91Z" fill="#e2e8f0" opacity="0.92"/>
          <path d="m135 94 65-51 65 51" fill="none" stroke="#bae6fd" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M185 140v-33h30v33M158 99h18v18h-18zm66 0h18v18h-18z" fill="#0f172a" opacity="0.75"/>
          <text x="200" y="154" text-anchor="middle" fill="#ecfeff" font-size="10" font-family="sans-serif" opacity="0.8">${esc(label || 'Property')}</text>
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
    return {
      esc,
      openModal,
      closeModal,
      copySensitive,
      openImageCropperModal,
      renderPlaceholderArt,
      renderEntryIcon,
      renderProfileAvatar,
      passwordStrength
    };
  }

  window.VaultoraUI = { showToast, createUI };
})();
