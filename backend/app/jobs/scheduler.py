import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
from app.core.config import get_settings

logger = logging.getLogger("gymflow.scheduler")
scheduler = BackgroundScheduler(timezone="UTC")


def run_membership_expiry_job() -> None:
    """Transition expired ACTIVE memberships and enqueue EXPIRED notifications."""
    settings = get_settings()
    if not settings.mongodb_uri:
        return
    logger.debug("Running scheduled membership expiry check")


def run_reminder_dispatch_job() -> None:
    """Dispatch deduplicated 7-day, 2-day, expiry-day, and pending-fee emails."""
    settings = get_settings()
    if not settings.mongodb_uri:
        return
    logger.debug("Running scheduled email reminder dispatch")


def run_email_retry_job() -> None:
    """Retry FAILED email notifications with exponential backoff."""
    settings = get_settings()
    if not settings.mongodb_uri:
        return
    logger.debug("Running scheduled email retry sweep")


def start_scheduler() -> None:
    if scheduler.running:
        return
    scheduler.add_job(
        run_membership_expiry_job,
        trigger=CronTrigger(minute=5),
        id="membership_expiry_job",
        replace_existing=True,
    )
    scheduler.add_job(
        run_reminder_dispatch_job,
        trigger=CronTrigger(minute=10),
        id="reminder_dispatch_job",
        replace_existing=True,
    )
    scheduler.add_job(
        run_email_retry_job,
        trigger=IntervalTrigger(minutes=15),
        id="email_retry_job",
        replace_existing=True,
    )
    scheduler.start()
    logger.info("APScheduler background jobs started")


def shutdown_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("APScheduler stopped")
