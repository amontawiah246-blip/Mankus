import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  QrCode,
  Search,
  Trash2,
  Building2,
} from 'lucide-react';
import type {
  CareLogEntry,
  DiagnosticRecord,
  FarmSite,
  PlantClassification,
  PlantSpecimen,
  SensorReading,
} from '../types/horticulture';
import {
  exportFullReportJSON,
  exportPrintableAuditHTML,
  exportSpecimensCSV,
  exportTelemetryCSV,
} from '../lib/exportReports';
import { QRCodeModal } from './QRCodeModal';

interface OverviewDashboardProps {
  farms: FarmSite[];
  activeFarm: FarmSite;
  onSelectFarm: (farmId: string) => void;
  onCreateFarm: (farm: Omit<FarmSite, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  specimens: PlantSpecimen[];
  onCreateSpecimen: (specimen: Omit<PlantSpecimen, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteSpecimen: (id: string) => Promise<void>;
  careLogs: CareLogEntry[];
  diagnostics: DiagnosticRecord[];
  telemetry: SensorReading[];
  onNavigateTab: (tab: string) => void;
}

const CLASSIFICATIONS: PlantClassification[] = [
  'Tree',
  'Shrub',
  'Perennial',
  'Annual',
  'Turfgrass',
  'Succulent',
  'Climber',
  'Vegetable/Herb',
  'Fern/Palm',
];

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  farms,
  activeFarm,
  onSelectFarm,
  onCreateFarm,
  specimens,
  onCreateSpecimen,
  onDeleteSpecimen,
  careLogs,
  diagnostics,
  telemetry,
  onNavigateTab,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | PlantSpecimen['healthStatus']>('All');
  const [showAddFarm, setShowAddFarm] = useState(false);
  const [showAddSpecimen, setShowAddSpecimen] = useState(false);
  const [qrModalItem, setQrModalItem] = useState<PlantSpecimen | null>(null);

  const [newFarm, setNewFarm] = useState({
    name: '',
    location: '',
    areaSqm: 1200,
    climateZone: 'USDA 9b · Temperate Mediterranean',
    soilType: 'Sandy Loam',
    primaryPurpose: 'Commercial Nursery' as FarmSite['primaryPurpose'],
    zonesText: 'Zone A - Glasshouse, Zone B - Propagation, Zone C - Open Field',
  });

  const [newSpecimen, setNewSpecimen] = useState({
    zoneName: activeFarm.zones[0] || 'Zone A',
    commonName: '',
    botanicalName: '',
    family: '',
    classification: 'Perennial' as PlantClassification,
    quantity: 25,
    sunlight: 'Full Sun' as PlantSpecimen['sunlight'],
    waterNeeds: 'Moderate' as PlantSpecimen['waterNeeds'],
    soilPhRange: '6.0 - 7.0',
    healthStatus: 'Thriving' as PlantSpecimen['healthStatus'],
    usesText: 'Ornamental Border, Pollinator',
    careNotes: '',
  });

  const latestReading = telemetry[telemetry.length - 1];
  const farmSpecimens = specimens.filter((s) => s.farmId === activeFarm.id);
  const totalPlantUnits = farmSpecimens.reduce((sum, s) => sum + (s.quantity || 0), 0);
  const openTasks = careLogs.filter((c) => c.farmId === activeFarm.id && !c.completed).length;
  const criticalAlerts = diagnostics.filter(
    (d) => d.farmId === activeFarm.id && (d.severity === 'High' || d.severity === 'Critical')
  ).length;

  const filteredSpecimens = farmSpecimens.filter((item) => {
    const matchesStatus = statusFilter === 'All' || item.healthStatus === statusFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.commonName.toLowerCase().includes(q) ||
      item.botanicalName.toLowerCase().includes(q) ||
      item.zoneName.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const handleSaveFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFarm.name.trim()) return;
    const parsedZones = newFarm.zonesText
      .split(',')
      .map((z) => z.trim())
      .filter(Boolean);
    await onCreateFarm({
      name: newFarm.name.trim(),
      location: newFarm.location.trim() || 'Field Site',
      areaSqm: Number(newFarm.areaSqm) || 500,
      climateZone: newFarm.climateZone.trim() || 'Temperate',
      soilType: newFarm.soilType.trim() || 'Loam',
      primaryPurpose: newFarm.primaryPurpose,
      zones: parsedZones.length > 0 ? parsedZones : ['Zone A - Main Field'],
    });
    setShowAddFarm(false);
    setNewFarm({
      name: '',
      location: '',
      areaSqm: 1200,
      climateZone: 'USDA 9b · Temperate Mediterranean',
      soilType: 'Sandy Loam',
      primaryPurpose: 'Commercial Nursery',
      zonesText: 'Zone A - Glasshouse, Zone B - Propagation, Zone C - Open Field',
    });
  };

  const handleSaveSpecimen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpecimen.commonName.trim() || !newSpecimen.botanicalName.trim()) return;
    await onCreateSpecimen({
      farmId: activeFarm.id,
      zoneName: newSpecimen.zoneName,
      commonName: newSpecimen.commonName.trim(),
      botanicalName: newSpecimen.botanicalName.trim(),
      family: newSpecimen.family.trim() || 'Botanical',
      classification: newSpecimen.classification,
      quantity: Math.max(1, Number(newSpecimen.quantity) || 1),
      sunlight: newSpecimen.sunlight,
      waterNeeds: newSpecimen.waterNeeds,
      soilPhRange: newSpecimen.soilPhRange,
      healthStatus: newSpecimen.healthStatus,
      uses: newSpecimen.usesText
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean),
      careNotes: newSpecimen.careNotes.trim(),
      qrCodeId: `MUMKU-${activeFarm.id.slice(0, 6).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
    });
    setShowAddSpecimen(false);
    setNewSpecimen({
      zoneName: activeFarm.zones[0] || 'Zone A',
      commonName: '',
      botanicalName: '',
      family: '',
      classification: 'Perennial',
      quantity: 25,
      sunlight: 'Full Sun',
      waterNeeds: 'Moderate',
      soilPhRange: '6.0 - 7.0',
      healthStatus: 'Thriving',
      usesText: 'Ornamental Border, Pollinator',
      careNotes: '',
    });
  };

  return (
    <div className="space-y-8">
      {/* Hero Operations Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-800">
              {activeFarm.primaryPurpose} · {activeFarm.climateZone}
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 text-balance">
              {activeFarm.name}
            </h1>
            <p className="mt-2 text-sm text-slate-600 max-w-xl">
              {activeFarm.location} · Total Managed Footprint:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {activeFarm.areaSqm.toLocaleString()} m²
              </span>{' '}
              · Substrate: {activeFarm.soilType}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigateTab('diagnostics')}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              Diagnose Plant or Pest
            </button>
            <button
              onClick={() => onNavigateTab('landscape')}
              className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Open Landscape Calculator
            </button>
            <button
              onClick={() => setShowAddFarm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Building2 className="w-3.5 h-3.5" />
              Add Farm Site
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-xl overflow-hidden border border-slate-200 min-h-[220px] bg-emerald-950">
          <img
            src="/src/assets/images/hero_botanical_nursery_1796925452140.jpg"
            alt={`${activeFarm.name} botanical nursery overview`}
            className="w-full h-full object-cover lg:h-full"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex flex-col justify-end p-5">
            <p className="text-xs text-emerald-200">
              Active Zones ({activeFarm.zones.length})
            </p>
            <p className="mt-1 text-sm font-medium text-white truncate">
              {activeFarm.zones.join(' · ')}
            </p>
          </div>
        </div>
      </section>

      {/* Multi-Farm Selector Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 mr-1">Managed Sites:</span>
          {farms.map((farm) => (
            <button
              key={farm.id}
              onClick={() => onSelectFarm(farm.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                farm.id === activeFarm.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {farm.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => exportSpecimensCSV(activeFarm, farmSpecimens)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Export Inventory CSV
          </button>
          <button
            onClick={() => exportTelemetryCSV(activeFarm, telemetry)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            Telemetry CSV
          </button>
          <button
            onClick={() =>
              exportPrintableAuditHTML({
                farm: activeFarm,
                specimens: farmSpecimens,
                careLogs: careLogs.filter((c) => c.farmId === activeFarm.id),
                diagnostics: diagnostics.filter((d) => d.farmId === activeFarm.id),
                telemetry,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5 text-slate-600" />
            Audit Report
          </button>
          <button
            onClick={() =>
              exportFullReportJSON({
                farm: activeFarm,
                specimens: farmSpecimens,
                careLogs: careLogs.filter((c) => c.farmId === activeFarm.id),
                diagnostics: diagnostics.filter((d) => d.farmId === activeFarm.id),
                telemetry,
              })
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            JSON
          </button>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Tracked Specimen Units</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalPlantUnits.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {farmSpecimens.length} distinct botanical lots
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Root Zone Moisture</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {latestReading ? `${latestReading.soilMoisturePct.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-emerald-700 font-medium">
            {latestReading ? `VPD ${latestReading.vpdKpa.toFixed(2)} kPa · ${latestReading.airTempC.toFixed(1)}°C` : 'Awaiting sensor packet'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Open Field Tasks</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {openTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Scheduled watering, pruning & IPM
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Pathology Alerts</p>
          <p className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${criticalAlerts > 0 ? 'text-red-700' : 'text-slate-900'}`}>
            {criticalAlerts}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {criticalAlerts > 0 ? 'High/Critical quarantine review' : 'No active severe pathogens'}
          </p>
        </div>
      </section>

      {/* Plant Inventory & QR Tracking Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Site Plant Inventory & Botanical Registry
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Common and botanical names, growing zones, health state, and printable QR lot labels
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search common or Latin name..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', 'Thriving', 'Attention Needed', 'Quarantine'] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            <button
              onClick={() => setShowAddSpecimen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Specimen Lot
            </button>
          </div>
        </div>

        {filteredSpecimens.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No specimen lots match this filter</p>
            <p className="mt-1 text-xs text-slate-500">
              Add a plant lot manually or identify a plant from a photo in AI Diagnostics.
            </p>
            <button
              onClick={() => setShowAddSpecimen(true)}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
            >
              Log First Specimen
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Specimen</th>
                  <th className="py-2.5 px-4">Classification</th>
                  <th className="py-2.5 px-4">Zone & Conditions</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4">Health</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSpecimens.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{item.commonName}</div>
                      <div className="italic text-slate-500">{item.botanicalName} · {item.family}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {item.classification}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {item.zoneName} · {item.sunlight} · pH {item.soilPhRange}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          item.healthStatus === 'Thriving'
                            ? 'text-emerald-700'
                            : item.healthStatus === 'Attention Needed'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {item.healthStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => setQrModalItem(item)}
                          title="Generate QR Label"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          QR
                        </button>
                        <button
                          onClick={() => onDeleteSpecimen(item.id)}
                          title="Delete Specimen"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Farm Modal */}
      {showAddFarm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveFarm}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">Add Managed Farm or Landscape Site</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Site Name</label>
                <input
                  required
                  value={newFarm.name}
                  onChange={(e) => setNewFarm({ ...newFarm, name: e.target.value })}
                  placeholder="e.g. North Ridge Nursery"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location / Region</label>
                <input
                  required
                  value={newFarm.location}
                  onChange={(e) => setNewFarm({ ...newFarm, location: e.target.value })}
                  placeholder="e.g. Kumasi Ashanti Sector 4"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Area (m²)</label>
                <input
                  type="number"
                  min={10}
                  value={newFarm.areaSqm}
                  onChange={(e) => setNewFarm({ ...newFarm, areaSqm: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Primary Purpose</label>
                <select
                  value={newFarm.primaryPurpose}
                  onChange={(e) =>
                    setNewFarm({
                      ...newFarm,
                      primaryPurpose: e.target.value as FarmSite['primaryPurpose'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Commercial Nursery">Commercial Nursery</option>
                  <option value="Landscape Project">Landscape Project</option>
                  <option value="Crop Production">Crop Production</option>
                  <option value="Botanical Estate">Botanical Estate</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Climate Zone</label>
                <input
                  value={newFarm.climateZone}
                  onChange={(e) => setNewFarm({ ...newFarm, climateZone: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Soil Type</label>
                <input
                  value={newFarm.soilType}
                  onChange={(e) => setNewFarm({ ...newFarm, soilType: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Zones (comma separated)</label>
              <input
                value={newFarm.zonesText}
                onChange={(e) => setNewFarm({ ...newFarm, zonesText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddFarm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
              >
                Create Farm Site
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Specimen Modal */}
      {showAddSpecimen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveSpecimen}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-semibold text-slate-900">Add Botanical Specimen Lot</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Common Name</label>
                <input
                  required
                  value={newSpecimen.commonName}
                  onChange={(e) => setNewSpecimen({ ...newSpecimen, commonName: e.target.value })}
                  placeholder="e.g. English Lavender"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Botanical Name</label>
                <input
                  required
                  value={newSpecimen.botanicalName}
                  onChange={(e) => setNewSpecimen({ ...newSpecimen, botanicalName: e.target.value })}
                  placeholder="e.g. Lavandula angustifolia"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg italic"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Family</label>
                <input
                  value={newSpecimen.family}
                  onChange={(e) => setNewSpecimen({ ...newSpecimen, family: e.target.value })}
                  placeholder="e.g. Lamiaceae"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Classification</label>
                <select
                  value={newSpecimen.classification}
                  onChange={(e) =>
                    setNewSpecimen({ ...newSpecimen, classification: e.target.value as PlantClassification })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {CLASSIFICATIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Zone</label>
                <select
                  value={newSpecimen.zoneName}
                  onChange={(e) => setNewSpecimen({ ...newSpecimen, zoneName: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {activeFarm.zones.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={newSpecimen.quantity}
                  onChange={(e) => setNewSpecimen({ ...newSpecimen, quantity: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sunlight</label>
                <select
                  value={newSpecimen.sunlight}
                  onChange={(e) =>
                    setNewSpecimen({ ...newSpecimen, sunlight: e.target.value as PlantSpecimen['sunlight'] })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Full Sun">Full Sun</option>
                  <option value="Partial Shade">Partial Shade</option>
                  <option value="Full Shade">Full Shade</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Health Status</label>
                <select
                  value={newSpecimen.healthStatus}
                  onChange={(e) =>
                    setNewSpecimen({
                      ...newSpecimen,
                      healthStatus: e.target.value as PlantSpecimen['healthStatus'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Thriving">Thriving</option>
                  <option value="Attention Needed">Attention Needed</option>
                  <option value="Quarantine">Quarantine</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Care Notes</label>
              <textarea
                rows={2}
                value={newSpecimen.careNotes}
                onChange={(e) => setNewSpecimen({ ...newSpecimen, careNotes: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddSpecimen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
              >
                Save Specimen Lot
              </button>
            </div>
          </form>
        </div>
      )}

      {qrModalItem && (
        <QRCodeModal
          title={qrModalItem.commonName}
          subtitle={`${qrModalItem.botanicalName} · ${qrModalItem.zoneName}`}
          qrPayload={JSON.stringify({
            lot: qrModalItem.qrCodeId,
            farm: activeFarm.name,
            botanical: qrModalItem.botanicalName,
            qty: qrModalItem.quantity,
          })}
          onClose={() => setQrModalItem(null)}
        />
      )}
    </div>
  );
};
