// The symbol palette's symbols, like Overleaf's. One per line: "<glyph> <LaTeX> <Typst> <name>", and
// "(package)" at the end if LaTeX needs one (added to the preamble on insert). Typst names are from
// Typst 0.15's sym module (codex 0.3.0); "-" means Typst gets the character itself. Almost all are math.

export type Sym = { glyph: string; latex: string; typst: string; name: string; pkg?: string; category: string };

const data: Record<string, string> = {
  Greek: String.raw`
α \alpha alpha alpha
β \beta beta beta
γ \gamma gamma gamma
δ \delta delta delta
ϵ \epsilon epsilon.alt epsilon
ε \varepsilon epsilon epsilon (variant)
ζ \zeta zeta zeta
η \eta eta eta
θ \theta theta theta
ϑ \vartheta theta.alt theta (variant)
ι \iota iota iota
κ \kappa kappa kappa
λ \lambda lambda lambda
μ \mu mu mu
ν \nu nu nu
ξ \xi xi xi
π \pi pi pi
ϖ \varpi pi.alt pi (variant)
ρ \rho rho rho
ϱ \varrho rho.alt rho (variant)
σ \sigma sigma sigma
ς \varsigma sigma.alt sigma (final)
τ \tau tau tau
υ \upsilon upsilon upsilon
ϕ \phi phi.alt phi
φ \varphi phi phi (variant)
χ \chi chi chi
ψ \psi psi psi
ω \omega omega omega
Γ \Gamma Gamma Gamma
Δ \Delta Delta Delta
Θ \Theta Theta Theta
Λ \Lambda Lambda Lambda
Ξ \Xi Xi Xi
Π \Pi Pi Pi
Σ \Sigma Sigma Sigma
Υ \Upsilon Upsilon Upsilon
Φ \Phi Phi Phi
Ψ \Psi Psi Psi
Ω \Omega Omega Omega`,

  Arrows: String.raw`
→ \rightarrow arrow.r right arrow (also \to)
← \leftarrow arrow.l left arrow
↑ \uparrow arrow.t up arrow
↓ \downarrow arrow.b down arrow
↔ \leftrightarrow arrow.l.r left-right arrow
↕ \updownarrow arrow.t.b up-down arrow
⇒ \Rightarrow arrow.r.double implies
⇐ \Leftarrow arrow.l.double is implied by
⇔ \Leftrightarrow arrow.l.r.double if and only if
⇑ \Uparrow arrow.t.double double up arrow
⇓ \Downarrow arrow.b.double double down arrow
⟶ \longrightarrow arrow.r.long long right arrow
⟵ \longleftarrow arrow.l.long long left arrow
⟷ \longleftrightarrow arrow.l.r.long long left-right arrow
⟹ \Longrightarrow arrow.r.double.long long implies
⟸ \Longleftarrow arrow.l.double.long long is implied by
⟺ \iff arrow.l.r.double.long if and only if (long)
↦ \mapsto mapsto maps to
⟼ \longmapsto mapsto.long long maps to
↗ \nearrow arrow.tr north-east arrow
↘ \searrow arrow.br south-east arrow
↙ \swarrow arrow.bl south-west arrow
↖ \nwarrow arrow.tl north-west arrow
↪ \hookrightarrow arrow.r.hook hook right arrow
↩ \hookleftarrow arrow.l.hook hook left arrow
⇀ \rightharpoonup harpoon.rt right harpoon
↼ \leftharpoonup harpoon.lt left harpoon
⇌ \rightleftharpoons harpoons.rtlb equilibrium
⇝ \leadsto arrow.r.squiggly leads to (amssymb)`,

  Operators: String.raw`
± \pm plus.minus plus-minus
∓ \mp minus.plus minus-plus
× \times times times
÷ \div div divided by
· \cdot dot.c dot
∗ \ast ast.op asterisk
∘ \circ compose composition
• \bullet bullet bullet
⊕ \oplus plus.o circled plus
⊖ \ominus minus.o circled minus
⊗ \otimes times.o circled times
⊙ \odot dot.o circled dot
∩ \cap inter intersection
∪ \cup union union
∧ \wedge and and
∨ \vee or or
∑ \sum sum sum
∏ \prod product product
∐ \coprod product.co coproduct
⋂ \bigcap inter.big big intersection
⋃ \bigcup union.big big union
⨁ \bigoplus plus.o.big big circled plus
⨂ \bigotimes times.o.big big circled times
∫ \int integral integral
∬ \iint integral.double double integral (amsmath)
∭ \iiint integral.triple triple integral (amsmath)
∮ \oint integral.cont contour integral
∂ \partial partial partial derivative
∇ \nabla nabla nabla`,

  Relations: String.raw`
≠ \neq eq.not not equal
≤ \leq lt.eq less or equal
≥ \geq gt.eq greater or equal
⩽ \leqslant lt.eq.slant less or equal (slanted) (amssymb)
⩾ \geqslant gt.eq.slant greater or equal (slanted) (amssymb)
≪ \ll lt.double much less than
≫ \gg gt.double much greater than
≈ \approx approx approximately
≃ \simeq tilde.eq similar or equal
≅ \cong tilde.equiv congruent
≡ \equiv equiv equivalent
∼ \sim tilde.op similar
≲ \lesssim lt.tilde less or similar (amssymb)
≳ \gtrsim gt.tilde greater or similar (amssymb)
∝ \propto prop proportional to
≜ \triangleq eq.delta defined as (amssymb)
≐ \doteq eq.dot approaches
≺ \prec prec precedes
≻ \succ succ succeeds
⪯ \preceq prec.eq precedes or equal
⪰ \succeq succ.eq succeeds or equal
∈ \in in element of
∉ \notin in.not not an element of
∋ \ni in.rev contains
⊂ \subset subset subset
⊃ \supset supset superset
⊆ \subseteq subset.eq subset or equal
⊇ \supseteq supset.eq superset or equal
⊊ \subsetneq subset.neq proper subset (amssymb)
⊥ \perp perp perpendicular
∥ \parallel parallel parallel
∣ \mid divides divides
⊢ \vdash tack.r proves
⊨ \models tack.r.double models`,

  Misc: String.raw`
∞ \infty infinity infinity
∀ \forall forall for all
∃ \exists exists exists
∄ \nexists exists.not does not exist (amssymb)
¬ \neg not not
∅ \emptyset nothing empty set
∅ \varnothing nothing empty set (round) (amssymb)
ℕ \mathbb{N} NN natural numbers (amssymb)
ℤ \mathbb{Z} ZZ integers (amssymb)
ℚ \mathbb{Q} QQ rational numbers (amssymb)
ℝ \mathbb{R} RR real numbers (amssymb)
ℂ \mathbb{C} CC complex numbers (amssymb)
ℵ \aleph - aleph
ℏ \hbar - h-bar
ℓ \ell ell script l
ℜ \Re Re real part
ℑ \Im Im imaginary part
∠ \angle angle angle
△ \triangle triangle.stroked.t triangle
□ \square square.stroked square (amssymb)
′ \prime prime prime
° ^\circ degree degree
… \ldots dots.h dots
⋯ \cdots dots.h.c centered dots
⋮ \vdots dots.v vertical dots
⋱ \ddots dots.down diagonal dots
∴ \therefore therefore therefore (amssymb)
∵ \because because because (amssymb)
⌊ \lfloor floor.l left floor
⌋ \rfloor floor.r right floor
⌈ \lceil ceil.l left ceiling
⌉ \rceil ceil.r right ceiling
⟨ \langle chevron.l left angle bracket
⟩ \rangle chevron.r right angle bracket
‖ \| bar.v.double norm
✓ \checkmark checkmark check mark (amssymb)
† \dagger dagger dagger
‡ \ddagger dagger.double double dagger
§ \S section section sign
¶ \P pilcrow paragraph sign
© \copyright copyright copyright`,
};

export const categories = Object.keys(data);

export const symbols: Sym[] = Object.entries(data).flatMap(([category, lines]) =>
  lines.trim().split('\n').map((line) => {
    const [glyph, latex, typst, ...rest] = line.split(' ');
    let name = rest.join(' ');
    const pkg = name.match(/ \((amssymb|amsmath)\)$/)?.[1];
    if (pkg) name = name.slice(0, -pkg.length - 3);
    return { glyph, latex, typst: typst === '-' ? glyph : typst, name, pkg, category };
  }),
);
