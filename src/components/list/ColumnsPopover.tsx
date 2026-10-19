import { useState } from 'react'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, SlidersHorizontal } from 'lucide-react'

export interface ColumnsPopoverColumn {
  id: string
  label: string
  essential: boolean
}

export interface ColumnsPopoverProps {
  columns: ColumnsPopoverColumn[]
  columnOrder: string[]
  hiddenColumns: string[]
  onChange(next: { columnOrder: string[]; hiddenColumns: string[] }): void
  onReset(): void
}

function SortableRow({ column, hidden, onToggle }: {
  column: ColumnsPopoverColumn
  hidden: boolean
  onToggle: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: column.id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-2 px-3 py-2"
    >
      {!column.essential && (
        <button type="button" {...attributes} {...listeners} className="cursor-grab touch-none">
          <GripVertical size={14} className="opacity-50" />
        </button>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={column.essential || !hidden}
          disabled={column.essential}
          onChange={onToggle}
        />
        {column.label}
      </label>
    </div>
  )
}

/** "Colunas" button + popover: show/hide/reorder (PP-468). Lives inside `DataTable`'s own toolbar row — not `ListToolbar` — since 4 of the 8 lists render no `ListToolbar` at all. */
export function ColumnsPopover({
  columns,
  columnOrder,
  hiddenColumns,
  onChange,
  onReset,
}: ColumnsPopoverProps) {
  const [open, setOpen] = useState(false)
  const sensors = useSensors(useSensor(PointerSensor))
  const byId = new Map(columns.map((c) => [c.id, c]))
  const ordered = columnOrder.map((id) => byId.get(id)).filter((c): c is ColumnsPopoverColumn => Boolean(c))

  const toggle = (id: string) => {
    const next = hiddenColumns.includes(id)
      ? hiddenColumns.filter((h) => h !== id)
      : [...hiddenColumns, id]
    onChange({ columnOrder, hiddenColumns: next })
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = columnOrder.indexOf(String(active.id))
    const newIndex = columnOrder.indexOf(String(over.id))
    if (oldIndex === -1 || newIndex === -1) return
    onChange({ columnOrder: arrayMove(columnOrder, oldIndex, newIndex), hiddenColumns })
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-bold text-text-muted hover:text-text-base"
      >
        <SlidersHorizontal size={13} /> Colunas
      </button>
      {open && (
        <div className="absolute right-0 z-10 mt-2 w-64 rounded-2xl border border-border bg-card shadow-lg">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={columnOrder} strategy={verticalListSortingStrategy}>
              {ordered.map((column) => (
                <SortableRow
                  key={column.id}
                  column={column}
                  hidden={hiddenColumns.includes(column.id)}
                  onToggle={() => toggle(column.id)}
                />
              ))}
            </SortableContext>
          </DndContext>
          <div className="border-t border-border p-2">
            <button
              type="button"
              onClick={onReset}
              className="w-full rounded-lg py-1.5 text-xs font-bold text-primary hover:bg-primary/5"
            >
              Restaurar padrão
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
