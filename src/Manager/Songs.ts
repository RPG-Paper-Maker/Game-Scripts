/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { SONG_KIND } from '../Common';
import { SongIntro } from '../Core';
import { Data, Model } from '../index';
import { ProgressionTable } from '../Model';

/** @class
 *  The manager for songs.
 *  @static
 */
class Songs {
	public static musicEffectStep = 0;
	public static isProgressionMusicEnd = true;
	public static isMusicNone = true;
	public static volumes: number[] = [];
	public static currentIDs: number[] = [];
	public static starts: number[] = [];
	public static ends: number[] = [];
	public static playGeneration: number[] = [];
	public static soundGenerations: number[] = [];
	public static fades: { end: number; generation: number }[] = [];
	public static pendingPlays: (() => void)[] = [];
	public static current: (typeof Howl)[] = [];
	public static currentSounds: (typeof Howl)[];
	public static progressionMusic = null;
	public static progressionMusicTime: number;
	public static progressionMusicEnd: number;
	public static currentStateMusicEffect: Record<string, any> = null;
	public static keepAliveStarted = false;
	public static musicEffectPausedHowl: typeof Howl | null = null;

	constructor() {
		throw new Error('This is a static class');
	}

	/**
	 *  Initialize all the lists according to SONG_KIND.
	 */
	static initialize() {
		Howler.autoSuspend = false;
		Model.PlaySong.currentPlayingMusic = new Model.PlaySong(SONG_KIND.MUSIC);
		this.volumes[SONG_KIND.MUSIC] = 0;
		this.volumes[SONG_KIND.BACKGROUND_SOUND] = 0;
		this.volumes[SONG_KIND.MUSIC_EFFECT] = 0;
		this.starts[SONG_KIND.MUSIC] = null;
		this.starts[SONG_KIND.BACKGROUND_SOUND] = null;
		this.starts[SONG_KIND.MUSIC_EFFECT] = null;
		this.ends[SONG_KIND.MUSIC] = null;
		this.ends[SONG_KIND.BACKGROUND_SOUND] = null;
		this.ends[SONG_KIND.MUSIC_EFFECT] = null;
		this.playGeneration[SONG_KIND.MUSIC] = 0;
		this.playGeneration[SONG_KIND.BACKGROUND_SOUND] = 0;
		this.playGeneration[SONG_KIND.MUSIC_EFFECT] = 0;
		this.current[SONG_KIND.MUSIC] = null;
		this.current[SONG_KIND.BACKGROUND_SOUND] = null;
		this.current[SONG_KIND.MUSIC_EFFECT] = null;
		this.currentIDs[SONG_KIND.MUSIC] = null;
		this.currentIDs[SONG_KIND.BACKGROUND_SOUND] = null;
		this.currentIDs[SONG_KIND.MUSIC_EFFECT] = null;
		for (const kind of [SONG_KIND.MUSIC, SONG_KIND.BACKGROUND_SOUND, SONG_KIND.MUSIC_EFFECT]) {
			this.fades[kind] = null;
			this.pendingPlays[kind] = null;
		}
		this.currentSounds = [];
	}

	/**
	 *  Resume the AudioContext (works without user gesture in Electron), then
	 *  start a permanently-running silent oscillator connected to the destination.
	 *  This keeps the OS audio device active at all times so there is no
	 *  driver wake-up delay when any sound or music plays.
	 */
	static async warmup(): Promise<void> {
		const ctx = Howler.ctx as AudioContext;
		if (!ctx) {
			return;
		}
		try {
			if (ctx.state !== 'running') {
				await Promise.race([ctx.resume(), new Promise<void>((resolve) => setTimeout(resolve, 3000))]);
			}
			if (ctx.state !== 'running') {
				return;
			}
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			gain.gain.value = 0.000001;
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(0);
		} catch {
			return;
		}
	}

