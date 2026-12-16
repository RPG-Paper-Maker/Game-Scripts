/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Data, Manager, Scene } from '..';
import { Platform } from './Platform';
import { Main } from '../main';

/**
 * Enumeration for mouse button codes.
 */
enum MOUSE_BUTTON {
	LEFT,
	MIDDLE,
	RIGHT,
}

/**
 *  Handles inputs for keyboard and mouse.
 */
export class Inputs {
	/** Currently pressed keys (by key string). */
	public static keysPressed: Set<string> = new Set();

	/** Locked keys mapped to the camera angle at which they were pressed. */
	public static lockedKeys: Map<string, number> = new Map();

	/** Whether the left mouse button is currently pressed. */
	public static mouseLeftPressed = false;

	/** Whether the right mouse button is currently pressed. */
	public static mouseRightPressed = false;

	/** X coordinate of the first mouse/touch press. */
	public static mouseFirstPressX = -1;

	/** Y coordinate of the first mouse/touch press. */
	public static mouseFirstPressY = -1;

	/** Current X coordinate of the mouse/touch. */
	public static mouseX = -1;

	/** Current Y coordinate of the mouse/touch. */
	public static mouseY = -1;

	/** Mouse wheel vertical delta (pixels) accumulated since the last frame. */
	public static wheelDeltaY = 0;

	/** Timestamp of last touch event, used to ignore synthetic mouse events on mobile. */
	private static lastTouchTime = 0;

	/**
	 * Checks if a specific key is currently pressed.
	 * @param key The key string to check
	 */
	static isKeyPressed(key: string): boolean {
		return this.keysPressed.has(key);
	}

	/**
	 * Returns whether the game is in a ready state to process inputs.
	 * Ensures the main game is loaded and not in a loading transition.
	 */
	private static isReady(): boolean {
		return Main.loaded && !Manager.Stack.isLoading();
	}

	/**
	 * Static utility class responsible for handling all user input:
	 * - Keyboard events
	 * - Mouse events
	 * - Touch events
	 */
	static initialize() {
		this.initializeKeyboard();
		this.initializeMouse();
		this.initializeResize();
	}

	static clear() {
		this.keysPressed.clear();
		this.lockedKeys.clear();
		this.mouseLeftPressed = false;
		this.mouseRightPressed = false;
	}

	/**
	 * Sets up all keyboard-related event listeners.
	 */
	static initializeKeyboard() {
		document.addEventListener('keydown', this.onKeyDown.bind(this), false);
		document.addEventListener('keyup', this.onKeyUp.bind(this), false);
	}

	/**
	 * Sets up all mouse and touch-related event listeners.
	 */
	static initializeMouse() {
		document.addEventListener('contextmenu', (e) => e.preventDefault(), false); // Prevent context menu on right click
		document.addEventListener('mousedown', this.onMouseDown.bind(this), false);
		document.addEventListener('mouseup', this.onMouseUp.bind(this), false);
		document.addEventListener('mousemove', this.onMouseMove.bind(this), false);
		document.addEventListener('wheel', this.onWheel.bind(this), { passive: true });
		document.addEventListener('touchstart', this.onTouchStart.bind(this), { passive: false });
		document.addEventListener('touchend', this.onTouchEnd.bind(this), { passive: false });
		document.addEventListener('touchmove', this.onTouchMove.bind(this), { passive: false });
	}

	/**
	 * Sets up a window resize listener so that moving the game window between
	 * monitors with different device pixel ratios (e.g. 100 % → 150 % DPI)
	 * correctly updates all canvas sizes and the GL renderer.
	 */
	static initializeResize() {
		window.addEventListener('resize', () => {
			if (!Main.loaded) {
				return;
			}
			Manager.GL.renderer.setPixelRatio(Manager.GL.getPixelRatio());
			Data.Systems.resizeCanvases(window.innerWidth, window.innerHeight);
		});
	}

	/**
	 * Handles `keydown` events:
	 * - Detects fullscreen toggle
	 * - Adds keys to the pressed state if not repeating.
	 * - Calls stack methods for pressed and repeat.
	 */
	private static onKeyDown(event: KeyboardEvent) {
		if (!this.isReady()) {
			return;
		}
		const key = event.key.toUpperCase();

		// Alt+F4: quit immediately
		if (key === 'F4' && event.altKey) {
			event.preventDefault();
			Platform.quit();
			return;
		}

		// Fullscreen toggle (F4 alone, or Alt/Shift+Enter)
		if (key === 'F4' || (event.code === 'Enter' && (event.altKey || event.shiftKey))) {
			Data.Systems.switchFullscreen();
			event.preventDefault();
			return;
		}

		// Debug scene toggle (test mode only)
		if (key === Scene.Debug.KEY && !event.repeat && Scene.Debug.toggle()) {
			event.preventDefault();
			return;
		}

		// Only register first non-repeated press
		if (!event.repeat && !this.keysPressed.has(key)) {
			this.keysPressed.add(key);
			Manager.Stack.onKeyPressed(key);
			if (Manager.Stack.isLoading()) {
				// If a scene was created
				return;
			}
		}

		Manager.Stack.onKeyPressedAndRepeat(key);
	}

