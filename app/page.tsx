export default function Home() {
    return (
        <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32, lineHeight: 1.6 }}>
            <h1>typescript-mcp-server</h1>
            <p>
                MCP 엔드포인트: <code>/api/mcp</code> (Streamable HTTP)
            </p>
            <p>
                도구: greet, calc, geocode, get-weather, generate_image · 리소스: server://info ·
                프롬프트: code_review
            </p>
        </main>
    )
}
