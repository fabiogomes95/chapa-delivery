"""Falhas que só aparecem com concorrência, queda do banco ou entrada fora do comum."""

import asyncio

import pytest
from sqlalchemy import text

from app.core import events
from app.core.config import Settings
from app.database.session import AsyncSessionLocal, engine
from app.payments.fake import FakeGateway
from app.services.payment_service import PaymentService
from tests.conftest import checkout


async def _wait(cond, seconds: float = 5) -> None:  # noqa: ANN001
    for _ in range(int(seconds / 0.05)):
        if cond():
            return
        await asyncio.sleep(0.05)
    raise AssertionError("não aconteceu a tempo")


async def test_nome_so_com_espacos_e_recusado(client, shop):
    r = await client.post("/api/public/orders", json=checkout(shop, customer_name="   "))
    assert r.status_code == 422


async def test_historico_aceita_busca_por_telefone_e_recusa_data_invalida(client, shop, owner):
    await client.post("/api/public/orders", json=checkout(shop))
    r = await client.get("/api/admin/orders", params={"q": "84999998888"}, headers=owner)
    assert r.status_code == 200 and r.json()["total"] == 1
    for bad in ({"date_from": "31/12/2026"}, {"date_from": "9999-12-31"}, {"offset": -1}, {"limit": 0}):
        assert (await client.get("/api/admin/orders", params=bad, headers=owner)).status_code == 422


async def test_pedido_cancelado_nao_vira_pago(client, shop, attendant):
    await client.post("/api/public/orders", json=checkout(shop))
    o = (await client.get("/api/admin/orders/board", headers=attendant)).json()[0]
    o = (await client.post(f"/api/admin/orders/{o['id']}/cancel", headers=attendant,
                           json={"version": o["version"], "reason": "acabou"})).json()
    r = await client.post(f"/api/admin/orders/{o['id']}/mark-paid", headers=attendant, json={"version": o["version"]})
    assert r.status_code == 422


async def test_dois_primeiros_pedidos_do_mesmo_telefone_ao_mesmo_tempo(client, shop):
    rs = await asyncio.gather(*(client.post("/api/public/orders", json=checkout(shop)) for _ in range(4)))
    assert [r.status_code for r in rs] == [201] * 4
    async with AsyncSessionLocal() as s:
        assert (await s.execute(text("SELECT orders_count FROM customers"))).scalars().all() == [4]


async def test_mesmo_pix_confirmado_por_dois_caminhos_ao_mesmo_tempo(client, shop):
    r = await client.post("/api/public/orders",
                          json=checkout(shop, payment_method="pix_online", customer_email="maria@example.com"))
    token = r.json()["tracking_token"]
    async with AsyncSessionLocal() as s:
        pid = (await s.execute(text("SELECT provider_payment_id FROM pix_charges"))).scalar_one()
    FakeGateway.mark_paid(pid)
    rs = await asyncio.gather(
        *(client.get(f"/api/public/orders/{token}") for _ in range(3)),
        *(client.post("/api/public/webhooks/mercadopago", json={"data": {"id": pid}}) for _ in range(3)),
    )
    assert [r.status_code for r in rs] == [200] * 6
    timeline = (await client.get(f"/api/public/orders/{token}")).json()["timeline"]
    assert [t["status"] for t in timeline] == ["awaiting_payment", "received"]


async def test_webhook_pede_reenvio_se_a_consulta_falhar(client, shop, monkeypatch):
    async def boom(self, _id):  # noqa: ANN001, ANN202
        raise RuntimeError("gateway fora do ar")

    monkeypatch.setattr(PaymentService, "sync_charge", boom)
    r = await client.post("/api/public/webhooks/mercadopago", json={"data": {"id": "1"}})
    assert r.status_code == 503


async def test_painel_aberto_nao_segura_conexao_do_banco(owner):
    from fastapi import FastAPI, Request
    from httpx import ASGITransport, AsyncClient

    from app.api.deps import CurrentUserSSE

    held: list[int] = []
    probe = FastAPI()

    @probe.get("/x")
    async def x(request: Request, _: CurrentUserSSE):  # noqa: ANN202
        from fastapi.responses import StreamingResponse

        async def gen():  # noqa: ANN202
            held.append(engine.pool.checkedout())
            yield "ok"

        return StreamingResponse(gen())

    before = engine.pool.checkedout()
    async with AsyncClient(transport=ASGITransport(app=probe), base_url="http://t") as c:
        r = await c.get("/x", params={"token": owner["Authorization"].split()[1]})
    assert r.status_code == 200
    assert held == [before]


async def test_tempo_real_volta_depois_que_o_banco_cai(monkeypatch):
    monkeypatch.setattr(events, "_RETRY_SECONDS", 0.05)
    ligados = "SELECT pid FROM pg_stat_activity WHERE query LIKE 'LISTEN%' AND datname = current_database()"

    async def pids() -> list[int]:
        async with AsyncSessionLocal() as s:
            return list((await s.execute(text(ligados))).scalars())

    queue = events.subscribe()
    await events.start_listener()
    try:
        for _ in range(100):
            if old := await pids():
                break
            await asyncio.sleep(0.05)
        async with AsyncSessionLocal() as s:
            await s.execute(text("SELECT pg_terminate_backend(:p)"), {"p": old[0]})
        for _ in range(100):
            new = await pids()
            if new and new != old:
                break
            await asyncio.sleep(0.05)
        async with AsyncSessionLocal() as s:
            await events.publish(s, "order.created", order_id="1")
            await s.commit()
        await _wait(lambda: not queue.empty())
    finally:
        await events.stop_listener()
        events.unsubscribe(queue)


@pytest.mark.parametrize("senha", ["a@b/c:d", "100%certo"])
def test_senha_do_banco_com_simbolos(senha):
    from sqlalchemy.engine import make_url

    s = Settings(SECRET_KEY="x", POSTGRES_USER="u", POSTGRES_PASSWORD=senha, POSTGRES_DB="d", POSTGRES_HOST="h")
    assert make_url(s.database_url).password == senha
    assert make_url(s.database_url).host == "h"
