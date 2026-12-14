.PHONY: dev check deploy deploy-worker migrate

dev:
	npm run dev

check:
	npm run format
	npm run check

migrate:
	npm run db:migrate:remote

deploy:
	npm run deploy

deploy-worker:
	cd worker && npx wrangler deploy
