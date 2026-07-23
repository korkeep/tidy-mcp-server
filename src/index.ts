import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

// Create server instance
const server = new McpServer({
    name: 'typescript-mcp-server',
    version: '1.0.0'
})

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
        tools: ['greet', 'calc', 'geocode', 'get-weather'],
        resources: ['server://info']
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
        '@modelcontextprotocol/sdk': '^1.25.3',
        zod: '^4.3.6'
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

server
    .connect(new StdioServerTransport())
    .catch(console.error)
    .then(() => {
        console.error('MCP server started')
    })
