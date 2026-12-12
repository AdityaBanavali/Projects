from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .autowire import generate_autowire
from .compiler import compile_sketch
from .schemas import AutoWireRequest, AutoWireResponse, CompileRequest, CompileResponse

app = FastAPI(title="SimuTrace Compiler API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/compile", response_model=CompileResponse)
def compile_endpoint(payload: CompileRequest) -> CompileResponse:
    return compile_sketch(payload.code, payload.fqbn)


@app.post("/api/autowire", response_model=AutoWireResponse)
def autowire_endpoint(payload: AutoWireRequest) -> AutoWireResponse:
    diagram, source, notes = generate_autowire(payload.code, payload.use_ollama)
    return AutoWireResponse(diagram=diagram, source=source, notes=notes)
