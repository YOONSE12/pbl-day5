# CLAUDE.md

회사 규정 관리 페이지 + RAG 챗봇. Supabase(Auth, Postgres, pgvector, Edge Functions)와 Gemini API를 쓴다.

## 구조

- `index.html` — 규정 관리 (로그인 → 내 규정 조회·수정 → 내용이 바뀌면 `embed-data` 호출)
- `chat.html` — 규정 챗봇 (`chat` 함수 호출, 이전 대화 `history`를 함께 보냄)
- `supabase/functions/embed-data/index.ts` — 규정 내용을 임베딩해 `data.embedding`에 저장
- `supabase/functions/chat/index.ts` — 질문 임베딩 → `match_data` RPC → Gemini 답변

빌드 도구, 패키지 매니저, 테스트가 없다. HTML은 단일 파일(인라인 CSS·JS)이고 supabase-js는 CDN으로 불러온다. 이 방식을 유지하고 프레임워크나 번들러를 들이지 않는다.

## 실행 · 배포

- 로컬 확인: `python3 -m http.server 8000`
- 프런트: Vercel 정적 배포. 사이트에 필요 없는 파일을 새로 만들면 `.vercelignore`에 추가한다.
- Edge Function: `supabase functions deploy <이름>` 또는 Supabase MCP(`.mcp.json`)로 배포
- 시크릿: `GEMINI_API_KEY` (필수), `GEMINI_CHAT_MODEL` (선택)

## 데이터베이스

마이그레이션 파일이 저장소에 없다. 스키마는 원격 Supabase 프로젝트에만 있으므로, 스키마를 다루기 전에 MCP로 실제 구조를 먼저 확인한다. 코드에서 쓰는 것:

- `data` 테이블 — `id`, `title`, `content`, `category_id`(→ `category`, FK 이름 `data_category_id_fkey`), `embedding`(768차원)
- `category` 테이블 — `title`
- `match_data(query_embedding, match_count)` RPC — `id, title, category, content, similarity` 반환

## 지켜야 할 것

- **임베딩 설정은 두 함수가 같아야 한다.** 모델 `gemini-embedding-001`, 768차원, 받은 뒤 직접 정규화. 문서는 `RETRIEVAL_DOCUMENT`, 질문은 `RETRIEVAL_QUERY`. 모델이나 차원을 바꾸면 컬럼 타입과 기존 임베딩 전체를 함께 다시 만들어야 한다.
- **권한 모델을 섞지 않는다.** `embed-data`는 호출한 사용자의 토큰으로 접근해 RLS가 적용된다(자기 규정만). `chat`은 로그인 확인 후 `service_role`로 전체 규정을 검색한다. `service_role` 키는 Edge Function 안에서만 쓴다.
- **RLS에 막힌 수정은 오류 없이 0건이 된다.** update 뒤에는 `.select("id")`로 실제 수정된 행을 확인한다.
- **챗봇 출처는 답변에 규정 제목이 글자 그대로 들어 있어야 표시된다.** 시스템 프롬프트의 제목 인용 규칙과 `sources` 필터가 한 쌍이다.
- 프런트에 넣는 키는 publishable 키만. `.env*`는 커밋하지 않는다.
- 화면 문구, 주석, 커밋 메시지는 한국어로 쓴다.
