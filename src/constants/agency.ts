export const AGENCY_INFO = {
  name: 'YOUTH BROTHERS Travel & Tours',
  nameUr: 'یوتھ برادرز ٹریول اینڈ ٹورز',
  managingDirector: 'Nadeem Khan',
  managingDirectorUr: 'ندیم خان',
  contact: '+966 51 014 0334',
  contactPk: '+92 335 5655552',
  office: 'Office #23/24, Cantt Market, Bannu, KPK, Pakistan.',
  officeUr: 'آفس نمبر 23/24، کینٹ مارکیٹ، بنوں، خیبر پختونخوا، پاکستان۔',
  logoUrl: '/assets/aistudio/Colorful_Youth_Brothers_Travel_Logo_31daa767.png',
  publicAppUrl: (
    (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined) ||
    'https://youthbrothers.vercel.app'
  ).replace(/\/+$/, ''),
  adminEmails: ['nadeembnp@gmail.com', 'engrasadn@gmail.com'] as const,
} as const;

export const FIELD_LIMITS = {
  voucherNumber: 32,
  creationDate: 20,
  groupCode: 64,
  bookingReference: 80,
  verificationId: 128,
  arrivalDate: 20,
  departureDate: 20,
  ziyarat: 120,
  groupHeadName: 160,
  groupHeadPhone: 60,
  remarks: 3000,
  urduInstructions: 4000,
  airport: 120,
  sector: 80,
  flightNumber: 40,
  date: 20,
  time: 20,
  pnr: 40,
  packageName: 100,
  hotelName: 200,
  roomType: 100,
  transporter: 160,
  route: 200,
  transportType: 100,
  pilgrimName: 160,
  passportNumber: 40,
  visaNumber: 60,
} as const;

export const DEFAULT_URDU_INSTRUCTIONS = [
  '1۔ ہوٹل سے خروج (چیک آؤٹ) کا وقت ظہر 12 بجے ہے۔ اور دخول (چیک اِن) کا وقت ظہر 02 بجے ہے۔',
  '2۔ اگر کسی بھی عمرہ زائر کو رہائش یا ٹرانسپورٹ واؤچر کے مطابق نہیں ملی تو عمرہ پیکج کی مدت کی میعاد میں ہی پاکستان میں اپنے ایجنٹ سے رابطہ کرے، بصورت دیگر پیکج کی میعاد ختم ہونے پر کمپنی ذمہ دار نہیں ہوگی۔',
  '3۔ بچے کے لیے BED کی صورت میں مکمل پیکج کی قیمت ادا کرنا پڑے گی۔',
  '4۔ پاسپورٹ سعودی عرب میں کمپنی کے پاس ہی رہے گا، جس دن پاکستان واپسی فلائٹ ہوگی، ایئرپورٹ پر واپس دیا جائے گا۔',
  '5۔ عمرہ زائر کو کسی بھی پریشانی کی صورت میں سعودی عرب میں ہمارے عملے سے واؤچر پر دیے گئے نمبروں پر رابطہ کریں۔',
  '6۔ فلائٹ سے 24 گھنٹے پہلے ہمارے اسٹاف سے رابطہ کریں۔ فلائٹ سے رہ جانے کی صورت میں حاجی خود ذمہ دار ہوگا۔',
  '7۔ ہوٹل فل ہونے کی صورت میں متبادل رہائش میں ٹھہرایا جائے گا۔',
  '8۔ حاجی صاحبان اپنے سامان کا خود ذمہ دار ہوگا۔',
  '9۔ حاجی کا مکہ سے مدینہ، مدینہ سے مکہ اور ہوٹل سے ہوائی اڈے روانگی سے 3 دن پہلے کمپنی کے نمائندے سے ٹرانسپورٹ کیلئے رابطہ کرنا لازم ہے بصورت دیگر حاجی اضافی ٹرانسپورٹ کے چارجز خود برداشت کرے گا۔',
].join('\n');
