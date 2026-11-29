.PHONY: check-themes lint vet

check-themes:
	pnpm --filter @kallisti/web exec vitest run test/instanceTheme.test.ts test/instanceThemeSettings.svelte.test.ts test/login.svelte.test.ts test/accounts.test.ts test/textChannels.test.ts test/settings.test.ts
	pnpm --filter @kallisti/web typecheck
	cd server && go test -race ./internal/store ./internal/sidecar ./internal/auth

lint:
	@test -z "$$(gofmt -l server)" || { gofmt -l server; exit 1; }
	pnpm -r typecheck

vet:
	cd server && go vet ./...
