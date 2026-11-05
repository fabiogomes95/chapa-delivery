"""
app/core/exceptions.py

Exceções de domínio (agnósticas a HTTP). main.py converte cada uma no status certo.
Mesmo desenho do BarrioERP.
"""

from typing import Any


class DeliveryError(Exception):
    def __init__(self, message: str, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.code = code or self.__class__.__name__


class NotFoundError(DeliveryError):
    """HTTP 404."""

    def __init__(self, resource: str, identifier: Any = None) -> None:
        msg = f"{resource} não encontrado" + (f": {identifier}" if identifier is not None else "")
        super().__init__(msg, "NOT_FOUND")


class ConflictError(DeliveryError):
    """HTTP 409."""

    def __init__(self, message: str) -> None:
        super().__init__(message, "CONFLICT")


class OptimisticLockError(DeliveryError):
    """HTTP 409 — outro atendente alterou o mesmo pedido."""

    def __init__(self, resource: str = "Pedido") -> None:
        super().__init__(
            f"{resource} foi alterado por outra pessoa. Recarregue e tente de novo.",
            "OPTIMISTIC_LOCK",
        )


class AuthenticationError(DeliveryError):
    """HTTP 401 — mensagem genérica de propósito."""

    def __init__(self, message: str = "E-mail ou senha inválidos") -> None:
        super().__init__(message, "AUTHENTICATION_ERROR")


class ForbiddenError(DeliveryError):
    """HTTP 403."""

    def __init__(self, message: str = "Você não tem permissão para isso.") -> None:
        super().__init__(message, "FORBIDDEN")


class BusinessRuleError(DeliveryError):
    """HTTP 422 — ex.: loja fechada, item indisponível, transição de status inválida."""

    def __init__(self, message: str) -> None:
        super().__init__(message, "BUSINESS_RULE_VIOLATION")


class PaymentGatewayError(DeliveryError):
    """HTTP 502 — o gateway de pagamento falhou."""

    def __init__(self, message: str = "Não foi possível gerar o Pix agora. Tente outra forma de pagamento.") -> None:
        super().__init__(message, "PAYMENT_GATEWAY_ERROR")
