import type { Row } from "../extract/types";

export function formatMinor(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amountMinor / 100);
}

function formatAmount(row: Row): string {
  return formatMinor(row.amountMinor, row.currency);
}

export function RowsTable({ rows }: { rows: Row[] }) {
  return (
    <table className="rows ledger">
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Description</th>
          <th scope="col" className="amount">
            Amount
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            <td className="date">{row.date}</td>
            <td>{row.description}</td>
            <td className={row.amountMinor < 0 ? "amount credit" : "amount"}>{formatAmount(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
