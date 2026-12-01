import { retryAsync, splitBackupForUpload } from '@invoxa/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../auth/SessionProvider';
import {
  cacheRead,
  cacheWrite,
  isOfflineError,
  readQueue,
  removeQueued,
  setQueuedConflict,
  setQueuedFailure,
} from '../lib/offline';
import { ApiError } from './client';
import {
  acceptInvite,
  applyLateFee,
  billProjectTime,
  createBusiness,
  createClient,
  createDocument,
  createInvite,
  deleteAccount,
  createExpense,
  createProject,
  createRecurring,
  createSavedItem,
  createTimeEntry,
  deleteClient,
  deleteDocument,
  deleteExpense,
  deleteProject,
  deleteRecurring,
  deleteTimeEntry,
  discardTimer,
  draftWithAi,
  duplicateDocument,
  fetchAging,
  fetchBackup,
  fetchCashFlow,
  fetchDocumentsCsv,
  fetchExpensesCsv,
  fetchReceipt,
  fetchSalesByClient,
  fetchStatement,
  fetchTaxSummary,
  refineText,
  syncInvoices,
  fetchTeam,
  fetchExpenseReport,
  fetchReminders,
  fetchBrandAsset,
  fetchClient,
  fetchDocument,
  fetchExpense,
  fetchProfile,
  fetchProject,
  fetchSummary,
  fetchTimer,
  issueDocument,
  leaveBusiness,
  listActivity,
  listClients,
  listDocuments,
  listExpenses,
  listProjects,
  listRecurring,
  listSavedItems,
  listTimeEntries,
  previewBackup,
  recordPayment,
  removeLogo,
  removeMember,
  restoreBackup,
  revokeInvite,
  runRecurring,
  scanReceipt,
  transcribeAudio,
  setDocumentStatus,
  startTimer,
  stopTimer,
  transferOwnership,
  updateClient,
  updateDocument,
  updateExpense,
  updateMemberRole,
  updateProfile,
  updateProject,
  updateRecurring,
  uploadLogo,
  type ClientInput,
  type ProfileUpdate,
} from './endpoints';
import type {
  BackupCounts,
  BackupPreview,
  ClientListParams,
  DocumentDraftBody,
  DocumentListParams,
  DocumentListResponse,
  DocumentRecord,
  ReportRange,
  ExpenseCategory,
  ExpenseInput,
  PaymentInput,
  Profile,
  RestoreResult,
  ProjectInput,
  ProjectStatus,
  ReceiptScanResult,
  RecurringSchedule,
  Summary,
  TimeEntryInput,
} from './types';

/**
 * Query keys include the active business, so switching business can never show
 * another business's cached numbers.
 */
export const queryKeys = {
  profile: (businessId: string | null) => ['profile', businessId] as const,
  summary: (businessId: string | null) => ['summary', businessId] as const,
  documents: (businessId: string | null, params: DocumentListParams) =>
    ['documents', businessId, params] as const,
  document: (businessId: string | null, id: string) => ['document', businessId, id] as const,
  clients: (businessId: string | null, params: ClientListParams) =>
    ['clients', businessId, params] as const,
  client: (businessId: string | null, id: string) => ['client', businessId, id] as const,
  savedItems: (businessId: string | null) => ['saved-items', businessId] as const,
  brandAsset: (businessId: string | null, id: string) => ['brand-asset', businessId, id] as const,
  reminders: (businessId: string | null) => ['reminders', businessId] as const,
  recurring: (businessId: string | null) => ['recurring', businessId] as const,
  expenses: (
    businessId: string | null,
    params: { category?: ExpenseCategory; unbilled?: 'true' | 'false' },
  ) => ['expenses', businessId, params] as const,
  expenseReport: (businessId: string | null, params: { from?: string; to?: string }) =>
    ['expense-report', businessId, params] as const,
  timer: (businessId: string | null) => ['timer', businessId] as const,
  expense: (businessId: string | null, id: string) => ['expense', businessId, id] as const,
  projects: (businessId: string | null, params: { status?: ProjectStatus; clientId?: string }) =>
    ['projects', businessId, params] as const,
  project: (businessId: string | null, id: string) => ['project', businessId, id] as const,
  timeEntries: (businessId: string | null, projectId: string) =>
    ['time-entries', businessId, projectId] as const,
  team: (businessId: string | null) => ['team', businessId] as const,
  activity: (businessId: string | null) => ['activity', businessId] as const,
};

