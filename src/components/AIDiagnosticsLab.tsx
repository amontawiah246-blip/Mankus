import React, { useRef, useState } from 'react';
import { Camera, Upload, Bug, Leaf, ShieldAlert, CheckCircle2, Plus } from 'lucide-react';
import type {
  DiagnosticRecord,
  FarmSite,
  PlantClassification,
  PlantSpecimen,
} from '../types/horticulture';

interface PlantIdResult {
  commonName: string;
  botanicalName: string;
  family: string;
  classification: PlantClassification;
  uses: string[];
  sunlight: 'Full Sun' | 'Partial Shade' | 'Full Shade';
  waterNeeds: 'Low' | 'Moderate' | 'High';
  soilPhRange: string;
  idealSpacingCm: number;
  hardinessZones?: string;
  pruningAndMaintenance: string;
  companionPlants?: string[];
  confidencePercent: number;
  notes?: string;
}

interface PestDiagnosisResult {
  diagnosisName: string;
  scientificName: string;
  category: string;
  severity: 'Low' | 'Moderate' | 'High' | 'Critical';
  confidencePercent: number;
  observedSymptoms: string[];
  organicControlProtocol: string[];
  chemicalIpmProtocol: string[];
  preventiveCare: string[];
  quarantineRecommended: boolean;
  spreadRiskNotes: string;
}

