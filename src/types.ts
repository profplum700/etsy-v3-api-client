/**
 * Core types for the Etsy API v3 client
 */

import type { EtsyRateLimiter } from './rate-limiting';

// ============================================================================
// Configuration Types
// ============================================================================

export interface EtsyClientConfig {
  keystring: string;
  /** 
   * Shared secret for the new API key format (keystring:secret). 
   * REQUIRED for all application API usage in v3.
   */
  sharedSecret: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
   
  /** Synchronous token persistence callback retained for existing integrations. */
  refreshSave?: TokenRefreshCallback;
  /** Async token persistence callback; the client waits before exposing rotated tokens. */
  refreshSaveAsync?: TokenRefreshCallbackAsync;
  /** Optional cleanup paired with refreshSaveAsync for callback-owned durable storage. */
  refreshClearAsync?: TokenRefreshClearCallbackAsync;
  /**
   * Deadline in milliseconds for a request to Etsy's token endpoint, including
   * reading its response. On expiry the refresh throws `EtsyAuthError` with
   * code `TOKEN_REFRESH_TIMEOUT` and the stored tokens are kept. Must be more
   * than 0 and at most 2147483647, the largest delay a timer can hold.
   * @default 30000
   */
  tokenRefreshTimeoutMs?: number;

  /**
   * Proactive token rotation for the client's own token manager. Rotation
   * refreshes through the same token manager that signs requests, so the
   * client never holds a refresh token that rotation has already spent.
   * Rotated tokens go through `refreshSave` / `refreshSaveAsync` like any
   * other refresh. With `autoSchedule`, stop the background checks with
   * `EtsyClient.stopTokenRotation()` when you discard the client.
   */
  tokenRotation?: TokenRotationConfig;
  
  // Optional configuration
  baseUrl?: string;
  rateLimiting?: {
    enabled: boolean;
    maxRequestsPerDay?: number;
    maxRequestsPerSecond?: number;
    minRequestInterval?: number;
    /** Maximum number of automatic retries for 429 errors (default: 3) */
    maxRetries?: number;
    /** Base delay in milliseconds for exponential backoff (default: 1000) */
    baseDelayMs?: number;
    /** Maximum delay cap in milliseconds (default: 30000) */
    maxDelayMs?: number;
    /** Jitter factor 0-1 for randomizing delays (default: 0.1) */
    jitter?: number;
    /**
     * Percentage of daily quota used at which `onApproachingLimit` fires.
     * Value is 0-100 representing a **percentage**, not an absolute request count.
     * For example, 80 means "fire when 80% of the daily quota has been consumed".
     * @default 80
     */
    qpdWarningThreshold?: number;
    /** Callback fired when daily remaining falls below threshold */
    onApproachingLimit?: (remainingRequests: number, totalLimit: number, percentageUsed: number) => void;
    /**
     * An existing rate limiter to use instead of building one from the options
     * above, which are then ignored. Share one limiter between clients that use
     * the same API key, such as per-request clients on a server, so their
     * requests count against one local quota. The limiter's own configuration
     * applies, and `onApproachingRateLimit()` on any client changes it for all of
     * them. It only counts requests in this process; Etsy's limits still apply
     * across processes. Ignored when `enabled` is false.
     */
    limiter?: EtsyRateLimiter;
  };
  caching?: {
    enabled: boolean;
    ttl?: number;
    /**
     * Where responses are cached (default: in memory, per client). Clients may
     * share one storage: entries are keyed by the Etsy user ID at the front of
     * the access token, so clients for different accounts never read each
     * other's. That ID is not verified before a cache read, so do not build
     * clients on a shared storage from tokens a visitor can edit.
     */
    storage?: CacheStorage;
  };
}

export interface AuthHelperConfig {
  keystring: string;
  redirectUri: string;
  scopes: string[];
  codeVerifier?: string;
  state?: string;
}

// ============================================================================
// Authentication Types
// ============================================================================

export interface EtsyTokens {
  access_token: string;
  refresh_token: string;
  expires_at: Date;
  token_type: string;
  scope: string;
}

export interface EtsyTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  scope: string;
}

// Token Management Types

export type TokenRefreshCallback = (_accessToken: string, _refreshToken: string, _expiresAt: Date) => void;
export type TokenRefreshCallbackAsync = (_accessToken: string, _refreshToken: string, _expiresAt: Date) => void | Promise<void>;
export type TokenRefreshClearCallbackAsync = () => void | Promise<void>;

export type TokenRotationCallback = (oldTokens: EtsyTokens, newTokens: EtsyTokens) => void | Promise<void>;

export interface TokenStorage {

  save(_tokens: EtsyTokens): Promise<void>;
  load(): Promise<EtsyTokens | null>;
  clear(): Promise<void>;
}

/**
 * Configuration for proactive token rotation
 */
export interface TokenRotationConfig {
  /**
   * Enable automatic proactive token rotation
   * @default false
   */
  enabled: boolean;

  /**
   * Rotate tokens this many milliseconds before they expire
   * @default 900000 (15 minutes)
   */
  rotateBeforeExpiry: number;

  /**
   * Callback function called when tokens are rotated
   * Useful for notifying other services or logging
   */
  onRotation?: TokenRotationCallback;

  /**
   * Automatically schedule background rotation checks
   * @default false
   */
  autoSchedule?: boolean;

  /**
   * Interval in milliseconds for checking if rotation is needed (only when autoSchedule is true)
   * @default 60000 (1 minute)
   */
  checkInterval?: number;
}

// ============================================================================
// Etsy API Response Types
// ============================================================================

/**
 * Pagination metadata from Etsy API responses
 */
export interface EtsyPagination {
  /**
   * Offset for the next page of results
   */
  next_offset?: number;

  /**
   * Effective limit used for this request
   */
  effective_limit?: number;

  /**
   * Effective offset used for this request
   */
  effective_offset?: number;
}

export interface EtsyApiResponse<T> {
  /**
   * Number of items returned in the current page (not total available)
   */
  count: number;

  /**
   * Array of result items
   */
  results: T[];

  /**
   * Pagination metadata (only present in paginated responses)
   */
  pagination?: EtsyPagination;
}

export interface EtsyUser {
  user_id: number;
  shop_id?: number;
  login_name?: string;
  primary_email?: string;
  first_name?: string;
  last_name?: string;
  create_timestamp?: number;
  created_timestamp?: number;
  bio?: string;
  gender?: string;
  birth_month?: string;
  birth_day?: string;
  birth_year?: string;
  join_tsz?: number;
  city?: string;
  country_id?: number;
  region?: string;
  image_url_75x75?: string;
  num_favorers?: number;
}

