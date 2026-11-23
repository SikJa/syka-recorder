import { describe, expect, it, vi } from "vitest";
import { AgentLifetime, type AgentLifetimeOptions } from "./agentLifetime";

function clock() {
	let now = 0;
	const timers: Array<{ at: number; run: () => void; live: boolean }> = [];
	return {
		now: () => now,
		setTimer: (run: () => void, ms: number) => {
			const timer = { at: now + ms, run, live: true };
			timers.push(timer);
			return {
				cancel: () => {
					timer.live = false;
				},
			};
		},
		advance(ms: number) {
			const end = now + ms;
			for (;;) {
				const next = timers
					.filter((timer) => timer.live && timer.at <= end)
					.sort((a, b) => a.at - b.at)[0];
				if (!next) break;
				now = next.at;
				next.live = false;
				next.run();
			}
			now = end;
		},
	};
}

function setup(overrides: Partial<AgentLifetimeOptions> = {}) {
	const time = clock();
	const quit = vi.fn();
	const lifetime = new AgentLifetime({
		openedByAgent: true,
		busy: () => false,
		quit,
		afterLastSessionMs: 15_000,
		idleMs: 180_000,
		now: time.now,
		setTimer: time.setTimer,
		...overrides,
	});
	return { lifetime, quit, time };
}

describe("app opened by an agent", () => {
	it("closes shortly after the last agent hangs up", () => {
		const { lifetime, quit, time } = setup();
		lifetime.sessionOpened("a");
		lifetime.requestStarted();
		time.advance(60_000);
		lifetime.requestEnded();
		lifetime.sessionClosed("a");
		time.advance(14_000);
		expect(quit).not.toHaveBeenCalled();
		time.advance(1_000);
		expect(quit).toHaveBeenCalledTimes(1);
	});

	it("never closes in the middle of a call, however long", () => {
		const { lifetime, quit, time } = setup();
		lifetime.sessionOpened("a");
		lifetime.requestStarted();
		time.advance(30 * 60_000);
		expect(quit).not.toHaveBeenCalled();
	});

	it("with agents still connected, closes after a quiet while", () => {
		const { lifetime, quit, time } = setup();
		lifetime.sessionOpened("a");
		lifetime.requestStarted();
		lifetime.requestEnded();
		time.advance(179_000);
		expect(quit).not.toHaveBeenCalled();
		time.advance(1_000);
		expect(quit).toHaveBeenCalledTimes(1);
	});

	it("waits while recording or with unsaved edits, then closes", () => {
		let busy = true;
		const { lifetime, quit, time } = setup({ busy: () => busy });
		lifetime.sessionOpened("a");
		lifetime.sessionClosed("a");
		time.advance(120_000);
		expect(quit).not.toHaveBeenCalled();
		busy = false;
		time.advance(15_000);
		expect(quit).toHaveBeenCalledTimes(1);
	});

	it("stays open once the person uses it", () => {
		const { lifetime, quit, time } = setup();
		lifetime.sessionOpened("a");
		lifetime.personTookOver();
		lifetime.sessionClosed("a");
		time.advance(60 * 60_000);
		expect(quit).not.toHaveBeenCalled();
		expect(lifetime.closesByItself).toBe(false);
	});

	it("an app the person opened never closes by itself", () => {
		const { lifetime, quit, time } = setup({ openedByAgent: false });
		lifetime.sessionOpened("a");
		lifetime.sessionClosed("a");
		time.advance(60 * 60_000);
		expect(quit).not.toHaveBeenCalled();
	});

	it("while starting up, before any agent connects, it gives the bridge time", () => {
		const { quit, time } = setup();
		time.advance(60_000);
		expect(quit).not.toHaveBeenCalled();
		time.advance(120_000);
		expect(quit).toHaveBeenCalledTimes(1);
	});

	it("a new call before the timer runs out keeps it open", () => {
		const { lifetime, quit, time } = setup();
		lifetime.sessionOpened("a");
		lifetime.sessionClosed("a");
		time.advance(10_000);
		lifetime.sessionOpened("b");
		lifetime.requestStarted();
		time.advance(60_000);
		expect(quit).not.toHaveBeenCalled();
	});
});
