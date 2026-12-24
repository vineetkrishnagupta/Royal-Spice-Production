import type { PoolClient } from 'pg';
import { normalizePosSettings } from '../modules/restaurant/posSettings.js';
import { computeBusinessDate } from './businessDay.js';

export function formatSequenceCode(prefix: string, seqNumber: number, padDigits = 4): string {
  const cleanPrefix = (prefix || '').trim().toUpperCase() || 'SEQ';
  return `${cleanPrefix}-${String(Math.max(0, seqNumber)).padStart(padDigits, '0')}`;
}

export interface AllocatedOrderSequence {
  businessDate: string;
  dailyOrderNumber: number;
  orderSerialNumber: number;
  orderNumber: string;
  gstMode: 'cgst_sgst' | 'igst';
}

export interface AllocatedKotSequence {
  businessDate: string;
  dailyKotNumber: number;
  kotSerialNumber: number;
  kotNumber: string;
}

export interface TenantSequencePreview {
  businessDate: string;
  openingTime: string;
  closingTime: string;
  dayResetTime: string;
  nextOrderNumber: string;
  nextOrderDailyNumber: number;
  nextOrderSerial: number;
  nextKotNumber: string;
  nextKotDailyNumber: number;
  nextKotSerial: number;
  nextInvoiceNumber: string;
}

/**
 * Allocates the next daily (business-day resettable) and global 1-based (day-independent)
 * Order numbers under a row lock on restaurant_settings.
 */
