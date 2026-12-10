import React, { useState } from 'react';
import { Grid, Plus, QrCode, Trash2 } from 'lucide-react';
import type { FarmSite, NurseryPlacement } from '../types/horticulture';
import { QRCodeModal } from './QRCodeModal';

interface NurseryPlannerProps {
  activeFarm: FarmSite;
  placements: NurseryPlacement[];
  onCreatePlacement: (placement: Omit<NurseryPlacement, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onUpdateStatus: (id: string, readinessStatus: NurseryPlacement['readinessStatus']) => Promise<void>;
  onDeletePlacement: (id: string) => Promise<void>;
}

const BAYS = ['Bay A — Propagation', 'Bay B — Shadehouse', 'Bay C — Sun Hardening'];
const MICROCLIMATES: NurseryPlacement['microclimateZone'][] = [
  'Mist Propagation',
  'Filtered Shade',
  'Full Sun Bench',
  'Hardening Off',
];

export const NurseryPlanner: React.FC<NurseryPlannerProps> = ({
  activeFarm,
  placements,
  onCreatePlacement,
  onUpdateStatus,
  onDeletePlacement,
}) => {
  const [selectedBay, setSelectedBay] = useState(BAYS[0]);
  const [selectedSlot, setSelectedSlot] = useState<{ row: number; col: number } | null>(null);
  const [qrSlot, setQrSlot] = useState<NurseryPlacement | null>(null);

  const [form, setForm] = useState({
    plantName: '',
    botanicalName: '',
    microclimateZone: 'Filtered Shade' as NurseryPlacement['microclimateZone'],
    potSize: '3L Nursery Pot',
    lotQuantity: 48,
    readinessStatus: 'Growing' as NurseryPlacement['readinessStatus'],
  });

  const bayPlacements = placements.filter(
    (p) => p.farmId === activeFarm.id && p.bayName === selectedBay
  );

  const getSlotItem = (row: number, col: number) =>
    bayPlacements.find((p) => p.row === row && p.col === col);

  const handleAssignSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot || !form.plantName.trim()) return;
    await onCreatePlacement({
      farmId: activeFarm.id,
      bayName: selectedBay,
      row: selectedSlot.row,
      col: selectedSlot.col,
      plantName: form.plantName.trim(),
      botanicalName: form.botanicalName.trim() || form.plantName.trim(),
      microclimateZone: form.microclimateZone,
      potSize: form.potSize,
      lotQuantity: Math.max(1, Number(form.lotQuantity) || 1),
      readinessStatus: form.readinessStatus,
    });
    setSelectedSlot(null);
    setForm({
      plantName: '',
      botanicalName: '',
      microclimateZone: 'Filtered Shade',
      potSize: '3L Nursery Pot',
      lotQuantity: 48,
      readinessStatus: 'Growing',
    });
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Nursery Arrangement & Bench Placements
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Organize propagation trays, microclimate bench compatibility, pot spacing, and dispatch readiness across nursery bays
            </p>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {BAYS.map((bay) => (
              <button
                key={bay}
                onClick={() => {
                  setSelectedBay(bay);
                  setSelectedSlot(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 ${
                  selectedBay === bay
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {bay}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 min-h-[180px] bg-slate-100">
          <img
            src="/src/assets/images/nursery_propagation_bench_1796925453747.jpg"
            alt="Commercial nursery bench arrangement"
            className="w-full h-full object-cover lg:h-full"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>

      {/* 4x6 Nursery Bench Grid */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Grid className="w-4 h-4 text-emerald-700" />
              {selectedBay} — 24-Slot Bench Layout
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any empty bench slot to place a plant lot, or update readiness & print bench QR tags
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Occupancy: {bayPlacements.length}/24 benches ·{' '}
            {bayPlacements.reduce((s, p) => s + p.lotQuantity, 0)} plants
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[1, 2, 3, 4].map((row) =>
            [1, 2, 3, 4, 5, 6].map((col) => {
              const slotItem = getSlotItem(row, col);
              const isSelected = selectedSlot?.row === row && selectedSlot?.col === col;
              return (
                <div
                  key={`${row}-${col}`}
                  className={`border rounded-lg p-3 min-h-[124px] flex flex-col justify-between transition-colors ${
                    slotItem
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : isSelected
                      ? 'bg-slate-50 border-emerald-700'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>R{row}·C{col}</span>
                    {slotItem && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setQrSlot(slotItem)}
                          title="Print Bench QR"
                          className="p-1 text-slate-500 hover:text-slate-900"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeletePlacement(slotItem.id)}
                          title="Clear Bench"
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {slotItem ? (
                    <div className="space-y-1.5 mt-1">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 truncate" title={slotItem.plantName}>
                          {slotItem.plantName}
                        </p>
                        <p className="text-[11px] italic text-slate-500 truncate">
                          {slotItem.botanicalName}
                        </p>
                      </div>
                      <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                        {slotItem.lotQuantity} × {slotItem.potSize}
                      </p>
                      <select
                        value={slotItem.readinessStatus}
                        onChange={(e) =>
                          onUpdateStatus(
                            slotItem.id,
                            e.target.value as NurseryPlacement['readinessStatus']
                          )
                        }
                        className="w-full text-[11px] px-1.5 py-1 border border-slate-200 rounded bg-white text-slate-800"
                      >
                        <option value="Rooting">Rooting</option>
                        <option value="Growing">Growing</option>
                        <option value="Ready for Dispatch">Ready for Dispatch</option>
                      </select>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelectedSlot({ row, col })}
                      className="mt-2 flex-1 flex flex-col items-center justify-center gap-1 text-xs text-slate-500 hover:text-emerald-800"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Assign Lot</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {selectedSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleAssignSlot}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Assign Bench Slot R{selectedSlot.row} · C{selectedSlot.col} ({selectedBay})
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Plant Common Name</label>
                <input
                  required
                  value={form.plantName}
                  onChange={(e) => setForm({ ...form, plantName: e.target.value })}
                  placeholder="e.g. Littleleaf Boxwood"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Botanical Name</label>
                <input
                  value={form.botanicalName}
                  onChange={(e) => setForm({ ...form, botanicalName: e.target.value })}
                  placeholder="e.g. Buxus microphylla"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg italic"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Microclimate</label>
                  <select
                    value={form.microclimateZone}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        microclimateZone: e.target.value as NurseryPlacement['microclimateZone'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {MICROCLIMATES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Pot / Tray Size</label>
                  <input
                    value={form.potSize}
                    onChange={(e) => setForm({ ...form, potSize: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Lot Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={form.lotQuantity}
                    onChange={(e) => setForm({ ...form, lotQuantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Readiness</label>
                  <select
                    value={form.readinessStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        readinessStatus: e.target.value as NurseryPlacement['readinessStatus'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Rooting">Rooting</option>
                    <option value="Growing">Growing</option>
                    <option value="Ready for Dispatch">Ready for Dispatch</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
              >
                Place on Bench
              </button>
            </div>
          </form>
        </div>
      )}

      {qrSlot && (
        <QRCodeModal
          title={`${qrSlot.plantName} (${qrSlot.bayName})`}
          subtitle={`Row ${qrSlot.row} · Col ${qrSlot.col} · ${qrSlot.lotQuantity} × ${qrSlot.potSize}`}
          qrPayload={JSON.stringify({
            farm: activeFarm.name,
            bay: qrSlot.bayName,
            slot: `R${qrSlot.row}-C${qrSlot.col}`,
            botanical: qrSlot.botanicalName,
            qty: qrSlot.lotQuantity,
          })}
          onClose={() => setQrSlot(null)}
        />
      )}
    </div>
  );
};
