import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	BROKEN_FOLDER,
	getCaptureInProgressDir,
	IN_PROGRESS_FOLDER,
	recoverWindowsRecordings,
	repairWavHeader,
} from "./windowsRecovery";

/** A 16-bit stereo WAV header as the capture helper writes it at start: both sizes 0. */
function cutWav(dataBytes: number): Buffer {
	const header = Buffer.alloc(44);
	header.write("RIFF", 0, "ascii");
	header.writeUInt32LE(36, 4);
	header.write("WAVE", 8, "ascii");
	header.write("fmt ", 12, "ascii");
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(2, 22);
	header.writeUInt32LE(48_000, 24);
	header.writeUInt32LE(192_000, 28);
	header.writeUInt16LE(4, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36, "ascii");
	header.writeUInt32LE(0, 40);
	return Buffer.concat([header, Buffer.alloc(dataBytes, 1)]);
}

describe("recovering Windows recordings", () => {
	let root: string;
	let temp: string;
	let recordings: string;
	const old = Date.now() - 10 * 60_000;

	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), "recovery-"));
		temp = path.join(root, "temp");
		recordings = path.join(root, "recordings");
		await fs.mkdir(temp);
		await fs.mkdir(recordings);
	});
	afterEach(() => fs.rm(root, { recursive: true, force: true }));

	async function leave(name: string, content: Buffer | string, mtime = old) {
		const file = path.join(temp, name);
		await fs.writeFile(file, content);
		await fs.utimes(file, mtime / 1000, mtime / 1000);
	}

	const recover = (playable: (file: string) => boolean = () => true) =>
		recoverWindowsRecordings({
			tempDirs: [temp, path.join(root, "missing")],
			recordingsDir: recordings,
			validate: async (file) => {
				if (!playable(file)) throw new Error("no moov");
			},
			move: (from, to) =>
				fs.mkdir(path.dirname(to), { recursive: true }).then(() => fs.rename(from, to)),
		});

	it("fixes the sizes of a WAV cut short, and leaves a finished one alone", () => {
		const wav = cutWav(1000);
		const fixed = repairWavHeader(wav.subarray(0, 44), wav.length);
		expect(fixed?.readUInt32LE(4)).toBe(wav.length - 8);
		expect(fixed?.readUInt32LE(40)).toBe(1000);
		expect(repairWavHeader(fixed as Buffer, wav.length)).toBeNull();
		expect(repairWavHeader(Buffer.from("not a wav at all"), 16)).toBeNull();
	});

	it("moves a take left in temp into the recordings folder, with its audio repaired", async () => {
		await leave("recordly-native-111.mp4", "video");
		await leave("recordly-native-111.mic.wav", cutWav(2000));
		await leave("recordly-native-111.system.wav", cutWav(500));
		await leave("unrelated.mp4", "other app");
		const [take] = await recover();
		expect(take).toMatchObject({
			timestamp: "111",
			playable: true,
			videoPath: path.join(recordings, "recording-111.mp4"),
		});
		expect(take.audioPaths.map((file) => path.basename(file)).sort()).toEqual([
			"recording-111.mic.wav",
			"recording-111.system.wav",
		]);
		const mic = await fs.readFile(path.join(recordings, "recording-111.mic.wav"));
		expect(mic.readUInt32LE(40)).toBe(2000);
		expect((await fs.readdir(temp)).sort()).toEqual(["unrelated.mp4"]);
	});

	it("keeps a video that does not decode in its own folder instead of temp", async () => {
		await leave("recordly-native-222.mp4", "no index");
		const [take] = await recover(() => false);
		expect(take.playable).toBe(false);
		expect(take.videoPath).toBe(path.join(recordings, BROKEN_FOLDER, "recording-222.mp4"));
	});

	it("writes a take inside the chosen recordings folder, or the system temp for a non-ASCII one", async () => {
		expect(await getCaptureInProgressDir(recordings, temp)).toBe(
			path.join(recordings, IN_PROGRESS_FOLDER),
		);
		expect(await getCaptureInProgressDir(path.join(root, "Grabación"), temp)).toBe(temp);
	});

	it("leaves alone a take still being written, and never overwrites a recording", async () => {
		await leave("recordly-native-333.mp4", "live", Date.now());
		await leave("recordly-native-444.mp4", "stale");
		await fs.writeFile(path.join(recordings, "recording-444.mp4"), "kept");
		expect(await recover()).toEqual([]);
		expect(await fs.readFile(path.join(recordings, "recording-444.mp4"), "utf8")).toBe("kept");
		expect((await fs.readdir(temp)).sort()).toEqual([
			"recordly-native-333.mp4",
			"recordly-native-444.mp4",
		]);
	});
});
