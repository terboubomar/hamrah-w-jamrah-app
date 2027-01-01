import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Status } from "@/components/admin";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { riyadh, ROLES, type Role } from "@/lib/admin";
import {
  addEmployeeFn,
  employeesFn,
  removeEmployeeFn,
  updateEmployeeFn,
} from "@/lib/admin.functions";

const roles: Record<Role, { name: string; access: string }> = {
  admin: { name: "مدير", access: "كل الصفحات: المبيعات والأسعار والعملاء والموظفون والإعدادات." },
  cashier: {
    name: "كاشير",
    access: "يقبل الطلبات ويرفضها، ويوقف الأصناف التي نفدت، ويفتح استقبال الطلبات ويوقفه.",
  },
  agent: {
    name: "مركز الاتصال",
    access: "ينشئ طلبات الهاتف ويتابعها ويبحث في السجل، ولا يقبل الطلبات ولا يرفضها.",
  },
};

type Employee = Awaited<ReturnType<typeof employeesFn>>["employees"][number];

export function EmployeesTab() {
  const load = useServerFn(employeesFn);
  const list = useQuery({ queryKey: ["employees"], queryFn: () => load() });
  const [open, setOpen] = useState<Employee | "new" | null>(null);
  if (!list.data) return <Status error={list.error} retry={() => void list.refetch()} />;
  const { me, employees } = list.data;
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">لكل موظف حسابه، وصلاحيته تحدد ما يراه.</p>
        <Button className="h-11" onClick={() => setOpen("new")}>
          <Plus aria-hidden className="size-5" />
          إضافة موظف
        </Button>
      </div>
      <ul className="divide-y rounded-xl bg-card">
        {employees.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-5">
              <div className="min-w-0 flex-1">
                <h3 className="font-bold">
                  {e.name || "بدون اسم"}
                  {e.id === me && <span className="text-muted-foreground"> (أنت)</span>}
                </h3>
                <p dir="ltr" className="truncate text-right text-muted-foreground">
                  {e.email}
                </p>
              </div>
              <p className="font-semibold sm:w-28">{e.role ? roles[e.role].name : "بلا صلاحية"}</p>
              <p className="text-muted-foreground sm:w-44">
                {e.lastSignIn
                  ? `آخر دخول ${riyadh(e.lastSignIn, { day: "numeric", month: "long" })}`
                  : "لم يسجل الدخول بعد"}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 shrink-0"
              aria-label={`تعديل ${e.name || e.email}`}
              onClick={() => setOpen(e)}
            >
              <Pencil aria-hidden className="size-5" />
            </Button>
          </li>
        ))}
      </ul>
      {open && (
        <EmployeeForm
          employee={open === "new" ? null : open}
          self={open !== "new" && open.id === me}
          close={() => setOpen(null)}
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
    event.preventDefault();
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
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent
          dir="rtl"
          className="max-h-dvh overflow-y-auto bg-card [&>button]:left-4 [&>button]:right-auto"
        >
          <form onSubmit={submit} className="space-y-5">
            <DialogHeader className="pe-8 sm:text-start">
              <DialogTitle>{employee ? employee.name || "بدون اسم" : "إضافة موظف"}</DialogTitle>
              <DialogDescription>
                {employee ? <bdi>{employee.email}</bdi> : "سلّم الموظف بريده وكلمة مروره بنفسك."}
              </DialogDescription>
            </DialogHeader>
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
                className="h-11"
              />
            </div>
            {!employee && (
              <div className="space-y-2">
                <Label htmlFor="email">البريد الإلكتروني</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  dir="ltr"
                  required
                  autoComplete="off"
                  className="h-11"
                />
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
                className="h-11"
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
                        aria-label={roles[value].name}
                        aria-describedby={`role-${value}`}
                        className="mt-1"
                      />
                      <span>
                        <span className="block font-bold">{roles[value].name}</span>
                        <span id={`role-${value}`} className="text-sm text-muted-foreground">
                          {roles[value].access}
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
            <DialogFooter className="gap-2">
              {employee && !self && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 text-destructive hover:text-destructive sm:me-auto"
                  disabled={busy}
                  onClick={() => setRemoving(true)}
                >
                  حذف الحساب
                </Button>
              )}
              <Button type="button" variant="ghost" className="h-11" onClick={close}>
                إلغاء
              </Button>
              <Button type="submit" className="h-11" disabled={busy}>
                {save.isPending ? "جارٍ الحفظ" : employee ? "حفظ" : "إضافة"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {employee && (
        <AlertDialog open={removing} onOpenChange={setRemoving}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader className="sm:text-start">
              <AlertDialogTitle>حذف حساب {employee.name || employee.email}؟</AlertDialogTitle>
              <AlertDialogDescription>
                يتوقف دخوله فورًا، ولا يمكن التراجع. الطلبات لا تتأثر.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2">
              <AlertDialogCancel className="h-11">إبقاء الحساب</AlertDialogCancel>
              <Button
                variant="destructive"
                className="h-11"
                disabled={busy}
                onClick={() => {
                  setRemoving(false);
                  drop.mutate(employee.id);
                }}
              >
                حذف الحساب
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
