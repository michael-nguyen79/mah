import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function releaseEnvironment(env = process.env) {
	const releaseId = env.GAME_RELEASE_ID;
	if (typeof releaseId !== "string" || releaseId !== releaseId.trim() || !/^[a-f0-9]{40}-[1-9][0-9]*-[1-9][0-9]*$/.test(releaseId)) {
		throw new Error("GAME_RELEASE_ID must be {lowercase sha40}-{positive run id}-{positive attempt}.");
	}
	const basePath = env.GAME_BASE_PATH;
	if (basePath !== `/releases/${releaseId}/`) {
		throw new Error("GAME_BASE_PATH must exactly match /releases/{GAME_RELEASE_ID}/.");
	}
	return { releaseId, basePath };
}

export async function finalizeRelease(root, { basePath }) {
	const output = path.join(root, "dist");
	const index = await readFile(path.join(output, "index.html"), "utf8");
	if (!index.includes(`<base href="${basePath}">`)) {
		throw new Error("Built index.html does not use GAME_BASE_PATH.");
	}

	// Install metadata uses the same immutable entrypoint as the document. No SPA fallback is needed.
	const manifestPath = path.join(output, "assets/app/manifest.json");
	const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
	Object.assign(manifest, { id: basePath, start_url: `${basePath}index.html`, scope: basePath });
	await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
	const browserconfigPath = path.join(output, "assets/app/browserconfig.xml");
	const browserconfig = await readFile(browserconfigPath, "utf8");
	await writeFile(browserconfigPath, browserconfig.replace("src=\"assets/app/", () => `src="${basePath}assets/app/`));

	// Angular emits this build report even for client-only applications; it is not a public runtime asset.
	await rm(path.join(output, "prerendered-routes.json"), { force: true });
	await mkdir(path.join(output, "notices"), { recursive: true });
	for (const [source, target] of [
		["LICENSE", "LICENSE.txt"],
		["src/fonts/README.md", "notices/fonts.md"],
		["src/fonts/kulim-park/SIL Open Font License.txt", "notices/font-license.txt"],
		["src/app/components/icons/README.md", "notices/icons.md"]
	]) {
		await copyFile(path.join(root, source), path.join(output, target));
	}
}

async function build() {
	// Validate before touching the previous output or invoking a compiler.
	const release = releaseEnvironment();
	const root = fileURLToPath(new URL("../", import.meta.url));
	await rm(path.join(root, "dist"), { recursive: true, force: true });
	const result = spawnSync(process.execPath, [
		path.join(root, "node_modules/@angular/cli/bin/ng.js"), "build",
		"--configuration", "production", "--aot",
		"--base-href", release.basePath, "--deploy-url", release.basePath
	], { cwd: root, stdio: "inherit" });
	if (result.error) {
		throw result.error;
	}
	if (result.status !== 0) {
		throw new Error(`Angular build failed (${result.signal ?? result.status}).`);
	}
	await finalizeRelease(root, release);
}

if (import.meta.main) {
	await build();
}
