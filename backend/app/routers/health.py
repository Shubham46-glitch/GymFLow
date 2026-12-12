from fastapi import APIRouter
from app.core.config import get_settings
from app.db.mongo import get_mongo_client

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check():
    settings = get_settings()
    mongo_configured = bool(settings.mongodb_uri)
    mongo_status = "not_configured"
    if mongo_configured:
        try:
            client = get_mongo_client()
            if client is not None:
                client.admin.command("ping")
                mongo_status = "connected"
        except Exception:
            mongo_status = "unreachable"
    return {
        "success": True,
        "data": {
            "service": settings.app_name,
            "environment": settings.environment,
            "database": mongo_status,
        },
    }
