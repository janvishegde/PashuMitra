"""Outgoing messages to vets and families: SMS or WhatsApp (BL-7.12).

Only the interface and a SIMULATED provider exist. A real provider needs an account, cost and
consent decisions (MV-7.4), so it is deliberately not implemented. Any other provider name is
refused, so nothing can be sent by accident.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Literal, Protocol

Channel = Literal["sms", "whatsapp"]
MAX_SMS_CHARS = 480  # three concatenated SMS segments


class NotifyError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class OutgoingMessage:
    to_phone: str
    body: str
    channel: Channel = "sms"
    purpose: str = "vet_request"


@dataclass(frozen=True)
class DeliveryReceipt:
    provider: str
    accepted: bool
    is_simulated: bool
    detail: str
    at: datetime


class Notifier(Protocol):
    name: str

    def send(self, message: OutgoingMessage) -> DeliveryReceipt: ...


def validate(message: OutgoingMessage) -> None:
    if not message.to_phone.strip():
        raise NotifyError("NO_RECIPIENT", "A phone number is required.")
    if not message.body.strip():
        raise NotifyError("EMPTY", "The message is empty.")
    if message.channel == "sms" and len(message.body) > MAX_SMS_CHARS:
        raise NotifyError("TOO_LONG", f"SMS text must be at most {MAX_SMS_CHARS} characters.")


@dataclass
class SimulatedNotifier:
    """Records what would have been sent. Sends nothing."""

    name: str = "SIMULATED"
    outbox: list[OutgoingMessage] = field(default_factory=list)

    def send(self, message: OutgoingMessage) -> DeliveryReceipt:
        validate(message)
        self.outbox.append(message)
        return DeliveryReceipt(
            provider=self.name,
            accepted=True,
            is_simulated=True,
            detail="SIMULATED: no SMS or WhatsApp message was sent.",
            at=datetime.now(UTC),
        )


def build_notifier(provider: str) -> Notifier:
    if provider.lower() == "simulated":
        return SimulatedNotifier()
    raise NotifyError("NO_PROVIDER", f"No real message provider is available ('{provider}').")
