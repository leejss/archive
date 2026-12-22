# Archive EmDash Phase 2

`feat/emdash-phase2`에서 Astro의 공개 페이지를 EmDash 1.8.0에 연결했다. 운영 도메인, Cloudflare 리소스와 원본 Markdown은 변경하지 않았다.

## 글쓰기

[로컬 Admin](http://127.0.0.1:4392/_emdash/api/auth/dev-bypass?redirect=/_emdash/admin)에서 Content 아래의 Collection을 고른다. Notes에서 직접 작성하고 AI Notes에서 AI 초안을 검토한다. Save draft로 저장한 글은 발행 전까지 공개 목록에 표시되지 않는다. Publish now로 발행하면 Git 작업이나 재배포 없이 공개된다. 현재 이 흐름은 로컬에서만 사용할 수 있다.

| Collection | 목록 | 상세 | 공개 | Draft |
| --- | --- | --- | ---: | ---: |
| Notes | [/](http://127.0.0.1:4392/) | `/notes/{slug}` | 22 | 2 |
| AI Notes | [/ai](http://127.0.0.1:4392/ai) | `/ai/{slug}` | 13 | 0 |
| Problems | [/problems](http://127.0.0.1:4392/problems) | `/problems/{slug}` | 20 | 0 |

- 기존 `aiGenerated: true` 12개와 `ai-generated` Tag로만 표시된 Resource Embedding을 AI Notes로 분류했다. 기존 AI 표시가 없는 글은 원래 Collection에 유지했다. 원본 표시 외의 작성 이력은 추정하지 않았다.
- `src/data/moved-posts.json`에 이전 경로를 고정했다. 기존 Notes 12개와 Problems 1개의 URL은 query를 유지해 301로 이동한다. 이 13개 주소는 새 글에 재사용하지 않는다. 새 글의 채널은 Collection으로 결정한다.
- Longest Common Prefix는 AI Notes 한 곳에 저장하고 Problems 목록에도 링크한다. AI Notes에서 문제 풀이를 올릴 때 Source와 Problem URL을 입력한다. 일반 참고 자료는 Sources에 입력한다.
- `/rss.xml`은 전체 글, `/notes/rss.xml`과 `/ai/rss.xml`은 각 채널의 글을 제공한다. 이전 URL의 RSS GUID와 발행일은 유지한다. Sitemap과 canonical은 새 URL을 사용한다.

## 로컬 재현

Node.js와 Chrome을 사용한다. 새 환경에서는 로컬 전용 `EMDASH_ENCRYPTION_KEY`를 .env에 설정한다. 이미 구성한 .env의 키는 유지한다. Dev는 개발 전용 로그인 기능이 있어 loopback에서만 실행한다.

```sh
npm ci
npm run dev
npm run setup:local
npm run verify
npm run check
```

Dev 시작 시 schema와 로컬 글 데이터를 생성한다. setup:local은 127.0.0.1의 Dev API를 통해 글별로 등록해 D1의 요청당 쿼리 수를 줄인다. 기존 slug는 건너뛴다. 재실행 시 3개 Collection 모두 0개가 추가됐다. 빈 Markdown은 건너뛴다. 빌드 시에는 schema만 Worker seed에 넣는다.

Dev와 Preview는 같은 로컬 D1을 사용한다. 이 환경에서 Astro 서버는 백그라운드로 실행된다.

```sh
npx astro dev stop
npm run build
npx cf deploy --prebuilt --dry-run
npm run preview -- --host 127.0.0.1 --port 4393
npm run verify -- --preview
npx astro preview stop
npm run dev
```

## 확인 결과와 남은 범위

- Dev와 Preview에서 공개 글 55개, Draft 2개의 404, 이전 주소 13개, Sidebar, 날짜순 정렬, canonical과 og:url, RSS, Sitemap 59개 URL을 확인했다. 운영 RSS 55개의 GUID와 발행일을 대조했다.
- 기존 HTML과 로컬 공개 글을 비교했다. 공백과 따옴표를 정규화한 본문에서 4개 글의 말줄임표가 `…`에서 원문 `...`로 바뀌었다. top-k-elements의 텍스트 없는 목록 항목 1개가 사라졌다. 코드 블록 334개는 끝 공백을 제외하고 일치했다. 목차 ID, 본문 링크, 표 셀, 구분선도 일치했다. Chrome에서 대표 글의 KaTeX, Mermaid, Shiki, 표와 목차 이동 대상을 확인했다. 모바일은 제외했다.
- 별도 로컬 DB에서 Chrome 가상 Passkey로 관리자 등록과 로그인을 확인했다. Preview에서는 Dev 로그인 경로가 404다. 실제 운영용 Passkey는 등록하지 않았다.
- 공개 응답은 Cache Tag와 300초 TTL을 사용한다. Preview에서 로그인한 요청과 404 응답의 CDN no-store를 확인했다. 로컬 Cloudflare Preview에서 발행 시 `cache.purge is not a function`이 발생했다. 별도 `ARCHIVE_TEST_CACHE=memory npm run build` 환경에서 AI Notes 글의 발행과 발행 취소 직후 목록, 상세, 채널 및 전체 RSS, Sitemap이 갱신되고 재요청 시 HIT가 되는 것을 확인했다. 실제 Cloudflare edge의 purge는 배포 전 별도 환경에서 확인해야 한다. [EmDash Route Caching](https://docs.emdashcms.com/deployment/route-caching/)과 [Cloudflare Cache purge](https://developers.cloudflare.com/workers/cache/purge/) 참고.
- Astro check 결과는 오류와 경고 모두 0건이다. Vite 빌드에서 일부 JS chunk가 500 kB를 넘는다는 경고가 있었다. Workers dry-run에서 D1, R2, KV, Durable Object 바인딩과 gzip 2,406.25 KiB를 확인했다. 실제 업로드, 운영 환경의 요청당 CPU와 비용, R2 실사용은 검증하지 않았다.
- 운영 데이터 이전과 원본 대조는 Phase 3, AI 초안 자동화는 Phase 4, 운영 배포는 Phase 5에 남아 있다.
