"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { PolicyCategory } from "@/contracts/catalog";
import type { MatchInput } from "@/contracts/matching";
import { authClient } from "@/lib/auth-client";

type Relationship = "SELF" | "SPOUSE" | "CHILD" | "PARENT";
type Gender = "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
type TriState = "yes" | "no" | "unknown";
type IncomeBand =
  "UNKNOWN" | "UNDER_5L" | "5L_TO_10L" | "10L_TO_25L" | "ABOVE_25L";

type MemberDraft = {
  relationship: Relationship;
  ageYears: number;
  gender: Gender;
};

function parseTriState(value: string): TriState {
  if (value === "yes" || value === "no") return value;
  return "unknown";
}

function parseGender(value: string): Gender {
  if (value === "MALE" || value === "FEMALE" || value === "OTHER") {
    return value;
  }
  return "UNKNOWN";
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

function relationshipLabel(relationship: Relationship): string {
  if (relationship === "SPOUSE") return "Spouse";
  if (relationship === "CHILD") return "Child";
  if (relationship === "PARENT") return "Parent";
  return "Self";
}

function genderLabel(gender: Gender): string {
  if (gender === "MALE") return "Male";
  if (gender === "FEMALE") return "Female";
  if (gender === "OTHER") return "Other";
  return "Prefer not to say";
}

function TriStateSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: TriState;
  onChange: (next: TriState) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-bold">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(parseTriState(event.target.value))}
        className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
      >
        <option value="yes">Yes</option>
        <option value="no">No</option>
        <option value="unknown">No preference</option>
      </select>
    </label>
  );
}

