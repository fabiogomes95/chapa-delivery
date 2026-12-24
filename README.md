# Chapa Delivery

Delivery próprio para uma hamburgueria, sem depender de aplicativo de terceiros:
o cliente pede pelo celular e acompanha o preparo; a loja recebe tudo num painel.
Protótipo configurado para a BPM Burger, de Itamarandiba (MG).

![Cardápio da loja, com os hambúrgueres e os preços](docs/img/loja.webp)

![Painel da loja com os pedidos em cada etapa](docs/img/painel.webp)

Os pedidos dos prints são inventados.

## O que faz

**Loja do cliente**

- Cardápio com escolhas por item, sacola e cupom de desconto.
- Entrega com taxa por bairro, ou retirada.
- Pix na hora (QR Code), ou Pix, cartão e dinheiro na entrega.
- Acompanhamento do pedido em tempo real.

**Painel da loja**

- Quadro de pedidos em tempo real, com alerta sonoro e destaque para atraso.
- Comanda em impressora térmica de 80 mm.
- Abertura e fechamento da loja, manual ou por horário.
- Cardápio, bairros, cupons, equipe, histórico e relatórios.

## Decisões técnicas

- O navegador só envia ids e quantidades; o servidor recalcula todos os preços.
- O aviso de pagamento do Mercado Pago nunca vale sozinho: o servidor confirma na
  API deles.
- Pix pago depois de expirar reabre o pedido, para o dinheiro não sumir.
- O tempo real usa `LISTEN/NOTIFY` do PostgreSQL e funciona com vários processos.

O motivo de cada uma está em [docs/ARQUITETURA.md](docs/ARQUITETURA.md). O desenho
em camadas vem do BarrioERP, outro projeto meu, de código privado.

## Rodar localmente

Precisa de Node.js 20+, Docker e Python 3.13. Com o
[uv](https://docs.astral.sh/uv/) instalado, o `make install` baixa o Python sozinho.

```bash
make db-up                             # PostgreSQL na porta 5434
cp backend/.env.example backend/.env   # troque para POSTGRES_PORT=5434
make install
make migrate
make seed                              # cardápio e bairros de exemplo
make api                               # terminal 1: http://localhost:8000
make web                               # terminal 2: http://localhost:5173
```

- **Loja:** `http://localhost:5173`
- **Painel:** `http://localhost:5173/painel`, com o login definido no `.env`
- **Pix de teste:** com `PAYMENT_PROVIDER=fake`, ligue "Pix na hora" em Painel → Loja
  e use **Simular Pix pago** no pedido.

## Testes

```bash
make test-db   # cria o banco de teste, uma vez
make test
```

## Stack

- **Backend:** Python, FastAPI, SQLAlchemy 2 (async), Alembic, PostgreSQL 16
- **Frontend:** React 19, TypeScript, Tailwind CSS 4, Vite
- **Pagamento:** Mercado Pago

## Documentação

- [Arquitetura](docs/ARQUITETURA.md)
- [Produção, Pix real e personalização](docs/PRODUCAO.md)
- [Design](DESIGN.md)
- [Versões](CHANGELOG.md)
