/**
 * Trend flexibility sits in the model board, in a row under the model it changes (the trend, seasons and drivers
 * model). The board is redrawn as one string, which would throw the box away, so the box is parked first and put back
 * into its row afterwards. Keyboard focus on the slider survives the move. Because the row is rebuilt on every refit,
 * the page refits on the slider's change (release), not on every input mid-drag.
 */
export function fillBoard(board: HTMLElement, box: HTMLElement, park: HTMLElement, html: string): void {
  const focused = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  park.append(box);
  board.innerHTML = html;
  const row = board.querySelector<HTMLTableRowElement>('tbody tr[data-model="reg"]');
  if (!row) return; // the model is not on the board: the slider would change nothing you can see
  const tr = document.createElement("tr"), td = document.createElement("td");
  tr.className = "ts-flexrow";
  td.colSpan = board.querySelectorAll("thead th").length || 1;
  td.append(box);
  tr.append(td);
  row.after(tr);
  focused?.focus({ preventScroll: true });
}
