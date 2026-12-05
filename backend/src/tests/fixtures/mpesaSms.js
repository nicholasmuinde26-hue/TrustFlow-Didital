// M-Pesa SMS fixtures — anonymised variants of the formats Safaricom
// actually sends. Each entry: { name, sms, expect } where expect is the
// subset of ParsedMpesa fields the parser must get right (null fields are
// not asserted). `expect: null` means the parser must return null.
//
// NOTE: these are reconstructed from known format families, not captured
// from real handsets — widen this file with real anonymised samples before
// trusting the parser in production.

export const MPESA_SMS_FIXTURES = [
  {
    name: 'send money to phone number',
    sms: 'QGH7X2K9 Confirmed. Ksh500.00 sent to JOHN DOE 254712345678 on 12/1/26 at 2:30 PM.New M-PESA balance is Ksh12,345.00.',
    expect: { code: 'QGH7X2K9', direction: 'sent', amount: 500, counterparty: 'JOHN DOE 254712345678', date: '2026-01-12', time: '14:30', balance: 12345 },
  },
  {
    name: 'receive money from phone number',
    sms: 'You have received Ksh1,000.00 from 254798765432 on 12/1/26 at 10:15 AM. New M-PESA balance is Ksh13,345.00.',
    expect: { direction: 'received', amount: 1000, counterparty: '254798765432', date: '2026-01-12', time: '10:15', balance: 13345 },
  },
  {
    name: 'receive money with thousands separator',
    sms: 'You have received Ksh25,500.00 from M-PESA PAYBILL on 3/12/2026 at 9:05 AM. New M-PESA balance is Ksh38,845.00.',
    expect: { direction: 'received', amount: 25500, date: '2026-12-03', time: '09:05', balance: 38845 },
  },
  {
    name: 'pay bill (KPLC)',
    sms: 'QGH12345 Confirmed. You have paid Ksh200.00 to KPLC PREPAID on 12/1/26 at 9:00 AM.New M-PESA balance is Ksh13,145.00.',
    expect: { code: 'QGH12345', direction: 'paid', amount: 200, counterparty: 'KPLC PREPAID', date: '2026-01-12', time: '09:00', balance: 13145 },
  },
  {
    name: 'buy goods (till)',
    sms: 'QGH88888 Confirmed. You have paid Ksh1,250.00 to NAIVAS 552199 on 12/1/26 at 6:45 PM.New M-PESA balance is Ksh11,895.00.',
    expect: { direction: 'paid', amount: 1250, counterparty: 'NAIVAS 552199', time: '18:45' },
  },
  {
    name: 'withdraw from agent',
    sms: 'QGH99999 Confirmed. Ksh2,000.00 withdrawn from NAKUMATT HYPERMARKET on 12/1/26 at 11:00 AM.New M-PESA balance is Ksh9,895.00.',
    expect: { direction: 'withdrawn', amount: 2000, counterparty: 'NAKUMATT HYPERMARKET', balance: 9895 },
  },
  {
    name: 'airtime for self',
    sms: 'QGH55555 Confirmed. Ksh100.00 sent for Airtime on 12/1/26 at 8:00 AM.New M-PESA balance is Ksh9,795.00.',
    expect: { direction: 'airtime', amount: 100, balance: 9795 },
  },
  {
    name: 'airtime for another number',
    sms: 'QGH66666 Confirmed. Ksh50.00 Airtime purchase for 254700011122 on 12/1/26 at 8:15 AM.New M-PESA balance is Ksh9,745.00.',
    expect: { direction: 'airtime', amount: 50, counterparty: '254700011122' },
  },
  {
    name: 'send with decimal cents',
    sms: 'QGH77777 Confirmed. Ksh1,234.56 sent to AGENT KCB 987654321 on 15/12/26 at 4:05 PM.New M-PESA balance is Ksh8,510.44.',
    expect: { direction: 'sent', amount: 1234.56, counterparty: 'AGENT KCB 987654321', date: '2026-12-15', time: '16:05' },
  },
  {
    name: 'no transaction code variant',
    sms: 'Confirmed. Ksh750.00 sent to SUPERMARKET TILL 445566 on 20/12/26 at 1:20 PM.New M-PESA balance is Ksh7,760.44.',
    expect: { code: null, direction: 'sent', amount: 750 },
  },
  {
    name: 'unparseable — not a transaction',
    sms: 'Your M-PESA statement for November is now available. Dial *334# to view.',
    expect: null,
  },
  {
    name: 'unparseable — OTP not a transaction',
    sms: 'Your M-PESA OTP is 483920. It expires in 5 minutes. Do not share it with anyone.',
    expect: null,
  },
  {
    name: 'empty / junk input',
    sms: '',
    expect: null,
  },
];
