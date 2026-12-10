import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Activity,
  Bell,
  BookOpen,
  Compass,
  Grid,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Microscope,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from './lib/firebase';
import {
  enqueueOfflineMutation,
  getOfflineQueue,
  loadLocalWorkspaceSnapshot,
  saveLocalWorkspaceSnapshot,
  saveOfflineQueue,
} from './lib/offlineQueue';
import {
  getPushPermissionStatus,
  requestPushPermission,
  sendBrowserPushNotification,
  type AppNotification,
} from './lib/notifications';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  CareLogEntry,
  DiagnosticRecord,
  FarmSite,
  HorticultureNote,
  NurseryPlacement,
  OfflineQueuedMutation,
  PlantSpecimen,
  SensorReading,
} from './types/horticulture';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OverviewDashboard } from './components/OverviewDashboard';
import { AIDiagnosticsLab } from './components/AIDiagnosticsLab';
import { SensorsAndYieldPanel } from './components/SensorsAndYieldPanel';
import { LandscapeStudio } from './components/LandscapeStudio';
import { NurseryPlanner } from './components/NurseryPlanner';
import { CatalogAndJournal } from './components/CatalogAndJournal';
import {
  AIAssistantOrb,
  type AIModelOption,
  type AssistantAction,
} from './components/AIAssistantOrb';
import {
  exportFullReportJSON,
  exportPrintableAuditHTML,
  exportSpecimensCSV,
  exportTelemetryCSV,
} from './lib/exportReports';

type NavTab = 'overview' | 'diagnostics' | 'sensors' | 'landscape' | 'nursery' | 'catalog';

const DEFAULT_FARMS: FarmSite[] = [
  {
    id: 'farm-oakwood-main',
    ownerId: 'local-operator',
    name: 'Oakwood Commercial Nursery',
    location: 'Valley Sector 2 · Glasshouse & Field Blocks',
    areaSqm: 2400,
    climateZone: 'USDA 9b · Temperate',
    soilType: 'Well-Drained Sandy Loam',
    primaryPurpose: 'Commercial Nursery',
    zones: ['Zone A - Glasshouse', 'Zone B - Propagation', 'Zone C - Open Field'],
  },
];

const DEFAULT_SPECIMENS: PlantSpecimen[] = [
  {
    id: 'spec-olive-01',
    ownerId: 'local-operator',
    farmId: 'farm-oakwood-main',
    zoneName: 'Zone C - Open Field',
    commonName: 'Mediterranean Olive Tree',
    botanicalName: 'Olea europaea',
    family: 'Oleaceae',
    classification: 'Tree',
    quantity: 18,
    sunlight: 'Full Sun',
    waterNeeds: 'Low',
    soilPhRange: '6.5 - 8.0',
    healthStatus: 'Thriving',
    uses: ['Courtyard Focal', 'Architectural Screen'],
    careNotes: 'Late winter structural prune; deep drip cycle every 5 days.',
    qrCodeId: 'MUMKU-OLEA-018',
  },
  {
    id: 'spec-tomato-02',
    ownerId: 'local-operator',
    farmId: 'farm-oakwood-main',
    zoneName: 'Zone A - Glasshouse',
    commonName: 'Greenhouse Cluster Tomato',
    botanicalName: 'Solanum lycopersicum',
    family: 'Solanaceae',
    classification: 'Vegetable/Herb',
    quantity: 140,
    sunlight: 'Full Sun',
    waterNeeds: 'High',
    soilPhRange: '6.0 - 6.8',
    healthStatus: 'Thriving',
    uses: ['Commercial Harvest', 'Controlled-Environment Crop'],
    careNotes: 'Keep VPD 0.8-1.2 kPa and EC 2.3 mS/cm during fruit fill.',
    qrCodeId: 'MUMKU-SOLA-140',
  },
];