export interface EtsyShop {
  shop_id: number;
  shop_name: string;
  user_id: number;
  create_date: number;
  title?: string;
  announcement?: string;
  currency_code: string;
  is_vacation: boolean;
  vacation_message?: string;
  sale_message?: string;
  digital_sale_message?: string;
  last_updated_tsz: number;
  listing_active_count: number;
  digital_listing_count: number;
  login_name: string;
  accepts_custom_requests: boolean;
  policy_welcome?: string;
  policy_payment?: string;
  policy_shipping?: string;
  policy_refunds?: string;
  policy_additional?: string;
  policy_seller_info?: string;
  policy_updated_tsz?: number;
  policy_has_private_receipt_info: boolean;
  has_unstructured_policies: boolean;
  policy_privacy?: string;
  vacation_autoreply?: string;
  url: string;
  image_url_760x100?: string;
  num_favorers: number;
  languages: string[];
  upcoming_local_event_id?: number;
  icon_url_fullxfull?: string;
  is_using_structured_policies: boolean;
  has_onboarded_structured_policies: boolean;
  include_dispute_form_link: boolean;
  is_direct_checkout_onboarded: boolean;
  is_calculated_eligible: boolean;
  is_opted_in_to_buyer_promise: boolean;
  is_shop_us_based: boolean;
  transaction_sold_count: number;
  shipping_from_country_iso: string;
  shop_location_country_iso: string;
  review_count: number;
  review_average: number;
  /** Shop is a trader opted in to selling physical items into the EEA and NI (GPSR). `null` unless the caller owns the shop. */
  is_eea_trader_for_physical_listings?: boolean | null;
  /** Same for digital items. */
  is_eea_trader_for_digital_listings?: boolean | null;
}

export interface EtsyShopSection {
  shop_section_id: number;
  title: string;
  rank: number;
  user_id: number;
  active_listing_count: number;
}

export interface EtsyListing {
  listing_id: number;
  title: string;
  description?: string;
  price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  url: string;
  images?: Array<{
    url_570xN: string;
    alt_text?: string;
  }>;
  when_made?: string;
  shop_section_id?: number;
  tags?: string[];
  materials?: string[];
  style?: string[];
  item_length?: number;
  item_width?: number;
  item_height?: number;
  item_dimensions_unit?: string;
  state?: 'active' | 'inactive' | 'sold_out' | 'draft' | 'expired';
  creation_tsz?: number;
  ending_tsz?: number;
  original_creation_tsz?: number;
  last_modified_tsz?: number;
  views?: number;
  num_favorers?: number;
  shop_id?: number;
  user_id?: number;
  category_id?: number;
  is_supply?: boolean;
  is_private?: boolean;
  recipient?: string;
  occasion?: string;
  style_id?: number[];
  non_taxable?: boolean;
  /** @deprecated Use dedicated personalization endpoints instead */
  is_personalizable?: boolean;
  /** @deprecated Use dedicated personalization endpoints instead */
  personalization_is_required?: boolean;
  /** @deprecated Use dedicated personalization endpoints instead */
  personalization_char_count_max?: number;
  /** @deprecated Use dedicated personalization endpoints instead */
  personalization_instructions?: string;
  is_customizable?: boolean;
  is_digital?: boolean;
  file_data?: string;
  can_write_inventory?: boolean;
  has_variations?: boolean;
  should_auto_renew?: boolean;
  language?: string;
  processing_min?: number;
  processing_max?: number;
  who_made?: string;
  is_mass_produced?: boolean;
  item_weight?: number;
  item_weight_unit?: string;
  shipping_template_id?: number;
  featured_rank?: number;
  skus?: string[];
  used_manufacturer?: boolean;
  gpsr_manufacturer_type?: EtsyGpsrRoleType | null;
  gpsr_manufacturer_id?: number | null;
  gpsr_responsible_person_type?: EtsyGpsrRoleType | null;
  gpsr_responsible_person_id?: number | null;
  gpsr_safety_warnings?: string | null;
  gpsr_serial_number?: string | null;
}

export interface EtsyReview {
  review_id?: number;
  rating?: number;
  review?: string;
  language?: string;
  created_timestamp?: number;
  created_tsz?: number;
  listing_id?: number;
  shop_id?: number;
  [key: string]: unknown;
}

export interface EtsyListingImage {
  listing_image_id: number;
  hex_code?: string;
  red?: number;
  green?: number;
  blue?: number;
  hue?: number;
  saturation?: number;
  brightness?: number;
  is_black_and_white?: boolean;
  creation_tsz?: number;
  listing_id?: number;
  rank?: number;
  url_75x75?: string;
  url_170x135?: string;
  url_570xN?: string;
  url_fullxfull?: string;
  full_height?: number;
  full_width?: number;
  alt_text?: string;
}

export interface EtsyListingInventory {
  products: EtsyListingProduct[];
  price_on_property?: number[];
  quantity_on_property?: number[];
  sku_on_property?: number[];
  readiness_state_on_property?: number[];
}

export interface EtsyListingProduct {
  product_id: number;
  sku?: string;
  is_deleted?: boolean;
  offerings: EtsyListingOffering[];
  property_values?: EtsyListingPropertyValue[];
}

export interface EtsyListingOffering {
  offering_id: number;
  price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  quantity: number;
  is_enabled: boolean;
  is_deleted: boolean;
  readiness_state_id?: number;
}

export interface EtsyListingPropertyValue {
  property_id: number;
  property_name: string;
  scale_id?: number;
  scale_name?: string;
  value_ids?: number[];
  values?: string[];
}

export interface EtsySellerTaxonomyNode {
  id: number;
  level: number;
  name: string;
  parent_id: number | null;
  children: EtsySellerTaxonomyNode[];
  full_path_taxonomy_ids: number[];
}


// ============================================================================
// API Method Parameters
// ============================================================================

export interface ListingParams {
  limit?: number;
  offset?: number;
  state?: 'active' | 'inactive' | 'sold_out' | 'draft' | 'expired';
  sort_on?: 'created' | 'price' | 'updated' | 'score';
  sort_order?: 'asc' | 'ascending' | 'desc' | 'descending' | 'up' | 'down';
  includes?: ListingIncludes[];
  legacy?: boolean;
}

export type ListingIncludes =
  | 'Shipping'
  | 'Images'
  | 'Shop'
  | 'User'
  | 'Translations'
  | 'Inventory'
  | 'Videos';

// ============================================================================
// Personalization Types
// ============================================================================

export type EtsyPersonalizationQuestionType = 'text_input' | 'dropdown' | 'unlabeled_upload' | 'labeled_upload';

export interface EtsyPersonalizationOption {
  option_id?: number | null;
  label: string;
}