export function useTeam() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.team(activeBusinessId),
    queryFn: fetchTeam,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

function useTeamInvalidation() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.team(activeBusinessId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.activity(activeBusinessId) });
  };
}

export function useCreateInvite() {
  const invalidate = useTeamInvalidation();
  return useMutation({
    mutationFn: (role: 'staff' | 'viewer') => createInvite(role),
    onSuccess: invalidate,
  });
}

export function useRevokeInvite() {
  const invalidate = useTeamInvalidation();
  return useMutation({ mutationFn: (id: string) => revokeInvite(id), onSuccess: invalidate });
}

export function useAcceptInvite() {
  return useMutation({ mutationFn: (code: string) => acceptInvite(code) });
}

export function useCreateBusiness() {
  return useMutation({
    mutationFn: (input: { name: string; currency?: string; language?: string }) =>
      createBusiness(input),
  });
}

export function useUpdateMemberRole() {
  const invalidate = useTeamInvalidation();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: 'staff' | 'viewer' }) =>
      updateMemberRole(id, role),
    onSuccess: invalidate,
  });
}

export function useRemoveMember() {
  const invalidate = useTeamInvalidation();
  return useMutation({ mutationFn: (id: string) => removeMember(id), onSuccess: invalidate });
}

export function useLeaveBusiness() {
  return useMutation({ mutationFn: leaveBusiness });
}

export function useTransferOwnership() {
  const invalidate = useTeamInvalidation();
  return useMutation({
    mutationFn: (membershipId: string) => transferOwnership(membershipId),
    onSuccess: invalidate,
  });
}

export function useExportBackup() {
  return useMutation({ mutationFn: fetchBackup });
}

const BACKUP_COUNT_KEYS = [
  'clients',
  'projects',
  'documents',
  'expenses',
  'timeEntries',
  'savedItems',
  'recurring',
] as const;

function emptyCounts(): BackupCounts {
  return {
    clients: 0,
    projects: 0,
    documents: 0,
    expenses: 0,
    timeEntries: 0,
    savedItems: 0,
    recurring: 0,
  };
}

function addCounts(target: BackupCounts, source: BackupCounts): void {
  for (const key of BACKUP_COUNT_KEYS) target[key] += source[key];
}

const BACKUP_PART_ATTEMPTS = 6;

/**
 * A backup part is safe to send twice: restore merges and preview only reads.
 * A rate-limit window or a sleeping/failing server therefore delays a large
 * restore instead of aborting it. Validation and permission errors are final.
 */
function shouldRetryBackupPart(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code === 'RATE_LIMITED' || error.code === 'NETWORK' || error.code === 'TIMEOUT') {
    return true;
  }
  return error.status === 502 || error.status === 503 || error.status === 504;
}

function backupPartDelay(error: unknown, attempt: number): number {
  // The rate limiter says how long its window has left; otherwise back off.
  if (error instanceof ApiError && error.retryAfterSeconds) {
    return Math.min(error.retryAfterSeconds * 1000, 60_000);
  }
  return Math.min(2_000 * 2 ** attempt, 30_000);
}

function sendBackupPart<T>(send: () => Promise<T>): Promise<T> {
  return retryAsync(send, {
    attempts: BACKUP_PART_ATTEMPTS,
    shouldRetry: shouldRetryBackupPart,
    delayMs: backupPartDelay,
  });
}

/**
 * A file can be larger than the restore route's body limit, so both calls split
 * it into parts and add up what each part reports. Same file, same merge rules.
 */
