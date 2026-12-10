export type PlantClassification =
  | 'Tree'
  | 'Shrub'
  | 'Perennial'
  | 'Annual'
  | 'Turfgrass'
  | 'Succulent'
  | 'Climber'
  | 'Vegetable/Herb'
  | 'Fern/Palm';

export interface FarmSite {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  areaSqm: number;
  climateZone: string;
  soilType: string;
  primaryPurpose: 'Commercial Nursery' | 'Landscape Project' | 'Crop Production' | 'Botanical Estate';
  zones: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlantSpecimen {
  id: string;
  ownerId: string;
  farmId: string;
  zoneName: string;
  commonName: string;
  botanicalName: string;
  family: string;
  classification: PlantClassification;
  quantity: number;
  sunlight: 'Full Sun' | 'Partial Shade' | 'Full Shade';
  waterNeeds: 'Low' | 'Moderate' | 'High';
  soilPhRange: string;
  healthStatus: 'Thriving' | 'Attention Needed' | 'Quarantine';
  uses: string[];
  careNotes: string;
  lastWateredAt?: string;
  nextCareDueAt?: string;
  qrCodeId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CareLogEntry {
  id: string;
  ownerId: string;
  farmId: string;
  specimenId?: string;
  specimenName: string;
  actionType: 'Watering' | 'Fertilizing' | 'Pruning' | 'Pest Treatment' | 'Repotting' | 'Soil Amendment' | 'Harvest';
  notes: string;
  performedAt: string;
  nextDueDate?: string;
  completed: boolean;
  createdAt?: unknown;
}

export interface HorticultureNote {
  id: string;
  ownerId: string;
  farmId: string;
  title: string;
  category: 'Soil & Compost' | 'Frost & Weather' | 'Propagation' | 'Irrigation' | 'Pest Watch' | 'General';
  content: string;
  pinned: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiagnosticRecord {
  id: string;
  ownerId: string;
  farmId: string;
  plantName: string;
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
  createdAt?: unknown;
}

export interface NurseryPlacement {
  id: string;
  ownerId: string;
  farmId: string;
  bayName: string;
  row: number;
  col: number;
  plantName: string;
  botanicalName: string;
  microclimateZone: 'Full Sun Bench' | 'Filtered Shade' | 'Mist Propagation' | 'Hardening Off';
  potSize: string;
  lotQuantity: number;
  readinessStatus: 'Rooting' | 'Growing' | 'Ready for Dispatch';
  createdAt?: unknown;
}

export interface SensorReading {
  id: string;
  farmId: string;
  zoneId: string;
  deviceId: string;
  deviceName: string;
  source: 'hardware_webhook' | 'live_probe_stream' | 'manual_csv';
  timestamp: string;
  soilMoisturePct: number;
  soilTempC: number;
  airTempC: number;
  humidityPct: number;
  vpdKpa: number;
  lightPar: number;
  ecMsCm: number;
  soilPh: number;
  alerts: string[];
}

export interface YieldForecastResult {
  cropName: string;
  projectedYieldKg: number;
  yieldPerSqmKg: number;
  optimalHarvestWindow: string;
  confidencePercent: number;
  limitingFactors: string[];
  irrigationRecommendation: string;
  fertilizationAdjustment: string;
  summary: string;
}

export interface MechanicalPlanElement {
  id: string;
  label: string;
  type: 'lawn' | 'planting_bed' | 'pathway' | 'tree' | 'water_feature' | 'hardscape' | 'nursery_bench' | 'irrigation_line';
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  shape: 'rect' | 'circle' | 'polygon';
  rotationDeg: number;
  dimensionsLabel: string;
  plantSpecies: string;
  quantity: number;
}

export interface MechanicalPlanResult {
  planTitle: string;
  scaleRatio: string;
  totalAreaSqm: number;
  orientationNorthDeg: number;
  elements: MechanicalPlanElement[];
  irrigationSpecs: string;
  engineeringNotes: string[];
}

export interface BotanicalCatalogEntry {
  id: string;
  commonName: string;
  botanicalName: string;
  family: string;
  classification: PlantClassification;
  uses: string[];
  sunlight: 'Full Sun' | 'Partial Shade' | 'Full Shade';
  waterNeeds: 'Low' | 'Moderate' | 'High';
  soilPhRange: string;
  spacingCm: number;
  matureHeightCm: number;
  hardinessZones: string;
  careAndMaintenance: string;
  pestWatch: string;
}

export interface OfflineQueuedMutation {
  id: string;
  collectionName: string;
  operation: 'create' | 'update' | 'delete';
  docId?: string;
  payload: Record<string, unknown>;
  queuedAt: string;
}
