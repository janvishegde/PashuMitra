import pytest

from app.services.notify import (
    MAX_SMS_CHARS,
    NotifyError,
    OutgoingMessage,
    SimulatedNotifier,
    build_notifier,
)


def test_simulated_provider_records_and_labels_but_sends_nothing() -> None:
    n = build_notifier("simulated")
    receipt = n.send(OutgoingMessage(to_phone="+910000000000", body="Urgent case near you"))
    assert receipt.is_simulated and receipt.provider == "SIMULATED"
    assert "no SMS" in receipt.detail
    assert isinstance(n, SimulatedNotifier) and len(n.outbox) == 1


@pytest.mark.parametrize("provider", ["twilio", "msg91", "", "real"])
def test_any_real_provider_is_refused(provider: str) -> None:
    with pytest.raises(NotifyError) as exc:
        build_notifier(provider)
    assert exc.value.code == "NO_PROVIDER"


@pytest.mark.parametrize(
    "msg,code",
    [
        (OutgoingMessage(to_phone=" ", body="x"), "NO_RECIPIENT"),
        (OutgoingMessage(to_phone="+91", body="  "), "EMPTY"),
        (OutgoingMessage(to_phone="+91", body="x" * (MAX_SMS_CHARS + 1)), "TOO_LONG"),
    ],
)
def test_contract_validation(msg: OutgoingMessage, code: str) -> None:
    with pytest.raises(NotifyError) as exc:
        SimulatedNotifier().send(msg)
    assert exc.value.code == code


def test_whatsapp_may_exceed_sms_length() -> None:
    long = OutgoingMessage(to_phone="+91", body="x" * (MAX_SMS_CHARS + 1), channel="whatsapp")
    assert SimulatedNotifier().send(long).accepted