export interface EtsyPersonalizationQuestion {
  question_id?: number | null;
  question_type: EtsyPersonalizationQuestionType;
  question_text: string;
  instructions?: string | null;
  required: boolean;
  max_allowed_characters?: number | null;
  max_allowed_files?: number | null;
  options?: EtsyPersonalizationOption[] | null;
}

export interface EtsyListingPersonalization {
  personalization_questions: EtsyPersonalizationQuestion[];
}

export interface UpdatePersonalizationParams {
  personalization_questions: EtsyPersonalizationQuestion[];
  supports_multiple_personalization_questions?: boolean;
}

export interface SearchParams {
  limit?: number;
  offset?: number;
  keywords?: string;
  sort_on?: 'created' | 'price' | 'updated' | 'score';
  sort_order?: 'asc' | 'ascending' | 'desc' | 'descending' | 'up' | 'down';
  min_price?: number;
  max_price?: number;
  taxonomy_id?: number;
  shop_location?: string;
  legacy?: boolean;
}

export interface GetListingParams {
  includes?: ListingIncludes[];
  language?: string;
  legacy?: boolean;
  allow_suggested_title?: boolean;
}

export type ListingInventoryIncludes = 'Listing';

export interface GetListingInventoryParams {
  show_deleted?: boolean;
  includes?: ListingInventoryIncludes;
  legacy?: boolean;
}

export interface GetReviewsParams {
  limit?: number;
  offset?: number;
  min_created?: number;
  max_created?: number;
}

// ============================================================================
// Rate Limiting Types
// ============================================================================

/**
 * Parsed rate limit information from Etsy API response headers
 */
export interface EtsyRateLimitHeaders {
  /** Total queries per second limit (from x-limit-per-second) */
  limitPerSecond?: number;
  /** Remaining queries this second (from x-remaining-this-second) */
  remainingThisSecond?: number;
  /** Total queries per day limit in sliding 24h window (from x-limit-per-day) */
  limitPerDay?: number;
  /** Remaining queries in current 24h window (from x-remaining-today) */
  remainingToday?: number;
  /** Seconds to wait before retrying (from retry-after, only on 429) */
  retryAfter?: number;
}

/**
 * Error type enumeration for distinguishing QPD vs QPS exhaustion
 */
export type RateLimitErrorType = 'qpd_exhausted' | 'qps_exhausted' | 'unknown';

/**
 * Callback fired when approaching daily rate limit
 */
export type ApproachingLimitCallback = (
  remainingRequests: number,
  totalLimit: number,
  percentageUsed: number
) => void;

/**
 * Rate limiter configuration.
 *
 * `maxRequestsPerDay`, `maxRequestsPerSecond`, and `minRequestInterval` are
 * used as fallbacks when Etsy response headers are unavailable. On serverless
 * platforms (Vercel, AWS Lambda, etc.) the process-local request counter
 * resets on every cold start, so only the header-based tracking
 * (`x-remaining-today`) reflects usage across the API key. The local fallback
 * tracks only this process's requests in a rolling 24-hour window and cannot
 * account for calls made by other processes or apps using the same key.
 */
export interface RateLimitConfig {
  /** Rolling 24-hour request cap (default fallback: 5000). Etsy's actual app quota is available in the Developer Portal and response headers. */
  maxRequestsPerDay: number;
  /** Per-second request cap (default fallback: 5). Sets the spacing between requests to `ceil(1000 / maxRequestsPerSecond)` ms until Etsy's headers report the app's own limit. Etsy's actual app quota is available in the Developer Portal and response headers. */
  maxRequestsPerSecond: number;
  /** Minimum milliseconds between requests (default: 200, i.e. 1000 / 5 QPS). When `maxRequestsPerSecond` is also set, the longer of the two intervals applies. */
  minRequestInterval: number;

  // Retry behavior
  /** Maximum number of automatic retries for 429 errors (default: 3) */
  maxRetries?: number;
  /** Base delay in milliseconds for exponential backoff (default: 1000) */
  baseDelayMs?: number;
  /** Maximum delay cap in milliseconds (default: 30000) */
  maxDelayMs?: number;
  /** Jitter factor 0-1 for randomizing delays (default: 0.1) */
  jitter?: number;

  /**
   * Percentage of daily quota used at which `onApproachingLimit` fires.
   * Value is 0-100 representing a **percentage**, not an absolute request count.
   * For example, 80 means "fire when 80% of the daily quota has been consumed".
   * @default 80
   */
  qpdWarningThreshold?: number;
  /** Callback fired when daily remaining falls below threshold */
  onApproachingLimit?: ApproachingLimitCallback;
}

export interface RateLimitStatus {
  // Existing fields
  remainingRequests: number;
  /** Estimated expiry of the oldest locally tracked request; prefer Etsy's Retry-After on 429 responses. */
  resetTime: Date;
  canMakeRequest: boolean;

  // New fields
  /** Whether status is based on actual API headers or config fallback */
  isFromHeaders: boolean;
  /** Per-second limit from headers */
  limitPerSecond?: number;
  /** Remaining requests this second */
  remainingThisSecond?: number;
  /** Per-day limit from headers */
  limitPerDay?: number;
}

// ============================================================================
// Error Types
// ============================================================================

/**
 * Structured error details from Etsy API
 */
export interface EtsyErrorDetails {
  statusCode: number;
  errorCode?: string;
  field?: string;
  suggestion?: string;
  retryAfter?: number;
  endpoint?: string;
  timestamp?: Date;
  validationErrors?: Array<{
    field: string;
    message: string;
  }>;
}

export class EtsyApiError extends Error {
  public details: EtsyErrorDetails;
  public readonly endpoint?: string;
  public readonly suggestions: string[];
  public readonly docsUrl: string;
  public readonly timestamp: Date;

  constructor(
    message: string,
    public _statusCode?: number,
    public _response?: unknown,
    public _retryAfter?: number,
    endpoint?: string
  ) {
    super(message);
    this.name = 'EtsyApiError';
    this.endpoint = endpoint;
    this.timestamp = new Date();

    // Initialize structured error details
    this.details = {
      statusCode: _statusCode || 0,
      retryAfter: _retryAfter,
      endpoint,
      timestamp: this.timestamp
    };

    // Try to extract additional details from response
    if (_response && typeof _response === 'object') {
      const resp = _response as Record<string, unknown>;
      this.details.errorCode = (resp.error_code || resp.code) as string | undefined;
      this.details.field = resp.field as string | undefined;
      this.details.suggestion = (resp.suggestion || resp.message) as string | undefined;

      // Extract validation errors if present
      if (Array.isArray(resp.errors)) {
        this.details.validationErrors = resp.errors.map((err: unknown) => {
          if (err && typeof err === 'object') {
            const e = err as Record<string, unknown>;
            return {
              field: String(e.field || 'unknown'),
              message: String(e.message || 'Validation error')
            };
          }
          return { field: 'unknown', message: String(err) };
        });
      }
    }

    // Generate actionable suggestions based on error type
    this.suggestions = this.generateSuggestions();

    // Generate documentation URL
    this.docsUrl = this.generateDocsUrl();
  }

