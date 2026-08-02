# CLAUDE.md

Next.js(App Router) + `mcp-handler` v2 + `@modelcontextprotocol/server` v2 + Zod 4 기반 MCP 서버입니다. Streamable HTTP로 동작하며 Vercel 배포를 전제로 합니다.

## 명령어

- `npm install` — 의존성 설치
- `npm run dev` — 개발 서버 (`http://localhost:3000/api/mcp`)
- `npm run build` / `npm run start` — 프로덕션 빌드·실행

## 구조

- `app/api/mcp/route.ts` — `createMcpHandler(registerMcpServer)`로 만든 핸들러를 GET/POST로 export. `maxDuration = 60`
- `lib/mcp-server.ts` — `registerMcpServer(server)` 안에서 모든 도구·리소스·프롬프트 등록
  - 도구: `greet`, `calc`, `geocode`(Nominatim), `get-weather`(Open-Meteo), `generate_image`(Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell` REST API, 이미지 콘텐츠만 반환)
  - 리소스: `server://info`(`MOCK_SERVER_INFO` 목업 데이터)
  - 프롬프트: `code_review`(`code`, 선택 `language`)
- `generate_image` 인증: 요청 헤더 `x-cloudflare-account-id` / `x-cloudflare-api-token` 우선, 없으면 환경 변수 `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` (로컬은 Next.js가 `.env` 자동 로드)
- `.mcp.json` / `.cursor/mcp.json` — `http://localhost:3000/api/mcp` HTTP 서버 + 헤더를 환경 변수로 채움

## 규칙

- 등록 API는 `server.registerTool/registerResource/registerPrompt`만 사용 (v2에서 `server.tool()` 등은 제거됨)
- 스키마는 Zod로 정의하고 `inputSchema`, `outputSchema`, 프롬프트 `argsSchema` 모두 `z.object({...})`로 감쌉니다
- 원본 HTTP 요청은 도구 콜백의 두 번째 인자 `ctx.http?.req`로 접근합니다
- Vercel은 파일 시스템이 읽기 전용이므로 파일 저장에 의존하지 않습니다
- `.env`나 실제 토큰은 커밋하지 않습니다. 설정 파일의 헤더 값은 환경 변수 참조로만 적습니다
- 이미지 생성은 Cloudflare를 사용합니다. 요청에 Hugging Face(`HF_TOKEN`, `x-hf-token`)가 언급되면 Cloudflare 키로 대응시킵니다
