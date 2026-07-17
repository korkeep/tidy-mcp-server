# CLAUDE.md

TypeScript MCP SDK(`@modelcontextprotocol/sdk`) + Zod 기반 MCP 서버 보일러플레이트입니다.

## 명령어

- `npm install` — 의존성 설치
- `npm run build` — `src/` → `build/` 컴파일 (`tsc`)
- `node build/index.js` — stdio 모드로 서버 실행

## 구조

- `src/index.ts` — 서버 진입점. `McpServer` 생성, `server.registerTool()`로 도구 등록, `StdioServerTransport`로 연결
- `build/` — 컴파일 결과물 (git 무시)
- `.mcp.json` — Claude Code용 프로젝트 MCP 서버 설정 (`build/index.js` 실행)
- `.cursor/mcp.json` — Cursor용 MCP 서버 설정

## 규칙

- 서버는 stdio로 통신하므로 **stdout에 로그를 쓰지 말 것** (`console.log` 금지 → `console.error` 사용). stdout은 JSON-RPC 메시지 전용입니다.
- 도구 입력/출력 스키마는 Zod로 정의합니다.
- ES 모듈(`"type": "module"`, `module: Node16`)이므로 상대 import에는 `.js` 확장자를 붙입니다.
- `src/` 수정 후에는 `npm run build`를 다시 실행해야 Claude Code에 반영됩니다 (필요 시 `/mcp`에서 서버 재연결).
