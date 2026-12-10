import React, { useEffect, useRef, useState } from 'react';
import {
  Calculator,
  Camera,
  Compass,
  Download,
  Eraser,
  Layers,
  PenTool,
  Ruler,
  Sparkles,
  Upload,
} from 'lucide-react';
import { SAMPLE_LANDSCAPE_DESIGNS, type SampleDesignPreset } from '../data/botanicalCatalog';
import type { FarmSite, MechanicalPlanElement, MechanicalPlanResult } from '../types/horticulture';

interface LandscapeStudioProps {
  activeFarm: FarmSite;
  selectedModel: string;
}

interface RecommendedPaletteResponse {
  paletteSummary: string;
  species: {
    commonName: string;
    botanicalName: string;
    layerRole: string;
    spacingCm: number;
    areaSharePercent: number;
    recommendedQuantity: number;
    maintenanceNote: string;
  }[];
}

interface SiteSurveyResponse {
  estimatedAreaSqm: number;
  sunExposureAssessment: string;
  soilAndDrainageCues: string;
  existingVegetation: string[];
  hardscapeObstacles: string[];
  microclimateNotes: string;
  recommendedZones: {
    zoneName: string;
    purpose: string;
    sunLevel: string;
    suggestedCropOrPlants: string;
    areaSharePercent: number;
  }[];
  fieldPreparationSteps: string[];
}

const SKETCH_COLORS: Record<MechanicalPlanElement['type'], string> = {
  lawn: '#16a34a',
  planting_bed: '#14532d',
  pathway: '#78716c',
  tree: '#065f46',
  water_feature: '#0284c7',
  hardscape: '#475569',
  nursery_bench: '#b45309',
  irrigation_line: '#2563eb',
};

