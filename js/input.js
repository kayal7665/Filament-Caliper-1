(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  const MAIN_LEFT_CODES = new Set(['KeyA']);
  const MAIN_RIGHT_CODES = new Set(['KeyD']);
  const SEC_LEFT_CODES = new Set(['ArrowLeft']);
  const SEC_RIGHT_CODES = new Set(['ArrowRight']);
  const SPAN_OPEN_CODES = new Set(['ArrowUp']);
  const SPAN_CLOSE_CODES = new Set(['ArrowDown']);
  const VERT_UP_CODES = new Set(['KeyW']);
  const VERT_DOWN_CODES = new Set(['KeyS']);
  const SHIFT_CODES = new Set(['ShiftLeft', 'ShiftRight']);

  const MOVEMENT_CODES = new Set([
    ...MAIN_LEFT_CODES,
    ...MAIN_RIGHT_CODES,
    ...SEC_LEFT_CODES,
    ...SEC_RIGHT_CODES,
    ...SPAN_OPEN_CODES,
    ...SPAN_CLOSE_CODES,
    ...VERT_UP_CODES,
    ...VERT_DOWN_CODES,
  ]);

  /**
   * Unified mouse/pointer, wheel, and keyboard input system for the vernier caliper.
   * Supports independent control of the movable main jaw (A/D or drag), secondary jaw
   * (Left/Right arrows or drag), symmetric aperture (Up/Down/W/S), and beam translation.
   */
  class InputSystem {
    constructor(options) {
      this.canvas = options.canvas;
      this.renderer = options.renderer;
      this.onTogglePause = options.onTogglePause || null;
      this.onToggleDebug = options.onToggleDebug || null;
      this.onReset = options.onReset || null;
      this.onCommit = options.onCommit || null;
      this.onPointerClick = options.onPointerClick || null;

      this.heldKeys = new Set();
      this.shiftHeld = false;
      this.snapEnabled = false;
      this.wheelDelta = 0;
      this.wheelAlt = false;
      this.activeSource = 'idle'; // 'idle' | 'mouse' | 'keyboard' | 'wheel'
      this.lastActivityTimer = 0;

      this.pointer = {
        x: 0,
        y: 0,
        inside: false,
        down: false,
        dragging: false,
        pointerId: null,
        dragStartX: 0,
        dragStartY: 0,
        dragJustStarted: false,
      };

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onKeyUp = this._onKeyUp.bind(this);
      this._onPointerDown = this._onPointerDown.bind(this);
      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerUp = this._onPointerUp.bind(this);
      this._onPointerEnter = this._onPointerEnter.bind(this);
      this._onPointerLeave = this._onPointerLeave.bind(this);
      this._onWheel = this._onWheel.bind(this);
      this._onBlur = this._onBlur.bind(this);

      this.attach();
    }

    attach() {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);

      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      window.addEventListener('pointerup', this._onPointerUp);
      window.addEventListener('pointercancel', this._onPointerUp);
      this.canvas.addEventListener('pointerenter', this._onPointerEnter);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
      this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    }

    destroy() {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);

      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('pointerenter', this._onPointerEnter);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
      this.canvas.removeEventListener('wheel', this._onWheel);
    }

    reset() {
      this.heldKeys.clear();
      this.shiftHeld = false;
      this.wheelDelta = 0;
      this.wheelAlt = false;
      this.pointer.down = false;
      this.pointer.dragging = false;
      this.pointer.pointerId = null;
      this.pointer.dragJustStarted = false;
      this.activeSource = 'idle';
      this.lastActivityTimer = 0;
    }

    _updatePointerPosition(event) {
      const pt = this.renderer.clientToLogical(event.clientX, event.clientY);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
    }

    _onKeyDown(event) {
      const code = event.code;

      if (SHIFT_CODES.has(code)) {
        this.shiftHeld = true;
        return;
      }

      if (MOVEMENT_CODES.has(code)) {
        event.preventDefault();
        this.heldKeys.add(code);
        this.shiftHeld = Boolean(event.shiftKey) || this.shiftHeld;
        this.activeSource = 'keyboard';
        this.lastActivityTimer = 0.6;
        return;
      }

      if (event.repeat) {
        return;
      }

      if (code === 'Space') {
        event.preventDefault();
        if (this.onTogglePause) {
          this.onTogglePause();
        }
      } else if (code === 'Backquote' || code === 'F3') {
        event.preventDefault();
        if (this.onToggleDebug) {
          this.onToggleDebug();
        }
      } else if (code === 'KeyG') {
        this.snapEnabled = !this.snapEnabled;
      } else if (code === 'Enter') {
        event.preventDefault();
        if (this.onCommit) {
          this.onCommit();
        }
      } else if (code === 'KeyR') {
        if (this.onReset) {
          this.onReset();
        }
      }
    }

    _onKeyUp(event) {
      const code = event.code;
      if (SHIFT_CODES.has(code)) {
        this.shiftHeld = Boolean(event.shiftKey);
        return;
      }
      this.heldKeys.delete(code);
    }

    _onPointerDown(event) {
      if (event.button !== 0) {
        return;
      }
      this._updatePointerPosition(event);
      this.pointer.inside = true;
      if (this.onPointerClick && this.onPointerClick(this.pointer.x, this.pointer.y)) {
        event.preventDefault();
        return;
      }
      this.pointer.down = true;
      this.pointer.dragging = true;
      this.pointer.pointerId = event.pointerId;
      this.pointer.dragStartX = this.pointer.x;
      this.pointer.dragStartY = this.pointer.y;
      this.pointer.dragJustStarted = true;
      this.shiftHeld = Boolean(event.shiftKey);
      this.activeSource = 'mouse';
      this.lastActivityTimer = 0.6;

      if (typeof this.canvas.setPointerCapture === 'function') {
        try {
          this.canvas.setPointerCapture(event.pointerId);
        } catch (_) {
          // Ignore environments without pointer capture support
        }
      }
    }

    _onPointerMove(event) {
      this._updatePointerPosition(event);
      this.pointer.inside = true;
      this.shiftHeld = Boolean(event.shiftKey) || this.shiftHeld;
      if (this.pointer.dragging) {
        this.activeSource = 'mouse';
        this.lastActivityTimer = 0.6;
      }
    }

    _onPointerUp(event) {
      if (!this.pointer.down) {
        return;
      }
      if (
        this.pointer.pointerId !== null &&
        event.pointerId !== undefined &&
        event.pointerId !== this.pointer.pointerId
      ) {
        return;
      }
      if (typeof this.canvas.releasePointerCapture === 'function' && this.pointer.pointerId !== null) {
        try {
          this.canvas.releasePointerCapture(this.pointer.pointerId);
        } catch (_) {
          // Ignore if already released
        }
      }
      this.pointer.down = false;
      this.pointer.dragging = false;
      this.pointer.pointerId = null;
      this.pointer.dragJustStarted = false;
    }

    _onPointerEnter() {
      this.pointer.inside = true;
    }

    _onPointerLeave() {
      this.pointer.inside = false;
    }

    _onWheel(event) {
      event.preventDefault();
      const raw = event.deltaY !== 0 ? -event.deltaY : event.deltaX;
      const notch = Math.max(-3, Math.min(3, raw / 100));
      this.wheelDelta += notch;
      this.wheelAlt = Boolean(event.altKey);
      this.shiftHeld = Boolean(event.shiftKey);
      this.activeSource = 'wheel';
      this.lastActivityTimer = 0.6;
    }

    _onBlur() {
      this.reset();
    }

    _axisFromSets(negSet, posSet) {
      let dir = 0;
      for (const code of this.heldKeys) {
        if (posSet.has(code)) {
          dir += 1;
          break;
        }
      }
      for (const code of this.heldKeys) {
        if (negSet.has(code)) {
          dir -= 1;
          break;
        }
      }
      return dir;
    }

    /** Independent Main Jaw direction: A (-1) / D (+1). */
    getMainDirection() {
      return this._axisFromSets(MAIN_LEFT_CODES, MAIN_RIGHT_CODES);
    }

    /** Independent Secondary Jaw direction: ArrowLeft (-1) / ArrowRight (+1). */
    getSecondaryDirection() {
      return this._axisFromSets(SEC_LEFT_CODES, SEC_RIGHT_CODES);
    }

    /** Symmetric aperture direction: ArrowDown (-1) / ArrowUp (+1). */
    getApertureDirection() {
      return this._axisFromSets(SPAN_CLOSE_CODES, SPAN_OPEN_CODES);
    }

    /** Vertical caliper elevation direction: W (-1 up) / S (+1 down). */
    getVerticalDirection() {
      return this._axisFromSets(VERT_UP_CODES, VERT_DOWN_CODES);
    }

    isMovingAny() {
      return (
        this.getMainDirection() !== 0 ||
        this.getSecondaryDirection() !== 0 ||
        this.getApertureDirection() !== 0 ||
        this.getVerticalDirection() !== 0
      );
    }

    isPrecision() {
      return this.shiftHeld;
    }

    isSnapEnabled() {
      return this.snapEnabled;
    }

    toggleSnap() {
      this.snapEnabled = !this.snapEnabled;
      return this.snapEnabled;
    }

    consumeWheel() {
      const payload = { delta: this.wheelDelta, alt: this.wheelAlt };
      this.wheelDelta = 0;
      this.wheelAlt = false;
      return payload;
    }

    consumeWheelDelta() {
      const d = this.wheelDelta;
      this.wheelDelta = 0;
      return d;
    }

    consumeDragJustStarted() {
      const flag = this.pointer.dragJustStarted;
      this.pointer.dragJustStarted = false;
      return flag;
    }

    tick(dt) {
      if (this.lastActivityTimer > 0 && !this.pointer.dragging && !this.isMovingAny()) {
        this.lastActivityTimer = Math.max(0, this.lastActivityTimer - dt);
        if (this.lastActivityTimer === 0) {
          this.activeSource = 'idle';
        }
      }
    }

    setCursor(cursor) {
      if (this.canvas && this.canvas.style) {
        this.canvas.style.cursor = cursor;
      }
    }
  }

  App.InputSystem = InputSystem;
})(window);
