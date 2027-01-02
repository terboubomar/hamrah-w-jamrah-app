import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { SettingsRow, SURFACE } from "@/components/panel";
import { AlertSettings, type AlertChoices } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveFailed, useUnsavedWarning } from "@/hooks/use-panel";
import { updateOperationsFn } from "@/lib/admin.functions";
import { operationsInput, type Operations, type Stage } from "@/lib/operations";
import { latinDigits } from "@/lib/orders";

const stages: { stage: Stage; name: string; detail: string; unit: number }[] = [
  { stage: "accept", name: "وقت قبول الطلب", detail: "بالثواني، من وصول الطلب للفرع.", unit: 1 },
  {
    stage: "prepare",
    name: "وقت التحضير المتوقع",
    detail: "بالدقائق، من القبول حتى يجهز.",
    unit: 60,
  },
  {
    stage: "collect",
    name: "وقت انتظار العميل",
    detail: "بالدقائق، من جاهزية الطلب حتى يستلمه.",
    unit: 60,
  },
  {
    stage: "handover",
    name: "وقت انتظار المندوب",
    detail: "بالدقائق، من جاهزية الطلب حتى يُسلَّم له.",
    unit: 60,
  },
];
const limitNames = ["الهدف", "حد التأخير", "الحد الحرج"];

type Form = Record<Stage, string[]> & Record<"busy" | "veryBusy" | "pause", string>;
const toForm = (ops: Operations) =>
  ({
    ...Object.fromEntries(
      stages.map(({ stage, unit }) => [stage, ops[stage].map((s) => String(s / unit))]),
    ),
    busy: String(ops.busy),
    veryBusy: String(ops.veryBusy),
    pause: String(ops.pause),
  }) as Form;
/** An empty box is not zero. */
const number = (typed: string) => (typed.trim() ? Number(latinDigits(typed.trim())) : NaN);