export function usePreviewBackup() {
  return useMutation({
    mutationFn: async (file: unknown): Promise<BackupPreview> => {
      const counts = emptyCounts();
      let existingDocuments = 0;
      let exportedAt: string | null = null;

      for (const part of splitBackupForUpload(file)) {
        const preview = await sendBackupPart(() => previewBackup(part));
        addCounts(counts, preview.counts);
        existingDocuments += preview.existingDocuments;
        exportedAt = exportedAt ?? preview.exportedAt;
      }

      return { counts, existingDocuments, exportedAt };
    },
  });
}

export function useRestoreBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: unknown): Promise<RestoreResult> => {
      const restored = emptyCounts();
      const skipped = { documents: 0, expenses: 0, timeEntries: 0, savedItems: 0, recurring: 0 };
      let business: RestoreResult['business'] | null = null;
      const parts = splitBackupForUpload(file);
      let completed = 0;

      try {
        for (const part of parts) {
          const result = await sendBackupPart(() => restoreBackup(part));
          addCounts(restored, result.restored);
          skipped.documents += result.skipped.documents;
          skipped.expenses += result.skipped.expenses;
          skipped.timeEntries += result.skipped.timeEntries;
          skipped.savedItems += result.skipped.savedItems;
          skipped.recurring += result.skipped.recurring;
          business = result.business;
          completed += 1;
        }
      } catch (error) {
        if (completed === 0 || !(error instanceof Error)) throw error;
        // The earlier parts were written and are kept, so say what to do next
        // instead of implying the whole restore was undone.
        throw new Error(
          `${error.message} Restore stopped after ${completed} of ${parts.length} parts. ` +
            'What was already added is kept, so run Restore again to finish.',
        );
      }

      if (!business) {
        throw new Error('The restore returned no business');
      }
      return { restored, skipped, business };
    },
    onSettled: () => {
      // A restore that stopped part-way still wrote records, so no cached
      // number is trustworthy after success or failure.
      queryClient.clear();
    },
  });
}

export function useDeleteAccount() {
  const { signOut } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => deleteAccount(password),
    onSuccess: async () => {
      queryClient.clear();
      await signOut();
    },
  });
}

/** The log pages backwards; a new entry cannot shift an existing row. */
export function useActivityPages(enabled: boolean) {
  const { activeBusinessId } = useSession();
  return useInfiniteQuery({
    queryKey: queryKeys.activity(activeBusinessId),
    queryFn: ({ pageParam }) => listActivity(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

export function useProfile() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.profile(activeBusinessId),
    queryFn: fetchProfile,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    staleTime: 30_000,
  });
}

export function useProjects(params: { status?: ProjectStatus; clientId?: string } = {}) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.projects(activeBusinessId, params),
    queryFn: () => listProjects(params),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useProject(id: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.project(activeBusinessId, id ?? ''),
    queryFn: () => fetchProject(id as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(id),
  });
}

function useProjectInvalidation(id?: string) {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['projects', activeBusinessId] });
    if (id)
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(activeBusinessId, id) });
    void queryClient.invalidateQueries({ queryKey: ['time-entries', activeBusinessId] });
  };
}

export function useCreateProject() {
  const invalidate = useProjectInvalidation();
  return useMutation({
    mutationFn: (input: ProjectInput) => createProject(input),
    onSuccess: invalidate,
  });
}

export function useUpdateProject(id: string) {
  const invalidate = useProjectInvalidation(id);
  return useMutation({
    mutationFn: (input: Partial<ProjectInput>) => updateProject(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteProject() {
  const invalidate = useProjectInvalidation();
  return useMutation({ mutationFn: (id: string) => deleteProject(id), onSuccess: invalidate });
}

export function useTimeEntries(projectId: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.timeEntries(activeBusinessId, projectId ?? ''),
    queryFn: () => listTimeEntries({ projectId: projectId as string, limit: 200 }),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(projectId),
  });
}

export function useCreateTimeEntry(projectId: string) {
  const invalidate = useProjectInvalidation(projectId);
  return useMutation({
    mutationFn: (input: TimeEntryInput) => createTimeEntry(input),
    onSuccess: invalidate,
  });
}

export function useDeleteTimeEntry(projectId: string) {
  const invalidate = useProjectInvalidation(projectId);
  return useMutation({ mutationFn: (id: string) => deleteTimeEntry(id), onSuccess: invalidate });
}

export function useBillProjectTime(projectId: string) {
  const invalidate = useProjectInvalidation(projectId);
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return useMutation({
    mutationFn: () => billProjectTime(projectId),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ['documents', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    },
  });
}

export function useExpenses(
  params: { category?: ExpenseCategory; unbilled?: 'true' | 'false' } = {},
) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.expenses(activeBusinessId, params),
    queryFn: () => listExpenses(params),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useExpense(id: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.expense(activeBusinessId, id ?? ''),
    queryFn: () => fetchExpense(id as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(id),
  });
}

function useExpenseInvalidation(id?: string) {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['expenses', activeBusinessId] });
    if (id)
      void queryClient.invalidateQueries({ queryKey: queryKeys.expense(activeBusinessId, id) });
  };
}

