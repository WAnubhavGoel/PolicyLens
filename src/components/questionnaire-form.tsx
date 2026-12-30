"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PolicyCategory } from "@/contracts/catalog";
import type { MatchInput } from "@/contracts/matching";
import { authClient } from "@/lib/auth-client";

type Relationship = "SELF" | "SPOUSE" | "CHILD" | "PARENT";
type MemberDraft = { relationship: Relationship; ageYears: number };
type TriState = "yes" | "no" | "unknown";
type IncomeBand =
  "UNKNOWN" | "UNDER_5L" | "5L_TO_10L" | "10L_TO_25L" | "ABOVE_25L";

const CATEGORY_OPTIONS: Array<{ value: PolicyCategory; label: string }> = [
  { value: "HEALTH", label: "Health" },
  { value: "TERM_LIFE", label: "Term Life" },
  { value: "MOTOR", label: "Motor (Private Car)" },
];

const RELATIONSHIP_OPTIONS: Relationship[] = [
  "SELF",
  "SPOUSE",
  "CHILD",
  "PARENT",
];

function parseTriState(value: string): TriState {
  if (value === "yes" || value === "no") {
    return value;
  }
  return "unknown";
}

function parseRelationship(value: string): Relationship {
  if (
    value === "SELF" ||
    value === "SPOUSE" ||
    value === "CHILD" ||
    value === "PARENT"
  ) {
    return value;
  }
  return "SELF";
}

