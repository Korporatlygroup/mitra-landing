import type { ReactNode } from 'react';

export interface RTColumn {
  key: string;
  label: string;
  num?: boolean;
  /** The row's title cell: on phones it becomes the heading of the record card (its label is hidden). */
  primary?: boolean;
}

/**
 * A table on wide screens; on phones each row becomes a record card whose cells show their column label (nothing scrolls sideways).
 * Pass translated labels and rendered cells. Same markup contract as DataTable (`dtable`), with a primary cell for the card title.
 */
export default function ResponsiveTable({ caption, columns, rows, empty }: { caption: string; columns: RTColumn[]; rows: { id: string; cells: Record<string, ReactNode>; highlight?: boolean }[]; empty?: ReactNode }) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="dtable-wrap rtable">
      <table className="dtable">
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.num ? 'num' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.highlight ? 'hl' : undefined}>
              {columns.map((c) => (
                <td key={c.key} data-label={c.primary ? undefined : c.label} data-primary={c.primary ? 'true' : undefined} className={c.num ? 'num' : undefined}>
                  {r.cells[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