	/**
	 *  Play a music.
	 *  @param {SONG_KIND} kind - The kind of the song
	 *  @param {number} id - The id of the song
	 *  @param {number} volume - The volume of the song
	 *  @param {number} start - The start of the song
	 *  @param {number} end - The end of the song
	 *  @param {number} resume - Playback position independent of the loop start
	 */
	static playMusic(kind: SONG_KIND, id: number, volume: number, start: number, end: number, resume?: number) {
		if (this.isFading(kind)) {
			this.pendingPlays[kind] = () => this.playMusic(kind, id, volume, start, end, resume);
			return;
		}
		this.pendingPlays[kind] = null;
		const generation = ++this.playGeneration[kind];
		if (!this.keepAliveStarted) {
			this.keepAliveStarted = true;
			this.warmup().catch(() => {});
		}
		if (id < 1) {
			switch (kind) {
				case SONG_KIND.MUSIC:
					this.stopMusic(0);
					break;
				case SONG_KIND.BACKGROUND_SOUND:
					this.stopSong(SONG_KIND.BACKGROUND_SOUND, 0, 0);
					break;
			}
			return;
		}
		switch (kind) {
			case SONG_KIND.MUSIC:
				this.isMusicNone = false;
				break;
			case SONG_KIND.BACKGROUND_SOUND:
				break;
		}
		if (this.current[kind] !== null) {
			this.current[kind].stop();
		}
		this.current[kind] = null;
		this.currentIDs[kind] = null;
		const song = Data.Songs.get(kind, id);
		if (song) {
			const pendingIntro = resume == null && !start && end == null ? song.loadIntro() : null;
			song.load();
			const howl = song.howl;
			this.volumes[kind] = volume;
			this.starts[kind] = start;
			this.ends[kind] = end;
			this.current[kind] = howl;
			this.currentIDs[kind] = id;
			let intro: SongIntro | null = null;
			const applyLoop = (): number => {
				let playStart = start ?? 0;
				if (kind === SONG_KIND.MUSIC || kind === SONG_KIND.BACKGROUND_SOUND) {
					const duration = howl.duration();
					playStart = playStart >= 0 && playStart < duration ? playStart : 0;
					const loopEnd = end != null && end > playStart ? Math.min(end, duration) : duration;
					howl._sprite.__default = [playStart * 1000, (loopEnd - playStart) * 1000, true];
				}
				return playStart;
			};
			const play = () => {
				if (this.playGeneration[kind] !== generation) {
					return;
				}
				if (intro !== null) {
					if (this.current[kind] !== intro) {
						return;
					}
					const position = intro.seek();
					const wasPlaying = intro.playing();
					const introVolume = intro.volume();
					this.current[kind] = howl;
					if (this.musicEffectPausedHowl === intro) {
						this.musicEffectPausedHowl = howl;
					}
					applyLoop();
					howl.seek(position);
					if (wasPlaying) {
						howl.volume(0);
						howl.play();
						howl.fade(0, introVolume, SongIntro.CROSSFADE_SECONDS * 1000);
						intro.fadeOut();
					} else {
						howl.volume(introVolume);
						intro.stop();
					}
					return;
				}
				if (this.current[kind] !== howl) {
					return;
				}
				const playStart = applyLoop();
				howl.volume(volume);
				howl.seek(resume ?? playStart);
				howl.play();
			};
			const playIntro = (buffer: AudioBuffer | null) => {
				if (
					buffer === null ||
					this.playGeneration[kind] !== generation ||
					this.current[kind] !== howl ||
					this.musicEffectPausedHowl === howl ||
					howl.state() === 'loaded'
				) {
					return;
				}
				intro = new SongIntro(buffer);
				intro.volume(this.volumes[kind]);
				this.current[kind] = intro;
				intro.play();
			};
			if (howl.state() === 'loaded') {
				play();
			} else {
				howl.once('load', play);
				pendingIntro?.then(playIntro).catch(() => {});
			}
		}
	}

