/**
 * The characters a label can say by name.
 *
 * Mermaid takes them two ways: `&infin;` as HTML does, and `#infin;`, its own
 * spelling, which its documentation uses because an `&` and a `;` are both
 * trouble in some of its grammars. HTML has two thousand of these; the ones
 * here are those a diagram's text is likely to hold — and one that is not is
 * left as it was written, which says more than a missing character would.
 */
const TABLE =
  "amp & lt < gt > quot \" apos ' " +
  "copy © reg ® trade ™ hellip … mdash — ndash – bull • middot · " +
  "lsquo ‘ rsquo ’ ldquo “ rdquo ” laquo « raquo » sect § para ¶ dagger † deg ° " +
  "euro € pound £ yen ¥ cent ¢ " +
  "larr ← uarr ↑ rarr → darr ↓ harr ↔ lArr ⇐ rArr ⇒ hArr ⇔ " +
  "infin ∞ hearts ♥ spades ♠ clubs ♣ diams ♦ check ✓ cross ✗ star ☆ starf ★ " +
  "times × divide ÷ plusmn ± minus − le ≤ ge ≥ ne ≠ asymp ≈ equiv ≡ sum ∑ prod ∏ " +
  "radic √ int ∫ part ∂ nabla ∇ isin ∈ notin ∉ cap ∩ cup ∪ sub ⊂ sup ⊃ and ∧ or ∨ not ¬ " +
  "forall ∀ exist ∃ empty ∅ micro µ frac12 ½ frac14 ¼ frac34 ¾ sup1 ¹ sup2 ² sup3 ³ " +
  "alpha α beta β gamma γ delta δ epsilon ε zeta ζ eta η theta θ iota ι kappa κ " +
  "lambda λ mu μ nu ν xi ξ pi π rho ρ sigma σ tau τ upsilon υ phi φ chi χ psi ψ omega ω " +
  "Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Phi Φ Psi Ψ Omega Ω " +
  "agrave à egrave è eacute é igrave ì ograve ò ugrave ù ccedil ç ntilde ñ auml ä ouml ö uuml ü szlig ß";

const NAMED = new Map<string, string>([["nbsp", " "]]);
{
  const words = TABLE.split(" ");
  for (let i = 0; i + 1 < words.length; i += 2) NAMED.set(words[i], words[i + 1]);
}

const byNumber = (all: string, code: number): string =>
  code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;

/**
 * Decode the characters a label says by name or by number, once.
 *
 * Once is the point: `&amp;lt;` is how a file says `&lt;`, and a second pass
 * would turn it into the `<` it took care not to be.
 */
export function decodeEntities(text: string): string {
  if (!/[&#]/.test(text)) return text;
  return text.replace(
    /&#x([0-9a-f]{1,6});|[&]?#(\d{1,7});|[&#]([A-Za-z][A-Za-z0-9]{1,7});/gi,
    (all: string, hex?: string, dec?: string, name?: string) => {
      if (hex) return byNumber(all, parseInt(hex, 16));
      if (dec) return byNumber(all, Number(dec));
      return NAMED.get(name!) ?? all;
    },
  );
}
