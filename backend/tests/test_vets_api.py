import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.mark.parametrize(
    "params",
    [
        {"lat": 91, "lon": 77},
        {"lat": 12, "lon": 181},
        {"lat": 12, "lon": 77, "radius_km": 0},
        {"lat": 12, "lon": 77, "radius_km": 201},
        {"lat": 12, "lon": 77, "limit": 0},
        {"lat": 12, "lon": 77, "limit": 51},
        {"lat": 12, "lon": 77, "role": "doctor"},
        {"lon": 77},
        {"lat": "abc", "lon": 77},
    ],
)
def test_nearby_rejects_invalid_input_with_structured_422(params) -> None:
    res = TestClient(create_app()).get("/api/v1/vets/nearby", params=params)
    assert res.status_code == 422
    assert res.json()["error"]["code"]


def test_seed_districts_are_fictional_unique_and_in_karnataka() -> None:
    from app.services.seed_vets import SIMULATED_VET_SEEDS

    assert len(SIMULATED_VET_SEEDS) == 9
    assert len({s.vet_id for s in SIMULATED_VET_SEEDS}) == 9
    assert len({s.contact_phone for s in SIMULATED_VET_SEEDS}) == 9
    for s in SIMULATED_VET_SEEDS:
        assert "(SIMULATED)" in s.name and s.is_simulated
        assert s.contact_phone.startswith("+91-00000-")
        assert 12.4 < s.latitude < 13.6 and 76.7 < s.longitude < 78.3