export function useCreateExpense() {
  const invalidate = useExpenseInvalidation();
  return useMutation({
    mutationFn: (input: ExpenseInput) => createExpense(input),
    onSuccess: invalidate,
  });
}

export function useUpdateExpense(id: string) {
  const invalidate = useExpenseInvalidation(id);
  return useMutation({
    mutationFn: (input: Partial<ExpenseInput>) => updateExpense(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteExpense() {
  const invalidate = useExpenseInvalidation();
  return useMutation({ mutationFn: (id: string) => deleteExpense(id), onSuccess: invalidate });
}

export function useExpenseReport(params: { from?: string; to?: string } = {}) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.expenseReport(activeBusinessId, params),
    queryFn: () => fetchExpenseReport(params),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useTimer() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.timer(activeBusinessId),
    queryFn: fetchTimer,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    refetchInterval: 60_000,
  });
}

function useTimerInvalidation() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.timer(activeBusinessId) });
    void queryClient.invalidateQueries({ queryKey: ['time-entries', activeBusinessId] });
    void queryClient.invalidateQueries({ queryKey: ['projects', activeBusinessId] });
  };
}

export function useStartTimer() {
  const invalidate = useTimerInvalidation();
  return useMutation({
    mutationFn: (input: { projectId: string; description?: string }) => startTimer(input),
    onSuccess: invalidate,
  });
}

export function useStopTimer() {
  const invalidate = useTimerInvalidation();
  return useMutation({ mutationFn: () => stopTimer(), onSuccess: invalidate });
}

export function useDiscardTimer() {
  const invalidate = useTimerInvalidation();
  return useMutation({ mutationFn: () => discardTimer(), onSuccess: invalidate });
}

export function useScanReceipt() {
  return useMutation({
    mutationFn: (image: string): Promise<{ receipt: ReceiptScanResult; remaining: number }> =>
      scanReceipt(image),
  });
}

export function useApplyLateFee() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: (id: string) => applyLateFee(id),
    onSuccess: (result) => onDocumentChange(result.document),
  });
}

export function useReminders() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.reminders(activeBusinessId),
    queryFn: fetchReminders,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    staleTime: 60_000,
  });
}

export function useRecurringSchedules() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.recurring(activeBusinessId),
    queryFn: listRecurring,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

function useRecurringInvalidation() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.recurring(activeBusinessId) });
    void queryClient.invalidateQueries({ queryKey: ['documents', activeBusinessId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.reminders(activeBusinessId) });
  };
}

export function useCreateRecurring() {
  const invalidate = useRecurringInvalidation();
  return useMutation({
    mutationFn: (input: {
      documentId: string;
      interval: 'weekly' | 'monthly' | 'yearly';
      intervalCount?: number;
      startDate?: string;
      dueDays?: number;
      endDate?: string;
    }) => createRecurring(input),
    onSuccess: invalidate,
  });
}

