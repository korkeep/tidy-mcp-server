# tidy-mcp-server

Next.js + [mcp-handler](https://github.com/vercel-labs/mcp-handler) 기반 MCP 서버입니다. Streamable HTTP로 동작하며 Vercel에 그대로 배포할 수 있습니다.

## 📁 프로젝트 구조

```
├── app/
│   ├── api/mcp/route.ts   # MCP 엔드포인트 (/api/mcp)
│   ├── layout.tsx         # Next.js 루트 레이아웃
│   └── page.tsx           # 안내 페이지 (/)
├── lib/
│   └── mcp-server.ts      # 도구·리소스·프롬프트 등록
├── .mcp.json              # Claude Code MCP 서버 설정 (HTTP)
├── .cursor/mcp.json       # Cursor MCP 서버 설정 (HTTP)
├── .claude/settings.json  # Claude Code 프로젝트 설정
├── .env.example           # 서버용 Cloudflare 인증 정보 예시
├── CLAUDE.md              # Claude Code용 프로젝트 가이드
└── package.json
```

## 🧰 제공 기능

| 종류 | 이름 | 설명 |
|---|---|---|
| 도구 | `greet` | 이름과 언어(ko/en)를 받아 인사말 반환 |
| 도구 | `calc` | 두 숫자와 연산자(+, -, *, /)로 계산 |
| 도구 | `geocode` | 도시 이름/주소 → 위도·경도 (OpenStreetMap Nominatim) |
| 도구 | `get-weather` | 위도·경도 → 현재 날씨와 일별 예보 (Open-Meteo) |
| 도구 | `generate_image` | 텍스트 → 이미지 (Cloudflare Workers AI · FLUX.1 schnell) |
| 리소스 | `server://info` | 서버 정보·사용 통계 (목업 데이터) |
| 프롬프트 | `code_review` | `code`(필수), `language`(선택) → 정형화된 코드 리뷰 요청 |

## 🚀 로컬 실행

```bash
npm install
npm run dev        # http://localhost:3000/api/mcp
```

Node.js 22 이상이 필요합니다. 프로덕션 빌드는 `npm run build && npm run start`입니다.

MCP Inspector로 테스트:

```bash
npx @modelcontextprotocol/inspector@latest --server-url http://localhost:3000/api/mcp --transport http
```

## 🔑 이미지 생성 인증 (Cloudflare)

`generate_image`는 Cloudflare 인증 정보를 다음 순서로 찾습니다.

1. **요청 헤더** (클라이언트가 직접 전달): `x-cloudflare-account-id`, `x-cloudflare-api-token`
2. **서버 환경 변수**: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (로컬은 `.env`, Vercel은 프로젝트 환경 변수)

인증 정보 발급:

1. [Cloudflare 대시보드](https://dash.cloudflare.com/)에서 **Account ID**를 복사합니다.
2. **내 프로필 → API 토큰 → 토큰 생성**에서 **"Workers AI" 템플릿**으로 토큰을 만듭니다.

## 🔌 클라이언트 연결

### Claude Code

`.mcp.json`에 HTTP 서버가 등록되어 있습니다. `npm run dev`로 서버를 띄운 뒤 `/mcp`에서 연결을 확인하세요.

```json
{
    "mcpServers": {
        "typescript-mcp-server": {
            "type": "http",
            "url": "http://localhost:3000/api/mcp",
            "headers": {
                "x-cloudflare-account-id": "${CLOUDFLARE_ACCOUNT_ID:-}",
                "x-cloudflare-api-token": "${CLOUDFLARE_API_TOKEN:-}"
            }
        }
    }
}
```

헤더 값은 Claude Code를 실행한 셸의 환경 변수에서 채워집니다. 비어 있으면 서버의 `.env` 값을 씁니다. 실제 토큰을 이 파일에 직접 적지 마세요 (git에 커밋됩니다).

배포한 서버에 연결하려면 `url`을 `https://<your-app>.vercel.app/api/mcp`로 바꾸거나 CLI로 등록합니다:

```bash
claude mcp add --transport http tidy-mcp https://<your-app>.vercel.app/api/mcp --header "x-cloudflare-account-id: <ACCOUNT_ID>" --header "x-cloudflare-api-token: <API_TOKEN>"
```

### Cursor

`.cursor/mcp.json`에 같은 서버가 `url` + `headers` 형식으로 등록되어 있습니다 (`${env:VAR}`로 환경 변수 사용).

### stdio만 지원하는 클라이언트

```json
{ "command": "npx", "args": ["-y", "mcp-remote", "http://localhost:3000/api/mcp"] }
```

## ▲ Vercel 배포

1. 이 저장소를 Vercel에서 Import 합니다 (Framework: Next.js 자동 감지).
2. 서버에서 이미지 생성을 기본 제공하려면 **Settings → Environment Variables**에 `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`을 추가합니다. 클라이언트마다 헤더로 보낼 거라면 생략해도 됩니다.
3. 배포 후 엔드포인트는 `https://<your-app>.vercel.app/api/mcp`입니다.

> ⚠️ 서버 환경 변수를 설정하면 URL을 아는 누구나 그 계정으로 이미지를 생성할 수 있습니다. 공개 배포라면 헤더 방식만 쓰거나 인증(`withMcpAuth`)을 추가하세요.

## 🛠️ 개발 가이드

새 도구는 `lib/mcp-server.ts`의 `registerMcpServer()` 안에 등록합니다.

```typescript
server.registerTool(
    'my_tool',
    {
        description: '도구 설명',
        inputSchema: z.object({ text: z.string() })
    },
    async ({ text }, ctx) => {
        // ctx.http?.req 로 원본 HTTP 요청(헤더 등)에 접근할 수 있습니다.
        return { content: [{ type: 'text', text }] }
    }
)
```

## 🔗 참고 자료

- [Deploy MCP servers to Vercel](https://vercel.com/docs/mcp/deploy-mcp-servers-to-vercel)
- [mcp-handler](https://github.com/vercel-labs/mcp-handler)
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [Cloudflare Workers AI · FLUX.1 schnell](https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/)
