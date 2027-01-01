import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ConfirmationDialog, DataTable, DetailPanel, Status } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { riyadh, roleNames, ROLES, type Role } from "@/lib/admin";
import {
  addEmployeeFn,
  employeesFn,
  removeEmployeeFn,
  updateEmployeeFn,
} from "@/lib/admin.functions";

const access: Record<Role, string> = {
  admin: "كل الصفحات: المبيعات والأسعار والعملاء والموظفون والإعدادات.",
  cashier: "يقبل الطلبات ويرفضها، ويوقف الأصناف التي نفدت، ويفتح استقبال الطلبات ويوقفه.",
  agent: "ينشئ طلبات الهاتف ويتابعها ويبحث في السجل، ولا يقبل الطلبات ولا يرفضها.",
};

type Employee = Awaited<ReturnType<typeof employeesFn>>["employees"][number];

export function EmployeesTab({
  adding,
  setAdding,
}: {
  adding: boolean;
  setAdding: (adding: boolean) => void;
}) {
  const load = useServerFn(employeesFn);
  const list = useQuery({ queryKey: ["employees"], queryFn: () => load() });
  const [editing, setEditing] = useState<Employee | null>(null);
  if (!list.data) return <Status error={list.error} retry={() => void list.refetch()} />;
  const { me, employees } = list.data;
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">لكل موظف حسابه، وصلاحيته تحدد ما يراه.</p>
      <DataTable
        label="الموظفون"
        rows={employees}
        rowKey={(e) => e.id}
        columns={[
          {
            name: "الموظف",
            cell: (e) => (
              <h2 className="text-lg font-bold">
                {e.name || "بدون اسم"}
                {e.id === me && <span className="text-muted-foreground"> (أنت)</span>}
              </h2>
            ),
          },
          {
            name: "البريد",
            cell: (e) => <bdi className="break-all">{e.email}</bdi>,
            className: "text-muted-foreground @max-3xl:order-2 @max-3xl:w-full",
          },
          {
            name: "الصلاحية",
            cell: (e) => (e.role ? roleNames[e.role] : "بلا صلاحية"),
            className: "font-semibold",
          },
          {
            name: "آخر دخول",
            cell: (e) =>
              e.lastSignIn
                ? riyadh(e.lastSignIn, { day: "numeric", month: "long" })
                : "لم يسجل الدخول بعد",
            labelled: true,
            className: "text-muted-foreground @max-3xl:order-3 @max-3xl:w-full",
          },
          {
            name: "تعديل",
            cell: (e) => (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`تعديل ${e.name || e.email}`}
                onClick={() => setEditing(e)}
              >
                <Pencil aria-hidden />
              </Button>
            ),
            className: "@max-3xl:order-1 @max-3xl:ms-auto @3xl:w-20",
          },
        ]}
      />
      {(adding || editing) && (
        <EmployeeForm
          employee={editing}
          self={editing?.id === me}
          close={() => {
            setEditing(null);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

const problems = {
  email_used: "هذا البريد مستخدم في حساب آخر. اكتب بريدًا غيره.",
  weak_password: "كلمة المرور سهلة التخمين. اختر كلمة أقوى.",
};

function EmployeeForm({
  employee,
  self,
  close,
}: {
  employee: Employee | null;
  self: boolean;
  close: () => void;
}) {
  const client = useQueryClient();
  const add = useServerFn(addEmployeeFn);
  const update = useServerFn(updateEmployeeFn);
  const remove = useServerFn(removeEmployeeFn);
  const [role, setRole] = useState<Role>(employee?.role ?? "cashier");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const done = (message: string) => {
    toast.success(message);
    void client.invalidateQueries({ queryKey: ["employees"] });
    close();
  };
  const save = useMutation({
    mutationFn: (form: { name: string; email: string; password: string }) =>
      employee
        ? update({
            data: {
              id: employee.id,
              name: form.name,
              role,
              ...(form.password ? { password: form.password } : {}),
            },
          })
        : add({ data: { ...form, role } }),
    onSuccess: (result, form) =>
      result.ok
        ? done(employee ? `حُفظ حساب ${form.name}.` : `أُضيف ${form.name}. يمكنه الدخول الآن.`)
        : setError(problems[result.reason]),
    onError: () => setError("لم يُحفظ التغيير. حاول مرة أخرى."),
  });
  const drop = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => done("حُذف الحساب."),
    onError: () => setError("لم يُحذف الحساب. حاول مرة أخرى."),
  });
  const busy = save.isPending || drop.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    const form = new FormData(event.currentTarget);
    setError("");
    save.mutate({
      name: String(form.get("name")).trim(),
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password")),
    });
  }

  return (
    <>
      <DetailPanel
        title={employee ? employee.name || "بدون اسم" : "إضافة موظف"}
        description={
          employee ? <bdi>{employee.email}</bdi> : "سلّم الموظف بريده وكلمة مروره بنفسك."
        }
        close={close}
        onSubmit={submit}
        dirty={role !== (employee?.role ?? "cashier")}
        footer={(leave) => (
          <>
            <Button type="submit" disabled={busy} loading={save.isPending} className="flex-1">
              {employee ? "حفظ" : "إضافة"}
            </Button>
            <Button type="button" variant="ghost" onClick={leave}>
              إلغاء
            </Button>
            {employee && !self && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={busy}
                loading={drop.isPending}
                onClick={() => setRemoving(true)}
              >
                حذف الحساب
              </Button>
            )}
          </>
        )}
      >
        <div className="space-y-2">
          <Label htmlFor="name">الاسم</Label>
          <Input
            id="name"
            name="name"
            defaultValue={employee?.name}
            required
            minLength={2}
            maxLength={60}
            autoComplete="off"
          />
        </div>
        {!employee && (
          <div className="space-y-2">
            <Label htmlFor="email">البريد الإلكتروني</Label>
            <Input id="email" name="email" type="email" dir="ltr" required autoComplete="off" />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="password">{employee ? "كلمة مرور جديدة" : "كلمة المرور"}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            dir="ltr"
            required={!employee}
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            aria-describedby="password-hint"
          />
          <p id="password-hint" className="text-sm text-muted-foreground">
            8 أحرف على الأقل.{employee && " اتركها فارغة إن لم ترد تغييرها."}
          </p>
        </div>
        <fieldset>
          <legend id="role" className="mb-2 text-sm font-medium">
            الصلاحية
          </legend>
          {self ? (
            <p className="text-muted-foreground">مدير. لا يمكنك تغيير صلاحيتك بنفسك.</p>
          ) : (
            <RadioGroup
              dir="rtl"
              aria-labelledby="role"
              value={role}
              onValueChange={(value) => setRole(value as Role)}
              className="gap-0 divide-y rounded-lg border"
            >
              {ROLES.map((value) => (
                <label key={value} className="flex cursor-pointer items-start gap-3 p-3">
                  <RadioGroupItem
                    value={value}
                    aria-label={roleNames[value]}
                    aria-describedby={`role-${value}`}
                    className="mt-1"
                  />
                  <span>
                    <span className="block font-bold">{roleNames[value]}</span>
                    <span id={`role-${value}`} className="text-sm text-muted-foreground">
                      {access[value]}
                    </span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="font-semibold text-destructive">
            {error}
          </p>
        )}
      </DetailPanel>
      {employee && (
        <ConfirmationDialog
          open={removing}
          setOpen={setRemoving}
          title={`حذف حساب ${employee.name || employee.email}؟`}
          description="يتوقف دخوله فورًا، ولا يمكن التراجع. الطلبات لا تتأثر."
          confirm="حذف الحساب"
          onConfirm={() => drop.mutate(employee.id)}
          cancel="إبقاء الحساب"
        />
      )}
    </>
  );
}
