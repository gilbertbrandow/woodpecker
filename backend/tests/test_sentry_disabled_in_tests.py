import sentry_sdk
from flask import Flask


def test_test_app_never_reports_to_sentry(app: Flask) -> None:
    assert not sentry_sdk.get_client().is_active()
