import {
  type CameraMode,
  getSettings,
  type GraphicsQuality,
  type TouchLayout,
  updateSettings,
} from '../engine/settings';

export function openSettingsModal(
  parent: HTMLElement,
  onClose?: () => void
): () => void {
  const existing = parent.querySelector('#settings-modal-backdrop');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.id = 'settings-modal-backdrop';
  backdrop.className = 'modal-backdrop';

  const render = () => {
    const s = getSettings();
    backdrop.innerHTML = `
      <div class="modal-card settings-card" role="dialog" aria-modal="true" aria-label="Controls and Graphics Settings">
        <div class="result-header" style="text-align:left; display:flex; align-items:center; justify-content:space-between; gap:12px;">
          <div>
            <div class="kicker">Controls &amp; Graphics</div>
            <h2 style="margin:2px 0 0; font-size:1.25rem;">Settings</h2>
          </div>
          <button id="settings-close-btn" class="btn btn-ghost btn-sm" type="button">Done</button>
        </div>

        <div class="settings-grid">
          <div class="settings-item">
            <label class="field-label">Camera View (Car &amp; Jet)</label>
            <div class="seg-group">
              ${(
                [
                  ['chase', '3D Chase'],
                  ['close', 'Close'],
                  ['hood', 'Hood / Nose'],
                ] as Array<[CameraMode, string]>
              )
                .map(
                  ([val, label]) => `
                <button class="seg-btn ${s.cameraMode === val ? 'active' : ''}" data-cam="${val}" type="button">${label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="settings-item">
            <label class="field-label">Auto-Accelerate (Asphalt Style)</label>
            <div class="seg-group">
              <button class="seg-btn ${s.autoAccelerate ? 'active' : ''}" data-auto-accel="true" type="button">ON</button>
              <button class="seg-btn ${!s.autoAccelerate ? 'active' : ''}" data-auto-accel="false" type="button">OFF</button>
            </div>
          </div>

          <div class="settings-item">
            <label class="field-label">Mobile Touch Steering</label>
            <div class="seg-group">
              ${(
                [
                  ['buttons', 'Buttons'],
                  ['joystick', 'Virtual Joystick'],
                ] as Array<[TouchLayout, string]>
              )
                .map(
                  ([val, label]) => `
                <button class="seg-btn ${s.touchLayout === val ? 'active' : ''}" data-touch-layout="${val}" type="button">${label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="settings-item">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <label class="field-label" for="sens-slider">Steering Sensitivity</label>
              <span id="sens-val" class="badge host">${s.steerSensitivity.toFixed(2)}×</span>
            </div>
            <input id="sens-slider" class="range-input" type="range" min="0.6" max="1.6" step="0.05" value="${s.steerSensitivity}" />
          </div>

          <div class="settings-item">
            <label class="field-label">3D Graphics Quality</label>
            <div class="seg-group">
              ${(
                [
                  ['high', 'High (Shadows)'],
                  ['medium', 'Medium (Fast)'],
                ] as Array<[GraphicsQuality, string]>
              )
                .map(
                  ([val, label]) => `
                <button class="seg-btn ${s.graphicsQuality === val ? 'active' : ''}" data-gfx="${val}" type="button">${label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="settings-item">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <label class="field-label" for="vol-slider">SFX Volume</label>
              <span id="vol-val" class="badge">${Math.round(s.sfxVolume * 100)}%</span>
            </div>
            <input id="vol-slider" class="range-input" type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
          </div>

          <div class="settings-item">
            <label class="field-label">Retro CRT Scanlines</label>
            <div class="seg-group">
              <button class="seg-btn ${s.crtFilter ? 'active' : ''}" data-crt="true" type="button">ON</button>
              <button class="seg-btn ${!s.crtFilter ? 'active' : ''}" data-crt="false" type="button">OFF</button>
            </div>
          </div>
        </div>
      </div>
    `;

    backdrop.querySelector('#settings-close-btn')?.addEventListener('click', close);
    backdrop.querySelectorAll('[data-cam]').forEach((b) =>
      b.addEventListener('click', () => {
        updateSettings({ cameraMode: b.getAttribute('data-cam') as CameraMode });
        render();
      })
    );
    backdrop.querySelectorAll('[data-auto-accel]').forEach((b) =>
      b.addEventListener('click', () => {
        updateSettings({ autoAccelerate: b.getAttribute('data-auto-accel') === 'true' });
        render();
      })
    );
    backdrop.querySelectorAll('[data-touch-layout]').forEach((b) =>
      b.addEventListener('click', () => {
        updateSettings({ touchLayout: b.getAttribute('data-touch-layout') as TouchLayout });
        render();
      })
    );
    backdrop.querySelectorAll('[data-gfx]').forEach((b) =>
      b.addEventListener('click', () => {
        updateSettings({ graphicsQuality: b.getAttribute('data-gfx') as GraphicsQuality });
        render();
      })
    );
    backdrop.querySelectorAll('[data-crt]').forEach((b) =>
      b.addEventListener('click', () => {
        updateSettings({ crtFilter: b.getAttribute('data-crt') === 'true' });
        render();
      })
    );
    backdrop.querySelector('#sens-slider')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      updateSettings({ steerSensitivity: val });
      const label = backdrop.querySelector('#sens-val');
      if (label) label.textContent = `${val.toFixed(2)}×`;
    });
    backdrop.querySelector('#vol-slider')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      updateSettings({ sfxVolume: val });
      const label = backdrop.querySelector('#vol-val');
      if (label) label.textContent = `${Math.round(val * 100)}%`;
    });
  };

  const close = () => {
    backdrop.remove();
    onClose?.();
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  render();
  parent.appendChild(backdrop);
  return close;
}
