/*
    RPG Paper Maker Copyright (C) 2017-2020 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { app, BrowserWindow, dialog, globalShortcut, ipcMain } from 'electron';
import { promises as fs, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const getBackendCachePath = () => {
	let dir;
	try {
		dir = app.getPath('userData');
	} catch {
		dir = app.getPath('temp');
	}
	return path.join(dir, 'gpu-backend');
};

const LINUX_ANGLE_BACKENDS = ['gl', 'vulkan', 'swiftshader'];
const PENDING_BACKEND_PREFIX = 'try-';

const readBackendCache = () => {
	try {
		const value = readFileSync(getBackendCachePath(), 'utf8').trim();
		const backend = value.startsWith(PENDING_BACKEND_PREFIX) ? value.slice(PENDING_BACKEND_PREFIX.length) : value;
		if (LINUX_ANGLE_BACKENDS.includes(backend)) {
			return { backend, pending: backend !== value };
		}
	} catch {}
	return null;
};

const getLinuxAngleBackend = () => readBackendCache()?.backend ?? 'gl';

const probeGL = async () => {
	const probe = new BrowserWindow({
		width: 1,
		height: 1,
		show: false,
		webPreferences: { nodeIntegration: false, contextIsolation: true },
	});
	let timeout;
	try {
		await probe.loadURL('about:blank');
		const result = await Promise.race([
			probe.webContents.executeJavaScript(`(() => {
				try {
					const canvas = document.createElement('canvas');
					const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
					if (!gl) return { renderer: '', shaders: false };
					const ext = gl.getExtension('WEBGL_debug_renderer_info');
					const renderer = String(
						(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) ?? '',
					);
					const compile = (type, source) => {
						const shader = gl.createShader(type);
						if (!shader) return null;
						gl.shaderSource(shader, source);
						gl.compileShader(shader);
						return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
					};
					const vert = compile(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }');
					const frag = compile(gl.FRAGMENT_SHADER, 'precision mediump float; void main() { gl_FragColor = vec4(1.0); }');
					let shaders = false;
					if (vert && frag) {
						const program = gl.createProgram();
						gl.attachShader(program, vert);
						gl.attachShader(program, frag);
						gl.linkProgram(program);
						shaders = !!gl.getProgramParameter(program, gl.LINK_STATUS);
					}
					return { renderer, shaders };
				} catch {
					return { renderer: '', shaders: false };
				}
			})();`),
			new Promise((resolve) => {
				timeout = setTimeout(() => resolve({ renderer: '', shaders: false }), 10000);
			}),
		]);
		return { renderer: String(result?.renderer ?? '').trim(), shaders: !!result?.shaders };
	} catch {
		return { renderer: '', shaders: false };
	} finally {
		clearTimeout(timeout);
		if (!probe.isDestroyed()) {
			probe.destroy();
		}
	}
};

const ensureLinuxAngleBackend = async () => {
	if (process.platform !== 'linux') {
		return false;
	}
	const cache = readBackendCache();
	if (cache !== null && !cache.pending) {
		return false;
	}
	const backend = cache?.backend ?? 'gl';
	let result = await probeGL();
	if (result.renderer.length === 0 || !result.shaders) {
		result = await probeGL();
	}
	console.log(`[gpu-backend] ${backend}: glRenderer = "${result.renderer}", shaders = ${result.shaders}`);
	const broken = result.renderer.length === 0 || !result.shaders;
	const software = backend === 'gl' && /llvmpipe|softpipe|swrast|software/i.test(result.renderer);
	const next = LINUX_ANGLE_BACKENDS[LINUX_ANGLE_BACKENDS.indexOf(backend) + 1];
	if ((broken || software) && next) {
		console.log(`[gpu-backend] ${backend} unusable, switching to ${next} and relaunching`);
		writeFileSync(getBackendCachePath(), `${PENDING_BACKEND_PREFIX}${next}`);
		app.relaunch();
		app.exit(0);
		return true;
	}
	writeFileSync(getBackendCachePath(), backend);
	return false;
};

app.commandLine.appendSwitch('high-dpi-support', 'true');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');
if (process.platform === 'darwin') {
	if (process.arch === 'arm64') {
		// Apple Silicon: Metal works well
		app.commandLine.appendSwitch('use-angle', 'metal');
		app.commandLine.appendSwitch('use-gl', 'angle');
		app.commandLine.appendSwitch('enable-features', 'Metal');
	} else {
		// Intel Mac: Metal/ANGLE causes BindToCurrentSequence failures, fall back to OpenGL
		app.commandLine.appendSwitch('use-angle', 'gl');
	}
} else if (process.platform === 'linux') {
	app.commandLine.appendSwitch('no-sandbox');
	app.commandLine.appendSwitch('disable-gpu-sandbox');
	app.commandLine.appendSwitch('disable-accelerated-video-decode');
	app.commandLine.appendSwitch('ozone-platform', 'x11');
	app.commandLine.appendSwitch('use-gl', 'angle');
	app.commandLine.appendSwitch('use-angle', getLinuxAngleBackend());
	if (getLinuxAngleBackend() === 'swiftshader') {
		app.commandLine.appendSwitch('enable-unsafe-swiftshader');
	}
}

let window;

function createWindow() {
	window = new BrowserWindow({
		title: '',
		width: 640,
		height: 480,
		resizable: false,
		webPreferences: {
			nodeIntegration: true,
			enableRemoteModule: true,
			contextIsolation: false,
			preload: path.join(__dirname, 'preload.js'),
		},
	});
	ipcMain.on('window-error', function (event, err) {
		window.webContents.openDevTools();
		window.setFullScreen(false);
	});
	ipcMain.on('dialog-error-message', function (event, err) {
		dialog.showMessageBoxSync({ title: 'Error', type: 'error', message: err });
	});
	ipcMain.on('change-window-title', function (event, title) {
		window.setTitle(title);
	});
	ipcMain.on('change-window-size', function (event, w, h, f) {
		if (f) {
			window.setResizable(true);
			window.setFullScreen(true);
		} else {
			window.setContentSize(w, h);
			window.center();
			window.setFullScreen(false);
		}
	});
	ipcMain.on('save-file', async (event, filePath, content) => {
		const absolutePath = path.resolve(__dirname, filePath);
		await fs.mkdir(path.dirname(absolutePath), { recursive: true });
		await fs.writeFile(absolutePath, content, 'utf-8');
	});
	window.loadFile('index.html');
	window.removeMenu();
	window.webContents.on('did-finish-load', () => {
		if (window && !window.isDestroyed()) {
			window.focus();
			window.webContents.focus();
		}
	});
}

app.whenReady().then(async () => {
	if (await ensureLinuxAngleBackend()) {
		return;
	}
	const shortcuts = ['CommandOrControl+Alt+I', 'CommandOrControl+Shift+I'];
	for (const shortcut of shortcuts) {
		globalShortcut.register(shortcut, () => {
			window.openDevTools({ mode: 'undocked' });
		});
	}
	createWindow();
});

app.on('window-all-closed', () => {
	app.quit();
});

// Mac OS open new window if clicking on dock again
app.on('activate', () => {
	if (!window) {
		createWindow();
	}
});
