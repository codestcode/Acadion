export type UserRole = "admin" | "advisor" | "viewer";
export type UserStatus = "pending" | "active" | "rejected";
export type RiskLevel = "low" | "medium" | "high";
export type ServableModelKey =
  | "lightgbm"
  | "ensemble"
  | "mlp"
  | "tabular_resnet"
  | "confirmed_lightgbm"
  | "confirmed_ensemble"
  | "quick_lightgbm"
  | "quick_confirmed_lightgbm";
export type PredictionMode = "all_students" | "confirmed_outcomes";
export type PredictedLabel = "Not Dropout" | "Dropout" | "Graduate";
export type CaseStatus = "new" | "contacted" | "in_progress" | "resolved" | "dropped_out";
export type BatchJobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status?: UserStatus;
  is_active: boolean;
  student_id?: string | null;
  office_hours?: string | null;
  email_signature?: string | null;
  totp_enabled?: boolean;
  approved_at?: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface SignupResponse {
  id: string;
  name: string;
  email: string;
  status: "pending";
  message: string;
}

export interface AssignableUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  uptime_seconds: number;
  database: "ok" | "error";
  models_loaded: Record<string, boolean>;
}

export interface RiskThresholds {
  low_max: number;
  high_min: number;
}

export interface ConfigResponse {
  app_version: string;
  default_model: ServableModelKey;
  servable_models: ServableModelKey[];
  risk_thresholds: RiskThresholds;
  max_csv_size_bytes: number;
  max_csv_rows: number;
}

export interface StudentFeatures {
  marital_status: number;
  application_mode: number;
  application_order: number;
  course: number;
  daytime_evening_attendance: number;
  previous_qualification: number;
  previous_qualification_grade: number;
  nationality: number;
  mothers_qualification: number;
  fathers_qualification: number;
  mothers_occupation: number;
  fathers_occupation: number;
  admission_grade: number;
  displaced: number;
  educational_special_needs: number;
  debtor: number;
  tuition_fees_up_to_date: number;
  gender: number;
  scholarship_holder: number;
  age_at_enrollment: number;
  international: number;
  cu_1st_sem_credited: number;
  cu_1st_sem_enrolled: number;
  cu_1st_sem_evaluations: number;
  cu_1st_sem_approved: number;
  cu_1st_sem_grade: number;
  cu_1st_sem_without_evaluations: number;
  cu_2nd_sem_credited: number;
  cu_2nd_sem_enrolled: number;
  cu_2nd_sem_evaluations: number;
  cu_2nd_sem_approved: number;
  cu_2nd_sem_grade: number;
  cu_2nd_sem_without_evaluations: number;
  unemployment_rate: number;
  inflation_rate: number;
  gdp: number;
}

export interface ReasonItem {
  code: string;
  direction: "risk" | "protective";
  label: string;
}

export interface InterventionItem {
  category: string;
  action: string;
  priority: "high" | "medium" | "low";
}

export interface FeatureContributionItem {
  feature: string;
  contribution: number;
  direction: "risk" | "protective";
}

export interface EnrichedPrediction {
  prediction_id: string | null;
  student_id: string | null;
  model: ServableModelKey;
  model_version: string;
  predicted_class: 0 | 1;
  predicted_label: PredictedLabel;
  dropout_probability: number;
  not_dropout_probability: number;
  threshold: number;
  risk_level: RiskLevel;
  reasons: ReasonItem[];
  interventions: InterventionItem[];
  feature_contributions: FeatureContributionItem[] | null;
  saved: boolean;
  created_at: string | null;
}

export interface ModelAgreementSummary {
  all_agree: boolean;
  majority_label: "Not Dropout" | "Dropout";
  dropout_votes: number;
  not_dropout_votes: number;
  max_probability_spread: number;
  summary: string;
}

export interface CompareModelsResponse {
  results: EnrichedPrediction[];
  agreement: ModelAgreementSummary;
}

export interface WhatIfSnapshot {
  dropout_probability: number;
  not_dropout_probability: number;
  predicted_class: 0 | 1;
  predicted_label: PredictedLabel;
  risk_level: RiskLevel;
  reasons: ReasonItem[];
  interventions: InterventionItem[];
}

export interface WhatIfResponse {
  model: ServableModelKey;
  before: WhatIfSnapshot;
  after: WhatIfSnapshot;
  delta_probability: number;
  delta_points: number;
  applied_overrides: Record<string, number>;
}

