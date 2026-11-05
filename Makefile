.PHONY: db-up test-db install migrate seed api web test build up

db-up:          ## sobe só o Postgres (porta 5434)
	docker compose up -d db

test-db:        ## cria o banco delivery_test dentro do container (uma vez)
	docker compose exec -T db createdb -U delivery delivery_test || true

# Python 3.13 fixo: o sistema pode ter um mais novo (3.14) sem wheels para as libs.
# Com uv, ele baixa o 3.13 sozinho; sem uv, precisa de python3.13 instalado.
install:        ## dependências do backend e do frontend (+ hook que barra coautoria de IA)
	cd backend && if command -v uv >/dev/null; then \
		uv venv -q --allow-existing --python 3.13 .venv && uv pip install -q --python .venv/bin/python -r requirements.txt; \
	else python3.13 -m venv .venv && .venv/bin/pip install -r requirements.txt; fi
	cd frontend && npm install
	git config core.hooksPath .githooks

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
