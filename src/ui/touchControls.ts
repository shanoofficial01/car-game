import type { InputManager } from '../engine/input';
import { getSettings } from '../engine/settings';
import { getModeMeta } from '../games/registry';
import type { ControlInput, GameModeId } from '../types/shared';

export class TouchControls {
  private el: HTMLElement;
  private input: InputManager;
  private activePointers = new Map<number, { key: keyof ControlInput; btn: HTMLElement }>();
  private keyCounts = new Map<keyof ControlInput, number>();
  private joyPointerId: number | null = null;
  private boundClear = () => this.releaseAll();

  constructor(parent: HTMLElement, input: InputManager) {
    this.input = input;
    this.el = document.createElement('div');
    this.el.className = 'touch-layer hidden';
    parent.appendChild(this.el);
    window.addEventListener('blur', this.boundClear);
    document.addEventListener('visibilitychange', this.boundClear);
  }

  private pressKey(pointerId: number, key: keyof ControlInput, btn: HTMLElement): void {
    const prev = this.activePointers.get(pointerId);
    if (prev && prev.key === key) return;
    if (prev) this.releasePointer(pointerId);

    this.activePointers.set(pointerId, { key, btn });
    btn.classList.add('pressed');
    const count = (this.keyCounts.get(key) || 0) + 1;
    this.keyCounts.set(key, count);
    this.input.setTouchButton(key, true);
  }

  private releasePointer(pointerId: number): void {
    const entry = this.activePointers.get(pointerId);
    if (!entry) return;
    this.activePointers.delete(pointerId);
    entry.btn.classList.remove('pressed');
    const next = Math.max(0, (this.keyCounts.get(entry.key) || 1) - 1);
    this.keyCounts.set(entry.key, next);
    if (next === 0) {
      this.input.setTouchButton(entry.key, false);
    }
  }

  private releaseAll(): void {
    for (const [, entry] of this.activePointers) {
      entry.btn.classList.remove('pressed');
    }
    this.activePointers.clear();
    this.keyCounts.clear();
    this.joyPointerId = null;
    this.input.clearTouch();
  }

