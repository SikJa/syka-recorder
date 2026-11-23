// Who the MCP server says it is. Shared by the app's server and the stdio
// bridge, which greets agents with the same words without opening the app.

export const SERVER_NAME = "syka-recorder";
export const SERVER_TITLE = "Syka Recorder";

export const INSTRUCTIONS =
	"Syka Recorder records the screen and edits recordings. Call status first. To record: list_sources and select_source if needed, start_recording, then stop_recording (it returns the saved video). To deliver: open_project, then export_mp4 or transfer_to_studio. The app opens by itself when a tool needs it and closes again when the agent is done, unless the person is using it. The person sees everything happen in the app.";
