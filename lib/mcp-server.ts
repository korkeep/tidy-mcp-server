import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

// MCP 서버에 도구·리소스·프롬프트를 등록합니다. app/api/mcp/route.ts에서 사용합니다.

const IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell'

// 클라이언트가 Cloudflare 인증 정보를 보낼 때 쓰는 커스텀 헤더
export const CF_ACCOUNT_HEADER = 'x-cloudflare-account-id'
export const CF_TOKEN_HEADER = 'x-cloudflare-api-token'

// 요청 헤더를 우선 사용하고, 없으면 서버 환경 변수로 대체합니다.
function getCloudflareCredentials(req?: Request) {
    const header = (name: string) => req?.headers.get(name)?.trim() || undefined
    return {
        accountId:
            header(CF_ACCOUNT_HEADER) ?? process.env.CLOUDFLARE_ACCOUNT_ID?.trim(),
        apiToken: header(CF_TOKEN_HEADER) ?? process.env.CLOUDFLARE_API_TOKEN?.trim()
    }
}

export function registerMcpServer(server: McpServer) {
    server.registerTool(
        'greet',
        {
            description: '이름과 언어를 입력하면 인사말을 반환합니다.',
            inputSchema: z.object({
                name: z.string().describe('인사할 사람의 이름'),
                language: z
                    .enum(['ko', 'en'])
                    .optional()
                    .default('en')
                    .describe('인사 언어 (기본값: en)')
            }),
            outputSchema: z.object({
                content: z
                    .array(
                        z.object({
                            type: z.literal('text'),
                            text: z.string().describe('인사말')
                        })
                    )
                    .describe('인사말')
            })
        },
        async ({ name, language }) => {
            const greeting =
                language === 'ko'
                    ? `안녕하세요, ${name}님!`
                    : `Hey there, ${name}! 👋 Nice to meet you!`

            return {
                content: [
                    {
                        type: 'text' as const,
                        text: greeting
                    }
                ],
                structuredContent: {
                    content: [
                        {
                            type: 'text' as const,
                            text: greeting
                        }
                    ]
                }
            }
        }
    )

    server.registerTool(
        'calc',
        {
            description:
                '두 개의 숫자와 연산자(+, -, *, /)를 입력하면 계산 결과를 반환합니다.',
            inputSchema: z.object({
                a: z.number().describe('첫 번째 숫자'),
                operator: z
                    .enum(['+', '-', '*', '/'])
                    .describe('연산자 (+, -, *, /)'),
                b: z.number().describe('두 번째 숫자')
            }),
            outputSchema: z.object({
                expression: z.string().describe('계산식'),
                result: z.number().describe('계산 결과')
            })
        },
        async ({ a, operator, b }) => {
            let result: number
            switch (operator) {
                case '+':
                    result = a + b
                    break
                case '-':
                    result = a - b
                    break
                case '*':
                    result = a * b
                    break
                case '/':
                    if (b === 0) {
                        return {
                            content: [
                                {
                                    type: 'text' as const,
                                    text: '0으로 나눌 수 없습니다.'
                                }
                            ],
                            isError: true
                        }
                    }
                    result = a / b
                    break
            }

            const expression = `${a} ${operator} ${b}`
            return {
                content: [
                    {
                        type: 'text' as const,
                        text: `${expression} = ${result}`
                    }
                ],
                structuredContent: { expression, result }
            }
        }
    )

    // ---------- 날씨 관련 도구 ----------

    // Nominatim 사용 정책상 앱을 식별하는 User-Agent가 필요합니다.
    const USER_AGENT = 'typescript-mcp-server/1.0.0'

    function errorResult(message: string) {
        return {
            content: [{ type: 'text' as const, text: message }],
            isError: true
        }
    }

    // WMO 날씨 코드 → 한국어 설명 (https://open-meteo.com/en/docs)
    const WEATHER_CODES: Record<number, string> = {
        0: '맑음',
        1: '대체로 맑음',
        2: '구름 조금',
        3: '흐림',
        45: '안개',
        48: '서리 안개',
        51: '약한 이슬비',
        53: '이슬비',
        55: '강한 이슬비',
        56: '약한 어는 이슬비',
        57: '강한 어는 이슬비',
        61: '약한 비',
        63: '비',
        65: '강한 비',
        66: '약한 어는 비',
        67: '강한 어는 비',
        71: '약한 눈',
        73: '눈',
        75: '강한 눈',
        77: '싸락눈',
        80: '약한 소나기',
        81: '소나기',
        82: '강한 소나기',
        85: '약한 눈 소나기',
        86: '강한 눈 소나기',
        95: '뇌우',
        96: '약한 우박을 동반한 뇌우',
        97: '강한 뇌우',
        99: '강한 우박을 동반한 뇌우'
    }

    const describeWeather = (code: number) =>
        WEATHER_CODES[code] ?? `알 수 없음 (코드 ${code})`

    server.registerTool(
        'geocode',
        {
            description:
                '도시 이름이나 주소를 입력받아 위도와 경도 좌표를 반환합니다. OpenStreetMap(Nominatim) API를 사용합니다. get-weather 도구를 쓰기 전에 이 도구로 좌표를 먼저 구하세요.',
            inputSchema: z.object({
                query: z
                    .string()
                    .min(1)
                    .describe('검색할 도시 이름 또는 주소 (예: "서울", "Eiffel Tower")'),
                limit: z
                    .number()
                    .int()
                    .min(1)
                    .max(10)
                    .optional()
                    .default(1)
                    .describe('반환할 최대 결과 수 (기본값: 1)')
            }),
            outputSchema: z.object({
                results: z
                    .array(
                        z.object({
                            name: z.string().describe('전체 주소'),
                            latitude: z.number().describe('위도'),
                            longitude: z.number().describe('경도'),
                            type: z.string().describe('장소 유형')
                        })
                    )
                    .describe('검색 결과 목록')
            })
        },
        async ({ query, limit }) => {
            const url = new URL('https://nominatim.openstreetmap.org/search')
            url.searchParams.set('q', query)
            url.searchParams.set('format', 'jsonv2')
            url.searchParams.set('limit', String(limit))

            let data: Array<{
                display_name: string
                lat: string
                lon: string
                type: string
            }>
            try {
                const res = await fetch(url, {
                    headers: {
                        'User-Agent': USER_AGENT,
                        'Accept-Language': 'ko,en'
                    }
                })
                if (!res.ok) {
                    return errorResult(
                        `지오코딩 API 요청 실패: HTTP ${res.status} ${res.statusText}`
                    )
                }
                data = await res.json()
            } catch (error) {
                return errorResult(
                    `지오코딩 API 호출 중 오류가 발생했습니다: ${(error as Error).message}`
                )
            }

            if (data.length === 0) {
                return errorResult(`"${query}"에 해당하는 위치를 찾을 수 없습니다.`)
            }

            const results = data.map(place => ({
                name: place.display_name,
                latitude: Number(place.lat),
                longitude: Number(place.lon),
                type: place.type
            }))

            const text = results
                .map(
                    (r, i) =>
                        `${i + 1}. ${r.name}\n   위도: ${r.latitude}, 경도: ${r.longitude}`
                )
                .join('\n')

            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { results }
            }
        }
    )

    server.registerTool(
        'get-weather',
        {
            description:
                '위도와 경도 좌표를 입력받아 해당 위치의 현재 날씨와 일별 예보를 반환합니다. Open-Meteo API를 사용합니다. 좌표는 geocode 도구로 먼저 구하세요.',
            inputSchema: z.object({
                latitude: z.number().min(-90).max(90).describe('위도'),
                longitude: z.number().min(-180).max(180).describe('경도'),
                forecast_days: z
                    .number()
                    .int()
                    .min(1)
                    .max(16)
                    .optional()
                    .default(3)
                    .describe('예보 일수 (1~16, 기본값: 3)')
            }),
            outputSchema: z.object({
                timezone: z.string().describe('현지 시간대'),
                current: z
                    .object({
                        time: z.string(),
                        temperature: z.number().describe('기온 (°C)'),
                        apparent_temperature: z.number().describe('체감 기온 (°C)'),
                        humidity: z.number().describe('상대 습도 (%)'),
                        precipitation: z.number().describe('강수량 (mm)'),
                        wind_speed: z.number().describe('풍속 (km/h)'),
                        weather: z.string().describe('날씨 상태')
                    })
                    .describe('현재 날씨'),
                daily: z
                    .array(
                        z.object({
                            date: z.string(),
                            weather: z.string().describe('날씨 상태'),
                            temperature_max: z.number().describe('최고 기온 (°C)'),
                            temperature_min: z.number().describe('최저 기온 (°C)'),
                            precipitation_probability: z
                                .number()
                                .nullable()
                                .describe('최대 강수 확률 (%)')
                        })
                    )
                    .describe('일별 예보')
            })
        },
        async ({ latitude, longitude, forecast_days }) => {
            const url = new URL('https://api.open-meteo.com/v1/forecast')
            url.searchParams.set('latitude', String(latitude))
            url.searchParams.set('longitude', String(longitude))
            url.searchParams.set(
                'current',
                'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,weather_code'
            )
            url.searchParams.set(
                'daily',
                'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
            )
            url.searchParams.set('timezone', 'auto')
            url.searchParams.set('forecast_days', String(forecast_days))

            let data: any
            try {
                const res = await fetch(url, {
                    headers: { 'User-Agent': USER_AGENT }
                })
                if (!res.ok) {
                    return errorResult(
                        `날씨 API 요청 실패: HTTP ${res.status} ${await res.text()}`
                    )
                }
                data = await res.json()
            } catch (error) {
                return errorResult(
                    `날씨 API 호출 중 오류가 발생했습니다: ${(error as Error).message}`
                )
            }

            const c = data.current
            const current = {
                time: c.time as string,
                temperature: c.temperature_2m as number,
                apparent_temperature: c.apparent_temperature as number,
                humidity: c.relative_humidity_2m as number,
                precipitation: c.precipitation as number,
                wind_speed: c.wind_speed_10m as number,
                weather: describeWeather(c.weather_code)
            }

            const d = data.daily
            const daily = (d.time as string[]).map((date, i) => ({
                date,
                weather: describeWeather(d.weather_code[i]),
                temperature_max: d.temperature_2m_max[i] as number,
                temperature_min: d.temperature_2m_min[i] as number,
                precipitation_probability:
                    (d.precipitation_probability_max[i] as number | null) ?? null
            }))

            const text = [
                `📍 위치: ${latitude}, ${longitude} (${data.timezone})`,
                '',
                `[현재 날씨] ${current.time}`,
                `${current.weather}, ${current.temperature}°C (체감 ${current.apparent_temperature}°C)`,
                `습도 ${current.humidity}% · 풍속 ${current.wind_speed}km/h · 강수량 ${current.precipitation}mm`,
                '',
                `[${forecast_days}일 예보]`,
                ...daily.map(
                    day =>
                        `${day.date}: ${day.weather}, ${day.temperature_min}~${day.temperature_max}°C` +
                        (day.precipitation_probability !== null
                            ? `, 강수 확률 ${day.precipitation_probability}%`
                            : '')
                )
            ].join('\n')

            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { timezone: data.timezone, current, daily }
            }
        }
    )

    // ---------- 이미지 생성 도구 ----------

    server.registerTool(
        'generate_image',
        {
            description:
                '텍스트 프롬프트로 이미지를 생성합니다. Cloudflare Workers AI의 FLUX.1 schnell 모델을 사용합니다. 영어 프롬프트가 더 좋은 결과를 냅니다.',
            inputSchema: z.object({
                prompt: z
                    .string()
                    .min(1)
                    .max(2048)
                    .describe('생성할 이미지에 대한 설명 (1~2048자, 영어 권장)'),
                steps: z
                    .number()
                    .int()
                    .min(1)
                    .max(8)
                    .optional()
                    .default(4)
                    .describe('디퓨전 스텝 수 (1~8, 기본값: 4). 높을수록 품질↑ 속도↓')
            }),
            outputSchema: z.object({
                prompt: z.string().describe('사용한 프롬프트'),
                steps: z.number().describe('사용한 스텝 수'),
                mimeType: z.string().describe('이미지 MIME 타입')
            })
        },
        async ({ prompt, steps }, ctx) => {
            const { accountId, apiToken } = getCloudflareCredentials(ctx.http?.req)
            if (!accountId || !apiToken) {
                return errorResult(
                    `Cloudflare 인증 정보가 없습니다. MCP 클라이언트 설정에서 ${CF_ACCOUNT_HEADER}, ${CF_TOKEN_HEADER} 헤더를 보내거나, 서버 환경 변수 CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN을 설정하세요.`
                )
            }

            const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${IMAGE_MODEL}`

            let body: {
                success?: boolean
                result?: { image?: string }
                errors?: Array<{ code?: number; message?: string }>
            }
            try {
                const res = await fetch(url, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${apiToken}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ prompt, steps }),
                    signal: AbortSignal.timeout(60_000)
                })

                if (res.status === 401 || res.status === 403) {
                    return errorResult(
                        `Cloudflare 인증에 실패했습니다 (HTTP ${res.status}). API 토큰이 올바른지, "Workers AI" 권한이 있는지, Account ID가 맞는지 확인하세요.`
                    )
                }

                body = await res.json().catch(() => ({}))
                if (!res.ok || !body.success || !body.result?.image) {
                    const detail =
                        body.errors
                            ?.map(e => e.message)
                            .filter(Boolean)
                            .join('; ') || '응답에 이미지가 없습니다'
                    return errorResult(
                        `이미지 생성에 실패했습니다 (HTTP ${res.status}): ${detail}`
                    )
                }
            } catch (error) {
                const err = error as Error
                const reason =
                    err.name === 'TimeoutError'
                        ? '60초 안에 응답이 오지 않았습니다'
                        : err.message
                return errorResult(`Cloudflare API 호출 중 오류가 발생했습니다: ${reason}`)
            }

            const mimeType = 'image/jpeg'
            return {
                content: [
                    { type: 'image' as const, data: body.result.image, mimeType },
                    {
                        type: 'text' as const,
                        text: `이미지를 생성했습니다.\n프롬프트: ${prompt}\n스텝: ${steps}`
                    }
                ],
                structuredContent: { prompt, steps, mimeType }
            }
        }
    )

    // ---------- 리소스 ----------

    // 서버 정보 목업 데이터 (실제 값이 아닌 예시 데이터입니다)
    const MOCK_SERVER_INFO = {
        server: {
            name: 'typescript-mcp-server',
            version: '1.0.0',
            description: 'TypeScript MCP SDK 기반 예제 MCP 서버',
            environment: 'development',
            region: 'ap-northeast-2',
            maintainer: 'MCP Team'
        },
        capabilities: {
            tools: ['greet', 'calc', 'geocode', 'get-weather', 'generate_image'],
            resources: ['server://info'],
            prompts: ['code_review']
        },
        stats: {
            totalRequests: 1284,
            successRate: 0.987,
            averageResponseMs: 142,
            toolUsage: {
                greet: 312,
                calc: 457,
                geocode: 268,
                'get-weather': 247
            }
        },
        dependencies: {
            next: '^16.4.6',
            'mcp-handler': '^2.4.0',
            '@modelcontextprotocol/server': '^2.4.0',
            zod: '^4.6.7'
        }
    }

    server.registerResource(
        'server-info',
        'server://info',
        {
            title: '서버 정보',
            description:
                '이 MCP 서버의 정보, 제공 기능, 사용 통계(목업 데이터)를 반환합니다.',
            mimeType: 'application/json'
        },
        async uri => {
            const data = {
                ...MOCK_SERVER_INFO,
                status: {
                    health: 'healthy',
                    uptimeSeconds: Math.round(process.uptime()),
                    nodeVersion: process.version,
                    timestamp: new Date().toISOString()
                }
            }

            return {
                contents: [
                    {
                        uri: uri.href,
                        mimeType: 'application/json',
                        text: JSON.stringify(data, null, 2)
                    }
                ]
            }
        }
    )

    // ---------- 프롬프트 ----------

    // 코드에 포함된 백틱보다 긴 펜스를 만들어 코드 블록이 깨지지 않게 합니다.
    function codeFence(code: string): string {
        const longestRun = Math.max(
            0,
            ...(code.match(/`+/g) ?? []).map(run => run.length)
        )
        return '`'.repeat(Math.max(3, longestRun + 1))
    }

    server.registerPrompt(
        'code_review',
        {
            title: '코드 리뷰',
            description:
                '코드를 입력받아 정형화된 형식(요약, 심각도별 이슈, 항목별 평가, 개선 코드, 총평)으로 리뷰하는 프롬프트를 반환합니다.',
            argsSchema: z.object({
                code: z.string().min(1).describe('리뷰할 코드'),
                language: z
                    .string()
                    .optional()
                    .describe('코드 언어 (예: typescript, python). 생략 시 자동 판단')
            })
        },
        ({ code, language }) => {
            const fence = codeFence(code)
            const lang = language?.trim() ?? ''

            const text = `당신은 경험 많은 시니어 소프트웨어 엔지니어입니다. 아래 ${lang ? `${lang} ` : ''}코드를 리뷰하고, **반드시 아래 형식 그대로** 한국어로 답변하세요.

    ## 리뷰 대상 코드

    ${fence}${lang}
    ${code}
    ${fence}

    ## 리뷰 기준

    다음 6가지 관점에서 검토하세요.

    1. **정확성**: 버그, 논리 오류, 엣지 케이스(빈 값, null/undefined, 경계값) 처리
    2. **보안**: 입력 검증, 인젝션, 민감 정보 노출, 안전하지 않은 API 사용
    3. **성능**: 불필요한 연산·반복, 비효율적인 자료구조, 메모리 누수
    4. **가독성**: 네이밍, 함수 길이, 주석, 일관된 스타일
    5. **유지보수성**: 중복 코드, 결합도, 단일 책임 원칙, 확장 용이성
    6. **에러 처리 & 테스트 용이성**: 예외 처리, 실패 시 동작, 테스트하기 쉬운 구조

    ## 응답 형식

    ### 1. 요약
    코드의 목적과 전반적인 품질을 2~3문장으로 요약합니다.

    ### 2. 발견된 이슈
    심각도 순으로 정렬한 표로 작성합니다. 이슈가 없으면 "발견된 이슈 없음"이라고 적습니다.

    | # | 심각도 | 관점 | 위치 | 문제 | 개선 방법 |
    |---|---|---|---|---|---|

    심각도 기준:
    - 🔴 **Critical**: 버그, 보안 취약점, 데이터 손실 등 반드시 수정해야 하는 문제
    - 🟠 **Major**: 성능 저하, 잘못된 설계 등 수정을 강력히 권장하는 문제
    - 🟡 **Minor**: 가독성, 스타일 등 개선하면 좋은 문제
    - 💡 **Suggestion**: 선택적인 개선 제안

    ### 3. 항목별 평가
    각 관점을 1~5점으로 평가하고 한 줄 근거를 적습니다.

    | 관점 | 점수 | 근거 |
    |---|---|---|
    | 정확성 | /5 | |
    | 보안 | /5 | |
    | 성능 | /5 | |
    | 가독성 | /5 | |
    | 유지보수성 | /5 | |
    | 에러 처리 & 테스트 용이성 | /5 | |

    ### 4. 개선된 코드
    Critical·Major 이슈를 반영한 수정 코드를 제시하고, 변경한 부분에 주석으로 이유를 적습니다. 수정할 부분이 없으면 생략합니다.

    ### 5. 잘한 점
    유지할 가치가 있는 좋은 부분을 1~3개 적습니다.

    ### 6. 총평
    - **종합 점수**: N / 5
    - **머지 판단**: ✅ 승인 / ⚠️ 수정 후 승인 / ❌ 재작업 필요 중 하나
    - **우선 조치 사항**: 가장 먼저 고쳐야 할 것 1~3개

    ## 규칙
    - 추측이 아닌 코드에 근거해서만 지적하고, 위치(함수명 또는 줄)를 명시하세요.
    - 코드에 없는 맥락이 필요하면 가정을 명시하세요.
    - 사소한 스타일 지적보다 실제 영향이 큰 문제를 우선하세요.`

            return {
                description: '정형화된 코드 리뷰 요청',
                messages: [
                    {
                        role: 'user' as const,
                        content: { type: 'text' as const, text }
                    }
                ]
            }
        }
    )
}
