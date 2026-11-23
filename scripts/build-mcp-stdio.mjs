// Builds the stdio bridge agents run (electron/mcp/stdioEntry.ts) into one
// self-contained CommonJS file, unpacked from the asar so Electron in Node
// mode can load it by path.
//
// First it rewrites electron/mcp/manifest.json from the app's real tools: the
// bridge answers agents' handshake from it, without opening the app.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

execFileSync(
	process.execPath,
	["node_modules/vitest/vitest.mjs", "run", "electron/mcp/manifest.test.ts"],
	{ stdio: "inherit", env: { ...process.env, UPDATE_MCP_MANIFEST: "1" } },
);

const { version } = JSON.parse(readFileSync("package.json", "utf8"));

await build({
	entryPoints: ["electron/mcp/stdioEntry.ts"],
	outfile: "dist-electron/mcp-stdio.cjs",
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node20",
	logLevel: "warning",
	define: { __SYKA_RECORDER_VERSION__: JSON.stringify(version) },
});
console.log(`Built dist-electron/mcp-stdio.cjs (${version})`);
