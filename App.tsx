import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

type EnvelopeCategory = {
  id: string;
  name: string;
  planned: number;
  color: string;
};

type Expense = {
  id: string;
  categoryId: string;
  amount: number;
  note: string;
  createdAt: string;
};

type BudgetMonth = {
  id: string;
  label: string;
  income: number;
  categories: EnvelopeCategory[];
  expenses: Expense[];
};

type BudgetState = {
  months: BudgetMonth[];
};

type PersistedBudgetState = BudgetState & {
  savedAt?: string;
};

type SaveState = "idle" | "saving" | "saved" | "error";

const STORAGE_KEY = "envelope-budget.v1";
const PAYDAY_DAY = 25;
const MIN_BUDGET_MONTH_ID = "2026-05";

const DEFAULT_CATEGORY_TEMPLATES: EnvelopeCategory[] = [
  { id: "housing", name: "Housing", planned: 900, color: "#264653" },
  { id: "food", name: "Food", planned: 325, color: "#6B8F71" },
  { id: "transport", name: "Transport", planned: 140, color: "#4D6CFA" },
  { id: "utilities", name: "Utilities", planned: 180, color: "#E76F51" },
  { id: "savings", name: "Savings", planned: 400, color: "#2A9D8F" },
  { id: "personal", name: "Personal", planned: 175, color: "#9C6644" },
];

const CATEGORY_COLORS = [
  "#264653",
  "#6B8F71",
  "#4D6CFA",
  "#E76F51",
  "#2A9D8F",
  "#9C6644",
  "#8D5A97",
];

const currencyFormatter = new Intl.NumberFormat("en-ZA", {
  style: "currency",
  currency: "ZAR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const monthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});

const cycleRangeFormatter = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
});

const timeFormatter = new Intl.DateTimeFormat("en-ZA", {
  hour: "2-digit",
  minute: "2-digit",
});

