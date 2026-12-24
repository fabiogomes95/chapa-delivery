"""Pedidos de ponta a ponta. O principal: o preço sai sempre do servidor."""
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.database.session import AsyncSessionLocal
from app.models.payment import PixCharge
from app.models.store import StoreSettings
from app.services.payment_service import PaymentService
from tests.conftest import checkout


# ── Preço sempre calculado no servidor ────────────────────────────────────────

async def test_quote_recalcula_preco_com_opcoes(client, shop):
    r = await client.post("/api/public/cart/quote", json={
        "fulfillment": "delivery", "zone_id": shop["zone"],
        "items": [{"menu_item_id": shop["burger"], "quantity": 2, "option_ids": ["bem", "bacon", "ovo"]}],
    })
    assert r.status_code == 200, r.text
    q = r.json()
    assert q["lines"][0]["unit_price"] == "26.50"  # 20 + 4 + 2.50
    assert q["subtotal"] == "53.00"
    assert q["delivery_fee"] == "5.00"
    assert q["total"] == "58.00"
    assert q["estimated_minutes"] == 40  # 30 preparo + 10 do bairro


async def test_cliente_nao_consegue_mandar_preco(client, shop):
    body = checkout(shop)
    body["items"][0]["price"] = "0.01"  # campo extra é ignorado
    r = await client.post("/api/public/orders", json=body)
    assert r.status_code == 201
    t = (await client.get(f"/api/public/orders/{r.json()['tracking_token']}")).json()
    assert t["total"] == "59.00"  # 2×24 + 6 + 5 de entrega


async def test_regras_de_opcoes(client, shop):
    base = {"fulfillment": "pickup"}
    falta_obrigatoria = {**base, "items": [{"menu_item_id": shop["burger"], "quantity": 1, "option_ids": []}]}
    r = await client.post("/api/public/cart/quote", json=falta_obrigatoria)
    assert r.status_code == 422 and "ao menos 1" in r.json()["message"]

    passou_do_max = {**base, "items": [{"menu_item_id": shop["burger"], "quantity": 1,
                                        "option_ids": ["mal", "bacon", "ovo", "queijo"]}]}
    r = await client.post("/api/public/cart/quote", json=passou_do_max)
    assert r.status_code == 422 and "no máximo 2" in r.json()["message"]

    opcao_inexistente = {**base, "items": [{"menu_item_id": shop["burger"], "quantity": 1, "option_ids": ["mal", "lagosta"]}]}
    assert (await client.post("/api/public/cart/quote", json=opcao_inexistente)).status_code == 422


async def test_item_esgotado_bloqueia(client, shop):
    r = await client.post("/api/public/orders", json=checkout(shop, items=[{"menu_item_id": shop["sold_out"], "quantity": 1}]))
    assert r.status_code == 422 and "esgotou" in r.json()["message"]


# ── Regras do checkout ────────────────────────────────────────────────────────

async def test_loja_fechada(client, shop):
    async with AsyncSessionLocal() as s:
        await s.execute(update(StoreSettings).values(is_open=False, closed_message="Voltamos às 18h"))
        await s.commit()
    r = await client.post("/api/public/orders", json=checkout(shop))
    assert r.status_code == 422 and r.json()["message"] == "Voltamos às 18h"


async def test_pedido_minimo_e_troco(client, shop):
    r = await client.post("/api/public/orders", json=checkout(shop, items=[{"menu_item_id": shop["soda"], "quantity": 1}]))
    assert r.status_code == 422 and "mínimo" in r.json()["message"]

    r = await client.post("/api/public/orders", json=checkout(shop, change_for="50.00"))
    assert r.status_code == 422 and "troco" in r.json()["message"]

    r = await client.post("/api/public/orders", json=checkout(shop, change_for="100.00"))
    assert r.status_code == 201


async def test_entrega_exige_endereco_e_pix_exige_email(client, shop):
    assert (await client.post("/api/public/orders", json=checkout(shop, address=None))).status_code == 422
    assert (await client.post("/api/public/orders", json=checkout(shop, payment_method="pix_online"))).status_code == 422


