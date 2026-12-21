import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

function People({ controls = true }: { controls?: boolean }) {
  return (
    <Table persistKey="people" columnControls={controls}>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead defaultHidden>Email</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow><TableCell>Abebe</TableCell><TableCell>a@example.com</TableCell><TableCell>Present</TableCell></TableRow>
      </TableBody>
    </Table>
  );
}

const css = (container: HTMLElement) => container.querySelector("style")?.textContent ?? "";

describe("list tables: column widths and columns", () => {
  beforeEach(() => window.localStorage.clear());

  it("hides extra columns until added from the column list, and remembers the choice", () => {
    const { container, unmount } = render(<People />);
    expect(css(container)).toContain(":nth-child(2):not([colspan]){display:none}");
    fireEvent.click(screen.getByRole("button", { name: "Choose columns" }));
    expect(screen.getByText("extra")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Email/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Status/ }));
    expect(css(container)).not.toContain(":nth-child(2):not([colspan]){display:none}");
    expect(css(container)).toContain(":nth-child(3):not([colspan]){display:none}");
    unmount();
    const again = render(<People />);
    expect(css(again.container)).toContain(":nth-child(3):not([colspan]){display:none}");
    expect(JSON.parse(window.localStorage.getItem("table-prefs:v1:people")!)).toEqual({ widths: {}, hidden: ["Status"], shown: ["Email"] });
  });

  it("has a resize handle on each header, and none of it when turned off", () => {
    const { unmount } = render(<People />);
    expect(screen.getAllByRole("separator", { name: "Resize column" })).toHaveLength(2); // the hidden extra column (Email) shows none
    unmount();
    render(<People controls={false} />);
    expect(screen.queryByRole("button", { name: "Choose columns" })).toBeNull();
    expect(screen.queryAllByRole("separator")).toHaveLength(0);
  });

  it("double-clicking a resize handle fits the column to its content again", () => {
    window.localStorage.setItem("table-prefs:v1:people", JSON.stringify({ widths: { Name: 300 }, hidden: [], shown: [] }));
    const { container } = render(<People />);
    expect(css(container)).toContain("width:300px");
    fireEvent.doubleClick(screen.getAllByRole("separator")[0]);
    expect(css(container)).not.toContain("width:300px");
  });
});