export interface PredictionRecord {
  id: string;
  student_id: string;
  batch_job_id: string | null;
  model_name: string;
  model_version: string;
  dropout_probability: number;
  predicted_label: string;
  risk_level: RiskLevel;
  feature_contributions: FeatureContributionItem[] | null;
  reasons: ReasonItem[] | null;
  interventions: InterventionItem[] | null;
  limited_reliability?: boolean;
  reliability_reason?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface CohortSummary {
  id: string;
  name: string;
  academic_year: string;
  source_filename: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  deleted_at: string | null;
  student_count: number;
  screened_count: number;
  high_risk_count: number;
  average_risk: number | null;
}

export interface CsvRowError {
  row: number;
  column: string;
  reason: string;
}

export interface CsvUploadResponse {
  cohort_id: string;
  filename: string;
  total_rows: number;
  inserted_count: number;
  dry_run: boolean;
  valid: boolean;
  errors: CsvRowError[];
}

export interface BatchJob {
  id: string;
  cohort_id: string;
  model_name: string;
  status: BatchJobStatus;
  total: number;
  processed: number;
  error_report: Array<{ student_id: string; reason: string }> | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentListItem {
  id: string;
  external_student_id: string;
  full_name?: string | null;
  email?: string | null;
  advisor_id?: string | null;
  major_id?: string | null;
  major_name_en?: string | null;
  major_name_ar?: string | null;
  major_code?: string | null;
  cohort_id: string;
  course: number;
  debtor: number;
  tuition_fees_up_to_date: number;
  scholarship_holder: number;
  age_at_enrollment: number;
  sem1_pass_rate: number;
  sem2_pass_rate: number;
  latest_prediction: PredictionRecord | null;
  active_case_id: string | null;
  active_case_status: CaseStatus | null;
  created_at: string;
}

export interface PaginatedStudents {
  items: StudentListItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface StudentDetail extends StudentListItem {
  features: StudentFeatures;
  updated_at: string;
}

export interface CaseRead {
  id: string;
  student_id: string;
  student_external_id: string;
  student_full_name?: string | null;
  student_course: number;
  cohort_id: string;
  status: CaseStatus;
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  is_overdue: boolean;
  recommended_interventions: string[];
  risk_at_creation: number | null;
  current_risk: number | null;
  current_risk_level: RiskLevel | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface CaseNote {
  id: string;
  case_id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
}

export interface CaseEvent {
  id: string;
  case_id: string;
  from_status: string | null;
  to_status: string;
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
}

export interface CaseDetail extends CaseRead {
  notes: CaseNote[];
  events: CaseEvent[];
}

export interface AnalyticsOverview {
  total_students: number;
  screened_students: number;
  high_risk_count: number;
  high_risk_percentage: number;
  medium_risk_count: number;
  low_risk_count: number;
  average_cohort_risk: number | null;
  active_model: {
    name: string;
    display_name: string;
    test_accuracy: number | null;
    test_roc_auc: number | null;
  };
  risk_distribution: Array<{
    risk_level: RiskLevel;
    count: number;
    percentage: number;
  }>;
  risk_by_course: Array<{
    course: number;
    student_count: number;
    high_risk_count: number;
    average_risk: number;
  }>;
  top_drivers: Array<{
    code: string;
    label: string;
    count: number;
    percentage: number;
  }>;
  priority_students: StudentListItem[];
}

export interface ConstellationPoint {
  student_id: string;
  external_student_id: string;
  course: number;
  dropout_probability: number;
  risk_level: RiskLevel;
  sem2_pass_rate: number;
  tuition_fees_up_to_date: number;
  debtor: number;
  active_case_id: string | null;
  active_case_status: CaseStatus | null;
}

export interface AnalyticsConstellationResponse {
  total: number;
  points: ConstellationPoint[];
}

export interface ModelRegistryItem {
  id: string;
  name: string;
  display_name: string;
  version: string;
  is_production: boolean;
  is_servable: boolean;
  is_loaded: boolean;
  metrics: {
    cv_accuracy?: number;
    cv_roc_auc?: number;
    cv_dropout_f1?: number;
    test_accuracy?: number;
    test_roc_auc?: number;
    dropout_precision?: number;
    dropout_recall?: number;
    dropout_f1?: number;
    not_dropout_precision?: number;
    not_dropout_recall?: number;
    not_dropout_f1?: number;
    composite_score?: number;
    train_time_seconds?: number;
    confusion_matrix?: [[number, number], [number, number]];
    roc_curve?: Array<{ fpr: number; tpr: number }> | null;
    roc_curve_todo?: string | null;
  };
  loaded_at: string | null;
}

export interface AuditLogItem {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface PaginatedAuditLog {
  items: AuditLogItem[];
  total: number;
  page: number;
  page_size: number;
}
