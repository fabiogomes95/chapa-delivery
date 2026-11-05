"""
app/payments/brcode.py

Gerador de BR Code (Pix "copia e cola") estático, padrão EMV do Banco Central.

Usado só pelo FakeGateway: gera um código com formato válido (o app do banco
reconhece como Pix e mostra o valor), mas apontando para uma chave de teste,
então ninguém paga de verdade sem querer.
"""

from decimal import Decimal


def _tlv(tag: str, value: str) -> str:
    return f"{tag}{len(value):02d}{value}"


def _crc16(payload: str) -> str:
    crc = 0xFFFF
    for byte in payload.encode("utf-8"):
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else (crc << 1)
            crc &= 0xFFFF
    return f"{crc:04X}"


def build_static_pix(*, key: str, amount: Decimal, merchant_name: str, city: str, txid: str) -> str:
    merchant_account = _tlv("00", "br.gov.bcb.pix") + _tlv("01", key)
    payload = (
        _tlv("00", "01")
        + _tlv("26", merchant_account)
        + _tlv("52", "0000")
        + _tlv("53", "986")  # BRL
        + _tlv("54", f"{amount:.2f}")
        + _tlv("58", "BR")
        + _tlv("59", merchant_name[:25])
        + _tlv("60", city[:15])
        + _tlv("62", _tlv("05", txid[:25]))
        + "6304"
    )
    return payload + _crc16(payload)
