/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Constants, Paths, Platform, SONG_KIND, TITLE_COMMAND_KIND, Utils } from '../Common';
import { MapPropertiesJSON, PlaySong, PlaySongJSON, Song, SongJSON } from '../Model';
import { Data, Scene } from '../index';
import { Base } from './Base';

/**
 * JSON structure for Songs.
 */
export type SongsJSON = {
	list: {
		k: SONG_KIND;
		v: SongJSON[];
	}[];
};

/**
 * Handles all song data.
 */
export class Songs {
	private static list: Map<SONG_KIND, Map<number, Song>>;

	/**
	 * Get a song by kind and ID.
	 */
	static get(kind: SONG_KIND, id: number, errorMessage?: string): Song {
		if (kind === SONG_KIND.NONE || id === -1) {
			return new Song();
		}
		return Base.get(id, this.list.get(kind), `song ${Song.songKindToString(kind)}`, true, errorMessage);
	}

	/**
	 * Create the Howl objects of sounds and music effects and wait for them to fully decode.
	 */
	static async preload(): Promise<void> {
		const promises: Promise<void>[] = [];
		for (const [kind, kindList] of this.list) {
			if (kind !== SONG_KIND.SOUND && kind !== SONG_KIND.MUSIC_EFFECT) {
				continue;
			}
			for (const song of kindList.values()) {
				song.load();
				const howl = song.howl;
				if (!howl || howl.state() === 'loaded') {
					continue;
				}
				promises.push(
					new Promise<void>((resolve) => {
						howl.once('load', () => resolve());
						howl.once('loaderror', () => resolve());
					}),
				);
			}
		}
		await Promise.all(promises);
	}

	static async preloadStartMap(): Promise<void> {
		const json = (await Platform.parseFileJSON(
			Paths.FILE_MAPS + Scene.Map.generateMapName(Data.Systems.ID_MAP_START_HERO) + Paths.FILE_MAP_INFOS,
		)) as MapPropertiesJSON;
		const songs: [SONG_KIND, PlaySongJSON][] = [
			[SONG_KIND.MUSIC, json?.music],
			[SONG_KIND.BACKGROUND_SOUND, json?.bgs],
		];
		for (const [kind, playSong] of songs) {
			if (!playSong || playSong.isbi || playSong.id === undefined || playSong.id === -1) {
				continue;
			}
			const song = this.list.get(kind)?.get(playSong.id);
			song?.loadIntro();
			song?.load();
		}
	}

	/**
	 * Read the JSON file associated with songs.
	 */
	static async read(): Promise<void> {
		await this.readSelected();
	}

	/** Read title-screen music, credits music, and sound effects during boot. */
	static async readTitleScreen(): Promise<void> {
		const selected = new Map<SONG_KIND, Set<number>>();
		const add = (song: PlaySong, kind: SONG_KIND) => {
			const id = song?.songID?.getValue() as number;
			if (id !== undefined && id !== -1) {
				if (!selected.has(kind)) selected.set(kind, new Set());
				selected.get(kind).add(id);
			}
		};
		add(Data.TitlescreenGameover.titleMusic, SONG_KIND.MUSIC);
		if (Data.TitlescreenGameover.titleCommands.some((command) => command.kind === TITLE_COMMAND_KIND.CREDITS)) {
			add(Data.TitlescreenGameover.credits.music, SONG_KIND.MUSIC);
		}
		add(Data.Systems.soundCursor, SONG_KIND.SOUND);
		add(Data.Systems.soundConfirmation, SONG_KIND.SOUND);
		add(Data.Systems.soundCancel, SONG_KIND.SOUND);
		add(Data.Systems.soundImpossible, SONG_KIND.SOUND);
		await this.readSelected(selected);
	}

	private static async readSelected(selected?: Map<SONG_KIND, Set<number>>): Promise<void> {
		const json = (await Platform.parseFileJSON(Paths.FILE_SONGS)) as SongsJSON;
		const songs = new Map<SONG_KIND, Map<number, Song>>();
		const toLoad: Song[] = [];
		for (const jsonHash of json.list) {
			const k = jsonHash.k;
			const jsonList = jsonHash.v;
			const list = new Map<number, Song>();
			for (const jsonSong of jsonList) {
				const id = jsonSong.id ?? 0;
				if (selected && !selected.get(k)?.has(id)) continue;
				const song = new Song(jsonSong);
				song.kind = k;
				list.set(id, song);
				toLoad.push(song);
			}
			songs.set(k, list);
		}
		await Utils.forEachConcurrent(toLoad, Constants.ASSETS_LOADING_CONCURRENCY, (song) => song.checkBase64());
		this.list = songs;
		this.loadIntros(songs).catch(console.error);
	}

	private static async loadIntros(songs: Map<SONG_KIND, Map<number, Song>>): Promise<void> {
		const queue = [
			...(songs.get(SONG_KIND.MUSIC)?.values() ?? []),
			...(songs.get(SONG_KIND.BACKGROUND_SOUND)?.values() ?? []),
		];
		const worker = async () => {
			while (queue.length > 0) {
				await queue.shift().loadIntro();
			}
		};
		await Promise.all([worker(), worker()]);
	}
}