  /**
   * HTTP status code associated with the error, if available.
   */
  get statusCode(): number | undefined {
    return this._statusCode;
  }

  /**
   * Raw response body returned by the Etsy API, if available.
   */
  get response(): unknown | undefined {
    return this._response;
  }

  /**
   * Check if this error is retryable
   * @returns true if the error indicates a transient failure that can be retried
   */
  isRetryable(): boolean {
    if (!this._statusCode) {
      return false;
    }

    // Rate limiting errors are retryable
    if (this._statusCode === 429) {
      return true;
    }

    // Server errors (5xx) are generally retryable
    if (this._statusCode >= 500 && this._statusCode < 600) {
      return true;
    }

    // Specific retryable client errors
    const retryableClientErrors = [408, 409, 423, 425];
    if (retryableClientErrors.includes(this._statusCode)) {
      return true;
    }

    return false;
  }

  /**
   * Get the retry-after value in seconds (for rate limit errors)
   * @returns Number of seconds to wait before retrying, or null if not specified
   */
  getRetryAfter(): number | null {
    return this._retryAfter || null;
  }

  /**
   * Get the rate limit reset time (for rate limit errors)
   * @returns Date when the rate limit resets, or null if not a rate limit error
   */
  getRateLimitReset(): Date | null {
    if (this._statusCode !== 429 || !this._retryAfter) {
      return null;
    }

    // Calculate reset time based on retry-after
    return new Date(Date.now() + this._retryAfter * 1000);
  }

  /**
   * Generate actionable suggestions based on error type
   */
  private generateSuggestions(): string[] {
    const suggestions: string[] = [];

    if (!this._statusCode) {
      return ['Check your network connection and try again'];
    }

    switch (this._statusCode) {
      case 400: // Bad Request
        suggestions.push('Review the Etsy API documentation for this endpoint');
        suggestions.push('Check all required parameters are provided');
        suggestions.push('Validate parameter formats and types');

        if (this.details.validationErrors && this.details.validationErrors.length > 0) {
          suggestions.push('\nValidation errors:');
          this.details.validationErrors.forEach(err => {
            suggestions.push(`  • ${err.field}: ${err.message}`);
          });
        }

        if (this.details.field) {
          suggestions.push(`Field causing issue: ${this.details.field}`);
        }
        break;

      case 401: // Unauthorized
        suggestions.push('Verify your access token is valid and not expired');
        suggestions.push('Check if you need to refresh the token');
        suggestions.push('Ensure you completed the OAuth flow correctly');

        if (this.endpoint?.includes('/shops/')) {
          suggestions.push('Verify the shop_id matches the authenticated user');
        }
        break;

      case 403: // Forbidden
        suggestions.push('Check if your OAuth app has the required scopes:');

        if (this.endpoint?.includes('/listings')) {
          suggestions.push('  • listings_r (for reading listings)');
          suggestions.push('  • listings_w (for creating/updating listings)');
        }

        if (this.endpoint?.includes('/receipts') || this.endpoint?.includes('/transactions')) {
          suggestions.push('  • transactions_r (for reading orders)');
        }

        if (this.endpoint?.endsWith('/tracking')) {
          suggestions.push('  • transactions_w (for adding tracking to orders)');
        }

        if (this.endpoint?.includes('/shops')) {
          suggestions.push('  • shops_r (for reading shop data)');
          suggestions.push('  • shops_w (for updating shop data)');
        }

        if (this.endpoint?.endsWith('/tracking')) {
          suggestions.push(
            'In regions where Etsy enforces its Preferred Partner Program (such as Thailand for new keys and sellers since 7 December 2026), createReceiptShipment is limited to approved fulfillment partners'
          );
        }

        suggestions.push('Verify your app is approved for production access');
        suggestions.push('Check if the resource belongs to the authenticated user');
        break;

      case 404: // Not Found
        suggestions.push('Verify the resource ID exists and is spelled correctly');

        if (this.endpoint?.includes('/listings/')) {
          suggestions.push('Check if the listing is active and not deleted');
          suggestions.push('Ensure the listing belongs to the authenticated shop');
        }

        if (this.endpoint?.includes('/shops/')) {
          suggestions.push('Verify the shop ID is correct');
        }

        if (this.endpoint?.includes('/receipts/')) {
          suggestions.push('Check if the receipt ID is valid');
          suggestions.push('Ensure you have access to this shop\'s receipts');
        }
        break;

      case 409: // Conflict
        suggestions.push('Resource state conflict detected');
        suggestions.push('Check if the resource was modified by another process');
        suggestions.push('Try fetching the latest resource state before updating');
        break;

      case 429: { // Rate Limited
        const resetTime = this.getRateLimitReset();
        const resetTimeStr = resetTime
          ? resetTime.toLocaleTimeString()
          : 'shortly';

        suggestions.push(`Rate limit exceeded. Resets at ${resetTimeStr}`);
        suggestions.push('Implement exponential backoff retry logic');
        suggestions.push('Consider caching responses to reduce API calls');
        suggestions.push('Check if you can batch multiple operations');

        if (this._retryAfter) {
          suggestions.push(`Wait ${this._retryAfter} seconds before retrying`);
        }
        break;
      }

      case 500: /* falls through */
      case 502: /* falls through */
      case 503: /* falls through */
      case 504: // Server Errors
        suggestions.push('This is an Etsy server error, not your code');
        suggestions.push('Retry the request after a short delay (exponential backoff)');
        suggestions.push('Check Etsy API status: https://status.etsy.com');

        if (this.isRetryable()) {
          suggestions.push('This error is retryable - the request can be safely retried');
        }
        break;

      default:
        suggestions.push('Check the Etsy API documentation for this endpoint');
        suggestions.push('Review your request parameters and format');

        if (this.details.suggestion) {
          suggestions.push(`Etsy suggestion: ${this.details.suggestion}`);
        }
    }

    return suggestions;
  }

  /**
   * Generate documentation URL for this error
   */
  private generateDocsUrl(): string {
    const errorCode = this.details.errorCode?.toLowerCase() || this._statusCode?.toString() || 'unknown';
    return `https://github.com/profplum700/etsy-v3-api-client/blob/main/docs/troubleshooting/ERROR_CODES.md#${errorCode}`;
  }

