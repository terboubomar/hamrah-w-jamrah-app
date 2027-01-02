// Whether the branch takes orders, and how busy it is. Needs the columns in database/operations.sql.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import type { StoreSettings } from "@/components/admin";
import { DetailPanel, Segments, StatusIndicator } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveFailed, useNow } from "@/hooks/use-panel";
import { riyadh } from "@/lib/admin";
import { setBranchFn } from "@/lib/cashier.functions";
import {
  branchInput,
  branchNow,
  formatSpan,
  loadNames,
  PAUSE_REASONS,
  readOperations,
  type BranchInput,
  type Load,
} from "@/lib/operations";
import { latinDigits } from "@/lib/orders";

export const atClock = (iso: string) => riyadh(iso, { hour: "numeric", minute: "2-digit" });

/** What the branch is doing, in a few words. */
export function branchText(branch: ReturnType<typeof branchNow>) {
  if (branch.cause === "hours") return "خارج أوقات العمل";
  if (branch.cause === "paused") return branch.reopensAt ? "متوقف مؤقتًا" : "متوقف";
  return loadNames[branch.load];
}

function Remaining({ until }: { until: string }) {
  const seconds = Math.max(0, Math.ceil((Date.parse(until) - useNow()) / 1000));
  return <span className="tabular-nums">{formatSpan(seconds)}</span>;
}

