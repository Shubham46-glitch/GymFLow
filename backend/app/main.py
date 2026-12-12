import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError
from app.core.config import get_settings
from app.db.mongo import DatabaseNotConfiguredError, close_mongo_client
from app.jobs.scheduler import shutdown_scheduler, start_scheduler
from app.routers import auth, health, members, memberships, notifications, payments, plans, staff


def _configure_logging() -> None:
    gymflow_logger = logging.getLogger("gymflow")
    gymflow_logger.setLevel(logging.INFO)
    if not gymflow_logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s:     [%(name)s] %(message)s"))
        gymflow_logger.addHandler(handler)
    gymflow_logger.propagate = False


@asynccontextmanager
async def lifespan(_: FastAPI):
    _configure_logging()
    start_scheduler()
    try:
        yield
    finally:
        shutdown_scheduler()
        close_mongo_client()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_: Request, exc: HTTPException):
        error_body = (
            exc.detail
            if isinstance(exc.detail, dict)
            else {"code": "HTTP_ERROR", "message": str(exc.detail)}
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={"success": False, "error": error_body},
            headers=exc.headers,
        )

    @app.exception_handler(DatabaseNotConfiguredError)
    async def db_not_configured_handler(_: Request, exc: DatabaseNotConfiguredError):
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "success": False,
                "error": {
                    "code": "DATABASE_NOT_CONFIGURED",
                    "message": str(exc),
                },
            },
        )

    @app.exception_handler(PyMongoError)
    async def pymongo_error_handler(_: Request, __: PyMongoError):
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "success": False,
                "error": {
                    "code": "DATABASE_UNAVAILABLE",
                    "message": "Unable to reach MongoDB Atlas. Check MONGODB_URI and network access.",
                },
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_: Request, exc: RequestValidationError):
        details = [
            {
                "field": ".".join(str(loc) for loc in err["loc"] if loc != "body"),
                "message": err["msg"],
            }
            for err in exc.errors()
        ]
        first_msg = details[0]["message"] if details else "Invalid request payload."
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "success": False,
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": first_msg,
                    "details": details,
                },
            },
        )

    app.include_router(health.router, prefix="/api/v1")
    app.include_router(auth.router, prefix="/api/v1")
    app.include_router(staff.router, prefix="/api/v1")
    app.include_router(plans.router, prefix="/api/v1")
    app.include_router(members.router, prefix="/api/v1")
    app.include_router(memberships.router, prefix="/api/v1")
    app.include_router(payments.router, prefix="/api/v1")
    app.include_router(notifications.router, prefix="/api/v1")
    return app


app = create_app()