function parseIncomeBand(value: string): IncomeBand {
  if (
    value === "UNDER_5L" ||
    value === "5L_TO_10L" ||
    value === "10L_TO_25L" ||
    value === "ABOVE_25L"
  ) {
    return value;
  }
  return "UNKNOWN";
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function TriStateSelect({
  label,
  value,
  onChange,
  unknownLabel = "Unknown / No preference",
}: {
  label: string;
  value: TriState;
  onChange: (next: TriState) => void;
  unknownLabel?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-bold">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(parseTriState(event.target.value))}
        className="border-2 border-foreground bg-background px-3 py-2 font-normal"
      >
        <option value="yes">Yes</option>
        <option value="no">No</option>
        <option value="unknown">{unknownLabel}</option>
      </select>
    </label>
  );
}

export function QuestionnaireForm({
  initialCategory = "HEALTH",
  initialInput,
  hasSession,
}: {
  initialCategory?: PolicyCategory;
  initialInput?: MatchInput | null;
  hasSession: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<PolicyCategory>(
    initialInput?.category ?? initialCategory,
  );

  // Health fields (proposer kept separate from insured members).
  const initialHealth =
    initialInput?.category === "HEALTH" ? initialInput : null;
  const [healthCoverType, setHealthCoverType] = useState<
    "INDIVIDUAL" | "FAMILY_FLOATER"
  >(initialHealth?.coverType ?? "FAMILY_FLOATER");
  const [members, setMembers] = useState<MemberDraft[]>(
    initialHealth?.members ?? [
      { relationship: "SELF", ageYears: 32 },
      { relationship: "SPOUSE", ageYears: 30 },
    ],
  );
  const [healthCoverInr, setHealthCoverInr] = useState(
    initialHealth?.preferredCoverInr ?? 1000000,
  );
  const [maxWaitingMonths, setMaxWaitingMonths] = useState(
    initialHealth
      ? initialHealth.maxWaitingMonths !== null
        ? String(initialHealth.maxWaitingMonths)
        : ""
      : "24",
  );
  const [wantNoRoomRentLimit, setWantNoRoomRentLimit] = useState<TriState>(
    initialHealth?.wantNoRoomRentLimit ?? "yes",
  );
  const [mandatoryRoomRent, setMandatoryRoomRent] = useState(
    initialHealth?.mandatoryRequirements.includes("NO_ROOM_RENT_LIMIT") ??
      false,
  );
  const [mandatoryWaiting, setMandatoryWaiting] = useState(
    initialHealth?.mandatoryRequirements.includes("MAX_WAITING_MONTHS") ??
      false,
  );

  // Term Life fields.
  const initialTerm =
    initialInput?.category === "TERM_LIFE" ? initialInput : null;
  const [termAgeYears, setTermAgeYears] = useState(
    initialTerm?.insuredAgeYears ?? 32,
  );
  const [termCoverInr, setTermCoverInr] = useState(
    initialTerm?.desiredCoverInr ?? 10000000,
  );
  const [termDurationYears, setTermDurationYears] = useState(
    initialTerm?.durationYears ?? 30,
  );
  const [annualIncomeBand, setAnnualIncomeBand] = useState<IncomeBand>(
    initialTerm?.annualIncomeBand ?? "UNKNOWN",
  );
  const [tobaccoStatus, setTobaccoStatus] = useState<TriState>(
    initialTerm?.tobaccoStatus ?? "unknown",
  );
  const [wantMonthlyIncomePayout, setWantMonthlyIncomePayout] =
    useState<TriState>(initialTerm?.wantMonthlyIncomePayout ?? "yes");
  const [mandatoryMonthlyPayout, setMandatoryMonthlyPayout] = useState(
    initialTerm?.mandatoryRequirements.includes("MONTHLY_INCOME_PAYOUT") ??
      false,
  );

  // Motor fields.
  const initialMotor = initialInput?.category === "MOTOR" ? initialInput : null;
  const [motorCoverType, setMotorCoverType] = useState<
    "COMPREHENSIVE" | "OWN_DAMAGE"
  >(initialMotor?.coverType ?? "COMPREHENSIVE");
  const [vehicleAgeYears, setVehicleAgeYears] = useState(
    initialMotor?.vehicleAgeYears ?? 3,
  );
  const [desiredIdvInr, setDesiredIdvInr] = useState(
    initialMotor?.desiredIdvInr ?? 800000,
  );
  const [wantZeroDepAddon, setWantZeroDepAddon] = useState<TriState>(
    initialMotor?.wantZeroDepAddon ?? "yes",
  );
  const [mandatoryZeroDep, setMandatoryZeroDep] = useState(
    initialMotor?.mandatoryRequirements.includes("ZERO_DEP_ADDON") ?? false,
  );

  // Shared optional fields and submission state.
  const [budgetInr, setBudgetInr] = useState(
    initialInput?.budgetInr ? String(initialInput.budgetInr) : "",
  );
  const [notes, setNotes] = useState(initialInput?.notes ?? "");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function buildInput(): MatchInput {
    const parsedBudget =
      budgetInr.trim().length > 0 && Number(budgetInr) > 0
        ? Math.floor(Number(budgetInr))
        : null;

    if (category === "HEALTH") {
      const mandatoryRequirements: Array<
        "NO_ROOM_RENT_LIMIT" | "MAX_WAITING_MONTHS"
      > = [];
      if (mandatoryRoomRent) mandatoryRequirements.push("NO_ROOM_RENT_LIMIT");
      if (mandatoryWaiting) mandatoryRequirements.push("MAX_WAITING_MONTHS");

      return {
        category: "HEALTH",
        coverType: healthCoverType,
        members,
        preferredCoverInr: Math.floor(healthCoverInr),
        maxWaitingMonths:
          maxWaitingMonths.trim().length > 0
            ? Math.floor(Number(maxWaitingMonths))
            : null,
        wantNoRoomRentLimit,
        mandatoryRequirements,
        budgetInr: parsedBudget,
        notes,
      };
    }

    if (category === "TERM_LIFE") {
      return {
        category: "TERM_LIFE",
        insuredAgeYears: Math.floor(termAgeYears),
        desiredCoverInr: Math.floor(termCoverInr),
        durationYears: Math.floor(termDurationYears),
        annualIncomeBand,
        tobaccoStatus,
        wantMonthlyIncomePayout,
        mandatoryRequirements: mandatoryMonthlyPayout
          ? ["MONTHLY_INCOME_PAYOUT"]
          : [],
        budgetInr: parsedBudget,
        notes,
      };
    }

    return {
      category: "MOTOR",
      coverType: motorCoverType,
      vehicleAgeYears: Math.floor(vehicleAgeYears),
      desiredIdvInr: Math.floor(desiredIdvInr),
      wantZeroDepAddon,
      mandatoryRequirements: mandatoryZeroDep ? ["ZERO_DEP_ADDON"] : [],
      budgetInr: parsedBudget,
      notes,
    };
  }

  function changeCategory(next: PolicyCategory) {
    setCategory(next);
    setIdempotencyKey("");
    setError(null);
  }

  function goToReview() {
    if (!idempotencyKey) {
      setIdempotencyKey(crypto.randomUUID());
    }
    setError(null);
    setStep(3);
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);

    if (!hasSession) {
      const guest = await authClient.signIn.anonymous();
      if (guest.error) {
        setError(guest.error.message ?? "Could not start guest session.");
        setSubmitting(false);
        return;
      }
    }

    const key = idempotencyKey || crypto.randomUUID();
    if (!idempotencyKey) {
      setIdempotencyKey(key);
    }

    const response = await fetch("/api/v1/matches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: key,
        isDemo: false,
        input: buildInput(),
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      setError(data.message ?? "Could not create match snapshot.");
      setSubmitting(false);
      return;
    }

    router.push(`/matches/${data.snapshot.id}`);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        {[
          { num: 1, label: "Basics" },
          { num: 2, label: "Preferences & Hard Rules" },
          { num: 3, label: "Review & Submit" },
        ].map((item) => (
          <div
            key={item.num}
            className={`brutal-badge px-4 py-2 ${
              step === item.num
                ? "bg-accent-yellow"
                : step > item.num
                  ? "bg-accent-mint"
                  : "bg-surface"
            }`}
          >
            Step {item.num}: {item.label}
          </div>
        ))}
      </div>

      <div className="brutal-card flex flex-col gap-6 bg-surface p-6 sm:p-8">
        {step === 1 && (
          <>
            <div>
              <h2 className="text-xl font-extrabold">
                1. Choose insurance category
              </h2>
              <p className="mt-1 text-xs text-muted">
                No name, phone number, ID number, or medical record is required.
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                {CATEGORY_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => changeCategory(option.value)}
                    className={`brutal-button text-sm ${
                      category === option.value
                        ? "bg-accent-yellow"
                        : "bg-surface"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {category === "HEALTH" && (
              <div className="flex flex-col gap-4 border-t-2 border-foreground pt-4">
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Cover type
                  <select
                    value={healthCoverType}
                    onChange={(event) =>
                      setHealthCoverType(
                        event.target.value === "INDIVIDUAL"
                          ? "INDIVIDUAL"
                          : "FAMILY_FLOATER",
                      )
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="FAMILY_FLOATER">Family Floater</option>
                    <option value="INDIVIDUAL">Individual</option>
                  </select>
                </label>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">
                      Insured members (proposer kept separate)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMembers([
                          ...members,
                          { relationship: "PARENT", ageYears: 58 },
                        ])
                      }
                      className="brutal-button bg-accent-sky px-3 py-1 text-xs"
                    >
                      + Add member
                    </button>
                  </div>
                  {members.map((member, index) => (
                    <div
                      key={index}
                      className="flex flex-wrap items-center gap-3 border-2 border-foreground p-3"
                    >
                      <select
                        value={member.relationship}
                        onChange={(event) => {
                          const next = [...members];
                          next[index] = {
                            ...member,
                            relationship: parseRelationship(event.target.value),
                          };
                          setMembers(next);
                        }}
                        className="border-2 border-foreground bg-background px-2 py-1 text-sm"
                      >
                        {RELATIONSHIP_OPTIONS.map((rel) => (
                          <option key={rel} value={rel}>
                            {rel}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-center gap-2 text-sm">
                        Age (yrs):
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={member.ageYears}
                          onChange={(event) => {
                            const next = [...members];
                            next[index] = {
                              ...member,
                              ageYears: Number(event.target.value),
                            };
                            setMembers(next);
                          }}
                          className="w-20 border-2 border-foreground bg-background px-2 py-1 font-mono"
                        />
                      </label>
                      {members.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setMembers(members.filter((_, i) => i !== index))
                          }
                          className="border-2 border-foreground bg-accent-coral px-2 py-1 text-xs font-bold"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <label className="flex flex-col gap-1 text-sm font-bold">
                  Preferred sum insured (INR)
                  <input
                    type="number"
                    min={100000}
                    step={100000}
                    value={healthCoverInr}
                    onChange={(event) =>
                      setHealthCoverInr(Number(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                  <span className="text-xs font-normal text-muted">
                    Current: {formatInr(healthCoverInr || 0)}
                  </span>
                </label>
              </div>
            )}

            {category === "TERM_LIFE" && (
              <div className="grid gap-4 border-t-2 border-foreground pt-4 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Insured age (years)
                  <input
                    type="number"
                    min={18}
                    max={99}
                    value={termAgeYears}
                    onChange={(event) =>
                      setTermAgeYears(Number(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Policy duration (years)
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={termDurationYears}
                    onChange={(event) =>
                      setTermDurationYears(Number(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Desired sum assured (INR)
                  <input
                    type="number"
                    min={500000}
                    step={500000}
                    value={termCoverInr}
                    onChange={(event) =>
                      setTermCoverInr(Number(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                </label>
              </div>
            )}

            {category === "MOTOR" && (
              <div className="grid gap-4 border-t-2 border-foreground pt-4 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Cover type
                  <select
                    value={motorCoverType}
                    onChange={(event) =>
                      setMotorCoverType(
                        event.target.value === "OWN_DAMAGE"
                          ? "OWN_DAMAGE"
                          : "COMPREHENSIVE",
                      )
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="COMPREHENSIVE">Comprehensive</option>
                    <option value="OWN_DAMAGE">Own Damage</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Vehicle age (years)
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={vehicleAgeYears}
                    onChange={(event) =>
                      setVehicleAgeYears(Number(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Desired IDV (INR)
                  <input
                    type="number"
                    min={50000}
                    step={50000}
                    value={desiredIdvInr}
                    onChange={(event) =>
                      setDesiredIdvInr(Number(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="brutal-button bg-accent-yellow"
              >
                Next: Preferences
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="text-xl font-extrabold">
              2. Preferences &amp; explicit mandatory constraints
            </h2>

            {category === "HEALTH" && (
              <div className="flex flex-col gap-4">
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Maximum waiting period (months, leave blank for no limit)
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={maxWaitingMonths}
                    onChange={(event) =>
                      setMaxWaitingMonths(event.target.value)
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={mandatoryWaiting}
                    onChange={(event) =>
                      setMandatoryWaiting(event.target.checked)
                    }
                    className="h-4 w-4 border-2 border-foreground"
                  />
                  Mark maximum waiting period as{" "}
                  <span className="font-bold">mandatory</span>
                </label>

                <TriStateSelect
                  label="Prefer no single private AC room-rent cap"
                  value={wantNoRoomRentLimit}
                  onChange={setWantNoRoomRentLimit}
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={mandatoryRoomRent}
                    onChange={(event) =>
                      setMandatoryRoomRent(event.target.checked)
                    }
                    className="h-4 w-4 border-2 border-foreground"
                  />
                  Mark no room-rent cap as{" "}
                  <span className="font-bold">mandatory</span>
                </label>
              </div>
            )}

            {category === "TERM_LIFE" && (
              <div className="flex flex-col gap-4">
                <label className="flex flex-col gap-1 text-sm font-bold">
                  Annual income band (optional — never used for a salary
                  multiplier)
                  <select
                    value={annualIncomeBand}
                    onChange={(event) =>
                      setAnnualIncomeBand(parseIncomeBand(event.target.value))
                    }
                    className="border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="UNKNOWN">Prefer not to say / Unknown</option>
                    <option value="UNDER_5L">Under ₹5 lakh</option>
                    <option value="5L_TO_10L">₹5 lakh – ₹10 lakh</option>
                    <option value="10L_TO_25L">₹10 lakh – ₹25 lakh</option>
                    <option value="ABOVE_25L">Above ₹25 lakh</option>
                  </select>
                </label>
                <TriStateSelect
                  label="Tobacco status (optional)"
                  value={tobaccoStatus}
                  onChange={setTobaccoStatus}
                  unknownLabel="Unknown / Skip"
                />
                <TriStateSelect
                  label="Prefer monthly income payout option"
                  value={wantMonthlyIncomePayout}
                  onChange={setWantMonthlyIncomePayout}
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={mandatoryMonthlyPayout}
                    onChange={(event) =>
                      setMandatoryMonthlyPayout(event.target.checked)
                    }
                    className="h-4 w-4 border-2 border-foreground"
                  />
                  Mark monthly income payout as{" "}
                  <span className="font-bold">mandatory</span>
                </label>
              </div>
            )}

            {category === "MOTOR" && (
              <div className="flex flex-col gap-4">
                <TriStateSelect
                  label="Prefer zero depreciation add-on"
                  value={wantZeroDepAddon}
                  onChange={setWantZeroDepAddon}
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={mandatoryZeroDep}
                    onChange={(event) =>
                      setMandatoryZeroDep(event.target.checked)
                    }
                    className="h-4 w-4 border-2 border-foreground"
                  />
                  Mark zero depreciation add-on as{" "}
                  <span className="font-bold">mandatory</span>
                </label>
              </div>
            )}

            <div className="flex flex-col gap-4 border-t-2 border-foreground pt-4">
              <label className="flex flex-col gap-1 text-sm font-bold">
                Optional annual budget (INR)
                <input
                  type="number"
                  min={1}
                  placeholder="Optional — labelled 'Budget not assessed'"
                  value={budgetInr}
                  onChange={(event) => setBudgetInr(event.target.value)}
                  className="border-2 border-foreground bg-background px-3 py-2 font-mono font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-sm font-bold">
                Optional free-text notes
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Saved for context only — never converted into a mandatory rule automatically."
                  className="border-2 border-foreground bg-background px-3 py-2 font-normal"
                />
              </label>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="brutal-button bg-surface"
              >
                Back
              </button>
              <button
                type="button"
                onClick={goToReview}
                className="brutal-button bg-accent-yellow"
              >
                Review Answers
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="text-xl font-extrabold">3. Review &amp; Submit</h2>
            <p className="text-sm text-muted">
              Submitting saves one immutable match snapshot. Currently only
              clearly labelled{" "}
              <span className="font-bold">synthetic fixtures</span> are reviewed
              and eligible while the 15 real insurer drafts await PDF review.
            </p>
            <pre className="overflow-x-auto border-2 border-foreground bg-background p-4 font-mono text-xs">
              {JSON.stringify(buildInput(), null, 2)}
            </pre>
            {!hasSession && (
              <p className="border-2 border-foreground bg-accent-sky px-3 py-2 text-xs font-bold">
                Submitting will automatically start an isolated 24-hour guest
                session.
              </p>
            )}
            {error && (
              <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
                {error}
              </p>
            )}
            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                disabled={submitting}
                className="brutal-button bg-surface disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="brutal-button bg-accent-mint disabled:opacity-50"
              >
                {submitting ? "Creating snapshot..." : "Run Preliminary Screen"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
