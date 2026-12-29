/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Data } from '..';
import { AssetProtection } from './AssetProtection';
import { Paths } from './Paths';
import { Platform } from './Platform';
import { JsonType } from './Types';

/**
 * A static utility class for Input/Output operations:
 * - Loading text and JSON files
 * - Checking file existence
 * - Saving JSON files (desktop only)
 */
export class IO {
	/**
	 * Check if a file exists at the given URL.
	 * @param url - The path of the file.
	 * @returns A promise resolving to `true` if the file exists, `false` otherwise.
	 */
	static async fileExists(url: string): Promise<boolean> {
		try {
			const response = await fetch(url, { method: 'HEAD' });
			return response.ok;
		} catch {
			return false;
		}
	}

	/**
	 * Load the contents of a text file.
	 * @param url - The path of the file.
	 * @returns A promise resolving to the file's contents as a string.
	 */
	static async openFile(url: string): Promise<string> {
		const response = await fetch(url);
		if (!response.ok && response.status !== 0) {
			throw new Error(`Failed to load file: ${url} (status ${response.status})`);
		}
		return await response.text();
	}

	/**
	 * Load and parse a JSON file.
	 * If the project is protected (`Data.Settings.isProtected`), the content will be
	 * base64-decoded before parsing.
	 * @param url - The path of the file.
	 * @returns A promise resolving to the parsed JSON object, or `{}` if parsing fails.
	 */
	static async parseFileJSON(url: string): Promise<JsonType> {
		let content = await Platform.loadFile(url);
		if (Data.Settings.isProtected) {
			content = atob(content);
		}
		try {
			return JSON.parse(content);
		} catch {
			console.warn(`Failed to parse JSON file: ${url}`);
			return {};
		}
	}

	/**
	 * Load a protected asset as a data URL.
	 * @param name - The protected file name.
	 */
	static async loadProtectedAsset(name: string): Promise<string> {
		try {
			const response = await fetch(Paths.PROTECTED + name);
			if (!response.ok && response.status !== 0) {
				throw new Error(`status ${response.status}`);
			}
			const blob = AssetProtection.decode(await response.arrayBuffer());
			return await new Promise<string>((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(reader.result as string);
				reader.onerror = () => reject(reader.error);
				reader.readAsDataURL(blob);
			});
		} catch (e) {
			console.warn(`Failed to load protected asset: ${name}`, e);
			return '';
		}
	}

	/**
	 * Save an object to a JSON file (desktop only).
	 * If the project is protected (`Data.Settings.isProtected`), the content will be
	 * base64-encoded before saving.
	 * @param path - The path of the file to save.
	 * @param obj - The object to stringify and save.
	 * @throws If saving fails or running in a browser environment.
	 */
	static async saveFile(path: string, obj: object): Promise<void> {
		let content = JSON.stringify(obj);
		if (Data.Settings.isProtected) {
			content = btoa(content);
		}
		window.ipcRenderer.send('save-file', path, content);
	}
}
