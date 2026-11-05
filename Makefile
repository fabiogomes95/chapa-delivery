.PHONY: db-up install migrate seed api web test build up

db-up:          ## sobe só o Postgres (porta 5434)
	docker compose up -d db

install:        ## dependências do backend e do frontend
	cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt
	cd frontend && npm install

migrate:
	cd backend && .venv/bin/alembic upgrade head

seed:           ## cardápio, bairros e Pix de teste para experimentar
	cd backend && .venv/bin/python -m app.cli seed-demo

api:            ## API em http://localhost:8000 (docs em /docs)
	cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

web:            ## loja em http://localhost:5173, painel em /painel
	cd frontend && npm run dev

test:           ## precisa do banco delivery_test criado
	cd backend && .venv/bin/pytest -q

build:
	cd frontend && npm run build

up:             ## produção local: tudo em containers
	docker compose up -d --build