/** Shared by every device. Needs database/operations.sql. */
export function OperationsSettings({ saved }: { saved: Operations }) {
  const client = useQueryClient();
  const update = useServerFn(updateOperationsFn);
  const [form, setForm] = useState(() => toForm(saved));
  const [hours, setHours] = useState(saved.hours);
  const set = (next: Partial<Form>) => setForm({ ...form, ...next });

  const typed = {
    ...Object.fromEntries(
      stages.map(({ stage, unit }) => [stage, form[stage].map((t) => number(t) * unit)]),
    ),
    busy: number(form.busy),
    veryBusy: number(form.veryBusy),
    pause: number(form.pause),
    hours,
  };
  const read = operationsInput.safeParse(typed);
  const bad = new Set(read.error?.issues.map((i) => String(i.path[0] ?? "busy")));
  const changed = JSON.stringify(typed) !== JSON.stringify({ ...saved });
  useUnsavedWarning(changed, "إعدادات التشغيل");
  const save = useMutation({
    mutationFn: (data: Operations) => update({ data }),
    onSuccess: () => toast.success("حُفظت الإعدادات."),
    onError: () => saveFailed(),
    onSettled: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });
  const error = (field: string, text: string) => (
    <p
      id={`${field}-error`}
      role="alert"
      className="w-full text-sm font-semibold text-destructive empty:hidden"
    >
      {bad.has(field) ? text : ""}
    </p>
  );
  const box = (id: string, value: string, field: string, change: (value: string) => void) => (
    <Input
      id={id}
      inputMode="decimal"
      value={value}
      onChange={(event) => change(event.target.value)}
      aria-invalid={bad.has(field)}
      aria-describedby={`${field}-error`}
      className="w-20 tabular-nums"
    />
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (read.success) save.mutate(read.data);
      }}
      className={`max-w-2xl ${SURFACE}`}
    >
      <div className="border-b px-5 py-4">
        <h2 className="text-xl font-bold">إعدادات التشغيل</h2>
        <p className="text-muted-foreground">تسري على كل الأجهزة.</p>
      </div>
      {stages.map(({ stage, name, detail }) => (
        <SettingsRow key={stage} id={`${stage}-0`} name={name} detail={detail}>
          <div className="flex gap-3">
            {limitNames.map((limit, i) => (
              <label key={limit} htmlFor={`${stage}-${i}`} className="space-y-1 text-sm">
                <span className="block text-muted-foreground">{limit}</span>
                {box(`${stage}-${i}`, form[stage][i]!, stage, (value) =>
                  set({ [stage]: form[stage].map((t, at) => (at === i ? value : t)) }),
                )}
              </label>
            ))}
          </div>
          {error(
            stage,
            stage === "accept"
              ? "اكتب أرقامًا صحيحة تزيد من الهدف إلى الحد الحرج، وأقلها 5 ثوانٍ."
              : "اكتب أرقامًا تزيد من الهدف إلى الحد الحرج، وأعلاها 120 دقيقة.",
          )}
        </SettingsRow>
      ))}
      <SettingsRow
        id="busy"
        name="زيادة وقت التحضير"
        detail="دقائق تُضاف على الوقت المتوقع عند الزحام."
      >
        <div className="flex gap-3">
          <label htmlFor="busy" className="space-y-1 text-sm">
            <span className="block text-muted-foreground">مزدحم</span>
            {box("busy", form.busy, "busy", (busy) => set({ busy }))}
          </label>
          <label htmlFor="veryBusy" className="space-y-1 text-sm">
            <span className="block text-muted-foreground">مزدحم جدًا</span>
            {box("veryBusy", form.veryBusy, "busy", (veryBusy) => set({ veryBusy }))}
          </label>
        </div>
        {error("busy", "اكتب من 0 إلى 120 دقيقة، ولا تجعل «مزدحم» أكثر من «مزدحم جدًا».")}
        {error("veryBusy", "اكتب من 0 إلى 120 دقيقة.")}
      </SettingsRow>
      <SettingsRow
        id="pause"
        name="مدة الإيقاف المؤقت"
        detail="المدة التي تظهر أولًا عند إيقاف الطلبات، بالدقائق."
      >
        {box("pause", form.pause, "pause", (pause) => set({ pause }))}
        {error("pause", "اكتب من 5 إلى 720 دقيقة.")}
      </SettingsRow>
      <SettingsRow
        id="hours"
        name="أوقات العمل"
        detail="عند تفعيلها لا يستقبل التطبيق طلبات خارج هذه الأوقات."
      >
        <label className="flex min-h-11 cursor-pointer items-center">
          <Switch
            id="hours"
            dir="ltr"
            checked={hours !== null}
            onCheckedChange={(on) => setHours(on ? { opens: "18:00", closes: "03:00" } : null)}
          />
        </label>
        {hours && (
          <div className="flex w-full gap-3">
            {(["opens", "closes"] as const).map((end) => (
              <label key={end} className="space-y-1 text-sm">
                <span className="block text-muted-foreground">
                  {end === "opens" ? "يفتح" : "يغلق"}
                </span>
                <Input
                  type="time"
                  dir="ltr"
                  required
                  value={hours[end]}
                  onChange={(event) => setHours({ ...hours, [end]: event.target.value })}
                  aria-invalid={bad.has("hours")}
                  aria-describedby="hours-error"
                  className="w-36 tabular-nums"
                />
              </label>
            ))}
          </div>
        )}
        {error("hours", "اختر وقتين مختلفين.")}
      </SettingsRow>
      <div className="flex flex-wrap items-center justify-end gap-4 px-5 py-4">
        {changed && <p className="text-muted-foreground">لديك تغييرات لم تُحفظ.</p>}
        <Button
          type="submit"
          className="min-w-28"
          disabled={!read.success || !changed}
          loading={save.isPending}
        >
          حفظ
        </Button>
      </div>
    </form>
  );
}

export const DeviceAlerts = (alerts: AlertChoices) => (
  <section aria-label="إعدادات التنبيهات" className={`max-w-2xl ${SURFACE}`}>
    <div className="border-b px-5 py-4">
      <h2 className="text-xl font-bold">إعدادات التنبيهات</h2>
      <p className="text-muted-foreground">
        على هذا الجهاز فقط. تنبيه الطلب الجديد والمبلغ الذي لم يُعَد لا يتوقفان.
      </p>
    </div>
    <div className="px-5 py-2">
      <AlertSettings {...alerts} />
    </div>
  </section>
);