export default function App() {
  const browserOnline = useOnlineStatus();
  const [offlineFieldOverride, setOfflineFieldOverride] = useState(false);
  const isOnline = browserOnline && !offlineFieldOverride;

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [farms, setFarms] = useState<FarmSite[]>(() => {
    const snap = loadLocalWorkspaceSnapshot<{ farms?: FarmSite[] }>({});
    return Array.isArray(snap.farms) && snap.farms.length > 0 ? snap.farms : DEFAULT_FARMS;
  });
  const [activeFarmId, setActiveFarmId] = useState<string>(farms[0]?.id || 'farm-oakwood-main');
  const [specimens, setSpecimens] = useState<PlantSpecimen[]>(() => {
    const snap = loadLocalWorkspaceSnapshot<{ specimens?: PlantSpecimen[] }>({});
    return Array.isArray(snap.specimens) ? snap.specimens : DEFAULT_SPECIMENS;
  });
  const [careLogs, setCareLogs] = useState<CareLogEntry[]>(() => {
    const snap = loadLocalWorkspaceSnapshot<{ careLogs?: CareLogEntry[] }>({});
    return Array.isArray(snap.careLogs) ? snap.careLogs : [];
  });
  const [notes, setNotes] = useState<HorticultureNote[]>(() => {
    const snap = loadLocalWorkspaceSnapshot<{ notes?: HorticultureNote[] }>({});
    return Array.isArray(snap.notes) ? snap.notes : [];
  });
  const [diagnostics, setDiagnostics] = useState<DiagnosticRecord[]>(() => {
    const snap = loadLocalWorkspaceSnapshot<{ diagnostics?: DiagnosticRecord[] }>({});
    return Array.isArray(snap.diagnostics) ? snap.diagnostics : [];
  });
  const [nurseryPlacements, setNurseryPlacements] = useState<NurseryPlacement[]>(() => {
    const snap = loadLocalWorkspaceSnapshot<{ nurseryPlacements?: NurseryPlacement[] }>({});
    return Array.isArray(snap.nurseryPlacements) ? snap.nurseryPlacements : [];
  });

  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedMutation[]>(() => getOfflineQueue());
  const [syncing, setSyncing] = useState(false);

  // Sensors & Alerts
  const [telemetryByFarm, setTelemetryByFarm] = useState<Record<string, SensorReading[]>>({});
  const [streamingByFarm, setStreamingByFarm] = useState<Record<string, boolean>>({});
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pushStatus, setPushStatus] = useState<NotificationPermission | 'unsupported'>(() =>
    getPushPermissionStatus()
  );

  // Multi-provider AI Model State
  const [aiModels, setAiModels] = useState<AIModelOption[]>([
    {
      id: 'auto',
      provider: 'auto',
      model: 'auto',
      label: 'Auto Failover (Gemini → Groq → NVIDIA)',
      supportsVision: true,
      configured: true,
    },
  ]);
  const [selectedModel, setSelectedModel] = useState<string>(
    () => localStorage.getItem('mumku_ai_model') || 'auto'
  );

  useEffect(() => {
    localStorage.setItem('mumku_ai_model', selectedModel);
  }, [selectedModel]);

  useEffect(() => {
    fetch('/api/ai/models')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.models) && data.models.length > 0) {
          setAiModels(data.models);
        }
      })
      .catch(() => {
        // Offline mode keeps current list
      });
  }, []);

  const activeFarm = farms.find((f) => f.id === activeFarmId) || farms[0] || DEFAULT_FARMS[0];

  const pushAlert = useCallback(
    (title: string, body: string, severity: AppNotification['severity']) => {
      const entry: AppNotification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        severity,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        read: false,
      };
      setNotifications((prev) => [entry, ...prev].slice(0, 30));
      sendBrowserPushNotification(title, body);
    },
    []
  );

  // Persist local snapshot for offline remote field resilience
  useEffect(() => {
    saveLocalWorkspaceSnapshot({
      farms,
      specimens,
      careLogs,
      notes,
      diagnostics,
      nurseryPlacements,
    });
  }, [farms, specimens, careLogs, notes, diagnostics, nurseryPlacements]);

  // Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load Firestore data when authenticated
  const loadCloudData = useCallback(async (uid: string) => {
    try {
      const [farmsSnap, specSnap, careSnap, notesSnap, diagSnap, nursSnap] = await Promise.all([
        getDocs(query(collection(db, 'farms'), where('ownerId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'specimens'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'careLogs'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'horticultureNotes'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'diagnostics'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'nurseryPlacements'), where('ownerId', '==', uid), limit(100))),
      ]);

      const cloudFarms = farmsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FarmSite, 'id'>) }));
      if (cloudFarms.length > 0) {
        setFarms(cloudFarms);
        setActiveFarmId(cloudFarms[0].id);
      } else {
        // Provision initial farm doc for newly signed-in operator
        const firstFarm = DEFAULT_FARMS[0];
        await setDoc(doc(db, 'farms', firstFarm.id), {
          ...firstFarm,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFarms([{ ...firstFarm, ownerId: uid }]);
      }

      setSpecimens(specSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlantSpecimen, 'id'>) })));
      setCareLogs(careSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CareLogEntry, 'id'>) })));
      setNotes(notesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HorticultureNote, 'id'>) })));
      setDiagnostics(diagSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DiagnosticRecord, 'id'>) })));
      setNurseryPlacements(nursSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NurseryPlacement, 'id'>) })));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'farms');
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      loadCloudData(user.uid);
    }
  }, [authReady, user, loadCloudData]);

  // Flush offline mutation queue when back online & authenticated
  const flushOfflineQueue = useCallback(async () => {
    if (!isOnline || !user) return;
    const pending = getOfflineQueue();
    if (pending.length === 0) return;

    setSyncing(true);
    const remaining: OfflineQueuedMutation[] = [];
    for (const item of pending) {
      try {
        if (item.operation === 'create' && item.docId) {
          await setDoc(doc(db, item.collectionName, item.docId), {
            ...item.payload,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            ...(item.collectionName === 'farms' || item.collectionName === 'specimens' || item.collectionName === 'horticultureNotes'
              ? { updatedAt: serverTimestamp() }
              : {}),
          });
        } else if (item.operation === 'update' && item.docId) {
          await updateDoc(doc(db, item.collectionName, item.docId), {
            ...item.payload,
          });
        } else if (item.operation === 'delete' && item.docId) {
          await deleteDoc(doc(db, item.collectionName, item.docId));
        }
      } catch {
        remaining.push(item);
      }
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    setSyncing(false);
    if (remaining.length === 0) {
      pushAlert('Offline Field Sync Complete', `Synced ${pending.length} field record(s) to cloud.`, 'info');
    }
  }, [isOnline, user, pushAlert]);

  useEffect(() => {
    flushOfflineQueue();
  }, [flushOfflineQueue]);

  // Initial telemetry fetch & SSE subscription
  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    fetch(`/api/sensors/latest?farmId=${encodeURIComponent(activeFarm.id)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.readings)) {
          setTelemetryByFarm((prev) => ({ ...prev, [activeFarm.id]: data.readings }));
        }
        setStreamingByFarm((prev) => ({ ...prev, [activeFarm.id]: Boolean(data.streamingActive) }));
      })
      .catch(() => {
        // Offline / server unavailable fallback
      });

    const evtSource = new EventSource('/api/sensors/stream');
    evtSource.onmessage = (event) => {
      try {
        const packet = JSON.parse(event.data) as SensorReading;
        setTelemetryByFarm((prev) => {
          const existing = prev[packet.farmId] ?? [];
          return { ...prev, [packet.farmId]: [...existing.slice(-119), packet] };
        });
        if (packet.alerts && packet.alerts.length > 0) {
          pushAlert('Sensor Threshold Alert', `${packet.zoneId}: ${packet.alerts[0]}`, 'warning');
        }
      } catch {
        // ignore malformed packet
      }
    };

    return () => {
      cancelled = true;
      evtSource.close();
    };
  }, [activeFarm.id, isOnline, pushAlert]);

  // Unified Cloud + Offline Persistence Helper
  const persistCreate = async (collectionName: string, docId: string, payload: Record<string, unknown>) => {
    const uid = user?.uid || 'local-operator';
    const cleanEntries = Object.entries({ ...payload, ownerId: uid }).filter(([, v]) => v !== undefined);
    const fullPayload = Object.fromEntries(cleanEntries);
    if (user && isOnline) {
      try {
        await setDoc(doc(db, collectionName, docId), {
          ...fullPayload,
          createdAt: serverTimestamp(),
          ...(collectionName === 'farms' || collectionName === 'specimens' || collectionName === 'horticultureNotes'
            ? { updatedAt: serverTimestamp() }
            : {}),
        });
      } catch (err) {
        if (err instanceof Error && err.message.includes('permission')) {
          handleFirestoreError(err, OperationType.CREATE, `${collectionName}/${docId}`);
        }
        setOfflineQueue(enqueueOfflineMutation({ collectionName, operation: 'create', docId, payload: fullPayload }));
      }
    } else if (user) {
      setOfflineQueue(enqueueOfflineMutation({ collectionName, operation: 'create', docId, payload: fullPayload }));
    }
  };

  const persistUpdate = async (collectionName: string, docId: string, payload: Record<string, unknown>) => {
    if (user && isOnline) {
      try {
        await updateDoc(doc(db, collectionName, docId), payload);
      } catch (err) {
        if (err instanceof Error && err.message.includes('permission')) {
          handleFirestoreError(err, OperationType.UPDATE, `${collectionName}/${docId}`);
        }
        setOfflineQueue(enqueueOfflineMutation({ collectionName, operation: 'update', docId, payload }));
      }
    } else if (user) {
      setOfflineQueue(enqueueOfflineMutation({ collectionName, operation: 'update', docId, payload }));
    }
  };

  const persistDelete = async (collectionName: string, docId: string) => {
    if (user && isOnline) {
      try {
        await deleteDoc(doc(db, collectionName, docId));
      } catch (err) {
        if (err instanceof Error && err.message.includes('permission')) {
          handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${docId}`);
        }
        setOfflineQueue(enqueueOfflineMutation({ collectionName, operation: 'delete', docId, payload: {} }));
      }
    } else if (user) {
      setOfflineQueue(enqueueOfflineMutation({ collectionName, operation: 'delete', docId, payload: {} }));
    }
  };

  // Domain Handlers
  const handleCreateFarm = async (input: Omit<FarmSite, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    const id = `farm-${Date.now().toString(36)}`;
    const record: FarmSite = { id, ownerId: user?.uid || 'local-operator', ...input };
    setFarms((prev) => [...prev, record]);
    setActiveFarmId(id);
    await persistCreate('farms', id, input);
  };

  const handleCreateSpecimen = async (input: Omit<PlantSpecimen, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    const id = `spec-${Date.now().toString(36)}`;
    const record: PlantSpecimen = { id, ownerId: user?.uid || 'local-operator', ...input };
    setSpecimens((prev) => [record, ...prev]);
    await persistCreate('specimens', id, input);
  };

  const handleDeleteSpecimen = async (id: string) => {
    setSpecimens((prev) => prev.filter((s) => s.id !== id));
    await persistDelete('specimens', id);
  };

  const handleCreateCareLog = async (input: Omit<CareLogEntry, 'id' | 'ownerId' | 'createdAt'>) => {
    const id = `care-${Date.now().toString(36)}`;
    const record: CareLogEntry = { id, ownerId: user?.uid || 'local-operator', ...input };
    setCareLogs((prev) => [record, ...prev]);
    await persistCreate('careLogs', id, input);
  };

  const handleToggleCareComplete = async (id: string, completed: boolean) => {
    setCareLogs((prev) => prev.map((c) => (c.id === id ? { ...c, completed } : c)));
    await persistUpdate('careLogs', id, { completed });
  };

  const handleCreateNote = async (input: Omit<HorticultureNote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    const id = `note-${Date.now().toString(36)}`;
    const record: HorticultureNote = { id, ownerId: user?.uid || 'local-operator', ...input };
    setNotes((prev) => [record, ...prev]);
    await persistCreate('horticultureNotes', id, input);
  };

  const handleDeleteNote = async (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    await persistDelete('horticultureNotes', id);
  };

  const handleSaveDiagnostic = async (input: Omit<DiagnosticRecord, 'id' | 'ownerId' | 'createdAt'>) => {
    const id = `diag-${Date.now().toString(36)}`;
    const record: DiagnosticRecord = { id, ownerId: user?.uid || 'local-operator', ...input };
    setDiagnostics((prev) => [record, ...prev]);
    await persistCreate('diagnostics', id, input);
  };

  const handleCreatePlacement = async (input: Omit<NurseryPlacement, 'id' | 'ownerId' | 'createdAt'>) => {
    const id = `nurs-${Date.now().toString(36)}`;
    const record: NurseryPlacement = { id, ownerId: user?.uid || 'local-operator', ...input };
    setNurseryPlacements((prev) => [...prev, record]);
    await persistCreate('nurseryPlacements', id, input);
  };

  const handleUpdatePlacementStatus = async (id: string, readinessStatus: NurseryPlacement['readinessStatus']) => {
    setNurseryPlacements((prev) => prev.map((p) => (p.id === id ? { ...p, readinessStatus } : p)));
    await persistUpdate('nurseryPlacements', id, { readinessStatus });
  };

  const handleDeletePlacement = async (id: string) => {
    setNurseryPlacements((prev) => prev.filter((p) => p.id !== id));
    await persistDelete('nurseryPlacements', id);
  };

  const handleToggleProbeStream = async (enabled: boolean) => {
    const res = await fetch('/api/sensors/probe-toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ farmId: activeFarm.id, enabled }),
    });
    const data = await res.json();
    setStreamingByFarm((prev) => ({ ...prev, [activeFarm.id]: Boolean(data.streamingActive) }));
  };

  const handleSendManualReading = async (payload: {
    zoneId: string;
    deviceId: string;
    soilMoisturePct: number;
    soilTempC: number;
    airTempC: number;
    humidityPct: number;
    lightPar: number;
    ecMsCm: number;
    soilPh: number;
  }) => {
    const res = await fetch('/api/sensors/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId: activeFarm.id,
        ...payload,
        source: 'hardware_webhook',
      }),
    });
    const data = await res.json();
    if (data.packet) {
      setTelemetryByFarm((prev) => {
        const list = prev[activeFarm.id] ?? [];
        return { ...prev, [activeFarm.id]: [...list.slice(-119), data.packet] };
      });
    }
  };

  const handleEnablePush = async () => {
    const status = await requestPushPermission();
    setPushStatus(status);
    if (status === 'granted') {
      pushAlert('Push Notifications Enabled', 'Mumku will alert you on severe plant diseases and sensor threshold breaches.', 'info');
    }
  };

  const executeAssistantActions = async (actions: AssistantAction[]): Promise<string[]> => {
    const executed: string[] = [];
    for (const act of actions) {
      if (act.type === 'navigate_tab' && act.tab) {
        const validTabs: NavTab[] = ['overview', 'diagnostics', 'sensors', 'landscape', 'nursery', 'catalog'];
        if (validTabs.includes(act.tab as NavTab)) {
          setActiveTab(act.tab as NavTab);
          executed.push(`Switched to ${act.tab}`);
        }
      } else if (act.type === 'select_farm' && act.farmNameOrId) {
        const q = act.farmNameOrId.toLowerCase();
        const found = farms.find(
          (f) => f.id.toLowerCase() === q || f.name.toLowerCase().includes(q)
        );
        if (found) {
          setActiveFarmId(found.id);
          executed.push(`Selected farm ${found.name}`);
        }
      } else if (act.type === 'create_farm' && act.name) {
        await handleCreateFarm({
          name: act.name,
          location: act.location || 'Field Site',
          areaSqm: Number(act.areaSqm) || 1000,
          climateZone: act.climateZone || 'Temperate',
          soilType: act.soilType || 'Loam',
          primaryPurpose:
            (act.primaryPurpose as FarmSite['primaryPurpose']) || 'Commercial Nursery',
          zones: ['Zone A - Main Field', 'Zone B - Nursery'],
        });
        executed.push(`Created farm ${act.name}`);
      } else if (act.type === 'add_specimen' && act.commonName) {
        await handleCreateSpecimen({
          farmId: activeFarm.id,
          zoneName: act.zoneName || activeFarm.zones[0] || 'Zone A',
          commonName: act.commonName,
          botanicalName: act.botanicalName || act.commonName,
          family: 'Botanical',
          classification:
            (act.classification as PlantSpecimen['classification']) || 'Perennial',
          quantity: Math.max(1, Number(act.quantity) || 1),
          sunlight: (act.sunlight as PlantSpecimen['sunlight']) || 'Full Sun',
          waterNeeds: (act.waterNeeds as PlantSpecimen['waterNeeds']) || 'Moderate',
          soilPhRange: '6.0 - 7.0',
          healthStatus: 'Thriving',
          uses: ['Cultivated Stock'],
          careNotes: 'Added via Mumku AI assistant',
          qrCodeId: `MUMKU-${Date.now().toString(36).toUpperCase()}`,
        });
        executed.push(`Added ${act.quantity || 1} × ${act.commonName}`);
      } else if (act.type === 'log_care' && act.specimenName) {
        await handleCreateCareLog({
          farmId: activeFarm.id,
          specimenName: act.specimenName,
          actionType: (act.actionType as CareLogEntry['actionType']) || 'Watering',
          notes: act.notes || 'Scheduled via voice command',
          performedAt: new Date().toISOString().slice(0, 10),
          ...(act.nextDueDate ? { nextDueDate: act.nextDueDate } : {}),
          completed: false,
        });
        executed.push(`Logged ${act.actionType || 'Care'} for ${act.specimenName}`);
      } else if (act.type === 'add_note' && act.title) {
        await handleCreateNote({
          farmId: activeFarm.id,
          title: act.title,
          category: (act.category as HorticultureNote['category']) || 'General',
          content: act.content || act.title,
          pinned: Boolean(act.pinned),
        });
        executed.push(`Saved note "${act.title}"`);
      } else if (act.type === 'toggle_sensor_stream' && typeof act.enabled === 'boolean') {
        await handleToggleProbeStream(act.enabled);
        executed.push(act.enabled ? 'Started live sensor stream' : 'Stopped live sensor stream');
      } else if (act.type === 'toggle_offline_mode' && typeof act.enabled === 'boolean') {
        setOfflineFieldOverride(act.enabled);
        executed.push(act.enabled ? 'Enabled Offline Field Mode' : 'Disabled Offline Field Mode');
      } else if (act.type === 'export_report' && act.format) {
        const farmSpecs = specimens.filter((s) => s.farmId === activeFarm.id);
        const farmTel = telemetryByFarm[activeFarm.id] || [];
        if (act.format === 'inventory_csv') {
          exportSpecimensCSV(activeFarm, farmSpecs);
          executed.push('Exported Inventory CSV');
        } else if (act.format === 'telemetry_csv') {
          exportTelemetryCSV(activeFarm, farmTel);
          executed.push('Exported Telemetry CSV');
        } else if (act.format === 'audit_html') {
          exportPrintableAuditHTML({
            farm: activeFarm,
            specimens: farmSpecs,
            careLogs: careLogs.filter((c) => c.farmId === activeFarm.id),
            diagnostics: diagnostics.filter((d) => d.farmId === activeFarm.id),
            telemetry: farmTel,
          });
          executed.push('Exported Audit Report');
        } else if (act.format === 'json') {
          exportFullReportJSON({
            farm: activeFarm,
            specimens: farmSpecs,
            careLogs: careLogs.filter((c) => c.farmId === activeFarm.id),
            diagnostics: diagnostics.filter((d) => d.farmId === activeFarm.id),
            telemetry: farmTel,
          });
          executed.push('Exported JSON Backup');
        }
      }
    }
    return executed;
  };

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview & Multi-Farm', icon: LayoutDashboard },
    { id: 'diagnostics', label: 'AI Diagnostics & ID', icon: Microscope },
    { id: 'sensors', label: 'Sensors & Yield', icon: Activity },
    { id: 'landscape', label: 'Landscape Studio', icon: Compass },
    { id: 'nursery', label: 'Nursery Planner', icon: Grid },
    { id: 'catalog', label: 'Catalog & Journal', icon: BookOpen },
  ];

  const unreadAlerts = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[#F8FAF8] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-emerald-900 whitespace-nowrap shrink-0">
            Mumku
          </span>
        </div>

        <div className="p-4 border-b border-slate-100">
          <label className="block text-[11px] font-medium text-slate-500 mb-1.5">Active Farm / Site</label>
          <select
            value={activeFarm.id}
            onChange={(e) => setActiveFarmId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
          >
            {farms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div>
            <label htmlFor="sidebar-ai-model" className="block text-[11px] font-medium text-slate-500 mb-1">
              AI Model Engine
            </label>
            <select
              id="sidebar-ai-model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg truncate"
            >
              {aiModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {user.displayName || 'Horticulturist'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
              </div>
              <button
                onClick={signOutAccount}
                title="Sign out"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={signInWithGoogle}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In with Google Sync
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-72 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-emerald-900">Mumku</span>
              <button onClick={() => setMobileNavOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-100">
              <select
                value={activeFarm.id}
                onChange={(e) => setActiveFarmId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-medium border border-slate-200 rounded-lg"
              >
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg ${
                      activeTab === item.id ? 'bg-emerald-800 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              {user ? (
                <button
                  onClick={signOutAccount}
                  className="w-full py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Sign Out ({user.email})
                </button>
              ) : (
                <button
                  onClick={signInWithGoogle}
                  className="w-full py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  Sign In with Google Sync
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb Left — Functional Controls Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-900">{activeFarm.name}</span>
              <span className="mx-1.5">/</span>
              <span>{navItems.find((n) => n.id === activeTab)?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Offline Field Mode Toggle & Pending Sync */}
            <button
              onClick={() => setOfflineFieldOverride((v) => !v)}
              title="Toggle Remote Field Offline Mode"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                !isOnline
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-700" /> : <WifiOff className="w-3.5 h-3.5 text-amber-700" />}
              <span className="hidden sm:inline">{isOnline ? 'Online Sync' : 'Offline Field Mode'}</span>
              {offlineQueue.length > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-800">
                  ({offlineQueue.length})
                </span>
              )}
            </button>

            {offlineQueue.length > 0 && isOnline && user && (
              <button
                onClick={flushOfflineQueue}
                disabled={syncing}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync
              </button>
            )}

            {/* Notifications Center Popover */}
            <div className="relative">
              <button
                onClick={() => {
                  setAlertsOpen((v) => !v);
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                }}
                aria-label="Notifications and push alerts"
                className="relative p-2 text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Bell className="w-4 h-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 text-[10px] font-mono font-bold bg-red-600 text-white rounded-full flex items-center justify-center">
                    {unreadAlerts}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-4 z-40 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-slate-900">Field Alerts & Push</span>
                    {pushStatus !== 'granted' && pushStatus !== 'unsupported' && (
                      <button
                        onClick={handleEnablePush}
                        className="text-[11px] font-medium text-emerald-800 hover:underline"
                      >
                        Enable Push
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      No active sensor or pathology alerts.
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-2 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold text-slate-900">{n.title}</span>
                            <span className="font-mono text-[10px] text-slate-400">{n.timestamp}</span>
                          </div>
                          <p className="text-slate-600 mt-0.5">{n.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <PWAInstallButton />
          </div>
        </header>

        <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {!isOnline && (
            <div className="mb-6 border border-amber-300 bg-amber-50 rounded-xl px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Remote Field Offline Mode Active</strong> — Inventory, care logs, notes, and nursery placements continue working locally and queue automatically for sync.
              </span>
              {offlineQueue.length > 0 && (
                <span className="font-mono font-semibold tabular-nums">
                  {offlineQueue.length} queued change(s)
                </span>
              )}
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewDashboard
              farms={farms}
              activeFarm={activeFarm}
              onSelectFarm={setActiveFarmId}
              onCreateFarm={handleCreateFarm}
              specimens={specimens}
              onCreateSpecimen={handleCreateSpecimen}
              onDeleteSpecimen={handleDeleteSpecimen}
              careLogs={careLogs}
              diagnostics={diagnostics}
              telemetry={telemetryByFarm[activeFarm.id] || []}
              onNavigateTab={(t) => setActiveTab(t as NavTab)}
            />
          )}

          {activeTab === 'diagnostics' && (
            <AIDiagnosticsLab
              activeFarm={activeFarm}
              diagnostics={diagnostics}
              selectedModel={selectedModel}
              onSaveDiagnostic={handleSaveDiagnostic}
              onSavePlantToInventory={handleCreateSpecimen}
              onPushAlert={pushAlert}
            />
          )}

          {activeTab === 'sensors' && (
            <SensorsAndYieldPanel
              activeFarm={activeFarm}
              readings={telemetryByFarm[activeFarm.id] || []}
              streamingActive={Boolean(streamingByFarm[activeFarm.id])}
              selectedModel={selectedModel}
              onToggleProbeStream={handleToggleProbeStream}
              onSendManualReading={handleSendManualReading}
            />
          )}

          {activeTab === 'landscape' && (
            <LandscapeStudio activeFarm={activeFarm} selectedModel={selectedModel} />
          )}

          {activeTab === 'nursery' && (
            <NurseryPlanner
              activeFarm={activeFarm}
              placements={nurseryPlacements}
              onCreatePlacement={handleCreatePlacement}
              onUpdateStatus={handleUpdatePlacementStatus}
              onDeletePlacement={handleDeletePlacement}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogAndJournal
              activeFarm={activeFarm}
              careLogs={careLogs}
              notes={notes}
              onCreateCareLog={handleCreateCareLog}
              onToggleCareComplete={handleToggleCareComplete}
              onCreateNote={handleCreateNote}
              onDeleteNote={handleDeleteNote}
            />
          )}
        </main>
      </div>

      <AIAssistantOrb
        models={aiModels}
        selectedModel={selectedModel}
        onSelectModel={setSelectedModel}
        appContext={{
          activeTab,
          isOnline,
          farms: farms.map((f) => ({ id: f.id, name: f.name, areaSqm: f.areaSqm, zones: f.zones })),
          activeFarm,
          specimenCount: specimens.filter((s) => s.farmId === activeFarm.id).length,
          specimens: specimens
            .filter((s) => s.farmId === activeFarm.id)
            .slice(0, 12)
            .map((s) => ({
              commonName: s.commonName,
              botanicalName: s.botanicalName,
              quantity: s.quantity,
              zoneName: s.zoneName,
              healthStatus: s.healthStatus,
            })),
          latestTelemetry: (telemetryByFarm[activeFarm.id] || []).slice(-5),
          openCareTasks: careLogs.filter((c) => c.farmId === activeFarm.id && !c.completed).length,
          recentDiagnostics: diagnostics
            .filter((d) => d.farmId === activeFarm.id)
            .slice(0, 5)
            .map((d) => ({ plantName: d.plantName, diagnosisName: d.diagnosisName, severity: d.severity })),
        }}
        onExecuteActions={executeAssistantActions}
      />
    </div>
  );
}