	/**
	 * Handles `keyup` events:
	 * - Removes released keys from pressed/locked sets.
	 * - Calls stack release handler.
	 */
	private static onKeyUp(event: KeyboardEvent) {
		const key = event.key.toUpperCase();
		this.keysPressed.delete(key);
		this.lockedKeys.delete(key);
		if (this.isReady()) {
			Manager.Stack.onKeyReleased(key);
		}
	}

	/**
	 * Handles `mousedown` events:
	 * - Tracks left/right button state.
	 * - Saves first press position.
	 * - Calls stack mouse down handler.
	 */
	private static onMouseDown(event: MouseEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls || Date.now() - this.lastTouchTime < 500) {
			return;
		}
		if (event.button === MOUSE_BUTTON.LEFT) {
			this.mouseLeftPressed = true;
		}
		if (event.button === MOUSE_BUTTON.RIGHT) {
			this.mouseRightPressed = true;
		}
		this.mouseFirstPressX = event.clientX;
		this.mouseFirstPressY = event.clientY;
		Manager.Stack.onMouseDown(event.clientX, event.clientY);
	}

	/**
	 * Handles `mouseup` events:
	 * - Tracks left/right button release.
	 * - Calls stack mouse up handler.
	 */
	private static onMouseUp(event: MouseEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls || Date.now() - this.lastTouchTime < 500) {
			return;
		}
		Manager.Stack.onMouseUp(event.clientX, event.clientY);
		if (event.button === MOUSE_BUTTON.LEFT) {
			this.mouseLeftPressed = false;
		}
		if (event.button === MOUSE_BUTTON.RIGHT) {
			this.mouseRightPressed = false;
		}
	}

	/**
	 * Handles `mousemove` events:
	 * - Updates mouse coordinates.
	 * - Calls stack mouse move handler.
	 */
	private static onMouseMove(event: MouseEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls || Date.now() - this.lastTouchTime < 500) {
			return;
		}
		this.mouseX = event.clientX;
		this.mouseY = event.clientY;
		Manager.Stack.onMouseMove(event.clientX, event.clientY);
	}

	/**
	 * Handles `wheel` events:
	 * - Accumulates the vertical delta in pixels, consumed by the next frame.
	 */
	private static onWheel(event: WheelEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls) {
			return;
		}
		this.mouseX = event.clientX;
		this.mouseY = event.clientY;
		const factor = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1;
		this.wheelDeltaY += event.deltaY * factor;
	}

	/**
	 * Handles `touchstart` events:
	 * - Simulates left mouse button press.
	 * - Saves first press coordinates.
	 * - Calls stack mouse down handler.
	 */
	private static onTouchStart(event: TouchEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls) {
			return;
		}
		event.preventDefault();
		this.lastTouchTime = Date.now();
		this.mouseLeftPressed = true;
		this.mouseFirstPressX = event.touches[0].pageX;
		this.mouseFirstPressY = event.touches[0].pageY;
		Manager.Stack.onMouseDown(this.mouseFirstPressX, this.mouseFirstPressY);
	}

	/**
	 * Handles `touchmove` events:
	 * - Updates current touch coordinates.
	 * - Calls stack mouse move handler.
	 */
	private static onTouchMove(event: TouchEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls) {
			return;
		}
		event.preventDefault();
		this.mouseX = event.touches[0].pageX;
		this.mouseY = event.touches[0].pageY;
		Manager.Stack.onMouseMove(this.mouseX, this.mouseY);
	}

	/**
	 * Handles `touchend` events:
	 * - Simulates mouse button release.
	 * - Calls stack mouse up handler.
	 */
	private static onTouchEnd(event: TouchEvent) {
		if (!this.isReady() || !Data.Systems.isMouseControls) {
			return;
		}
		event.preventDefault();
		this.lastTouchTime = Date.now();
		Manager.Stack.onMouseUp(this.mouseX, this.mouseY);
		this.mouseLeftPressed = false;
	}

	/**
	 * Updates locked keys according to a new camera angle.
	 * Prevents undesired movement input when the camera rotates.
	 * @param angle Camera angle before it changed.
	 */
	static updateLockedKeysAngles(angle: number) {
		if (Scene.Map.current.camera.horizontalAngle !== angle) {
			for (const key of this.keysPressed) {
				if (!this.lockedKeys.has(key)) {
					this.lockedKeys.set(key, angle);
				}
			}
		}
	}
}
