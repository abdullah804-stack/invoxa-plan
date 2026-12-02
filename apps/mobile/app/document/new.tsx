import {
  addDays,
  can,
  computeTotals,
  DOCUMENT_TITLES,
  formatMoney,
  suggestRepeatDraft,
  type RepeatSuggestion,
  type TaxMode,
} from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  useClientDetail,
  useCreateDocument,
  useCreateSavedItem,
  useDocument,
  useExpenses,
  useProfile,
  useProject,
  useRefineText,
  useSavedItems,
  useUpdateDocument,
} from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { AiConsentCard, useAiConsent } from '../../src/components/AiConsent';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { ClientPicker } from '../../src/components/ClientPicker';
import { FilterChip } from '../../src/components/FilterChip';
import { ProjectPicker } from '../../src/components/ProjectPicker';
import { Screen } from '../../src/components/Screen';
import { Segmented } from '../../src/components/Segmented';
import { Sheet } from '../../src/components/Sheet';
import { Skeleton } from '../../src/components/Skeleton';
import { TextField } from '../../src/components/TextField';
import { TotalsBlock } from '../../src/components/TotalsBlock';
import { errorMessage } from '../../src/lib/errors';
import { enqueueDraft, isOfflineError } from '../../src/lib/offline';
import { formatMinutes } from '../../src/lib/time';
import {
  amountToInput,
  parseAmountToMinor,
  parsePercentToBasisPoints,
  parseQuantity,
} from '../../src/lib/money';
import { radius, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';
import type { DocumentDraftBody, DocumentDraftItemInput } from '../../src/api/types';

type DocType = 'invoice' | 'estimate' | 'credit_note';
type DiscountType = 'none' | 'percent' | 'fixed';

interface ItemDraft {
  key: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  /** "hours", "days" or whatever the line is priced in; kept on reuse. */
  unit?: string;
  /** Kept when the line came from tracked time, so saving keeps the link. */
  timeEntryIds?: string[];
  /** Kept when the line carries a billable expense. */
  expenseIds?: string[];
}

const DOC_TYPE_OPTIONS: { value: DocType; label: string }[] = [
  { value: 'invoice', label: 'Invoice' },
  { value: 'estimate', label: 'Estimate' },
  { value: 'credit_note', label: 'Credit' },
];

const DISCOUNT_OPTIONS: { value: DiscountType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'percent', label: 'Percent' },
  { value: 'fixed', label: 'Fixed' },
];

const TAX_OPTIONS: { value: TaxMode; label: string }[] = [
  { value: 'added', label: 'Added' },
  { value: 'included', label: 'Included' },
  { value: 'exempt', label: 'Exempt' },
];

const REFINE_TONES = [
  { value: 'clearer' as const, label: 'Clearer' },
  { value: 'shorter' as const, label: 'Shorter' },
  { value: 'friendlier' as const, label: 'Friendlier' },
  { value: 'formal' as const, label: 'Formal' },
];

/** The wizard asks for a couple of things per screen instead of one long form. */
const WIZARD_STEPS = ['type', 'dates', 'lines', 'project', 'pricing', 'notes', 'review'] as const;
type WizardStep = (typeof WIZARD_STEPS)[number];

const STEP_TITLES: Record<WizardStep, string> = {
  type: 'What are you making?',
  dates: 'When is it for?',
  lines: 'What are you charging for?',
  project: 'Project and time',
  pricing: 'Discount and tax',
  notes: 'Notes for your client',
  review: 'Your draft',
};

