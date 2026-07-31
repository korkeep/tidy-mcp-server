import { createMcpHandler } from 'mcp-handler'
import { registerMcpServer } from '@/lib/mcp-server'

// Streamable HTTP 엔드포인트: /api/mcp
const handler = createMcpHandler(registerMcpServer, {
    serverInfo: { name: 'typescript-mcp-server', version: '1.0.0' }
})

// 이미지 생성이 오래 걸릴 수 있어 함수 최대 실행 시간을 60초로 둡니다.
export const maxDuration = 60

export { handler as GET, handler as POST }
