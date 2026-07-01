"""
Le microservice data-engine ne gère pas sa propre authentification :
il valide les tokens JWT émis par le backend Node (même JWT_SECRET).
Cela évite de dupliquer la logique d'auth et garde une seule source de vérité.
"""
import jwt
from fastapi import Header, HTTPException
from app.config import settings


def get_current_user(authorization: str = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token manquant")

    token = authorization.removeprefix("Bearer ").strip()

    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expiré")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token invalide")
