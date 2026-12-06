// A Windows recording lives in the temp folder until stop moves it into the
// recordings folder. If the app died before that (a crash, a forced close, a
// power cut), the take stays behind in temp, where nobody looks and Windows
// cleans up. At the next launch this finds those takes and moves them into the
// recordings folder, so the person finds them in their library.
//
// The capture helper writes each WAV header with a data size of 0 and fixes it
// at stop, so a WAV cut short holds its sound but says it is empty: the sizes
// are rewritten from the file's length. A video that cannot be decoded (the
// helper was killed before writing the MP4's index) is still kept, in its own
// folder, rather than left in temp.

import fs from "node:fs/promises";
import path from "node:path";

const TEMP_VIDEO = /^recordly-native-(\d+)\.mp4$/;
/** Files written this recently may belong to a capture that is still running. */
const STILL_WRITING_MS = 2 * 60_000;
export const BROKEN_FOLDER = "Recuperadas incompletas";

export type RecoveredTake = {
	timestamp: string;
	videoPath: string;
	playable: boolean;
	audioPaths: string[];
};

/**
 * Sets a WAV's RIFF and data sizes from the bytes it really holds. Returns the
 * fixed header bytes, or null when the file is not a WAV or is already right.
 */
export function repairWavHeader(header: Buffer, fileSize: number): Buffer | null {
	if (header.length < 12 || header.toString("ascii", 0, 4) !== "RIFF") return null;
	if (header.toString("ascii", 8, 12) !== "WAVE") return null;
	const fixed = Buffer.from(header);
	let changed = false;
	const riffSize = fileSize - 8;
	if (fixed.readUInt32LE(4) !== riffSize) {
		fixed.writeUInt32LE(riffSize, 4);
		changed = true;
	}
	for (let offset = 12; offset + 8 <= fixed.length; ) {
		const id = fixed.toString("ascii", offset, offset + 4);
		const size = fixed.readUInt32LE(offset + 4);
		if (id === "data") {
			const dataSize = fileSize - (offset + 8);
			if (size !== dataSize) {
				fixed.writeUInt32LE(dataSize, offset + 4);
				changed = true;
			}
			return changed ? fixed : null;
		}
		offset += 8 + size + (size % 2);
	}
	return null;
}

async function repairWavFile(filePath: string): Promise<void> {
	const handle = await fs.open(filePath, "r+");
	try {
		const { size } = await handle.stat();
		const header = Buffer.alloc(Math.min(size, 4096));
		await handle.read(header, 0, header.length, 0);
		const fixed = repairWavHeader(header, size);
		if (fixed) await handle.write(fixed, 0, fixed.length, 0);
	} finally {
		await handle.close();
	}
}

/** Where a take is written while it records, inside the recordings folder (same disk, so stop only renames). */
export const IN_PROGRESS_FOLDER = ".grabando";

/**
 * The folder a take is written to while it records: inside the recordings
 * folder the person chose, so a long recording fills that disk and not C:.
 * The capture helper used to have trouble with paths outside ASCII, so such
 * a folder falls back to the system temp folder.
 */
export async function getCaptureInProgressDir(
	recordingsDir: string,
	systemTempDir: string,
): Promise<string> {
	if ([...recordingsDir].some((char) => char.charCodeAt(0) > 0x7f)) return systemTempDir;
	const dir = path.join(recordingsDir, IN_PROGRESS_FOLDER);
	try {
		await fs.mkdir(dir, { recursive: true });
		return dir;
	} catch {
		return systemTempDir;
	}
}

/** Whether a file can be created in `dir` (folder permissions, not just its existence). */
export async function isWritableDir(dir: string): Promise<boolean> {
	const probe = path.join(dir, `.syka-write-check-${process.pid}-${Date.now()}`);
	try {
		await fs.writeFile(probe, "");
		await fs.rm(probe, { force: true });
		return true;
	} catch {
		return false;
	}
}

export type RecoveryDeps = {
	/** Where takes may have been left: the recordings folder's in-progress folder and the system temp folder. */
	tempDirs: string[];
	recordingsDir: string;
	/** Resolves when the video decodes, throws when it does not. */
	validate(videoPath: string): Promise<unknown>;
	move(from: string, to: string): Promise<void>;
	now?: () => number;
};

/** Moves every take left behind in temp into the recordings folder. */
export async function recoverWindowsRecordings(deps: RecoveryDeps): Promise<RecoveredTake[]> {
	const recovered: RecoveredTake[] = [];
	for (const tempDir of new Set(deps.tempDirs))
		recovered.push(...(await recoverFrom(tempDir, deps)));
	return recovered;
}

async function recoverFrom(tempDir: string, deps: RecoveryDeps): Promise<RecoveredTake[]> {
	const now = deps.now ?? Date.now;
	let names: string[];
	try {
		names = await fs.readdir(tempDir);
	} catch {
		return [];
	}
	const recovered: RecoveredTake[] = [];
	for (const name of names) {
		const match = name.match(TEMP_VIDEO);
		if (!match) continue;
		const timestamp = match[1];
		const tempVideo = path.join(tempDir, name);
		const companions = names
			.filter((other) => other !== name && other.startsWith(`recordly-native-${timestamp}.`))
			.map((other) => path.join(tempDir, other));
		try {
			const stats = await Promise.all(
				[tempVideo, ...companions].map((file) => fs.stat(file)),
			);
			if (stats.some((stat) => now() - stat.mtimeMs < STILL_WRITING_MS)) continue;
			for (const file of companions) if (file.endsWith(".wav")) await repairWavFile(file);
			const playable = await deps.validate(tempVideo).then(
				() => true,
				() => false,
			);
			const folder = playable
				? deps.recordingsDir
				: path.join(deps.recordingsDir, BROKEN_FOLDER);
			const videoPath = path.join(folder, `recording-${timestamp}.mp4`);
			if (await exists(videoPath)) continue;
			await deps.move(tempVideo, videoPath);
			const audioPaths: string[] = [];
			for (const file of companions) {
				const suffix = path.basename(file).slice(`recordly-native-${timestamp}`.length);
				const target = path.join(folder, `recording-${timestamp}${suffix}`);
				await deps.move(file, target);
				if (target.endsWith(".wav")) audioPaths.push(target);
			}
			recovered.push({ timestamp, videoPath, playable, audioPaths });
		} catch (error) {
			console.warn(`[recovery] Could not recover the recording ${name}:`, error);
		}
	}
	return recovered;
}

async function exists(filePath: string): Promise<boolean> {
	return fs.stat(filePath).then(
		() => true,
		() => false,
	);
}