  /**
   * Get a user-friendly error message with suggestions
   */
  getUserFriendlyMessage(): string {
    let message = this.message;

    // Add suggestion if available
    if (this.details.suggestion) {
      message += `\nSuggestion: ${this.details.suggestion}`;
    }

    // Add retry information
    if (this.isRetryable()) {
      const retryAfter = this.getRetryAfter();
      if (retryAfter) {
        message += `\nRetry after ${retryAfter} seconds.`;
      } else {
        message += '\nThis error can be retried.';
      }
    }

    return message;
  }

  /**
   * Get formatted error with all context and suggestions
   */
  override toString(): string {
    const parts = [
      `EtsyApiError: ${this.message}`,
      `Status Code: ${this._statusCode || 'Unknown'}`,
    ];

    if (this.details.errorCode) {
      parts.push(`Error Code: ${this.details.errorCode}`);
    }

    if (this.endpoint) {
      parts.push(`Endpoint: ${this.endpoint}`);
    }

    parts.push(`Timestamp: ${this.timestamp.toISOString()}`);

    if (this.suggestions.length > 0) {
      parts.push('\nSuggestions:');
      this.suggestions.forEach(s => {
        // Only add bullet if not already part of nested validation errors
        if (!s.startsWith('  •')) {
          parts.push(`  • ${s}`);
        } else {
          parts.push(s);
        }
      });
    }

    parts.push(`\nDocumentation: ${this.docsUrl}`);

    return parts.join('\n');
  }

  /**
   * Get JSON representation of error
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      statusCode: this._statusCode,
      errorCode: this.details.errorCode,
      endpoint: this.endpoint,
      suggestions: this.suggestions,
      docsUrl: this.docsUrl,
      timestamp: this.timestamp.toISOString(),
      details: this.details,
      isRetryable: this.isRetryable(),
    };
  }
}

export class EtsyAuthError extends Error {
  constructor(message: string, public _code?: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EtsyAuthError';
  }

  /**
   * OAuth / auth error code returned by Etsy, if provided.
   */
  get code(): string | undefined {
    return this._code;
  }
}

export class EtsyRateLimitError extends Error {
  public readonly errorType: RateLimitErrorType;

  constructor(
    message: string,
    public _retryAfter?: number,
    errorType: RateLimitErrorType = 'unknown'
  ) {
    super(message);
    this.name = 'EtsyRateLimitError';
    this.errorType = errorType;
  }

  /**
   * Number of seconds suggested by Etsy to wait before retrying the request.
   */
  get retryAfter(): number | undefined {
    return this._retryAfter;
  }

  /**
   * Whether this error can be retried.
   * QPD exhausted errors are NOT retryable.
   * QPS errors and unknown errors ARE retryable.
   */
  isRetryable(): boolean {
    return this.errorType !== 'qpd_exhausted';
  }
}

// ============================================================================
// Utility Types
// ============================================================================

export interface CacheStorage {
   
  get(_key: string): Promise<string | null>;
   
  set(_key: string, _value: string, _ttl?: number): Promise<void>;
   
  delete(_key: string): Promise<void>;
  clear(): Promise<void>;
}

export interface LoggerInterface {
   
  debug(_message: string, ..._args: unknown[]): void;
   
  info(_message: string, ..._args: unknown[]): void;
   
  warn(_message: string, ..._args: unknown[]): void;
   
  error(_message: string, ..._args: unknown[]): void;
}

// ============================================================================
// Constants
// ============================================================================

/**
 * Valid values for the when_made field in Etsy listings
 */
export const ETSY_WHEN_MADE_VALUES = [
  '2020_2026',
  '2010_2019',
  '2007_2009',
  'before_2007',
  '2000_2006',
  '1990s',
  '1980s',
  '1970s',
  '1960s',
  '1950s',
  '1940s',
  '1930s',
  '1920s',
  '1910s',
  '1900s',
  '1800s',
  '1700s',
  'before_1700'
] as const;

// ============================================================================
// Shop Management Types
// ============================================================================

export interface UpdateShopParams {
  title?: string;
  announcement?: string;
  sale_message?: string;
  digital_sale_message?: string;
  policy_additional?: string;
}

export interface CreateShopSectionParams {
  title: string;
}

export interface UpdateShopSectionParams {
  title: string;
}

// ============================================================================
// Shop Receipts/Orders Types
// ============================================================================

export interface EtsyShopReceipt {
  receipt_id: number;
  receipt_type: number;
  seller_user_id: number;
  seller_email: string;
  buyer_user_id: number;
  buyer_email: string;
  name: string;
  /**
   * The address fields (first_line, second_line, city, state, zip, formatted_address,
   * country_iso) are withheld in regions where Etsy limits them to Preferred Partners,
   * such as Thailand for new keys and sellers since 7 December 2026.
   */
  first_line: string;
  second_line?: string;
  city: string;
  state?: string;
  zip: string;
  status: 'open' | 'completed' | 'payment-processing' | 'canceled';
  formatted_address: string;
  country_iso: string;
  payment_method: string;
  payment_email?: string;
  message_from_seller?: string;
  message_from_buyer?: string;
  message_from_payment?: string;
  is_paid: boolean;
  is_shipped: boolean;
  create_timestamp: number;
  created_timestamp: number;
  update_timestamp: number;
  updated_timestamp: number;
  is_gift: boolean;
  gift_message?: string;
  grandtotal: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  subtotal: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  total_price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  total_shipping_cost: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  total_tax_cost: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  total_vat_cost: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  discount_amt: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  gift_wrap_price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  shipments?: EtsyShopReceiptShipment[];
  transactions?: EtsyShopReceiptTransaction[];
  refunds?: EtsyShopRefund[];
}

export interface EtsyShopReceiptTransaction {
  transaction_id: number;
  title: string;
  description: string;
  seller_user_id: number;
  buyer_user_id: number;
  create_timestamp: number;
  created_timestamp: number;
  paid_timestamp: number;
  shipped_timestamp: number;
  quantity: number;
  listing_image_id?: number;
  receipt_id: number;
  is_digital: boolean;
  file_data: string;
  listing_id: number;
  transaction_type: string;
  product_id?: number;
  sku?: string;
  price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  shipping_cost: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  variations?: EtsyTransactionVariation[];
  product_data?: EtsyListingProduct[];
  shipping_profile_id?: number;
  min_processing_days?: number;
  max_processing_days?: number;
  shipping_method?: string;
  shipping_upgrade?: string;
  expected_ship_date?: number;
  buyer_coupon?: number;
  shop_coupon?: number;
}

