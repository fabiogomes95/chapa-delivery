"""Testes de funções puras — não precisam de banco."""

import hashlib
import hmac
from datetime import datetime

from app.payments.brcode import _crc16, build_static_pix
from app.payments.mercadopago import MercadoPagoGateway
from app.services.store_service import is_within_hours

# 2026-11-06 é sexta (weekday 4); 2026-11-07 é sábado (5)
HOURS = {"4": [["18:00", "02:00"]], "5": [["11:00", "15:00"], ["18:00", "23:00"]]}


def test_horario_simples_e_varios_turnos():
    assert is_within_hours(HOURS, datetime(2026, 11, 7, 12, 0))
    assert not is_within_hours(HOURS, datetime(2026, 11, 7, 16, 0))
    assert is_within_hours(HOURS, datetime(2026, 11, 7, 22, 59))
    assert not is_within_hours(HOURS, datetime(2026, 11, 7, 23, 0))


def test_horario_que_vira_a_meia_noite():
    assert is_within_hours(HOURS, datetime(2026, 11, 6, 23, 30))   # sexta à noite
    assert is_within_hours(HOURS, datetime(2026, 11, 7, 1, 30))    # sábado de madrugada, turno de sexta
    assert not is_within_hours(HOURS, datetime(2026, 11, 7, 2, 0))
    assert not is_within_hours(HOURS, datetime(2026, 11, 6, 17, 59))


def test_sem_horario_configurado_nao_restringe():
    assert is_within_hours({}, datetime(2026, 11, 7, 4, 0))


def test_crc16_ccitt_false():
    assert _crc16("123456789") == "29B1"  # vetor de teste padrão do algoritmo


def test_brcode_formato():
    code = build_static_pix(key="a@b.com", amount=__import__("decimal").Decimal("12.5"),
                            merchant_name="LOJA", city="NATAL", txid="abc")
    assert code.startswith("000201") and "540512.50" in code and "5802BR" in code
    assert code[-8:-4] == "6304" and _crc16(code[:-4]) == code[-4:]


def test_webhook_mercadopago_assinatura():
    gw = MercadoPagoGateway("token", "segredo")
    ts, req = "1700000000", "req-1"
    manifest = f"id:123;request-id:{req};ts:{ts};"
    v1 = hmac.new(b"segredo", manifest.encode(), hashlib.sha256).hexdigest()
    ok = gw.extract_webhook_payment_id(
        headers={"x-signature": f"ts={ts},v1={v1}", "x-request-id": req},
        query={"data.id": "123", "type": "payment"}, body={},
    )
    assert ok == "123"
    forjado = gw.extract_webhook_payment_id(
        headers={"x-signature": f"ts={ts},v1={'0' * 64}", "x-request-id": req},
        query={"data.id": "123", "type": "payment"}, body={},
    )
    assert forjado is None
    sem_assinatura = gw.extract_webhook_payment_id(headers={}, query={"data.id": "123"}, body={})
    assert sem_assinatura is None
