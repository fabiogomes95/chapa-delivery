# Produção

## Subir

```bash
docker compose up -d --build    # API + loja + painel num container, porta 8000
```

Coloque atrás de um proxy com HTTPS (Caddy, Nginx ou Cloudflare Tunnel). As rotas
públicas têm rate limit; `/docs` some com `ENVIRONMENT=production`, e a aplicação
se recusa a subir em produção com `PAYMENT_PROVIDER=fake`. Sem conta no Mercado Pago,
use `PAYMENT_PROVIDER=none`: o Pix na hora some do checkout e fica travado no painel.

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

## Personalizar para a loja

- **Nome, frase, logo, WhatsApp, endereço, horário, pedido mínimo:** Painel → Loja
  (o nome da loja que o cliente vê é configuração, não código)
- **Bairros e taxas:** Painel → Bairros — os do seed são exemplos
- **Cardápio:** Painel → Cardápio — o seed traz um cardápio de hamburgueria para partir dele
- **Cores e tipografia:** `frontend/src/index.css` (tokens `metal`, `brand`, `accent`, `danger`; fontes Cinzel e Archivo)
- **Fotos do cardápio:** hoje em `frontend/public/cardapio/` (recortes da arte da loja)

## Próximos passos

- Pix na hora em produção (falta a conta da loja no Mercado Pago)
- Upload de foto do item pelo painel (hoje é link ou arquivo em `frontend/public/cardapio/`)
- Notificar o cliente no WhatsApp a cada mudança de status
- Integração com o BarrioERP (pedido de delivery entrar no caixa do ERP)
