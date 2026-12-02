/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { GL } from './GL';

type ProfilerSection = {
	start: number;
	total: number;
	max: number;
	frameTotal: number;
};

/**
 * Frame timing overlay, toggled with Ctrl+Shift+P. While it is shown, Ctrl+Shift+O cycles the render scale.
 * Sections are measured with begin/end and averaged over REFRESH_INTERVAL ms.
 */
class Profiler {
	public static REFRESH_INTERVAL = 500;
	public static enabled = false;
	private static element: HTMLDivElement | null = null;
	private static sections = new Map<string, ProfilerSection>();
	private static counters = new Map<string, number>();
	private static frames = 0;
	private static frameStart = 0;
	private static frameTotal = 0;
	private static frameMax = 0;
	private static lastTick = 0;
	private static tickIntervalMax = 0;
	private static windowStart = 0;

	constructor() {
		throw new Error('This is a static class');
	}

	static initialize() {
		window.addEventListener('keydown', (event: KeyboardEvent) => {
			if (event.ctrlKey && event.shiftKey && event.code === 'KeyP') {
				this.toggle();
			} else if (this.enabled && event.ctrlKey && event.shiftKey && event.code === 'KeyO') {
				this.cycleRenderScale();
			}
		});
	}

	static toggle() {
		this.enabled = !this.enabled;
		if (this.enabled) {
			if (!this.element) {
				this.element = document.createElement('div');
				this.element.style.cssText =
					'position:fixed;left:4px;top:4px;z-index:100000;pointer-events:none;' +
					'font:12px/1.35 monospace;color:#fff;background:rgba(0,0,0,0.7);' +
					'padding:6px 8px;white-space:pre;border-radius:4px;';
			}
			document.body.appendChild(this.element);
			this.reset(performance.now());
		} else {
			this.element?.remove();
		}
	}

	static cycleRenderScale() {
		const scales = [1, 0.75, 0.5];
		GL.renderScale = scales[(scales.indexOf(GL.renderScale) + 1) % scales.length];
		GL.renderer?.setPixelRatio(GL.getPixelRatio());
	}

	static begin(name: string) {
		if (!this.enabled) {
			return;
		}
		let section = this.sections.get(name);
		if (section === undefined) {
			section = { start: 0, total: 0, max: 0, frameTotal: 0 };
			this.sections.set(name, section);
		}
		section.start = performance.now();
	}

	static end(name: string) {
		if (!this.enabled) {
			return;
		}
		const section = this.sections.get(name);
		if (section !== undefined) {
			section.frameTotal += performance.now() - section.start;
		}
	}

	static count(name: string, value: number) {
		if (!this.enabled) {
			return;
		}
		this.counters.set(name, value);
	}

	static beginFrame() {
		if (!this.enabled) {
			return;
		}
		const now = performance.now();
		if (this.lastTick > 0) {
			this.tickIntervalMax = Math.max(this.tickIntervalMax, now - this.lastTick);
		}
		this.lastTick = now;
		this.frameStart = now;
	}

	static endFrame() {
		if (!this.enabled) {
			return;
		}
		const now = performance.now();
		const duration = now - this.frameStart;
		this.frameTotal += duration;
		this.frameMax = Math.max(this.frameMax, duration);
		this.frames++;
		for (const section of this.sections.values()) {
			section.total += section.frameTotal;
			section.max = Math.max(section.max, section.frameTotal);
			section.frameTotal = 0;
		}
		if (now - this.windowStart >= this.REFRESH_INTERVAL) {
			this.display(now);
			this.reset(now);
		}
	}

	private static reset(now: number) {
		this.frames = 0;
		this.frameTotal = 0;
		this.frameMax = 0;
		this.tickIntervalMax = 0;
		this.windowStart = now;
		for (const section of this.sections.values()) {
			section.total = 0;
			section.max = 0;
			section.frameTotal = 0;
		}
	}

	private static display(now: number) {
		if (!this.element || this.frames === 0) {
			return;
		}
		const fps = (this.frames * 1000) / (now - this.windowStart);
		const format = (value: number) => value.toFixed(2).padStart(6);
		const lines = [
			`FPS ${fps.toFixed(1)}  worst gap ${this.tickIntervalMax.toFixed(1)} ms`,
			`frame CPU   avg ${format(this.frameTotal / this.frames)}  max ${format(this.frameMax)} ms`,
		];
		for (const [name, section] of this.sections) {
			lines.push(`${name.padEnd(11)} avg ${format(section.total / this.frames)}  max ${format(section.max)} ms`);
		}
		const renderer = GL.renderer;
		if (renderer) {
			const info = renderer.info;
			lines.push(
				`draw calls ${info.render.calls}  triangles ${info.render.triangles}`,
				`programs ${info.programs?.length ?? 0}  geometries ${info.memory.geometries}  textures ${info.memory.textures}`,
				`pixel ratio ${renderer.getPixelRatio()} (scale ${GL.renderScale})  size ${renderer.domElement.width}x${renderer.domElement.height}`,
			);
		}
		const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
		if (memory) {
			lines.push(`JS heap ${(memory.usedJSHeapSize / 1048576).toFixed(1)} MB`);
		}
		for (const [name, value] of this.counters) {
			lines.push(`${name} ${value}`);
		}
		this.element.textContent = lines.join('\n');
	}
}

export { Profiler };
