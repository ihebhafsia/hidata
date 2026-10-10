"""Configuration validation tests."""

import pytest
from pydantic import ValidationError

from hidata_analytics.config import Environment, Settings


def test_settings_have_safe_defaults() -> None:
    settings = Settings.model_validate({})

    assert settings.environment is Environment.LOCAL
    assert settings.port == 8001
    assert settings.debug is False


def test_debug_is_rejected_in_production() -> None:
    with pytest.raises(ValidationError, match="debug must be disabled"):
        Settings.model_validate({"environment": Environment.PRODUCTION, "debug": True})


@pytest.mark.parametrize("port", [0, 65536])
def test_invalid_ports_are_rejected(port: int) -> None:
    with pytest.raises(ValidationError):
        Settings.model_validate({"port": port})
