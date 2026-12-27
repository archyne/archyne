/** Print the diagram; its code is loaded the first time it is asked for. */
export function printNow(): void {
  void import("./print").then((m) => m.printDiagram());
}
