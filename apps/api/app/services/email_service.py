"""SMTP email delivery service with safe dry-run mode and PDF attachment support."""

from email.message import EmailMessage
import smtplib

from app.core.config import get_settings


def send_email_with_pdf(
    *,
    recipient_email: str,
    subject: str,
    body: str,
    pdf_bytes: bytes,
    pdf_filename: str,
) -> tuple[str, str | None]:
    """Send an email with a PDF attachment via SMTP, or log a safe dry-run when disabled.

    Returns (status, error_message) where status is 'sent' | 'dry_run' | 'failed'.
    """
    settings = get_settings()
    if not settings.email_allow_real_send or not settings.smtp_host:
        return "dry_run", None

    msg = EmailMessage()
    msg["From"] = settings.smtp_from_email
    msg["To"] = recipient_email
    msg["Subject"] = subject
    msg.set_content(body)
    msg.add_attachment(
        pdf_bytes,
        maintype="application",
        subtype="pdf",
        filename=pdf_filename,
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            if settings.smtp_use_tls:
                server.starttls()
            if settings.smtp_username and settings.smtp_password:
                server.login(settings.smtp_username, settings.smtp_password)
            server.send_message(msg)
        return "sent", None
    except Exception as exc:
        return "failed", str(exc)