export interface EtsyTransactionVariation {
  property_id: number;
  value_id: number;
  formatted_name: string;
  formatted_value: string;
}

export interface EtsyShopReceiptShipment {
  receipt_shipping_id: number;
  shipment_notification_timestamp: number;
  carrier_name: string;
  tracking_code: string;
}

export interface EtsyShopRefund {
  amount: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  created_timestamp: number;
  reason?: string;
  note_from_issuer?: string;
  status: string;
}

export interface GetShopReceiptsParams {
  limit?: number;
  offset?: number;
  sort_on?: 'created' | 'updated' | 'receipt_id';
  sort_order?: 'asc' | 'ascending' | 'desc' | 'descending' | 'up' | 'down';
  min_created?: number;
  max_created?: number;
  min_last_modified?: number;
  max_last_modified?: number;
  was_paid?: boolean;
  was_shipped?: boolean;
  was_delivered?: boolean;
  was_canceled?: boolean;
  legacy?: boolean;
}

export interface GetShopReceiptParams {
  legacy?: boolean;
}

export interface GetShopReceiptTransactionsParams {
  legacy?: boolean;
}

export interface UpdateShopReceiptParams {
  was_shipped?: boolean;
  was_paid?: boolean;
}

// ============================================================================
// Shipping Profile Types
// ============================================================================

export interface EtsyShippingProfile {
  shipping_profile_id: number;
  title: string;
  user_id: number;
  origin_country_iso: string;
  is_deleted?: boolean;
  origin_postal_code?: string;
  profile_type: 'manual' | 'calculated';
  domestic_handling_fee?: number;
  international_handling_fee?: number;
  shipping_profile_destinations?: EtsyShippingProfileDestination[];
  shipping_profile_upgrades?: EtsyShippingProfileUpgrade[];
}

export interface EtsyShippingProfileDestination {
  shipping_profile_destination_id: number;
  shipping_profile_id: number;
  origin_country_iso: string;
  destination_country_iso?: string;
  destination_region: string;
  primary_cost: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  secondary_cost: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  shipping_carrier_id?: number;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
}

export interface EtsyShippingProfileUpgrade {
  shipping_profile_id: number;
  upgrade_id: number;
  upgrade_name: string;
  type: string;
  rank: number;
  language: string;
  price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  secondary_price: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  shipping_carrier_id: number;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
}

export interface CreateShippingProfileParams {
  title: string;
  origin_country_iso: string;
  primary_cost: number;
  secondary_cost: number;
  min_processing_time?: number;
  max_processing_time?: number;
  processing_time_unit?: string;
  shipping_carrier_id?: number;
  origin_postal_code?: string;
  destination_country_iso?: string;
  destination_region?: string;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
}

export interface UpdateShippingProfileParams {
  title?: string;
  origin_country_iso?: string;
  min_processing_time?: number;
  max_processing_time?: number;
  processing_time_unit?: string;
  origin_postal_code?: string;
}

export interface CreateShippingProfileDestinationParams {
  primary_cost: number;
  secondary_cost: number;
  destination_country_iso?: string;
  destination_region?: string;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
  shipping_carrier_id?: number;
}

export interface UpdateShippingProfileDestinationParams {
  primary_cost?: number;
  secondary_cost?: number;
  destination_country_iso?: string;
  destination_region?: string;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
  shipping_carrier_id?: number;
}

export interface GetShippingProfileDestinationsParams {
  limit?: number;
  offset?: number;
}

export interface CreateReceiptShipmentParams {
  tracking_code: string;
  carrier_name: string;
  send_bcc?: boolean;
  note_to_buyer?: string;
}

// ============================================================================
// Payment & Ledger Types
// ============================================================================

export interface EtsyPaymentAccountLedgerEntry {
  entry_id: number;
  ledger_id: number;
  sequence_number: number;
  amount: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  currency: string;
  description: string;
  balance: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  create_date: number;
  created_timestamp: number;
  ledger_type: string;
  entry_type: string;
  reference_type?: string;
  reference_id?: string;
  payment_adjustments?: EtsyPaymentAdjustment[];
}

export interface EtsyPaymentAdjustment {
  payment_adjustment_id: number;
  payment_id: number;
  status: string;
  is_success: boolean;
  user_id: number;
  reason_code: string;
  total_adjustment_amount: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  shop_total_adjustment_amount: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  buyer_total_adjustment_amount: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  total_fee_adjustment_amount: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  create_timestamp: number;
  created_timestamp: number;
  update_timestamp: number;
  updated_timestamp: number;
}

export interface EtsyPayment {
  payment_id: number;
  buyer_user_id: number;
  shop_id: number;
  receipt_id: number;
  amount_gross: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  amount_fees: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  amount_net: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  posted_gross: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  posted_fees: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  posted_net: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  adjusted_gross: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  adjusted_fees: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  adjusted_net: {
    amount: number;
    divisor: number;
    currency_code: string;
  };
  currency: string;
  shop_currency: string;
  buyer_currency: string;
  shipping_user_id?: number;
  shipping_address_id?: number;
  billing_address_id: number;
  status: string;
  shipped_timestamp?: number;
  create_timestamp: number;
  created_timestamp: number;
  update_timestamp: number;
  updated_timestamp: number;
  payment_adjustments?: EtsyPaymentAdjustment[];
}

export interface GetPaymentAccountLedgerEntriesParams {
  min_created: number;
  max_created: number;
  limit?: number;
  offset?: number;
}

// ============================================================================
// Listing Write Operations Types
// ============================================================================

export interface CreateDraftListingParams {
  quantity: number;
  title: string;
  description: string;
  price: number;
  who_made: 'i_did' | 'someone_else' | 'collective';
  when_made: typeof ETSY_WHEN_MADE_VALUES[number] | 'made_to_order';
  taxonomy_id: number;
  shipping_profile_id?: number;
  return_policy_id?: number;
  materials?: string[];
  shop_section_id?: number;
  processing_min?: number;
  processing_max?: number;
  tags?: string[];
  styles?: string[];
  item_weight?: number;
  item_length?: number;
  item_width?: number;
  item_height?: number;
  item_weight_unit?: 'oz' | 'lb' | 'g' | 'kg';
  item_dimensions_unit?: 'in' | 'ft' | 'mm' | 'cm' | 'm' | 'yd' | 'inches';
  /** @deprecated Use dedicated personalization endpoints */
  is_personalizable?: boolean;
  /** @deprecated Use dedicated personalization endpoints */
  personalization_is_required?: boolean;
  /** @deprecated Use dedicated personalization endpoints */
  personalization_char_count_max?: number;
  /** @deprecated Use dedicated personalization endpoints */
  personalization_instructions?: string;
  production_partner_ids?: number[];
  image_ids?: number[];
  readiness_state_id?: number;
  should_auto_renew?: boolean;
  is_supply?: boolean;
  is_customizable?: boolean;
  is_taxable?: boolean;
  type?: 'physical' | 'download' | 'both';
  /** GPSR roles: required from 1 Feb 2027 on affected physical listings when the shop's `is_eea_trader_for_physical_listings` is true. */
  gpsr_manufacturer_type?: EtsyGpsrRoleType;
  gpsr_manufacturer_id?: number;
  gpsr_responsible_person_type?: EtsyGpsrRoleType;
  gpsr_responsible_person_id?: number;
  gpsr_safety_warnings?: string;
  gpsr_serial_number?: string;
}

