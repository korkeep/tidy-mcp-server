# CLAUDE.md

TypeScript MCP SDK(`@modelcontextprotocol/sdk`) + Zod 기반 MCP 서버 보일러플레이트입니다.

## 명령어

- `npm install` — 의존성 설치
- `npm run build` — `src/` → `build/` 컴파일 (`tsc`)
- `node build/index.js` — stdio 모드로 서버 실행

## 구조

- `src/index.ts` — 서버 진입점. `McpServer` 생성, `server.registerTool()`로 도구 등록, `StdioServerTransport`로 연결
  - 등록된 도구: `greet`(인사), `calc`(사칙연산), `geocode`(Nominatim으로 주소→좌표), `get-weather`(Open-Meteo로 좌표→현재 날씨/예보), `generate_image`(Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell` REST API → 이미지 반환 + `generated/`에 JPEG 저장)
  - 등록된 리소스: `server://info`(서버 정보 목업 데이터, `server.registerResource()`로 등록 — `MOCK_SERVER_INFO` 상수 수정)
  - 등록된 프롬프트: `code_review`(인자 `code`, 선택 `language` → 정형화된 코드 리뷰 요청 메시지, `server.registerPrompt()`로 등록. `argsSchema`는 `z.object` 아닌 raw shape, 인자는 문자열만 가능)
  - 시작 시 `process.loadEnvFile()`로 프로젝트 루트 `.env`를 읽음 (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, 형식은 `.env.example`). `.env`는 커밋 금지
  - 외부 API는 Node 내장 `fetch` 사용, Cloudflare 외에는 API 키 불필요. Nominatim은 `User-Agent` 헤더 필수, 초당 1회 이하 요청
- `build/` — 컴파일 결과물 (git 무시)
- `.mcp.json` — Claude Code용 프로젝트 MCP 서버 설정 (`build/index.js` 실행)
- `.cursor/mcp.json` — Cursor용 MCP 서버 설정

## 규칙

- 서버는 stdio로 통신하므로 **stdout에 로그를 쓰지 말 것** (`console.log` 금지 → `console.error` 사용). stdout은 JSON-RPC 메시지 전용입니다.
- 도구 입력/출력 스키마는 Zod로 정의합니다.
- ES 모듈(`"type": "module"`, `module: Node16`)이므로 상대 import에는 `.js` 확장자를 붙입니다.
- `src/` 수정 후에는 `npm run build`를 다시 실행해야 Claude Code에 반영됩니다 (필요 시 `/mcp`에서 서버 재연결).
