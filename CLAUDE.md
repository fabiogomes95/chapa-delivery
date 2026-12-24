# Chapa Delivery

App de delivery de um único estabelecimento (hamburgueria BPM Burger, MG). Derivado do BarrioERP: mesma stack e arquitetura, sem mesas, comandas, caixa, estoque nem multi-tenant.

- Loja do cliente (`/`): cardápio, sacola, checkout, acompanhamento em `/pedido/<token>`.
- Painel da loja (`/painel`): quadro de pedidos em tempo real, cardápio, bairros, loja, equipe, histórico, relatórios.

## Git

- O repositório é público: nunca suba `.env` nem dado de cliente.
- O hook `.githooks/commit-msg` remove assinaturas de IA; ele exige `git config core.hooksPath .githooks` em cada clone.

## Projeto

- Camadas: schemas (Pydantic) → services (regra de negócio) → api (rotas finas). Services lançam exceções de domínio (`app/core/exceptions.py`); `main.py` converte em HTTP.
- `/api/public/*` sem login e com rate limit; `/api/admin/*` com JWT. Papéis: `owner` (tudo) e `attendant` (opera pedidos, marca esgotado, abre/fecha a loja).
- O frontend NUNCA define preço: manda só ids e quantidades; o backend recalcula tudo (`OrderService._price_items`) e grava snapshot no pedido.
- Máquina de estados do pedido em `services/order_state.py`. Pagamento é um eixo separado (`payment_status`).
- Pix: o webhook nunca é fonte da verdade; `PaymentService.sync_charge` consulta o gateway. É idempotente. Pix pago depois de expirar reabre o pedido.
- Concorrência: `VersionMixin` + campo `version` enviado pelo painel → 409 se estiver desatualizado.
- Dinheiro: `Decimal` no backend, string no JSON, centavos inteiros no frontend (`lib/format.ts`).
- Visual e texto da interface: siga o `DESIGN.md`. Cores só pelos tokens de `frontend/src/index.css`.
- Comentários e docstrings em português explicando o PORQUÊ, como no BarrioERP.
- Mudou modelo? Migration Alembic nova (nunca edite a 0001); teste upgrade e downgrade.
- Testes em `backend/tests/`. Antes de concluir: `make test` e `make build`. O CI (`conferir.yml`) repete os dois a cada push na `main`.
- `PAYMENT_PROVIDER=fake` em desenvolvimento.

## Stack

- Backend: Python 3.13, FastAPI, SQLAlchemy 2 async, PostgreSQL 16, Alembic, pytest.
- Frontend: React 19, TypeScript, Tailwind 4, Vite, react-router 7.
- Tempo real: Postgres LISTEN/NOTIFY + SSE (`backend/app/core/events.py`).
- Pix: interface em `backend/app/payments/base.py`, implementações `fake` (dev), `none` (sem Pix na hora) e `mercadopago`.

## Como rodar

```sh
make db-up                              # Postgres na porta 5434
cp backend/.env.example backend/.env    # ajuste POSTGRES_PORT=5434
make install && make migrate && make seed
make api   # backend
make web   # frontend
make test  # precisa do banco delivery_test
```

## Versões

O número muda em `backend/app/core/config.py` (`APP_VERSION`), `frontend/package.json` e `frontend/package-lock.json`.
