"""
PAYMENT_PROVIDER=none: a loja vai ao ar sem conta em gateway de Pix.
Vende com Pix na entrega, cartão e dinheiro; o Pix na hora não aparece nem pode ser ligado.
"""

import pytest

from app.core.config import settings
from app.core.exceptions import PaymentGatewayError
from app.payments.none import NoGateway
from tests.conftest import checkout


@pytest.fixture
def sem_gateway(monkeypatch):
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "none")


async def test_pix_na_hora_some_do_checkout(client, shop, sem_gateway):
    # o shop do conftest vem com accepts_pix_online=True no banco — mesmo assim não aparece
    metodos = (await client.get("/api/public/store")).json()["payment_methods"]
    assert "pix_online" not in metodos
    assert set(metodos) == {"pix_on_delivery", "card_on_delivery", "cash"}


async def test_pedido_com_pix_na_hora_e_recusado(client, shop, sem_gateway):
    r = await client.post("/api/public/orders", json=checkout(shop, payment_method="pix_online", customer_email="m@x.com"))
    assert r.status_code == 422 and "não aceita" in r.json()["message"]


async def test_outras_formas_funcionam(client, shop, sem_gateway):
    for metodo in ("cash", "card_on_delivery", "pix_on_delivery"):
        assert (await client.post("/api/public/orders", json=checkout(shop, payment_method=metodo))).status_code == 201


async def test_dono_nao_consegue_ligar_pix_na_hora(client, shop, owner, sem_gateway):
    loja = (await client.get("/api/admin/store", headers=owner)).json()
    r = await client.put("/api/admin/store", headers=owner, json={**loja, "accepts_pix_online": True})
    assert r.status_code == 422 and "gateway" in r.json()["message"]
    # salvar o resto das configurações com o Pix na hora desligado funciona
    r = await client.put("/api/admin/store", headers=owner, json={**loja, "accepts_pix_online": False, "name": "BPM"})
    assert r.status_code == 200 and r.json()["name"] == "BPM"


async def test_painel_sabe_que_nao_tem_gateway(client, attendant, sem_gateway):
    assert (await client.get("/api/admin/info", headers=attendant)).json()["payment_provider"] == "none"


async def test_gateway_vazio_falha_com_mensagem_clara():
    with pytest.raises(PaymentGatewayError, match="outra forma de pagamento"):
        await NoGateway().fetch_status("123")
    assert NoGateway().extract_webhook_payment_id(headers={}, query={}, body={"data": {"id": "1"}}) is None
