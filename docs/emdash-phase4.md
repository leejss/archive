# Archive EmDash Phase 4

## 주제 등록과 검토

1. [로컬 Admin의 AI Notes](http://127.0.0.1:4396/_emdash/api/auth/dev-bypass?redirect=/_emdash/admin/content/ai_notes)에서 **Add New**를 연다.
2. **Title**에 원하는 글의 주제를 적고, **Content** 아래의 **AI 초안 요청**을 켠 뒤 **Save draft**를 누른다. 본문, Sources, Model, Researched at은 비워 둔다. 주제별로 한 개씩 등록한다.
3. Codex에 “AI Notes 주제 목록 보여줘” 또는 “AI Notes에 등록한 ‘제목’ 초안 작성해줘”라고 요청한다. 주제 등록만으로 생성이나 발행이 시작되지는 않는다.
4. Codex가 돌려준 Admin 링크에서 본문과 Sources를 확인한다. 이미 열어 둔 편집기는 저장한 뒤 닫고, 생성이 끝나면 링크를 새로 연다. **Preview**로 검토하고 직접 **Publish now**를 누른다.

직접 쓰는 글은 **Notes**에서 작성한다. AI 작성 도구는 Notes와 Problems를 조회하거나 수정하지 않는다.

## Codex 수동 실행

사용자가 요청한 경우에만 실행한다. 이 worktree에서 아래 순서로 처리한다. 예약 작업과 외부 생성 API는 사용하지 않는다.

- `npm run --silent ai:topics`로 등록된 주제의 제목과 id, revision을 읽는다. 목록이 비어 있거나 지정한 제목이 없으면 새 주제를 만들지 않는다. 제목이 중복되면 사용자에게 어느 항목인지 확인한다.
- 선택된 제목의 범위만 다룬다. 공식 문서와 원본 자료로 확인한 내용을 바탕으로 한국어로 작성한다. 근거가 부족하면 저장을 보류한다. 검증하지 않은 실험 결과나 사용자 경험을 지어내지 않는다.
- 본문에 제목을 중복하지 않는다. Markdown의 소제목과 예제 코드를 사용한다. 참고 자료는 본문 끝에 반복하지 않고 Sources에 넣는다.
- `npm run --silent ai:draft`의 표준 입력으로 아래 구조의 JSON을 한 번 전달한다. id와 revision을 조회한 값 그대로 사용한다. model에는 실제 작성 모델을 기록한다. 자료의 제목과 HTTPS URL은 직접 확인한 값으로 채운다.

```json
{
  "id": "<조회한 id>",
  "revision": "<조회한 revision>",
  "markdown": "<본문>",
  "model": "<작성 모델>",
  "sources": [{ "title": "<자료 제목>", "url": "<원문 HTTPS URL>" }]
}
```

- 저장 후 반환된 reviewURL을 사용자에게 전달한다. 충돌이 나면 중단하고 변경 여부를 알린다. 자동 재시도, 다른 글 선택, 발행은 하지 않는다.
- stdio MCP를 쓰는 환경에서는 `node scripts/ai-draft.mjs`가 같은 기능의 `list_ai_topics`와 `create_ai_note_draft`를 제공한다. 전역 MCP 설정은 변경하지 않았다.

## 동작 범위

`/api/ai-draft`는 별도 Bearer key를 검사한다. 읽기에서는 요청을 켠 빈 AI Notes Draft만 반환한다. 쓰기에서는 대상의 id, 상태, 내용과 revision을 다시 확인하고 EmDash의 revision 검사와 함께 저장한다. 승인한 제목, slug, Description을 유지하고 본문, Sources, Model, Researched at을 채운 뒤 요청을 끈다. 같은 Draft로 중복 요청하거나 사람이 먼저 내용을 바꾸면 저장이 거절된다. 서버는 자료의 URL 형식을 검사한다. 자료의 사실관계와 본문이 주제에 맞는지는 작성 및 검토 단계에서 확인한다.

### 로컬 실행과 배포 준비

- 현재 worktree는 로컬 D1과 Dev 설정을 마쳤다. Dev 재시작은 `npm run dev`로 한다. Dev는 관리자 로그인 우회 기능이 있어 loopback에서만 사용한다.
- 새 환경은 먼저 유효한 EmDash 키를 준비한다. `npx emdash secrets --help`에서 생성 방법을 확인한다. 새 로컬 DB에 `npm ci`, `npm run dev`, `npm run setup:local`, `npm run setup:ai`를 실행한 뒤 Dev를 재시작한다. 기존 DB의 키는 유지한다.
- Phase 3 DB에는 AI Notes의 boolean 필드 `ai_requested`가 추가된다. 새 seed에도 같은 필드가 있다. Phase 3 패키지를 다시 가져오면 이 필드가 있는지 확인한다. 로컬 `setup:ai`는 필드가 없을 때만 추가한다.
- 운영 시 Worker에는 `EMDASH_ENCRYPTION_KEY`와 `ARCHIVE_DRAFT_KEY`를 각각 Secret으로 설정한다. 원격 작성 도구에는 HTTPS 주소인 `ARCHIVE_SITE`와 작성 전용 `ARCHIVE_DRAFT_KEY`만 제공한다. EmDash PAT, 로그인 쿠키, 암호화 키를 작성 도구에 전달하지 않는다.
- `npm run test:mcp`는 비어 있는 별도 테스트 DB에서 실행한다. 테스트 주제를 생성하므로 사용 중인 DB와 분리한다. `npm run verify`는 기존 공개 경로와 비공개 Draft를 검사한다.

## 검증 결과

- 별도 로컬 D1에서 Admin의 Add New와 Save draft로 주제를 등록했다. 작성 후 편집 화면과 서명된 Preview에서 본문과 출처를 확인했다. 공용 URL은 404였고 목록, RSS, Sitemap에 나타나지 않았다.
- 서버와 MCP에서 다른 Collection, 미선택 주제, 기존 본문, 제목과 slug 변경, 발행, 잘못된 출처를 거절했다. 작성 중 제목이 바뀌면 저장이 거절됐다. 동시 요청 2건은 200과 409를 각각 반환했다.
- 주 DB의 기존 글 57개와 코드 블록 336개를 다시 대조했다. Dev, Cloudflare Preview, Astro check, Worker dry-run을 통과했다. Vite의 JS chunk 크기 경고는 남아 있다. 모바일과 운영 배포는 범위에서 제외했다.
- `.emdash/transfer/archive-phase4.emdash`에는 현재 글 57개와 새 필드를 포함한 17개 필드가 들어 있다. Draft가 포함된 로컬 파일로 Git에서 제외했다. 운영 전환 전에 새 글이 추가되면 최신 상태로 다시 export한다. 원격 D1 복원과 실제 운영 키 연결은 아직 진행하지 않았다.
