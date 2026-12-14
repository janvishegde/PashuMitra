/**
 * Provisional TypeScript interfaces for PashuMitra local IndexedDB storage.
 * Aligned with docs/06-shared-data-schemas.md (DRAFT - pending team agreement).
 */

export type AnimalSpecies = 'cattle' | 'buffalo' | 'goat' | 'sheep' | 'other'
export type AnimalIdMethod = 'muzzle_match' | 'manual_tag' | 'new_enrolment'

export interface AnimalRecord {
  animal_id: string
  household_id: string
  species: AnimalSpecies | string
  name_or_label?: string
  gov_tag_id?: string | null
  breed?: string | null
  sex?: 'female' | 'male' | null
  /** YYYY-MM-DD, usually worked out from an age, so approximate. */
  birth_date?: string | null
  // Optional Person B identification metadata (provisional)
  id_method?: AnimalIdMethod | string
  id_confidence?: number | null
  needs_user_confirmation?: boolean
  muzzle_embedding_ref?: string | null
  /** Version last confirmed by the server (ADR-015). Absent until the first sync. */
  version?: number
  /** Set when the animal was deleted (soft delete); it is hidden from every list. */
  deleted_at?: string | null
  vaccination_record_ids?: string[]
  created_at: string
  updated_at: string
}

export type CaseStatus =
  | 'open'
  | 'triage_complete'
  | 'awaiting_approval'
  | 'vet_contacted'
  | 'escalated_retry'
  | 'resolved'
  | 'closed'

export type FamilyApprovalStatus =
  | 'not_required'
  | 'pending'
  | 'approved'
  | 'denied'

export interface CaseActionHistoryEntry {
  phase: string
  action: string
  outcome: string
  timestamp: string
  is_simulated: boolean
}

export interface CaseRecord {
  case_id: string
  animal_id: string
  status: CaseStatus | string
  // Farmer-reported observations kept separate from model-generated outputs
  farmer_observations: string
  observed_red_flags?: string[]
  // Optional Person C triage & RAG outputs (provisional; no diagnosis/prescription)
  triage_urgency?: string | null
  triage_escalation_required?: boolean
  rag_guidance_text?: string | null
  rag_citations?: string[]
  rag_refusal_reason?: string | null
  // Vet coordination & family approval gate
  case_summary?: string | null
  assigned_vet_id?: string | null
  family_approval_status: FamilyApprovalStatus | string
  family_approval_at?: string | null
  /** Version last confirmed by the server (ADR-015). Absent until the first sync. */
  version?: number
  action_history?: CaseActionHistoryEntry[]
  latitude?: number | null
  longitude?: number | null
  created_at: string
  updated_at: string
}

export type VetRole = 'veterinarian' | 'paravet'

export interface VetRecord {
  vet_id: string
  name: string
  role: VetRole | string
  contact_phone: string
  latitude: number
  longitude: number
  service_area_label?: string
  is_available: boolean
  is_simulated: boolean
}

export interface MetaRecord {
  key: string
  value: string
  updated_at: string
}

export interface AnswerCitation {
  marker: number
  source_title: string
  publisher: string
  url: string | null
  version: string | null
  section: string | null
}

export interface QuestionAnswer {
  mode: 'model' | 'extractive' | 'refused' | 'no_source'
  answer: string
  uncertainty: string
  citations: AnswerCitation[]
  refusal_category: string | null
  provider: string
  note: string | null
}

/** A farmer question. `pending` = saved offline, not yet answered. */
export interface QuestionRecord {
  question_id: string
  text: string
  status: 'pending' | 'answered'
  answer?: QuestionAnswer
  created_at: string
  answered_at?: string
}

/**
 * A change the server refused because the record had moved on (ADR-015). The phone's change
 * is kept whole in `local_payload`, so nothing is lost. Resolution is undecided (MV-2.1).
 */
export interface ConflictRecord {
  conflict_id: string
  queue_item_id: string
  entity_type: string
  entity_id: string
  base_version: number
  server_version: number
  local_payload: Record<string, unknown>
  server_record: Record<string, unknown> | null
  status: 'open' | 'resolved'
  created_at: string
}

/**
 * A reference photo of an animal's muzzle/face. Stays on this phone unless the household owner
 * turned on photo backup; then it is uploaded separately (photos/photoUpload.ts), never queued.
 */
export interface PhotoRecord {
  photo_id: string
  animal_id: string
  image: Blob
  /** True only if the owner agreed to keep this photo (MV-3.1). */
  consent_given: boolean
  /** Vector from the embedder, if one was available when the photo was saved. */
  embedding?: number[] | null
  created_at: string
  /** Set when the server confirmed it holds this photo (needs the photo_backup consent). */
  uploaded_at?: string | null
  /** Set when the server refused this photo for good (wrong type, too big, id clash). */
  upload_error?: string | null
}

export interface VaccinationRecord {
  record_id: string
  animal_id: string
  vaccine_name: string
  given_on: string // YYYY-MM-DD
  next_due_on?: string | null
  notes?: string | null
  version?: number
  created_at: string
}

/** What a farmer can see for themselves. `follow_up` is only a date to look at a case again. */
export type HealthEventType =
  | 'not_eating' | 'fever' | 'low_milk' | 'loose_dung' | 'cough' | 'injury' | 'vet_visit' | 'other'
  | 'follow_up'

export interface HealthEventRecord {
  record_id: string
  animal_id: string
  case_id?: string | null
  event_type: HealthEventType
  observed_on: string // YYYY-MM-DD
  notes?: string | null
  /** A day the farmer chose to look again. */
  follow_up_on?: string | null
  follow_up_done_on?: string | null
  version?: number
  created_at: string
}

export type BreedingEventType = 'heat' | 'insemination' | 'pregnancy_confirmed' | 'calving'

export interface BreedingRecord {
  record_id: string
  animal_id: string
  event_type: BreedingEventType
  event_on: string // YYYY-MM-DD
  notes?: string | null
  version?: number
  created_at: string
}

export type SyncStatus =
  | 'pending'
  | 'syncing'
  | 'completed'
  | 'failed'
  | 'dead_letter'

export type QueueActionType =
  | 'animal.upsert'
  | 'animal.delete'
  | 'case.upsert'
  | 'create_animal'
  | 'update_animal'
  | 'create_case'
  | 'record_approval'
  | 'paravet_batch_sync'

export type QueueEntityType =
  | 'animal'
  | 'case'
  | 'approval'
  | 'batch'
  | 'vaccination'
  | 'breeding'
  | 'health'

export interface SyncQueueItemRecord {
  queue_item_id: string
  idempotency_key: string
  action_type: QueueActionType | string
  entity_type: QueueEntityType | string
  entity_id: string
  payload: Record<string, unknown>
  sync_status: SyncStatus | string
  retry_count: number
  last_error?: string | null
  created_at: string
  updated_at: string
  last_attempt_at?: string | null
}

export type StorageErrorCode =
  | 'DB_INIT_FAILED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_IDEMPOTENCY_KEY'
  | 'INVALID_TRANSITION'
  | 'STALE_ATTEMPT'
  | 'OPERATION_FAILED'

export class LocalStorageError extends Error {
  readonly code: StorageErrorCode

  constructor(code: StorageErrorCode, message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'LocalStorageError'
    this.code = code
  }
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16)
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8
    return value.toString(16)
  })
}

export function nowIsoUtc(): string {
  return new Date().toISOString()
}