const STEP_HINTS: Record<WizardStep, string> = {
  type: 'Pick the document type and the client it goes to.',
  dates: 'Dates are optional. The defaults come from your business profile.',
  lines: 'One line per thing you charge for. A line can carry its own discount.',
  project: 'Link tracked time so this draft bills the hours you already worked.',
  pricing: 'Leave these as they are to charge no discount and no tax.',
  notes: 'Anything the client should see on the document.',
  review: 'Check it over, then save it as a draft. Nothing is issued yet.',
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDocType(value: unknown): value is DocType {
  return value === 'invoice' || value === 'estimate' || value === 'credit_note';
}

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function blankItem(): ItemDraft {
  return {
    key: `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    description: '',
    quantity: '1',
    unitPrice: '',
    discount: '',
  };
}

function newClientUuid(): string {
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function DocumentEditorScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { activeRole, activeBusinessId } = useSession();
  const params = useLocalSearchParams<{
    id?: string;
    docType?: string;
    clientId?: string;
    clientName?: string;
  }>();

  const editingId = typeof params.id === 'string' && params.id ? params.id : undefined;
  const existing = useDocument(editingId);
  const profile = useProfile();
  const savedItems = useSavedItems();
  const createDocument = useCreateDocument();
  const updateDocument = useUpdateDocument();
  const saveSavedItem = useCreateSavedItem();
  const refine = useRefineText();
  // Refine sends the note to an AI provider, so it asks the same one-time
  // notice as describing an invoice and scanning a receipt.
  const consent = useAiConsent();

  const [docType, setDocType] = useState<DocType>(
    isDocType(params.docType) ? params.docType : 'invoice',
  );
  const [currency, setCurrency] = useState(profile.data?.business.currency ?? 'USD');
  const [clientId, setClientId] = useState<string | null>(
    typeof params.clientId === 'string' && params.clientId ? params.clientId : null,
  );
  const [clientName, setClientName] = useState(
    typeof params.clientName === 'string' ? params.clientName : '',
  );
  const [items, setItems] = useState<ItemDraft[]>([blankItem()]);
  const [discountType, setDiscountType] = useState<DiscountType>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [taxMode, setTaxMode] = useState<TaxMode>('added');
  const [taxRate, setTaxRate] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');

  const [stepKey, setStepKey] = useState<WizardStep | null>(null);
  const [sideVisit, setSideVisit] = useState(false);
  const [repeat, setRepeat] = useState<RepeatSuggestion | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [defaultsApplied, setDefaultsApplied] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refineNotice, setRefineNotice] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [expensesOpen, setExpensesOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [addTime, setAddTime] = useState(true);

  const projectDetail = useProject(projectId ?? undefined);
  const unbilledExpenses = useExpenses({ unbilled: 'true' });
  // The client screen already caches this, so a repeat draft opens with the
  // history it needs and no extra request of its own.
  const clientDetail = useClientDetail(editingId ? undefined : (clientId ?? undefined));

  const canSaveItems = activeRole ? can(activeRole, 'savedItems:write') : false;
  const canSeeProjects = activeRole ? can(activeRole, 'projects:read') : false;
  const busy = createDocument.isPending || updateDocument.isPending;

  // The project screen only exists for roles that can see tracked time.
  const formSteps = useMemo<WizardStep[]>(
    () => WIZARD_STEPS.filter((key) => key !== 'project' || canSeeProjects),
    [canSeeProjects],
  );
  // Repeat invoices already know the client, the tax and the terms, so the flow
  // walks only "what is new" and the review. The other screens stay reachable
  // from the review for changing one part of the draft.
  const sequence = useMemo<WizardStep[]>(
    () => (repeat ? ['lines', 'review'] : formSteps),
    [repeat, formSteps],
  );
  const sideSteps = useMemo<WizardStep[]>(() => {
    const main: WizardStep[] = ['lines', 'review'];
    return formSteps.filter((key) => !main.includes(key));
  }, [formSteps]);
  const wantedStep: WizardStep = stepKey ?? sequence[0] ?? 'type';
  const step: WizardStep =
    sequence.includes(wantedStep) || sideSteps.includes(wantedStep)
      ? wantedStep
      : (sequence[0] ?? 'type');
  // A screen opened from the review is a short detour: it ends back at the
  // review rather than walking the whole flow again.
  const onSideStep =
    (sideSteps.includes(step) && !sequence.includes(step)) ||
    (sideVisit && step !== 'review' && step !== 'lines');
  const stepPosition = Math.max(0, sequence.indexOf(step));

  // Defaults for a new document come from the business profile.
  useEffect(() => {
    if (editingId || defaultsApplied || !profile.data) return;
    const business = profile.data.business;
    const today = todayIso();
    setCurrency(business.currency);
    setTaxMode(business.taxMode);
    setTaxRate(business.taxRateBp > 0 ? String(business.taxRateBp / 100) : '');
    setIssueDate((current) => current || today);
    setDueDate((current) => current || addDays(today, business.dueDays ?? 14));
    setDefaultsApplied(true);
  }, [profile.data, editingId, defaultsApplied]);

  // A draft being edited fills the form once; typing afterwards is never lost.
  useEffect(() => {
    const document = existing.data?.document;
    if (!document || hydrated) return;
    const docCurrency = document.currency;
    setDocType(document.docType);
    setCurrency(docCurrency);
    setClientId(document.clientId);
    setClientName(document.clientName ?? '');
    setProjectId(document.projectId);
    setItems(
      document.items.map((item) => ({
        key: item.id,
        description: item.description,
        quantity: String(item.quantity),
        unitPrice: amountToInput(item.unitPrice, docCurrency),
        discount: item.discountBp ? String(item.discountBp / 100) : '',
        ...(item.unit ? { unit: item.unit } : {}),
        ...(item.timeEntryIds?.length ? { timeEntryIds: item.timeEntryIds } : {}),
        ...(item.expenseIds?.length ? { expenseIds: item.expenseIds } : {}),
      })),
    );
    if (document.discount) {
      setDiscountType(document.discount.type);
      setDiscountValue(
        document.discount.type === 'percent'
          ? String(document.discount.valueBp / 100)
          : amountToInput(document.discount.valueMinor, docCurrency),
      );
    }
    setTaxMode(document.taxMode);
    setTaxRate(document.taxRateBp > 0 ? String(document.taxRateBp / 100) : '');
    setIssueDate(document.issueDate ?? '');
    setDueDate(document.dueDate ?? '');
    setValidUntil(document.validUntil ?? '');
    setReference(document.reference ?? '');
    setNotes(document.notes ?? '');
    setTerms(document.terms ?? '');
    setHydrated(true);
  }, [existing.data, hydrated]);

  /**
   * A client we have invoiced before arrives with most of the answer known: the
   * lines, their prices, the tax, the terms and the payment window. Those are
   * filled in once, and then the flow only asks what is different this time.
   *
   * Anything already typed wins, so picking a client late in the form never
   * replaces a line the user has begun to write.
   */
  const repeatAppliedFor = useRef<string | null>(null);
  useEffect(() => {
    if (editingId || !clientId || repeatAppliedFor.current === clientId) return;
    const documents = clientDetail.data?.documents;
    if (!documents) return;
    repeatAppliedFor.current = clientId;

    const suggestion = suggestRepeatDraft(documents);
    if (!suggestion) return;
    if (
      items.some((item) => item.description.trim() || item.unitPrice.trim() || item.discount.trim())
    ) {
      return;
    }

    setCurrency(suggestion.currency);
    setItems(
      suggestion.items.map((item) => ({
        key: blankItem().key,
        description: item.description,
        quantity: String(item.quantity),
        unitPrice: amountToInput(item.unitPrice, suggestion.currency),
        discount: item.discountBp ? String(item.discountBp / 100) : '',
        ...(item.unit ? { unit: item.unit } : {}),
      })),
    );
    setDiscountType(suggestion.discount ? suggestion.discount.type : 'none');
    setDiscountValue(
      suggestion.discount
        ? suggestion.discount.type === 'percent'
          ? String(suggestion.discount.valueBp / 100)
          : amountToInput(suggestion.discount.valueMinor, suggestion.currency)
        : '',
    );
    setTaxMode(suggestion.taxMode);
    setTaxRate(suggestion.taxRateBp > 0 ? String(suggestion.taxRateBp / 100) : '');
    setTerms(suggestion.terms ?? '');
    setProjectId(suggestion.projectId);
    // A repeat bills the lines on screen, never the project's unbilled hours.
    setAddTime(false);
    if (suggestion.dueDays !== null) {
      const today = todayIso();
      setIssueDate(today);
      setDueDate(addDays(today, suggestion.dueDays));
    }
    setRepeat(suggestion);
    // Stay put unless the client was literally the question being answered.
    setStepKey((current) => (current === null || current === 'type' ? 'lines' : current));
    setSideVisit(false);
  }, [clientId, clientDetail.data, editingId, items]);

  const taxRateBp = parsePercentToBasisPoints(taxRate);

  const invoiceDiscount = useMemo(() => {
    if (discountType === 'percent') {
      const bp = parsePercentToBasisPoints(discountValue);
      return bp === null ? null : { type: 'percent' as const, valueBp: bp };
    }
    if (discountType === 'fixed') {
      const minor = parseAmountToMinor(discountValue, currency);
      return minor === null ? null : { type: 'fixed' as const, valueMinor: minor };
    }
    return null;
  }, [discountType, discountValue, currency]);

  // Live totals come from the shared function, never from local arithmetic.
  const totals = useMemo(() => {
    const validItems = items.flatMap((item) => {
      const description = item.description.trim();
      const quantity = parseQuantity(item.quantity);
      const unitPrice = parseAmountToMinor(item.unitPrice, currency);
      const discountBp = parsePercentToBasisPoints(item.discount);
      if (!description || quantity === null || quantity <= 0) return [];
      if (unitPrice === null || discountBp === null) return [];
      return [{ quantity, unitPrice, discountBp }];
    });
    if (validItems.length === 0) return null;
    try {
      return computeTotals({
        items: validItems,
        discount: invoiceDiscount,
        taxRateBp: taxRateBp ?? 0,
        taxMode,
      });
    } catch {
      return null;
    }
  }, [items, currency, invoiceDiscount, taxRateBp, taxMode]);

  const updateItem = (key: string, patch: Partial<ItemDraft>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const removeItem = (key: string) => {
    setItems((current) => (current.length === 1 ? current : current.filter((i) => i.key !== key)));
  };

  const addSavedLine = (
    description: string,
    unitPrice: number,
    itemCurrency: string,
    unit?: string | null,
  ) => {
    if (itemCurrency !== currency) return;
    setItems((current) => [
      ...current.filter((item) => item.description.trim() !== '' || item.unitPrice.trim() !== ''),
      {
        key: blankItem().key,
        description,
        quantity: '1',
        unitPrice: amountToInput(unitPrice, currency),
        discount: '',
        ...(unit ? { unit } : {}),
      },
    ]);
    setSavedOpen(false);
  };

  const addExpenseLine = (description: string, amount: number, id: string) => {
    setItems((current) => [
      ...current.filter((item) => item.description.trim() !== '' || item.unitPrice.trim() !== ''),
      {
        key: blankItem().key,
        description,
        quantity: '1',
        unitPrice: amountToInput(amount, currency),
        discount: '',
        expenseIds: [id],
      },
    ]);
    setExpensesOpen(false);
  };

  const saveLine = (item: ItemDraft) => {
    const description = item.description.trim();
    const unitPrice = parseAmountToMinor(item.unitPrice, currency);
    if (!description || unitPrice === null) {
      setNotice('Add a description and a price before saving the line.');
      return;
    }
    saveSavedItem.mutate(
      { description, unitPrice, currency, ...(item.unit ? { unit: item.unit } : {}) },
      {
        onSuccess: () => setNotice('Line saved. Find it under Saved items.'),
        onError: (error) => setNotice(errorMessage(error)),
      },
    );
  };

  const buildPayload = (): { body: DocumentDraftBody | null; errors: Record<string, string> } => {
    const next: Record<string, string> = {};
    if (!clientId) next['clientId'] = 'Choose a client';

    const validItems: DocumentDraftItemInput[] = [];
    items.forEach((item, index) => {
      const description = item.description.trim();
      if (!description) next[`description-${index}`] = 'Add a description';
      const quantity = parseQuantity(item.quantity);
      if (quantity === null || quantity <= 0) next[`quantity-${index}`] = 'Enter a quantity';
      const unitPrice = parseAmountToMinor(item.unitPrice, currency);
      if (unitPrice === null) next[`unitPrice-${index}`] = 'Enter a price';
      const discountBp = parsePercentToBasisPoints(item.discount);
      if (discountBp === null) next[`discount-${index}`] = '0 to 100';

      if (
        description &&
        quantity !== null &&
        quantity > 0 &&
        unitPrice !== null &&
        discountBp !== null
      ) {
        validItems.push({
          description,
          quantity,
          unitPrice,
          ...(discountBp > 0 ? { discountBp } : {}),
          ...(item.unit ? { unit: item.unit } : {}),
          ...(item.timeEntryIds?.length ? { timeEntryIds: item.timeEntryIds } : {}),
          ...(item.expenseIds?.length ? { expenseIds: item.expenseIds } : {}),
        });
      }
    });
    if (validItems.length === 0) next['items'] = 'Add at least one line';

    if (taxRateBp === null) next['taxRate'] = 'Tax rate is 0 to 100';
    if (discountType !== 'none' && !invoiceDiscount) next['discount'] = 'Check the discount value';

    if (issueDate.trim() && !ISO_DATE.test(issueDate.trim())) {
      next['issueDate'] = 'Use YYYY-MM-DD';
    }
    if (docType === 'estimate') {
      if (validUntil.trim() && !ISO_DATE.test(validUntil.trim())) {
        next['validUntil'] = 'Use YYYY-MM-DD';
      }
    } else if (dueDate.trim()) {
      if (!ISO_DATE.test(dueDate.trim())) {
        next['dueDate'] = 'Use YYYY-MM-DD';
      } else if (
        issueDate.trim() &&
        ISO_DATE.test(issueDate.trim()) &&
        dueDate.trim() < issueDate.trim()
      ) {
        next['dueDate'] = 'Due date cannot be before the issue date';
      }
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return { body: null, errors: next };

    return {
      errors: {},
      body: {
        items: validItems,
        currency,
        discount: invoiceDiscount,
        taxRateBp: taxRateBp ?? 0,
        taxMode,
        ...(clientId ? { clientId } : {}),
        projectId: projectId ?? null,
        ...(projectId && addTime ? { billProjectTime: true } : {}),
        ...(issueDate.trim() ? { issueDate: issueDate.trim() } : {}),
        ...(docType === 'estimate'
          ? validUntil.trim()
            ? { validUntil: validUntil.trim() }
            : {}
          : dueDate.trim()
            ? { dueDate: dueDate.trim() }
            : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(terms.trim() ? { terms: terms.trim() } : {}),
      },
    };
  };

  /** Every check the current screen owns, so Continue cannot skip a field. */
  const validateStep = (key: WizardStep): boolean => {
    const next: Record<string, string> = {};

    if (key === 'type' && !clientId) next['clientId'] = 'Choose a client';

    if (key === 'dates') {
      if (issueDate.trim() && !ISO_DATE.test(issueDate.trim())) {
        next['issueDate'] = 'Use YYYY-MM-DD';
      }
      if (docType === 'estimate') {
        if (validUntil.trim() && !ISO_DATE.test(validUntil.trim())) {
          next['validUntil'] = 'Use YYYY-MM-DD';
        }
      } else if (dueDate.trim()) {
        if (!ISO_DATE.test(dueDate.trim())) {
          next['dueDate'] = 'Use YYYY-MM-DD';
        } else if (
          issueDate.trim() &&
          ISO_DATE.test(issueDate.trim()) &&
          dueDate.trim() < issueDate.trim()
        ) {
          next['dueDate'] = 'Due date cannot be before the issue date';
        }
      }
    }

    if (key === 'lines') {
      let valid = 0;
      items.forEach((item, index) => {
        const description = item.description.trim();
        if (!description) next[`description-${index}`] = 'Add a description';
        const quantity = parseQuantity(item.quantity);
        if (quantity === null || quantity <= 0) next[`quantity-${index}`] = 'Enter a quantity';
        const unitPrice = parseAmountToMinor(item.unitPrice, currency);
        if (unitPrice === null) next[`unitPrice-${index}`] = 'Enter a price';
        const discountBp = parsePercentToBasisPoints(item.discount);
        if (discountBp === null) next[`discount-${index}`] = '0 to 100';
        if (
          description &&
          quantity !== null &&
          quantity > 0 &&
          unitPrice !== null &&
          discountBp !== null
        ) {
          valid += 1;
        }
      });
      if (valid === 0) next['items'] = 'Add at least one line';
    }

    if (key === 'pricing') {
      if (taxRateBp === null) next['taxRate'] = 'Tax rate is 0 to 100';
      if (discountType !== 'none' && !invoiceDiscount) {
        next['discount'] = 'Check the discount value';
      }
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const goNext = () => {
    if (onSideStep) {
      setErrors({});
      setSideVisit(false);
      setStepKey('review');
      return;
    }
    if (!validateStep(step)) return;
    setSideVisit(false);
    setStepKey(sequence[stepPosition + 1] ?? step);
  };

  const goBack = () => {
    setErrors({});
    setSideVisit(false);
    if (onSideStep) {
      setStepKey('review');
      return;
    }
    if (stepPosition > 0) {
      setStepKey(sequence[stepPosition - 1] ?? sequence[0] ?? 'type');
      return;
    }
    close();
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/invoices'));

  /** A save that fails validation goes back to the screen that owns the field. */
  const stepForErrors = (keys: string[]): WizardStep => {
    const matches = (test: (key: string) => boolean) => keys.some(test);
    if (matches((key) => key === 'clientId')) return 'type';
    if (matches((key) => key === 'issueDate' || key === 'dueDate' || key === 'validUntil')) {
      return 'dates';
    }
    if (
      matches((key) => key === 'items' || /^(description|quantity|unitPrice|discount)-/.test(key))
    ) {
      return 'lines';
    }
    if (matches((key) => key === 'taxRate' || key === 'discount')) return 'pricing';
    return 'review';
  };

  /**
   * Refine rewrites only the notes text. Amounts, dates and totals never leave
   * the app as prompt text, so the assistant cannot change them.
   */
  const refineNotes = async (tone: 'shorter' | 'friendlier' | 'formal' | 'clearer') => {
    if (consent.state !== 'given') {
      setRefineNotice('Please read the AI notice below and continue first.');
      return;
    }
    const text = notes.trim();
    if (!text) {
      setRefineNotice('Write a note first, then refine it.');
      return;
    }
    setRefineNotice(null);
    try {
      const result = await refine.mutateAsync({
        text,
        tone,
        ...(profile.data?.business.language ? { language: profile.data.business.language } : {}),
      });
      setNotes(result.text);
      setRefineNotice(`Rewritten (${tone}). You can edit it again.`);
    } catch (error) {
      setRefineNotice(errorMessage(error));
    }
  };

  const save = async () => {
    setFormError(null);
    setNotice(null);
    const { body, errors: found } = buildPayload();
    if (!body) {
      if (!editingId) {
        setSideVisit(true);
        setStepKey(stepForErrors(Object.keys(found)));
      }
      return;
    }
    // An edit must keep the draft's device ID: sync finds it by that ID, so a
    // fresh one would be stored as a second document instead of an update.
    const clientUuid = editingId
      ? (existing.data?.document.clientUuid ?? newClientUuid())
      : newClientUuid();
    try {
      const result = editingId
        ? await updateDocument.mutateAsync({ id: editingId, input: body })
        : await createDocument.mutateAsync({ ...body, clientUuid, docType });
      router.replace(`/document/${result.document.id}`);
    } catch (error) {
      // No signal: keep the draft on the phone with its device ID, so syncing
      // later cannot duplicate it and an edit never overwrites a newer server copy.
      if (activeBusinessId && isOfflineError(error)) {
        await enqueueDraft(activeBusinessId, {
          clientUuid,
          docType,
          baseUpdatedAt: editingId ? (existing.data?.document.updatedAt ?? null) : null,
          payload: body,
          queuedAt: new Date().toISOString(),
        });
        Alert.alert(
          'Saved on this phone',
          'You are offline. This draft will sync when the connection is back.',
          [{ text: 'OK', onPress: () => router.back() }],
        );
        return;
      }
      setFormError(errorMessage(error));
    }
  };

  const loadingDraft = Boolean(editingId) && existing.isLoading && !hydrated;
  const loadingProfile = !editingId && profile.isLoading && !defaultsApplied;
  const ready = !loadingDraft && !loadingProfile && !(editingId && existing.isError);

  const savedForCurrency = (savedItems.data?.savedItems ?? []).filter(
    (item) => item.currency === currency,
  );
  const unbilledForCurrency = (unbilledExpenses.data?.expenses ?? []).filter(
    (expense) =>
      expense.currency === currency && !items.some((item) => item.expenseIds?.includes(expense.id)),
  );

  const clientBlock = (
    <View style={styles.section}>
      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Client</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose a client"
        onPress={() => setPickerOpen(true)}
        style={[
          styles.clientRow,
          {
            backgroundColor: colors.surface,
            borderColor: errors['clientId'] ? colors.danger : colors.border,
          },
        ]}
      >
        <View style={styles.clientText}>
          <Text style={[styles.clientName, { color: colors.text }]} numberOfLines={1}>
            {clientName || 'Choose a client'}
          </Text>
          <Text style={[styles.clientHint, { color: colors.textMuted }]}>
            {clientName ? 'Tap to change' : 'From your client book'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
      {errors['clientId'] ? (
        <Text style={[styles.error, { color: colors.danger }]}>{errors['clientId']}</Text>
      ) : null}
    </View>
  );

  const projectBlock = canSeeProjects ? (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Project</Text>
        {projectId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove the project from this draft"
            onPress={() => setProjectId(null)}
            hitSlop={8}
          >
            <Text style={[styles.link, { color: colors.accent }]}>Remove</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose a project"
        onPress={() => setProjectOpen(true)}
        style={[
          styles.clientRow,
          {
            backgroundColor: colors.surface,
            borderColor: errors['projectId'] ? colors.danger : colors.border,
          },
        ]}
      >
        <View style={styles.clientText}>
          <Text style={[styles.clientName, { color: colors.text }]} numberOfLines={1}>
            {projectDetail.data?.project.name ?? 'No project'}
          </Text>
          <Text style={[styles.clientHint, { color: colors.textMuted }]}>
            {projectId ? 'Tap to change' : 'Link tracked time to this draft'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
      {errors['projectId'] ? (
        <Text style={[styles.error, { color: colors.danger }]}>{errors['projectId']}</Text>
      ) : null}
      {projectId ? (
        <View
          style={[styles.timeRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.clientText}>
            <Text style={[styles.clientName, { color: colors.text }]}>Add unbilled time</Text>
            <Text style={[styles.clientHint, { color: colors.textMuted }]}>
              {projectDetail.isLoading
                ? 'Checking tracked time…'
                : (projectDetail.data?.time.unbilledMinutes ?? 0) > 0
                  ? `${formatMinutes(projectDetail.data?.time.unbilledMinutes ?? 0)} unbilled · ${formatMoney(projectDetail.data?.time.unbilledValueMinor ?? 0, currency)}`
                  : 'No unbilled time on this project'}
            </Text>
          </View>
          <Switch
            value={addTime}
            onValueChange={setAddTime}
            disabled={(projectDetail.data?.time.unbilledMinutes ?? 0) === 0}
            accessibilityLabel="Add unbilled time"
            trackColor={{ true: colors.accentSoft, false: colors.surfaceMuted }}
            thumbColor={addTime ? colors.accent : colors.surface}
          />
        </View>
      ) : null}
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        Unbilled hours are added as lines when you save.
      </Text>
    </View>
  ) : null;

  const datesBlock = (
    <View style={styles.section}>
      <View style={styles.dateRow}>
        <TextField
          label="Issue date"
          value={issueDate}
          onChangeText={setIssueDate}
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
          autoCorrect={false}
          error={errors['issueDate']}
        />
        <TextField
          label={docType === 'estimate' ? 'Valid until' : 'Due date'}
          value={docType === 'estimate' ? validUntil : dueDate}
          onChangeText={docType === 'estimate' ? setValidUntil : setDueDate}
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
          autoCorrect={false}
          error={errors[docType === 'estimate' ? 'validUntil' : 'dueDate']}
        />
      </View>
      <TextField
        label="Reference"
        value={reference}
        onChangeText={setReference}
        placeholder="Project or PO number"
        autoCapitalize="characters"
      />
    </View>
  );

  const linesBlock = (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Lines</Text>
        <View style={styles.headerLinks}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a billable expense"
            onPress={() => setExpensesOpen(true)}
            hitSlop={8}
          >
            <Text style={[styles.link, { color: colors.accent }]}>Expenses</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Saved line items"
            onPress={() => setSavedOpen(true)}
            hitSlop={8}
          >
            <Text style={[styles.link, { color: colors.accent }]}>Saved items</Text>
          </Pressable>
        </View>
      </View>

      {items.map((item, index) => (
        <Card key={item.key} style={styles.itemCard}>
          <View style={styles.itemHeader}>
            <Text style={[styles.itemIndex, { color: colors.textMuted }]}>Line {index + 1}</Text>
            {items.length > 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove line ${index + 1}`}
                onPress={() => removeItem(item.key)}
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <TextField
            value={item.description}
            onChangeText={(value) => updateItem(item.key, { description: value })}
            placeholder="What are you charging for?"
            error={errors[`description-${index}`]}
          />

          <View style={styles.amountRow}>
            <View style={styles.amountField}>
              <TextField
                label="Qty"
                value={item.quantity}
                onChangeText={(value) => updateItem(item.key, { quantity: value })}
                placeholder="1"
                keyboardType="decimal-pad"
                error={errors[`quantity-${index}`]}
              />
            </View>
            <View style={styles.amountField}>
              <TextField
                label={`Price (${currency})`}
                value={item.unitPrice}
                onChangeText={(value) => updateItem(item.key, { unitPrice: value })}
                placeholder="0.00"
                keyboardType="decimal-pad"
                error={errors[`unitPrice-${index}`]}
              />
            </View>
            <View style={styles.discountField}>
              <TextField
                label="Disc %"
                value={item.discount}
                onChangeText={(value) => updateItem(item.key, { discount: value })}
                placeholder="0"
                keyboardType="decimal-pad"
                error={errors[`discount-${index}`]}
              />
            </View>
          </View>

          {canSaveItems ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Save line ${index + 1} for reuse`}
              onPress={() => saveLine(item)}
              hitSlop={8}
              style={styles.saveLine}
            >
              <Ionicons name="bookmark-outline" size={14} color={colors.accent} />
              <Text style={[styles.link, { color: colors.accent }]}>Save line</Text>
            </Pressable>
          ) : null}
        </Card>
      ))}

      {errors['items'] ? (
        <Text style={[styles.error, { color: colors.danger }]}>{errors['items']}</Text>
      ) : null}

      <Button
        title="Add a line"
        variant="secondary"
        onPress={() => setItems((current) => [...current, blankItem()])}
      />
    </View>
  );

  const pricingBlock = (
    <Card style={styles.summaryCard}>
      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Discount and tax</Text>
      <Segmented
        options={DISCOUNT_OPTIONS}
        value={discountType}
        onChange={setDiscountType}
        accessibilityLabel="Discount type"
      />
      {discountType !== 'none' ? (
        <TextField
          label={discountType === 'percent' ? 'Discount %' : `Discount (${currency})`}
          value={discountValue}
          onChangeText={setDiscountValue}
          placeholder={discountType === 'percent' ? '10' : '0.00'}
          keyboardType="decimal-pad"
          error={errors['discount']}
        />
      ) : null}

      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Tax mode</Text>
      <Segmented
        options={TAX_OPTIONS}
        value={taxMode}
        onChange={setTaxMode}
        accessibilityLabel="Tax mode"
      />
      <TextField
        label="Tax rate %"
        value={taxRate}
        onChangeText={setTaxRate}
        placeholder="0"
        keyboardType="decimal-pad"
        error={errors['taxRate']}
        hint={
          taxMode === 'exempt'
            ? 'No tax is charged on this document, whatever the rate says.'
            : taxMode === 'included'
              ? 'Prices already include tax; the tax is taken out of the total.'
              : 'Tax is added on top of the discounted subtotal.'
        }
      />
      {(profile.data?.business.taxPresets.length ?? 0) > 0 ? (
        <View style={styles.presetRow}>
          {profile.data?.business.taxPresets.map((preset) => (
            <FilterChip
              key={`${preset.name}-${preset.rateBp}`}
              label={`${preset.name} · ${preset.rateBp / 100}%`}
              selected={taxRateBp === preset.rateBp}
              onPress={() => setTaxRate(String(preset.rateBp / 100))}
            />
          ))}
        </View>
      ) : null}
      {profile.data?.business.taxPresets.some((preset) => preset.note) ? (
        <Text style={[styles.footerHint, { color: colors.textMuted }]}>
          {profile.data?.business.taxPresets.find((preset) => preset.note)?.note}
        </Text>
      ) : null}
    </Card>
  );

  const totalsCard = (
    <Card style={styles.summaryCard}>
      {totals ? (
        <TotalsBlock totals={totals} currency={currency} taxMode={taxMode} />
      ) : (
        <Text style={[styles.muted, { color: colors.textMuted }]}>
          Add a line with a price to see the total.
        </Text>
      )}
    </Card>
  );

  const notesBlock = (
    <View style={styles.section}>
      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Notes and terms</Text>
      <TextField
        label="Notes"
        value={notes}
        onChangeText={setNotes}
        placeholder="A note for your client"
        multiline
      />
      <View style={styles.refineRow}>
        <Text style={[styles.refineLabel, { color: colors.textMuted }]}>Refine notes with AI</Text>
        {consent.state === 'needs' ? (
          <AiConsentCard onAccept={consent.accept} />
        ) : consent.state === 'given' ? (
          <View style={styles.refineChips}>
            {REFINE_TONES.map((tone) => (
              <FilterChip
                key={tone.value}
                label={tone.label}
                selected={false}
                onPress={() => void refineNotes(tone.value)}
              />
            ))}
          </View>
        ) : null}
        {refine.isPending ? (
          <Text style={[styles.footerHint, { color: colors.textMuted }]}>Rewriting…</Text>
        ) : refineNotice ? (
          <Text style={[styles.footerHint, { color: colors.textMuted }]}>{refineNotice}</Text>
        ) : null}
      </View>
      <TextField
        label="Terms"
        value={terms}
        onChangeText={setTerms}
        placeholder="Payment terms"
        multiline
      />
    </View>
  );

  /** The review can open any single part of the draft and come back to it. */
  const reviewLinks: { key: WizardStep; label: string }[] = [
    { key: 'type', label: 'Client' },
    { key: 'dates', label: 'Dates' },
    ...(canSeeProjects ? [{ key: 'project' as const, label: 'Project' }] : []),
    { key: 'pricing', label: 'Discount and tax' },
    { key: 'notes', label: 'Notes' },
  ];

  const firstName = clientName.trim().split(' ')[0] ?? '';
  const stepTitle =
    repeat && step === 'lines' && firstName ? `What's new for ${firstName}?` : STEP_TITLES[step];
  const stepHint =
    repeat && step === 'lines'
      ? 'Their last invoice is filled in. Change a quantity, add a line, or remove what does not apply.'
      : STEP_HINTS[step];

  const dueLabel = docType === 'estimate' ? 'Valid until' : 'Due';
  const dueValue = docType === 'estimate' ? validUntil : dueDate;
  const reviewBlock = (
    <>
      <Card style={styles.summaryCard}>
        <View style={styles.reviewRow}>
          <Text style={[styles.reviewKey, { color: colors.textMuted }]}>Document</Text>
          <Text style={[styles.reviewValue, { color: colors.text }]}>
            {DOCUMENT_TITLES[docType]}
          </Text>
        </View>
        <View style={styles.reviewRow}>
          <Text style={[styles.reviewKey, { color: colors.textMuted }]}>Client</Text>
          <Text style={[styles.reviewValue, { color: colors.text }]}>
            {clientName || 'No client'}
          </Text>
        </View>
        {projectId && projectDetail.data?.project.name ? (
          <View style={styles.reviewRow}>
            <Text style={[styles.reviewKey, { color: colors.textMuted }]}>Project</Text>
            <Text style={[styles.reviewValue, { color: colors.text }]}>
              {projectDetail.data.project.name}
            </Text>
          </View>
        ) : null}
        <View style={styles.reviewRow}>
          <Text style={[styles.reviewKey, { color: colors.textMuted }]}>Issued</Text>
          <Text style={[styles.reviewValue, { color: colors.text }]}>{issueDate || 'Today'}</Text>
        </View>
        <View style={styles.reviewRow}>
          <Text style={[styles.reviewKey, { color: colors.textMuted }]}>{dueLabel}</Text>
          <Text style={[styles.reviewValue, { color: colors.text }]}>
            {dueValue || 'Business default'}
          </Text>
        </View>
        {reference.trim() ? (
          <View style={styles.reviewRow}>
            <Text style={[styles.reviewKey, { color: colors.textMuted }]}>Reference</Text>
            <Text style={[styles.reviewValue, { color: colors.text }]}>{reference.trim()}</Text>
          </View>
        ) : null}
      </Card>

      <Card style={styles.summaryCard}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Lines</Text>
        {items.map((item) => {
          const description = item.description.trim();
          if (!description) return null;
          const quantity = parseQuantity(item.quantity);
          const unitPrice = parseAmountToMinor(item.unitPrice, currency);
          return (
            <View key={item.key} style={styles.reviewRow}>
              <Text style={[styles.reviewLine, { color: colors.text }]} numberOfLines={2}>
                {description}
              </Text>
              <Text style={[styles.reviewValue, { color: colors.text }]}>
                {quantity !== null && unitPrice !== null
                  ? `${quantity} × ${formatMoney(unitPrice, currency)}`
                  : unitPrice !== null
                    ? formatMoney(unitPrice, currency)
                    : '—'}
              </Text>
            </View>
          );
        })}
        {invoiceDiscount ? (
          <View style={styles.reviewRow}>
            <Text style={[styles.reviewKey, { color: colors.textMuted }]}>
              Discount on the whole document
            </Text>
            <Text style={[styles.reviewValue, { color: colors.text }]}>
              {invoiceDiscount.type === 'percent'
                ? `${invoiceDiscount.valueBp / 100}%`
                : formatMoney(invoiceDiscount.valueMinor, currency)}
            </Text>
          </View>
        ) : null}
        <View style={styles.reviewRow}>
          <Text style={[styles.reviewKey, { color: colors.textMuted }]}>Tax</Text>
          <Text style={[styles.reviewValue, { color: colors.text }]}>
            {taxMode === 'exempt' ? 'Exempt' : `${taxRateBp ?? 0}% ${taxMode}`}
          </Text>
        </View>
      </Card>

      {totalsCard}

      <Card style={styles.summaryCard}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Change something</Text>
        <View style={styles.reviewLinks}>
          {reviewLinks.map((link) => (
            <FilterChip
              key={link.key}
              label={link.label}
              selected={false}
              onPress={() => {
                setErrors({});
                setSideVisit(true);
                setStepKey(link.key);
              }}
            />
          ))}
        </View>
      </Card>

      {notes.trim() ? (
        <Card style={styles.summaryCard}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Notes</Text>
          <Text style={[styles.muted, { color: colors.text }]}>{notes.trim()}</Text>
        </Card>
      ) : null}
      {terms.trim() ? (
        <Card style={styles.summaryCard}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Terms</Text>
          <Text style={[styles.muted, { color: colors.text }]}>{terms.trim()}</Text>
        </Card>
      ) : null}

      <Text style={[styles.footerHint, { color: colors.textMuted }]}>
        Saving keeps this as a draft. Numbers are assigned when you issue the document.
      </Text>
    </>
  );

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={close}
              hitSlop={12}
            >
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
            <Text style={[styles.title, { color: colors.text }]}>
              {editingId
                ? `Edit ${DOCUMENT_TITLES[docType].toLowerCase()}`
                : `New ${DOCUMENT_TITLES[docType].toLowerCase()}`}
            </Text>
            <View style={styles.topSpacer} />
          </View>

          {notice ? (
            <View style={[styles.notice, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.noticeText, { color: colors.accent }]}>{notice}</Text>
            </View>
          ) : null}

          {loadingDraft || loadingProfile ? (
            <View style={styles.loading}>
              <Skeleton height={48} />
              <Skeleton height={96} />
              <Skeleton height={160} />
            </View>
          ) : editingId && existing.isError ? (
            <Card>
              <Text style={[styles.muted, { color: colors.danger }]}>
                {errorMessage(existing.error)}
              </Text>
              <Button
                title="Try again"
                variant="secondary"
                onPress={() => void existing.refetch()}
                style={styles.retry}
              />
            </Card>
          ) : editingId ? (
            <>
              <Text style={[styles.typeLabel, { color: colors.textMuted }]}>
                {DOCUMENT_TITLES[docType]}
              </Text>

              {clientBlock}
              {projectBlock}
              {datesBlock}
              {linesBlock}
              {pricingBlock}
              {totalsCard}
              {notesBlock}

              {formError ? (
                <Text style={[styles.error, { color: colors.danger }]}>{formError}</Text>
              ) : null}

              <Button title="Save draft" onPress={() => void save()} loading={busy} />

              <Text style={[styles.footerHint, { color: colors.textMuted }]}>
                Numbers are assigned when you issue the document, not before.
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.stepTitle, { color: colors.text }]}>{stepTitle}</Text>
              <Text style={[styles.stepHint, { color: colors.textMuted }]}>{stepHint}</Text>

              {repeat ? (
                <View
                  style={[
                    styles.repeatNote,
                    { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                  ]}
                >
                  <Ionicons name="sparkles-outline" size={16} color={colors.accent} />
                  <Text style={[styles.repeatText, { color: colors.accent }]}>
                    {repeat.source.number
                      ? `Filled in from ${repeat.source.number}`
                      : 'Filled in from their last document'}
                    {repeat.invoiceCount > 1 ? ` · ${repeat.invoiceCount} invoices so far` : ''}
                    {repeat.sameLinesEachTime ? ' · same lines as usual' : ''}
                    {` · ${repeat.taxRateBp > 0 ? `${repeat.taxRateBp / 100}% tax` : 'no tax'}`}
                  </Text>
                </View>
              ) : null}

              {step === 'type' ? (
                <>
                  <Segmented
                    options={DOC_TYPE_OPTIONS}
                    value={docType}
                    onChange={setDocType}
                    accessibilityLabel="Document type"
                  />
                  {clientBlock}
                </>
              ) : null}
              {step === 'dates' ? datesBlock : null}
              {step === 'lines' ? linesBlock : null}
              {step === 'project' ? projectBlock : null}
              {step === 'pricing' ? pricingBlock : null}
              {step === 'notes' ? notesBlock : null}
              {step === 'review' ? reviewBlock : null}
            </>
          )}
        </ScrollView>

        {!editingId && ready ? (
          <View
            style={[
              styles.footer,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <View style={styles.progressTrack}>
              {sequence.map((key, index) => (
                <View
                  key={key}
                  style={[
                    styles.progressSegment,
                    {
                      backgroundColor: index <= stepPosition ? colors.accent : colors.surfaceMuted,
                    },
                  ]}
                />
              ))}
            </View>
            <View style={styles.progressRow}>
              <Text style={[styles.progressLabel, { color: colors.textMuted }]}>
                {onSideStep
                  ? 'Editing one part of the draft'
                  : `Step ${stepPosition + 1} of ${sequence.length}`}
              </Text>
              <Text style={[styles.progressLabel, { color: colors.textMuted }]}>{stepTitle}</Text>
            </View>

            {formError ? (
              <Text style={[styles.error, { color: colors.danger }]}>{formError}</Text>
            ) : null}

            <View style={styles.footerActions}>
              <Button
                title={!onSideStep && stepPosition === 0 ? 'Cancel' : 'Back'}
                variant="secondary"
                onPress={goBack}
                style={styles.footerButton}
              />
              {step === 'review' && !onSideStep ? (
                <Button
                  title="Save draft"
                  onPress={() => void save()}
                  loading={busy}
                  style={styles.footerButton}
                />
              ) : (
                <Button
                  title={onSideStep ? 'Done' : 'Continue'}
                  onPress={goNext}
                  style={styles.footerButton}
                />
              )}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <ClientPicker
        visible={pickerOpen}
        selectedId={clientId}
        onClose={() => setPickerOpen(false)}
        onSelect={(client) => {
          setClientId(client.id);
          setClientName(client.name);
          setPickerOpen(false);
          // A project belongs to one client; keep the draft consistent with it.
          const projectClient = projectDetail.data?.project.clientId ?? null;
          if (projectClient && projectClient !== client.id) setProjectId(null);
        }}
        onCreate={() => {
          setPickerOpen(false);
          router.push('/client/new');
        }}
      />

      <ProjectPicker
        visible={projectOpen}
        selectedId={projectId}
        clientId={clientId}
        onClose={() => setProjectOpen(false)}
        onSelect={(project) => {
          setProjectId(project.id);
          setProjectOpen(false);
          if (!clientId && project.clientId) {
            setClientId(project.clientId);
            setClientName(project.clientName ?? '');
          }
        }}
      />

      <Sheet
        visible={expensesOpen}
        title="Billable expenses"
        onClose={() => setExpensesOpen(false)}
      >
        {unbilledExpenses.isLoading ? (
          <View style={styles.sheetCentered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : unbilledExpenses.isError ? (
          <Text style={[styles.muted, { color: colors.danger }]}>
            {errorMessage(unbilledExpenses.error)}
          </Text>
        ) : unbilledForCurrency.length === 0 ? (
          <Text style={[styles.muted, { color: colors.textMuted }]}>
            No unbilled expenses in {currency}. Mark an expense as billable to see it here.
          </Text>
        ) : (
          unbilledForCurrency.map((expense) => (
            <Pressable
              key={expense.id}
              accessibilityRole="button"
              accessibilityLabel={`Add ${expense.description}`}
              onPress={() => addExpenseLine(expense.description, expense.amount, expense.id)}
              style={[
                styles.savedRow,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.clientText}>
                <Text style={[styles.clientName, { color: colors.text }]} numberOfLines={1}>
                  {expense.description}
                </Text>
                <Text style={[styles.clientHint, { color: colors.textMuted }]}>
                  {amountToInput(expense.amount, expense.currency)} {expense.currency}
                  {expense.vendor ? ` · ${expense.vendor}` : ''}
                </Text>
              </View>
              <Ionicons name="add" size={18} color={colors.accent} />
            </Pressable>
          ))
        )}
      </Sheet>

      <Sheet visible={savedOpen} title="Saved items" onClose={() => setSavedOpen(false)}>
        {savedItems.isLoading ? (
          <View style={styles.sheetCentered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : savedItems.isError ? (
          <Text style={[styles.muted, { color: colors.danger }]}>
            {errorMessage(savedItems.error)}
          </Text>
        ) : savedForCurrency.length === 0 ? (
          <Text style={[styles.muted, { color: colors.textMuted }]}>
            No saved lines in {currency} yet. Save a line from the editor and it appears here.
          </Text>
        ) : (
          savedForCurrency.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Add ${item.description}`}
              onPress={() =>
                addSavedLine(item.description, item.unitPrice, item.currency, item.unit)
              }
              style={[
                styles.savedRow,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.clientText}>
                <Text style={[styles.clientName, { color: colors.text }]} numberOfLines={1}>
                  {item.description}
                </Text>
                <Text style={[styles.clientHint, { color: colors.textMuted }]}>
                  {amountToInput(item.unitPrice, item.currency)} {item.currency}
                  {item.unit ? ` / ${item.unit}` : ''}
                </Text>
              </View>
              <Ionicons name="add" size={18} color={colors.accent} />
            </Pressable>
          ))
        )}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  refineRow: {
    gap: spacing.xs,
  },
  refineLabel: {
    ...typeScale.small,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  refineChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  content: {
    padding: spacing.xl,
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  topSpacer: {
    width: 24,
  },
  title: {
    ...typeScale.section,
    flex: 1,
    textAlign: 'center',
  },
  stepTitle: {
    ...typeScale.title,
  },
  stepHint: {
    ...typeScale.small,
  },
  typeLabel: {
    ...typeScale.small,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  notice: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  noticeText: {
    ...typeScale.small,
  },
  loading: {
    gap: spacing.md,
  },
  retry: {
    marginTop: spacing.sm,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  sectionLabel: {
    ...typeScale.small,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  clientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  clientText: {
    flex: 1,
    gap: 2,
  },
  clientName: {
    ...typeScale.bodyStrong,
  },
  clientHint: {
    ...typeScale.small,
  },
  dateRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  itemCard: {
    gap: spacing.sm,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemIndex: {
    ...typeScale.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  amountRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  amountField: {
    flex: 3,
  },
  discountField: {
    flex: 2,
  },
  saveLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
  },
  link: {
    ...typeScale.small,
  },
  summaryCard: {
    gap: spacing.sm,
  },
  error: {
    ...typeScale.small,
  },
  muted: {
    ...typeScale.body,
  },
  footerHint: {
    ...typeScale.small,
    textAlign: 'center',
  },
  sheetCentered: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  hint: {
    ...typeScale.small,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  repeatNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  repeatText: {
    ...typeScale.small,
    flex: 1,
  },
  reviewLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  reviewKey: {
    ...typeScale.small,
    flexShrink: 0,
  },
  reviewLine: {
    ...typeScale.body,
    flex: 1,
  },
  reviewValue: {
    ...typeScale.bodyStrong,
    flex: 1,
    textAlign: 'right',
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 4,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressLabel: {
    ...typeScale.small,
  },
  footerActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  footerButton: {
    flex: 1,
  },
});