  public configure(mode: GameModeId, visible: boolean): void {
    this.releaseAll();
    const settings = getSettings();
    const labels = getModeMeta(mode).touchLabels;
    this.el.classList.toggle('hidden', !visible);

    const useJoystick = settings.touchLayout === 'joystick' && mode !== 'ufc-fight';

    if (mode === 'ufc-fight') {
      this.el.innerHTML = `
        <div class="touch-cluster touch-left-fight">
          <div class="touch-fight-move">
            <button class="touch-btn touch-dir" data-key="left" type="button" aria-label="Move Left">◀</button>
            <button class="touch-btn touch-dir" data-key="right" type="button" aria-label="Move Right">▶</button>
          </div>
          <div class="touch-fight-def">
            <button class="touch-btn touch-def" data-key="action3" type="button">${labels.action3}</button>
            <button class="touch-btn touch-def boost" data-key="boost" type="button">${labels.boost}</button>
          </div>
        </div>
        <div class="touch-cluster">
          <div class="touch-fight-grid">
            <button class="touch-btn action fire" data-key="action1" type="button">${labels.action1}</button>
            <button class="touch-btn action fire" data-key="action2" type="button">${labels.action2}</button>
            <button class="touch-btn action combo" data-key="action5" type="button">${labels.action5 || '2× HIT'}</button>
            <button class="touch-btn action kick" data-key="action4" type="button">${labels.action4 || 'KICK'}</button>
            <button class="touch-btn action dive" data-key="action6" type="button">${labels.action6 || 'DIVE'}</button>
          </div>
        </div>
      `;
    } else if (mode === 'car-race') {
      const leftPad = useJoystick
        ? `<div class="touch-joy-base" id="touch-joystick" aria-label="Steering Joystick"><div class="touch-joy-knob" id="touch-joy-knob"></div></div>`
        : `<div class="touch-steer-pad">
             <button class="touch-btn touch-steer" data-key="left" type="button" aria-label="Steer Left">◀</button>
             <button class="touch-btn touch-steer" data-key="right" type="button" aria-label="Steer Right">▶</button>
           </div>`;

      const rightPad = settings.autoAccelerate
        ? `<div class="touch-action-grid">
             <button class="touch-btn action boost touch-span-2" data-key="boost" type="button">${labels.boost}</button>
             <button class="touch-btn action" data-key="action2" type="button">${labels.action2}</button>
             <button class="touch-btn action" data-key="down" type="button">${labels.action3}</button>
           </div>`
        : `<div class="touch-action-grid">
             <button class="touch-btn action boost" data-key="boost" type="button">${labels.boost}</button>
             <button class="touch-btn action gas" data-key="up" type="button">GAS</button>
             <button class="touch-btn action" data-key="action2" type="button">${labels.action2}</button>
             <button class="touch-btn action" data-key="down" type="button">${labels.action3}</button>
           </div>`;

      this.el.innerHTML = `
        <div class="touch-cluster">${leftPad}</div>
        <div class="touch-cluster">${rightPad}</div>
      `;
    } else {
      const leftPad = useJoystick
        ? `<div class="touch-joy-base" id="touch-joystick" aria-label="Flight Stick"><div class="touch-joy-knob" id="touch-joy-knob"></div></div>`
        : `<div class="touch-dpad">
             <div></div>
             <button class="touch-btn" data-key="up" type="button" aria-label="Throttle">▲</button>
             <div></div>
             <button class="touch-btn" data-key="left" type="button" aria-label="Turn Left">◀</button>
             <button class="touch-btn" data-key="down" type="button" aria-label="Airbrake">▼</button>
             <button class="touch-btn" data-key="right" type="button" aria-label="Turn Right">▶</button>
           </div>`;

      this.el.innerHTML = `
        <div class="touch-cluster">${leftPad}</div>
        <div class="touch-cluster">
          <div class="touch-action-grid">
            <button class="touch-btn action fire" data-key="action1" type="button">${labels.action1}</button>
            <button class="touch-btn action fire" data-key="action2" type="button">${labels.action2}</button>
            <button class="touch-btn action" data-key="action3" type="button">${labels.action3}</button>
            <button class="touch-btn action boost" data-key="boost" type="button">${labels.boost}</button>
          </div>
        </div>
      `;
    }

    // Bind button multi-touch
    this.el.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((btn) => {
      const key = btn.getAttribute('data-key') as keyof ControlInput;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture?.(e.pointerId);
        this.pressKey(e.pointerId, key, btn);
      });
      btn.addEventListener('pointermove', (e) => {
        if (!this.activePointers.has(e.pointerId)) return;
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]') as HTMLElement | null;
        if (target && this.el.contains(target)) {
          const nextKey = target.getAttribute('data-key') as keyof ControlInput;
          if (nextKey) this.pressKey(e.pointerId, nextKey, target);
        }
      });
      btn.addEventListener('pointerup', (e) => {
        e.preventDefault();
        this.releasePointer(e.pointerId);
      });
      btn.addEventListener('pointercancel', (e) => {
        e.preventDefault();
        this.releasePointer(e.pointerId);
      });
    });

    // Bind analog-feel Virtual Joystick
    const joyBase = this.el.querySelector('#touch-joystick') as HTMLElement | null;
    const joyKnob = this.el.querySelector('#touch-joy-knob') as HTMLElement | null;
    if (joyBase && joyKnob) {
      const maxR = 34;
      const dead = 0.22;
      const applyJoy = (clientX: number, clientY: number) => {
        const rect = joyBase.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(maxR, dist);
        const nx = dist > 0.001 ? (dx / dist) * clamped : 0;
        const ny = dist > 0.001 ? (dy / dist) * clamped : 0;
        joyKnob.style.transform = `translate(${nx}px, ${ny}px)`;
        const rx = nx / maxR;
        const ry = ny / maxR;
        this.input.setTouchButton('left', rx < -dead);
        this.input.setTouchButton('right', rx > dead);
        if (mode === 'jet-race') {
          this.input.setTouchButton('up', ry < -dead);
          this.input.setTouchButton('down', ry > dead);
        }
      };
      const resetJoy = () => {
        this.joyPointerId = null;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this.input.setTouchButton('left', false);
        this.input.setTouchButton('right', false);
        if (mode === 'jet-race') {
          this.input.setTouchButton('up', false);
          this.input.setTouchButton('down', false);
        }
      };
      joyBase.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        joyBase.setPointerCapture?.(e.pointerId);
        this.joyPointerId = e.pointerId;
        applyJoy(e.clientX, e.clientY);
      });
      joyBase.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        applyJoy(e.clientX, e.clientY);
      });
      joyBase.addEventListener('pointerup', (e) => {
        if (e.pointerId === this.joyPointerId) resetJoy();
      });
      joyBase.addEventListener('pointercancel', (e) => {
        if (e.pointerId === this.joyPointerId) resetJoy();
      });
    }
  }

  public setVisible(visible: boolean): void {
    this.el.classList.toggle('hidden', !visible);
    if (!visible) this.releaseAll();
  }
}
