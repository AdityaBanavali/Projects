from typing import Any
from pydantic import BaseModel, Field


class CompileRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=200_000)
    fqbn: str = Field(default="arduino:avr:uno")


class CompileResponse(BaseModel):
    success: bool
    hex: str | None = None
    stdout: str = ""
    stderr: str = ""
    cached: bool = False
    line_map: dict[int, list[int]] = Field(default_factory=dict)


class AutoWireRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=200_000)
    use_ollama: bool = Field(default=True)


class AutoWireResponse(BaseModel):
    diagram: dict[str, Any]
    source: str
    notes: list[str] = Field(default_factory=list)