# ── Fluxo no painel ───────────────────────────────────────────────────────────

async def _board_order(client, headers):
    board = (await client.get("/api/admin/orders/board", headers=headers)).json()
    return board[0]


async def _move(client, headers, order, status):
    r = await client.post(f"/api/admin/orders/{order['id']}/status", headers=headers,
                          json={"status": status, "version": order["version"]})
    return r


async def test_fluxo_completo_entrega_dinheiro(client, shop, attendant):
    r = await client.post("/api/public/orders", json=checkout(shop, change_for="100.00"))
    assert r.json()["code"] == 1001 and r.json()["status"] == "received"

    o = await _board_order(client, attendant)
    assert o["customer_phone"] == "84999998888"
    assert o["customer_orders_count"] == 1
    assert o["items"][0]["options"] == [
        {"group": "Ponto", "name": "Bem", "price": "0.00"},
        {"group": "Adicionais", "name": "Bacon", "price": "4.00"},
    ]

    # entrega não pode pular "saiu para entrega"
    for st in ("accepted", "preparing", "ready"):
        r = await _move(client, attendant, o, st)
        assert r.status_code == 200, r.text
        o = r.json()
    assert (await _move(client, attendant, o, "completed")).status_code == 422
    o = (await _move(client, attendant, o, "out_for_delivery")).json()
    o = (await _move(client, attendant, o, "completed")).json()
    assert o["status"] == "completed"
    assert o["payment_status"] == "paid"  # dinheiro voltou com o entregador

    # não volta atrás
    assert (await _move(client, attendant, o, "ready")).status_code == 422

    t = (await client.get(f"/api/public/orders/{o['tracking_token']}")).json()
    assert [e["status"] for e in t["timeline"]] == [
        "received", "accepted", "preparing", "ready", "out_for_delivery", "completed"]
    assert "customer_phone" not in t
    assert t["customer_name"] == "Maria"


async def test_retirada_nao_sai_para_entrega(client, shop, attendant):
    await client.post("/api/public/orders", json=checkout(shop, fulfillment="pickup", address=None))
    o = await _board_order(client, attendant)
    assert o["delivery_fee"] == "0.00"
    o = (await _move(client, attendant, o, "accepted")).json()
    o = (await _move(client, attendant, o, "ready")).json()
    assert (await _move(client, attendant, o, "out_for_delivery")).status_code == 422
    assert (await _move(client, attendant, o, "completed")).status_code == 200


async def test_versao_desatualizada_da_409(client, shop, attendant):
    await client.post("/api/public/orders", json=checkout(shop))
    o = await _board_order(client, attendant)
    assert (await _move(client, attendant, o, "accepted")).status_code == 200
    # outro atendente, com a versão antiga na tela, tenta mexer
    assert (await _move(client, attendant, o, "preparing")).status_code == 409


