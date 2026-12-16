import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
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

function SortableRow({
  column,
  hidden,
  onToggle,
}: {
  column: ColumnsPopoverColumn
  hidden: boolean
  onToggle: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: column.id,
  })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-2 px-3 py-2"
    >
      {!column.essential && (
        <button
          type="button"
          aria-label={`Reordenar ${column.label}`}
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none"
        >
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

/**
 * "Colunas" button + popover: show/hide/reorder (PP-468). Lives inside
 * `DataTable`'s own toolbar row — not `ListToolbar` — since 4 of the lists
 * render no `ListToolbar` at all.
 *
 * The panel is Headless UI's `PopoverPanel` with `anchor`: portaled and
 * positioned by floating-ui, so `DataTable`'s `overflow-hidden` (rounded
 * corners) never clips it on a short/empty table, and it gets
 * outside-click/Escape to close for free.
 */
export function ColumnsPopover({
  columns,
  columnOrder,
  hiddenColumns,
  onChange,
  onReset,
}: ColumnsPopoverProps) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const byId = new Map(columns.map((c) => [c.id, c]))
  const ordered = columnOrder
    .map((id) => byId.get(id))
    .filter((c): c is ColumnsPopoverColumn => Boolean(c))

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
    <Popover>
      <PopoverButton className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-text-muted hover:text-text-base">
        <SlidersHorizontal size={13} /> Colunas
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: 'bottom end', gap: 8, padding: 8 }}
        className="z-50 w-64 overflow-y-auto rounded-2xl border border-border bg-card shadow-lg"
      >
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
      </PopoverPanel>
    </Popover>
  )
}
