// Builds the stdio bridge agents run (electron/mcp/stdioEntry.ts) into one
// self-contained CommonJS file, unpacked from the asar so Electron in Node
// mode can load it by path.
import { build } from "esbuild";

await build({
	entryPoints: ["electron/mcp/stdioEntry.ts"],
	outfile: "dist-electron/mcp-stdio.cjs",
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node20",
	logLevel: "warning",
});
console.log("Built dist-electron/mcp-stdio.cjs");
