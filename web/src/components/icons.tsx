import { Scale, ShieldCheck,
  AlertTriangle, BarChart3, CalendarClock, CheckCircle2, ClipboardList, Clock,
  FileCheck2, FileSpreadsheet, LayoutDashboard, ListOrdered, Map as MapIcon, ScanLine, Truck,
  UserRound, XCircle
} from 'lucide-react';

// One icon per screen, so the tabs read the same in both languages.
export const NAV_ICONS: Record<string, typeof Truck> = {
  book: CalendarClock,
  analytics: BarChart3,
  bookings: ClipboardList,
  checkin: ScanLine,
  exceptions: AlertTriangle,
  reports: BarChart3,
  dashboard: LayoutDashboard,
  appointments: CalendarClock,
  queue: ListOrdered,
  customs: FileCheck2,
  import: FileSpreadsheet,
  map: MapIcon,
  audit: ShieldCheck,
  registry: Truck,
  weighbridge: Scale,
  users: UserRound,
  profile: UserRound
};

export const STATUS_ICONS: Record<string, typeof Truck> = {
  expected: Clock,
  permitted: CheckCircle2,
  exception: AlertTriangle,
  rejected: XCircle,
  ok: CheckCircle2,
  warn: AlertTriangle,
  error: XCircle
};
