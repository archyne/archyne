/**
 * What is wrong with a formula KaTeX could not read, as something that can be
 * said in the reader's language and, for a slip in a command, put right.
 */
import type { MathFault } from "../render/mathBox";
import { nearest } from "../model/nearest";

/** The commands a formula in a diagram is likely to have meant. */
const COMMANDS =
  "frac dfrac tfrac sqrt sum prod int iint oint lim max min sup inf log ln exp sin cos tan " +
  "arcsin arccos arctan sinh cosh tanh det dim gcd deg arg Pr times cdot div pm mp ast star " +
  "circ bullet leq le geq ge neq ne approx equiv sim simeq cong propto ll gg in notin ni " +
  "subset supset subseteq supseteq cup cap setminus emptyset varnothing forall exists nexists " +
  "neg land lor wedge vee oplus otimes to rightarrow leftarrow Rightarrow Leftarrow " +
  "leftrightarrow Leftrightarrow longrightarrow mapsto uparrow downarrow implies iff infty " +
  "partial nabla ell hbar Re Im aleph angle perp parallel mid cdots ldots vdots ddots dots " +
  "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu " +
  "xi pi varpi rho varrho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda " +
  "Xi Pi Sigma Upsilon Phi Psi Omega hat widehat bar overline underline vec dot ddot tilde " +
  "widetilde overbrace underbrace overset underset stackrel binom text textbf textit mathbf " +
  "mathbb mathcal mathfrak mathrm mathsf mathit boldsymbol operatorname left right big Big " +
  "bigg Bigg langle rangle lfloor rfloor lceil rceil lvert rvert lVert rVert begin end quad " +
  "qquad color textcolor boxed cancel";
const ENVIRONMENTS =
  "matrix pmatrix bmatrix Bmatrix vmatrix Vmatrix smallmatrix cases aligned array gathered";

/** How many `{` are still open at the end; fewer than none if one was not. */
function open(tex: string): number {
  let depth = 0;
  for (const [brace] of tex.replace(/\\[\\{}]/g, "").matchAll(/[{}]/g)) {
    depth += brace === "{" ? 1 : -1;
  }
  return depth;
}

export function mathFault(tex: string, error: unknown): MathFault {
  const message = (error instanceof Error ? error.message : String(error))
    .replace(/^KaTeX parse error: /, "")
    .replace(/ at (position \d+|end of input)(: [\s\S]*)?$/, "");
  const found = (pattern: RegExp) => pattern.exec(message)?.[1] ?? "";

  const command = found(/^Undefined control sequence: (\S+)/);
  if (command) {
    const like = nearest(command.slice(1), COMMANDS.split(" "), 1).map((c) => `\\${c}`);
    return { kind: "command", at: command, like, message };
  }
  const environment = found(/^No such environment: (\S+)/);
  if (environment) {
    const like = nearest(environment, ENVIRONMENTS.split(" "), 1);
    return { kind: "command", at: environment, like, message };
  }
  const said = (kind: MathFault["kind"], at = ""): MathFault => ({
    kind,
    at,
    like: [],
    message,
  });
  if (/^Expected 'EOF', got '}'/.test(message)) return said("close");
  if (/^Double (super|sub)script/.test(message)) {
    return said("double", message.startsWith("Double super") ? "^" : "_");
  }
  if (/\\right'|\\left|\\end\b|\\begin/.test(message)) return said("pair");
  if (/[Ee]xpected '}'/.test(message) && open(tex) > 0) return said("open");
  const after = found(/^Expected group (?:after|as argument to) '(\S+)'/);
  if (after) return said("missing", after);
  // `\frac` with one thing after it, or none: KaTeX says only that it ended.
  const last = [...tex.matchAll(/\\[a-zA-Z]+/g)].at(-1)?.[0];
  if (/^Unexpected end of input/.test(message) && last) return said("missing", last);
  return said("other");
}
