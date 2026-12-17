import {
  Anchor, BarChart3, Boxes, CheckCircle2, Clock, DoorOpen, FileSpreadsheet, LayoutDashboard,
  LayoutGrid, Map as MapIcon, Settings, ShieldCheck, Ship, Truck, UsersRound, Warehouse, XCircle, AlertTriangle
} from 'lucide-react';

// One icon per screen, so the tabs read the same in both languages.
export const NAV_ICONS: Record<string, typeof Truck> = {
  dashboard: LayoutDashboard,
  containers: Boxes,
  yard: LayoutGrid,
  map: MapIcon,
  gate: DoorOpen,
  vessels: Ship,
  people: UsersRound,
  warehouses: Warehouse,
  reports: BarChart3,
  import: FileSpreadsheet,
  audit: ShieldCheck,
  settings: Settings,
  profile: Settings
};

export const STATUS_ICONS: Record<string, typeof Truck> = {
  on_quay: Anchor,
  in_yard: Boxes,
  pending: Clock,
  delivered: CheckCircle2,
  ok: CheckCircle2,
  warn: AlertTriangle,
  error: XCircle
};

export const MOVE_ICONS: Record<string, typeof Truck> = {
  discharge: Anchor,
  gate_in: DoorOpen,
  yard_move: LayoutGrid,
  gate_out: Truck
};
