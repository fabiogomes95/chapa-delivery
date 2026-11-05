"""
app/core/config.py

Configurações via variáveis de ambiente (.env), no mesmo padrão do BarrioERP.
"""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # App
    APP_NAME: str = "Chapa Delivery"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: Literal["development", "staging", "production"] = "development"
    DEBUG: bool = False
    SECRET_KEY: str
    ALLOWED_HOSTS: list[str] | None = None
    # URL pública do site (usada para montar links de acompanhamento e o
    # notification_url do webhook do gateway). Sem barra no final.
    PUBLIC_BASE_URL: str = "http://localhost:5173"
    # URL pública da API (onde o gateway consegue chegar para o webhook).
    PUBLIC_API_URL: str = "http://localhost:8000"

    # Database
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str
    POSTGRES_DB: str
    DATABASE_POOL_SIZE: int = 10
    DATABASE_MAX_OVERFLOW: int = 20
    DATABASE_POOL_PRE_PING: bool = True

    # Auth (painel do restaurante)
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720  # turno inteiro sem relogar
    ALGORITHM: str = "HS256"

    # Primeiro acesso: se não existir nenhum usuário, cria o dono com estes dados
    BOOTSTRAP_OWNER_EMAIL: str | None = None
    BOOTSTRAP_OWNER_PASSWORD: str | None = None
    BOOTSTRAP_OWNER_NAME: str = "Dono"

    # Timezone da loja (horário de funcionamento é avaliado neste fuso)
    TIMEZONE: str = "America/Sao_Paulo"

    # Pagamento online (Pix)
    # "none"        → sem Pix na hora: a loja vende com Pix na entrega, cartão e dinheiro
    # "fake"        → gera um Pix de mentira; o painel tem botão "simular pagamento" (só dev)
    # "mercadopago" → Pix real via API do Mercado Pago
    PAYMENT_PROVIDER: Literal["none", "fake", "mercadopago"] = "fake"
    MERCADOPAGO_ACCESS_TOKEN: str | None = None
    # Chave secreta da assinatura do webhook (painel MP → Webhooks → "Assinatura secreta")
    MERCADOPAGO_WEBHOOK_SECRET: str | None = None
    # Quanto tempo o QR Code Pix fica válido antes do pedido ser cancelado
    PIX_EXPIRATION_MINUTES: int = 30

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    @property
    def database_url_sync(self) -> str:
        return (
            f"postgresql+psycopg2://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def cors_origins(self) -> list[str]:
        if self.ALLOWED_HOSTS is not None:
            return self.ALLOWED_HOSTS
        if self.is_production:
            return [self.PUBLIC_BASE_URL]
        return ["*"]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