	/**
	 *  Stop a song.
	 *  @static
	 *  @param {SONG_KIND} kind - The kind of song to stop
	 *  @param {number} time - The date seconds value in the first call of stop
	 *  @param {number} seconds - The seconds needed for entirely stop the song
	 *  @param {number} id - For sounds only, to know which sound should be stopped
	 *  @param {boolean} pause - Indicates if the song needs to be paused instead
	 *  of stoppped
	 *  @param {number} generation - The play generation the stop applies to
	 *  @returns {boolean} Indicates if the song is stopped
	 */
	static stopSong(
		kind: SONG_KIND,
		time: number,
		seconds: number,
		id: number = -1,
		pause: boolean = false,
		generation?: number,
	): boolean {
		if (generation !== undefined && generation !== this.getGeneration(kind, id)) {
			return true;
		}
		if (kind === SONG_KIND.MUSIC && !pause) {
			Model.PlaySong.currentPlayingMusic = new Model.PlaySong(SONG_KIND.MUSIC);
		}
		const current = new Date().getTime();
		const ellapsedTime = current - time;
		const currentHowl = kind === SONG_KIND.SOUND ? this.currentSounds[id] : this.current[kind];
		if (!currentHowl) {
			return true;
		}
		if (ellapsedTime >= seconds * 1000) {
			currentHowl.volume(0);
			if (pause) {
				currentHowl.pause();
			} else {
				currentHowl.stop();
				this.current[kind] = null;
				this.currentIDs[kind] = null;
				if (kind !== SONG_KIND.SOUND) {
					this.fades[kind] = null;
				}
			}
			return true;
		} else {
			if (!pause && kind !== SONG_KIND.SOUND) {
				this.fades[kind] = { end: time + seconds * 1000, generation: this.playGeneration[kind] };
			}
			currentHowl.volume((this.volumes[kind] * (100 - (ellapsedTime / (seconds * 1000)) * 100)) / 100);
			return false;
		}
	}

	/**
	 *  Get the current play generation of a song.
	 *  @static
	 *  @param {SONG_KIND} kind - The kind of song
	 *  @param {number} id - For sounds only, the sound ID
	 *  @returns {number}
	 */
	static getGeneration(kind: SONG_KIND, id: number = -1): number {
		return kind === SONG_KIND.SOUND ? (this.soundGenerations[id] ?? 0) : this.playGeneration[kind];
	}

	/**
	 *  Check if a song kind is fading out because of a stop.
	 *  @static
	 *  @param {SONG_KIND} kind - The kind of song
	 *  @returns {boolean}
	 */
	static isFading(kind: SONG_KIND): boolean {
		const fade = this.fades[kind];
		return !!fade && fade.generation === this.playGeneration[kind];
	}

	/**
	 *  Cancel the play waiting for the end of a stop fade.
	 *  @static
	 *  @param {SONG_KIND} kind - The kind of song
	 */
	static cancelPendingPlay(kind: SONG_KIND) {
		if (kind !== SONG_KIND.SOUND) {
			this.pendingPlays[kind] = null;
		}
	}

	/**
	 *  Finish the stop fades that ended and start the plays waiting for them.
	 *  @static
	 */
	static updateFades() {
		for (const kind of [SONG_KIND.MUSIC, SONG_KIND.BACKGROUND_SOUND, SONG_KIND.MUSIC_EFFECT]) {
			const fade = this.fades[kind];
			if (fade && new Date().getTime() >= fade.end) {
				if (fade.generation === this.playGeneration[kind] && this.current[kind]) {
					this.current[kind].volume(0);
					this.current[kind].stop();
					this.current[kind] = null;
					this.currentIDs[kind] = null;
				}
				this.fades[kind] = null;
			}
			const pending = this.pendingPlays[kind];
			if (pending && !this.isFading(kind)) {
				this.pendingPlays[kind] = null;
				pending();
			}
		}
	}

	/**
	 *  Unpause a song.
	 *  @static
	 *  @param {SONG_KIND} kind - The kind of song to unpause
	 *  @param {number} time - The date seconds value in the first call of
	 *  unpause
	 *  @param {number} seconds - The seconds needed for entirely play the song
	 *  @returns {boolean} Indicate if the song is played with all volume
	 */
	static unpauseSong(kind: SONG_KIND, time: number, seconds: number): boolean {
		const current = new Date().getTime();
		const ellapsedTime = current - time;
		const currentHowl = this.current[kind];
		if (currentHowl === null) {
			return true;
		}
		if (ellapsedTime >= seconds * 1000) {
			currentHowl.volume(this.volumes[kind]);
			return true;
		} else {
			currentHowl.volume(this.volumes[kind] * (ellapsedTime / (seconds * 1000)));
			return false;
		}
	}