export function useUpdateRecurring() {
  const invalidate = useRecurringInvalidation();
  return useMutation({
    mutationFn: ({
      id,
      ...input
    }: {
      id: string;
      interval?: 'weekly' | 'monthly' | 'yearly';
      intervalCount?: number;
      dueDays?: number;
      endDate?: string | null;
      active?: boolean;
    }) => updateRecurring(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteRecurring() {
  const invalidate = useRecurringInvalidation();
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return useMutation({
    mutationFn: (id: string) => deleteRecurring(id),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<{ schedules: RecurringSchedule[] } | undefined>(
        queryKeys.recurring(activeBusinessId),
        (current) => current && { schedules: current.schedules.filter((s) => s.id !== id) },
      );
      invalidate();
    },
  });
}

export function useRunRecurring() {
  const invalidate = useRecurringInvalidation();
  return useMutation({
    mutationFn: runRecurring,
    onSuccess: invalidate,
  });
}

export function useSummary() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.summary(activeBusinessId),
    queryFn: async () => {
      try {
        const summary = await fetchSummary();
        if (activeBusinessId) await cacheWrite(activeBusinessId, 'summary', summary);
        return summary;
      } catch (error) {
        // With no signal the last dashboard stays readable, clearly stale.
        if (activeBusinessId && isOfflineError(error)) {
          const cached = await cacheRead<Summary>(activeBusinessId, 'summary');
          if (cached) return cached;
        }
        throw error;
      }
    },
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

/** Cursor paging: each page continues strictly after the last row. */
export function useDocumentPages(params: Omit<DocumentListParams, 'cursor'>) {
  const { status, activeBusinessId } = useSession();
  return useInfiniteQuery({
    queryKey: queryKeys.documents(activeBusinessId, params),
    queryFn: async ({ pageParam }) => {
      const key = `documents-${JSON.stringify(params)}`;
      try {
        const page = await listDocuments({ ...params, cursor: pageParam });
        if (activeBusinessId && !pageParam) await cacheWrite(activeBusinessId, key, page);
        return page;
      } catch (error) {
        if (activeBusinessId && !pageParam && isOfflineError(error)) {
          const cached = await cacheRead<DocumentListResponse>(activeBusinessId, key);
          if (cached) return cached;
        }
        throw error;
      }
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useDocument(id: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.document(activeBusinessId, id ?? ''),
    queryFn: () => fetchDocument(id as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(id),
  });
}

/** A stored logo or signature by ID, used to render issued documents as sent. */
export function useBrandAsset(id: string | null | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.brandAsset(activeBusinessId, id ?? ''),
    queryFn: () => fetchBrandAsset(id as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(id),
    staleTime: 5 * 60_000,
  });
}

export function useClients(params: ClientListParams) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.clients(activeBusinessId, params),
    queryFn: () => listClients(params),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    staleTime: 15_000,
  });
}

export function useClientDetail(id: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.client(activeBusinessId, id ?? ''),
    queryFn: () => fetchClient(id as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(id),
  });
}

export function useSavedItems() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: queryKeys.savedItems(activeBusinessId),
    queryFn: listSavedItems,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    staleTime: 60_000,
  });
}

/** Any change to a document touches the lists, the summary and that document. */
function useDocumentCacheUpdates() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return (document?: DocumentRecord) => {
    if (document) {
      queryClient.setQueryData(queryKeys.document(activeBusinessId, document.id), {
        document,
      });
    }
    void queryClient.invalidateQueries({ queryKey: ['documents', activeBusinessId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    void queryClient.invalidateQueries({ queryKey: ['clients', activeBusinessId] });
    void queryClient.invalidateQueries({ queryKey: ['client', activeBusinessId] });
  };
}

export function useTranscribeAudio() {
  return useMutation({
    mutationFn: (audio: string) => transcribeAudio(audio),
  });
}

export function useAiDraft() {
  return useMutation({
    mutationFn: (input: { prompt: string; docType: 'invoice' | 'estimate' | 'credit_note' }) =>
      draftWithAi(input),
  });
}

export function useCreateDocument() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: (
      input: DocumentDraftBody & {
        clientUuid: string;
        docType: 'invoice' | 'estimate' | 'credit_note';
      },
    ) => createDocument(input),
    onSuccess: (result) => onDocumentChange(result.document),
  });
}

export function useUpdateDocument() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<DocumentDraftBody> }) =>
      updateDocument(id, input),
    onSuccess: (result) => onDocumentChange(result.document),
  });
}

