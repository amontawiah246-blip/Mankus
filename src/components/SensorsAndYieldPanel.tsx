import React, { useState } from 'react';
import { Activity, Cpu, Play, Square, Send, TrendingUp, Copy, Check } from 'lucide-react';
import type { FarmSite, SensorReading, YieldForecastResult } from '../types/horticulture';

interface SensorsAndYieldPanelProps {
  activeFarm: FarmSite;
  readings: SensorReading[];
  streamingActive: boolean;
  selectedModel: string;
  onToggleProbeStream: (enabled: boolean) => Promise<void>;
  onSendManualReading: (payload: {
    zoneId: string;
    deviceId: string;
    soilMoisturePct: number;
    soilTempC: number;
    airTempC: number;
    humidityPct: number;
    lightPar: number;
    ecMsCm: number;
    soilPh: number;
  }) => Promise<void>;
}

function buildPolylinePoints(values: number[], min: number, max: number, width: number, height: number): string {
  if (values.length === 0) return '';
  if (values.length === 1) {
    const y = height - ((values[0] - min) / (max - min || 1)) * height;
    return `0,${y.toFixed(1)} ${width},${y.toFixed(1)}`;
  }
  return values
    .map((val, idx) => {
      const x = (idx / (values.length - 1)) * width;
      const clamped = Math.min(max, Math.max(min, val));
      const y = height - ((clamped - min) / (max - min || 1)) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const SensorsAndYieldPanel: React.FC<SensorsAndYieldPanelProps> = ({
  activeFarm,
  readings,
  streamingActive,
  selectedModel,
  onToggleProbeStream,
  onSendManualReading,
}) => {
  const [cropName, setCropName] = useState('Cluster Tomato & Ornamental Stock');
  const [historicalYieldKg, setHistoricalYieldKg] = useState<number>(850);
  const [yieldLoading, setYieldLoading] = useState(false);
  const [yieldForecast, setYieldForecast] = useState<YieldForecastResult | null>(null);
  const [yieldError, setYieldError] = useState('');
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [showWebhookPanel, setShowWebhookPanel] = useState(false);

  const [manualInput, setManualInput] = useState({
    zoneId: activeFarm.zones[0] || 'Zone A',
    deviceId: 'ESP32-FIELD-02',
    soilMoisturePct: 44.5,
    soilTempC: 19.2,
    airTempC: 24.4,
    humidityPct: 62.0,
    lightPar: 540,
    ecMsCm: 2.25,
    soilPh: 6.45,
  });

  const latest = readings[readings.length - 1];
  const recentWindow = readings.slice(-24);

  const moisturePts = buildPolylinePoints(
    recentWindow.map((r) => r.soilMoisturePct),
    10,
    85,
    560,
    130
  );
  const vpdPts = buildPolylinePoints(
    recentWindow.map((r) => r.vpdKpa),
    0,
    2.5,
    560,
    130
  );
  const tempPts = buildPolylinePoints(
    recentWindow.map((r) => r.airTempC),
    5,
    40,
    560,
    130
  );

  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/sensors/ingest` : '/api/sensors/ingest';

  const curlSnippet = `curl -X POST ${webhookUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"farmId":"${activeFarm.id}","zoneId":"${activeFarm.zones[0] || 'Zone A'}","deviceId":"ESP32-NODE-01","soilMoisturePct":43.8,"soilTempC":19.4,"airTempC":24.1,"humidityPct":63,"lightPar":520,"ecMsCm":2.1,"soilPh":6.5}'`;

  const handleCopyCurl = () => {
    navigator.clipboard.writeText(curlSnippet);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  const handleRunYieldForecast = async () => {
    setYieldLoading(true);
    setYieldError('');
    try {
      const res = await fetch('/api/ai/yield-forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmName: activeFarm.name,
          cropName,
          areaSqm: activeFarm.areaSqm,
          recentTelemetry: recentWindow,
          historicalYieldKg,
          modelChoice: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Yield forecast failed.');
      setYieldForecast(data);
    } catch (err) {
      setYieldError(err instanceof Error ? err.message : 'Forecast failed.');
    } finally {
      setYieldLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Automated IoT Sensors & Predictive Yield Modeling
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Real-time soil moisture, VPD, PAR light, EC/pH telemetry via HTTP hardware webhook or live environmental probe stream
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowWebhookPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Cpu className="w-3.5 h-3.5 text-emerald-700" />
            {showWebhookPanel ? 'Hide Hardware Setup' : 'Connect Hardware / Webhook'}
          </button>

          <button
            onClick={() => onToggleProbeStream(!streamingActive)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              streamingActive
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-emerald-800 text-white hover:bg-emerald-900'
            }`}
          >
            {streamingActive ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {streamingActive ? 'Stop Live Probe Stream' : 'Start Live Probe Stream'}
          </button>
        </div>
      </div>

      {/* Hardware Webhook & Manual Sensor Ingestion Drawer */}
      {showWebhookPanel && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Hardware Telemetry Webhook (ESP32 / LoRaWAN / MQTT Bridge)
                </h2>
                <button
                  onClick={handleCopyCurl}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  {copiedCurl ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCurl ? 'Copied' : 'Copy cURL'}
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Any Wi-Fi/LoRa field gateway can stream JSON sensor packets directly into Mumku over HTTPS POST. VPD and agronomic threshold alerts are computed automatically on ingestion.
              </p>
              <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
            </div>

            <div className="lg:col-span-6 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Ingest Field Meter Reading Now
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Moisture (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={manualInput.soilMoisturePct}
                    onChange={(e) => setManualInput({ ...manualInput, soilMoisturePct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Air Temp (°C)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={manualInput.airTempC}
                    onChange={(e) => setManualInput({ ...manualInput, airTempC: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Humidity (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={manualInput.humidityPct}
                    onChange={(e) => setManualInput({ ...manualInput, humidityPct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">PAR Light</label>
                  <input
                    type="number"
                    value={manualInput.lightPar}
                    onChange={(e) => setManualInput({ ...manualInput, lightPar: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Soil Temp (°C)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={manualInput.soilTempC}
                    onChange={(e) => setManualInput({ ...manualInput, soilTempC: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">EC (mS/cm)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={manualInput.ecMsCm}
                    onChange={(e) => setManualInput({ ...manualInput, ecMsCm: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Soil pH</label>
                  <input
                    type="number"
                    step="0.05"
                    value={manualInput.soilPh}
                    onChange={(e) => setManualInput({ ...manualInput, soilPh: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => onSendManualReading(manualInput)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Push
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Live Sensor KPI Row */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Soil Moisture</span>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {latest ? `${latest.soilMoisturePct.toFixed(1)}%` : '—'}
          </p>
          <span className="text-[11px] text-slate-500">Target 35–60%</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Vapor Pressure Deficit</span>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-emerald-800">
            {latest ? `${latest.vpdKpa.toFixed(2)} kPa` : '—'}
          </p>
          <span className="text-[11px] text-slate-500">Target 0.8–1.2 kPa</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Air / Soil Temp</span>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {latest ? `${latest.airTempC.toFixed(1)}°C` : '—'}
          </p>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            Root: {latest ? `${latest.soilTempC.toFixed(1)}°C` : '—'}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Rel. Humidity</span>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {latest ? `${latest.humidityPct.toFixed(0)}%` : '—'}
          </p>
          <span className="text-[11px] text-slate-500">Canopy RH</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">PAR Light</span>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {latest ? `${latest.lightPar}` : '—'}
          </p>
          <span className="text-[11px] text-slate-500">µmol/m²/s</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Root EC / pH</span>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {latest ? `${latest.ecMsCm.toFixed(2)}` : '—'}
          </p>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            pH {latest ? latest.soilPh.toFixed(2) : '—'}
          </span>
        </div>
      </section>

      {/* Real-Time Multi-Metric Telemetry Chart + Predictive Yield Model */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-700" />
                Live Microclimate & Root-Zone Telemetry
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Last {recentWindow.length} packets · Device {latest?.deviceId || '—'} ·{' '}
                {streamingActive ? 'Live stream active' : 'On-demand / Webhook ready'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-emerald-700 inline-block" /> Moisture (%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-amber-600 inline-block" /> Air Temp (°C)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-sky-700 inline-block" /> VPD (kPa)
              </span>
            </div>
          </div>

          <div className="border border-slate-100 rounded-lg bg-slate-50/50 p-3">
            <svg viewBox="0 0 560 150" className="w-full h-44 overflow-visible">
              <line x1="0" y1="32" x2="560" y2="32" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="0" y1="65" x2="560" y2="65" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="0" y1="98" x2="560" y2="98" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="0" y1="130" x2="560" y2="130" stroke="#CBD5E1" />

              {moisturePts && (
                <polyline
                  fill="none"
                  stroke="#15803D"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  points={moisturePts}
                />
              )}
              {tempPts && (
                <polyline
                  fill="none"
                  stroke="#D97706"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={tempPts}
                />
              )}
              {vpdPts && (
                <polyline
                  fill="none"
                  stroke="#0369A1"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  points={vpdPts}
                />
              )}
            </svg>
          </div>

          {latest && latest.alerts.length > 0 && (
            <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-1">
              <p className="text-xs font-semibold text-amber-900">Active Threshold Alerts</p>
              {latest.alerts.map((a, idx) => (
                <p key={idx} className="text-xs text-amber-800">
                  {a}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Predictive Yield Modeling */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-700" />
              AI Predictive Yield Modeling
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Models expected harvest biomass from live VPD, PAR light integral, moisture stability, and site footprint
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Crop / Nursery Stock</label>
              <input
                value={cropName}
                onChange={(e) => setCropName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Baseline Yield (kg)</label>
              <input
                type="number"
                value={historicalYieldKg}
                onChange={(e) => setHistoricalYieldKg(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunYieldForecast}
            disabled={yieldLoading}
            className="w-full py-2.5 px-4 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 disabled:opacity-50"
          >
            {yieldLoading ? 'Modeling Harvest Curve...' : 'Run Predictive Yield Forecast'}
          </button>

          {yieldError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {yieldError}
            </p>
          )}

          {yieldForecast && (
            <div className="border-t border-slate-200 pt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <span className="text-slate-500 block">Projected Yield</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-emerald-800">
                    {yieldForecast.projectedYieldKg.toLocaleString()} kg
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Density</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {yieldForecast.yieldPerSqmKg} kg/m²
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Confidence</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {yieldForecast.confidencePercent}%
                  </span>
                </div>
              </div>
              <p className="text-slate-700 leading-relaxed">{yieldForecast.summary}</p>
              <div>
                <span className="font-semibold text-slate-900">Optimal Harvest Window: </span>
                <span className="text-slate-700">{yieldForecast.optimalHarvestWindow}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-900">Irrigation Action: </span>
                <span className="text-slate-700">{yieldForecast.irrigationRecommendation}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-900">Fertilization Adjustment: </span>
                <span className="text-slate-700">{yieldForecast.fertilizationAdjustment}</span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