	/**
	 *  Play a sound.
	 *  @static
	 *  @param {number} id - The id of the sound
	 *  @param {number} volume - The volume of the sound
	 */
	static playSound(id: number, volume: number) {
		if (id === -1) {
			return;
		}
		const sound = Data.Songs.get(SONG_KIND.SOUND, id);
		if (sound) {
			sound.load();
			const howl = sound.howl;
			howl.volume(volume);
			this.soundGenerations[id] = this.getGeneration(SONG_KIND.SOUND, id) + 1;
			this.currentSounds[id] = howl;
			howl.play();
		}
	}

	/**
	 *  Play a music effect.
	 *  @static
	 *  @param {number} id - The id of the sound
	 *  @param {number} volume - The volume of the sound
	 *  @param {Record<string, any>} - currentState The current state command
	 */
	static playMusicEffect(id: number, volume: number, currentState: Record<string, any>): boolean {
		if (id === -1 || currentState.end) {
			return true;
		}
		if (this.currentStateMusicEffect === null) {
			this.currentStateMusicEffect = currentState;
		}
		if (this.currentStateMusicEffect !== currentState) {
			if (
				this.musicEffectStep >= 2 &&
				(this.current[SONG_KIND.MUSIC_EFFECT] === null || !this.current[SONG_KIND.MUSIC_EFFECT].playing())
			) {
				if (
					this.musicEffectPausedHowl !== null &&
					this.musicEffectPausedHowl === this.current[SONG_KIND.MUSIC]
				) {
					this.musicEffectPausedHowl.play();
				}
				this.musicEffectPausedHowl = null;
				this.currentStateMusicEffect = null;
				this.musicEffectStep = 0;
				this.currentStateMusicEffect = currentState;
			} else {
				// Interrupt the current effect and let the new one take over immediately
				if (this.current[SONG_KIND.MUSIC_EFFECT] !== null) {
					this.current[SONG_KIND.MUSIC_EFFECT].stop();
					this.current[SONG_KIND.MUSIC_EFFECT] = null;
				}
				this.musicEffectStep = 0;
				this.currentStateMusicEffect = currentState;
			}
		}
		if (this.musicEffectStep === 0) {
			this.playMusic(SONG_KIND.MUSIC_EFFECT, id, volume, null, null);
			this.musicEffectStep++;
		}
		if (this.musicEffectStep === 1) {
			this.musicEffectPausedHowl = this.current[SONG_KIND.MUSIC];
			if (this.stopSong(SONG_KIND.MUSIC, currentState.timeStop, 0, -1, true)) {
				this.musicEffectStep++;
			}
		}
		if (this.musicEffectStep === 2) {
			if (this.current[SONG_KIND.MUSIC_EFFECT] === null || !this.current[SONG_KIND.MUSIC_EFFECT].playing()) {
				if (this.current[SONG_KIND.MUSIC_EFFECT] !== null) {
					this.current[SONG_KIND.MUSIC_EFFECT].stop();
					this.current[SONG_KIND.MUSIC_EFFECT] = null;
				}
				const musicChanged = this.musicEffectPausedHowl !== this.current[SONG_KIND.MUSIC];
				if (!musicChanged && this.musicEffectPausedHowl !== null) {
					this.musicEffectPausedHowl.play();
				}
				this.musicEffectPausedHowl = null;
				if (musicChanged) {
					this.musicEffectStep = 0;
					this.currentStateMusicEffect = null;
					return true;
				}
				currentState.timePlay = new Date().getTime();
				this.musicEffectStep++;
			}
		}
		if (this.musicEffectStep === 3) {
			if (this.unpauseSong(SONG_KIND.MUSIC, currentState.timePlay, 0.5)) {
				this.musicEffectStep = 0;
				this.currentStateMusicEffect = null;
				return true;
			}
		}
		return false;
	}

	static update() {
		this.updateFades();
		this.updateProgressionMusic();
	}

