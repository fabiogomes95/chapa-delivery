"""Barramento de eventos em tempo real via PostgreSQL LISTEN/NOTIFY — mesma
solução do BarrioERP: funciona com vários processos uvicorn porque o
Postgres é o ponto compartilhado, e a notificação só sai depois do COMMIT
(nunca avisa o painel de um pedido que sofreu rollback).

Eventos publicados:
    order.created         — pedido novo entrou (já pago, ou pagamento na entrega)
    order.updated         — mudou status / pagamento
    order.awaiting_payment — pedido com Pix online esperando pagamento
"""

import asyncio
import contextlib
import json
import logging

import asyncpg
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings

logger = logging.getLogger(__name__)

CHANNEL = "delivery_events"

_subscribers: set[asyncio.Queue] = set()
_listener_task: asyncio.Task | None = None
# Espera entre tentativas de reconectar ao Postgres
_RETRY_SECONDS = 5


def _on_notify(connection: object, pid: int, channel: str, payload: str) -> None:
    for queue in list(_subscribers):
        queue.put_nowait(payload)


async def _connect(on_close: asyncio.Event) -> asyncpg.Connection:
    conn = await asyncpg.connect(
        host=settings.POSTGRES_HOST,
        port=settings.POSTGRES_PORT,
        user=settings.POSTGRES_USER,
        password=settings.POSTGRES_PASSWORD,
        database=settings.POSTGRES_DB,
    )
    conn.add_termination_listener(lambda _: on_close.set())
    await conn.add_listener(CHANNEL, _on_notify)
    logger.info("Escutando canal '%s' para eventos em tempo real.", CHANNEL)
    return conn


async def _listen_forever() -> None:
    """Mantém a escuta de pé: se o Postgres reiniciar, reconecta sozinho."""
    while True:
        closed = asyncio.Event()
        try:
            conn = await _connect(closed)
        except (OSError, asyncpg.PostgresError):
            logger.warning("Tempo real sem banco; nova tentativa em %ss", _RETRY_SECONDS)
            await asyncio.sleep(_RETRY_SECONDS)
            continue
        try:
            await closed.wait()
            logger.warning("A conexão do tempo real caiu; reconectando")
        finally:
            if not conn.is_closed():
                await conn.close()


async def start_listener() -> None:
    global _listener_task
    _listener_task = asyncio.create_task(_listen_forever())


async def stop_listener() -> None:
    global _listener_task
    if _listener_task is not None:
        _listener_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await _listener_task
        _listener_task = None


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
