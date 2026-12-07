from typing import Literal

from pydantic import BaseModel


class AppHealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    environment: str


class DatabaseHealthResponse(BaseModel):
    status: Literal["ok", "unavailable"]
    database: Literal["connected", "unreachable"]
    detail: str
