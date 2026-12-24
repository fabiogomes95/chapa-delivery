"""Limite de pedidos por endereço de IP."""
from slowapi import Limiter
from slowapi.util import get_remote_address

# Limites aplicados nas rotas públicas (as que ficam abertas pra internet)
limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])
