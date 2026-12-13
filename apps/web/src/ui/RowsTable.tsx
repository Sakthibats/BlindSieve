import type { Row } from "../extract/types";

function formatAmount(row: Row): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: row.currency }).format(
    row.amountMinor / 100,
  );
}

export function RowsTable({ rows }: { rows: Row[] }) {
  return (
    <table className="rows">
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
