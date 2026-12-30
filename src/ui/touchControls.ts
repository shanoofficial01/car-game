import type { InputManager } from '../engine/input';
import { getModeMeta } from '../games/registry';
import type { ControlInput, GameModeId } from '../types/shared';

export class TouchControls {
  private el: HTMLElement;
  private input: InputManager;

  constructor(parent: HTMLElement, input: InputManager) {
    this.input = input;
    this.el = document.createElement('div');
    this.el.className = 'touch-layer hidden';
    parent.appendChild(this.el);
  }

  public configure(mode: GameModeId, visible: boolean): void {
    const labels = getModeMeta(mode).touchLabels;
    this.el.classList.toggle('hidden', !visible);
    this.el.innerHTML = `
      <div class="touch-cluster">
        <div class="touch-dpad">
          <div></div>
          <button class="touch-btn" data-key="up" type="button">${mode === 'car-race' ? 'GAS' : '▲'}</button>
          <div></div>
          <button class="touch-btn" data-key="left" type="button">◀</button>
          <button class="touch-btn" data-key="down" type="button">${mode === 'ufc-fight' ? 'SLIP' : '▼'}</button>
          <button class="touch-btn" data-key="right" type="button">▶</button>
        </div>
      </div>
      <div class="touch-cluster">
        <div class="touch-action-grid">
          <button class="touch-btn action fire" data-key="action1" type="button">${labels.action1}</button>
          <button class="touch-btn action fire" data-key="action2" type="button">${labels.action2}</button>
          <button class="touch-btn action" data-key="action3" type="button">${labels.action3}</button>
          <button class="touch-btn action boost" data-key="boost" type="button">${labels.boost}</button>
        </div>
      </div>
    `;

    this.el.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((btn) => {
      const key = btn.getAttribute('data-key') as keyof ControlInput;
      const press = (e: Event) => {
        e.preventDefault();
        btn.classList.add('pressed');
        this.input.setTouchButton(key, true);
      };
      const release = (e: Event) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        this.input.setTouchButton(key, false);
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  public setVisible(visible: boolean): void {
    this.el.classList.toggle('hidden', !visible);
    if (!visible) this.input.clearTouch();
  }
}
