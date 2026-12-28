const apiCacheRepository = require('../models/api-cache.repository');
const {
  ValidationError,
  NotFoundError,
  BadGatewayError,
  GatewayTimeoutError,
} = require('../lib/errors');

const DEFAULT_OPENFDA_BASE_URL = 'https://api.fda.gov/drug/label.json';
const DEFAULT_TIMEOUT_MS = 5000;
const CACHE_TTL_MINUTES = 10;
const CACHE_TTL_MS = CACHE_TTL_MINUTES * 60 * 1000;
const DRUG_QUERY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\s-]*$/;

// R8.6: In-memory response cache (Map with timestamp of request, >= 10 minutes TTL)
const memoryCache = new Map();

function firstString(value) {
  if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
    return value[0].trim();
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  return '';
}

function truncateText(text, maxLength = 240) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 3).trimEnd()}...`;
}

function validateDrugQuery(rawQuery) {
  const query = rawQuery === undefined || rawQuery === null ? '' : String(rawQuery).trim();

  if (query.length < 2 || query.length > 80) {
    throw new ValidationError('Drug search parameter "q" must be between 2 and 80 characters.', {
      q: 'Drug search parameter "q" must be between 2 and 80 characters.',
    });
  }

  if (!DRUG_QUERY_PATTERN.test(query)) {
    throw new ValidationError(
      'Drug search parameter "q" may only contain letters, digits, spaces, and hyphens.',
      {
        q: 'Use only letters, digits, spaces, and hyphens.',
      }
    );
  }

  return query.toLowerCase();
}

function cleanDrugLabelRecord(normalizedQuery, record) {
  const meta = record && typeof record.openfda === 'object' ? record.openfda : {};

  const warningSections = [
    'boxed_warning',
    'warnings',
    'warnings_and_cautions',
    'do_not_use',
    'ask_doctor',
    'stop_use',
  ];

  // Server-computed value #1: count of distinct FDA warning sections present on the label
  const warningCount = warningSections.reduce((count, section) => {
    return firstString(record[section]) ? count + 1 : count;
  }, 0);

  // Server-computed value #2: boolean prescription requirement derived from product_type
  const productTypes = Array.isArray(meta.product_type) ? meta.product_type : [];
  const requiresPrescription = productTypes.some((type) =>
    String(type).toUpperCase().includes('PRESCRIPTION')
  );

  // Return <= 10 cleaned fields with clear names (exact 10 fields)
  return {
    query: normalizedQuery,
    brandName: firstString(meta.brand_name) || 'Generic',
    genericName: firstString(meta.generic_name) || normalizedQuery,
    manufacturer: firstString(meta.manufacturer_name) || 'Unknown Manufacturer',
    route: firstString(meta.route) || 'ORAL',
    purpose: truncateText(
      firstString(record.purpose) ||
        firstString(record.indications_and_usage) ||
        'See official prescribing information.'
    ),
    warningsSummary: truncateText(
      firstString(record.boxed_warning) ||
        firstString(record.warnings) ||
        firstString(record.warnings_and_cautions) ||
        'Consult a physician before use.'
    ),
    warningCount,
    requiresPrescription,
    cached: false,
  };
}

async function lookupDrugLabel(rawQuery) {
  // 1. Validate user input BEFORE calling external API (400 Bad Request)
  const normalizedQuery = validateDrugQuery(rawQuery);
  const cacheKey = `openfda:drug:${normalizedQuery}`;

  // 2. Check in-memory Map cache (10-minute TTL)
  const memEntry = memoryCache.get(cacheKey);
  if (memEntry && Date.now() - memEntry.fetchedAt < CACHE_TTL_MS) {
    return {
      ...memEntry.payload,
      cached: true,
    };
  }

  // 3. Bonus (+0.5): Check PostgreSQL persistent api_cache table (survives restarts)
  const dbEntry = await apiCacheRepository.getFresh(cacheKey, CACHE_TTL_MINUTES);
  if (dbEntry && dbEntry.payload) {
    memoryCache.set(cacheKey, {
      payload: dbEntry.payload,
      fetchedAt: dbEntry.fetchedAt,
    });
    return {
      ...dbEntry.payload,
      cached: true,
    };
  }

  const baseUrl = process.env.OPENFDA_BASE_URL || DEFAULT_OPENFDA_BASE_URL;
  const apiKey = process.env.OPENFDA_API_KEY || '';
  const configuredTimeout = Number(process.env.OPENFDA_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(configuredTimeout) && configuredTimeout > 0
      ? configuredTimeout
      : DEFAULT_TIMEOUT_MS;

  let requestUrl;
  try {
    requestUrl = new URL(baseUrl);
  } catch (_err) {
    throw new BadGatewayError('Invalid external OPENFDA_BASE_URL configuration.');
  }

  const searchExpr = `openfda.generic_name:"${normalizedQuery}"+openfda.brand_name:"${normalizedQuery}"`;
  requestUrl.searchParams.set('search', searchExpr);
  requestUrl.searchParams.set('limit', '1');
  if (apiKey) {
    requestUrl.searchParams.set('api_key', apiKey);
  }

  let response;
  try {
    response = await fetch(requestUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new GatewayTimeoutError(
        `openFDA Drug Label API timed out after ${timeoutMs} ms.`
      );
    }
    throw new BadGatewayError('Failed to connect to upstream openFDA Drug Label API.');
  }

  let payload;
  try {
    payload = await response.json();
  } catch (_err) {
    throw new BadGatewayError('Upstream openFDA API returned malformed JSON.');
  }

  if (!response.ok) {
    if (response.status === 404 && payload?.error?.code === 'NOT_FOUND') {
      throw new NotFoundError(`No FDA drug label found matching "${normalizedQuery}".`);
    }
    throw new BadGatewayError(`Upstream openFDA API failed with HTTP ${response.status}.`);
  }

  if (!payload || !Array.isArray(payload.results) || payload.results.length === 0) {
    throw new NotFoundError(`No FDA drug label found matching "${normalizedQuery}".`);
  }

  const cleaned = cleanDrugLabelRecord(normalizedQuery, payload.results[0]);
  const nowTs = Date.now();

  memoryCache.set(cacheKey, {
    payload: cleaned,
    fetchedAt: nowTs,
  });
  await apiCacheRepository.upsert(cacheKey, cleaned);

  return cleaned;
}

function clearMemoryCache() {
  memoryCache.clear();
}

module.exports = {
  CACHE_TTL_MS,
  validateDrugQuery,
  cleanDrugLabelRecord,
  lookupDrugLabel,
  clearMemoryCache,
};
