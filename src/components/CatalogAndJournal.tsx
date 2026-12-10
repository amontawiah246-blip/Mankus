import React, { useState } from 'react';
import { BookOpen, CalendarCheck, Check, NotebookPen, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { BOTANICAL_CATALOG } from '../data/botanicalCatalog';
import type {
  CareLogEntry,
  FarmSite,
  HorticultureNote,
  PlantClassification,
} from '../types/horticulture';

interface CatalogAndJournalProps {
  activeFarm: FarmSite;
  careLogs: CareLogEntry[];
  notes: HorticultureNote[];
  onCreateCareLog: (log: Omit<CareLogEntry, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onToggleCareComplete: (id: string, completed: boolean) => Promise<void>;
  onCreateNote: (note: Omit<HorticultureNote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

const CLASSIFICATION_FILTERS: ('All' | PlantClassification)[] = [
  'All',
  'Tree',
  'Shrub',
  'Perennial',
  'Turfgrass',
  'Succulent',
  'Climber',
  'Vegetable/Herb',
  'Fern/Palm',
];

export const CatalogAndJournal: React.FC<CatalogAndJournalProps> = ({
  activeFarm,
  careLogs,
  notes,
  onCreateCareLog,
  onToggleCareComplete,
  onCreateNote,
  onDeleteNote,
}) => {
  const [tab, setTab] = useState<'classifications' | 'care' | 'notes'>('classifications');
  const [classFilter, setClassFilter] = useState<'All' | PlantClassification>('All');
  const [search, setSearch] = useState('');

  // Care Log form
  const [careForm, setCareForm] = useState({
    specimenName: '',
    actionType: 'Watering' as CareLogEntry['actionType'],
    notes: '',
    performedAt: new Date().toISOString().slice(0, 10),
    nextDueDate: '',
  });

  // Note form
  const [noteForm, setNoteForm] = useState({
    title: '',
    category: 'Soil & Compost' as HorticultureNote['category'],
    content: '',
    pinned: false,
  });

  const filteredCatalog = BOTANICAL_CATALOG.filter((entry) => {
    const matchClass = classFilter === 'All' || entry.classification === classFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      entry.commonName.toLowerCase().includes(q) ||
      entry.botanicalName.toLowerCase().includes(q) ||
      entry.uses.some((u) => u.toLowerCase().includes(q));
    return matchClass && matchQuery;
  });

  const farmLogs = careLogs.filter((c) => c.farmId === activeFarm.id);
  const farmNotes = notes.filter((n) => n.farmId === activeFarm.id);

  const handleAddCare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careForm.specimenName.trim()) return;
    await onCreateCareLog({
      farmId: activeFarm.id,
      specimenName: careForm.specimenName.trim(),
      actionType: careForm.actionType,
      notes: careForm.notes.trim(),
      performedAt: careForm.performedAt,
      ...(careForm.nextDueDate ? { nextDueDate: careForm.nextDueDate } : {}),
      completed: false,
    });
    setCareForm({
      specimenName: '',
      actionType: 'Watering',
      notes: '',
      performedAt: new Date().toISOString().slice(0, 10),
      nextDueDate: '',
    });
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteForm.title.trim() || !noteForm.content.trim()) return;
    await onCreateNote({
      farmId: activeFarm.id,
      title: noteForm.title.trim(),
      category: noteForm.category,
      content: noteForm.content.trim(),
      pinned: noteForm.pinned,
    });
    setNoteForm({
      title: '',
      category: 'Soil & Compost',
      content: '',
      pinned: false,
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Botanical Classifications, Care Journal & Field Notes
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Plant classifications, landscape uses, maintenance schedules, care task reminders, and important horticulture notes
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => setTab('classifications')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'classifications' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Classifications & Care
          </button>
          <button
            onClick={() => setTab('care')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'care' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            Care Logs & Reminders
          </button>
          <button
            onClick={() => setTab('notes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'notes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <NotebookPen className="w-3.5 h-3.5" />
            Horticulture Notes
          </button>
        </div>
      </div>

      {/* TAB 1: CLASSIFICATIONS, USES, CARE & MAINTENANCE */}
      {tab === 'classifications' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CLASSIFICATION_FILTERS.map((c) => (
                <button
                  key={c}
                  onClick={() => setClassFilter(c)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    classFilter === c ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search species or use..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCatalog.map((sp) => (
              <article key={sp.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-xs font-medium text-emerald-800">
                      {sp.classification} · {sp.family} · {sp.hardinessZones}
                    </p>
                    <h3 className="mt-0.5 text-base font-semibold text-slate-900">{sp.commonName}</h3>
                    <p className="text-xs italic text-slate-500">{sp.botanicalName}</p>
                  </div>
                  <div className="text-right text-xs font-mono tabular-nums text-slate-600">
                    <span>Spacing {sp.spacingCm} cm</span>
                    <span className="block">pH {sp.soilPhRange}</span>
                  </div>
                </div>

                <div className="text-xs">
                  <span className="font-semibold text-slate-900">Uses: </span>
                  <span className="text-slate-600">{sp.uses.join(' · ')}</span>
                </div>
                <div className="text-xs">
                  <span className="font-semibold text-slate-900">Care & Maintenance: </span>
                  <span className="text-slate-600">{sp.careAndMaintenance}</span>
                </div>
                <div className="text-xs">
                  <span className="font-semibold text-amber-900">Pest Watch: </span>
                  <span className="text-slate-600">{sp.pestWatch}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: CARE LOGS & TASK REMINDERS */}
      {tab === 'care' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddCare}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="text-sm font-semibold text-slate-900">Log Care Task or Reminder</h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Plant / Zone</label>
                <input
                  required
                  value={careForm.specimenName}
                  onChange={(e) => setCareForm({ ...careForm, specimenName: e.target.value })}
                  placeholder="e.g. Zone A Olive Trees"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Care Action</label>
                <select
                  value={careForm.actionType}
                  onChange={(e) =>
                    setCareForm({ ...careForm, actionType: e.target.value as CareLogEntry['actionType'] })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Watering">Watering</option>
                  <option value="Fertilizing">Fertilizing</option>
                  <option value="Pruning">Pruning</option>
                  <option value="Pest Treatment">Pest Treatment</option>
                  <option value="Repotting">Repotting</option>
                  <option value="Soil Amendment">Soil Amendment</option>
                  <option value="Harvest">Harvest</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={careForm.performedAt}
                    onChange={(e) => setCareForm({ ...careForm, performedAt: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Next Reminder</label>
                  <input
                    type="date"
                    value={careForm.nextDueDate}
                    onChange={(e) => setCareForm({ ...careForm, nextDueDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Dosage / Notes</label>
                <textarea
                  rows={3}
                  value={careForm.notes}
                  onChange={(e) => setCareForm({ ...careForm, notes: e.target.value })}
                  placeholder="e.g. Applied 20-10-20 NPK at 1.8 EC, checked emitter flow..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Care Entry
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Care Schedule & History ({farmLogs.length})
              </h2>
            </div>
            {farmLogs.length === 0 ? (
              <p className="p-8 text-xs text-slate-500 text-center">
                No care logs recorded for {activeFarm.name} yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {farmLogs.map((log) => (
                  <div key={log.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <button
                        onClick={() => onToggleCareComplete(log.id, !log.completed)}
                        aria-label="Toggle task completion"
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                          log.completed
                            ? 'bg-emerald-800 border-emerald-800 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {log.completed && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div>
                        <p className={`text-xs font-semibold ${log.completed ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                          {log.actionType} · {log.specimenName}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">{log.notes || 'Standard care operation'}</p>
                      </div>
                    </div>
                    <div className="text-right text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                      <span>{log.performedAt}</span>
                      {log.nextDueDate && <span className="block text-amber-700">Due {log.nextDueDate}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: IMPORTANT HORTICULTURE NOTES (#7) */}
      {tab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddNote}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="text-sm font-semibold text-slate-900">Record Horticulture Field Note</h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Note Title</label>
                <input
                  required
                  value={noteForm.title}
                  onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })}
                  placeholder="e.g. Rainy Season Drainage Check"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={noteForm.category}
                  onChange={(e) =>
                    setNoteForm({ ...noteForm, category: e.target.value as HorticultureNote['category'] })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Soil & Compost">Soil & Compost</option>
                  <option value="Frost & Weather">Frost & Weather</option>
                  <option value="Propagation">Propagation</option>
                  <option value="Irrigation">Irrigation</option>
                  <option value="Pest Watch">Pest Watch</option>
                  <option value="General">General</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Important Details</label>
                <textarea
                  required
                  rows={4}
                  value={noteForm.content}
                  onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })}
                  placeholder="Document soil test pH findings, rooting hormone ratios, pruning timing, or client site notes..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noteForm.pinned}
                  onChange={(e) => setNoteForm({ ...noteForm, pinned: e.target.checked })}
                  className="accent-emerald-800"
                />
                Pin as critical reference note
              </label>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
            >
              Save Field Note
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            {farmNotes.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
                No horticulture notes saved for {activeFarm.name} yet.
              </div>
            ) : (
              farmNotes.map((note) => (
                <article key={note.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-emerald-800 flex items-center gap-1.5">
                        {note.pinned && <Pin className="w-3 h-3" />}
                        {note.category}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900 mt-0.5">{note.title}</h3>
                    </div>
                    <button
                      onClick={() => onDeleteNote(note.id)}
                      aria-label="Delete note"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                    {note.content}
                  </p>
                </article>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