export const LandscapeStudio: React.FC<LandscapeStudioProps> = ({ activeFarm, selectedModel }) => {
  const [subTab, setSubTab] = useState<'calculator' | 'samples' | 'survey' | 'cad'>('calculator');

  // Calculator State (#3 & #4)
  const [shape, setShape] = useState<'rectangle' | 'circle' | 'custom'>('rectangle');
  const [lengthM, setLengthM] = useState(18);
  const [widthM, setWidthM] = useState(12);
  const [radiusM, setRadiusM] = useState(8);
  const [customAreaSqm, setCustomAreaSqm] = useState(216);
  const [turfSharePct, setTurfSharePct] = useState(45);
  const [bedDepthCm, setBedDepthCm] = useState(15);
  const [mulchDepthCm, setMulchDepthCm] = useState(7);
  const [plantSpacingCm, setPlantSpacingCm] = useState(50);
  const [spacingMode, setSpacingMode] = useState<'triangular' | 'square'>('triangular');
  const [sunExposure, setSunExposure] = useState<'Full Sun' | 'Partial Shade' | 'Full Shade'>('Full Sun');
  const [soilType, setSoilType] = useState(activeFarm.soilType || 'Sandy Loam');
  const [designGoal, setDesignGoal] = useState('Low-maintenance architectural courtyard with pollinator borders');
  const [aiPalette, setAiPalette] = useState<RecommendedPaletteResponse | null>(null);
  const [paletteLoading, setPaletteLoading] = useState(false);
  const [paletteError, setPaletteError] = useState('');

  // Camera Survey State (#6)
  const [surveyPreview, setSurveyPreview] = useState('');
  const [surveyBase64, setSurveyBase64] = useState('');
  const [surveyMime, setSurveyMime] = useState('image/jpeg');
  const [surveyWidthM, setSurveyWidthM] = useState(15);
  const [surveyLengthM, setSurveyLengthM] = useState(10);
  const [surveyGoal, setSurveyGoal] = useState('Multi-zone ornamental and vegetable garden layout');
  const [surveyResult, setSurveyResult] = useState<SiteSurveyResponse | null>(null);
  const [surveyLoading, setSurveyLoading] = useState(false);
  const [surveyError, setSurveyError] = useState('');
  const surveyVideoRef = useRef<HTMLVideoElement | null>(null);
  const surveyStreamRef = useRef<MediaStream | null>(null);
  const [surveyCameraOn, setSurveyCameraOn] = useState(false);

  // Hand-Drawn Sketch to Mechanical Plan (#9)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushTool, setBrushTool] = useState<'bed' | 'lawn' | 'path' | 'tree' | 'water'>('bed');
  const [sketchUploadBase64, setSketchUploadBase64] = useState('');
  const [sketchUploadPreview, setSketchUploadPreview] = useState('');
  const [cadWidthM, setCadWidthM] = useState(20);
  const [cadLengthM, setCadLengthM] = useState(14);
  const [cadStyle, setCadStyle] = useState('Modern Architectural Horticulture Plan');
  const [cadPlan, setCadPlan] = useState<MechanicalPlanResult | null>(null);
  const [cadLoading, setCadLoading] = useState(false);
  const [cadError, setCadError] = useState('');
  const [hiddenLayers, setHiddenLayers] = useState<Record<string, boolean>>({});
  const svgPlanRef = useRef<SVGSVGElement | null>(null);

  // Quantity Math (#4)
  const totalAreaSqm =
    shape === 'rectangle'
      ? Math.max(1, lengthM * widthM)
      : shape === 'circle'
      ? Math.max(1, Math.PI * radiusM * radiusM)
      : Math.max(1, customAreaSqm);

  const turfAreaSqm = (totalAreaSqm * turfSharePct) / 100;
  const plantingAreaSqm = totalAreaSqm - turfAreaSqm;
  const sodAreaWithWasteSqm = turfAreaSqm * 1.05;
  const sodRollsCount = Math.ceil(sodAreaWithWasteSqm / 0.84); // Standard 0.84 sqm roll
  const grassSeedKg = Math.ceil(turfAreaSqm * 0.035 * 10) / 10; // ~35g/sqm new seeding

  const topsoilVolumeM3 = (plantingAreaSqm * (bedDepthCm / 100));
  const topsoilBags50L = Math.ceil((topsoilVolumeM3 * 1000) / 50);
  const mulchVolumeM3 = (plantingAreaSqm * (mulchDepthCm / 100));
  const edgingLinearM =
    shape === 'rectangle'
      ? 2 * (lengthM + widthM)
      : shape === 'circle'
      ? 2 * Math.PI * radiusM
      : 4 * Math.sqrt(totalAreaSqm);

  const spacingM = Math.max(0.1, plantSpacingCm / 100);
  const plantCountEstimate =
    spacingMode === 'triangular'
      ? Math.ceil(plantingAreaSqm / (spacingM * spacingM * 0.866))
      : Math.ceil(plantingAreaSqm / (spacingM * spacingM));

  // Initialize drawing canvas cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Subtle drafting grid
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  }, [subTab === 'cad']);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  };

  const getBrushColor = () => {
    switch (brushTool) {
      case 'bed':
        return '#14532d';
      case 'lawn':
        return '#22c55e';
      case 'path':
        return '#64748b';
      case 'tree':
        return '#0f766e';
      case 'water':
        return '#0284c7';
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = getBrushColor();
    ctx.lineWidth = brushTool === 'tree' ? 14 : 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setIsDrawing(false);
  };

  const handleRecommendPlants = async () => {
    setPaletteLoading(true);
    setPaletteError('');
    try {
      const res = await fetch('/api/ai/recommend-plants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          areaSqm: Number(plantingAreaSqm.toFixed(1)),
          sunExposure,
          soilType,
          climateZone: activeFarm.climateZone,
          designGoal,
          spacingMode,
          modelChoice: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not compute plant palette.');
      setAiPalette(data);
    } catch (err) {
      setPaletteError(err instanceof Error ? err.message : 'Plant selection error.');
    } finally {
      setPaletteLoading(false);
    }
  };

  const loadSampleIntoCalculator = (preset: SampleDesignPreset) => {
    setShape('custom');
    setCustomAreaSqm(preset.areaSqm);
    setSunExposure(preset.sunExposure);
    setSoilType(preset.soilType);
    setDesignGoal(preset.title);
    setSubTab('calculator');
  };

  const startSurveyCamera = async () => {
    setSurveyError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      surveyStreamRef.current = stream;
      setSurveyCameraOn(true);
      setTimeout(() => {
        if (surveyVideoRef.current) surveyVideoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setSurveyError('Camera unavailable. Upload a site photograph instead.');
    }
  };

  const stopSurveyCamera = () => {
    surveyStreamRef.current?.getTracks().forEach((t) => t.stop());
    surveyStreamRef.current = null;
    setSurveyCameraOn(false);
  };

  const captureSurveyPhoto = () => {
    if (!surveyVideoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = surveyVideoRef.current.videoWidth || 1280;
    canvas.height = surveyVideoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(surveyVideoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setSurveyPreview(dataUrl);
    setSurveyBase64(dataUrl.split(',')[1]);
    setSurveyMime('image/jpeg');
    stopSurveyCamera();
  };

  const handleRunSurvey = async () => {
    if (!surveyBase64) return;
    setSurveyLoading(true);
    setSurveyError('');
    try {
      const res = await fetch('/api/ai/survey-area', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: surveyBase64,
          mimeType: surveyMime,
          knownWidthM: surveyWidthM,
          knownLengthM: surveyLengthM,
          siteGoal: surveyGoal,
          modelChoice: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Survey analysis failed.');
      setSurveyResult(data);
    } catch (err) {
      setSurveyError(err instanceof Error ? err.message : 'Survey error.');
    } finally {
      setSurveyLoading(false);
    }
  };

  const handleConvertSketchToCAD = async () => {
    setCadLoading(true);
    setCadError('');
    try {
      let base64 = sketchUploadBase64;
      let mime = 'image/jpeg';
      if (!base64 && canvasRef.current) {
        const dataUrl = canvasRef.current.toDataURL('image/png');
        base64 = dataUrl.split(',')[1];
        mime = 'image/png';
      }
      if (!base64) {
        throw new Error('Draw on the sketch pad or upload a hand-drawn paper sketch first.');
      }
      const res = await fetch('/api/ai/sketch-to-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: mime,
          siteWidthM: cadWidthM,
          siteLengthM: cadLengthM,
          stylePreference: cadStyle,
          modelChoice: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'CAD plan conversion failed.');
      setCadPlan(data);
    } catch (err) {
      setCadError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setCadLoading(false);
    }
  };

  const downloadMechanicalSvg = () => {
    if (!svgPlanRef.current) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgPlanRef.current);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mumku-mechanical-plan-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Landscape Architecture & Quantity Studio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Site quantity calculations, area-matched plant palettes, sample designs, camera surveys, and hand-drawn sketch to mechanical CAD plans
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => setSubTab('calculator')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              subTab === 'calculator' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            Quantities & Plant Selection
          </button>
          <button
            onClick={() => setSubTab('samples')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              subTab === 'samples' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Sample Designs
          </button>
          <button
            onClick={() => setSubTab('survey')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              subTab === 'survey' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            Camera Survey
          </button>
          <button
            onClick={() => setSubTab('cad')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              subTab === 'cad' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            Sketch to Mechanical CAD
          </button>
        </div>
      </div>

      {/* TAB 1: QUANTITY CALCULATOR + PLANT SELECTION */}
      {subTab === 'calculator' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Ruler className="w-4 h-4 text-emerald-700" />
                Site Measurements & Material Specs
              </h2>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['rectangle', 'circle', 'custom'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setShape(s)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md capitalize ${
                      shape === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              {shape === 'rectangle' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">Length (m)</label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={lengthM}
                      onChange={(e) => setLengthM(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Width (m)</label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={widthM}
                      onChange={(e) => setWidthM(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}

              {shape === 'circle' && (
                <div className="text-xs">
                  <label className="block text-slate-600 mb-1">Radius (m)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={radiusM}
                    onChange={(e) => setRadiusM(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              )}

              {shape === 'custom' && (
                <div className="text-xs">
                  <label className="block text-slate-600 mb-1">Measured Area (m²)</label>
                  <input
                    type="number"
                    min={1}
                    value={customAreaSqm}
                    onChange={(e) => setCustomAreaSqm(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-600">Turfgrass vs Planting Bed Split</span>
                    <span className="font-mono font-medium text-slate-900">
                      {turfSharePct}% Lawn / {100 - turfSharePct}% Beds
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={turfSharePct}
                    onChange={(e) => setTurfSharePct(Number(e.target.value))}
                    className="w-full accent-emerald-800"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Topsoil Depth (cm)</label>
                    <input
                      type="number"
                      min={2}
                      max={60}
                      value={bedDepthCm}
                      onChange={(e) => setBedDepthCm(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Mulch Depth (cm)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={mulchDepthCm}
                      onChange={(e) => setMulchDepthCm(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Plant Spacing (cm)</label>
                    <input
                      type="number"
                      min={15}
                      max={500}
                      value={plantSpacingCm}
                      onChange={(e) => setPlantSpacingCm(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Grid Geometry</label>
                    <select
                      value={spacingMode}
                      onChange={(e) => setSpacingMode(e.target.value as 'triangular' | 'square')}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="triangular">Triangular Staggered</option>
                      <option value="square">Square Grid</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Calculated Material Takeoff */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Bill of Quantities (Grass, Soil, Mulch & Plant Count)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Includes 5% sod wastage allowance and {spacingMode} planting geometry
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 block">Total Footprint</span>
                  <span className="text-xl font-semibold font-mono tabular-nums text-emerald-800">
                    {totalAreaSqm.toFixed(1)} m²
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Turfgrass / Sod Needed</span>
                  <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {sodAreaWithWasteSqm.toFixed(1)} m²
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {sodRollsCount} rolls · or {grassSeedKg} kg seed
                  </p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Topsoil / Compost</span>
                  <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {topsoilVolumeM3.toFixed(2)} m³
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {topsoilBags50L} × 50L bags ({bedDepthCm} cm depth)
                  </p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Bark / Gravel Mulch</span>
                  <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {mulchVolumeM3.toFixed(2)} m³
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {Math.ceil((mulchVolumeM3 * 1000) / 50)} × 50L bags ({mulchDepthCm} cm)
                  </p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Plant Count ({plantSpacingCm} cm)</span>
                  <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-emerald-800">
                    {plantCountEstimate.toLocaleString()} plants
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Across {plantingAreaSqm.toFixed(1)} m² bed area
                  </p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Perimeter Edging</span>
                  <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {edgingLinearM.toFixed(1)} m
                  </p>
                  <p className="text-[11px] text-slate-500">Border restraint length</p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Drip Emitter Est.</span>
                  <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {Math.ceil(plantingAreaSqm * 3.2)} emitters
                  </p>
                  <p className="text-[11px] text-slate-500">30 cm inline drip spacing</p>
                </div>
              </div>

              {/* AI Area-Matched Plant Selection (#3) */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                  Generate Plant Selection Matched to This Area & Conditions
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <select
                    value={sunExposure}
                    onChange={(e) => setSunExposure(e.target.value as typeof sunExposure)}
                    className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Full Sun">Full Sun</option>
                    <option value="Partial Shade">Partial Shade</option>
                    <option value="Full Shade">Full Shade</option>
                  </select>
                  <input
                    value={soilType}
                    onChange={(e) => setSoilType(e.target.value)}
                    placeholder="Soil type..."
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleRecommendPlants}
                    disabled={paletteLoading}
                    className="px-4 py-2 font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {paletteLoading ? 'Selecting Species...' : 'Select Plants for Area'}
                  </button>
                </div>
                <input
                  value={designGoal}
                  onChange={(e) => setDesignGoal(e.target.value)}
                  placeholder="Design goal (e.g. drought-tolerant screening, edible courtyard)..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                {paletteError && <p className="text-xs text-red-700">{paletteError}</p>}
                {aiPalette && (
                  <div className="mt-3 border border-slate-200 rounded-lg overflow-hidden">
                    <div className="p-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-700">
                      {aiPalette.paletteSummary}
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-3">Species</th>
                          <th className="py-2 px-3">Layer</th>
                          <th className="py-2 px-3 text-right">Spacing</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {aiPalette.species.map((sp, i) => (
                          <tr key={i}>
                            <td className="py-2 px-3">
                              <span className="font-medium text-slate-900">{sp.commonName}</span>
                              <span className="block italic text-slate-500">{sp.botanicalName}</span>
                            </td>
                            <td className="py-2 px-3 text-slate-600">{sp.layerRole}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {sp.spacingCm} cm
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-800">
                              {sp.recommendedQuantity}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SAMPLE LANDSCAPE DESIGNS (#5) */}
      {subTab === 'samples' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {SAMPLE_LANDSCAPE_DESIGNS.map((design) => (
            <article
              key={design.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                  <img
                    src={design.imageUrl}
                    alt={design.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="p-5 space-y-3">
                  <p className="text-xs text-emerald-800 font-medium">
                    {design.styleTag} · {design.areaSqm} m² · {design.sunExposure}
                  </p>
                  <h3 className="text-base font-semibold text-slate-900">{design.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{design.description}</p>
                  <div className="border-t border-slate-100 pt-3 space-y-1.5">
                    {design.palette.map((p, idx) => (
                      <div key={idx} className="flex justify-between text-xs">
                        <span className="text-slate-800">
                          {p.commonName} <span className="italic text-slate-500">({p.botanicalName})</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">{p.percentArea}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="p-5 pt-0">
                <button
                  onClick={() => loadSampleIntoCalculator(design)}
                  className="w-full py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
                >
                  Apply Measurements to Calculator
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* TAB 3: CAMERA AREA SURVEY (#6) */}
      {subTab === 'survey' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Field Camera Site Survey</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={surveyCameraOn ? stopSurveyCamera : startSurveyCamera}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {surveyCameraOn ? 'Close' : 'Camera'}
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const url = String(reader.result);
                        setSurveyPreview(url);
                        setSurveyBase64(url.split(',')[1]);
                        setSurveyMime(f.type || 'image/jpeg');
                      };
                      reader.readAsDataURL(f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {surveyCameraOn ? (
              <div className="space-y-3">
                <video ref={surveyVideoRef} autoPlay playsInline muted className="w-full aspect-video rounded-lg bg-slate-900 object-cover" />
                <button
                  onClick={captureSurveyPhoto}
                  className="w-full py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg"
                >
                  Capture Site Photo
                </button>
              </div>
            ) : surveyPreview ? (
              <img src={surveyPreview} alt="Site survey capture" className="w-full max-h-60 object-contain rounded-lg border border-slate-200" referrerPolicy="no-referrer" />
            ) : (
              <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center text-xs text-slate-500">
                Capture or upload a wide shot of the field, yard, or greenhouse bay to survey.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Approx. Width (m)</label>
                <input
                  type="number"
                  value={surveyWidthM}
                  onChange={(e) => setSurveyWidthM(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Approx. Length (m)</label>
                <input
                  type="number"
                  value={surveyLengthM}
                  onChange={(e) => setSurveyLengthM(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
            <div className="text-xs">
              <label className="block text-slate-600 mb-1">Site Objective</label>
              <input
                value={surveyGoal}
                onChange={(e) => setSurveyGoal(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            {surveyError && <p className="text-xs text-red-700">{surveyError}</p>}

            <button
              onClick={handleRunSurvey}
              disabled={surveyLoading || !surveyBase64}
              className="w-full py-2.5 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 disabled:opacity-50"
            >
              {surveyLoading ? 'Analyzing Site Photo...' : 'Analyze Area & Propose Zones'}
            </button>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            {surveyResult ? (
              <div className="space-y-5 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Site Survey Assessment</h3>
                    <p className="text-slate-500">Sun, drainage, obstacles, and zone allocation</p>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 block">Estimated Area</span>
                    <span className="text-lg font-semibold font-mono tabular-nums text-emerald-800">
                      {surveyResult.estimatedAreaSqm} m²
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <h4 className="font-semibold text-slate-900">Sunlight & Exposure</h4>
                    <p className="mt-1 text-slate-600">{surveyResult.sunExposureAssessment}</p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900">Soil & Drainage Cues</h4>
                    <p className="mt-1 text-slate-600">{surveyResult.soilAndDrainageCues}</p>
                  </div>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-900 mb-2">Recommended Planting Zones</h4>
                  <div className="space-y-2">
                    {surveyResult.recommendedZones.map((z, i) => (
                      <div key={i} className="border border-slate-200 rounded-lg p-3 flex items-start justify-between gap-4">
                        <div>
                          <span className="font-semibold text-slate-900">{z.zoneName}</span>
                          <span className="text-slate-500"> · {z.sunLevel} · {z.purpose}</span>
                          <p className="text-slate-700 mt-1">{z.suggestedCropOrPlants}</p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-emerald-800 shrink-0">
                          {z.areaSharePercent}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-900">Field Preparation Steps</h4>
                  <ul className="mt-1 space-y-1 text-slate-600 list-disc pl-4">
                    {surveyResult.fieldPreparationSteps.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-center py-12 text-xs text-slate-500">
                Upload or capture a field photograph to generate a structured site survey and zone layout.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HAND-DRAWN SKETCH TO MECHANICAL CAD PLAN (#9) */}
      {subTab === 'cad' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Hand-Drawn Sketch Input</h2>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Paper Sketch
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const url = String(reader.result);
                      setSketchUploadPreview(url);
                      setSketchUploadBase64(url.split(',')[1]);
                    };
                    reader.readAsDataURL(f);
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {sketchUploadPreview ? (
              <div className="space-y-2">
                <img
                  src={sketchUploadPreview}
                  alt="Uploaded hand-drawn landscape sketch"
                  className="w-full max-h-60 object-contain border border-slate-200 rounded-lg bg-slate-50"
                  referrerPolicy="no-referrer"
                />
                <button
                  onClick={() => {
                    setSketchUploadPreview('');
                    setSketchUploadBase64('');
                  }}
                  className="w-full py-1.5 text-xs text-slate-600 border border-slate-200 rounded-lg"
                >
                  Switch Back to Sketch Pad
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        ['bed', 'Plant Bed'],
                        ['lawn', 'Lawn'],
                        ['path', 'Path'],
                        ['tree', 'Tree'],
                        ['water', 'Water'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setBrushTool(id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md ${
                          brushTool === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </div>

                <canvas
                  ref={canvasRef}
                  width={480}
                  height={320}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="w-full border border-slate-300 rounded-lg touch-none cursor-crosshair bg-white"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Site Width (m)</label>
                <input
                  type="number"
                  value={cadWidthM}
                  onChange={(e) => setCadWidthM(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Site Depth (m)</label>
                <input
                  type="number"
                  value={cadLengthM}
                  onChange={(e) => setCadLengthM(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
            <div className="text-xs">
              <label className="block text-slate-600 mb-1">Drafting Style</label>
              <input
                value={cadStyle}
                onChange={(e) => setCadStyle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            {cadError && <p className="text-xs text-red-700">{cadError}</p>}

            <button
              type="button"
              onClick={handleConvertSketchToCAD}
              disabled={cadLoading}
              className="w-full py-2.5 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 disabled:opacity-50"
            >
              {cadLoading ? 'Drafting Mechanical CAD Plan...' : 'Convert Sketch to Mechanical CAD Plan'}
            </button>
          </div>

          {/* Interactive Mechanical Vector Blueprint Output */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            {cadPlan ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{cadPlan.planTitle}</h3>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      Scale {cadPlan.scaleRatio} · {cadPlan.totalAreaSqm} m² ({cadWidthM}m × {cadLengthM}m)
                    </p>
                  </div>
                  <button
                    onClick={downloadMechanicalSvg}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CAD SVG
                  </button>
                </div>

                {/* Layer Filter Toggles */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Layers:</span>
                  {Array.from(new Set(cadPlan.elements.map((el) => el.type))).map((layerType) => (
                    <button
                      key={layerType}
                      onClick={() =>
                        setHiddenLayers((prev) => ({ ...prev, [layerType]: !prev[layerType] }))
                      }
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                        hiddenLayers[layerType]
                          ? 'bg-slate-50 text-slate-400 border-slate-200 line-through'
                          : 'bg-white text-slate-800 border-slate-300'
                      }`}
                    >
                      {layerType.replace('_', ' ')}
                    </button>
                  ))}
                </div>

                {/* 2D Mechanical CAD SVG */}
                <div className="border border-slate-300 rounded-lg bg-[#F8FAFC] p-3 overflow-hidden">
                  <svg
                    ref={svgPlanRef}
                    viewBox="0 0 800 560"
                    className="w-full h-auto bg-white border border-slate-200"
                  >
                    <defs>
                      <pattern id="cadGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2E8F0" strokeWidth="0.8" />
                      </pattern>
                    </defs>
                    <rect width="800" height="560" fill="url(#cadGrid)" />

                    {/* Outer Site Dimension Frame */}
                    <rect x="40" y="40" width="720" height="460" fill="none" stroke="#0F172A" strokeWidth="2" />
                    <text x="400" y="26" textAnchor="middle" fontSize="12" fontFamily="monospace" fill="#0F172A">
                      {cadWidthM.toFixed(1)} m
                    </text>
                    <text x="20" y="270" textAnchor="middle" fontSize="12" fontFamily="monospace" fill="#0F172A" transform="rotate(-90 20 270)">
                      {cadLengthM.toFixed(1)} m
                    </text>

                    {/* Rendered CAD Elements */}
                    {cadPlan.elements
                      .filter((el) => !hiddenLayers[el.type])
                      .map((el) => {
                        const x = 40 + (Math.max(0, Math.min(95, el.xPct)) / 100) * 720;
                        const y = 40 + (Math.max(0, Math.min(95, el.yPct)) / 100) * 460;
                        const w = Math.max(24, (Math.min(100, el.widthPct) / 100) * 720);
                        const h = Math.max(24, (Math.min(100, el.heightPct) / 100) * 460);
                        const stroke = SKETCH_COLORS[el.type] || '#14532d';

                        return (
                          <g key={el.id}>
                            {el.shape === 'circle' || el.type === 'tree' ? (
                              <circle
                                cx={x + w / 2}
                                cy={y + h / 2}
                                r={Math.min(w, h) / 2}
                                fill={stroke}
                                fillOpacity="0.16"
                                stroke={stroke}
                                strokeWidth="2"
                              />
                            ) : (
                              <rect
                                x={x}
                                y={y}
                                width={w}
                                height={h}
                                fill={stroke}
                                fillOpacity="0.14"
                                stroke={stroke}
                                strokeWidth="2"
                                strokeDasharray={el.type === 'irrigation_line' ? '6 4' : undefined}
                              />
                            )}
                            <text
                              x={x + w / 2}
                              y={y + h / 2 - 4}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="600"
                              fill="#0F172A"
                            >
                              {el.label}
                            </text>
                            <text
                              x={x + w / 2}
                              y={y + h / 2 + 11}
                              textAnchor="middle"
                              fontSize="9"
                              fontFamily="monospace"
                              fill="#475569"
                            >
                              {el.dimensionsLabel}
                            </text>
                          </g>
                        );
                      })}

                    {/* North Arrow & Scale Bar */}
                    <g transform="translate(720, 520)">
                      <Compass className="hidden" />
                      <circle cx="0" cy="0" r="14" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
                      <path d="M0 -10 L4 4 L0 0 L-4 4 Z" fill="#14532d" />
                      <text x="0" y="24" textAnchor="middle" fontSize="10" fontFamily="monospace" fill="#0F172A">N</text>
                    </g>
                    <g transform="translate(40, 526)">
                      <line x1="0" y1="0" x2="120" y2="0" stroke="#0F172A" strokeWidth="2" />
                      <line x1="0" y1="-4" x2="0" y2="4" stroke="#0F172A" strokeWidth="2" />
                      <line x1="120" y1="-4" x2="120" y2="4" stroke="#0F172A" strokeWidth="2" />
                      <text x="130" y="4" fontSize="10" fontFamily="monospace" fill="#0F172A">
                        Scale {cadPlan.scaleRatio}
                      </text>
                    </g>
                  </svg>
                </div>

                {/* Planting Schedule Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">Zone / Feature</th>
                        <th className="py-2 px-3">Assigned Species</th>
                        <th className="py-2 px-3">Dimensions</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cadPlan.elements.map((el) => (
                        <tr key={el.id}>
                          <td className="py-2 px-3 font-medium text-slate-900">{el.label}</td>
                          <td className="py-2 px-3 text-slate-600 italic">{el.plantSpecies}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{el.dimensionsLabel}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {el.quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-xs text-slate-600">
                  <strong>Irrigation & Engineering:</strong> {cadPlan.irrigationSpecs}
                </p>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 text-xs text-slate-500">
                <p className="font-medium text-slate-800 text-sm">Mechanical CAD Blueprint Preview</p>
                <p className="mt-1 max-w-md">
                  Draw zones on the left sketch pad or upload a photo of a hand-drawn site sketch. Mumku will translate it into a scaled 2D vector CAD layout with planting quantities and downloadable SVG.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