export function useIssueDocument() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: ({ id, dueDate }: { id: string; dueDate?: string }) =>
      issueDocument(id, dueDate ? { dueDate } : {}),
    onSuccess: (result) => onDocumentChange(result.document),
  });
}

export function useRecordPayment() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PaymentInput }) => recordPayment(id, input),
    onSuccess: (result) => onDocumentChange(result.document),
  });
}

export function useSetDocumentStatus() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'sent' | 'paid' | 'void' }) =>
      setDocumentStatus(id, status),
    onSuccess: (result) => onDocumentChange(result.document),
  });
}

export function useDeleteDocument() {
  const onDocumentChange = useDocumentCacheUpdates();
  return useMutation({
    mutationFn: (id: string) => deleteDocument(id),
    onSuccess: () => onDocumentChange(),
  });
}

export function useCreateClient() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return useMutation({
    mutationFn: (input: ClientInput) => createClient(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clients', activeBusinessId] });
    },
  });
}

export function useUpdateClient() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ClientInput }) => updateClient(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clients', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: ['client', activeBusinessId] });
    },
  });
}

export function useDeleteClient() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return useMutation({
    mutationFn: (id: string) => deleteClient(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clients', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: ['client', activeBusinessId] });
    },
  });
}

export function useCreateSavedItem() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();
  return useMutation({
    mutationFn: (input: { description: string; unitPrice: number; currency: string }) =>
      createSavedItem(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedItems(activeBusinessId) });
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return useMutation({
    mutationFn: (input: ProfileUpdate) => updateProfile(input),
    onSuccess: (profile: Profile) => {
      queryClient.setQueryData(queryKeys.profile(activeBusinessId), profile);
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    },
  });
}

export function useUploadLogo() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return useMutation({
    mutationFn: (dataUrl: string) => uploadLogo(dataUrl),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile(activeBusinessId) });
    },
  });
}

export function useRemoveLogo() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return useMutation({
    mutationFn: () => removeLogo(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile(activeBusinessId) });
    },
  });
}

export function useDuplicateDocument() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return useMutation({
    mutationFn: (id: string) => duplicateDocument(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    },
  });
}

export function useCashFlow(range: ReportRange) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['cash-flow', activeBusinessId, range],
    queryFn: () => fetchCashFlow(range),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useAging() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['aging', activeBusinessId],
    queryFn: fetchAging,
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useSalesByClient(range: ReportRange) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['sales-by-client', activeBusinessId, range],
    queryFn: () => fetchSalesByClient(range),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useTaxSummary(range: ReportRange) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['tax-summary', activeBusinessId, range],
    queryFn: () => fetchTaxSummary(range),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
  });
}

export function useStatement(clientId: string | undefined, range: ReportRange = {}) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['statement', activeBusinessId, clientId ?? '', range],
    queryFn: () => fetchStatement(clientId as string, range),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(clientId),
  });
}

export function useReceipt(id: string | undefined) {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['receipt', activeBusinessId, id ?? ''],
    queryFn: () => fetchReceipt(id as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId) && Boolean(id),
  });
}

export function useRefineText() {
  return useMutation({
    mutationFn: (input: {
      text: string;
      tone: 'shorter' | 'friendlier' | 'formal' | 'clearer';
      language?: string;
    }) => refineText(input),
  });
}

/** Export helpers, kept here so screens share the same request paths. */
export const exportFunctions = { fetchDocumentsCsv, fetchExpensesCsv };

/** The drafts written on this phone that the server has not seen yet. */
export function useOfflineDrafts() {
  const { status, activeBusinessId } = useSession();
  return useQuery({
    queryKey: ['offline-drafts', activeBusinessId],
    queryFn: () => readQueue(activeBusinessId as string),
    enabled: status === 'signedIn' && Boolean(activeBusinessId),
    staleTime: 0,
  });
}

/**
 * Sends the queue once: created and updated items leave it, conflicts stay and
 * carry the server's answer so the banner can ask the user what to do.
 */
