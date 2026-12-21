# 회사 규정 관리 · 챗봇 (PBL 5일차)

Supabase와 Gemini로 만든 회사 규정 관리 페이지와 RAG 챗봇입니다.
빌드 과정 없이 HTML 파일 두 개와 Supabase Edge Function 두 개로 동작합니다.

## 기능

| 페이지 | 설명 |
| --- | --- |
| `index.html` | 로그인한 담당자가 자기에게 배정된 규정을 조회·수정합니다. 내용이 바뀌면 임베딩을 자동으로 다시 만듭니다. |
| `chat.html` | 회사 규정 챗봇. 질문과 비슷한 규정을 찾아 그 내용만 근거로 답하고, 인용한 규정을 출처로 보여 줍니다. |

## 구조

```
index.html                           규정 관리 페이지
chat.html                            규정 챗봇 페이지
supabase/functions/embed-data/       규정 내용 → Gemini 임베딩 → data.embedding 저장
supabase/functions/chat/             질문 임베딩 → 유사 규정 검색 → Gemini 답변 생성
```

### 챗봇 동작 순서 (RAG)

1. 질문을 `gemini-embedding-001`(768차원)로 임베딩
2. `match_data` RPC로 `data` 테이블에서 비슷한 규정 4건 검색
3. 검색된 규정만 근거로 Gemini가 답변 생성 (`gemini-flash-lite-latest` → 실패 시 `gemini-flash-latest`)

### 권한

- 규정 관리: RLS가 적용되어 로그인한 사람의 규정만 보이고 수정됩니다.
- 챗봇: 로그인한 사용자만 쓸 수 있으며, 검색은 담당자와 상관없이 전체 규정을 대상으로 합니다.

## 실행

정적 파일이라 아무 정적 서버로 열면 됩니다.

```bash
python3 -m http.server 8000
# http://localhost:8000/index.html
```

Supabase 프로젝트 주소와 publishable 키는 두 HTML 파일 상단 스크립트에 들어 있습니다.

## Edge Function

| 함수 | 요청 body | 응답 |
| --- | --- | --- |
| `embed-data` | `{ "ids": [1, 2] }` (생략하면 보이는 규정 전체) | `{ updated, failed }` |
| `chat` | `{ "question": "...", "history": [{ "role": "user" \| "model", "text": "..." }] }` | `{ answer, sources }` |

필요한 시크릿:

- `GEMINI_API_KEY` (필수)
- `GEMINI_CHAT_MODEL` (선택, 기본 `gemini-flash-lite-latest`)

```bash
supabase secrets set GEMINI_API_KEY=...
supabase functions deploy embed-data
supabase functions deploy chat
```

## 배포

Vercel에 정적 사이트로 배포합니다. `.vercelignore`에 적힌 파일(`supabase/`, `.claude/`, 문서 등)은 배포에서 제외됩니다.
