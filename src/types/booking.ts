export type AppLanguage = 'en' | 'ur';
export type BookingStatus = 'Confirmed' | 'Pending' | 'Cancelled';
export type AgeGroup = 'Adult' | 'Child' | 'Infant';
export type HotelCity = 'Makkah' | 'Madinah';
export type FlightDirection = 'departure' | 'return';

export interface FlightData {
  id: string;
  direction: FlightDirection;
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
  passportNumber: string;
  dateOfBirth: string;
  ageGroup: AgeGroup;
  childWithoutBed: boolean;
  visaNumber: string;
  visaIssueDate: string;
  groupCode: string;
  mofaDate: string;
}

export interface BookingRecord {
  id: string;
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
  airport: string;
  sector: string;
  flightNumber: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  pnr: string;
}

export interface PublicVerificationPilgrim {
  order: number;
  pilgrimName: string;
  passportMasked: string;
  visaMasked: string;
  ageGroup: AgeGroup;
  childWithoutBed: boolean;
  groupCode: string;
}

export interface PublicVerificationData {
  voucherNumber: string;
  agencyName: string;
  creationDate: string;
  groupHeadName: string;
  groupHeadPhone?: string;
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
  pilgrims?: PublicVerificationPilgrim[];
  updatedAt?: unknown;
}

export type AppView = 'dashboard' | 'vouchers' | 'form' | 'preview';
