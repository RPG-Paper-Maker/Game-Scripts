/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

/**
 * Decodes the assets written by the editor when deploying with protected data.
 * Must stay in sync with `core/AssetProtection.ts` in the editor.
 */
export class AssetProtection {
	private static readonly SALT_WORDS = 4;
	private static readonly KEY = [0x7c1f93a5, 0x2be04d69, 0xd58a3617, 0x90e7bc42];
	private static readonly WARMUP_ROUNDS = 16;

	/**
	 * Decode a protected file into a blob with its original type.
	 * @param buffer - The protected file content.
	 */
	static decode(buffer: ArrayBuffer): Blob {
		const words = new Uint32Array(buffer);
		this.applyCipher(words);
		const typeLength = words[this.SALT_WORDS];
		const dataLength = words[this.SALT_WORDS + 1];
		const typeOffset = this.SALT_WORDS * 4 + 8;
		const dataOffset = typeOffset + typeLength;
		if (dataOffset + dataLength > buffer.byteLength) {
			throw new Error('Invalid protected file');
		}
		const type = new TextDecoder().decode(new Uint8Array(buffer, typeOffset, typeLength));
		return new Blob([new Uint8Array(buffer, dataOffset, dataLength)], { type });
	}

	private static applyCipher(words: Uint32Array): void {
		let a = words[0] ^ this.KEY[0];
		let b = words[1] ^ this.KEY[1];
		let c = words[2] ^ this.KEY[2];
		let d = words[3] ^ this.KEY[3];
		for (let i = this.SALT_WORDS - this.WARMUP_ROUNDS; i < words.length; i++) {
			const t = (((a + b) | 0) + d) | 0;
			d = (d + 1) | 0;
			a = b ^ (b >>> 9);
			b = (c + (c << 3)) | 0;
			c = (((c << 21) | (c >>> 11)) + t) | 0;
			if (i >= this.SALT_WORDS) {
				words[i] ^= t;
			}
		}
	}
}
