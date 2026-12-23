export type AppLanguage = 'en' | 'ur';
export type BookingStatus = 'Confirmed' | 'Pending' | 'Cancelled';
export type AgeGroup = 'Adult' | 'Child' | 'Infant';
export type PassengerGender = 'Male' | 'Female' | 'Other' | '';
export type HotelCity = 'Makkah' | 'Madinah';
export type FlightDirection = 'departure' | 'return';
export type StaffRole = 'admin' | 'staff';
export type VerificationAccessAction = 'view_full' | 'export_pdf' | 'print';

export interface FlightData {
  id: string;
  direction: FlightDirection;
  airlineName?: string;
  airport: string;
  sector: string;
  flightNumber: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  pnr: string;
}

export interface AccommodationEntry {
  id: string;
  order: number;
  packageName: string;
  city: HotelCity;
  hotelName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  roomType: string;
}

export interface TransportationEntry {
  id: string;
  order: number;
  transporter: string;
  route: string;
  transportType: string;
}

export interface PilgrimEntry {
  id: string;
  order: number;
  pilgrimName: string;
  fatherName?: string;
  gender?: PassengerGender;
  passportNumber: string;
  passportExpiryDate?: string;
  nationality?: string;
  dateOfBirth: string;
  ageGroup: AgeGroup;
  childWithoutBed: boolean;
  visaNumber: string;
  visaStatus?: string;
  visaIssueDate: string;
  groupCode: string;
  mofaDate: string;
}

export interface BookingRecord {
  id: string;
  agencyName?: string;
  voucherNumber: string;
  creationDate: string;
  groupCode: string;
  bookingReference: string;
  verificationId: string;
  adults: number;
  children: number;
  infants: number;
  totalPilgrims: number;
  arrivalDate: string;
  departureDate: string;
  totalNights: number;
  ziyarat: string;
  groupHeadName: string;
  groupHeadPhone: string;
  groupHeadWhatsapp?: string;
  remarks: string;
  urduInstructions?: string;
  status: BookingStatus;
  language: AppLanguage;
  pilgrimCount: number;
  accommodationCount: number;
  transportCount: number;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookingFormState {
  id?: string;
  agencyName?: string;
  voucherNumber: string;
  creationDate: string;
  groupCode: string;
  bookingReference: string;
  verificationId: string;
  adults: number;
  children: number;
  infants: number;
  totalPilgrims: number;
  arrivalDate: string;
  departureDate: string;
  totalNights: number;
  ziyarat: string;
  groupHeadName: string;
  groupHeadPhone: string;
  groupHeadWhatsapp?: string;
  remarks: string;
  urduInstructions: string;
  status: BookingStatus;
  language: AppLanguage;
  departureFlight: FlightData;
  returnFlight: FlightData;
  accommodations: AccommodationEntry[];
  transportation: TransportationEntry[];
  pilgrims: PilgrimEntry[];
}

export interface FlightSummary {
  airlineName?: string;
  airport: string;
  sector: string;
  flightNumber: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  pnr: string;
}

export interface PublicVerificationData {
  bookingId?: string;
  voucherNumber: string;
  agencyName: string;
  creationDate: string;
  groupHeadName: string;
  groupHeadPhone?: string;
  groupHeadWhatsapp?: string;
  groupCode?: string;
  bookingReference?: string;
  adults: number;
  children: number;
  infants: number;
  totalPilgrims: number;
  arrivalDate: string;
  departureDate: string;
  totalNights: number;
  ziyarat: string;
  remarks?: string;
  urduInstructions?: string;
  language?: AppLanguage;
  status: BookingStatus;
  departureFlight: FlightSummary;
  returnFlight: FlightSummary;
  accommodations: Array<{
    packageName: string;
    city: HotelCity;
    hotelName: string;
    checkInDate: string;
    checkOutDate: string;
    nights: number;
    roomType: string;
  }>;
  transportation: Array<{
    transporter: string;
    route: string;
    transportType: string;
  }>;
  pilgrims?: PilgrimEntry[];
  updatedAt?: unknown;
}

export interface SyncErrorItem {
  bookingId: string;
  voucherNumber: string;
  reason: string;
}

export interface SyncReport {
  processed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  backfilledVerificationIds: number;
  duplicatesRemoved: number;
  errors: SyncErrorItem[];
  completedAt: string;
}

export interface VerificationAccessLog {
  id: string;
  verificationId: string;
  bookingId: string;
  voucherNumber: string;
  groupHeadName: string;
  action: VerificationAccessAction;
  staffUid: string;
  staffEmail: string;
  staffRole: StaffRole;
  passengerCount: number;
  accessedAt?: unknown;
}

export type AppView = 'dashboard' | 'vouchers' | 'form' | 'preview' | 'logs';