function getMonthId(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getMonthLabel(date: Date) {
  return monthFormatter.format(date);
}

function getBudgetMonthLabel(monthId: string) {
  return getMonthLabel(parseMonthId(monthId));
}

function parseMonthId(monthId: string) {
  const [year, month] = monthId.split("-").map(Number);
  return new Date(year, month - 1, 1);
}

function moveMonth(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

function getBudgetMonthIdForDate(date: Date) {
  return getMonthId(
    new Date(
      date.getFullYear(),
      date.getMonth() + (date.getDate() >= PAYDAY_DAY ? 1 : 0),
      1,
    ),
  );
}

function getDefaultBudgetMonthId(date: Date) {
  const currentBudgetMonthId = getBudgetMonthIdForDate(date);
  return currentBudgetMonthId.localeCompare(MIN_BUDGET_MONTH_ID) < 0
    ? MIN_BUDGET_MONTH_ID
    : currentBudgetMonthId;
}

function getCycleStartDate(monthId: string) {
  const monthDate = parseMonthId(monthId);
  return new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() - 1,
    PAYDAY_DAY,
  );
}

function getCycleEndDate(monthId: string) {
  const monthDate = parseMonthId(monthId);
  return new Date(
    monthDate.getFullYear(),
    monthDate.getMonth(),
    PAYDAY_DAY - 1,
  );
}

function getCycleRangeLabel(monthId: string) {
  return `${cycleRangeFormatter.format(getCycleStartDate(monthId))} - ${cycleRangeFormatter.format(getCycleEndDate(monthId))}`;
}

function normalizeMonths(months: BudgetMonth[]) {
  return sortMonths(
    months.map((month) => ({
      ...month,
      label: getBudgetMonthLabel(month.id),
    })),
  );
}

function sortMonths(months: BudgetMonth[]) {
  return [...months].sort((left, right) => left.id.localeCompare(right.id));
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

function sanitizeAmountInput(value: string) {
  const normalized = value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const [wholePart = "", ...decimalParts] = normalized.split(".");
  const decimalPart = decimalParts.join("").slice(0, 2);

  if (!normalized.includes(".")) {
    return wholePart;
  }

  return `${wholePart}.${decimalPart}`;
}

function parseAmount(value: string) {
  const cleaned = sanitizeAmountInput(value);
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? roundCurrency(parsed) : 0;
}

function formatCurrency(value: number) {
  return currencyFormatter.format(Number.isFinite(value) ? value : 0);
}

function getSaveStatusText(saveState: SaveState, lastSavedAt: string | null) {
  if (saveState === "saving") {
    return "Saving locally...";
  }

  if (saveState === "error") {
    return "Local save failed.";
  }

  if (saveState === "saved" && lastSavedAt) {
    return `Saved locally at ${timeFormatter.format(new Date(lastSavedAt))}`;
  }

  return "Changes save automatically on this device.";
}

function sumValues(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function getCategoryTotal(month: BudgetMonth, categoryId: string) {
  return roundCurrency(
    month.expenses
      .filter((expense) => expense.categoryId === categoryId)
      .reduce((total, expense) => total + expense.amount, 0),
  );
}

function getHistoricalAverage(months: BudgetMonth[], categoryId: string) {
  const matchingMonths = months.filter((month) =>
    month.categories.some((category) => category.id === categoryId),
  );

  if (!matchingMonths.length) {
    return 0;
  }

  const totals = matchingMonths.map((month) =>
    getCategoryTotal(month, categoryId),
  );
  return roundCurrency(sumValues(totals) / matchingMonths.length);
}

function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "category"
  );
}

function createCategoryId(name: string, categories: EnvelopeCategory[]) {
  const baseId = slugify(name);
  let nextId = baseId;
  let suffix = 2;

  while (categories.some((category) => category.id === nextId)) {
    nextId = `${baseId}-${suffix}`;
    suffix += 1;
  }

  return nextId;
}

function createExpenseId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getTemplateCategories(months: BudgetMonth[]) {
  const latestMonth = sortMonths(months).at(-1);
  return latestMonth?.categories.length
    ? latestMonth.categories
    : DEFAULT_CATEGORY_TEMPLATES;
}

function createMonth(date: Date, months: BudgetMonth[]) {
  const templateCategories = getTemplateCategories(months);
  const latestMonth = sortMonths(months).at(-1);
  const monthId = getMonthId(date);

  return {
    id: monthId,
    label: getBudgetMonthLabel(monthId),
    income: latestMonth?.income ?? 0,
    categories: templateCategories.map((category) => ({
      ...category,
      planned: getHistoricalAverage(months, category.id) || category.planned,
    })),
    expenses: [],
  } satisfies BudgetMonth;
}

function ensureCurrentMonth(months: BudgetMonth[]) {
  const sortedMonths = normalizeMonths(months);
  const currentMonthId = getDefaultBudgetMonthId(new Date());

  if (sortedMonths.some((month) => month.id === currentMonthId)) {
    return sortedMonths;
  }

  return sortMonths([
    ...sortedMonths,
    createMonth(parseMonthId(currentMonthId), sortedMonths),
  ]);
}

export default function App() {
  const [budgetState, setBudgetState] = useState<BudgetState | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [selectedMonthId, setSelectedMonthId] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const [incomeDraft, setIncomeDraft] = useState("");
  const [plannedDrafts, setPlannedDrafts] = useState<Record<string, string>>(
    {},
  );
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseNote, setExpenseNote] = useState("");
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryBudget, setNewCategoryBudget] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadBudget() {
      try {
        const storedValue = await AsyncStorage.getItem(STORAGE_KEY);
        const parsed = storedValue
          ? (JSON.parse(storedValue) as PersistedBudgetState)
          : { months: [] };
        const months = ensureCurrentMonth(parsed.months ?? []);
        const currentMonthId = getDefaultBudgetMonthId(new Date());
        const defaultMonthId = months.some(
          (month) => month.id === currentMonthId,
        )
          ? currentMonthId
          : (months.at(-1)?.id ?? "");

        if (isMounted) {
          setBudgetState({ months });
          setSelectedMonthId(defaultMonthId);
          setLastSavedAt(parsed.savedAt ?? null);
          setSaveState(parsed.savedAt ? "saved" : "idle");
          setIsHydrated(true);
        }
      } catch {
        const months = ensureCurrentMonth([]);

        if (isMounted) {
          setBudgetState({ months });
          setSelectedMonthId(months[0]?.id ?? "");
          setLastSavedAt(null);
          setSaveState("idle");
          setIsHydrated(true);
        }
      }
    }

    loadBudget();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!budgetState || !isHydrated) {
      return;
    }

    let isCurrent = true;
    const savedAt = new Date().toISOString();

    setSaveState("saving");

    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ months: budgetState.months, savedAt }),
    )
      .then(() => {
        if (!isCurrent) {
          return;
        }

        setLastSavedAt(savedAt);
        setSaveState("saved");
      })
      .catch(() => {
        if (!isCurrent) {
          return;
        }

        setSaveState("error");
      });

    return () => {
      isCurrent = false;
    };
  }, [budgetState, isHydrated]);

  const selectedMonth =
    budgetState?.months.find((month) => month.id === selectedMonthId) ?? null;
  const editingCategory =
    selectedMonth?.categories.find(
      (category) => category.id === editingCategoryId,
    ) ?? null;

  useEffect(() => {
    if (!selectedMonth?.categories.length) {
      return;
    }

    if (
      !selectedMonth.categories.some(
        (category) => category.id === selectedCategoryId,
      )
    ) {
      setSelectedCategoryId(selectedMonth.categories[0].id);
    }
  }, [selectedCategoryId, selectedMonth]);

  useEffect(() => {
    if (!selectedMonth) {
      return;
    }

    setIncomeDraft(selectedMonth.income ? String(selectedMonth.income) : "");
    setPlannedDrafts(
      Object.fromEntries(
        selectedMonth.categories.map((category) => [
          category.id,
          category.planned ? String(category.planned) : "",
        ]),
      ),
    );
  }, [selectedMonth]);

  useEffect(() => {
    if (!editingCategory) {
      return;
    }

    setNewCategoryName(editingCategory.name);
    setNewCategoryBudget(
      editingCategory.planned ? String(editingCategory.planned) : "",
    );
  }, [editingCategory]);

  useEffect(() => {
    if (!editingCategoryId || editingCategory) {
      return;
    }

    setEditingCategoryId(null);
    setNewCategoryName("");
    setNewCategoryBudget("");
  }, [editingCategory, editingCategoryId]);

  useEffect(() => {
    if (!editingExpenseId || !selectedMonth) {
      return;
    }

    if (
      !selectedMonth.expenses.some((expense) => expense.id === editingExpenseId)
    ) {
      setEditingExpenseId(null);
      setExpenseAmount("");
      setExpenseNote("");
    }
  }, [editingExpenseId, selectedMonth]);

  if (!budgetState || !selectedMonth) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color="#264653" />
        <Text style={styles.loadingText}>
          Loading your monthly envelopes...
        </Text>
      </SafeAreaView>
    );
  }

  const historicalMonths = budgetState.months.filter(
    (month) => month.id !== selectedMonth.id,
  );
  const plannedTotal = roundCurrency(
    sumValues(selectedMonth.categories.map((category) => category.planned)),
  );
  const spentTotal = roundCurrency(
    sumValues(selectedMonth.expenses.map((expense) => expense.amount)),
  );
  const unassigned = roundCurrency(selectedMonth.income - plannedTotal);
  const cashLeft = roundCurrency(selectedMonth.income - spentTotal);
  const cycleRange = getCycleRangeLabel(selectedMonth.id);
  const saveStatusText = getSaveStatusText(saveState, lastSavedAt);
  const sortedExpenses = [...selectedMonth.expenses].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );

  function updateSelectedMonth(updater: (month: BudgetMonth) => BudgetMonth) {
    setBudgetState((current) => {
      if (!current || !selectedMonthId) {
        return current;
      }

      return {
        months: current.months.map((month) =>
          month.id === selectedMonthId ? updater(month) : month,
        ),
      };
    });
  }

  function handleCreateNextMonth() {
    setBudgetState((current) => {
      if (!current || !selectedMonthId) {
        return current;
      }

      const nextDate = moveMonth(parseMonthId(selectedMonthId), 1);
      const nextMonthId = getMonthId(nextDate);
      const existingMonth = current.months.find(
        (month) => month.id === nextMonthId,
      );

      if (existingMonth) {
        setSelectedMonthId(existingMonth.id);
        return current;
      }

      const nextMonth = createMonth(nextDate, current.months);
      const months = sortMonths([...current.months, nextMonth]);
      setSelectedMonthId(nextMonth.id);
      return { months };
    });
  }

  function resetCategoryForm() {
    setEditingCategoryId(null);
    setNewCategoryName("");
    setNewCategoryBudget("");
  }

  function resetExpenseForm() {
    setEditingExpenseId(null);
    setExpenseAmount("");
    setExpenseNote("");
  }

  function handleEditCategory(category: EnvelopeCategory) {
    setEditingCategoryId(category.id);
    setSelectedCategoryId(category.id);
  }

  function handleDeleteCategory(category: EnvelopeCategory) {
    if (!selectedMonth) {
      return;
    }

    const relatedExpenseCount = selectedMonth.expenses.filter(
      (expense) => expense.categoryId === category.id,
    ).length;

    if (selectedMonth.categories.length === 1) {
      Alert.alert(
        "Category required",
        "Keep at least one category in the month.",
      );
      return;
    }

    if (relatedExpenseCount > 0) {
      Alert.alert(
        "Category has expenses",
        "Delete or edit the expenses in this category before removing the envelope.",
      );
      return;
    }

    Alert.alert(
      "Delete category?",
      `Remove ${category.name} from ${selectedMonth.label}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            updateSelectedMonth((month) => ({
              ...month,
              categories: month.categories.filter(
                (entry) => entry.id !== category.id,
              ),
            }));

            if (editingCategoryId === category.id) {
              resetCategoryForm();
            }
          },
        },
      ],
    );
  }

  function handleSaveCategory() {
    const name = newCategoryName.trim();

    if (!name || !selectedMonth) {
      return;
    }

    if (editingCategoryId) {
      updateSelectedMonth((month) => ({
        ...month,
        categories: month.categories.map((category) =>
          category.id === editingCategoryId
            ? { ...category, name, planned: parseAmount(newCategoryBudget) }
            : category,
        ),
      }));
      resetCategoryForm();
      return;
    }

    updateSelectedMonth((month) => ({
      ...month,
      categories: [
        ...month.categories,
        {
          id: createCategoryId(name, month.categories),
          name,
          planned: parseAmount(newCategoryBudget),
          color:
            CATEGORY_COLORS[month.categories.length % CATEGORY_COLORS.length],
        },
      ],
    }));

    setSelectedCategoryId(createCategoryId(name, selectedMonth.categories));
    resetCategoryForm();
  }

  function handleEditExpense(expense: Expense) {
    setEditingExpenseId(expense.id);
    setSelectedCategoryId(expense.categoryId);
    setExpenseAmount(String(expense.amount));
    setExpenseNote(expense.note);
  }

  function handleDeleteExpense(expense: Expense) {
    Alert.alert(
      "Delete expense?",
      "This will remove the expense from the month totals.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            updateSelectedMonth((month) => ({
              ...month,
              expenses: month.expenses.filter(
                (entry) => entry.id !== expense.id,
              ),
            }));

            if (editingExpenseId === expense.id) {
              resetExpenseForm();
            }
          },
        },
      ],
    );
  }

  function handleSaveExpense() {
    const amount = parseAmount(expenseAmount);

    if (!selectedCategoryId || amount <= 0) {
      return;
    }

    if (editingExpenseId) {
      updateSelectedMonth((month) => ({
        ...month,
        expenses: month.expenses.map((expense) =>
          expense.id === editingExpenseId
            ? {
                ...expense,
                categoryId: selectedCategoryId,
                amount,
                note: expenseNote.trim(),
              }
            : expense,
        ),
      }));
      resetExpenseForm();
      return;
    }

    updateSelectedMonth((month) => ({
      ...month,
      expenses: [
        {
          id: createExpenseId(),
          categoryId: selectedCategoryId,
          amount,
          note: expenseNote.trim(),
          createdAt: new Date().toISOString(),
        },
        ...month.expenses,
      ],
    }));

    resetExpenseForm();
  }

  function handleIncomeBlur() {
    updateSelectedMonth((month) => ({
      ...month,
      income: parseAmount(incomeDraft),
    }));
  }

  function handlePlannedBudgetBlur(categoryId: string) {
    const draftValue = plannedDrafts[categoryId] ?? "";

    updateSelectedMonth((month) => ({
      ...month,
      categories: month.categories.map((category) =>
        category.id === categoryId
          ? { ...category, planned: parseAmount(draftValue) }
          : category,
      ),
    }));
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heroCard}>
            <Text style={styles.heroEyebrow}>Envelope Budget</Text>
            <Text style={styles.heroTitle}>{selectedMonth.label}</Text>
            <Text style={styles.heroCycle}>{cycleRange}</Text>
            <Text style={styles.heroCopy}>
              Plan the month, see your base spend by category, and log each
              expense into an envelope.
            </Text>
            <Text style={styles.autoSaveText}>{saveStatusText}</Text>

            <View style={styles.summaryGrid}>
              <View style={styles.summaryTile}>
                <Text style={styles.summaryLabel}>Income</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrency(selectedMonth.income)}
                </Text>
              </View>
              <View style={styles.summaryTile}>
                <Text style={styles.summaryLabel}>Budgeted</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrency(plannedTotal)}
                </Text>
              </View>
              <View style={styles.summaryTile}>
                <Text style={styles.summaryLabel}>Spent</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrency(spentTotal)}
                </Text>
              </View>
              <View style={styles.summaryTile}>
                <Text style={styles.summaryLabel}>Cash Left</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrency(cashLeft)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Months</Text>
              <Pressable
                style={styles.primaryButton}
                onPress={handleCreateNextMonth}
              >
                <Text style={styles.primaryButtonText}>Create Next Month</Text>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.monthTabs}
            >
              {budgetState.months.map((month) => (
                <Pressable
                  key={month.id}
                  style={[
                    styles.monthTab,
                    month.id === selectedMonth.id && styles.monthTabActive,
                  ]}
                  onPress={() => setSelectedMonthId(month.id)}
                >
                  <Text
                    style={[
                      styles.monthTabText,
                      month.id === selectedMonth.id &&
                        styles.monthTabTextActive,
                    ]}
                  >
                    {month.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Monthly Setup</Text>
            <Text style={styles.sectionCopy}>
              Set the income for this month and watch how much is still
              unassigned to envelopes.
            </Text>
            <View style={styles.inputRow}>
              <View style={styles.inputBlock}>
                <Text style={styles.inputLabel}>Monthly Income</Text>
                <TextInput
                  value={incomeDraft}
                  onChangeText={(value) =>
                    setIncomeDraft(sanitizeAmountInput(value))
                  }
                  onBlur={handleIncomeBlur}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="#8B8E9E"
                  style={styles.input}
                />
              </View>
              <View style={styles.metricBadge}>
                <Text style={styles.metricBadgeLabel}>Unassigned</Text>
                <Text
                  style={[
                    styles.metricBadgeValue,
                    unassigned < 0 && styles.metricBadgeDanger,
                  ]}
                >
                  {formatCurrency(unassigned)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Envelope Categories</Text>
            <Text style={styles.sectionCopy}>
              Base expenditure uses your historical monthly average for that
              category when history exists.
            </Text>

            {selectedMonth.categories.map((category) => {
              const baseSpend =
                getHistoricalAverage(historicalMonths, category.id) ||
                category.planned;
              const spent = getCategoryTotal(selectedMonth, category.id);
              const remaining = roundCurrency(category.planned - spent);
              const progress =
                category.planned > 0
                  ? Math.min(spent / category.planned, 1)
                  : 0;

              return (
                <View key={category.id} style={styles.envelopeCard}>
                  <View style={styles.envelopeHeader}>
                    <View style={styles.envelopeTitleRow}>
                      <View
                        style={[
                          styles.envelopeSwatch,
                          { backgroundColor: category.color },
                        ]}
                      />
                      <Text style={styles.envelopeTitle}>{category.name}</Text>
                    </View>
                    <Text
                      style={[
                        styles.remainingValue,
                        remaining < 0 && styles.metricBadgeDanger,
                      ]}
                    >
                      {formatCurrency(remaining)}
                    </Text>
                  </View>

                  <View style={styles.envelopeActions}>
                    <Pressable
                      style={styles.ghostButton}
                      onPress={() => handleEditCategory(category)}
                    >
                      <Text style={styles.ghostButtonText}>Edit</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.ghostButton, styles.deleteButton]}
                      onPress={() => handleDeleteCategory(category)}
                    >
                      <Text
                        style={[
                          styles.ghostButtonText,
                          styles.deleteButtonText,
                        ]}
                      >
                        Delete
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.envelopeMetrics}>
                    <View>
                      <Text style={styles.metricLabel}>Base Spend</Text>
                      <Text style={styles.metricValue}>
                        {formatCurrency(baseSpend)}
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.metricLabel}>Spent</Text>
                      <Text style={styles.metricValue}>
                        {formatCurrency(spent)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressBar,
                        {
                          backgroundColor: category.color,
                          width: `${progress * 100}%`,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.inputBlock}>
                    <Text style={styles.inputLabel}>Planned Budget</Text>
                    <TextInput
                      value={plannedDrafts[category.id] ?? ""}
                      onChangeText={(value) =>
                        setPlannedDrafts((current) => ({
                          ...current,
                          [category.id]: sanitizeAmountInput(value),
                        }))
                      }
                      onBlur={() => handlePlannedBudgetBlur(category.id)}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor="#8B8E9E"
                      style={styles.input}
                    />
                  </View>
                </View>
              );
            })}

            <Text style={styles.formCaption}>
              {editingCategory
                ? `Editing ${editingCategory.name}`
                : "Add a new category envelope for this month."}
            </Text>
            <View style={styles.addCategoryRow}>
              <View style={[styles.inputBlock, styles.addCategoryNameBlock]}>
                <Text style={styles.inputLabel}>
                  {editingCategory ? "Category Name" : "New Category"}
                </Text>
                <TextInput
                  value={newCategoryName}
                  onChangeText={setNewCategoryName}
                  placeholder="Healthcare"
                  placeholderTextColor="#8B8E9E"
                  style={styles.input}
                />
              </View>
              <View style={styles.inputBlock}>
                <Text style={styles.inputLabel}>Budget</Text>
                <TextInput
                  value={newCategoryBudget}
                  onChangeText={(value) =>
                    setNewCategoryBudget(sanitizeAmountInput(value))
                  }
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="#8B8E9E"
                  style={styles.input}
                />
              </View>
            </View>
            <View style={styles.formActionRow}>
              <Pressable
                style={styles.secondaryButton}
                onPress={handleSaveCategory}
              >
                <Text style={styles.secondaryButtonText}>
                  {editingCategory ? "Save Category" : "Add Category"}
                </Text>
              </Pressable>
              {editingCategory ? (
                <Pressable
                  style={[styles.secondaryButton, styles.secondaryButtonMuted]}
                  onPress={resetCategoryForm}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Expense Logger</Text>
            <Text style={styles.sectionCopy}>
              Pick an envelope and record the spend as it happens.
            </Text>
            <Text style={styles.formCaption}>
              {editingExpenseId
                ? "Editing an existing expense. Save to update the totals."
                : "Add a new expense to the selected category."}
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryChips}
            >
              {selectedMonth.categories.map((category) => (
                <Pressable
                  key={category.id}
                  style={[
                    styles.categoryChip,
                    selectedCategoryId === category.id && {
                      backgroundColor: category.color,
                    },
                  ]}
                  onPress={() => setSelectedCategoryId(category.id)}
                >
                  <Text
                    style={[
                      styles.categoryChipText,
                      selectedCategoryId === category.id &&
                        styles.categoryChipTextActive,
                    ]}
                  >
                    {category.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>Amount</Text>
              <TextInput
                value={expenseAmount}
                onChangeText={(value) =>
                  setExpenseAmount(sanitizeAmountInput(value))
                }
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor="#8B8E9E"
                style={styles.input}
              />
            </View>

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>Note</Text>
              <TextInput
                value={expenseNote}
                onChangeText={setExpenseNote}
                placeholder="Groceries, fuel, rent..."
                placeholderTextColor="#8B8E9E"
                style={styles.input}
              />
            </View>

            <Pressable
              style={styles.primaryButtonWide}
              onPress={handleSaveExpense}
            >
              <Text style={styles.primaryButtonText}>
                {editingExpenseId ? "Save Expense" : "Log Expense"}
              </Text>
            </Pressable>
            {editingExpenseId ? (
              <Pressable
                style={[styles.secondaryButton, styles.secondaryButtonMuted]}
                onPress={resetExpenseForm}
              >
                <Text style={styles.secondaryButtonText}>Cancel Edit</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Recent Expenses</Text>
            <Text style={styles.sectionCopy}>
              Your latest transactions for {selectedMonth.label}.
            </Text>

            {sortedExpenses.length ? (
              sortedExpenses.slice(0, 10).map((expense) => {
                const category = selectedMonth.categories.find(
                  (entry) => entry.id === expense.categoryId,
                );

                return (
                  <View key={expense.id} style={styles.expenseRow}>
                    <View style={styles.expenseInfo}>
                      <Text style={styles.expenseTitle}>
                        {expense.note || category?.name || "Expense"}
                      </Text>
                      <Text style={styles.expenseMeta}>
                        {category?.name || "Unsorted"} •{" "}
                        {new Date(expense.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <View style={styles.expenseRightSide}>
                      <Text style={styles.expenseAmount}>
                        {formatCurrency(expense.amount)}
                      </Text>
                      <View style={styles.expenseActions}>
                        <Pressable
                          style={styles.ghostButton}
                          onPress={() => handleEditExpense(expense)}
                        >
                          <Text style={styles.ghostButtonText}>Edit</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.ghostButton, styles.deleteButton]}
                          onPress={() => handleDeleteExpense(expense)}
                        >
                          <Text
                            style={[
                              styles.ghostButtonText,
                              styles.deleteButtonText,
                            ]}
                          >
                            Delete
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })
            ) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyStateTitle}>
                  No expenses logged yet
                </Text>
                <Text style={styles.emptyStateCopy}>
                  Start with one envelope transaction and the monthly totals
                  will update immediately.
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F4EFE6",
  },
  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#F4EFE6",
  },
  loadingText: {
    fontSize: 16,
    color: "#314158",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
  },
  heroCard: {
    padding: 20,
    borderRadius: 28,
    backgroundColor: "#F6C453",
    gap: 16,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  heroEyebrow: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
    color: "#314158",
  },
  heroTitle: {
    fontSize: 31,
    fontWeight: "800",
    color: "#14213D",
  },
  heroCycle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#314158",
  },
  heroCopy: {
    fontSize: 15,
    lineHeight: 22,
    color: "#314158",
  },
  autoSaveText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#5B4A0F",
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  summaryTile: {
    minWidth: "47%",
    flex: 1,
    padding: 14,
    borderRadius: 18,
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    gap: 4,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    color: "#526077",
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: "800",
    color: "#14213D",
  },
  card: {
    padding: 18,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    gap: 14,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#14213D",
  },
  sectionCopy: {
    fontSize: 14,
    lineHeight: 20,
    color: "#667085",
  },
  monthTabs: {
    gap: 10,
    paddingRight: 8,
  },
  monthTab: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#EEF1F5",
  },
  monthTabActive: {
    backgroundColor: "#264653",
  },
  monthTabText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#506075",
  },
  monthTabTextActive: {
    color: "#FFFFFF",
  },
  primaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#14213D",
  },
  primaryButtonWide: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: "center",
    backgroundColor: "#14213D",
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  secondaryButton: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 16,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D8DEE8",
  },
  secondaryButtonMuted: {
    backgroundColor: "#F9FAFB",
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#314158",
  },
  formCaption: {
    fontSize: 13,
    color: "#667085",
  },
  formActionRow: {
    flexDirection: "row",
    gap: 10,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
  },
  inputBlock: {
    flex: 1,
    gap: 8,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    color: "#667085",
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D5DBE4",
    fontSize: 16,
    color: "#14213D",
    backgroundColor: "#F9FAFB",
  },
  metricBadge: {
    minWidth: 122,
    padding: 14,
    borderRadius: 18,
    backgroundColor: "#FFF3D6",
    gap: 4,
  },
  metricBadgeLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    color: "#7A5C11",
  },
  metricBadgeValue: {
    fontSize: 20,
    fontWeight: "800",
    color: "#7A5C11",
  },
  metricBadgeDanger: {
    color: "#B42318",
  },
  envelopeCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E4E7EC",
    gap: 12,
  },
  envelopeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  envelopeActions: {
    flexDirection: "row",
    gap: 8,
  },
  envelopeTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  envelopeSwatch: {
    width: 12,
    height: 12,
    borderRadius: 999,
  },
  envelopeTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#14213D",
  },
  remainingValue: {
    fontSize: 17,
    fontWeight: "800",
    color: "#2D6A4F",
  },
  envelopeMetrics: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    color: "#667085",
  },
  metricValue: {
    marginTop: 4,
    fontSize: 16,
    fontWeight: "700",
    color: "#14213D",
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: "#EEF1F5",
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    borderRadius: 999,
  },
  addCategoryRow: {
    flexDirection: "row",
    gap: 12,
  },
  addCategoryNameBlock: {
    flex: 1.3,
  },
  categoryChips: {
    gap: 10,
    paddingRight: 8,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#EEF1F5",
  },
  categoryChipText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#506075",
  },
  categoryChipTextActive: {
    color: "#FFFFFF",
  },
  ghostButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#EEF1F5",
  },
  ghostButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#314158",
  },
  deleteButton: {
    backgroundColor: "#FEE4E2",
  },
  deleteButtonText: {
    color: "#B42318",
  },
  expenseRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },
  expenseInfo: {
    flex: 1,
  },
  expenseTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#14213D",
  },
  expenseMeta: {
    marginTop: 4,
    fontSize: 13,
    color: "#667085",
  },
  expenseAmount: {
    fontSize: 16,
    fontWeight: "800",
    color: "#14213D",
  },
  expenseRightSide: {
    alignItems: "flex-end",
    gap: 8,
  },
  expenseActions: {
    flexDirection: "row",
    gap: 8,
  },
  emptyState: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: "#F9FAFB",
    gap: 8,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#14213D",
  },
  emptyStateCopy: {
    fontSize: 14,
    lineHeight: 20,
    color: "#667085",
  },
});
