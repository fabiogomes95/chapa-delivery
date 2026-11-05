# Chapa Delivery

Delivery próprio para **uma hamburgueria** (configurado para a BPM Burger, de Itamarandiba - MG): o cliente monta o pedido pelo celular,
paga com Pix na hora ou na entrega, e acompanha o status em tempo real; a loja
recebe tudo num painel com alerta sonoro, comanda impressa e relatórios.

Derivado do [BarrioERP](https://github.com/fabiogomes95/BarrioERP) — mesma stack,
mesmo desenho em camadas — só que enxuto: sem mesas, comandas, caixa, estoque
nem multi-tenant.

## O que tem

**Loja do cliente** (`/`)
- Cardápio por categoria, itens esgotados aparecem marcados
- Grupos de escolhas por item com mínimo/máximo e preço adicional
  (ponto da carne, adicionais, sabor…)
- Sacola que sobrevive a recarregar a página
- Entrega com taxa por bairro, ou retirada no local
- Pagamento: Pix na hora (QR Code + copia e cola), Pix na entrega, cartão
  na entrega, dinheiro com troco
- Acompanhamento em `/pedido/<token>`: linha do tempo, previsão, botão de WhatsApp
- Dados do cliente lembrados no aparelho para o próximo pedido

**Painel da loja** (`/painel`)
- Quadro Novos → Em preparo → Prontos → Em rota, atualizado em tempo real (SSE)
  com alerta sonoro e cartões que mudam de cor quando o pedido atrasa
- Imprimir comanda (térmica 80mm), abrir endereço no mapa, chamar no WhatsApp
- Cancelar com motivo (o cliente vê), marcar pago, controle de concorrência
  (dois atendentes não sobrescrevem um ao outro)
- Abrir/fechar a loja num clique; horário automático com turnos que passam da meia-noite
- Cupons de desconto (% ou valor fixo, validade, limite total e por cliente, pedido mínimo)
- Cardápio com editor de escolhas, “tem hoje” para esgotar item na hora
- Bairros e taxas, configurações, equipe (dono × atendente), histórico com busca, relatórios

## Decisões que valem saber

| Decisão | Por quê |
|---|---|
| O navegador manda só ids e quantidades; o backend recalcula preço de item, opções e taxa | Ninguém edita o preço pelo DevTools. Testado em `test_cliente_nao_consegue_mandar_preco` |
| Pedido com Pix online fica em `awaiting_payment` e não aparece na fila da cozinha | Cozinha só trabalha em pedido pago |
| Webhook do gateway nunca é a fonte da verdade: o backend consulta a API do gateway para confirmar | Um POST forjado na URL do webhook não confirma pedido. Assinatura `x-signature` também é validada |
| Pix pago depois de expirar reabre o pedido em vez de ignorar | Dinheiro recebido nunca some em silêncio — a loja decide se faz ou estorna |
| Link de acompanhamento usa token aleatório, não o número do pedido | `#1042` é sequencial e adivinhável; o token não |
| Taxa por bairro, não por km | Como deliverys pequenos já cobram; não depende de API de mapas paga |
| Opções do item em JSONB | Só existem dentro do item e viram snapshot no pedido; CRUD fica trivial |
| Eventos via `LISTEN/NOTIFY` do Postgres (igual ao BarrioERP) | Funciona com vários processos uvicorn e só notifica depois do COMMIT |

## Rodando local

Pré-requisitos: Python 3.13 (o `make install` usa o [uv](https://docs.astral.sh/uv/) para baixá-lo, se estiver instalado), Node 20+, Docker (ou um Postgres 16).

```bash
make db-up                                  # Postgres na porta 5434
cp backend/.env.example backend/.env        # ajuste POSTGRES_PORT=5434
make install
make migrate
make seed                                   # cardápio da BPM Burger e bairros de exemplo
make api                                    # terminal 1 → http://localhost:8000/docs
make web                                    # terminal 2 → http://localhost:5173
```

Loja: http://localhost:5173 — Painel: http://localhost:5173/painel
(login do `.env`: `dono@loja.com` / `trocar123`).

Com `PAYMENT_PROVIDER=fake`, o Pix gerado é de teste e o detalhe do pedido no
painel mostra **Simular Pix pago** (ligue "Pix na hora" em Painel → Loja para testar).
Com `PAYMENT_PROVIDER=none`, a loja vende só com Pix na entrega, cartão e dinheiro.

### Testes

```bash
make test-db     # cria o banco delivery_test no container (uma vez)
make test        # preço, opções, máquina de estados, Pix, cupons, permissões…
```

## Pix real com Mercado Pago

1. Crie uma aplicação em *Suas integrações* no painel de desenvolvedor do Mercado Pago
   e copie o **Access Token** de produção.
2. Em *Webhooks*, cadastre `https://SEU-DOMINIO/api/public/webhooks/mercadopago`,
   evento **Pagamentos**, e copie a **assinatura secreta**.
3. No `.env`:
   ```
   PAYMENT_PROVIDER=mercadopago
   MERCADOPAGO_ACCESS_TOKEN=APP_USR-...
   MERCADOPAGO_WEBHOOK_SECRET=...
   PUBLIC_API_URL=https://SEU-DOMINIO
   ```
4. Ative “Pix na hora do pedido” em **Painel → Loja**.

Sem webhook (ex.: rodando em casa sem HTTPS), a confirmação ainda acontece: a tela
de acompanhamento do cliente consulta o Mercado Pago a cada poucos segundos.

Outro gateway (Asaas, Efí…) = uma classe nova em `backend/app/payments/`
seguindo `base.py`.

## Produção

```bash
docker compose up -d --build    # API + loja + painel num container, porta 8000
```

Coloque atrás de um proxy com HTTPS (Caddy, Nginx ou Cloudflare Tunnel). As rotas
públicas têm rate limit; `/docs` some com `ENVIRONMENT=production`, e a aplicação
se recusa a subir em produção com `PAYMENT_PROVIDER=fake`. Sem conta no Mercado Pago,
use `PAYMENT_PROVIDER=none`: o Pix na hora some do checkout e fica travado no painel.

## Personalizando para o cliente

- **Nome, frase, logo, WhatsApp, endereço, horário, pedido mínimo:** Painel → Loja
  (o nome da loja que o cliente vê é configuração, não código)
- **Bairros e taxas:** Painel → Bairros — os do seed são exemplos
- **Cardápio:** Painel → Cardápio — o seed traz um cardápio de hamburgueria para partir dele
- **Cores e tipografia:** `frontend/src/index.css` (tokens `metal`, `brand`, `accent`, `danger`; fontes Cinzel e Archivo)
- **Fotos do cardápio:** hoje em `frontend/public/cardapio/` (recortes da arte da loja)

## Estrutura

```
backend/app/
  api/public.py            rotas do cliente (sem login)
  api/admin/               rotas do painel (JWT)
  services/                regras de negócio
    order_service.py       carrinho → cotação → pedido; operação do painel
    order_state.py         máquina de estados
    payment_service.py     Pix: criar, sincronizar, expirar
  payments/                gateways (fake, mercadopago) + gerador de BR Code
  models/  schemas/        SQLAlchemy 2 (async) e Pydantic
  cli.py                   create-owner, seed-demo
frontend/src/
  store/                   loja do cliente
  admin/                   painel
```

## Próximos passos sugeridos

- Pix na hora em produção (falta a conta da loja no Mercado Pago)
- Upload de foto do item pelo painel (hoje é link ou arquivo em `frontend/public/cardapio/`)
- Notificar o cliente no WhatsApp a cada mudança de status
- Integração com o BarrioERP (pedido de delivery entrar no caixa do ERP)
