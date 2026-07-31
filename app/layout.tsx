import type { ReactNode } from 'react'

export const metadata = {
    title: 'typescript-mcp-server',
    description: 'Next.js + mcp-handler 기반 MCP 서버'
}

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="ko">
            <body>{children}</body>
        </html>
    )
}
