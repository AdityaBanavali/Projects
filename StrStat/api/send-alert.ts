declare const process: {
  env: Record<string, string | undefined>;
};

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

interface AlertPayload {
  anomalyScore?: number;
  dominantFreqHz?: number;
  peakMagnitude?: number;
  interStoryDriftMm?: number;
  driftRatio?: number;
  driftStatus?: string;
  pgaG?: number;
  mmi?: string;
  timestamp?: number | string;
  source?: string;
}

const ALERT_RECIPIENT = 'aditya.banavali04@gmail.com';
const DEFAULT_SENDER = 'AEGIS-SHM <onboarding@resend.dev>';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTimestamp(raw?: number | string): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw).toISOString();
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? raw : new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

function formatNum(value: unknown, decimals: number, fallback = 'N/A'): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toFixed(decimals)
    : fallback;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      ok: false,
      error: 'RESEND_API_KEY is not configured in server environment variables.'
    });
  }

  let body: AlertPayload = {};
  try {
    if (typeof req.body === 'string') {
      body = req.body.trim() ? (JSON.parse(req.body) as AlertPayload) : {};
    } else if (req.body && typeof req.body === 'object') {
      body = req.body as AlertPayload;
    }
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
  }

  const anomalyScore = formatNum(body.anomalyScore, 3);
  const dominantFreqHz = formatNum(body.dominantFreqHz, 2);
  const peakMagnitude = formatNum(body.peakMagnitude, 3);
  const driftMm = formatNum(body.interStoryDriftMm, 2);
  const driftRatioPct =
    typeof body.driftRatio === 'number' && Number.isFinite(body.driftRatio)
      ? `${(body.driftRatio * 100).toFixed(3)}% (${body.driftRatio.toFixed(5)})`
      : 'N/A';
  const driftStatus = escapeHtml(body.driftStatus || 'CRITICAL SEISMIC BREACH');
  const pgaG = formatNum(body.pgaG, 4);
  const mmi = escapeHtml(body.mmi || 'N/A');
  const isoTimestamp = escapeHtml(formatTimestamp(body.timestamp));
  const source = escapeHtml(body.source || 'LIVE');

  const sender = process.env.RESEND_FROM_EMAIL || DEFAULT_SENDER;
  const subject = `[AEGIS-SHM] CRITICAL SEISMIC THRESHOLD BREACH (Score: ${anomalyScore})`;

  const text = [
    'AEGIS-SHM // CRITICAL SEISMIC THRESHOLD BREACH',
    '================================================',
    `Timestamp (UTC):     ${isoTimestamp}`,
    `Telemetry Source:    ${source}`,
    `Anomaly Score:       ${anomalyScore} / 1.000`,
    `Dominant Frequency:  ${dominantFreqHz} Hz`,
    `Peak Magnitude:      ${peakMagnitude}`,
    `Inter-Story Drift:   ${driftMm} mm | Ratio: ${driftRatioPct}`,
    `Drift Evaluation:    ${driftStatus}`,
    `Peak Ground Accel:   ${pgaG} g (MMI: ${mmi})`,
    '',
    'Automated alert triggered by AEGIS-SHM structural health monitoring.'
  ].join('\n');

  const html = `
    <div style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; background:#090A0F; color:#E2E8F0; padding:24px; border:1px solid #EF4444; border-radius:6px; max-width:600px;">
      <div style="border-bottom:1px solid #1F2430; padding-bottom:12px; margin-bottom:16px;">
        <span style="display:inline-block; background:#EF4444; color:#FFFFFF; font-size:11px; font-weight:700; padding:3px 8px; border-radius:3px; letter-spacing:0.08em;">
          CRITICAL SEISMIC THRESHOLD BREACH
        </span>
        <h2 style="margin:10px 0 4px; font-size:16px; color:#F8FAFC;">AEGIS-SHM // Automated Seismic Alert</h2>
        <p style="margin:0; font-size:12px; color:#94A3B8;">Source: ${source} &bull; Timestamp: ${isoTimestamp}</p>
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <tr>
          <td style="padding:8px 0; color:#94A3B8; border-bottom:1px solid #1F2430;">Anomaly Score</td>
          <td style="padding:8px 0; color:#F87171; font-weight:700; text-align:right; border-bottom:1px solid #1F2430;">${anomalyScore} / 1.000</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#94A3B8; border-bottom:1px solid #1F2430;">Dominant Frequency</td>
          <td style="padding:8px 0; color:#F8FAFC; font-weight:600; text-align:right; border-bottom:1px solid #1F2430;">${dominantFreqHz} Hz</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#94A3B8; border-bottom:1px solid #1F2430;">Peak Magnitude</td>
          <td style="padding:8px 0; color:#F8FAFC; font-weight:600; text-align:right; border-bottom:1px solid #1F2430;">${peakMagnitude}</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#94A3B8; border-bottom:1px solid #1F2430;">Inter-Story Drift</td>
          <td style="padding:8px 0; color:#FBBF24; font-weight:600; text-align:right; border-bottom:1px solid #1F2430;">${driftMm} mm (${driftRatioPct})</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#94A3B8; border-bottom:1px solid #1F2430;">Drift Compliance</td>
          <td style="padding:8px 0; color:#F8FAFC; text-align:right; border-bottom:1px solid #1F2430;">${driftStatus}</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#94A3B8;">PGA / MMI</td>
          <td style="padding:8px 0; color:#38BDF8; text-align:right;">${pgaG} g (MMI ${mmi})</td>
        </tr>
      </table>
      <p style="margin:16px 0 0; font-size:11px; color:#64748B;">
        Automated incident alert dispatched by AEGIS-SHM Edge Telemetry Dashboard.
      </p>
    </div>
  `;

  try {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: sender,
        to: [ALERT_RECIPIENT],
        subject,
        html,
        text
      })
    });

    const data = (await resendRes.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      error?: unknown;
    };

    if (!resendRes.ok) {
      return res.status(resendRes.status || 502).json({
        ok: false,
        error: data.message || data.error || 'Failed to send alert email via Resend.'
      });
    }

    return res.status(200).json({ ok: true, id: data.id ?? null });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected network error calling Resend.';
    return res.status(502).json({ ok: false, error: message });
  }
}
