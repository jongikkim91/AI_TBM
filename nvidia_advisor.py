import os
from typing import Any

import httpx


NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions"


def build_safety_prompt(
    person_count: int,
    helmet_count: int,
    no_helmet_count: int,
    confidence: float,
) -> str:
    return (
        "당신은 작업 전 안전관리 보조자입니다. "
        f"현재 분석 결과 작업자 {person_count}명, "
        f"안전모 착용 {helmet_count}명, 안전모 미착용 {no_helmet_count}명, "
        f"분석 신뢰도 {confidence:.0%}입니다. "
        "현장 작업자가 바로 이해할 수 있도록 위험요인과 조치사항을 "
        "한국어 한두 문장으로 알려주세요. 확정할 수 없는 내용은 추정하지 마세요."
    )


async def request_safety_advice(
    person_count: int,
    helmet_count: int,
    no_helmet_count: int,
    confidence: float,
) -> str | None:
    api_key = os.getenv("NVIDIA_API_KEY", "").strip()
    if not api_key:
        return None

    payload: dict[str, Any] = {
        "model": os.getenv("NVIDIA_MODEL", "nvidia/nemotron-nano-12b-v2-vl"),
        "messages": [
            {
                "role": "user",
                "content": build_safety_prompt(
                    person_count, helmet_count, no_helmet_count, confidence
                ),
            }
        ],
        "temperature": 0.2,
        "max_tokens": 160,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(NVIDIA_CHAT_URL, headers=headers, json=payload)
            response.raise_for_status()
            data = response.json()
        return data["choices"][0]["message"]["content"].strip()
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
        return None
