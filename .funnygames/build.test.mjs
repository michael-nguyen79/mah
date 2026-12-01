import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { finalizeRelease, releaseEnvironment } from "./build.mjs";

const releaseId = `${"a".repeat(40)}-123456789-1`;
const basePath = `/releases/${releaseId}/`;

test("requires an exact pair of immutable release environment variables", () => {
	assert.deepEqual(releaseEnvironment({ GAME_RELEASE_ID: releaseId, GAME_BASE_PATH: basePath }), { releaseId, basePath });
	for (const env of [
		{},
		{ GAME_RELEASE_ID: releaseId },
		{ GAME_BASE_PATH: basePath },
		{ GAME_RELEASE_ID: releaseId, GAME_BASE_PATH: "/" },
		{ GAME_RELEASE_ID: releaseId, GAME_BASE_PATH: `${basePath}../` },
		{ GAME_RELEASE_ID: releaseId, GAME_BASE_PATH: `https://games.example${basePath}` },
		{ GAME_RELEASE_ID: releaseId, GAME_BASE_PATH: basePath.replace("-1/", "-2/") },
		...["a-1-1", `${"A".repeat(40)}-1-1`, `${"a".repeat(40)}-0-1`, `${"a".repeat(40)}-1-01`, `${releaseId}\n`]
			.map(value => ({ GAME_RELEASE_ID: value, GAME_BASE_PATH: `/releases/${value}/` }))
	]) {
		assert.throws(() => releaseEnvironment(env), /GAME_RELEASE_ID|GAME_BASE_PATH/);
	}
});

test("scopes install metadata and keeps source notices out of runtime directories", async () => {
	const root = await mkdtemp(path.join(os.tmpdir(), "mah-release-"));
	try {
		for (const directory of ["dist/assets/app", "dist/assets/svg", "src/fonts/kulim-park", "src/app/components/icons"]) {
			await mkdir(path.join(root, directory), { recursive: true });
		}
		await writeFile(path.join(root, "dist/index.html"), `<base href="${basePath}">`);
		await writeFile(path.join(root, "dist/assets/app/manifest.json"), JSON.stringify({
			id: "https://ffalt.github.io/mah/", start_url: "../../", scope: "../../", icons: [{ src: "icon.png" }]
		}));
		await writeFile(path.join(root, "dist/assets/app/browserconfig.xml"), "<square150x150logo src=\"assets/app/mstile-150x150.png\"/>");
		await writeFile(path.join(root, "dist/assets/svg/README.md"), "Art attribution");
		await writeFile(path.join(root, "dist/prerendered-routes.json"), "{}");
		await writeFile(path.join(root, "LICENSE"), "MIT license");
		await writeFile(path.join(root, "src/fonts/README.md"), "Font attribution");
		await writeFile(path.join(root, "src/fonts/kulim-park/SIL Open Font License.txt"), "Font license");
		await writeFile(path.join(root, "src/app/components/icons/README.md"), "Icon attribution");

		await finalizeRelease(root, { releaseId, basePath });

		const manifest = JSON.parse(await readFile(path.join(root, "dist/assets/app/manifest.json"), "utf8"));
		assert.equal(manifest.id, basePath);
		assert.equal(manifest.scope, basePath);
		assert.equal(manifest.start_url, `${basePath}index.html`);
		assert.equal(manifest.icons[0].src, "icon.png");
		assert.equal(await readFile(path.join(root, "dist/assets/app/browserconfig.xml"), "utf8"),
			`<square150x150logo src="${basePath}assets/app/mstile-150x150.png"/>`);
		assert.equal(await readFile(path.join(root, "dist/assets/svg/README.md"), "utf8"), "Art attribution");
		assert.equal(await readFile(path.join(root, "dist/LICENSE.txt"), "utf8"), "MIT license");
		assert.equal(await readFile(path.join(root, "dist/notices/font-license.txt"), "utf8"), "Font license");
		assert.equal(await readFile(path.join(root, "dist/notices/fonts.md"), "utf8"), "Font attribution");
		assert.equal(await readFile(path.join(root, "dist/notices/icons.md"), "utf8"), "Icon attribution");
		await assert.rejects(readFile(path.join(root, "dist/prerendered-routes.json")), { code: "ENOENT" });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test("publishes the Mah static-game contract", async () => {
	const game = JSON.parse(await readFile(new URL("./game.json", import.meta.url), "utf8"));
	assert.deepEqual(game, { schemaVersion: 1, id: "mah", outputDir: "dist", entrypoint: "index.html", saveSchemaVersion: 1 });
});

test("invalid CLI input leaves the previous artifact untouched before the compiler runs", async () => {
	const root = await mkdtemp(path.join(os.tmpdir(), "mah-release-cli-"));
	try {
		await mkdir(path.join(root, ".funnygames"));
		await mkdir(path.join(root, "dist"));
		await copyFile(new URL("./build.mjs", import.meta.url), path.join(root, ".funnygames/build.mjs"));
		await writeFile(path.join(root, "dist/index.html"), "previous artifact");
		const result = spawnSync(process.execPath, [path.join(root, ".funnygames/build.mjs")], {
			encoding: "utf8", env: { ...process.env, GAME_RELEASE_ID: "invalid", GAME_BASE_PATH: "/" }
		});
		assert.equal(result.status, 1);
		assert.match(result.stderr, /GAME_RELEASE_ID must be/);
		assert.doesNotMatch(result.stderr, /Cannot find module/);
		assert.equal(await readFile(path.join(root, "dist/index.html"), "utf8"), "previous artifact");
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
