# Archive 운영 기록

2026년 12월 23일 한국 시간 기준으로 [www.leejss.im](https://www.leejss.im/)을 EmDash에 연결했다. [Admin](https://www.leejss.im/_emdash/admin)에서 운영 도메인에 등록한 Passkey로 로그인한다.

## 글 발행

- 직접 작성하는 글은 [Notes → Add New](https://www.leejss.im/_emdash/admin/content/notes/new)에서 작성한다. Save draft로 저장하고 Preview로 확인한 뒤 Publish now를 누른다.
- AI 초안은 [AI Notes → Add New](https://www.leejss.im/_emdash/admin/content/ai_notes/new)에서 제목을 입력한다. 본문과 Sources, Model, Researched at을 비워 두고 **AI 초안 요청**을 켠 뒤 Save draft를 누른다. Codex에 등록한 제목을 지정해 작성을 요청한다. [수동 작성 절차](./emdash-phase4.md)의 CLI를 이 worktree에서 실행하면 운영 사이트의 선택한 Draft 한 개에만 작성한다.
- AI에 대한 예약 실행은 없다. EmDash의 Worker Cron은 CMS 내부 작업에 사용된다. `npm run --silent ai:topics`는 읽기 전용이다. 발행은 본인이 결정한다.

## Cloudflare 전환

등록기관은 Vercel이다. `.im` 등록과 갱신을 유지한다. Cloudflare의 Free Zone을 추가하고 등록기관에서 Nameserver를 `emma.ns.cloudflare.com`과 `nero.ns.cloudflare.com`으로 변경했다. GitHub의 `leejss/archive`와 Vercel 프로젝트의 연결을 해제했다. 글 발행에는 Git이나 배포가 필요 없다.

| 대상 | 설정 |
| --- | --- |
| 공개 주소와 Admin | `https://www.leejss.im`, 기존 Passkey 사용 |
| Worker | `archive-emdash`, [Custom Domain 설정](../cloudflare.config.ts) |
| Cloudflare Single Redirect | `leejss.im` → `https://www.leejss.im` 307, 경로와 Query String 유지 |
| Cloudflare Single Redirect | `http://www.leejss.im` → HTTPS 308, 경로와 Query String 유지 |
| DB 및 미디어 | D1 `archive-emdash`, R2 `archive-emdash-media` |
| 세션과 편집 | KV `SESSION`, Durable Object `EmDashRoom` |

### 전환 결과

- Cloudflare Zone이 Active로 전환됐다. `.im`의 권한 DNS 서버 네 곳과 1.1.1.1, 8.8.8.8에서 Cloudflare Nameserver를 확인했다.
- `www.leejss.im`은 Worker Custom Domain으로 직접 연결했다. 루트는 Redirect 전용으로 `192.0.2.1` A 레코드를 Proxied로 설정했다. Cloudflare의 두 Single Redirect가 활성화돼 있다.
- Vercel 프로젝트에서 `leejss.im`과 `www.leejss.im`을 분리했다. 기존 프로젝트와 과거 배포, 기본 vercel.app 주소는 보존했다. 설정을 다시 배포하거나 프로젝트를 삭제해도 운영 경로에는 Vercel이 필요 없다. 등록기관의 도메인 갱신은 유지한다.
- 기본 Chrome 검사에서 QUIC 오류가 한 번 발생했다. 기본 설정 재검사와 별도 HTTP/2 검사 모두 공개 글 55개, 비공개 Draft 2개, RSS, Sitemap, 기존 Redirect 13개를 통과했다. Vercel 분리 후에도 HTTPS 홈, AI Notes, Admin 로그인 이동과 307, 308의 경로 및 Query String을 확인했다.

### 배포와 복구

- Astro 코드가 바뀌면 `npm run check`와 `npm run build`를 실행한다. 빌드 결과의 `worker.config.json`에서 Custom Domain과 바인딩을 확인한다. Worker 배포 권한이 있는 환경에서 `npx cf deploy --prebuilt --dry-run`을 확인하고 `npx cf deploy --prebuilt`로 배포한다. 기존 Secrets와 D1, R2를 유지한다.
- `npm run verify -- --live`는 모든 이전 글과 Redirect를 검사한다. `npm run verify -- --cloudflare`는 직접 연결 여부 및 루트 도메인과 HTTP 요청의 Redirect까지 검사한다. 이전 DNS가 남아 있으면 직접 연결 검사는 실패할 수 있다.
- Worker 코드에 문제가 있으면 Cloudflare의 Workers & Pages → archive-emdash → Deployments에서 직전 정상 버전으로 Rollback한다. 전환 직전의 정상 버전은 `e0beb783-acdd-48af-96ce-98644ce6ead7`이다. 최초 설치를 위해 사용한 임시 버전은 제외한다. DNS, Redirect Rules와 D1, R2 데이터는 별도로 확인한다.

## 인증 정보

운영 키 원본은 배포한 Mac의 `~/.config/archive-emdash/production.json`에 소유자만 읽고 쓸 수 있게 저장했다. `EMDASH_ENCRYPTION_KEY`와 `ARCHIVE_DRAFT_KEY`는 Worker Secrets에 등록했다. 이 worktree의 `.env.writer`에는 작성 도구용 주소와 키만 있다. 다른 환경의 작성 도구에는 두 값만 별도로 설정한다. 키와 비공개 Draft가 포함된 백업은 Git에서 제외한다.

최초 등록을 보호한 임시 Secret과 설치 경로를 제거하고, 데이터 이전용 EmDash CLI 세션을 로그아웃했다. Vercel과 Cloudflare 계정은 소유자 계정을 그대로 사용한다.

## 검증 결과

- 로그인한 운영 Dashboard에서 글 수와 Draft 수를 대조했다. New Note와 New AI Note에 Title, Content, Save draft가 표시되고 New AI Note에서만 AI 초안 요청이 기본값 off로 표시된다. 운영에서 새 글을 저장하거나 발행하지 않았다.
- Phase 4 패키지의 소유자를 운영 관리자에게 연결했다. 영수증은 `.emdash/transfer/production-receipt.json`에 저장했다. verification은 verified, receiptDigestValid는 true이며 경고는 없다.
- 운영 URL에서 Notes 22개, AI Notes 13개, Problems 20개와 비공개 Draft 2개를 검증했다. Problems에는 AI Notes의 Longest Common Prefix 링크도 있다. 글 55개의 기존 RSS GUID, 제목, 발행일과 새 RSS가 일치한다.
- `npm run verify -- --live`에서 301 Redirect 13개, Sitemap 59개 URL, 대표 글의 KaTeX, Mermaid, Shiki, 표와 목차, 비로그인 Admin 이동 및 작성 API 인증을 확인했다. 모바일 점검은 제외했다.
- 운영 Worker에서 Resource Embedding의 Cache를 무효화하고 AI Notes 목록과 상세가 HIT, MISS, HIT 순으로 바뀌는 것을 확인했다. 운영에 테스트 글을 만들거나 공개하지 않았다. 실제 AI 초안 저장과 동시 수정, 발행과 취소는 분리한 로컬 DB에서 테스트했다.
- 빌드와 Astro check 통과. Vite의 일부 JS chunk 크기 경고는 남아 있다. 요금제 변경은 하지 않았다.
