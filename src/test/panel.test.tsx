import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity, useState } from "react";
import { expect, test } from "vitest";
import { DetailPanel } from "@/components/panel";

function Page({ shown = true }: { shown?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Activity mode={shown ? "visible" : "hidden"}>
      <button onClick={() => setOpen(true)}>تعديل</button>
      {open && (
        <DetailPanel
          title="صنف"
          description="وصف"
          close={() => setOpen(false)}
          onSubmit={() => {}}
          footer={() => null}
        >
          <input aria-label="السعر" />
        </DetailPanel>
      )}
    </Activity>
  );
}

const edit = () => {
  const button = screen.getByText("تعديل");
  button.focus();
  fireEvent.click(button);
  return button;
};

test("an edited form asks before it closes", async () => {
  render(<Page />);
  edit();
  fireEvent.input(screen.getByLabelText("السعر"), { target: { value: "12" } });
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  expect(screen.getByLabelText("السعر")).toHaveValue("12");
});

test("closing gives the keyboard back to the button that opened the form", async () => {
  render(<Page />);
  const button = edit();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(button).toHaveFocus());
});

test("a form does not stay on the screen when its page is hidden", () => {
  const { rerender } = render(<Page />);
  edit();
  rerender(<Page shown={false} />);
  expect(screen.getByLabelText("السعر")).not.toBeVisible();
  rerender(<Page />);
  expect(screen.getByLabelText("السعر")).toBeVisible();
});
