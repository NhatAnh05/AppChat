/**
 * API #2 LOGIN response reader.
 *
 * The request envelope stays exactly as documented by chat_API.xlsx. Some
 * deployments return the response at the top level, while others wrap the
 * same event in the outer `data` property. Accept both without changing the
 * request protocol or treating unrelated events as a successful login.
 */
export interface LoginResponse {
    event: 'LOGIN';
    status?: 'success' | 'error';
    data?: Record<string, unknown>;
    mes?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readLoginResponse(raw: string): LoginResponse | null {
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return null; }
    if (!isRecord(value)) return null;

    const outer = value;
    const nested = isRecord(outer.data) ? outer.data : null;
    const packet = typeof outer.event === 'string' ? outer : nested ?? outer;
    if (packet.event !== 'LOGIN') return null;

    const status = packet.status ?? outer.status;
    const data = isRecord(packet.data) ? packet.data : undefined;
    const mes = typeof packet.mes === 'string'
        ? packet.mes
        : typeof outer.mes === 'string' ? outer.mes : undefined;

    return {
        event: 'LOGIN',
        status: status === 'success' || status === 'error' ? status : undefined,
        data,
        mes,
    };
}
