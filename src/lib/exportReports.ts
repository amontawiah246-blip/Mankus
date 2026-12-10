import type {
  CareLogEntry,
  DiagnosticRecord,
  FarmSite,
  PlantSpecimen,
  SensorReading,
} from '../types/horticulture';

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

export function exportSpecimensCSV(farm: FarmSite, specimens: PlantSpecimen[]) {
  const headers = [
    'Farm',
    'Zone',
    'Common Name',
    'Botanical Name',
    'Family',
    'Classification',
    'Quantity',
    'Sunlight',
    'Water Needs',
    'Soil pH',
    'Health Status',
    'QR Lot ID',
  ];
  const rows = specimens.map((s) =>
    [
      farm.name,
      s.zoneName,
      s.commonName,
      s.botanicalName,
      s.family,
      s.classification,
      s.quantity,
      s.sunlight,
      s.waterNeeds,
      s.soilPhRange,
      s.healthStatus,
      s.qrCodeId,
    ]
      .map(csvCell)
      .join(',')
  );
  downloadBlob([headers.join(','), ...rows].join('\n'), `mumku-${farm.name.toLowerCase().replace(/\s+/g, '-')}-inventory.csv`, 'text/csv;charset=utf-8;');
}

export function exportTelemetryCSV(farm: FarmSite, readings: SensorReading[]) {
  const headers = [
    'Timestamp',
    'Zone',
    'Device ID',
    'Source',
    'Soil Moisture (%)',
    'Soil Temp (C)',
    'Air Temp (C)',
    'Humidity (%)',
    'VPD (kPa)',
    'PAR (umol/m2/s)',
    'EC (mS/cm)',
    'Soil pH',
    'Alerts',
  ];
  const rows = readings.map((r) =>
    [
      r.timestamp,
      r.zoneId,
      r.deviceId,
      r.source,
      r.soilMoisturePct,
      r.soilTempC,
      r.airTempC,
      r.humidityPct,
      r.vpdKpa,
      r.lightPar,
      r.ecMsCm,
      r.soilPh,
      r.alerts.join(' | '),
    ]
      .map(csvCell)
      .join(',')
  );
  downloadBlob([headers.join(','), ...rows].join('\n'), `mumku-${farm.name.toLowerCase().replace(/\s+/g, '-')}-telemetry.csv`, 'text/csv;charset=utf-8;');
}

export function exportFullReportJSON(payload: {
  farm: FarmSite;
  specimens: PlantSpecimen[];
  careLogs: CareLogEntry[];
  diagnostics: DiagnosticRecord[];
  telemetry: SensorReading[];
}) {
  downloadBlob(
    JSON.stringify({ exportedAt: new Date().toISOString(), ...payload }, null, 2),
    `mumku-audit-${payload.farm.name.toLowerCase().replace(/\s+/g, '-')}.json`,
    'application/json'
  );
}

export function exportPrintableAuditHTML(payload: {
  farm: FarmSite;
  specimens: PlantSpecimen[];
  careLogs: CareLogEntry[];
  diagnostics: DiagnosticRecord[];
  telemetry: SensorReading[];
}) {
  const latest = payload.telemetry[payload.telemetry.length - 1];
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Mumku Horticultural Audit — ${payload.farm.name}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 960px; margin: 32px auto; padding: 0 24px; line-height: 1.5; }
    h1 { font-size: 24px; margin-bottom: 4px; color: #14532d; }
    h2 { font-size: 16px; margin-top: 28px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
    .kpi-label { font-size: 11px; color: #64748b; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 10px; }
    th, td { border-bottom: 1px solid #e2e8f0; text-align: left; padding: 8px 6px; }
    th { font-weight: 600; color: #334155; background: #f8fafc; }
  </style>
</head>
<body>
  <h1>Mumku Horticultural & Telemetry Audit Report</h1>
  <div class="meta">Site: ${payload.farm.name} · Location: ${payload.farm.location} · Area: ${payload.farm.areaSqm} m² · Climate: ${payload.farm.climateZone} · Generated: ${new Date().toLocaleString()}</div>
  <div class="grid">
    <div class="kpi"><div class="kpi-label">Active Specimens</div><div class="kpi-val">${payload.specimens.reduce((a, b) => a + b.quantity, 0)}</div></div>
    <div class="kpi"><div class="kpi-label">Soil Moisture</div><div class="kpi-val">${latest ? `${latest.soilMoisturePct}%` : '—'}</div></div>
    <div class="kpi"><div class="kpi-label">VPD</div><div class="kpi-val">${latest ? `${latest.vpdKpa} kPa` : '—'}</div></div>
    <div class="kpi"><div class="kpi-label">Diagnostics Logged</div><div class="kpi-val">${payload.diagnostics.length}</div></div>
  </div>
  <h2>Plant Inventory (${payload.specimens.length} lots)</h2>
  <table>
    <thead><tr><th>Common Name</th><th>Botanical Name</th><th>Zone</th><th>Qty</th><th>Health</th></tr></thead>
    <tbody>
      ${payload.specimens.map((s) => `<tr><td>${s.commonName}</td><td><em>${s.botanicalName}</em></td><td>${s.zoneName}</td><td>${s.quantity}</td><td>${s.healthStatus}</td></tr>`).join('')}
    </tbody>
  </table>
  <h2>Recent Care & Field Operations (${payload.careLogs.length})</h2>
  <table>
    <thead><tr><th>Date</th><th>Action</th><th>Specimen</th><th>Notes</th></tr></thead>
    <tbody>
      ${payload.careLogs.slice(0, 20).map((c) => `<tr><td>${c.performedAt}</td><td>${c.actionType}</td><td>${c.specimenName}</td><td>${c.notes}</td></tr>`).join('')}
    </tbody>
  </table>
  <h2>Pest & Disease Diagnostics (${payload.diagnostics.length})</h2>
  <table>
    <thead><tr><th>Plant</th><th>Diagnosis</th><th>Category</th><th>Severity</th><th>Confidence</th></tr></thead>
    <tbody>
      ${payload.diagnostics.map((d) => `<tr><td>${d.plantName}</td><td>${d.diagnosisName}</td><td>${d.category}</td><td>${d.severity}</td><td>${d.confidencePercent}%</td></tr>`).join('')}
    </tbody>
  </table>
</body>
</html>`;
  downloadBlob(html, `mumku-audit-${payload.farm.name.toLowerCase().replace(/\s+/g, '-')}.html`, 'text/html;charset=utf-8;');
}
