import * as React from "react"
import { Columns3, RotateCcw } from "lucide-react"

import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  EMPTY_PREFS,
  isColumnVisible,
  loadTablePrefs,
  saveTablePrefs,
  setColumnWidth,
  tablePrefsCss,
  tablePrefsKey,
  toggleColumn,
  type TableColumn,
  type TablePrefs,
} from "@/lib/tablePrefs"

/**
 * Every list table can size its columns (drag a header edge, double-click it to fit the content
 * again) and choose its columns (the icon at the end of the header: tick the columns to show,
 * including extra ones a page offers hidden by default with <TableHead defaultHidden>).
 * The choice is saved in the browser per page and table, so it is the same after a refresh.
 * Pass columnControls={false} for small fixed tables (print layouts, grids).
 */
interface TableControls {
  enabled: boolean
  columns: Array<TableColumn & { named: boolean }>
  prefs: TablePrefs
  update: (next: TablePrefs) => void
  preview: (next: TablePrefs) => void
  reset: () => void
}

const TableControlsContext = React.createContext<TableControls | null>(null)
const InHeaderContext = React.createContext(false)

/** Header labels of a table, read from its last header row (the column picker is not a column). */
function readColumns(table: HTMLTableElement | null): Array<TableColumn & { named: boolean }> {
  const row = table?.tHead?.rows[table.tHead.rows.length - 1]
  if (!row) return []
  const seen = new Map<string, number>()
  return Array.from(row.cells)
    .filter((c) => !c.hasAttribute("data-col-picker"))
    .map((cell, i) => {
      const text = (cell.getAttribute("data-col-label") ?? cell.textContent ?? "").replace(/\s+/g, " ").trim()
      const base = text || `Column ${i + 1}`
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      return { label: n > 1 ? `${base} (${n})` : base, defaultHidden: cell.getAttribute("data-default-hidden") === "true", named: !!text }
    })
}

function Table({
  className,
  persistKey,
  columnControls = true,
  ...props
}: React.ComponentProps<"table"> & { persistKey?: string; columnControls?: boolean }) {
  const tableRef = React.useRef<HTMLTableElement>(null)
  const tableId = React.useId()
  const [columns, setColumns] = React.useState<Array<TableColumn & { named: boolean }>>([])
  const [prefs, setPrefs] = React.useState<TablePrefs>(EMPTY_PREFS)
  const keyRef = React.useRef<string | null>(null)

  // After every render: the header may have changed (columns added by permission, data loaded).
  React.useLayoutEffect(() => {
    if (!columnControls) return
    const next = readColumns(tableRef.current)
    const same = next.length === columns.length && next.every((c, i) => c.label === columns[i].label && c.defaultHidden === columns[i].defaultHidden)
    if (!same) setColumns(next)
    const key = tablePrefsKey(typeof window !== "undefined" ? window.location.pathname : "", next, persistKey)
    if (key !== keyRef.current) {
      keyRef.current = key
      setPrefs(loadTablePrefs(key))
    }
  })

  const controls = React.useMemo<TableControls>(() => ({
    enabled: columnControls,
    columns,
    prefs,
    preview: setPrefs,
    update: (next) => {
      setPrefs(next)
      if (keyRef.current) saveTablePrefs(keyRef.current, next)
    },
    reset: () => {
      setPrefs(EMPTY_PREFS)
      if (keyRef.current) saveTablePrefs(keyRef.current, EMPTY_PREFS)
    },
  }), [columnControls, columns, prefs])

  const css = columnControls ? tablePrefsCss(tableId, columns, prefs) : ""

  return (
    <TableControlsContext.Provider value={controls}>
      <div
        data-slot="table-container"
        data-table-id={tableId}
        className="relative w-full overflow-x-auto"
      >
        {css && <style>{css}</style>}
        <table
          ref={tableRef}
          data-slot="table"
          className={cn("w-full caption-bottom text-sm", className)}
          {...props}
        />
      </div>
    </TableControlsContext.Provider>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <InHeaderContext.Provider value={true}>
      <thead
        data-slot="table-header"
        className={cn("[&_tr]:border-b", className)}
        {...props}
      />
    </InHeaderContext.Provider>
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <InHeaderContext.Provider value={false}>
      <tbody
        data-slot="table-body"
        className={cn("[&_tr:last-child]:border-0", className)}
        {...props}
      />
    </InHeaderContext.Provider>
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <InHeaderContext.Provider value={false}>
      <tfoot
        data-slot="table-footer"
        className={cn(
          "bg-muted/50 border-t font-medium [&>tr]:last:border-b-0",
          className
        )}
        {...props}
      />
    </InHeaderContext.Provider>
  )
}

