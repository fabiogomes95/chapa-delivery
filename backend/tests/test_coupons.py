"""
Cupom de desconto.

Pedido base do checkout(): 2× X-Burguer (20 + bacon 4) + Refri 6 = R$ 54 em itens,
mais R$ 5 de entrega no Centro = R$ 59.
"""

import asyncio
from datetime import timedelta

from app.core.exceptions import BusinessRuleError
from app.database.session import AsyncSessionLocal
from app.schemas.order import CheckoutIn
from app.services.order_service import OrderService
from app.services.store_service import now_local
from tests.conftest import checkout


async def _coupon(client, owner, **over) -> dict:
    body = {"code": "BPM10", "kind": "percent", "value": "10"}
    body.update(over)
    r = await client.post("/api/admin/coupons", headers=owner, json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def _quote(client, shop, code, **over) -> dict:
    body = {
        "fulfillment": "delivery", "zone_id": shop["zone"], "coupon_code": code,
        "items": checkout(shop)["items"],
    }
    body.update(over)
    r = await client.post("/api/public/cart/quote", json=body)
    assert r.status_code == 200, r.text
    return r.json()


async def _order(client, shop, **over):
    return await client.post("/api/public/orders", json=checkout(shop, **over))


async def _board(client, headers) -> list[dict]:
    return (await client.get("/api/admin/orders/board", headers=headers)).json()


# ── Cálculo ───────────────────────────────────────────────────────────────────

async def test_percentual_desconta_so_os_itens(client, shop, owner):
    await _coupon(client, owner)
    q = await _quote(client, shop, "BPM10")
    assert q["subtotal"] == "54.00" and q["delivery_fee"] == "5.00"
    assert q["discount"] == "5.40"  # 10% de 54, a entrega fica de fora
    assert q["total"] == "53.60"
    assert q["coupon_code"] == "BPM10" and q["coupon_error"] is None


async def test_valor_fixo_nunca_passa_do_subtotal(client, shop, owner):
    await _coupon(client, owner, code="VINTE", kind="fixed", value="20")
    q = await _quote(client, shop, "VINTE")
    assert q["discount"] == "20.00" and q["total"] == "39.00"

    so_refri = [{"menu_item_id": shop["soda"], "quantity": 1}]
    q = await _quote(client, shop, "VINTE", items=so_refri)
    assert q["discount"] == "6.00"  # não vira crédito
    assert q["total"] == "5.00"     # sobra só a entrega


async def test_codigo_ignora_maiusculas_e_espacos(client, shop, owner):
    await _coupon(client, owner, code=" bpm10 ")  # dono digitou torto
    q = await _quote(client, shop, "  Bpm 10")
    assert q["coupon_code"] == "BPM10" and q["discount"] == "5.40"


# ── Regras de validade (na cotação viram aviso, não erro) ─────────────────────

async def test_cupom_invalido_na_cotacao_nao_trava_a_sacola(client, shop, owner):
    hoje = now_local().date()
    await _coupon(client, owner, code="PAUSADO", is_active=False)
    await _coupon(client, owner, code="FUTURO", valid_from=str(hoje + timedelta(days=1)))
    await _coupon(client, owner, code="VENCIDO", valid_until=str(hoje - timedelta(days=1)))
    await _coupon(client, owner, code="HOJE", valid_from=str(hoje), valid_until=str(hoje))
    await _coupon(client, owner, code="MINIMO", min_order_value="80")
    apagado = await _coupon(client, owner, code="APAGADO")
    await client.delete(f"/api/admin/coupons/{apagado['id']}", headers=owner)

    casos = {
        "NAOEXISTE": "não encontrado",
        "APAGADO": "não encontrado",
        "PAUSADO": "não está valendo",
        "FUTURO": "a partir de",
        "VENCIDO": "venceu",
        "MINIMO": "Faltam R$ 26,00",
    }
    for code, trecho in casos.items():
        q = await _quote(client, shop, code)
        assert q["coupon_error"] and trecho in q["coupon_error"], (code, q["coupon_error"])
        assert q["discount"] == "0" and q["total"] == "59.00" and q["coupon_code"] is None

    assert (await _quote(client, shop, "HOJE"))["discount"] == "5.40"  # datas são inclusivas


async def test_cupom_invalido_no_pedido_e_erro(client, shop):
    r = await _order(client, shop, coupon_code="NAOEXISTE")
    assert r.status_code == 422 and "não encontrado" in r.json()["message"]


# ── Pedido ────────────────────────────────────────────────────────────────────

async def test_pedido_grava_desconto_e_cliente_nao_manda_valor(client, shop, owner, attendant):
    await _coupon(client, owner)
    r = await _order(client, shop, coupon_code="bpm10", discount="59.00", total="0.01")
    assert r.status_code == 201, r.text

    t = (await client.get(f"/api/public/orders/{r.json()['tracking_token']}")).json()
    assert t["discount"] == "5.40" and t["total"] == "53.60" and t["coupon_code"] == "BPM10"
    o = (await _board(client, attendant))[0]
    assert o["discount"] == "5.40" and o["coupon_code"] == "BPM10"


async def test_troco_compara_com_total_ja_com_desconto(client, shop, owner):
    await _coupon(client, owner, code="VINTE", kind="fixed", value="20")
    # total com desconto = 39; troco para 50 passa (sem cupom seria recusado: 50 < 59)
    assert (await _order(client, shop, coupon_code="VINTE", change_for="50.00")).status_code == 201


async def test_pedido_minimo_da_loja_vale_antes_do_desconto(client, shop, owner):
    # loja exige R$ 15 em itens; 3 refris = 18 passa mesmo com desconto deixando 8
    await _coupon(client, owner, code="DEZ", kind="fixed", value="10")
    r = await _order(client, shop, coupon_code="DEZ", items=[{"menu_item_id": shop["soda"], "quantity": 3}])
    assert r.status_code == 201, r.text


async def test_pix_online_cobra_valor_com_desconto(client, shop, owner):
    await _coupon(client, owner)
    r = await _order(client, shop, coupon_code="BPM10", payment_method="pix_online", customer_email="m@x.com")
    assert r.status_code == 201, r.text
    t = (await client.get(f"/api/public/orders/{r.json()['tracking_token']}")).json()
    assert t["pix"]["amount"] == "53.60"


async def test_pix_online_com_total_zero_e_recusado(client, shop, owner):
    await _coupon(client, owner, code="CEM", value="100")
    r = await _order(client, shop, coupon_code="CEM", fulfillment="pickup", address=None,
                     payment_method="pix_online", customer_email="m@x.com")
    assert r.status_code == 422 and "outra forma de pagamento" in r.json()["message"]
    # em dinheiro, pedido de graça na retirada é permitido
    r = await _order(client, shop, coupon_code="CEM", fulfillment="pickup", address=None)
    assert r.status_code == 201


# ── Limites de uso ────────────────────────────────────────────────────────────

async def test_uso_maximo_e_cancelar_devolve_o_uso(client, shop, owner, attendant):
    await _coupon(client, owner, max_uses=1)
    assert (await _order(client, shop, coupon_code="BPM10")).status_code == 201

    r = await _order(client, shop, coupon_code="BPM10", customer_phone="84988887777")
    assert r.status_code == 422 and "esgotou" in r.json()["message"]
    assert "esgotou" in (await _quote(client, shop, "BPM10"))["coupon_error"]

    o = (await _board(client, attendant))[0]
    r = await client.post(f"/api/admin/orders/{o['id']}/cancel", headers=attendant,
                          json={"version": o["version"], "reason": "Cliente desistiu"})
    assert r.status_code == 200
    assert (await _order(client, shop, coupon_code="BPM10", customer_phone="84988887777")).status_code == 201

    lista = (await client.get("/api/admin/coupons", headers=owner)).json()
    assert lista[0]["uses"] == 1  # o cancelado não conta


async def test_limite_por_cliente_conta_pelo_telefone(client, shop, owner):
    await _coupon(client, owner, code="PRIMEIRA", max_uses_per_customer=1)
    assert (await _order(client, shop, coupon_code="PRIMEIRA")).status_code == 201

    # mesmo telefone escrito de outro jeito
    r = await _order(client, shop, coupon_code="PRIMEIRA", customer_phone="+55 84 99999-8888")
    assert r.status_code == 422 and "já usou" in r.json()["message"]
    assert (await _order(client, shop, coupon_code="PRIMEIRA", customer_phone="84911112222")).status_code == 201


async def test_dois_pedidos_ao_mesmo_tempo_pelo_ultimo_uso(client, shop, owner):
    """FOR UPDATE no cupom: o segundo espera o primeiro commitar e vê que esgotou."""
    await _coupon(client, owner, max_uses=1)

    async def tenta(phone: str) -> bool:
        async with AsyncSessionLocal() as s:
            try:
                data = CheckoutIn.model_validate(checkout(shop, coupon_code="BPM10", customer_phone=phone))
                await OrderService(s).create(data)
                await s.commit()
                return True
            except BusinessRuleError:
                await s.rollback()
                return False

    resultados = await asyncio.gather(tenta("84900000001"), tenta("84900000002"))
    assert sorted(resultados) == [False, True]


# ── Painel ────────────────────────────────────────────────────────────────────

async def test_atendente_nao_mexe_em_cupom(client, attendant):
    assert (await client.get("/api/admin/coupons", headers=attendant)).status_code == 403
    r = await client.post("/api/admin/coupons", headers=attendant, json={"code": "X10", "kind": "fixed", "value": "5"})
    assert r.status_code == 403


async def test_crud_do_dono(client, owner):
    c = await _coupon(client, owner)
    assert (await client.post("/api/admin/coupons", headers=owner,
                              json={"code": "bpm10", "kind": "fixed", "value": "5"})).status_code == 409

    body = {k: c[k] for k in ("code", "kind", "min_order_value", "max_uses", "max_uses_per_customer",
                              "valid_from", "valid_until")}
    r = await client.put(f"/api/admin/coupons/{c['id']}", headers=owner,
                         json={**body, "value": "15", "is_active": False, "version": c["version"]})
    assert r.status_code == 200 and r.json()["value"] == "15.00" and r.json()["is_active"] is False

    # versão velha (outra aba do painel) → 409
    r = await client.put(f"/api/admin/coupons/{c['id']}", headers=owner,
                         json={**body, "value": "20", "is_active": True, "version": c["version"]})
    assert r.status_code == 409

    # apagou → o código fica livre para um cupom novo
    assert (await client.delete(f"/api/admin/coupons/{c['id']}", headers=owner)).status_code == 204
    assert (await client.get("/api/admin/coupons", headers=owner)).json() == []
    await _coupon(client, owner)


async def test_validacao_do_cadastro(client, owner):
    ruins = [
        {"code": "BPM", "kind": "percent", "value": "101"},          # mais de 100%
        {"code": "AÇAÍ10", "kind": "percent", "value": "10"},        # acento
        {"code": "AB", "kind": "fixed", "value": "5"},               # curto demais
        {"code": "ZERO", "kind": "fixed", "value": "0"},             # sem desconto
        {"code": "DATAS", "kind": "fixed", "value": "5", "valid_from": "2026-12-10", "valid_until": "2026-12-01"},
    ]
    for body in ruins:
        assert (await client.post("/api/admin/coupons", headers=owner, json=body)).status_code == 422, body


async def test_relatorio_soma_descontos(client, shop, owner, attendant):
    await _coupon(client, owner)
    await _order(client, shop, coupon_code="BPM10", fulfillment="pickup", address=None)
    o = (await _board(client, attendant))[0]
    for st in ("accepted", "ready", "completed"):
        o = (await client.post(f"/api/admin/orders/{o['id']}/status", headers=attendant,
                               json={"status": st, "version": o["version"]})).json()
    rep = (await client.get("/api/admin/reports/summary", headers=owner)).json()
    assert rep["revenue"] == "48.60" and rep["discounts"] == "5.40"