export interface UpdateListingParams {
  image_ids?: number[];
  title?: string;
  description?: string;
  materials?: string[];
  should_auto_renew?: boolean;
  shipping_profile_id?: number;
  return_policy_id?: number;
  shop_section_id?: number;
  item_weight?: number;
  item_length?: number;
  item_width?: number;
  item_height?: number;
  item_weight_unit?: 'oz' | 'lb' | 'g' | 'kg';
  item_dimensions_unit?: 'in' | 'ft' | 'mm' | 'cm' | 'm' | 'yd' | 'inches';
  is_taxable?: boolean;
  taxonomy_id?: number;
  tags?: string[];
  who_made?: 'i_did' | 'someone_else' | 'collective';
  when_made?: typeof ETSY_WHEN_MADE_VALUES[number] | 'made_to_order';
  /**
   * @deprecated Etsy removed `featured_rank` from the updateListing request body in the
   * Open API v3 specification (pinned spec update, October 2026). It is still sent if
   * set, for compatibility, and will be removed in the next major version.
   */
  featured_rank?: number;
  /** @deprecated Use dedicated personalization endpoints instead */
  is_personalizable?: boolean;
  /** @deprecated Use dedicated personalization endpoints instead */
  personalization_is_required?: boolean;
  /** @deprecated Use dedicated personalization endpoints instead */
  personalization_char_count_max?: number;
  /** @deprecated Use dedicated personalization endpoints instead */
  personalization_instructions?: string;
  state?: 'active' | 'inactive';
  is_supply?: boolean;
  production_partner_ids?: number[];
  type?: 'physical' | 'download' | 'both';
  /** GPSR roles: required from 1 Feb 2027 on affected physical listings when the shop's `is_eea_trader_for_physical_listings` is true. Send `null` to clear a field. */
  gpsr_manufacturer_type?: EtsyGpsrRoleType | null;
  gpsr_manufacturer_id?: number | null;
  gpsr_responsible_person_type?: EtsyGpsrRoleType | null;
  gpsr_responsible_person_id?: number | null;
  gpsr_safety_warnings?: string | null;
  gpsr_serial_number?: string | null;
}

export interface UpdateListingInventoryParams {
  products: Array<{
    sku?: string | null;
    property_values: Array<{
      property_id: number;
      property_name?: string;
      scale_id?: number | null;
      value_ids: number[];
      values: string[];
    }>;
    offerings: Array<{
      price: number;
      quantity: number;
      is_enabled: boolean;
      readiness_state_id: number | null;
    }>;
  }>;
  price_on_property?: number[];
  quantity_on_property?: number[];
  sku_on_property?: number[];
  readiness_state_on_property?: number[] | null;
}

// ============================================================================
// Listing Property Types
// ============================================================================

export interface EtsyListingProperty {
  property_id: number;
  name: string;
  display_name: string;
  scales?: EtsyListingPropertyScale[];
  possible_values?: EtsyListingPropertyValue[];
  selected_values?: EtsyListingPropertyValue[];
  supports_attributes?: boolean;
  supports_variations?: boolean;
  is_multivalued?: boolean;
  is_required?: boolean;
  max_values_allowed?: number;
}

export interface EtsyListingPropertyScale {
  scale_id: number;
  display_name: string;
  description?: string;
}

export interface UpdateListingPropertyParams {
  shopId: string | number;
  listingId: string | number;
  propertyId: number;
  valueIds: number[];
  values: string[];
  scaleId?: number;
}

// ============================================================================
// Taxonomy Types (Extended)
// ============================================================================

export interface EtsyBuyerTaxonomyNode {
  id: number;
  level: number;
  name: string;
  parent_id: number | null;
  children: EtsyBuyerTaxonomyNode[];
  full_path_taxonomy_ids: number[];
}

export interface EtsyBuyerTaxonomyPropertyScale {
  scale_id: number;
  display_name: string;
  description?: string;
}

export interface EtsyBuyerTaxonomyPropertyValue {
  value_id: number;
  name: string;
  scale_id?: number;
  equal_to?: number[];
}

export interface EtsyBuyerTaxonomyProperty {
  property_id: number;
  name: string;
  display_name: string;
  scales?: EtsyBuyerTaxonomyPropertyScale[];
  possible_values?: EtsyBuyerTaxonomyPropertyValue[];
  selected_values?: EtsyBuyerTaxonomyPropertyValue[];
  supports_attributes: boolean;
  supports_variations: boolean;
  is_multivalued: boolean;
  is_required: boolean;
  max_values_allowed?: number;
}

// ============================================================================
// Shop Production Partner Types
// ============================================================================

export interface EtsyShopProductionPartner {
  production_partner_id: number;
  partner_name: string;
  location: string;
}

// ============================================================================
// File Upload Types
// ============================================================================

export interface UploadListingImageParams {
  image: File | Blob | Buffer;
  listing_id: number;
  rank?: number;
  overwrite?: boolean;
  is_watermarked?: boolean;
  alt_text?: string;
}

export interface UploadListingFileParams {
  file: File | Blob | Buffer;
  listing_id: number;
  name?: string;
  rank?: number;
}

// ============================================================================
// Shop Processing Profile (Readiness State) Types
// ============================================================================

export interface EtsyShopProcessingProfile {
  shop_id: number;
  readiness_state_id: number;
  readiness_state: 'ready_to_ship' | 'made_to_order';
  min_processing_days: number;
  max_processing_days: number;
  processing_days_display_label: string;
}

export interface CreateReadinessStateParams {
  readiness_state: 'ready_to_ship' | 'made_to_order';
  min_processing_time: number;
  max_processing_time: number;
  processing_time_unit?: 'days' | 'weeks';
}

export interface UpdateReadinessStateParams {
  readiness_state?: 'ready_to_ship' | 'made_to_order';
  min_processing_time?: number;
  max_processing_time?: number;
  processing_time_unit?: 'days' | 'weeks';
}

