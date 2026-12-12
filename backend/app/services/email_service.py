from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid, parseaddr
from html import unescape
import logging
import re
import smtplib
from app.core.config import get_settings

logger = logging.getLogger("gymflow.email")


def _resolve_from_header(email_from: str, smtp_user: str) -> tuple[str, str]:
    """Ensure the From address aligns with the authenticated SMTP account for DKIM/SPF."""
    display_name, from_addr = parseaddr(email_from or "")
    smtp_clean = (smtp_user or "").strip()

    if "@" in smtp_clean and from_addr.lower() != smtp_clean.lower():
        if from_addr:
            logger.info(
                "Aligning EMAIL_FROM address (%s) with SMTP_USER domain for DKIM/SPF compliance.",
                from_addr.split("@")[-1],
            )
        from_addr = smtp_clean

    resolved_addr = from_addr or smtp_clean or "noreply@gymflow.local"
    header = formataddr((display_name.strip() or "GymFlow", resolved_addr))
    return header, resolved_addr


def get_configured_sender() -> tuple[str, str, bool]:
    """Return (from_header, resolved_email, email_enabled) from active SMTP settings."""
    settings = get_settings()
    header, addr = _resolve_from_header(settings.email_from, settings.smtp_user)
    return header, addr, bool(settings.email_enabled and settings.smtp_host)


def _html_to_plain_text(html_body: str) -> str:
    text = re.sub(r"(?i)<br\s*/?>", "\n", html_body)
    text = re.sub(r"(?i)</(p|div|li|h[1-6]|tr)>", "\n", text)
    text = re.sub(r"(?i)<li[^>]*>", "- ", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = unescape(text)
    lines = [line.strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line)


def send_email(
    to_email: str,
    subject: str,
    html_body: str,
    pdf_attachment: tuple[str, bytes] | None = None,
) -> bool:
    """Send an automated transactional/reminder email via SMTP with DKIM-aligned headers."""
    settings = get_settings()
    if not settings.email_enabled or not settings.smtp_host:
        logger.info("Email skipped (disabled or SMTP_HOST unset): to=%s subject=%s", to_email, subject)
        return False

    from_header, resolved_addr = _resolve_from_header(settings.email_from, settings.smtp_user)
    domain = resolved_addr.split("@")[-1] if "@" in resolved_addr else "localhost"

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_header
    msg["To"] = to_email
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain=domain)

    plain_text = _html_to_plain_text(html_body) or subject
    wrapped_html = (
        "<!DOCTYPE html><html><body style=\"font-family:Arial,Helvetica,sans-serif;"
        f"font-size:14px;line-height:1.6;color:#111827;\">{html_body}</body></html>"
    )
    msg.set_content(plain_text)
    msg.add_alternative(wrapped_html, subtype="html")
    if pdf_attachment is not None:
        filename, pdf_bytes = pdf_attachment
        msg.add_attachment(
            pdf_bytes,
            maintype="application",
            subtype="pdf",
            filename=filename,
        )

    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg, from_addr=resolved_addr, to_addrs=[to_email])
    else:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg, from_addr=resolved_addr, to_addrs=[to_email])
    return True
