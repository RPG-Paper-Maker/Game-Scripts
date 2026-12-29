/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { IO, Paths, Platform, SONG_KIND, Utils } from '../Common';
import { SongIntro } from '../Core';
import { Data } from '../index';
import { Base } from './Base';

/**
 * JSON structure describing a song.
 */
export type SongJSON = {
	id: number;
	name: string;
	br?: boolean;
	d?: string;
	base64?: string;
	protected?: string;
};

/**
 * A song of the game.
 */
export class Song extends Base {
	public id: number;
	public kind: SONG_KIND;
	public name: string;
	public isBR: boolean;
	public dlc: string;
	public base64: string;
	public protectedName: string;
	public howl: typeof Howl;
	public intro: Promise<AudioBuffer | null> | null = null;

	constructor(json?: SongJSON) {
		super(json);
	}

	/**
	 * Convert a song kind to its string label.
	 */
	static songKindToString(kind: SONG_KIND): string {
		switch (kind) {
			case SONG_KIND.MUSIC:
				return 'music';
			case SONG_KIND.BACKGROUND_SOUND:
				return 'background music';
			case SONG_KIND.MUSIC_EFFECT:
				return 'music effect';
			case SONG_KIND.SOUND:
				return 'sound';
		}
		return '';
	}

	/**
	 * Get the folder path for a given song kind.
	 */
	static getFolder(kind: SONG_KIND, isBR: boolean, dlc: string): string {
		return (
			(isBR ? Data.Systems.PATH_BR + '/' : dlc ? `${Data.Systems.PATH_DLCS}/${dlc}/` : Platform.ROOT_DIRECTORY) +
			this.getLocalFolder(kind)
		);
	}

	/**
	 * Get the local subfolder name for a given song kind.
	 */
	static getLocalFolder(kind: SONG_KIND): string {
		switch (kind) {
			case SONG_KIND.MUSIC:
				return Paths.MUSICS;
			case SONG_KIND.BACKGROUND_SOUND:
				return Paths.BACKGROUND_SOUNDS;
			case SONG_KIND.SOUND:
				return Paths.SOUNDS;
			case SONG_KIND.MUSIC_EFFECT:
				return Paths.MUSIC_EFFECTS;
		}
		return '';
	}

	/**
	 * Get the absolute path of the song.
	 */
	getPath(): string {
		if (this.base64) {
			return this.base64;
		}
		if (this.howl) {
			return this.howl._src;
		}
		return `${Song.getFolder(this.kind, this.isBR, this.dlc)}/${this.name}`;
	}

	/**
	 * Load the song into memory.
	 */
	load(): void {
		if (this.id !== -1 && !this.howl) {
			const loop = this.kind === SONG_KIND.MUSIC || this.kind === SONG_KIND.BACKGROUND_SOUND;
			this.howl = new Howl({
				src: [this.getPath()],
				loop: loop,
				html5: false,
				pool: 10,
			});
			if (this.base64) {
				this.base64 = '';
			}
		}
	}

	loadIntro(): Promise<AudioBuffer | null> | null {
		if (
			!this.intro &&
			this.id !== -1 &&
			(this.kind === SONG_KIND.MUSIC || this.kind === SONG_KIND.BACKGROUND_SOUND)
		) {
			const src = this.howl ? this.howl._src : this.getPath();
			this.intro = SongIntro.load(
				`${Song.getFolder(this.kind, this.isBR, this.dlc)}/${this.name}`,
				Array.isArray(src) ? src[0] : src,
			);
		}
		return this.intro;
	}

	/**
	 * Load the song as a base64 string when protected, or when not on desktop and not br.
	 */
	async checkBase64(): Promise<void> {
		if (this.protectedName) {
			this.base64 = await IO.loadProtectedAsset(this.protectedName);
		} else if (!Platform.IS_DESKTOP && !this.isBR && Platform.WEB_DEV) {
			this.base64 = await Platform.loadFile(
				`${Platform.ROOT_DIRECTORY}${Song.getLocalFolder(this.kind)}/${this.name}`,
			);
		}
	}

	/**
	 * Read the JSON data into this song.
	 */
	read(json: SongJSON): void {
		this.id = json.id;
		this.name = json.name;
		this.isBR = json.br;
		this.dlc = Utils.valueOrDefault(json.d, '');
		this.base64 = json.base64;
		this.protectedName = Utils.valueOrDefault(json.protected, '');
	}
}