export interface GetReadinessStateParams {
  limit?: number;
  offset?: number;
}

// ============================================================================
// Shop Return Policy Types
// ============================================================================

export interface EtsyShopReturnPolicy {
  return_policy_id: number;
  shop_id: number;
  accepts_returns: boolean;
  accepts_exchanges: boolean;
  return_deadline: number | null;
}

export interface CreateReturnPolicyParams {
  accepts_returns: boolean;
  accepts_exchanges: boolean;
  return_deadline?: number | null;
}

export interface UpdateReturnPolicyParams {
  accepts_returns: boolean;
  accepts_exchanges: boolean;
  return_deadline?: number | null;
}

export interface ConsolidateReturnPoliciesParams {
  source_return_policy_id: number;
  destination_return_policy_id: number;
}

// ============================================================================
// Shop Holiday Preference Types
// ============================================================================

export interface EtsyShopHolidayPreference {
  shop_id: number;
  holiday_id: number;
  country_iso: string;
  is_working: boolean;
  holiday_name: string;
}

export interface UpdateHolidayPreferencesParams {
  is_working: boolean;
}

// ============================================================================
// Shop Economic Operators (GPSR)
// ============================================================================

/** Who fills a GPSR role on a listing: the shop itself, or a shop economic operator record. */
export type EtsyGpsrRoleType = 'seller' | 'economic_operator';

/** A manufacturer or EU responsible person record of a shop, used for GPSR on listings. */
export interface EtsyShopEconomicOperator {
  economic_operator_id: number;
  shop_id: number;
  operator_name: string;
  email: string;
  trademark_name: string | null;
  first_line: string | null;
  second_line: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country_iso: string | null;
  phone: string | null;
  phone_country_iso: string | null;
  create_date: number;
  update_date: number;
}

export interface CreateShopEconomicOperatorParams {
  operator_name: string;
  email: string;
  first_line: string;
  city: string;
  zip: string;
  country_iso: string;
  phone: string;
  second_line?: string;
  state?: string;
  phone_country_iso?: string;
  trademark_name?: string;
}

export interface UpdateShopEconomicOperatorParams
  extends Partial<Omit<CreateShopEconomicOperatorParams, 'second_line' | 'state' | 'phone_country_iso' | 'trademark_name'>> {
  /** Send `null` to clear any of these four. Etsy refuses to clear `state` for countries that need one. */
  second_line?: string | null;
  state?: string | null;
  phone_country_iso?: string | null;
  trademark_name?: string | null;
}

// ============================================================================
// Listing File Types
// ============================================================================

export interface EtsyListingFile {
  listing_file_id: number;
  listing_id: number;
  rank: number;
  filename: string;
  filesize: string;
  size_bytes: number;
  filetype: string;
  create_timestamp: number;
  created_timestamp: number;
}

// ============================================================================
// Listing Video Types
// ============================================================================

export interface EtsyListingVideo {
  video_id: number;
  height: number;
  width: number;
  thumbnail_url: string;
  video_url: string;
  video_state: 'active' | 'inactive' | 'deleted' | 'flagged';
}

// ============================================================================
// Listing Translation Types
// ============================================================================

export interface EtsyListingTranslation {
  listing_id: number;
  language: string;
  title: string | null;
  description: string | null;
  tags: string[];
}

export interface CreateListingTranslationParams {
  title: string;
  description: string;
  tags?: string[];
}

export interface UpdateListingTranslationParams {
  title: string;
  description: string;
  tags?: string[];
}

// ============================================================================
// Listing Variation Image Types
// ============================================================================

export interface EtsyListingVariationImage {
  property_id: number;
  value_id: number;
  value: string | null;
  image_id: number;
}

export interface UpdateVariationImagesParams {
  variation_images: Array<{
    property_id: number;
    value_id: number;
    image_id: number;
  }>;
}

// ============================================================================
// User Address Types
// ============================================================================

export interface EtsyUserAddress {
  user_address_id: number;
  user_id: number;
  name: string;
  first_line: string;
  second_line: string | null;
  city: string;
  state: string | null;
  zip: string | null;
  iso_country_code: string | null;
  country_name: string | null;
  is_default_shipping_address: boolean;
}

// ============================================================================
// Shipping Carrier Types
// ============================================================================

export interface EtsyShippingCarrierMailClass {
  mail_class_key: string;
  name: string;
}

export interface EtsyShippingCarrier {
  shipping_carrier_id: number;
  name: string;
  domestic_classes: EtsyShippingCarrierMailClass[];
  international_classes: EtsyShippingCarrierMailClass[];
}

// ============================================================================
// Additional Parameter Types for Missing Endpoints
// ============================================================================

export interface FindShopsParams {
  shop_name: string;
  limit?: number;
  offset?: number;
}

export interface GetListingsByIdsParams {
  listing_ids: number[];
  includes?: ListingIncludes[];
  legacy?: boolean;
}

export interface FindActiveListingsByShopParams {
  limit?: number;
  offset?: number;
  sort_on?: 'created' | 'price' | 'updated' | 'score';
  sort_order?: 'asc' | 'ascending' | 'desc' | 'descending' | 'up' | 'down';
  keywords?: string;
  legacy?: boolean;
}

export interface GetFeaturedListingsParams {
  limit?: number;
  offset?: number;
  legacy?: boolean;
}

export interface GetListingsByShopReceiptParams {
  limit?: number;
  offset?: number;
  legacy?: boolean;
}

export interface GetListingsBySectionParams {
  shop_section_ids: number[];
  limit?: number;
  offset?: number;
  sort_on?: 'created' | 'price' | 'updated' | 'score';
  sort_order?: 'asc' | 'ascending' | 'desc' | 'descending' | 'up' | 'down';
  legacy?: boolean;
}

export interface GetListingsByReturnPolicyParams {
  legacy?: boolean;
}

export interface CreateShippingProfileUpgradeParams {
  type: number;
  upgrade_name: string;
  price: number;
  secondary_price: number;
  shipping_carrier_id?: number;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
}

export interface UpdateShippingProfileUpgradeParams {
  upgrade_name?: string;
  type?: number;
  price?: number;
  secondary_price?: number;
  shipping_carrier_id?: number;
  mail_class?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
}

export interface GetTransactionsByListingParams {
  limit?: number;
  offset?: number;
  legacy?: boolean;
}

export interface GetTransactionsByShopParams {
  limit?: number;
  offset?: number;
  legacy?: boolean;
}

export interface GetLedgerEntryPaymentsParams {
  ledger_entry_ids: number[];
}

export interface TokenScopesParams {
  token: string;
}

export interface TokenScopesResponse {
  scopes: string[];
}