export function BranchControl({ row, viewOnly }: { row: StoreSettings; viewOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const branch = branchNow(row, useNow(5000));
  const look = (
    <StatusIndicator
      tone={!branch.accepting ? "bad" : branch.load === "normal" ? "good" : "warning"}
      className="text-base font-semibold"
    >
      <span className="@max-md:sr-only">الفرع: </span>
      {branchText(branch)}
      {branch.cause === "paused" && branch.reopensAt && (
        <span className="text-muted-foreground @max-3xl:hidden">
          يعود {atClock(branch.reopensAt)}
        </span>
      )}
    </StatusIndicator>
  );
  if (viewOnly) return <div className="me-auto flex min-h-11 items-center">{look}</div>;
  return (
    <>
      <Button
        variant="outline"
        className="me-auto px-3 @4xl:me-2"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {look}
      </Button>
      {open && <BranchPanel row={row} close={() => setOpen(false)} />}
    </>
  );
}

type Mode = Load | "paused";
const other = "سبب آخر";

function BranchPanel({ row, close }: { row: StoreSettings; close: () => void }) {
  const client = useQueryClient();
  const save = useServerFn(setBranchFn);
  const branch = branchNow(row, useNow(1000));
  const paused = branch.cause === "paused";
  const usual = readOperations(row.operations).pause;
  const [mode, setMode] = useState<Mode>(branch.load);
  const [length, setLength] = useState<string>(
    [15, 30, 60].includes(usual) ? String(usual) : "custom",
  );
  const [custom, setCustom] = useState(String(usual));
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState(false);

  const input = {
    mode,
    seen: row.branch_at ?? null,
    ...(mode === "paused" && {
      minutes:
        length === "manual" ? null : Number(length === "custom" ? latinDigits(custom) : length),
      reason: reason === other ? typed : reason,
    }),
  } as BranchInput;
  const valid = branchInput.safeParse(input).success;
  const wrong = (field: string) =>
    asked && branchInput.safeParse(input).error?.issues.some((i) => i.path[0] === field);

  const change = useMutation({
    mutationFn: (data: BranchInput) => save({ data }),
    onSuccess: (_, data) => {
      toast.success(
        data.mode === "paused" ? "توقف استقبال الطلبات." : `حالة الفرع: ${loadNames[data.mode]}.`,
      );
      close();
    },
    onError: (error) =>
      error.message === "branch_changed"
        ? toast.info("تم تغيير حالة الفرع من جهاز آخر. راجعها ثم اختر من جديد.")
        : saveFailed(),
    onSettled: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });

  const facts = [
    paused && row.pause_reason && ["السبب", row.pause_reason],
    row.branch_by && ["آخر تغيير", row.branch_by],
    row.branch_at && ["بدأ", atClock(row.branch_at)],
    branch.reopensAt && ["يعود الاستقبال", atClock(branch.reopensAt)],
    paused && branch.reopensAt && ["المتبقي", <Remaining key="left" until={branch.reopensAt} />],
    !paused && ["وقت التحضير للعميل", `${branch.prepareMinutes} دقيقة`],
  ].filter((fact): fact is [string, string] => Boolean(fact));

  return (
    <DetailPanel
      title="حالة الفرع"
      description="الطلبات الحالية لا تتأثر بأي تغيير هنا."
      close={close}
      dirty={mode === "paused"}
      onSubmit={() => {
        setAsked(true);
        if (valid) change.mutate(input);
      }}
      footer={(leave) => (
        <>
          <Button
            type="submit"
            size="lg"
            className="flex-1"
            variant={mode === "paused" ? "destructive" : "default"}
            loading={change.isPending}
            disabled={!paused && mode === branch.load}
          >
            {mode === "paused" ? "إيقاف الاستقبال" : paused ? "استئناف الاستقبال" : "تطبيق"}
          </Button>
          <Button type="button" size="lg" variant="ghost" onClick={leave}>
            إغلاق
          </Button>
        </>
      )}
    >
      <div className="rounded-lg bg-muted p-4">
        <p className="text-lg font-bold">{branchText(branch)}</p>
        <dl className="mt-2 space-y-1">
          {facts.map(([name, value]) => (
            <div key={name} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {branch.cause === "hours" && (
          <p className="mt-2 text-sm text-muted-foreground">
            يفتح الفرع ويغلق حسب أوقات العمل في الإعدادات.
          </p>
        )}
      </div>
      <Segments
        wrap
        showLabel
        label="الحالة الجديدة"
        value={mode}
        pick={setMode}
        options={[
          ...Object.entries(loadNames).map(([value, name]) => ({ value: value as Mode, name })),
          { value: "paused", name: "متوقف مؤقتًا" },
        ]}
      />
      {(mode === "busy" || mode === "very_busy") && (
        <p className="text-muted-foreground">
          يرى العميل أن التحضير يستغرق نحو {branchNow({ ...row, branch_load: mode }).prepareMinutes}{" "}
          دقيقة.
        </p>
      )}
      {mode === "paused" && (
        <>
          <Segments
            wrap
            showLabel
            label="مدة الإيقاف"
            value={length}
            pick={setLength}
            options={[
              { value: "15", name: "15 دقيقة" },
              { value: "30", name: "30 دقيقة" },
              { value: "60", name: "60 دقيقة" },
              { value: "custom", name: "مدة مخصصة" },
              { value: "manual", name: "حتى إعادة التشغيل يدويًا" },
            ]}
          />
          {length === "custom" && (
            <div className="space-y-2">
              <Label htmlFor="pause-minutes">المدة بالدقائق</Label>
              <Input
                id="pause-minutes"
                inputMode="numeric"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                aria-invalid={wrong("minutes")}
                aria-describedby="pause-minutes-error"
                className="w-32 tabular-nums"
              />
              <p
                id="pause-minutes-error"
                role="alert"
                className="text-sm font-semibold text-destructive empty:hidden"
              >
                {wrong("minutes") ? "اكتب مدة من 5 إلى 720 دقيقة." : ""}
              </p>
            </div>
          )}
          <Segments
            wrap
            showLabel
            label="السبب"
            value={reason}
            pick={setReason}
            options={[...PAUSE_REASONS, other].map((value) => ({ value, name: value }))}
          />
          {reason === other && (
            <div className="space-y-2">
              <Label htmlFor="pause-reason">اكتب السبب</Label>
              <Input
                id="pause-reason"
                value={typed}
                maxLength={100}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
          )}
          <p role="alert" className="text-sm font-semibold text-destructive empty:hidden">
            {wrong("reason") ? "اختر سبب الإيقاف أو اكتبه." : ""}
          </p>
        </>
      )}
    </DetailPanel>
  );
}
