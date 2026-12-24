/**
 * Rows pasted from a spreadsheet or a CSV file, as cells.
 *
 * A spreadsheet copies with tabs between cells; a CSV file has commas or,
 * where the comma is the decimal mark, semicolons. The separator is the
 * first of those the first row holds. A cell in double quotes may hold the
 * separator and a doubled quote (`""`) — `"2,5"` is one cell, not two.
 */
export function tableCells(text: string): string[][] {
  const rows = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((r) => r.trim());
  if (rows.length === 0) return [];
  const sep = rows[0].includes("\t") ? "\t" : rows[0].includes(";") ? ";" : ",";
  return rows.map((row) => splitRow(row, sep));
}

function splitRow(row: string, sep: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (quoted) {
      if (ch === '"' && row[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (ch === sep) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  return cells;
}
