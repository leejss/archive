# Archive EmDash Phase 3

기준은 Git `168df67`의 Markdown 57개다. `feat/emdash-phase3` worktree에서 원본을 유지하고 EmDash 1.8.0의 [Site Transfer](https://docs.emdashcms.com/guides/site-transfer/)로 별도 로컬 D1에 복원했다. 현재 Cloudflare 계정에 운영용 Archive D1이 없어 운영 이전은 남아 있다. Worker와 DNS는 변경하지 않았다.

## 결과

| Collection | 공개 | Draft | 원본 기준 |
| --- | ---: | ---: | --- |
| [Notes](http://127.0.0.1:4394/) | 22 | 2 | Notes 중 AI 표시가 없는 글 |
| [AI Notes](http://127.0.0.1:4394/ai) | 13 | 0 | `aiGenerated: true` 12개와 기존 `ai-generated` Tag만 있는 Resource Embedding |
| [Problems](http://127.0.0.1:4394/problems) | 20 | 0 | Problems 중 AI 표시가 없는 글 |

[로컬 Admin](http://127.0.0.1:4394/_emdash/api/auth/dev-bypass?redirect=/_emdash/admin)의 Content에서 세 Collection을 확인한다. 첫 로그인 시 Welcome 창을 닫는다.

- 기존 메타데이터로 작성 주체를 판단했다. 새 글의 채널은 Collection으로 결정한다. Longest Common Prefix는 AI Notes에서 제공하고 Problems에 링크를 하나 더 표시한다. 빈 미추적 파일 `invite-token.md`는 이전 대상에서 제외했다.
- Admin의 세 Collection은 Date 열을 `publishedAt`으로 설정했다. 공개 글은 원래 발행일이 보이고 발행일이 없는 Draft는 최종 수정일이 보인다.
- 이전 주소 13개를 분류와 대조한다. 원본의 AI 표시와 `src/data/moved-posts.json`이 다르거나 대상 slug가 중복되면 변환을 중단한다.
- 발행된 글의 `publishedAt`은 원본 날짜다. 두 Draft는 원래 날짜를 `createdAt`에 보존하고 `publishedAt`은 null로 유지했다. Tag 82개, 글과 Tag 연결 115개를 복원했다. `Browser`와 `browser`는 기존 Phase 2와 같이 하나의 slug로 묶인다.
- Phase 2에서 발견한 본문 4개의 말줄임표와 top-k-elements의 빈 목록 항목을 복원했다. 본문 비교에서는 공백과 따옴표 모양을 정규화했다. 코드 블록은 끝 공백만 제거했다. 57개의 제목, 저장된 Portable Text, 원문 링크, 발행 상태와 날짜, Tag 연결을 검사한다. HTML에서 본문, 코드 336개, 목차 ID, 링크, 표 셀, 인라인 코드, 강조, 목록 항목 수, 구분선 수를 대조한다.
- Draft는 공개 주소 404, 서명된 Preview 200과 no-store 및 noindex를 확인한다. 공개 글 55개의 RSS 제목, GUID, 발행일은 Phase 2에서 받은 운영 RSS와 일치한다. 모바일은 검증에서 제외했다.

## 이전 파일

`.emdash/transfer/`는 Git에서 제외했다. Draft가 포함되므로 비공개로 보관한다. 이 파일들은 새 checkout에 자동으로 내려오지 않는다.

- `archive.emdash`는 글, Revision, Collection, Tag, 설정을 포함한다.
- `receipt.json`은 로컬 복원의 영수증이다. 운영 이전은 해당 환경에서 새 영수증을 발급받는다.
- `markdown.tar.gz`는 기준 커밋의 원본이다. `SHA256SUMS`로 세 파일의 무결성을 확인한다.

## 검증 재실행

이 worktree에서는 복원한 Dev와 기준 HTML이 이미 준비되어 있다. 검증은 57개 글의 이전 직후 상태를 기준으로 한다. 이후 Admin에서 새 글을 쓰거나 원문을 변경하면 차이가 보고된다.

```sh
(cd .emdash/transfer && shasum -a 256 -c SHA256SUMS)
npm run migration:verify
npm run verify
npm run check
```

새 환경의 기준 HTML은 아래처럼 격리한 사본에서 만든다. 기존 커밋의 lockfile에 일부 패키지가 빠져 있어 이 사본에서만 npm install을 사용했다. 두 번째 빌드에는 원본 대조를 위해 Draft도 들어간다. 이 폴더는 게시하지 않는다.

```sh
mkdir -p .poc
base=$(mktemp -d "$PWD/.poc/original-XXXXXX")
git archive 168df67 | tar -xf - -C "$base"
(
  set -e
  cd "$base"
  npm install --no-audit --no-fund
  npm run build
  mv dist public-original
  node -e 'const fs=require("fs"),p="src/lib/content.ts";fs.writeFileSync(p,fs.readFileSync(p,"utf8").replace("return !entry.data.draft;", "return true;"))'
  npm run build
  mv dist with-drafts
  mv public-original dist
)
npm run migration:verify -- "$base"
```

## 새 환경으로 이전

1. 원본을 다시 변환할 때는 새 로컬 D1, 독립된 .env의 EMDASH_ENCRYPTION_KEY, Node.js와 Chrome을 사용한다. `npm ci`, `npm run dev`, `npm run setup:local` 순으로 실행하고 위의 검증을 수행한다. 기존 slug는 덮어쓰지 않는다.
2. 검증한 로컬 DB에서 다시 내보낼 때는 다른 파일명을 사용한다. 예를 들어 `npx emdash site export --url http://127.0.0.1:4394 --output .emdash/transfer/new.emdash`를 실행한다. 이후 Admin에서 수정한 글과 새 글은 이전에 생성한 파일에 반영되지 않는다.
3. 복원 대상에는 비어 있는 EmDash와 관리자 계정이 필요하다. 대상에서 setup:local을 실행하면 기존 글이 생기므로 Site Transfer 대상에는 실행하지 않는다. 운영 대상의 인증은 해당 환경의 관리자 권한으로 한다. 로컬 Dev 로그인은 운영 환경에서 사용하지 않는다.
4. `npx emdash site import .emdash/transfer/archive.emdash --url "$TARGET" --analyze`로 대상의 plan을 확인한다. Dev Admin의 글 및 Revision 연결을 대상 관리자로 매핑한다. 자동 매핑이 안 되면 `--map-principal="dev@emdash.local=$TARGET_EMAIL"`을 붙여 다시 분석한다.
5. 대상과 계정 매핑, 글 57개, Revision 55개, Tag 82개, 연결 115개, blocker와 경고를 확인한다. 해당 환경에서 반환된 planDigest를 사용해 `npx emdash site import .emdash/transfer/archive.emdash --url "$TARGET" --plan "$PLAN_DIGEST" --confirm --json`을 실행한다. 로컬 planDigest는 재사용하지 않는다.
6. 영수증에서 `verification`이 `verified`이고 `receiptDigestValid`가 true인지 확인한다. 트래픽 전환 전에 공개 URL, Draft 비공개, 301, RSS, Sitemap, CDN Cache 갱신을 대상 환경에서 확인한다. 전환 전 문제가 생기면 기존 사이트를 계속 사용한다. 원본 Markdown과 이전 파일은 그대로 보존한다.