interface AIDiagnosticsLabProps {
  activeFarm: FarmSite;
  diagnostics: DiagnosticRecord[];
  selectedModel: string;
  onSaveDiagnostic: (record: Omit<DiagnosticRecord, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onSavePlantToInventory: (specimen: Omit<PlantSpecimen, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onPushAlert: (title: string, body: string, severity: 'info' | 'warning' | 'critical') => void;
}

export const AIDiagnosticsLab: React.FC<AIDiagnosticsLabProps> = ({
  activeFarm,
  diagnostics,
  selectedModel,
  onSaveDiagnostic,
  onSavePlantToInventory,
  onPushAlert,
}) => {
  const [mode, setMode] = useState<'identify' | 'diagnose'>('diagnose');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [plantName, setPlantName] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [plantResult, setPlantResult] = useState<PlantIdResult | null>(null);
  const [pestResult, setPestResult] = useState<PestDiagnosisResult | null>(null);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const startCamera = async () => {
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setErrorMsg('Camera permission unavailable. Use image upload instead.');
    }
  };

  const captureFrame = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setPreviewUrl(dataUrl);
    setImageBase64(dataUrl.split(',')[1]);
    setMimeType('image/jpeg');
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl.split(',')[1]);
      setMimeType(file.type || 'image/jpeg');
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    setErrorMsg('');
    setSavedNotice('');
    setLoading(true);
    try {
      if (mode === 'identify') {
        const res = await fetch('/api/ai/identify-plant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64, mimeType, notes }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Identification failed.');
        setPlantResult(data);
        setPestResult(null);
      } else {
        const res = await fetch('/api/ai/diagnose-pest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType,
            plantName,
            symptomsNotes: notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Diagnosis failed.');
        setPestResult(data);
        setPlantResult(null);

        await onSaveDiagnostic({
          farmId: activeFarm.id,
          plantName: plantName.trim() || 'Field Specimen',
          diagnosisName: data.diagnosisName,
          scientificName: data.scientificName,
          category: data.category,
          severity: data.severity,
          confidencePercent: data.confidencePercent,
          observedSymptoms: data.observedSymptoms || [],
          organicControlProtocol: data.organicControlProtocol || [],
          chemicalIpmProtocol: data.chemicalIpmProtocol || [],
          preventiveCare: data.preventiveCare || [],
          quarantineRecommended: Boolean(data.quarantineRecommended),
          spreadRiskNotes: data.spreadRiskNotes || '',
        });

        if (data.severity === 'High' || data.severity === 'Critical') {
          onPushAlert(
            `${data.severity} Plant Health Alert`,
            `${data.diagnosisName} detected on ${plantName || activeFarm.name}. Quarantine check recommended.`,
            'critical'
          );
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analysis error');
    } finally {
      setLoading(false);
    }
  };

  const handleAddIdentifiedToInventory = async () => {
    if (!plantResult) return;
    await onSavePlantToInventory({
      farmId: activeFarm.id,
      zoneName: activeFarm.zones[0] || 'Zone A',
      commonName: plantResult.commonName,
      botanicalName: plantResult.botanicalName,
      family: plantResult.family,
      classification: plantResult.classification,
      quantity: 1,
      sunlight: plantResult.sunlight,
      waterNeeds: plantResult.waterNeeds,
      soilPhRange: plantResult.soilPhRange,
      healthStatus: 'Thriving',
      uses: plantResult.uses || [],
      careNotes: plantResult.pruningAndMaintenance,
      qrCodeId: `MUMKU-${Date.now().toString(36).toUpperCase()}`,
    });
    setSavedNotice(`Added ${plantResult.commonName} (${plantResult.botanicalName}) to ${activeFarm.name}.`);
  };

  const farmDiagnostics = diagnostics.filter((d) => d.farmId === activeFarm.id);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            AI Plant Identification & Pathology Lab
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Identify common & botanical names, classify species, and run IPM pest and disease diagnostics via live camera or photo
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => {
              setMode('diagnose');
              setErrorMsg('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'diagnose' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            Pest & Disease Control
          </button>
          <button
            onClick={() => {
              setMode('identify');
              setErrorMsg('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'identify' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Leaf className="w-3.5 h-3.5" />
            Plant Botanical ID
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Capture & Input Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {mode === 'identify' ? 'Specimen Capture' : 'Affected Plant & Leaf Capture'}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Camera className="w-3.5 h-3.5" />
                {cameraActive ? 'Close Camera' : 'Live Camera'}
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          </div>

          {cameraActive ? (
            <div className="space-y-3">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full aspect-video rounded-lg bg-slate-900 object-cover"
              />
              <button
                type="button"
                onClick={captureFrame}
                className="w-full py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
              >
                Capture Specimen Frame
              </button>
            </div>
          ) : previewUrl ? (
            <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
              <img
                src={previewUrl}
                alt="Uploaded horticultural specimen"
                className="w-full max-h-64 object-contain mx-auto"
                referrerPolicy="no-referrer"
              />
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl('');
                  setImageBase64('');
                }}
                className="mt-2 w-full py-1.5 text-xs text-slate-600 hover:text-slate-900 border-t border-slate-200 bg-white"
              >
                Clear Image
              </button>
            </div>
          ) : (
            <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center bg-slate-50/50">
              <p className="text-xs font-medium text-slate-700">
                Snap a close-up photo of leaves, stem lesions, or whole plant
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Works with smartphone cameras, field tablets, or uploaded JPG/PNG images
              </p>
            </div>
          )}

          {mode === 'diagnose' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Host Plant Name (optional)
              </label>
              <input
                value={plantName}
                onChange={(e) => setPlantName(e.target.value)}
                placeholder="e.g. Solanum lycopersicum / Boxwood Hedge"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Field Observations / Symptoms
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'identify'
                  ? 'Describe leaf texture, scent, growth habit, or location...'
                  : 'e.g. Yellow halos on lower leaves, white powdery coating, webbing under foliage...'
              }
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={loading || (!imageBase64 && !notes.trim())}
            onClick={handleAnalyze}
            className="w-full py-2.5 px-4 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 disabled:opacity-50 transition-colors"
          >
            {loading
              ? 'Running Horticultural AI Analysis...'
              : mode === 'identify'
              ? 'Identify Common & Botanical Name'
              : 'Run Pest & Disease Diagnosis'}
          </button>
        </div>

        {/* Right Result Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {plantResult ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs text-emerald-700 font-medium">
                    {plantResult.classification} · {plantResult.family} · Confidence{' '}
                    <span className="font-mono tabular-nums">{plantResult.confidencePercent}%</span>
                  </p>
                  <h3 className="mt-1 text-xl font-semibold text-slate-900">
                    {plantResult.commonName}
                  </h3>
                  <p className="text-sm italic text-slate-600">{plantResult.botanicalName}</p>
                </div>

                <button
                  onClick={handleAddIdentifiedToInventory}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save to Farm Inventory
                </button>
              </div>

              {savedNotice && (
                <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {savedNotice}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block">Sunlight</span>
                  <span className="font-medium text-slate-900">{plantResult.sunlight}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Water Needs</span>
                  <span className="font-medium text-slate-900">{plantResult.waterNeeds}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Soil pH Range</span>
                  <span className="font-mono font-medium text-slate-900">{plantResult.soilPhRange}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Ideal Spacing</span>
                  <span className="font-mono font-medium text-slate-900">{plantResult.idealSpacingCm} cm</span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900">Landscape & Horticultural Uses</h4>
                <p className="mt-1 text-xs text-slate-600">{plantResult.uses?.join(' · ')}</p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900">Pruning, Care & Maintenance</h4>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {plantResult.pruningAndMaintenance}
                </p>
              </div>

              {plantResult.companionPlants && plantResult.companionPlants.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">Recommended Companions</h4>
                  <p className="mt-1 text-xs text-slate-600">{plantResult.companionPlants.join(' · ')}</p>
                </div>
              )}
            </div>
          ) : pestResult ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {pestResult.category} · Confidence{' '}
                    <span className="font-mono tabular-nums">{pestResult.confidencePercent}%</span>
                  </p>
                  <h3 className="mt-1 text-xl font-semibold text-slate-900">
                    {pestResult.diagnosisName}
                  </h3>
                  <p className="text-xs italic text-slate-500">{pestResult.scientificName}</p>
                </div>

                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      pestResult.severity === 'Critical' || pestResult.severity === 'High'
                        ? 'text-red-700'
                        : pestResult.severity === 'Moderate'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4" />
                    Severity: {pestResult.severity}
                  </span>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {pestResult.quarantineRecommended ? 'Quarantine Recommended' : 'Standard Bed Treatment'}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900">Observed Symptoms & Spread Risk</h4>
                <p className="mt-1 text-xs text-slate-600">{pestResult.spreadRiskNotes}</p>
                <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {pestResult.observedSymptoms?.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg p-4">
                  <h4 className="text-xs font-semibold text-emerald-800">Organic & Biological Control</h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {pestResult.organicControlProtocol?.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ul>
                </div>

                <div className="border border-slate-200 rounded-lg p-4">
                  <h4 className="text-xs font-semibold text-slate-900">IPM / Targeted Treatment</h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {pestResult.chemicalIpmProtocol?.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900">Preventive Cultural Practices</h4>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-600 list-disc pl-4">
                  {pestResult.preventiveCare?.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <p className="text-sm font-medium text-slate-800">
                Ready for Botanical Identification or Pathogen Diagnostics
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md">
                Capture a live camera frame or upload an image on the left to receive species taxonomy, soil/light requirements, or integrated pest & disease control protocols.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Diagnostic Log History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Pathology & Field Diagnostic History ({farmDiagnostics.length})
          </h2>
        </div>
        {farmDiagnostics.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">
            No diagnostics logged for {activeFarm.name} yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4">Host Plant</th>
                  <th className="py-2.5 px-4">Diagnosis</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4 text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {farmDiagnostics.map((d) => (
                  <tr key={d.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{d.plantName}</td>
                    <td className="py-3 px-4">
                      <span className="text-slate-900">{d.diagnosisName}</span>
                      <span className="block italic text-slate-500">{d.scientificName}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{d.category}</td>
                    <td className="py-3 px-4 font-medium">
                      <span
                        className={
                          d.severity === 'Critical' || d.severity === 'High'
                            ? 'text-red-700'
                            : d.severity === 'Moderate'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }
                      >
                        {d.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {d.confidencePercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
