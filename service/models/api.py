"""Authenticated model connection checks."""
import time
from typing import Literal
from urllib.parse import urlsplit

import requests
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ..chat.api import identity
from ..chat.engine import LLMTool
from ..logger import get_logger
from ..prompt import MODEL_CONNECTION_TEST_MESSAGE

router = APIRouter(prefix="/models")
log = get_logger()


class ModelTestInput(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1, max_length=100)
    provider: Literal["openrouter", "groq", "gemini", "openai", "ollama", "other"]
    model: str = Field(min_length=1, max_length=200)
    baseUrl: str = Field(default="", max_length=500)
    apiKey: str = Field(default="", max_length=4096)
    clearApiKey: bool = False


def test_model_connection(configuration, api_key=None):
    """Exercise the same model adapter used for chat with a small request."""
    provider = configuration.get("provider", "unknown")
    started = time.monotonic()
    log.info("Model connection test started provider=%s custom_endpoint=%s", provider, bool(configuration.get("baseUrl")))
    try:
        llm = LLMTool(configuration, api_key=api_key)
        answer = list(llm.execute([{"role": "user", "content": MODEL_CONNECTION_TEST_MESSAGE}], stream=False, timeout=(10, 20)))
        if not answer or not isinstance(answer[0], str):
            raise ValueError("Invalid model response")
    except requests.Timeout as error:
        log.warning("Model connection test failed provider=%s reason=timeout duration_ms=%d", provider, (time.monotonic() - started) * 1000)
        raise HTTPException(502, "Connection timed out. Check the endpoint and try again.") from error
    except requests.HTTPError as error:
        status = error.response.status_code if error.response is not None else 0
        log.warning("Model connection test failed provider=%s reason=provider_http_error provider_status=%d duration_ms=%d", provider, status, (time.monotonic() - started) * 1000)
        if status in (401, 403):
            message = "Authentication failed. Check the API key and its permissions."
        elif status == 404:
            message = "Model or API endpoint not found. Check the model name and API URL."
        elif status == 429:
            message = "The provider rejected the request because of a rate limit or quota."
        else:
            message = f"The provider returned HTTP {status}. Check the model and provider settings."
        raise HTTPException(400, message) from error
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError) as error:
        log.warning("Model connection test failed provider=%s reason=%s duration_ms=%d", provider, type(error).__name__, (time.monotonic() - started) * 1000)
        raise HTTPException(502, "Could not test the model. Check the API URL and server configuration.") from error
    log.info("Model connection test succeeded provider=%s duration_ms=%d", provider, (time.monotonic() - started) * 1000)
    return {"message": "Connection successful. The model responded."}


def test_identity(request: Request):
    try:
        return identity(request)
    except HTTPException:
        log.warning("Model connection test rejected reason=invalid_session")
        raise


@router.post("/test")
def test_connection(body: ModelTestInput, request: Request, user_id=Depends(test_identity)):
    base_url = body.baseUrl.strip()
    if not body.name.strip() or not body.model.strip():
        log.warning("Model connection test rejected reason=missing_configuration")
        raise HTTPException(400, "Enter a configuration name and model name.")
    if base_url:
        parsed = urlsplit(base_url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
            log.warning("Model connection test rejected reason=invalid_url")
            raise HTTPException(400, "Enter a valid HTTP or HTTPS API URL without credentials or query parameters.")
    configuration = {"provider": body.provider, "model": body.model.strip(), "baseUrl": base_url}
    api_key = body.apiKey or None
    if body.id and not api_key and not body.clearApiKey:
        existing = ObjectId.is_valid(body.id) and request.app.state.mongo.rag_agent.modelConfigurations.find_one({"_id": ObjectId(body.id), "createdBy": user_id})
        if not existing:
            log.warning("Model connection test rejected reason=model_not_found")
            raise HTTPException(404, "Model not found.")
        if existing.get("provider") != body.provider or (existing.get("baseUrl") or "") != base_url:
            log.warning("Model connection test rejected reason=credential_destination_changed")
            raise HTTPException(400, "Enter the API key again to test a different provider or API URL.")
        configuration["encryptedApiKey"] = existing.get("encryptedApiKey")
    if body.clearApiKey:
        api_key = body.apiKey or ""
    return test_model_connection(configuration, api_key)