async def test_cancelar_exige_motivo(client, shop, attendant):
    await client.post("/api/public/orders", json=checkout(shop))
    o = await _board_order(client, attendant)
    r = await client.post(f"/api/admin/orders/{o['id']}/cancel", headers=attendant,
                          json={"version": o["version"], "reason": "Cliente desistiu"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    t = (await client.get(f"/api/public/orders/{o['tracking_token']}")).json()
    assert t["cancel_reason"] == "Cliente desistiu"


# ── Pix online ────────────────────────────────────────────────────────────────

async def test_pix_online_so_entra_na_cozinha_depois_de_pago(client, shop, attendant):
    r = await client.post("/api/public/orders", json=checkout(shop, payment_method="pix_online", customer_email="m@x.com"))
    assert r.status_code == 201 and r.json()["status"] == "awaiting_payment"
    token = r.json()["tracking_token"]

    t = (await client.get(f"/api/public/orders/{token}")).json()
    assert t["pix"]["qr_code"].startswith("000201") and t["pix"]["amount"] == "59.00"

    o = await _board_order(client, attendant)
    assert (await _move(client, attendant, o, "accepted")).status_code == 422  # não aceita sem pagar

    r = await client.post(f"/api/admin/orders/{o['id']}/simulate-pix", headers=attendant)
    assert r.status_code == 200
    o = r.json()
    assert o["status"] == "received" and o["payment_status"] == "paid"

    # webhook repetido não duplica nada (idempotência)
    async with AsyncSessionLocal() as s:
        charge = (await s.execute(PixCharge.__table__.select())).first()
        await PaymentService(s).sync_charge(charge.provider_payment_id)
        await s.commit()
    t = (await client.get(f"/api/public/orders/{token}")).json()
    assert [e["status"] for e in t["timeline"]] == ["awaiting_payment", "received"]


async def test_pix_expira_e_pagamento_atrasado_reabre(client, shop, attendant):
    r = await client.post("/api/public/orders", json=checkout(shop, payment_method="pix_online", customer_email="m@x.com"))
    token = r.json()["tracking_token"]

    async with AsyncSessionLocal() as s:
        await s.execute(update(PixCharge).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
        await s.commit()
    async with AsyncSessionLocal() as s:
        assert await PaymentService(s).expire_stale() == 1
        await s.commit()

    t = (await client.get(f"/api/public/orders/{token}")).json()
    assert t["status"] == "cancelled" and t["pix"]["status"] == "expired"

    # o banco confirma o pagamento depois do prazo → pedido volta para a fila, nunca some
    from app.payments.fake import FakeGateway
    async with AsyncSessionLocal() as s:
        charge = (await s.execute(PixCharge.__table__.select())).first()
        FakeGateway.mark_paid(charge.provider_payment_id)
        await s.execute(update(PixCharge).values(status="pending"))
        await PaymentService(s).sync_charge(charge.provider_payment_id)
        await s.commit()
    t = (await client.get(f"/api/public/orders/{token}")).json()
    assert t["status"] == "received" and t["payment_status"] == "paid"


# ── Acesso ────────────────────────────────────────────────────────────────────

async def test_permissoes(client, shop, attendant, owner):
    cat = {"name": "Nova"}
    assert (await client.post("/api/admin/menu/categories", headers=attendant, json=cat)).status_code == 403
    assert (await client.post("/api/admin/menu/categories", headers=owner, json=cat)).status_code == 201
    # atendente pode marcar esgotado e fechar a loja
    r = await client.patch(f"/api/admin/menu/items/{shop['soda']}/availability", headers=attendant, json={"is_available": False})
    assert r.status_code == 200
    assert (await client.post("/api/admin/store/open", headers=attendant, json={"is_open": False})).status_code == 200
    assert (await client.get("/api/admin/reports/summary", headers=attendant)).status_code == 403
    assert (await client.get("/api/admin/orders/board")).status_code == 401


async def test_login_invalido(client, owner):
    r = await client.post("/api/admin/auth/login", json={"email": "dono@t.com", "password": "errada123"})
    assert r.status_code == 401
    r = await client.post("/api/admin/auth/login", json={"email": "ninguem@t.com", "password": "errada123"})
    assert r.status_code == 401


async def test_ultimo_dono_nao_pode_ser_rebaixado(client, owner):
    me = (await client.get("/api/admin/auth/me", headers=owner)).json()
    r = await client.patch(f"/api/admin/users/{me['id']}", headers=owner, json={"role": "attendant"})
    assert r.status_code == 422


async def test_token_de_acompanhamento_invalido(client, shop):
    assert (await client.get("/api/public/orders/nao-existe")).status_code == 404


async def test_relatorio(client, shop, attendant, owner):
    await client.post("/api/public/orders", json=checkout(shop, fulfillment="pickup", address=None))
    o = await _board_order(client, attendant)
    for st in ("accepted", "ready", "completed"):
        o = (await _move(client, attendant, o, st)).json()
    rep = (await client.get("/api/admin/reports/summary", headers=owner)).json()
    assert rep["completed_orders"] == 1
    assert rep["revenue"] == "54.00"
    assert rep["top_items"][0] == {"name": "X-Burguer", "quantity": 2, "total": "48.00"}