export function QuestionnaireForm({
  initialCategory = "HEALTH",
  initialInput,
  isDemo = false,
  hasSession,
}: {
  initialCategory?: PolicyCategory;
  initialInput?: MatchInput | null;
  isDemo?: boolean;
  hasSession: boolean;
}) {
  const router = useRouter();
  const category = initialInput?.category ?? initialCategory;
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Health state.
  const initialHealth =
    initialInput?.category === "HEALTH" ? initialInput : null;
  const [healthCoverType, setHealthCoverType] = useState<
    "INDIVIDUAL" | "FAMILY_FLOATER"
  >(initialHealth?.coverType ?? "FAMILY_FLOATER");
  const [members, setMembers] = useState<MemberDraft[]>(
    initialHealth?.members ?? [
      { relationship: "SELF", ageYears: 30, gender: "UNKNOWN" },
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
  const [wantUnlimitedRestore, setWantUnlimitedRestore] = useState<TriState>(
    initialHealth?.wantUnlimitedRestore ?? "unknown",
  );
  const [wantMaternityCover, setWantMaternityCover] = useState<TriState>(
    initialHealth?.wantMaternityCover ?? "unknown",
  );
  const [mandatoryRoomRent, setMandatoryRoomRent] = useState(
    initialHealth?.mandatoryRequirements.includes("NO_ROOM_RENT_LIMIT") ??
      false,
  );
  const [mandatoryWaiting, setMandatoryWaiting] = useState(
    initialHealth?.mandatoryRequirements.includes("MAX_WAITING_MONTHS") ??
      false,
  );

  // Term Life state.
  const initialTerm =
    initialInput?.category === "TERM_LIFE" ? initialInput : null;
  const [termAgeYears, setTermAgeYears] = useState(
    initialTerm?.insuredAgeYears ?? 30,
  );
  const [termGender, setTermGender] = useState<Gender>(
    initialTerm?.gender ?? "UNKNOWN",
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

  // Motor state.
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

  // Optional shared fields.
  const [budgetInr, setBudgetInr] = useState(
    initialInput?.budgetInr ? String(initialInput.budgetInr) : "",
  );
  const notes = initialInput?.notes ?? "";
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset submitting when returning via browser Back (bfcache or Next.js router cache).
  useEffect(() => {
    function handlePageShow() {
      setSubmitting(false);
    }

    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      setSubmitting(false);
    };
  }, []);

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
        wantUnlimitedRestore,
        wantMaternityCover,
        mandatoryRequirements,
        budgetInr: parsedBudget,
        notes,
      };
    }

    if (category === "TERM_LIFE") {
      return {
        category: "TERM_LIFE",
        insuredAgeYears: Math.floor(termAgeYears),
        gender: termGender,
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

  function buildSummaryRows(): Array<{ label: string; value: string }> {
    const rows: Array<{ label: string; value: string }> = [];

    if (category === "HEALTH") {
      rows.push({
        label: "Cover type",
        value:
          healthCoverType === "FAMILY_FLOATER"
            ? "Family Floater"
            : "Individual",
      });
      rows.push({
        label: "Members",
        value: members
          .map(
            (m) => `${relationshipLabel(m.relationship)} (${m.ageYears} yrs)`,
          )
          .join(", "),
      });
      rows.push({
        label: "Cover amount",
        value: formatInr(healthCoverInr),
      });
      if (maxWaitingMonths.trim()) {
        rows.push({
          label: "Max waiting period",
          value: `${maxWaitingMonths} months${mandatoryWaiting ? " (must have)" : ""}`,
        });
      }
      if (wantNoRoomRentLimit === "yes") {
        rows.push({
          label: "No room-rent cap",
          value: mandatoryRoomRent ? "Must have" : "Preferred",
        });
      }
      if (wantUnlimitedRestore === "yes") {
        rows.push({
          label: "Unlimited restoration",
          value: "Preferred (base plan)",
        });
      }
      if (wantMaternityCover === "yes") {
        rows.push({
          label: "Maternity cover",
          value: "Preferred (base plan)",
        });
      }
    } else if (category === "TERM_LIFE") {
      rows.push({
        label: "Age & gender",
        value: `${termAgeYears} yrs · ${genderLabel(termGender)}`,
      });
      rows.push({ label: "Cover amount", value: formatInr(termCoverInr) });
      rows.push({ label: "Duration", value: `${termDurationYears} years` });
      if (wantMonthlyIncomePayout === "yes") {
        rows.push({
          label: "Monthly payout",
          value: mandatoryMonthlyPayout ? "Must have" : "Preferred",
        });
      }
    } else {
      rows.push({
        label: "Cover type",
        value: motorCoverType === "OWN_DAMAGE" ? "Own Damage" : "Comprehensive",
      });
      rows.push({ label: "Vehicle age", value: `${vehicleAgeYears} years` });
      rows.push({ label: "Desired IDV", value: formatInr(desiredIdvInr) });
      if (wantZeroDepAddon === "yes") {
        rows.push({
          label: "Zero-dep add-on",
          value: mandatoryZeroDep ? "Must have" : "Preferred",
        });
      }
    }

    if (budgetInr.trim()) {
      rows.push({
        label: "Budget (context)",
        value: formatInr(Number(budgetInr)),
      });
    }

    return rows;
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);

    try {
      // Ensure a silent background session exists so snapshots work without a login wall.
      if (!hasSession) {
        const anonymous = await authClient.signIn.anonymous();
        if (anonymous.error) {
          setError("Could not start screening. Please try again.");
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
          isDemo,
          input: buildInput(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.message ?? "Could not find matching plans.");
        setSubmitting(false);
        return;
      }

      router.push(`/matches/${data.snapshot.id}`);
      router.refresh();
    } catch {
      setError("Network error while finding plans. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-3 gap-2">
        {[
          { num: 1, label: "1. Basics" },
          { num: 2, label: "2. Preferences" },
          { num: 3, label: "3. Review" },
        ].map((item) => (
          <div
            key={item.num}
            className={`rounded-lg border-2 border-foreground px-3 py-2 text-center text-xs font-bold ${
              step === item.num
                ? "bg-accent-yellow"
                : step > item.num
                  ? "bg-accent-mint"
                  : "bg-surface text-muted"
            }`}
          >
            {item.label}
          </div>
        ))}
      </div>

      <div className="brutal-card flex flex-col gap-6 p-6 sm:p-8">
        {step === 1 && (
          <>
            {category === "HEALTH" && (
              <div className="flex flex-col gap-5">
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Plan type
                  <select
                    value={healthCoverType}
                    onChange={(event) =>
                      setHealthCoverType(
                        event.target.value === "INDIVIDUAL"
                          ? "INDIVIDUAL"
                          : "FAMILY_FLOATER",
                      )
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="FAMILY_FLOATER">Family Floater</option>
                    <option value="INDIVIDUAL">Individual</option>
                  </select>
                </label>

                {healthCoverType === "INDIVIDUAL" && members.length > 1 && (
                  <p className="rounded-lg border-2 border-foreground bg-accent-amber px-3 py-2 text-xs font-semibold">
                    Individual plans usually cover 1 person. Switch to Family
                    Floater or remove extra people.
                  </p>
                )}

                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">People covered</span>
                    <button
                      type="button"
                      onClick={() =>
                        setMembers([
                          ...members,
                          {
                            relationship: "PARENT",
                            ageYears: 58,
                            gender: "UNKNOWN",
                          },
                        ])
                      }
                      className="rounded-lg border-2 border-foreground bg-accent-sky px-3 py-1 text-xs font-bold"
                    >
                      + Add person
                    </button>
                  </div>

                  {members.map((member, index) => (
                    <div
                      key={index}
                      className="flex flex-wrap items-end gap-3 rounded-lg border-2 border-foreground/80 bg-background p-3"
                    >
                      <label className="flex flex-col gap-1 text-[11px] font-bold text-muted">
                        Relationship
                        <select
                          value={member.relationship}
                          onChange={(event) => {
                            const next = [...members];
                            next[index] = {
                              ...member,
                              relationship: parseRelationship(
                                event.target.value,
                              ),
                            };
                            setMembers(next);
                          }}
                          className="rounded-lg border-2 border-foreground bg-surface px-2.5 py-1.5 text-sm font-normal text-foreground"
                        >
                          <option value="SELF">Self</option>
                          <option value="SPOUSE">Spouse</option>
                          <option value="CHILD">Child</option>
                          <option value="PARENT">Parent</option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-[11px] font-bold text-muted">
                        Age (years)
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
                          className="w-24 rounded-lg border-2 border-foreground bg-surface px-2.5 py-1.5 text-sm font-normal text-foreground"
                        />
                      </label>

                      {members.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setMembers(members.filter((_, i) => i !== index))
                          }
                          className="ml-auto pb-1.5 text-xs font-bold text-red-700 underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}

                  {healthCoverType === "FAMILY_FLOATER" &&
                    members.some((m) => m.relationship === "PARENT") && (
                      <p className="text-xs text-muted">
                        Tip: In India, adding a parent to the same Family
                        Floater can be restricted or priced at the oldest
                        member&apos;s age.
                      </p>
                    )}
                </div>

                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1.5 text-sm font-bold">
                    How much cover do you want? (INR)
                    <input
                      type="number"
                      min={100000}
                      step={100000}
                      value={healthCoverInr}
                      onChange={(event) =>
                        setHealthCoverInr(Number(event.target.value))
                      }
                      className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                    />
                    <span className="text-xs font-normal text-muted">
                      {formatInr(healthCoverInr || 0)}
                      {healthCoverInr > 0 && healthCoverInr < 200000
                        ? " — Most health plans start at ₹2,00,000–₹5,00,000."
                        : ""}
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: "₹5L", value: 500000 },
                      { label: "₹10L", value: 1000000 },
                      { label: "₹15L", value: 1500000 },
                      { label: "₹25L", value: 2500000 },
                      { label: "₹50L", value: 5000000 },
                      { label: "₹1 Cr", value: 10000000 },
                    ].map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setHealthCoverInr(preset.value)}
                        className={`rounded-full border-2 border-foreground px-3 py-1 text-xs font-bold ${
                          healthCoverInr === preset.value
                            ? "bg-accent-yellow"
                            : "bg-surface"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {category === "TERM_LIFE" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Your age (years)
                  <input
                    type="number"
                    min={18}
                    max={99}
                    value={termAgeYears}
                    onChange={(event) =>
                      setTermAgeYears(Number(event.target.value))
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Gender (optional)
                  <select
                    value={termGender}
                    onChange={(event) =>
                      setTermGender(parseGender(event.target.value))
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="UNKNOWN">Prefer not to say</option>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1.5 text-sm font-bold">
                    Cover amount (INR)
                    <input
                      type="number"
                      min={500000}
                      step={500000}
                      value={termCoverInr}
                      onChange={(event) =>
                        setTermCoverInr(Number(event.target.value))
                      }
                      className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                    />
                    <span className="text-xs font-normal text-muted">
                      {formatInr(termCoverInr || 0)}
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: "₹50L", value: 5000000 },
                      { label: "₹1 Cr", value: 10000000 },
                      { label: "₹2 Cr", value: 20000000 },
                    ].map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setTermCoverInr(preset.value)}
                        className={`rounded-full border-2 border-foreground px-3 py-1 text-xs font-bold ${
                          termCoverInr === preset.value
                            ? "bg-accent-yellow"
                            : "bg-surface"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Policy duration (years)
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={termDurationYears}
                    onChange={(event) =>
                      setTermDurationYears(Number(event.target.value))
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  />
                </label>
              </div>
            )}

            {category === "MOTOR" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-bold sm:col-span-2">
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
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="COMPREHENSIVE">Comprehensive</option>
                    <option value="OWN_DAMAGE">Own Damage only</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Car age (years)
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={vehicleAgeYears}
                    onChange={(event) =>
                      setVehicleAgeYears(Number(event.target.value))
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Car value / IDV (INR)
                  <input
                    type="number"
                    min={50000}
                    step={50000}
                    value={desiredIdvInr}
                    onChange={(event) =>
                      setDesiredIdvInr(Number(event.target.value))
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  />
                  <span className="text-xs font-normal text-muted">
                    {formatInr(desiredIdvInr || 0)}
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="brutal-button bg-accent-yellow"
              >
                Next →
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {category === "HEALTH" && (
              <div className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Maximum waiting period (months, optional)
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={maxWaitingMonths}
                    onChange={(event) =>
                      setMaxWaitingMonths(event.target.value)
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={mandatoryWaiting}
                    onChange={(event) =>
                      setMandatoryWaiting(event.target.checked)
                    }
                    className="h-4 w-4"
                  />
                  Must meet waiting period limit
                </label>

                <TriStateSelect
                  label="No room-rent cap?"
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
                    className="h-4 w-4"
                  />
                  Must have no room-rent cap
                </label>

                <TriStateSelect
                  label="Unlimited sum-insured restoration (base plan)?"
                  value={wantUnlimitedRestore}
                  onChange={setWantUnlimitedRestore}
                />
                <TriStateSelect
                  label="Maternity cover built into base plan?"
                  value={wantMaternityCover}
                  onChange={setWantMaternityCover}
                />
              </div>
            )}

            {category === "TERM_LIFE" && (
              <div className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Annual income band (optional)
                  <select
                    value={annualIncomeBand}
                    onChange={(event) =>
                      setAnnualIncomeBand(parseIncomeBand(event.target.value))
                    }
                    className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
                  >
                    <option value="UNKNOWN">Prefer not to say</option>
                    <option value="UNDER_5L">Under ₹5 lakh</option>
                    <option value="5L_TO_10L">₹5 lakh – ₹10 lakh</option>
                    <option value="10L_TO_25L">₹10 lakh – ₹25 lakh</option>
                    <option value="ABOVE_25L">Above ₹25 lakh</option>
                  </select>
                </label>
                <TriStateSelect
                  label="Tobacco use (optional)"
                  value={tobaccoStatus}
                  onChange={setTobaccoStatus}
                />
                <TriStateSelect
                  label="Monthly income payout option?"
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
                    className="h-4 w-4"
                  />
                  Must have monthly income payout
                </label>
              </div>
            )}

            {category === "MOTOR" && (
              <div className="flex flex-col gap-4">
                <TriStateSelect
                  label="Zero depreciation add-on?"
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
                    className="h-4 w-4"
                  />
                  Must have zero depreciation add-on
                </label>
              </div>
            )}

            <label className="flex flex-col gap-1.5 border-t border-foreground/20 pt-4 text-sm font-bold">
              Budget (optional, INR)
              <input
                type="number"
                min={1}
                placeholder="e.g. 20000"
                value={budgetInr}
                onChange={(event) => setBudgetInr(event.target.value)}
                className="rounded-lg border-2 border-foreground bg-background px-3 py-2 font-normal"
              />
            </label>

            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => {
                  setIdempotencyKey("");
                  setStep(1);
                }}
                className="brutal-button bg-surface"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!idempotencyKey) {
                    setIdempotencyKey(crypto.randomUUID());
                  }
                  setStep(3);
                }}
                className="brutal-button bg-accent-yellow"
              >
                Review →
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="text-lg font-extrabold">Check your answers</h2>
            <dl className="flex flex-col gap-2 rounded-lg border-2 border-foreground bg-background p-4 text-sm">
              {buildSummaryRows().map((row) => (
                <div
                  key={row.label}
                  className="flex flex-wrap justify-between gap-2 border-b border-foreground/10 pb-2 last:border-b-0 last:pb-0"
                >
                  <dt className="font-bold text-muted">{row.label}</dt>
                  <dd className="font-semibold">{row.value}</dd>
                </div>
              ))}
            </dl>

            {error && (
              <p className="rounded-lg border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
                {error}
              </p>
            )}

            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => {
                  setIdempotencyKey("");
                  setStep(2);
                }}
                disabled={submitting}
                className="brutal-button bg-surface disabled:opacity-50"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="brutal-button bg-accent-mint disabled:opacity-50"
              >
                {submitting ? "Finding plans..." : "See Matching Policies"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
