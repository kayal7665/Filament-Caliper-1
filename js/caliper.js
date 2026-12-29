(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Tungsten-glow precision Vernier Caliper with independently movable
   * Main Jaw (left datum carriage) and Secondary Jaw (right vernier slider carriage).
   *
   * Visual anatomy:
   *  - Brushed dark-steel graduated Main Beam with backlit amber mm scale & end stops
   *  - Sliding steel depth-probe rod extending from the right end of the beam
   *  - Movable Main Jaw: tall sweeping upper outside-measuring blade, lower inside horn,
   *    knurled brass lock screw, datum index window, and tungsten-lit bevel edge
   *  - Movable Secondary Jaw (Vernier Carriage): tall sweeping blade, lower inside horn,
   *    10-division neon cyan vernier sub-scale window, rotating brass thumbwheel,
   *    top lock screw, and embedded digital mm LCD readout
   */
  class Caliper {
    constructor(config, input) {
      this.config = config.caliper;
      this.palette = config.render;
      this.input = input || null;

      this.hoveredTarget = null; // 'main' | 'secondary' | 'span' | null
      this.dragTarget = null; // 'main' | 'secondary' | 'span' | null
      this.lastActiveJaw = 'secondary'; // 'main' | 'secondary'
      this.prevDragX = 0;

      this.reset();
    }

    reset() {
      this.mainX = this.config.initialMainX;
      this.prevMainX = this.mainX;
      this.targetMainX = this.mainX;

      this.secondaryX = this.config.initialSecondaryX;
      this.prevSecondaryX = this.secondaryX;
      this.targetSecondaryX = this.secondaryX;

      this.rollerAngle = 0;
      this.prevRollerAngle = 0;

      this.hoveredTarget = null;
      this.dragTarget = null;
      this.lastActiveJaw = 'secondary';
      this.prevDragX = 0;
    }

    get gap() {
      return this.secondaryX - this.mainX;
    }

    get targetGap() {
      return this.targetSecondaryX - this.targetMainX;
    }

    getMillimeters(pxValue) {
      const v = pxValue !== undefined ? pxValue : this.gap;
      return v * this.config.pxToMm;
    }

    getMainMm() {
      return (this.mainX - this.config.railMinX) * this.config.pxToMm;
    }

    getSecondaryMm() {
      return (this.secondaryX - this.config.railMinX) * this.config.pxToMm;
    }

    _clampMain(x) {
      const maxX = Math.min(this.config.railMaxX - this.config.minGap, this.targetSecondaryX - this.config.minGap);
      const minX = Math.max(this.config.railMinX, this.targetSecondaryX - this.config.maxGap);
      return Math.max(minX, Math.min(maxX, x));
    }

    _clampSecondary(x) {
      const minX = Math.max(this.config.railMinX + this.config.minGap, this.targetMainX + this.config.minGap);
      const maxX = Math.min(this.config.railMaxX, this.targetMainX + this.config.maxGap);
      return Math.max(minX, Math.min(maxX, x));
    }

    _translateSpan(deltaX) {
      const span = this.targetSecondaryX - this.targetMainX;
      const minMain = this.config.railMinX;
      const maxMain = this.config.railMaxX - span;
      const nextMain = Math.max(minMain, Math.min(maxMain, this.targetMainX + deltaX));
      this.targetMainX = nextMain;
      this.targetSecondaryX = nextMain + span;
    }

    /**
     * Hit-test logical pointer position against the caliper assembly.
     * Returns 'main' | 'secondary' | 'span' | null.
     */
    hitTest(lx, ly) {
      const beamY = this.config.beamY;
      const beamTop = beamY - this.config.beamHeight * 0.5;
      const beamBot = beamY + this.config.beamHeight * 0.5;

      // Upper sweeping jaw band (y = 274..566)
      const inJawY = ly >= beamTop - 210 && ly <= beamBot + 52;
      if (inJawY) {
        // Main jaw (left carriage + sweeping blade)
        if (lx >= this.mainX - 42 && lx <= this.mainX + 10) {
          return 'main';
        }
        // Secondary jaw (right vernier carriage + readout + sweeping blade)
        if (lx >= this.secondaryX - 10 && lx <= this.secondaryX + 78) {
          return 'secondary';
        }
      }

      // Main beam body between jaws -> translate both jaws together
      if (ly >= beamTop - 6 && ly <= beamBot + 6) {
        if (lx > this.mainX + 10 && lx < this.secondaryX - 10) {
          return 'span';
        }
      }

      return null;
    }

    update(dt) {
      this.prevMainX = this.mainX;
      this.prevSecondaryX = this.secondaryX;
      this.prevRollerAngle = this.rollerAngle;

      if (this.input) {
        this.input.tick(dt);

        const precision = this.input.isPrecision();
        const scale = precision ? this.config.fineMultiplier : 1;
        const ptr = this.input.pointer;

        // 1. Pointer drag control (independent main jaw, secondary jaw, or rigid span)
        if (ptr.dragging) {
          if (this.input.consumeDragJustStarted()) {
            const hit = this.hitTest(ptr.x, ptr.y);
            if (hit) {
              this.dragTarget = hit;
            } else {
              // Clicking outside moves the closer jaw smoothly toward the pointer
              const dMain = Math.abs(ptr.x - this.targetMainX);
              const dSec = Math.abs(ptr.x - this.targetSecondaryX);
              if (dMain <= dSec) {
                this.dragTarget = 'main';
                this.targetMainX = this._clampMain(ptr.x);
              } else {
                this.dragTarget = 'secondary';
                this.targetSecondaryX = this._clampSecondary(ptr.x);
              }
            }
            if (this.dragTarget === 'main' || this.dragTarget === 'secondary') {
              this.lastActiveJaw = this.dragTarget;
            }
            this.prevDragX = ptr.x;
          } else if (this.dragTarget) {
            const deltaX = (ptr.x - this.prevDragX) * scale;
            this.prevDragX = ptr.x;
            if (this.dragTarget === 'main') {
              this.targetMainX = this._clampMain(this.targetMainX + deltaX);
            } else if (this.dragTarget === 'secondary') {
              this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + deltaX);
            } else if (this.dragTarget === 'span') {
              this._translateSpan(deltaX);
            }
          }
        } else {
          this.dragTarget = null;
        }

        // 2. Mouse wheel incremental adjustment on hovered/active jaw
        const wheel = this.input.consumeWheelDelta();
        if (wheel !== 0) {
          const step = wheel * this.config.wheelStep * scale;
          const target =
            this.hoveredTarget === 'main' || this.hoveredTarget === 'secondary'
              ? this.hoveredTarget
              : this.lastActiveJaw;
          if (target === 'main') {
            this.targetMainX = this._clampMain(this.targetMainX - step);
            this.lastActiveJaw = 'main';
          } else {
            this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + step);
            this.lastActiveJaw = 'secondary';
          }
        }

        // 3. Independent keyboard controls
        const mainDir = this.input.getMainDirection();
        const secDir = this.input.getSecondaryDirection();
        const spanDir = this.input.getApertureDirection();
        const kbDelta = this.config.keyboardSpeed * scale * dt;

        if (mainDir !== 0) {
          this.targetMainX = this._clampMain(this.targetMainX + mainDir * kbDelta);
          this.lastActiveJaw = 'main';
        }
        if (secDir !== 0) {
          this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + secDir * kbDelta);
          this.lastActiveJaw = 'secondary';
        }
        if (spanDir !== 0) {
          const half = spanDir * kbDelta * 0.5;
          this.targetMainX = this._clampMain(this.targetMainX - half);
          this.targetSecondaryX = this._clampSecondary(this.targetSecondaryX + half);
        }

        // Update hover highlight and canvas cursor
        this.hoveredTarget = ptr.inside && !ptr.dragging ? this.hitTest(ptr.x, ptr.y) : null;
        if (this.dragTarget) {
          this.input.setCursor('grabbing');
        } else if (this.hoveredTarget === 'main' || this.hoveredTarget === 'secondary') {
          this.input.setCursor('ew-resize');
        } else if (this.hoveredTarget === 'span') {
          this.input.setCursor('grab');
        } else {
          this.input.setCursor('default');
        }
      }

      // Smooth damped jaw travel with crisp settle
      const speed = this.dragTarget
        ? this.config.dragResponsiveness
        : this.config.smoothResponsiveness;
      const blend = 1 - Math.exp(-speed * dt);

      this.mainX += (this.targetMainX - this.mainX) * blend;
      this.secondaryX += (this.targetSecondaryX - this.secondaryX) * blend;

      if (Math.abs(this.targetMainX - this.mainX) < 0.04) this.mainX = this.targetMainX;
      if (Math.abs(this.targetSecondaryX - this.secondaryX) < 0.04) this.secondaryX = this.targetSecondaryX;

      // Rotate brass thumb roller proportionally to secondary jaw travel
      this.rollerAngle += (this.secondaryX - this.prevSecondaryX) * 0.14;
    }

    render(ctx, alpha) {
      const mX = this.prevMainX + (this.mainX - this.prevMainX) * alpha;
      const sX = this.prevSecondaryX + (this.secondaryX - this.prevSecondaryX) * alpha;
      const roller = this.prevRollerAngle + (this.rollerAngle - this.prevRollerAngle) * alpha;

      const beamY = this.config.beamY;
      const beamH = this.config.beamHeight;
      const beamTop = beamY - beamH * 0.5;
      const spanPx = sX - mX;
      const isPrecision = this.input ? this.input.isPrecision() : false;
      const heat = Math.max(
        0,
        Math.min(1, 1 - (spanPx - this.config.minGap) / (this.config.maxGap - this.config.minGap))
      );

      // Layer order: Depth rod -> Main beam -> Dimension lasers -> Main jaw -> Secondary vernier jaw
      this._drawDepthRod(ctx, beamY, spanPx);
      this._drawMainBeam(ctx, beamTop, beamH, mX, sX, isPrecision);
      this._drawMeasurementGuides(ctx, mX, sX, beamTop, heat, isPrecision);
      this._drawMainJaw(ctx, mX, beamTop, beamH, heat);
      this._drawSecondaryJaw(ctx, sX, beamTop, beamH, heat, isPrecision, roller, spanPx);
    }

    _drawDepthRod(ctx, beamY, spanPx) {
      const startX = this.config.beamRight - 4;
      const ext = Math.max(12, spanPx * 0.34);
      const rodY = beamY - 2;

      // Machined depth blade sliding out of right tail of beam
      const grad = ctx.createLinearGradient(0, rodY, 0, rodY + 4);
      grad.addColorStop(0, '#ffd79a');
      grad.addColorStop(0.35, '#8c9cb2');
      grad.addColorStop(1, '#253042');
      ctx.fillStyle = grad;
      ctx.fillRect(startX, rodY, ext, 4);

      // Subtle glowing end tip
      ctx.fillStyle = '#22e5ff';
      ctx.fillRect(startX + ext - 2, rodY, 2, 4);
    }

    _drawMainBeam(ctx, beamTop, beamH, mX, sX, isPrecision) {
      const left = this.config.beamLeft;
      const right = this.config.beamRight;
      const w = right - left;
      const activeSpan = this.hoveredTarget === 'span' || this.dragTarget === 'span';

      // Drop shadow beneath beam
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.fillRect(left + 2, beamTop + 5, w, beamH + 2);

      // Brushed dark gunmetal main scale bar
      const bodyGrad = ctx.createLinearGradient(0, beamTop, 0, beamTop + beamH);
      bodyGrad.addColorStop(0, '#3a4658');
      bodyGrad.addColorStop(0.18, '#1e2531');
      bodyGrad.addColorStop(0.55, '#11161f');
      bodyGrad.addColorStop(0.88, '#1d2531');
      bodyGrad.addColorStop(1, '#090c12');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(left, beamTop, w, beamH);

      // Outer border highlights (warm brass top lip, cool underside)
      ctx.strokeStyle = activeSpan ? '#ffbe5c' : '#536278';
      ctx.lineWidth = activeSpan ? 1.8 : 1.2;
      ctx.strokeRect(left + 0.5, beamTop + 0.5, w - 1, beamH - 1);

      ctx.fillStyle = 'rgba(255, 168, 72, 0.55)';
      ctx.fillRect(left + 2, beamTop + 1, w - 4, 1.5);

      // Recessed dark backlit scale track along lower half of main beam
      ctx.fillStyle = '#070a0f';
      ctx.fillRect(this.config.railMinX - 8, beamTop + 6, this.config.railMaxX - this.config.railMinX + 16, beamH - 12);

      // Active illuminated measured span strip on the scale track
      ctx.fillStyle = isPrecision
        ? 'rgba(34, 229, 255, 0.24)'
        : 'rgba(255, 140, 26, 0.22)';
      ctx.fillRect(mX, beamTop + 6, Math.max(0, sX - mX), beamH - 12);

      // Graduated millimeter scale marks relative to beam rail zero
      const zeroX = this.config.railMinX;
      const maxPx = this.config.railMaxX - zeroX;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = '600 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

      for (let d = 0; d <= maxPx; d += 4) {
        const tx = zeroX + d;
        const mm = d * this.config.pxToMm;
        const isMajor = Math.abs(mm % 10) < 0.01;
        const isMid = !isMajor && Math.abs(mm % 5) < 0.01;
        const tickH = isMajor ? 10 : isMid ? 6.5 : 3.5;

        const insideSpan = tx >= mX && tx <= sX;
        ctx.strokeStyle = isMajor
          ? insideSpan ? '#ffd98a' : 'rgba(255, 195, 120, 0.72)'
          : insideSpan ? 'rgba(255, 220, 160, 0.65)' : 'rgba(148, 163, 184, 0.42)';
        ctx.lineWidth = isMajor ? 1.2 : 0.8;

        ctx.beginPath();
        ctx.moveTo(tx, beamTop + beamH - 6);
        ctx.lineTo(tx, beamTop + beamH - 6 - tickH);
        ctx.stroke();

        if (isMajor && mm % 20 === 0) {
          ctx.fillStyle = insideSpan ? '#ffe2a6' : 'rgba(203, 213, 225, 0.62)';
          ctx.fillText(`${Math.round(mm)}`, tx, beamTop + 7);
        }
      }

      // Machined brass end caps on left & right tails
      this._drawEndCap(ctx, left - 6, beamTop - 1, 10, beamH + 2);
      this._drawEndCap(ctx, right - 4, beamTop - 1, 10, beamH + 2);
    }

    _drawEndCap(ctx, x, y, w, h) {
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#c88b45');
      grad.addColorStop(0.5, '#7c4c1f');
      grad.addColorStop(1, '#331d0b');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#e5b26e';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    _drawMeasurementGuides(ctx, mX, sX, beamTop, heat, isPrecision) {
      const guideTopY = 248;
      const dimY = 256;
      const span = sX - mX;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Soft ambient tungsten heat shimmer captured between closing jaws
      const midX = (mX + sX) * 0.5;
      const heatAlpha = 0.08 + heat * 0.22;
      const shimmer = ctx.createLinearGradient(mX, 0, sX, 0);
      shimmer.addColorStop(0, `rgba(255, 130, 24, ${heatAlpha.toFixed(3)})`);
      shimmer.addColorStop(0.5, `rgba(255, 200, 90, ${(heatAlpha * 0.5).toFixed(3)})`);
      shimmer.addColorStop(1, `rgba(255, 130, 24, ${heatAlpha.toFixed(3)})`);
      ctx.fillStyle = shimmer;
      ctx.fillRect(mX, 294, Math.max(0, span), beamTop - 294);

      // Dashed vertical laser alignment hairlines extending upward from jaw faces
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.1;
      const lineColor = isPrecision
        ? 'rgba(34, 229, 255, 0.58)'
        : heat > 0.65
          ? 'rgba(255, 128, 28, 0.68)'
          : 'rgba(255, 180, 90, 0.46)';
      ctx.strokeStyle = lineColor;
      ctx.beginPath();
      ctx.moveTo(mX, guideTopY);
      ctx.lineTo(mX, beamTop);
      ctx.moveTo(sX, guideTopY);
      ctx.lineTo(sX, beamTop);
      ctx.stroke();

      // Horizontal dimension bracket spanning cleanly above the filament coil
      ctx.setLineDash([]);
      ctx.strokeStyle = isPrecision ? '#22e5ff' : '#ff9c2a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mX + 1, dimY);
      ctx.lineTo(sX - 1, dimY);
      ctx.stroke();

      // Tiny end arrowheads
      ctx.fillStyle = isPrecision ? '#22e5ff' : '#ff9c2a';
      ctx.beginPath();
      ctx.moveTo(mX + 1, dimY);
      ctx.lineTo(mX + 8, dimY - 3.5);
      ctx.lineTo(mX + 8, dimY + 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sX - 1, dimY);
      ctx.lineTo(sX - 8, dimY - 3.5);
      ctx.lineTo(sX - 8, dimY + 3.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Floating compact span readout pill centered on the dimension bracket
      const mmText = `${this.getMillimeters(span).toFixed(2)} mm`;
      const pillW = 84;
      const pillH = 20;
      ctx.fillStyle = 'rgba(6, 9, 14, 0.88)';
      ctx.strokeStyle = isPrecision ? 'rgba(34, 229, 255, 0.75)' : 'rgba(255, 140, 26, 0.72)';
      ctx.lineWidth = 1.1;
      ctx.fillRect(midX - pillW * 0.5, dimY - pillH * 0.5, pillW, pillH);
      ctx.strokeRect(midX - pillW * 0.5 + 0.5, dimY - pillH * 0.5 + 0.5, pillW - 1, pillH - 1);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isPrecision ? '#67efff' : '#ffd88f';
      ctx.fillText(mmText, midX, dimY + 0.5);
    }

    _drawMainJaw(ctx, innerX, beamTop, beamH, heat) {
      const beamBot = beamTop + beamH;
      const tipTop = beamTop - 208; // Frames glowing tungsten filament coil cleanly
      const nibBot = beamBot + 46; // Lower inside-measuring horn
      const isHighlighted = this.hoveredTarget === 'main' || this.dragTarget === 'main';

      // Soft tungsten-gold aura when hovered, dragged, or near filament
      if (isHighlighted || heat > 0.65) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(innerX - 10, beamTop - 70, 6, innerX - 10, beamTop - 70, 62);
        g.addColorStop(
          0,
          isHighlighted
            ? 'rgba(255, 178, 56, 0.34)'
            : `rgba(255, 118, 22, ${(0.12 + heat * 0.14).toFixed(3)})`
        );
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(innerX - 10, beamTop - 70, 62, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Upper sweeping outside-measuring main blade (extends leftward from innerX)
      const jawGrad = ctx.createLinearGradient(innerX - 38, 0, innerX, 0);
      jawGrad.addColorStop(0, '#141a24');
      jawGrad.addColorStop(0.55, '#252f3f');
      jawGrad.addColorStop(0.88, '#3f4c60');
      jawGrad.addColorStop(1, '#5d4a3a');

      ctx.fillStyle = jawGrad;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop); // Razor tip top-right
      ctx.lineTo(innerX - 4, tipTop + 12);
      ctx.lineTo(innerX - 24, beamTop - 130);
      ctx.lineTo(innerX - 36, beamTop - 52);
      ctx.lineTo(innerX - 40, beamTop - 6);
      ctx.lineTo(innerX - 40, beamBot + 6);
      // Lower inside-measuring horn sweeping down
      ctx.lineTo(innerX - 18, nibBot - 10);
      ctx.lineTo(innerX - 3, nibBot);
      ctx.lineTo(innerX, nibBot - 6);
      ctx.closePath();
      ctx.fill();

      // Structural edge highlight
      ctx.strokeStyle = isHighlighted ? '#ffb547' : '#526278';
      ctx.lineWidth = isHighlighted ? 1.9 : 1.3;
      ctx.stroke();

      // Glowing tungsten-lit inner beveled measurement face
      ctx.strokeStyle = `rgba(255, ${(188 - heat * 62).toFixed(0)}, ${(100 - heat * 56).toFixed(0)}, ${(0.72 + heat * 0.28).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop + 2);
      ctx.lineTo(innerX, nibBot - 7);
      ctx.stroke();

      // Recessed amber-backlit datum cheek plate on carriage
      ctx.fillStyle = 'rgba(10, 12, 18, 0.86)';
      ctx.fillRect(innerX - 35, beamTop + 3, 29, beamH - 6);
      ctx.strokeStyle = isHighlighted ? '#ffb547' : 'rgba(255, 140, 26, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(innerX - 34.5, beamTop + 3.5, 28, beamH - 7);

      // "MAIN" engraved badge & knurled grip bars
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isHighlighted ? '#ffe2a6' : '#ff9c2a';
      ctx.fillText('M', innerX - 20.5, beamTop + beamH * 0.5 + 0.5);

      // Datum index triangle pointing onto scale track
      ctx.fillStyle = '#ff9c2a';
      ctx.beginPath();
      ctx.moveTo(innerX, beamBot - 2);
      ctx.lineTo(innerX - 5, beamBot + 6);
      ctx.lineTo(innerX + 2, beamBot + 6);
      ctx.closePath();
      ctx.fill();

      // Brass knurled datum grip ridges on upper blade shoulder
      ctx.fillStyle = isHighlighted ? '#ffd485' : '#b87634';
      for (let gy = beamTop - 102; gy <= beamTop - 54; gy += 7) {
        ctx.fillRect(innerX - 34, gy, 8, 3);
      }

      // Top locking thumbscrew
      this._drawLockScrew(ctx, innerX - 20, beamTop - 6, '#c88b45', '#ffbe5c');
    }

    _drawSecondaryJaw(ctx, innerX, beamTop, beamH, heat, isPrecision, rollerAngle, spanPx) {
      const beamBot = beamTop + beamH;
      const tipTop = beamTop - 208;
      const nibBot = beamBot + 46;
      const carriageRight = innerX + 76;
      const isHighlighted = this.hoveredTarget === 'secondary' || this.dragTarget === 'secondary';

      // Soft neon cyan aura when hovered/dragged, warm tungsten bounce near filament
      if (isHighlighted || heat > 0.65) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(innerX + 14, beamTop - 70, 6, innerX + 14, beamTop - 70, 66);
        g.addColorStop(
          0,
          isHighlighted
            ? 'rgba(34, 229, 255, 0.34)'
            : `rgba(255, 118, 22, ${(0.12 + heat * 0.14).toFixed(3)})`
        );
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(innerX + 14, beamTop - 70, 66, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Upper sweeping secondary blade + wide vernier slider carriage
      const jawGrad = ctx.createLinearGradient(innerX, 0, innerX + 40, 0);
      jawGrad.addColorStop(0, '#5d4a3a');
      jawGrad.addColorStop(0.14, '#3f4c60');
      jawGrad.addColorStop(0.55, '#252f3f');
      jawGrad.addColorStop(1, '#141a24');

      ctx.fillStyle = jawGrad;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop);
      ctx.lineTo(innerX + 4, tipTop + 12);
      ctx.lineTo(innerX + 24, beamTop - 130);
      ctx.lineTo(innerX + 36, beamTop - 52);
      ctx.lineTo(innerX + 42, beamTop - 6);
      ctx.lineTo(carriageRight, beamTop - 6);
      ctx.lineTo(carriageRight, beamBot + 16);
      ctx.lineTo(innerX + 32, beamBot + 16);
      ctx.lineTo(innerX + 18, nibBot - 10);
      ctx.lineTo(innerX + 3, nibBot);
      ctx.lineTo(innerX, nibBot - 6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = isHighlighted ? '#22e5ff' : '#526278';
      ctx.lineWidth = isHighlighted ? 1.9 : 1.3;
      ctx.stroke();

      // Inner incandescent heat-lit measurement edge facing the filament
      ctx.strokeStyle = `rgba(255, ${(188 - heat * 62).toFixed(0)}, ${(100 - heat * 56).toFixed(0)}, ${(0.72 + heat * 0.28).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(innerX, tipTop + 2);
      ctx.lineTo(innerX, nibBot - 7);
      ctx.stroke();

      // Knurled cyan/brass grip ridges on upper blade shoulder
      ctx.fillStyle = isHighlighted ? '#67efff' : '#b87634';
      for (let gy = beamTop - 102; gy <= beamTop - 54; gy += 7) {
        ctx.fillRect(innerX + 26, gy, 8, 3);
      }

      // Top locking thumbscrew
      this._drawLockScrew(ctx, innerX + 56, beamTop - 6, '#3b4a5e', '#22e5ff');

      // Embedded smoked-glass LCD readout window on vernier carriage
      const lcdX = innerX + 10;
      const lcdY = beamTop + 2;
      const lcdW = 60;
      const lcdH = 22;
      ctx.fillStyle = '#05080d';
      ctx.fillRect(lcdX, lcdY, lcdW, lcdH);
      ctx.strokeStyle = isPrecision
        ? '#22e5ff'
        : isHighlighted
          ? 'rgba(34, 229, 255, 0.8)'
          : 'rgba(255, 140, 26, 0.65)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lcdX + 0.5, lcdY + 0.5, lcdW - 1, lcdH - 1);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = isPrecision ? '#67efff' : '#ffd88f';
      ctx.fillText(this.getMillimeters(spanPx).toFixed(2), lcdX + lcdW * 0.5, lcdY + lcdH * 0.5 + 0.5);

      // 10-division glowing neon cyan Vernier sub-scale below LCD window
      const vnX = innerX + 8;
      const vnY = beamBot - 1;
      const vnW = 62;
      ctx.fillStyle = '#070b12';
      ctx.fillRect(vnX, vnY, vnW, 13);
      ctx.strokeStyle = 'rgba(34, 229, 255, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(vnX + 0.5, vnY + 0.5, vnW - 1, 12);

      for (let i = 0; i <= 10; i++) {
        const tx = vnX + 3 + (i / 10) * (vnW - 6);
        const major = i === 0 || i === 5 || i === 10;
        ctx.strokeStyle = major ? '#22e5ff' : 'rgba(103, 239, 255, 0.55)';
        ctx.lineWidth = major ? 1.1 : 0.7;
        ctx.beginPath();
        ctx.moveTo(tx, vnY + 1);
        ctx.lineTo(tx, vnY + (major ? 9 : 6));
        ctx.stroke();
      }

      // Rotating knurled brass thumbwheel mounted under right shoulder of carriage
      this._drawThumbRoller(ctx, innerX + 54, beamBot + 22, 11, rollerAngle, isHighlighted);
    }

    _drawLockScrew(ctx, cx, baseY, bodyColor, highlightColor) {
      // Neck post
      ctx.fillStyle = '#252f3f';
      ctx.fillRect(cx - 3, baseY - 6, 6, 7);
      // Knurled screw cap
      ctx.fillStyle = bodyColor;
      ctx.fillRect(cx - 7, baseY - 14, 14, 9);
      ctx.fillStyle = highlightColor;
      ctx.fillRect(cx - 6, baseY - 14, 12, 1.5);
      // Knurl grooves
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      for (let kx = cx - 4; kx <= cx + 4; kx += 4) {
        ctx.fillRect(kx, baseY - 12, 1.2, 6);
      }
    }

    _drawThumbRoller(ctx, cx, cy, r, angle, highlighted) {
      ctx.save();
      ctx.fillStyle = '#2b1b0e';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = highlighted ? '#22e5ff' : '#d49446';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Rotating knurl spokes
      ctx.strokeStyle = highlighted ? '#67efff' : '#f2c179';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const a = angle + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 3.5, cy + Math.sin(a) * 3.5);
        ctx.lineTo(cx + Math.cos(a) * (r - 1.8), cy + Math.sin(a) * (r - 1.8));
        ctx.stroke();
      }

      ctx.fillStyle = '#141923';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  App.Caliper = Caliper;
})(window);