export function useSyncOfflineDrafts() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return useMutation({
    mutationFn: async () => {
      if (!activeBusinessId) throw new Error('Choose a business first');
      const queue = await readQueue(activeBusinessId);
      // A draft the user has already been asked about waits for their answer.
      const pending = queue.filter((item) => !item.conflict);
      if (pending.length === 0) {
        return { sent: 0, synced: 0, conflicts: 0, remaining: queue.length };
      }

      const response = await syncInvoices(
        pending.map((item) => ({
          baseUpdatedAt: item.baseUpdatedAt,
          document: { ...item.payload, clientUuid: item.clientUuid, docType: item.docType },
        })),
      );
      const done = response.results
        .filter((result) => result.status === 'created' || result.status === 'updated')
        .map((result) => result.clientUuid);
      await removeQueued(activeBusinessId, done);

      const conflicts = response.results.filter((result) => result.status === 'conflict');
      for (const result of conflicts) {
        await setQueuedConflict(activeBusinessId, result.clientUuid, {
          message: result.message ?? 'This draft changed on another device.',
          detectedAt: new Date().toISOString(),
          serverUpdatedAt: result.document?.updatedAt ?? null,
          serverDocumentId: result.document?.id ?? null,
          serverNumber: result.document?.number ?? null,
          serverStatus: result.document?.status ?? null,
          serverTotal: result.document?.totals.total ?? null,
        });
      }

      // A draft the server would not take stays queued with its reason, so the
      // user can see why and decide, instead of it waiting forever unexplained.
      const failed = response.results.filter((result) => result.status === 'failed');
      for (const result of failed) {
        await setQueuedFailure(activeBusinessId, result.clientUuid, {
          message: result.message ?? 'The server did not accept this draft.',
          detectedAt: new Date().toISOString(),
        });
      }
      return {
        sent: pending.length,
        synced: done.length,
        conflicts: conflicts.length,
        failed: failed.length,
        remaining: (await readQueue(activeBusinessId)).length,
      };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['offline-drafts', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: ['documents', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    },
  });
}

export type OfflineConflictAction = 'keep' | 'discard';

/**
 * The user's answer to a sync conflict. Keeping the phone copy sends it with the
 * `keep-mine` resolution: the server writes it over its draft, or saves it as a
 * new draft when the server copy was already issued. Discarding drops it here.
 */
export function useResolveOfflineConflict() {
  const queryClient = useQueryClient();
  const { activeBusinessId } = useSession();

  return useMutation({
    mutationFn: async (input: { clientUuid: string; action: OfflineConflictAction }) => {
      if (!activeBusinessId) throw new Error('Choose a business first');
      const queue = await readQueue(activeBusinessId);
      const item = queue.find((entry) => entry.clientUuid === input.clientUuid);
      if (!item) return { status: 'gone' as const };

      if (input.action === 'discard') {
        await removeQueued(activeBusinessId, [item.clientUuid]);
        return { status: 'discarded' as const };
      }

      const response = await syncInvoices([
        {
          baseUpdatedAt: null,
          resolution: 'keep-mine',
          document: { ...item.payload, clientUuid: item.clientUuid, docType: item.docType },
        },
      ]);
      const result = response.results[0];
      if (result && (result.status === 'created' || result.status === 'updated')) {
        await removeQueued(activeBusinessId, [item.clientUuid]);
        return { status: 'kept' as const };
      }

      // Still refused: keep the draft and show the server's reason.
      const message = result?.message ?? 'The server did not accept this copy.';
      await setQueuedConflict(activeBusinessId, item.clientUuid, {
        message,
        detectedAt: new Date().toISOString(),
        serverUpdatedAt: result?.document?.updatedAt ?? item.conflict?.serverUpdatedAt ?? null,
        serverDocumentId: result?.document?.id ?? item.conflict?.serverDocumentId ?? null,
        serverNumber: result?.document?.number ?? item.conflict?.serverNumber ?? null,
        serverStatus: result?.document?.status ?? item.conflict?.serverStatus ?? null,
        serverTotal: result?.document?.totals.total ?? item.conflict?.serverTotal ?? null,
      });
      throw new Error(message);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['offline-drafts', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: ['documents', activeBusinessId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary(activeBusinessId) });
    },
  });
}
