"""
app/core/events.py

Barramento de eventos em tempo real via PostgreSQL LISTEN/NOTIFY — mesma
solução do BarrioERP: funciona com vários processos uvicorn porque o
Postgres é o ponto compartilhado, e a notificação só sai depois do COMMIT
(nunca avisa o painel de um pedido que sofreu rollback).

Eventos publicados:
    order.created         — pedido novo entrou (já pago, ou pagamento na entrega)
    order.updated         — mudou status / pagamento
    order.awaiting_payment — pedido com Pix online esperando pagamento
"""

import asyncio
import json
import logging

import asyncpg
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings

logger = logging.getLogger(__name__)

CHANNEL = "delivery_events"

_subscribers: set[asyncio.Queue] = set()
_listener_conn: asyncpg.Connection | None = None


def _on_notify(connection: object, pid: int, channel: str, payload: str) -> None:
    for queue in list(_subscribers):
        queue.put_nowait(payload)


async def start_listener() -> None:
    global _listener_conn
    _listener_conn = await asyncpg.connect(
        host=settings.POSTGRES_HOST,
        port=settings.POSTGRES_PORT,
        user=settings.POSTGRES_USER,
        password=settings.POSTGRES_PASSWORD,
        database=settings.POSTGRES_DB,
    )
    await _listener_conn.add_listener(CHANNEL, _on_notify)
    logger.info("Escutando canal '%s' para eventos em tempo real.", CHANNEL)


async def stop_listener() -> None:
    global _listener_conn
    if _listener_conn is not None:
        await _listener_conn.remove_listener(CHANNEL, _on_notify)
        await _listener_conn.close()
        _listener_conn = None


def subscribe() -> asyncio.Queue:
    queue: asyncio.Queue = asyncio.Queue()
    _subscribers.add(queue)
    return queue


def unsubscribe(queue: asyncio.Queue) -> None:
    _subscribers.discard(queue)


async def publish(session: AsyncSession, event_type: str, **data: object) -> None:
    payload = json.dumps({"type": event_type, **data}, default=str)
    await session.execute(
        text("SELECT pg_notify(:channel, :payload)"),
        {"channel": CHANNEL, "payload": payload},
    )
