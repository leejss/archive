import { bindings, defineConfig, exports, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "archive-emdash",
		domains: ["www.leejss.im"],
		// Keep the existing workers.dev hostname available for direct Worker checks.
		workersDev: true,
		compatibilityDate: "2026-12-01",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "./src/worker.ts",
		// Site imports and exports need Workers Paid; Free's 10 ms CPU limit is unsuitable for media hashing.
		// For larger transfers, optionally set a higher CPU limit and redeploy after changing the plan or setting.
		// limits: {
		// 	cpuMs: 300000,
		// },
		triggers: [
			triggers.scheduled({
				schedule: "* * * * *",
			}),
		],
		env: {
			EMDASH_SITE_URL: bindings.text("https://www.leejss.im"),
			ARCHIVE_DRAFT_KEY: bindings.secret(),
			EMDASH_ENCRYPTION_KEY: bindings.secret(),
			DB: bindings.d1({
				name: "archive-emdash",
			}),
			MEDIA: bindings.r2({
				name: "archive-emdash-media",
			}),
			EMDASH_ROOMS: bindings.durableObject({
				worker: "archive-emdash",
				exportName: "EmDashRoom",
			}),
			// Sandboxed plugins require Worker Loader, available on Workers paid plans. Uncomment to enable:
			// LOADER: bindings.workerLoader(),
		},
		exports: {
			EmDashRoom: exports.durableObject({
				storage: "sqlite",
			}),
		},
	},
});