/** The icon at the end of the header: tick the columns to show. */
function ColumnPicker({ controls }: { controls: TableControls }) {
  const named = controls.columns.filter((c) => c.named)
  return (
    <th data-col-picker="" className="w-8 px-1 text-right align-middle print:hidden">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Choose columns"
            aria-label="Choose columns"
          >
            <Columns3 className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-60 p-2">
          <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">Columns</p>
          <div className="max-h-72 overflow-y-auto">
            {named.map((column) => {
              const visible = isColumnVisible(column, controls.prefs)
              return (
                <label key={column.label} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={visible}
                    onChange={(e) => controls.update(toggleColumn(column, controls.prefs, e.target.checked))}
                  />
                  <span className="truncate">{column.label}</span>
                  {column.defaultHidden && <span className="ml-auto text-[10px] text-muted-foreground">extra</span>}
                </label>
              )
            })}
          </div>
          <button
            type="button"
            className="mt-1 flex w-full items-center gap-2 rounded px-1 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => controls.reset()}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset columns and widths
          </button>
        </PopoverContent>
      </Popover>
    </th>
  )
}

function TableRow({ className, children, ...props }: React.ComponentProps<"tr">) {
  const controls = React.useContext(TableControlsContext)
  const inHeader = React.useContext(InHeaderContext)
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors",
        className
      )}
      {...props}
    >
      {children}
      {inHeader && controls?.enabled && <ColumnPicker controls={controls} />}
    </tr>
  )
}

/** Drag the right edge of a header to size the column; double-click it to fit the content again. */
function ColumnResizer() {
  const controls = React.useContext(TableControlsContext)
  if (!controls?.enabled) return null
  const labelOf = (th: HTMLTableCellElement) => {
    const row = th.parentElement as HTMLTableRowElement
    const index = Array.from(row.cells).filter((c) => !c.hasAttribute("data-col-picker")).indexOf(th)
    return controls.columns[index]?.label ?? null
  }
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize column"
      title="Drag to resize, double-click to fit the content"
      data-col-resizer=""
      className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize select-none touch-none hover:bg-primary/40 print:hidden"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        const label = labelOf(e.currentTarget.parentElement as HTMLTableCellElement)
        if (label) controls.update(setColumnWidth(controls.prefs, label, null))
      }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const handle = e.currentTarget
        const th = handle.parentElement as HTMLTableCellElement
        const label = labelOf(th)
        if (!label) return
        const startX = e.clientX
        const startWidth = th.getBoundingClientRect().width
        let prefs = controls.prefs
        try { handle.setPointerCapture(e.pointerId) } catch { /* not supported */ }
        const move = (ev: PointerEvent) => {
          prefs = setColumnWidth(controls.prefs, label, startWidth + ev.clientX - startX)
          controls.preview(prefs)
        }
        const up = () => {
          handle.removeEventListener("pointermove", move)
          handle.removeEventListener("pointerup", up)
          handle.removeEventListener("pointercancel", up)
          controls.update(prefs)
        }
        handle.addEventListener("pointermove", move)
        handle.addEventListener("pointerup", up)
        handle.addEventListener("pointercancel", up)
      }}
    />
  )
}

function TableHead({
  className,
  children,
  defaultHidden,
  columnLabel,
  ...props
}: React.ComponentProps<"th"> & {
  /** An extra column: hidden until the user adds it from the column list. */
  defaultHidden?: boolean
  /** The column's name in the column list when the header shows no text (an icon, a checkbox). */
  columnLabel?: string
}) {
  const inHeader = React.useContext(InHeaderContext)
  return (
    <th
      data-slot="table-head"
      data-default-hidden={defaultHidden ? "true" : undefined}
      data-col-label={columnLabel}
      className={cn(
        "text-foreground relative h-9 px-2 text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    >
      {children}
      {inHeader && <ColumnResizer />}
    </th>
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("text-muted-foreground mt-4 text-sm", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
