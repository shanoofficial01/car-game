import { type ControlInput, createEmptyInput } from '../types/shared';

const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Keyboard + virtual touch input aggregator.
 * Safely skips preventDefault when text inputs/textareas have focus so users
 * can type room codes and callsigns without interference.
 */
export class InputManager {
  private keys = new Set<string>();
  private touch: ControlInput = createEmptyInput();
  private active = false;

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    const isTyping =
      target !== null &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

    if (isTyping) return;

    if (this.active && PREVENT_DEFAULT_KEYS.has(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.touch = createEmptyInput();
  };

  public attach(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.keys.clear();
    this.touch = createEmptyInput();
  }

  public setGameplayActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.keys.clear();
      this.touch = createEmptyInput();
    }
  }

  public setTouchButton(button: keyof ControlInput, pressed: boolean): void {
    this.touch[button] = pressed;
  }

  public clearTouch(): void {
    this.touch = createEmptyInput();
  }

  public getSnapshot(): ControlInput {
    const k = this.keys;
    return {
      up: this.touch.up || k.has('KeyW') || k.has('ArrowUp'),
      down: this.touch.down || k.has('KeyS') || k.has('ArrowDown'),
      left: this.touch.left || k.has('KeyA') || k.has('ArrowLeft'),
      right: this.touch.right || k.has('KeyD') || k.has('ArrowRight'),
      action1: this.touch.action1 || k.has('KeyJ') || k.has('KeyZ'),
      action2: this.touch.action2 || k.has('KeyK') || k.has('KeyX') || k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyE'),
      action3: this.touch.action3 || k.has('KeyL') || k.has('KeyC'),
      action4: this.touch.action4 || k.has('KeyU') || k.has('KeyQ') || k.has('KeyV'),
      action5: this.touch.action5 || k.has('KeyI') || k.has('KeyR') || k.has('KeyB'),
      action6: this.touch.action6 || k.has('KeyO') || k.has('KeyF'),
      boost: this.touch.boost || k.has('Space'),
    };
  }
}