	/**
	 *  Stop the music (with progression).
	 *  @param {number} time - The time to stop
	 */
	static stopMusic(time: number) {
		this.isMusicNone = true;
		this.stopSong(SONG_KIND.MUSIC, time, 0, -1, false);
		this.initializeProgressionMusic(
			this.current[SONG_KIND.MUSIC] === null ? 0 : this.current[SONG_KIND.MUSIC].volume(),
			0,
			0,
			time,
		);
	}

	/**
	 *  Initialize progression music (for stop).
	 *  @param {number} i - The initial volume
	 *  @param {number} f - The final volume
	 *  @param {number} equation - The equation kind
	 *  @param {number} end - The end of the song
	 */
	static initializeProgressionMusic(i: number, f: number, equation: number, end: number) {
		this.progressionMusic = ProgressionTable.createFromNumbers(i, f, equation);
		this.progressionMusicTime = new Date().getTime();
		this.progressionMusicEnd = end;
		this.isProgressionMusicEnd = false;
	}

	/**
	 *  Update the progression music
	 */
	static updateProgressionMusic() {
		if (!this.isProgressionMusicEnd) {
			let tick = new Date().getTime() - this.progressionMusicTime;
			if (tick >= this.progressionMusicEnd) {
				tick = this.progressionMusicEnd;
				this.isProgressionMusicEnd = true;
			}
			const howl = this.current[SONG_KIND.MUSIC];
			if (howl) {
				const volume = this.progressionMusic.getProgressionAt(tick, this.progressionMusicEnd) / 100;
				howl.volume(volume);
				this.volumes[SONG_KIND.MUSIC] = volume;
				if (howl.volume() === 0) {
					howl.stop();
				} else if (!this.isMusicNone && !howl.playing()) {
					howl.play();
				}
			}
		}
	}

	/**
	 *  Abort a playing music effect: stop the jingle and unpause the background
	 *  music so the normal music transition can take over cleanly.
	 */
	static stopCurrentMusicEffect() {
		if (this.current[SONG_KIND.MUSIC_EFFECT] !== null) {
			this.current[SONG_KIND.MUSIC_EFFECT].stop();
			this.current[SONG_KIND.MUSIC_EFFECT] = null;
		}
		if (
			this.musicEffectPausedHowl !== null &&
			this.musicEffectPausedHowl === this.current[SONG_KIND.MUSIC] &&
			!this.musicEffectPausedHowl.playing()
		) {
			this.musicEffectPausedHowl.play();
		}
		this.musicEffectPausedHowl = null;
		this.musicEffectStep = 0;
		this.currentStateMusicEffect = null;
	}

	/**
	 *  Stop all the songs
	 */
	static stopAll() {
		if (this.current[SONG_KIND.MUSIC] !== null) {
			this.current[SONG_KIND.MUSIC].stop();
			this.current[SONG_KIND.MUSIC] = null;
			this.currentIDs[SONG_KIND.MUSIC] = null;
		}
		if (this.current[SONG_KIND.BACKGROUND_SOUND] !== null) {
			this.current[SONG_KIND.BACKGROUND_SOUND].stop();
			this.current[SONG_KIND.BACKGROUND_SOUND] = null;
			this.currentIDs[SONG_KIND.BACKGROUND_SOUND] = null;
		}
		if (this.current[SONG_KIND.MUSIC_EFFECT] !== null) {
			this.current[SONG_KIND.MUSIC_EFFECT].stop();
			this.current[SONG_KIND.MUSIC_EFFECT] = null;
			this.currentIDs[SONG_KIND.MUSIC_EFFECT] = null;
			this.musicEffectStep = 0;
			this.currentStateMusicEffect = null;
			this.musicEffectPausedHowl = null;
		}

		for (const sound of this.currentSounds) {
			if (sound) {
				sound.stop();
			}
		}
		this.currentSounds = [];
		for (const kind of [SONG_KIND.MUSIC, SONG_KIND.BACKGROUND_SOUND, SONG_KIND.MUSIC_EFFECT]) {
			this.fades[kind] = null;
			this.pendingPlays[kind] = null;
		}
	}
}

export { Songs };
