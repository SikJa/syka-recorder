// When an agent's call opened Syka Recorder (the bridge passes --mcp-launch),
// the app closes again once the agents are done with it: no call running, no
// recording or unsaved edit, and either every agent hung up or none called for
// a while. If the person uses the app in the meantime it is theirs and stays.

export type AgentLifetimeOptions = {
	/** The app was opened by an agent's bridge, not by the person. */
	openedByAgent: boolean;
	/** Something that must not be cut short: a recording, a countdown, unsaved edits. */
	busy(): boolean;
	quit(): void;
	/** After the last agent hangs up. */
	afterLastSessionMs?: number;
	/** With agents still connected but silent. */
	idleMs?: number;
	now?: () => number;
	setTimer?: (run: () => void, ms: number) => { cancel(): void };
};

const AFTER_LAST_SESSION_MS = 15_000;
const IDLE_MS = 3 * 60_000;
/** How often a busy app checks again whether it can close. */
const RETRY_MS = 15_000;

export class AgentLifetime {
	private readonly options: AgentLifetimeOptions;
	private readonly now: () => number;
	private readonly setTimer: NonNullable<AgentLifetimeOptions["setTimer"]>;
	private inFlight = 0;
	private readonly sessions = new Set<string>();
	private lastActivity: number;
	private timer: { cancel(): void } | null = null;
	private takenOver = false;
	private connected = false;
	private quitting = false;

	constructor(options: AgentLifetimeOptions) {
		this.options = options;
		this.now = options.now ?? Date.now;
		this.setTimer =
			options.setTimer ??
			((run, ms) => {
				const handle = setTimeout(run, ms);
				handle.unref?.();
				return { cancel: () => clearTimeout(handle) };
			});
		this.lastActivity = this.now();
		this.schedule();
	}

	/** Whether the app will close by itself when the agents are done. */
	get closesByItself(): boolean {
		return this.options.openedByAgent && !this.takenOver && !this.quitting;
	}

	requestStarted(): void {
		this.inFlight += 1;
		this.lastActivity = this.now();
		this.cancel();
	}

	requestEnded(): void {
		this.inFlight = Math.max(0, this.inFlight - 1);
		this.lastActivity = this.now();
		this.schedule();
	}

	sessionOpened(id: string): void {
		this.connected = true;
		this.sessions.add(id);
		this.lastActivity = this.now();
		this.schedule();
	}

	sessionClosed(id: string): void {
		if (!this.sessions.delete(id)) return;
		// The grace for a follow-up chat counts from the moment the last one left.
		this.lastActivity = this.now();
		this.schedule();
	}

	/** The person clicked or typed in a window: the app is theirs now. */
	personTookOver(): void {
		if (this.takenOver) return;
		if (this.closesByItself) console.log("[mcp] The person is using the app: it stays open.");
		this.takenOver = true;
		this.cancel();
	}

	private cancel(): void {
		this.timer?.cancel();
		this.timer = null;
	}

	private wait(): number {
		const quiet = this.now() - this.lastActivity;
		// Before the first agent connects (the app is still starting) it gets the long wait too.
		const limit =
			this.sessions.size === 0 && this.connected
				? (this.options.afterLastSessionMs ?? AFTER_LAST_SESSION_MS)
				: (this.options.idleMs ?? IDLE_MS);
		return Math.max(0, limit - quiet);
	}

	private schedule(): void {
		this.cancel();
		if (!this.closesByItself || this.inFlight > 0) return;
		this.timer = this.setTimer(() => this.check(), this.wait());
	}

	private check(): void {
		this.timer = null;
		if (!this.closesByItself || this.inFlight > 0) return;
		const left = this.wait();
		if (left > 0) {
			this.timer = this.setTimer(() => this.check(), left);
			return;
		}
		if (this.options.busy()) {
			this.timer = this.setTimer(() => this.check(), RETRY_MS);
			return;
		}
		this.quitting = true;
		this.options.quit();
	}
}