export async function allocateOrderSequence(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date()
): Promise<AllocatedOrderSequence> {
  const settingsRes = await client.query<{
    order_prefix: string;
    order_seq_business_date: string | null;
    order_daily_seq: number;
    next_order_serial: number;
    timezone: string | null;
    gst_mode: 'cgst_sgst' | 'igst';
    pos_settings: unknown;
  }>(
    `SELECT order_prefix,
            TO_CHAR(order_seq_business_date, 'YYYY-MM-DD') AS order_seq_business_date,
            order_daily_seq,
            next_order_serial,
            timezone,
            gst_mode,
            pos_settings
     FROM restaurant_settings
     WHERE tenant_id = $1
     FOR UPDATE`,
    [tenantId]
  );

  const row = settingsRes.rows[0];
  const posSettings = normalizePosSettings(row.pos_settings);
  const businessDate = computeBusinessDate(now, posSettings.dayResetTime, row.timezone || 'Asia/Kolkata');
  const isSameBusinessDay = row.order_seq_business_date === businessDate;

  let dailyOrderNumber = isSameBusinessDay
    ? Number(row.order_daily_seq || posSettings.orderDailyStartNumber)
    : posSettings.orderDailyStartNumber;

  let orderNumber = formatSequenceCode(row.order_prefix || 'ORD', dailyOrderNumber);

  // Safeguard against mid-day manual start-number rewind or prefix collision on same business date
  const dupRes = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt
     FROM orders
     WHERE tenant_id = $1 AND business_date = $2::date AND order_number = $3`,
    [tenantId, businessDate, orderNumber]
  );
  if (Number(dupRes.rows[0]?.cnt || 0) > 0) {
    const maxRes = await client.query<{ max_daily: string | null }>(
      `SELECT MAX(daily_order_number)::text AS max_daily
       FROM orders
       WHERE tenant_id = $1 AND business_date = $2::date`,
      [tenantId, businessDate]
    );
    dailyOrderNumber = Math.max(dailyOrderNumber + 1, Number(maxRes.rows[0]?.max_daily || 0) + 1);
    orderNumber = formatSequenceCode(row.order_prefix || 'ORD', dailyOrderNumber);
  }

  const orderSerialNumber = Math.max(1, Number(row.next_order_serial ?? 1));
  const nextDailySeq = dailyOrderNumber + 1;
  const nextSerialSeq = orderSerialNumber + 1;

  await client.query(
    `UPDATE restaurant_settings
     SET order_seq_business_date = $1::date,
         order_daily_seq = $2,
         next_order_seq = $2,
         next_order_serial = $3
     WHERE tenant_id = $4`,
    [businessDate, nextDailySeq, nextSerialSeq, tenantId]
  );

  return {
    businessDate,
    dailyOrderNumber,
    orderSerialNumber,
    orderNumber,
    gstMode: row.gst_mode
  };
}

/**
 * Allocates `count` consecutive daily (business-day resettable) and global 1-based
 * (day-independent) KOT numbers under a row lock on restaurant_settings.
 */
export async function allocateKotSequences(
  client: PoolClient,
  tenantId: string,
  count: number,
  now: Date = new Date()
): Promise<AllocatedKotSequence[]> {
  if (count <= 0) return [];

  const settingsRes = await client.query<{
    kot_prefix: string;
    kot_seq_business_date: string | null;
    kot_daily_seq: number;
    next_kot_serial: number;
    timezone: string | null;
    pos_settings: unknown;
  }>(
    `SELECT kot_prefix,
            TO_CHAR(kot_seq_business_date, 'YYYY-MM-DD') AS kot_seq_business_date,
            kot_daily_seq,
            next_kot_serial,
            timezone,
            pos_settings
     FROM restaurant_settings
     WHERE tenant_id = $1
     FOR UPDATE`,
    [tenantId]
  );

  const row = settingsRes.rows[0];
  const posSettings = normalizePosSettings(row.pos_settings);
  const businessDate = computeBusinessDate(now, posSettings.dayResetTime, row.timezone || 'Asia/Kolkata');
  const isSameBusinessDay = row.kot_seq_business_date === businessDate;

  let nextDaily = isSameBusinessDay
    ? Number(row.kot_daily_seq || posSettings.kotDailyStartNumber)
    : posSettings.kotDailyStartNumber;

  const existingDayKots = await client.query<{ kot_number: string; daily_kot_number: number }>(
    `SELECT kot_number, daily_kot_number
     FROM kot_tickets
     WHERE tenant_id = $1 AND business_date = $2::date`,
    [tenantId, businessDate]
  );
  const usedKotNums = new Set(existingDayKots.rows.map((r) => r.kot_number));
  const maxDailyOnDay = existingDayKots.rows.reduce(
    (max, r) => Math.max(max, Number(r.daily_kot_number || 0)),
    0
  );

  let nextSerial = Math.max(1, Number(row.next_kot_serial ?? 1));
  const allocated: AllocatedKotSequence[] = [];
  const prefix = row.kot_prefix || 'KOT';

  for (let i = 0; i < count; i += 1) {
    let candidate = formatSequenceCode(prefix, nextDaily);
    if (usedKotNums.has(candidate)) {
      nextDaily = Math.max(nextDaily + 1, maxDailyOnDay + 1);
      candidate = formatSequenceCode(prefix, nextDaily);
      while (usedKotNums.has(candidate)) {
        nextDaily += 1;
        candidate = formatSequenceCode(prefix, nextDaily);
      }
    }
    usedKotNums.add(candidate);
    allocated.push({
      businessDate,
      dailyKotNumber: nextDaily,
      kotSerialNumber: nextSerial,
      kotNumber: candidate
    });
    nextDaily += 1;
    nextSerial += 1;
  }

  await client.query(
    `UPDATE restaurant_settings
     SET kot_seq_business_date = $1::date,
         kot_daily_seq = $2,
         next_kot_seq = $2,
         next_kot_serial = $3
     WHERE tenant_id = $4`,
    [businessDate, nextDaily, nextSerial, tenantId]
  );

  return allocated;
}

/**
 * Non-mutating read preview for Settings UI showing the current IST business date and
 * the next daily/serial numbers for Orders, KOTs, and uninterrupted Invoices.
 */
export async function getTenantSequencePreview(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date()
): Promise<TenantSequencePreview> {
  const res = await client.query<{
    order_prefix: string;
    order_seq_business_date: string | null;
    order_daily_seq: number;
    next_order_serial: number;
    kot_prefix: string;
    kot_seq_business_date: string | null;
    kot_daily_seq: number;
    next_kot_serial: number;
    invoice_prefix: string;
    next_invoice_seq: number;
    timezone: string | null;
    pos_settings: unknown;
  }>(
    `SELECT order_prefix,
            TO_CHAR(order_seq_business_date, 'YYYY-MM-DD') AS order_seq_business_date,
            order_daily_seq,
            next_order_serial,
            kot_prefix,
            TO_CHAR(kot_seq_business_date, 'YYYY-MM-DD') AS kot_seq_business_date,
            kot_daily_seq,
            next_kot_serial,
            invoice_prefix,
            next_invoice_seq,
            timezone,
            pos_settings
     FROM restaurant_settings
     WHERE tenant_id = $1`,
    [tenantId]
  );

  const row = res.rows[0];
  const posSettings = normalizePosSettings(row?.pos_settings);
  const businessDate = computeBusinessDate(now, posSettings.dayResetTime, row?.timezone || 'Asia/Kolkata');

  const nextOrderDailyNumber =
    row?.order_seq_business_date === businessDate
      ? Number(row.order_daily_seq || posSettings.orderDailyStartNumber)
      : posSettings.orderDailyStartNumber;
  const nextOrderSerial = Math.max(1, Number(row?.next_order_serial ?? 1));

  const nextKotDailyNumber =
    row?.kot_seq_business_date === businessDate
      ? Number(row.kot_daily_seq || posSettings.kotDailyStartNumber)
      : posSettings.kotDailyStartNumber;
  const nextKotSerial = Math.max(1, Number(row?.next_kot_serial ?? 1));

  return {
    businessDate,
    openingTime: posSettings.openingTime,
    closingTime: posSettings.closingTime,
    dayResetTime: posSettings.dayResetTime,
    nextOrderNumber: formatSequenceCode(row?.order_prefix || 'ORD', nextOrderDailyNumber),
    nextOrderDailyNumber,
    nextOrderSerial,
    nextKotNumber: formatSequenceCode(row?.kot_prefix || 'KOT', nextKotDailyNumber),
    nextKotDailyNumber,
    nextKotSerial,
    nextInvoiceNumber: formatSequenceCode(row?.invoice_prefix || 'INV', Number(row?.next_invoice_seq || 1), 5)
  };
}
