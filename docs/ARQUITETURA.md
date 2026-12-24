# Arquitetura

## Decisões

| Decisão | Por quê |
|---|---|
| O navegador manda só ids e quantidades; o backend recalcula preço de item, opções e taxa | Ninguém edita o preço pelo DevTools. Testado em `test_cliente_nao_consegue_mandar_preco` |
| Pedido com Pix online fica em `awaiting_payment` e não aparece na fila da cozinha | Cozinha só trabalha em pedido pago |
| Webhook do gateway nunca é a fonte da verdade: o backend consulta a API do gateway para confirmar | Um POST forjado na URL do webhook não confirma pedido. Assinatura `x-signature` também é validada |
| Pix pago depois de expirar reabre o pedido em vez de ignorar | Dinheiro recebido nunca some em silêncio — a loja decide se faz ou estorna |
| Link de acompanhamento usa token aleatório, não o número do pedido | `#1042` é sequencial e adivinhável; o token não |
| Taxa por bairro, não por km | Como deliverys pequenos já cobram; não depende de API de mapas paga |
| Opções do item em JSONB | Só existem dentro do item e viram snapshot no pedido; CRUD fica trivial |
| Eventos via `LISTEN/NOTIFY` do Postgres | Funciona com vários processos uvicorn e só notifica depois do COMMIT |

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
